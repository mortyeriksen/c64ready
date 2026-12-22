<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: How a cycle-accurate C64 stays fast in the browser: what each cycle costs, the measurement harnesses, and keeping the hot paths allocation-free. -->

# Performance

This is a cycle-accurate C64: every master cycle it clocks the VIC-II, the 6510,
two CIAs, the SID shadow voices and (when attached) the 1541's 6502. That
per-cycle fidelity, not demo content, is what sets the cost, so the
performance story is mostly about keeping the always-on per-cycle machinery
cheap and allocation-free. Presentation switches live in `src/switches.js`.
The rendering pipeline is summarised in the [master overview](ARCHITECTURE.md)
("Rendering pipeline") and detailed in the [VIC-II](VIC2-ARCHITECTURE.md) §14.

## 1. Cost model

A PAL frame contains 19,656 master cycles and has about 20 ms to complete.
Across ten sampled demo runs, main-thread time was distributed as follows:

| VIC-II | 6510 | Orchestrator | SID shadow | 1541 | CIA |
| --- | --- | --- | --- | --- | --- |
| 65% | 13% | 9% | 4% | 4% | 3% |

VIC-II capture, rendering and sprite work dominate. Most per-cycle work also
runs on a static screen, so reducing hot-path cost matters more than optimizing
individual effects. SID synthesis runs in the audio worklet. A second SID adds
shadow and audio work only when enabled, while idle drive waits are skipped.

Monitor adds separately bounded collection and analysis costs:

| Work | Frequency and bounds |
| --- | --- |
| Shared live snapshot | 1, 10, 25 or 50 samples/s, default 10. Reuses buffers and read-only facade calls. Late callbacks skip missed samples without shifting the cadence. Pause takes one final read, then only explicit invalidation samples again. |
| Detailed recording | About once per second while visible and running, except during component About dialogs. Waits for a boundary and records one frame, at most two running frames in the dense path. Provenance is capped at 8 MiB. |
| Sparse activity | SID writes and completed accelerated LOADs only while visible. Fixed 32,768-entry ring, at most eight emulated seconds. Incremental copies join the shared snapshot. |
| Inspection and replay | Reports are built on demand from the detached frame. Bauer results are cached per frame. Replay moves a UI cursor without clocking the machine. |

Cycle observers use preallocated typed arrays and fixed nullable hooks, without
per-cycle allocation or method wrapping. Storage rates use opt-in scalar counters.
Closing or hiding Monitor stops sampling, cancels recording and detaches counters.
Pause keeps the last complete recording and stops periodic snapshot copies and view rebuilding. Hidden sections do not repaint.

Sampled histories retain at most eight seconds and 401 observations. Main view
presentation is capped at 10 Hz, retaining RAM changes between presentations.
SID numeric text refreshes at most four times per second while running, with
stable explanations and immediate paused readings. SID activity
plots refresh at most ten times per emulated second, with prose every two seconds.
Static screen and character/bitmap thumbnails redraw at most five times per second.
The screen-byte grid redraws with visible Memory presentation, including text
and fact rows. Its eight current-pointer sprite shapes follow every shared sample using reusable pixel buffers.
Captured sprite cutouts are prepared once per shared frame when Memory is viewed. Rate windows retain 52. Tape decoding runs
only on its visible page, capped at 32,768 source bytes per observation and 256
retained pulses. Replay polling remains at least 10 Hz independently of the
selected live sampling rate.

A local Node/V8 Nine run measured median snapshot collection at **0.53 ms**, versus
**6.95 ms** for a normal frame. At 10 samples/s, collection alone costs about
5.3 ms per second. These figures exclude UI rendering and audio deadlines.
Repeat with `node investigation/monitor-joined-sampling.mjs`, and measure
recording separately with `node investigation/monitor-capture-cost.mjs`.
A detailed capture owns about **8.59 MiB across 99 buffers**, including analysis
and scratch arrays. The 8 MiB ceiling applies to provenance, not the whole capture.
Fresh buffers are allocated per recording. Reusing them needs explicit ownership
because inspection links can retain older frames. A synthetic Node/V8 CPU-loop
probe measured about **6 ms/frame** normally and **15–18 ms/frame** across the
two-frame capture window after warm-up. The first window averaged **30 ms/frame**.
A V8 trace showed core deoptimization at the first capture transition, without
the same core pattern on the next three captures. These are local diagnostics,
not browser or mobile latency guarantees.

See [Monitor architecture](ARCHITECTURE.md#live-monitor) for ownership and lifecycle.

## 2. Standing optimizations

The VIC optimizations are always on, with automatic live and diagnostic paths.
WebGL and CRT presentation switches live in `src/switches.js`: use `?NAME=0`
in the browser or `NAME=0` in Node harnesses.

- **Automatic line batching.** Defers a raster line's pixel emission and
  replays it in one burst, coalescing runs of unchanged cycles into wide
  segments through the same segment renderer. Any mid-line event the CPU could
  observe triggers an immediate catch-up, so the output is byte-identical to
  per-cycle rendering. Tracing and armed collision IRQs select the live path.
  See the [VIC-II](VIC2-ARCHITECTURE.md) §14.
- **Compact render history.** Register, matrix/color and sprite payloads
  record new snapshots only when their source versions change. Each cycle
  keeps three byte indices instead of eleven snapshot references. Diagnostic
  array access materializes the dense view, and tracing and diagnostic history
  access keep dense recording. Sprite snapshots use one contiguous 96-byte copy
  with typed field views. Diagnostic recording keeps separate field copies.
- **Sprite interval scheduling.** Lines with no displayed sprites skip pixel
  dispatch and X corrections. A late turn-on still renders on the same line.
  The VIC reserves collision scratch space and a border rollback snapshot at
  startup. Deferred sprites with stable inputs wait for
  their next output interval. Input changes wake them immediately. Collision
  drains and end-of-line passes keep their cycle ordering. Live rendering keeps
  the reference (per-cycle) sprite dispatch path.
- **Fetch-fed graphics.** Graphics fetches are immutable. Active fetches
  record packed samples once, and live/deferred rendering and corrections
  consume them without rereading graphics RAM. Cartridge and tracing lines use
  the RAM-reading graphics path. Both graphics sources use the combined
  color/foreground decoder. RAM/DMA and fetch-configuration writes don't force
  those lines to render early. Collision observers keep catch-up.
- **WebGL presenter** (`WEBGL_PRESENTER`, default on). Uploads the finished
  framebuffer as a single texture per displayed frame instead of
  `putImageData`, saving a per-frame convert+upload on the main thread. This
  matters most on mobile GPUs. With CRT off the output is byte-exact (1:1
  store, CSS scales it). It falls back to the 2D path automatically when WebGL
  is unavailable, and `?WEBGL_PRESENTER=0` forces the 2D path.
- **CRT shader** (`CRT_SHADER`, default on). Draws the CRT presets in the
  presenter's fragment shader at device resolution: four texel fetches per
  pixel, no per-frame allocation. Replaces the CSS path's filtered canvas
  under two blended overlays. `?CRT_SHADER=0` forces the CSS overlays, which
  browsers without WebGL and software rasterisers get anyway.
  `?CRT_SHADER_SOFTWARE=1` runs the shader on a software rasteriser (tooling).
- **Prebuilt CPU opcode / micro-op table** (always on). Each opcode's micro-op
  program is built once at construction and aliased by reference at dispatch,
  instead of allocating a fresh set of per-cycle closures every instruction. This
  removes what would otherwise be the largest source of hot-loop allocation. See
  the [6510 CPU](CPU-ARCHITECTURE.md) §4.
- **Allocation-free hot paths.** The VIC per-cycle path reuses pooled scratch and
  flat typed arrays (pending border-FF transitions, sprite state, segment
  scratch). It aliases unchanged capture buffers rather than re-copying them,
  through versioned capture and selective rendering. The interrupt sequence and
  the JAM-halt program are prebuilt like opcodes. In steady state the hot loop
  allocates essentially nothing. See the [VIC-II](VIC2-ARCHITECTURE.md) §14 and
  the [6510 CPU](CPU-ARCHITECTURE.md) §4.
- **Cheap, monomorphic per-cycle work.** Beyond avoiding allocation, the always-on
  path avoids *dead* work and unstable object shapes, both nearly free on desktop
  V8 but real cost on a phone (§4):
  - The VIC segment renderer scopes its per-column span-buffer fills to the
    few columns actually painted rather than the full 384-slot width.
  - Graphics collision and sprite priority share one foreground buffer, so
    graphics rendering and fixups write each foreground value only once.
  - The VIC shares its BA sample after memory fetches with history capture,
    and its canonical AEC result with CPU arbitration, avoiding repeated
    bus-state calculations within the cycle.
  - The CIA `read`/`peek` path computes a timer's visible value only for the
    timer registers, not on every keyboard scan or ICR poll.
  - The SID sync stage skips its three oscillator probes when no voice has
    hard-sync enabled.
  - The two CIAs null-initialise their port callbacks in the constructor so
    both instances share one hidden class, keeping the shared hot I/O methods
    monomorphic.
- **Lean audio-thread hot loop.** The default reSID engine keeps the worklet
  branch-light and monomorphic:
  - An all-integer per-cycle pipeline, with no libm in the loop. The
    transistor filter/mixer/volume stages are pre-solved lookup tables.
  - Model-dependent tables and DAC references cached on the voice/filter
    objects.

  The heavyweight lever is the selectable **WASM
  engine**: the same model compiled from the Rust translation in `rust/sid/`,
  with bit-identical output. It renders a whole 128-sample block per call at
  ≈100 ms CPU per emulated second against ≈660 ms for the JS engine, which takes
  worklet-deadline pressure off phones entirely. See the
  [SID](SID-ARCHITECTURE.md) §9.
- **Drive idle-skip** (automatic). When the IEC bus has been quiet long enough
  and the drive CPU is parked in a known ROM idle loop with the spindle stopped,
  the machine fast-forwards it to the next timer wake instead of clocking every
  cycle. Menus and load waits cost almost nothing, and an actively streaming
  loader keeps the drive live. See the [1541 drive](DRIVE-ARCHITECTURE.md) §10.
- **IEC plugin polling.** Advances a scalar clock and skips work while line
  levels are unchanged and no device timer is due. Changed-line dispatch uses a
  dense array with index loops, so no iterator or event objects are allocated
  per cycle. Plugin UI and printer page rendering stay outside the emulation
  loop.
- **Lazy three.js chunk.** The powered-off attract demo and Virtual Breadbin
  import three.js on demand, keeping the library out of the initial bundle.
  See [Virtual Breadbin](RETROVIBES-ARCHITECTURE.md).
- **Virtual Breadbin render reuse.** Bedroom 1984, Foggy Spotlight, Maniac
  Mansion, Wizball Pipeworks and detailed Synthwave retain static shadow maps
  until casting geometry or the shadow rig changes. Synthwave batches the scenery
  into four draws on Small and Large. Both
  sizes use one mist layer on mobile and skip the shadow cache, metal
  shading and heat shimmer. The road and sky share one background draw.
  The sunset cycle reuses the same panorama and light objects.
  IK+ updates its reflection at up to 30 Hz outside XR, before the main
  pass so lit materials skip
  three's per-frame program re-check. IK+ wave shading keeps display cadence.
  IK+ merges its still, opaque scenery per material (`mergeStatic`), and the
  swaying maple within itself: about 170 draws a frame instead of 390, and half
  the per-draw uniform garbage. Its shadow maps refresh at 10 Hz (`shadowHz`),
  since only that slow sway moves a caster. Its motion is a small function per
  part, the time passed in a typed array, so V8 inlines the three.js setters
  and boxes no numbers: about 13 bytes a frame, from about 260. The screen provider
  reuses its descriptor, and Starry pools its meteor geometry
  and material. See [Virtual Breadbin](RETROVIBES-ARCHITECTURE.md) §§4–5.
- **Bedroom 1984.** Both sizes group opaque surfaces by shader features and
  reuse static transforms. On desktop the large model reads the main depth
  texture for focus. Only contact shadows need another geometry pass.
  A 300-frame camera tour in headless Chromium on an Apple M5 Pro measured
  median draws of 91 on the touch layout (1278 × 589) and 196 on desktop
  (1440 × 900). The V8 allocation sampler, including short-lived objects,
  estimated 114 and 147 kB per frame respectively in the view loop.
  Most came from Three.js shader uniforms. These are desktop measurements
  with the quality guard disabled. A touch viewport still uses the Mac GPU.
- **Virtual Breadbin on the page's tick.** The 3D view has no loop of its own: the
  page's tick runs the machine's frames and then draws the view, once per
  display frame. The modelled screen's texture is uploaded, and its mipmaps
  rebuilt, only when the machine has made a new picture, so a 120 Hz display
  uploads 50 times a second and a paused machine not at all. The page canvas
  under the view is not drawn while the view covers it, and its animations are
  paused. See [Virtual Breadbin](RETROVIBES-ARCHITECTURE.md) §4.
- **Virtual Breadbin quality.** The view draws at most a 4K picture's pixels, so a
  5K or 6K screen costs no more than a 4K one. A low-power device runs a lean
  pipeline: the scene into one multisampled buffer, then tone mapping, sRGB and
  the grade in one pass, at pixel ratio 1.5 at most. A view whose frames keep
  coming too slowly steps down by itself (`VIBES_QUALITY_GUARD`, default on,
  `?VIBES_QUALITY_GUARD=0` to turn it off): pixel ratio first, then the bloom,
  then smoke and contact shadows. The guard skips redundant pixel ratio caps
  and samples again after a resize. IK+ scales down its water mirror and
  Bedroom can drop two accent lights. SMAA uses six bytes per pixel for its
  two working buffers (about 47.5 MiB at 3840 × 2160).
  Scene files are parsed inside the pause
  around a scene swap, not before it. A key press re-uploads one keycap's
  vertices and leaves the cached shadow maps alone. Starry Plain loads a precomputed
  panorama and draws all its stars in one batch. Small uses 8,000 stars
  and Large uses 35,000. Low-power devices use one mist layer. The station
  takes one draw and the floor samples the sky without a mirror pass.
  The rack sorts metadata once per open and renders at most 30 spines.
  Both Library views check visible files against the local game icon list
  and reuse the Achievements hash cache.
  IK+ Sunset uses a single sprite sheet for the fighters and their shadow.
  Pose changes update the texture offset and one reusable edge buffer.
  Falling, drifting and resting leaves share one instanced draw. The water
  shader adds the shallows and wake without another reflection pass.
  On Large the maple light volume reuses the sun's shadow map. The
  quality guard drops the volume when it drops other extra effects.
  Wave time and lighting update numeric fields in place.
  Maniac Mansion batches the house and landscape by material. Grass
  moves in the vertex shader and the meteor reuses one particle buffer.
  Wizball Pipeworks batches fixed pipes and ledges by material. The brass
  shader computes reflections from the viewing direction. One reusable
  buffer holds the ball’s trail and the light waves share uniforms. The
  sunlit mist uses a single instanced draw with shading at grid vertices.
  See [Virtual Breadbin](RETROVIBES-ARCHITECTURE.md) §2 and §5.
- **Wizball Pipeworks profiling.** In headless Chromium 153 on an Apple M5 Pro,
  the powered scene ran at the browser's 30 Hz cadence on both layouts.
  After one 18-second flight to warm up, V8 sampling over a separate flight
  estimated 1.3 kB per frame in scene animation on Small (1266 × 585 buffer)
  and 2.6 kB on Large (1440 × 900). Most came from updating the trail.
  Including three.js rendering, the viewer allocated about 24 and 29 kB per
  frame respectively, mostly in uniform updates. These estimates include
  short-lived objects. Small used touch emulation on the same Mac.
  An isolated Node 26 run exercised the animation with changing CRT brightness
  and disk activity. After 32,400 warm-up frames, V8 reported no scene
  deoptimizations in 108,000 measured frames per size.
- **Trophy HUD and toasts.**
  - A running score is painted at most once per display frame and writes only
    what changed. A hidden HUD formats and writes nothing: only the rank is
    followed, for the badge on its button, and only once the board's standings
    are known.
  - The engine finds a running score's board with a loop, not a closure, and
    keeps the last value it formatted, so a score shown in several places is
    formatted once a frame.
  - The engine's `game` is a fresh snapshot on every read, so nothing on a
    per-frame path reads it. Attract mode looks at the game only when a board
    starts or a score is posted. The Achievements window asks which game is
    loaded through `gameHash`, which builds nothing.
  - A notice's glow, the points chip's pop, the gold card's foil and the HUD's
    sweep and slot flash animate only transform and opacity, which the
    compositor runs without a repaint. A glow is a shadow painted once whose
    opacity changes, and a moving light is an element moved inside one that
    clips it (`test/achievements/ach-motion-spec-test.js`).
  - A toast's confetti is drawn on a canvas of character pixels that the page
    scales up, not one the size of the view at device resolution.
  - An unlock's sparks are one small canvas of spark-sized pixels, stepped in
    typed arrays, not an element per spark. Attract mode's trophies page adds
    one canvas for each unlocked trophy and measures its tiles once.
  - Text that changes (a counting number, a rank, the HUD's counts) is written
    in place in its text node. A node put in or taken out makes the page's
    `body:has()` rules get looked through again (about 35 µs in Chromium,
    against 1 µs for a class or a text written in place). A count reserves its
    width in the stylesheet, with no style read back.
  - No stylesheet rule goes on past a `:has()` to a subject without a class,
    id, attribute or tag, such as `.card:has(.shot) > :not(.shot)`. With
    `body:has()` in the page, one such rule makes every node put in or taken
    out restyle the whole page, about 0.45 ms each, whether or not it matches
    an element (`test/css-has-spec-test.js`).
  - The Achievements window's GAME tab keeps each part whose content is
    unchanged when it draws again. An unlock builds the card and the trophies
    it moved and leaves the boards alone. It fetches only what moved on the
    server: Trophy Hunters for a saved unlock, the board for a posted score,
    nothing for an unlock made signed out
    (`test/achievements/game-tab-browser-test.js`).
  - The HUD's slots start their effects again on one layout, not one each. The
    HUD's arrangements are measured on an unseen copy, and again only when
    what it holds changes size. Laying it out reads nothing back: the view's
    size comes from its ResizeObserver and the HUD's own from the fit.
  - The toast draws its close button, since a character missing from its font
    would cost the first toast a system font search of several milliseconds.
- **Foggy Spotlight's extra passes.** Low-power devices draw an animated
  beam in one pass. The desktop smoke march is capped at 800 px wide. Large
  also supports half-resolution contact shadows with eight samples and a
  close-up focus pass. Smoke and focus reuse scene depth. The stage and probe
  together add 94 KiB on Small and 419 KiB on Large. The desktop playing
  view skips 13 bloom draws when the lamp is out of frame. Close-ups keep
  bloom for highlights. The smoke pass reuses the rendered light transforms
  and updates its vector uniforms in place. The depth pass reuses its list
  of hidden objects.

The true PAL drive clock ratio and IEC read-side propagation are part of the
hardware model. Disk writes respect each mounted image's write-protect state.
See the [1541 drive](DRIVE-ARCHITECTURE.md) and
[machine orchestrator](MACHINE-ARCHITECTURE.md). Mechanical timing experiments
are compile-time constants in `drive1541.js`. Diagnostic console controls are
documented in [TESTING](TESTING.md).

### Assembly64 requests

Catalog work stays outside the emulation loop. Each tab permits three concurrent
requests, spaces request starts by 250 ms, shares identical in-flight JSON calls,
and honors Retry-After without automatic retries. Search pages are cached for
30 seconds, and presets, categories, metadata and file lists for five minutes. The
in-memory cache is bounded to 64 responses and 4 MiB. Binaries are streamed with
size limits and are never cached by the API client or service worker.

D71 and D81 images use the virtual drive with TDE off. Their filesystem work
runs on file/channel operations, without adding per-cycle drive emulation.

## 3. Throughput & footprint

The figures below are approximate and machine-dependent. Treat them as orders
of magnitude, not benchmarks.

- **Throughput.** Headless (`machine.runFrame()` with no presentation), the
  core runs comfortably above PAL realtime on an Apple M1-class machine: very
  roughly 1.5–3× depending on content, a near-static screen fastest and a
  sprite-heavy full-frame demo slowest. In the browser, presentation (the WebGL
  texture upload) and SID synthesis run on separate GPU/audio threads on top of
  this main-thread emulation cost.
- **Effect transitions can spike after warm-up.** A running demo usually
  allocates little, but V8 can deoptimize several callers together the first
  time a raster effect takes a new path. The VIC uses one address test for
  both character ROM windows, integer sprite phase and wake calculations,
  and checks the CSEL edge direction even on ordinary lines. To assess a
  change, time the same transition and its neighbouring frames across runs.
  Check sustained busy frames and P99 as well. Collect deoptimization traces
  separately because tracing affects frame time.
- **Memory is small and flat.** All ArrayBuffers reachable from the machine
  total ~1.7 MB: the ~1 MB `SharedArrayBuffer` SID event ring (128k
  cycle-stamped entries), the ~408 KB framebuffer (384×272 RGBA), the 64 KB C64
  RAM, and the per-cycle capture arrays. There is no per-frame growth. Retained
  heap stays flat across long runs, with no leaks. Process RSS is dominated by
  the JS engine itself, not by these buffers.
- **Bundle.** three.js (~700 kB) is code-split into the lazy chunk described in
  §2, keeping the initial page load lean.

## 4. Platform & mobile

Desktop V8 has generous heaps and an optimiser that erases most short-lived
allocation, so garbage collection is a non-issue there. Phones are less
forgiving:

- **Tighter heaps and GC.** JavaScriptCore (iOS Safari) does not eliminate
  short-lived allocation the way V8 does, and mobile nurseries are far smaller,
  so allocation that is effectively free on the desktop becomes real,
  main-thread GC pressure on a phone. This is exactly why the CPU dispatch, the
  VIC bookkeeping and the sprite paths are kept allocation-free (§2), a win
  that is nearly invisible in a desktop time profile but material on device.
- **Shape and dead work, not just allocation.** The same
  desktop-invisible, mobile-material asymmetry applies beyond GC: JavaScriptCore
  also pays for polymorphic property loads and per-cycle work that cannot affect
  the result, where V8's optimiser hides both. Keeping the always-on objects
  monomorphic (one stable hidden class per hot type) and their hot readers free
  of provably-dead work is therefore a mobile lever in its own right, one that,
  like allocation avoidance, barely registers in a desktop `time` profile.
- **Throttling and pressure.** Slower cores, thermal throttling and background
  memory pressure make mobile frame times less predictable. The heaviest
  full-frame demos may dip below realtime on a phone even where a laptop has
  ample headroom. The WebGL presenter (§2) is chosen partly to spare mobile GPUs
  the `putImageData` path.
- **UI-thread jank on the play path.** The on-screen touch joystick, the primary
  mobile input, does no synchronous layout, per-event allocation, or redundant
  control-port work while dragging: geometry is cached on `pointerdown`, the knob
  is a compositor-promoted transform coalesced to 60 Hz, and joystick-byte
  synchronization waits for the 50 Hz emulation-frame boundary. The base page is
  sized in `dvh` so iOS Safari's dynamic toolbar doesn't shift it, and the
  paint-driven CRT effects stop animating while the machine is paused.
- **Background pause.** When the tab or app loses focus or is backgrounded,
  emulation freezes and the audio context is suspended, then thaws on return,
  so a backgrounded tab neither burns CPU nor spikes when it comes back.

## 5. Requirements

The SID audio ring is a `SharedArrayBuffer`, so the page **must be cross-origin
isolated**. That requires two response headers on the document (and its assets):

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

Without them `SharedArrayBuffer` is unavailable and the machine constructor
throws. The Vite dev and preview servers set these headers automatically, and
a production host must send the same. See
the [machine orchestrator](MACHINE-ARCHITECTURE.md) §7.

## 6. Measurement Harnesses

Never trust a performance comparison across a different thermal window. On an
M1-class laptop, a heavy build, test run, or screenshot pass can change the next
number enough to make a neutral change look like a large regression. Run a
same-thermal A/B, back-to-back:

1. Measure the candidate.
2. Stash only the files under test.
3. Measure the baseline.
4. Pop the stash and measure the candidate again.

Two traps are worth naming, because both produce confident nonsense:

- **A sampling heap profile measures what survived, not what was allocated.**
  Those profilers hold their samples weakly, so anything already collected is
  simply gone from the report. Profile a longer run and the total can come out
  *smaller*. To measure how much garbage the machine makes, account for it at
  the collections themselves.
- **Separate warm-up from steady state by changing the run length.** A count
  that lands identically at three thousand frames and at twelve thousand is
  start-up cost, however alarming its size. Only a figure that grows with the
  run is something the emulator pays for continuously.

The desktop V8 harness is `tools/perf-workloads.mjs`:

```bash
node --expose-gc tools/perf-workloads.mjs <workload> <mode> [frames]
```

The demo files the workloads load come from `test/external-assets.json`
(`orbit-untold-prg`, `raster-time-demo`, the `c64stuff` collection). Edit the
paths there or set the per-entry environment variable.

Workloads are `idle`, `orbit`, `rastertime`, `comaload`, and `comarun`. Modes
are `time`, `prof`, `alloc`, `allocsites`, `mem`, and `all`. `time` is useful
for throughput, but V8 can escape-analyze short-lived allocations away. Use
`allocsites` to see allocation a non-EA engine, such as JavaScriptCore on iOS,
would still pay for.

The disk-trap workload explicitly disables true-drive mode and rejects a run
whose pending LOAD/RUN never completes.

The Safari/JSC harness is `tools/jsc-perf.mjs` plus
`tools/jsc-perf-harness.html`:

```bash
npx playwright install webkit          # one-time
node tools/jsc-perf.mjs "label"
```

It starts a throwaway static server with the COOP/COEP headers required by the
SID `SharedArrayBuffer`, launches Playwright WebKit, boots to READY, and times
9×300-frame idle batches through the real unbundled modules. Treat desktop
WebKit time as only part of the story: allocation reductions can be neutral on a
desktop core with an ample nursery and still remove visible jank on a phone.

### Reference measurements

These reference measurements come from candidate/baseline/candidate runs of
the renderer optimizations in §2 (compact history, sprite intervals,
contiguous sprite copies and fetch-fed graphics).

An AC-powered check of compact history, sprite intervals and the interior
pixel-copy path gives these median frame times (Node v25.6.0, 9 batches of
300 frames each):

| Workload | Baseline | Candidate, first / repeat |
| --- | --- | --- |
| BASIC READY | 6.135 ms | 5.947 / 5.868 ms |
| Orbit Untold | 10.218 ms | 9.715 / 9.662 ms |
| Raster Time | 7.012 ms | 6.774 / 6.767 ms |

These are modest throughput gains, about 3–5%, for the combined change, not
isolated attribution to each optimization. Desktop WebKit idle measures
5.051 ms baseline against 4.996 / 4.999 ms candidate, effectively neutral.
These figures do not establish a phone performance gain.

The next set covers Next Round's first 6,000 PAL frames after RUN (true drive,
SID 8580, loading excluded), on frozen common sources with one change per
candidate/baseline/candidate triplet. All 39 timed runs match pixel and
sampled-state hashes across Node 25.6.0 and desktop WebKit. The runs use AC
power with low-power mode off, and an inconsistent fetch triplet under
background CPU load was repeated. Approximate reductions in mean frame time:

| Change and baseline | Node/V8 | Reduced-JIT WebKit |
| --- | --- | --- |
| Sparse history vs dense history | 2.1–3.0% faster | 1.5–2.1% faster |
| Sprite intervals added to sparse history | 5.3–7.3% faster | 2.7–4.0% faster |
| Contiguous sprite copies, RAM-based renderer | 3.7–4.2% faster | 3.3–3.7% faster |

These incremental gains are not additive. WebKit uses `JSC_useFTLJIT=false`,
verified in its option dump, with no extra warm-up beyond boot/loading. This
limits the JIT tiers available. It does not emulate phone hardware or measure
input latency. Contiguous copying leaves input sampling, frame presentation
scheduling and emulated cycle order unchanged.

V8 allocation sampling across all configurations shows 0.17–0.23 KiB of VIC
allocation per frame, including runs with escape analysis disabled. No
sustained allocation or deoptimization problem comes from contiguous copying.
Occasional missing-feedback bailouts occur as new sprite branches are reached
during the demo. These are not JSC allocation or deoptimization results.

The combined package (sparse history, sprite intervals, contiguous copies and
fetch-fed graphics using the combined decoder) is also measured as a whole
against dense history, per-cycle sprites and RAM-based graphics on the same
source. Next Round uses the same 6,000-frame window and
candidate/baseline/candidate procedure:

| Engine | Reference mean | Package first / repeat | Mean frame-time reduction |
| --- | --- | --- | --- |
| Node/V8 | 10.375 ms | 9.133 / 9.256 ms | 10.8–12.0% |
| Reduced-JIT desktop WebKit | 8.923 ms | 8.197 / 8.090 ms | 8.1–9.3% |

All six runs match every pixel and sampled-state hash. These package gains are
measured directly, not added from the individual comparisons. WebKit's FTL
tier is disabled in all three runs. The measurements exclude host input,
presentation and audio synthesis, and do not establish actual phone latency.
