<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: How the MOS 6569 VIC-II emulation is structured: the timing model, bad lines, sprites, collisions, borders, interrupts and the rendering pipeline. -->

# VIC-II (`src/vic2*.js`): Architecture Overview

How the MOS 6569 VIC-II emulation is structured: timing model, display/bad-line
state machine, sprites, collisions, borders, interrupts, rendering pipeline,
chip variants and performance gates. It describes *the implementation* and
names the real methods and fields, so it doubles as a guide into the source.

The chip is one `VIC2` class (~7k lines) split across five files. Each sibling
installs its method group onto `VIC2.prototype` (partial-class assembly note at
the bottom of `vic2.js`), so every method below is reachable from the one class:

| File | Contents |
|------|----------|
| `vic2.js` | chip state + constructor, `clock()`/`phi2()`, register read/write, VIC bus fetches + banking, IRQ line, lightpen, frame trace, reset, save-state |
| `vic2-tables.js` | colour palettes + `PALETTE_RGBA`, canvas/display geometry, PAL timing, sprite p/s-access cycle tables |
| `vic2-line.js` | per-cycle state capture, cycle segment builders, display & text-window state, bad-line sequencing, DRAM refresh, border flip-flops |
| `vic2-sprites.js` | sprite DMA + MC/MCBASE bookkeeping, p/s-access fetches, sprite BA/AEC, per-cycle sequencer events, sprite rendering, collision pipeline |
| `vic2-render.js` | graphics rendering (text/bitmap/idle modes), XSCROLL/border edges, incremental render + deferred line replay, end-of-line fixups |

Hardware behaviour follows Christian Bauer's *"The MOS 6567/6569 video
controller (VIC-II)"* ([cebix.net/VIC-Article.txt](https://www.cebix.net/VIC-Article.txt))
and the community *VIC-Addendum* ([VICE techdocs](https://sourceforge.net/p/vice-emu/code/HEAD/tree/techdocs/VICII/VIC-Addendum.txt)).
References such as "§3.7.2 rule 3", here and in code comments, are Bauer
sections.

> Scope: **PAL 6569 only** (63 cycles/line, 312 lines/frame). NTSC is
> deliberately out of scope. Two PAL revisions, `6569` and `8565`, are
> selectable at runtime (§12).

---

## 1. Big picture

`machine._runMasterCycle()` drives the VIC one master cycle at a time. A PAL
frame is `312 × 63 = 19656` cycles. The chip:

1. **Reads memory** it does not own: it shares the bus with the 6510 and steals
   cycles (asserting `BA`/`AEC`) for bad-line character fetches and sprite data.
2. **Runs a display state machine** (VC, VMLI, RC) deciding per cycle whether it
   is fetching the character matrix.
3. **Renders pixels** into a `384 × 272` RGBA framebuffer (`fb32`): the full PAL
   visible area, 320×200 active display plus border.
4. **Raises interrupts** (raster compare, two collision types, light-pen) on a
   shared IRQ line to the CPU.

The renderer is **cycle-incremental**: each cycle paints its own ~8-pixel slice
as the beam passes, so a mid-line CPU read of the collision registers sees
cycle-accurate state. That is what makes timing-critical demos (FLI, VSP,
sprite multiplexers, stable rasters) reproduce.

```
                 ┌───────────────────────────────────────┐
  CPU $D000-$D3FF│ register file  regs[0x40]             │
  ───────────────▶ read()/write()  + per-cycle snapshots │
                 │ lineCycleRegs[cycle]                  │
                 └───────────┬───────────────────────────┘
                             │ clock(1) per master cycle
              ┌──────────────▼────────────────────┐
              │ display state machine             │  VC / VCBASE / VMLI / RC
              │ bad-line logic                    │  displayActive, displayEnabled
              │ sprite DMA + sequencer            │  spriteDmaOn / spriteDisplayOn
              │ border flip-flops (H + V)         │  hBorderActive / vBorderActive
              └──────────────┬────────────────────┘
                             │ per-cycle segment
              ┌──────────────▼────────────────────┐
              │ renderer                          │  graphics + sprites + border
              │ _renderCycleSegmentGraphics       │  → fb32 (RGBA framebuffer)
              │ _renderSpriteSegmentForSprite     │  → collision/owner buffers
              │ _fixupColumns / _recolorBorderRow │
              └───────────────────────────────────┘
```

---

## 2. Timing model & master-cycle ordering

### Constants (top of file)
- `CYCLES_PER_LINE = 63`, `LINES_PER_FRAME = 312`, `CYCLES_PER_FRAME = 19656`.
- `CANVAS_W = 384`, `CANVAS_H = 272`. Active display at canvas `(32,36)`,
  `320×200`. The graphics window X is `[32, 352)` (`GRAPHICS_WINDOW_START/END`).
- Canvas row = `raster - 15` (the first 15 lines fall above the visible crop).
  VICE PNGs are cropped one row differently: the recurring "row0 = raster16"
  gotcha in the test suite.

### phi1 / phi2 within one cycle
Hardware runs the **VIC during phi1** and the **CPU during phi2**.
`machine._runMasterCycle()` orders strictly:

```
_masterPhase = 'vic'      → vic2.clock(1)     // VIC phi1 logic, reads pre-CPU regs
              'cia'        → cia1/cia2.clock(1)
              'cpu'        → cpu.clock()        // CPU phi2: register writes land here
              'vic-phi2'   → vic2.phi2()        // VIC reconciles same-cycle CPU writes
              'cia-post'   → datasette, end-of-cycle
```

So **a CPU write on cycle N is not visible to VIC phi1 logic until cycle N+1**,
which is why much VIC logic is split between `clock()` (phi1) and `phi2()`:
- **Cycle-58 bad-line sample** (§3.7.2 rule 5): `clock()` samples the condition
  at phi1 into `_cycle58BadLineSample`. The idle→display transition
  (`_advanceDisplayStateCycle58`) runs in `phi2()`, so a *same-cycle* `$D011`
  write is correctly not seen while a cycle-57 write is.
- **Cycle-56 Y-expand FF** (§3.8.1 rule 3): the inversion runs at phi1 in
  `_spriteSequencerCycle56()`. `phi2()` folds in a same-cycle `$D017` write,
  but only the level-sensitive `MxYE=0` force: a phi2 *set* is too late to
  invert.

### CPU-visible raster lag
`raster` increments at cycle 63→0 (phi1, inside `clock()`), but a CPU read of
`$D011`/`$D012` in the boundary cycle must still see the **old** raster.
`_lineJustEnded` is a one-shot set at the wrap, consumed by
`_cpuVisibleRaster()` / `_cpuVisibleRasterAndCycleForWrite()`, cleared by
`phi2()` after the CPU step. The **raster-compare** edge detector uses the *true*
`this.raster` (the comparator is wired to the internal counter), so the two
paths deliberately disagree at the boundary.

---

## 3. Register file & CPU access

`regs` is the `0x40`-byte bank. `read(reg)` / `write(reg, val)` are the CPU
entry points, and both update `vicInternalBus` (§13).

`_readRegRaw()` models the unconnected/partial registers:
- `$D02F-$D03F` read `$FF`.
- `$D016` bits 6-7, `$D018` bit 0, `$D019`/`$D01A` high bits, and the high
  nibble of `$D020-$D02E` read as 1.
- `$D011` bit 7 = raster bit 8, `$D012` = raster low 8, both via
  `_cpuVisibleRaster()`.
- **`$D01E`/`$D01F` reads clear the register** *and* the in-flight collision
  pipeline, phi-resolved (§10).

Timing tricks in `write()`:
- **`$D016` CSEL changes** are logged (`_lastCselChange*`) for the border
  comparator veto window (§9).
- **`$D011`/`$D012` raster compare is edge-triggered** (VIC-Addendum): the IRQ
  latches on the *rising* edge of `raster == target`. A HIGH→LOW dip arms
  `_rasterCompMidLineDip`. A LOW→HIGH write fires immediately
  (`_fireRasterIrqMidLine`): this is the OrbitUntold chained-IRQ mechanism. A
  `$D012`-follows-raster loop holds the comparator HIGH: no edge, no IRQ.
- **Late-line `$D011` YSCROLL → bad-line recovery** (raster_time_gp permanent
  bad-line trick): a write at cy 59-62 producing a fresh bad-line condition
  re-activates `displayActive` synchronously.
- **8565 grey-dot**: same-value `$D02x` writes are recorded (`_greyDotXs`) and
  overlaid at line end.

---

## 4. Memory access & VIC bank

VIC sees a 16 KB window selected by CIA2 port A (`currentVicBank`). Helpers:
`_vicBusRead` / `_vicRead` / `_vicReadWithBank` (char-ROM shadow at
physical addresses `$1000-$1FFF` and `$9000-$9FFF`), and `_vicMemRead`, a
*non-bus-driving* peek the renderer uses to re-read g-bytes. The silicon latches
them at g-access time. Re-fetching at render time is an emulator convenience
and must **not** disturb the open bus.
Outside Ultimax, address bits A14 through A12 select character ROM when
they equal `001`. A15 does not affect that selection. The same test applies
to the 6569 fetch address latch when switching graphics modes.

**Ultimax**: PLA table A.11 maps the upper 4 KB of active cartridge ROMH into
the VIC's local `$3000-$3FFF` window regardless of the CIA bank, while local
`$1000` reads DRAM instead of character ROM. `_vicMemRead` applies this to live
fetches and renderer peeks alike. Freezers such as Action Replay and Final
Cartridge III use the ROMH window for their freeze code/display.

`noteBankChange(bank, delay)` applies a bank change with a 1-cycle pipeline
delay (visible to the next cycle's fetches). Two opt-in quirks, both default off:
- `nmosBankDelay` (6569): an extra-cycle delay when a CIA2 DDRA write turns a
  pin to output (the addendum calls it "unstable").
- `c64cBankGlitch` (8565): a 1-cycle blip through bank 3 on PA0/PA1 10↔01
  transitions.

**Refresh** (`_advanceRefreshAccess`, cycles 11-15): five DRAM-refresh accesses
walk `refreshCounter` down from `$FF` and drive the bus (open-I/O torture
tests).

---

## 5. Display state machine: VC / VCBASE / VMLI / RC

Bauer's four counters (§3.7.2):

| Field | Meaning |
|-------|---------|
| `vcBase` | video counter base, reloaded from VC at cy 58 when RC=7, reset to 0 at top of frame |
| `vc` | video counter (which matrix cell), loaded from `vcBase` at cy 14 |
| `vmli` | video-matrix line index (0..39), the c-access write column |
| `rc` | row counter (0..7), pixel row within a character, reset to 0 at cy 14 on a bad line |

Two states, **idle** vs **display** (`displayActive`):
- **idle→display** "as soon as there is a Bad Line Condition" (§3.7.1): caught at
  cy 14 phi1 (`_advanceDisplayStateCycle14`) in the canonical case, or mid-line
  by `_onBadLineConditionEdge`.
- **display→idle** "in cycle 58 if RC=7 and there is no Bad Line Condition"
  (§3.7.2 rule 5, at phi2 in `_advanceDisplayStateCycle58`).

`displayEnabled` is the **latched DEN**: DEN set during *any* cycle of raster
`$30` enables bad lines for the whole frame (latched in `clock()` at raster $30
and at the `$30→$31` phi2 boundary). `_isBadLine` reads it, not the live bit.

The matrix line buffer (`rowScreenCodes`/`rowColorNibbles`/`rowFetchedCols` and
their per-cycle snapshots) is **retained across lines and frames**. Only
c-accesses write it. A display row entered via a cy-58 idle→display transition
with no bad line shows the *previously* fetched codes (testprogs
`sequencer-bug`), so `_beginRasterLine` deliberately does not wipe it at the
frame boundary.

---

## 6. Bad lines

A **Bad Line Condition** (`_isBadLine`):

```
displayEnabled  AND  raster in [$30, $F7]  AND  (raster & 7) == (D011 & 7)   // YSCROLL
```

On a bad line the VIC steals 40+ cycles to fetch the character matrix:

- **Edge detection** (`_updateBadLineStateForCycle`, cycles 1-54) re-evaluates
  the condition each cycle and fires `_onBadLineConditionEdge` on a transition
  (rising = arises, falling = ceases). The window starts at cy 1, not 12, so a
  condition raised and cancelled inside cy 1-11 still registers, needed for the
  DMA-delay/VSP trick where a 1-cycle YSCROLL pulse lands at cy 0-1.
- **c-access fetch queue** (`_queueBadLineFetchPhase` → `_beginBadLineFetchPhase`
  → `_runTextPhase2Access`): one c-access per cycle in **15-54** (column 39 at
  cy 54). `_fetchScreenRowColumn` reads screen RAM + color RAM into the line
  buffer and records `lineCycleCWriteCol`, the buffer index this c-access wrote
  (the late-transition column shift, §8).
- **BA/AEC**: `_isBadLineBaLow` drives BA low across the fetch window, stalling
  the CPU. AEC follows 3 cycles later (§3.6.1). The rising edge can also patch
  the trigger-cycle idle g-access to the **VSP glitch address** (`$38FF` on
  6569 / `$3807` on 8565), the §3.14.6 DMA-delay idle-byte glitch.

Tricks this reproduces, all under registered spec tests: mid-line bad-line
cancel (FPP scrollers), late forced bad lines (FLI), line crunch / sprite-crunch
interactions, VSP (`dmadelay`, `vsp-tester`), and the `fldscroll` "1 `$ff` char
on the right" cy-54 edge case.

---

## 7. Sprites

Eight sprites, each with a full DMA + display lifecycle and an independent
24-pixel sequencer.

### DMA lifecycle (§3.8.1)
Per-sprite state: `spriteDmaOn`, `spriteDisplayOn`, `spriteMC`, `spriteMCBase`,
`spriteYExpandFF`, `spriteLineDataRow`, plus start/stop pending flags.

| Cycle | Method | Action |
|-------|--------|--------|
| 15 | `_spriteSequencerCycle15` | no-op: sprite-crunch detection lives in the `$D017` write hook |
| 16 | `_spriteSequencerCycle16` | if Y-expand FF set: `MCBASE := MC` (rule 7), or the **sprite-crunch** interleave formula (rule 7a), then `MCBASE==63 → DMA off` |
| 55 | `_spriteSequencerCycle55` | DMA-start check (`_tryStartSpriteDma`): Y match → `DMA on`, `MC=MCBASE=0`, FF=1 |
| 56 | `_spriteSequencerCycle56` | 2nd DMA-start check. **FF inversion** if `MxYE=1` (rule 3), or force FF=1 if `MxYE=0` (rule 1) |
| 58 | `_spriteSequencerCycle58` | `MC := MCBASE`. **Display on** iff DMA on + Y match + still enabled. DMA off → **display off** (`_endSpriteDisplayLine`) |

- The **display flip-flop is owned exclusively by cy 58 rule 4**. DMA start at
  cy 55/56 never touches it. This is the "restart on the last display line"
  trick.
- **MxE re-check at cy 58**: DMA start (cy 55/56) and display turn-on (cy 58)
  read `$D015` independently, so a CPU rewrite between them lets DMA run (and
  steal cycles) while the sprite never displays.
- **Late-DMA open-bus byte 0** (`_spriteByte0Floats`): a sprite enabled so late
  that only the cy-56 check catches it has not completed the BA→AEC lead-in by
  its byte-0 fetch, so that byte reads the floating bus (`$FF`). Only sprite 0
  can hit this.

Proven by: testprogs `spriterestart` (the nine.prg maskers use the trick) and
`spriteenable` cores 1/2/4.

### Sprite memory fetch
Pointer p-access + 3 data s-accesses per sprite, scheduled by the fixed
`SPRITE_PTR_ACCESS` / `SPRITE_ROW_ACCESS` tables. Sprite `BA`/`AEC` come from
`_spriteBaLow` / `_spriteAecLowHistoric`. AEC requires unified BA low now and
in each of the preceding three cycles, wrapping across the line boundary via
`prevLineExternalBaLow`.

`clock()` keeps three bus samples per cycle:

- **`baLow`**, taken before the memory fetches. It stays separate because
  completing a matrix fetch can change the live bad-line contribution.
- **A BA sample** for history capture, computed after the memory fetches.
- **A canonical AEC sample** for CPU arbitration, also computed after the
  memory fetches. `isAecLowPhi2(true)` returns this transient sample, and the
  default form evaluates live state. Reset and state restore clear it, and the
  next `clock()` refreshes it before CPU arbitration.

With DMA **off**, the three buffer bytes come from three distinct half-cycles
(VIC-Addendum "sprite idle fetch"):

- byte 0 = p-cycle phi2 bus (`_spritePCyclePhi2Bus`),
- byte 1 = `$3FFF` ghost access (`_spriteSCyclePhi1Ghost`),
- byte 2 = s-cycle phi2 bus.

### Sprite rendering
The pre-canvas X-match guard applies to the current fetched row. An early
DMA-fetch bitmask records actual s-accesses for sprites 3-7, including reloads
of identical bytes. If offscreen emission finishes before the first s-access
(p-cycle phi2), the fresh row stays eligible for a later X match. If emission
overlaps the fetch, the guard stays in force. The bitmask is constant during
visible rendering, so live rendering, deferred replay and sprite-state rollback
share the same fetch history. Line start and reset clear it, and save states
preserve it.

`_renderSpriteSegmentForSprite` drives a per-sprite sequencer state
(`_createSpriteRenderState` / `_advanceSpriteSequencerState`) that persists
across cycle segments, so the incremental render resumes the shifter at the
exact X the previous cycle left off. `_spriteSequencerPixelInfo` resolves a
pixel:

- **hires**: 1 bit/pixel, sprite color,
- **multicolor** (`$D01C`): 2 bits → transparent / `$D025` / sprite color /
  `$D026`,
- **X-expand** (`$D01D`) doubles `pixelsPerUnit`.

`_drawSpritePixel` enforces **priority/inheritance** via
`spriteOwnerBuffer` (a pixel claimed by a lower-index sprite masks lower ones,
even when the higher one was hidden behind foreground) and
`graphicsPriorityBuffer` (the `$D01B` bit). `spriteVisibleBuffer` marks pixels
that actually reached output, so the column fixup (§8) doesn't pull a background
color through a visible sprite that happens to match the gfx RGBA.

Edge/variant passes: `_paintSpriteBoundaryGarbage` (the X=`$163/$164`
re-trigger garbage, matching the 6569 behavior),
`_renderSpriteSameLineHighX` / `_renderSpriteEndOfLineWrap` (high-X / wrap).

---

## 8. The rendering pipeline

The renderer never renders "from registers now". It renders from **per-cycle
register snapshots** taken at phi1 with staggered sampling offsets.

`graphicsPriorityBuffer` and `graphicsCollisionBuffer` alias the same line-sized
foreground buffer. Graphics rendering and fixups write through
`graphicsPriorityBuffer` once per foreground update. Sprite priority and
collision detection read that shared result. The mode-split fixup saves and
restores a single foreground copy alongside its pixel and border snapshots.

### Per-cycle capture
Hardware history (BA samples, idle-bus accesses, border flags and counters)
advances every cycle. Renderer payloads use three independent histories:
registers, matrix/color data and sprite fetch/display data. A changed payload
is copied into its preallocated snapshot slot. An unchanged cycle stores a
one-byte index of the snapshot it shares. Tracing and diagnostic access keep
dense per-cycle recording.

Sprite fields keep their typed views over one 96-byte buffer per snapshot.
Compact recording copies that buffer once, while dense recording keeps
individual field copies. Live state and each historical slot own separate
buffers.

The cycle-indexed `lineCycleRegs`, row and sprite arrays are diagnostic views.
Inspecting a view materializes the compact history and selects dense recording
for the rest of that line. Historical register patches use private buffers, so
patching a sample cannot change other cycles that share its original payload.
Tracing uses dense recording throughout.

On 6569, graphics span grouping tracks graphics-register versions independently
of sprite and IRQ writes. The 8565 keeps full-register equivalence for grouping
because its delayed register pipeline needs the narrower reference spans.

### Segments and the register-snapshot pipeline
`_buildCycleRasterSegment(cycle)` produces one cycle's 8-pixel render segment.
Which snapshot each field samples matters, because VIC subsystems latch at
different points in the pixel pipeline. The rule of thumb throughout: the later
the snapshot offset, the later the pipeline stage it models, the closer to the
beam:

| Field on `seg` | Snapshot | Why |
|----------------|----------|-----|
| `seg.regs` | cycle (+`regOffset`) | base / border color / XSCROLL |
| `seg.nextRegs` | +1 | `$D018` CB & bitmap base, sampled at the **g-access** cycle (§3.7.4) |
| `seg.modeRegs` | +1 default, **+2** via fixup | ECM/BMM/MCM take effect one char *earlier on screen* than CB |
| `seg.bgRegs` | live default, **+3** via fixup | `$D021-$D024` are **output-stage** (beam-timed, no 12px gfx-data delay) |

`regOffset` is `0` on 6569 and `-1` on 8565 (its extra pipeline cycle). The
incremental render can't read +2/+3 in time, so it renders with the +1 default
and the end-of-line **`_fixupColumns`** pass re-renders only the columns whose
mode (+2) or background-color (+3) window actually changed, merging the
corrected pixels. The merge is gated on `spriteVisibleBuffer` so it never
overwrites a visible sprite.

### Graphics modes (`_renderSourceColumn`)
All eight `ECM:BMM:MCM` combinations: standard text, multicolor text,
extended-background text, hires bitmap, multicolor bitmap, and the "invalid"
ECM+BMM / ECM+MCM modes that render black. Idle-state graphics
(`_renderOpenBorderIdleSpan`, `_fillSegmentBg0`) clock the `$3FFF`/`$39FF` idle
byte through the same sequencer with matrix data forced to 0 (§3.7.3.9).
`lineCycleCWriteCol` supplies the **column shift** for late idle→display
transitions (FLI / line crunch): VMLI lags the beam by the idle gap, so freshly
fetched columns are read shifted (`colorfetchbug`).

### XSCROLL edge filler (§3.7.3 shifter model)
Bauer's sequencer is an 8-bit shift register "reloaded with new graphics data
after each g-access", XSCROLL delaying the reload 0-7 pixels. Modelled
explicitly:

- **Line-start preload.** The first reload lands at canvas `32 + XSCROLL`.
  Until then the shifter is empty and emits "0" bits, which take the mode's
  **idle background**: `$D021` in text modes, the adjacent column's matrix low
  nibble in standard bitmap, black in the invalid modes and hires-bitmap idle.
  With CSEL=0 the widened left border covers the whole preload.
- **Drain zone.** Inside the line, each 8-pixel group's first XSCROLL pixels
  still shift out the **previous** g-access byte before the delayed reload. The
  split is observable only across a mid-line idle-fetch change (an ECM flip, a
  VIC bank switch, a VSP glitch flipping the idle byte).
- **Opened-right-border tail.** XSCROLL moves the whole 320-pixel stream, so its
  last XSCROLL pixels land at canvas `352..351+XSCROLL`, normally overlaid by
  the right border. When the cycle-56 CSEL trick keeps the border open,
  `_renderRightXscrollSpill` exposes the tail.

The pixel-level mechanics (which segment fields carry the two g-bytes, the
per-mode filler gates, bit-phase continuity) live in the source comments
around `_renderOpenBorderIdleSpan` and `_fillSegmentBg0` in `vic2-render.js`.

### Border re-color
Borders are painted on the **X-coordinate timeline** at line end by
`_recolorBorderRow` (incremental path), when the whole line's `$D020` history
is known, matching the border color's output-stage nature. Lines where `$D020`
never changes skip the pass, since repainting every border pixel in its current
color is a provable no-op. A per-line latch, `_d020WrittenThisLine`, gates the
pass. Only a value-changing write arms it, and it shares the grey-dot scratch's
lifecycle.

---

## 9. Borders & flip-flops (§3.9)

- **Vertical border FF** (`vBorderActive`, `_advanceVerticalBorderFlipFlop`): a
  two-stage set/latch run every cycle. Bottom compare arms the latch, top
  compare + DEN opens it, and cy 1 copies the latch into the live FF. Compare lines:
  RSEL=1 → 51/251, RSEL=0 → 55/247. Rule 4 (left-compare close on the same
  line) is the sole discriminator for the `vborder2-35/36` cycle-exact case.
- **Horizontal/main border FF** (`hBorderActive`, `_advanceHorizontalBorderState`):
  right-edge SET / left-edge RESET comparators, gated on the vertical FF.

The §3.14.1 **hyperscreen veto**: a right-edge SET pulse sits in a pre-FF latch
for 1-2 cycles, and a `$D016` CSEL write within that window that moves the
compare retroactively cancels it. Modelled as a **pending FF-transition queue**
(`_pendingFFTransitions`, evaluated at phi1 of the latch cycle by
`_evaluatePendingTransitions`). On invalidation `_vetoFFTransition` rewinds FF
state and re-renders the affected cycles (saving/restoring the sprite-line
snapshot so a re-render doesn't double-count). Segments straddling a border
edge are split by `_splitRasterSegmentAtBorderEdges`.

The PAL wide left comparator samples CSEL at cycle 17 phi1. A CSEL 1→0
write at cycle 15 or 16 phi2 therefore selects the narrow opening at canvas
x39. The pending left transition updates the captured split. The live renderer
repaints only x32..38 as border, preserving sprites from x39 and foreground
collision data under the border. Deferred rendering uses the corrected capture
on replay. Writes from cycle 17 onward cannot narrow an already open wide edge,
and a left RESET cannot close a main border that was already open.

The queue is allocation-free by design: entries are **pooled** (rented from a
free-list, reset to safe defaults, recycled on drain) and the queue is a
**stable-capacity array with a manual `_ffCount`** whose length never
oscillates, so the backing store is not reallocated every raster line on
engines that right-trim arrays. See the
[performance doc](PERFORMANCE-ANALYSIS.md).

---

## 10. Collisions (§3.8.2, §3.12)

Per-pixel detection during the sprite render (`_processSpritePixelCollision`):
- **Sprite-sprite (`$D01E`)**: `_latchSpriteSpriteCollision` ORs the writing
  sprite's bit into `spriteCollisionBuffer[pixel]`. If another sprite already
  marked that pixel, both bits commit.
- **Sprite-background (`$D01F`)**: `_latchSpriteBackgroundCollision` fires on a
  *foreground* graphics pixel (`graphicsCollisionBuffer`).

Both feed a **2-cycle visibility pipeline** (`_collPipeE`/`_collPipeF`, drained
by `_drainSpriteCollisionCommit` once per cycle *before* the CPU step): the 6569
makes a collision CPU-readable ~2 cycles after the pixel. Each stage also
tracks a **phi2-half** subset (`_collLateE`/`_collLateF`, the late 4px of the
cycle), so a `$D01E`/`$D01F` read clears the elapsed stage and the phi1-half
but *retains* the current stage's phi2-half, letting a back-to-back double read
still catch the read-cycle's late pixels (`spritevssprite`). The register
update (`_applySpriteSpriteBits` / `_applySpriteBgBits`) raises IMMC/IMBC only
on the `0 → non-zero` transition (§3.12). The pipeline **persists across raster
lines** (registers are sticky until read), so `_initRenderRasterLine` must not
clear it.

**Final-row gap** (`spritegap3`): a sprite whose X is reached after the cycle-58
display-FF drop shows nothing on its last line, so two such sprites do not
collide there. `_offCanvasSpriteSpriteCollision` erases the latched row and
restarts collision at a sprite-slot-dependent X in the right border.

### Known-open sprite deviations

All reviewed, demo-neutral, left unfixed. Pixel counts are the real diff against
each testprog's 6569 reference (one-row crop offset excluded).

| Testprog | Status |
|----------|--------|
| `spritex` `testsuite` | 2/28 fail (7, 14): mid-line `$D000` sprite-X comparator latch |
| `spritegap` `gap2` | only PAL reference is 8565R2, whose double gap (`$170` on, `$173`+(m−1)·`$10` off, `$17f`+(m−1)·`$10` on) is unmodelled. `gap3` passes |
| `split-tests/spritescan` | 307 byte diffs, all at raw X ≥ `$14c`: sprite-sprite collision in the border/wrap zone |
| `spritesplit` | 16/17 diverge, 264–2200 px: mid-sprite sub-cycle register split. `ss-xpos` is exact |
| `spritebug` 104/105/106 | 4 / 4 / 12 px: mid-sprite `$D01D` X-expand sub-cycle |
| `sb_sprite_fetch` 163/164 | 163 exact. 164 leaves 12 px on one row: high-X display-end turn-off |
| `spritefetchbug` | 270 px: high-X X-expanded multicolor fetch tail |

> One deliberate deviation: a DMA-start clears the sprite shift register, as a
> bleed-avoidance shortcut. Bauer §3.8.1 says it should survive. It does survive
> in the same-line X≥`$164` case that `sb_sprite_fetch` exercises
> (`test/vic2/vic2-sprite-sb-fetch-spec-test.js`), but not for ordinary sprites.

---

## 11. Interrupts & light-pen

`irqStatus` (`$D019`) / `irqMask` (`$D01A`), four sources:
- **bit 0, raster**: `_checkRasterIrq` at cy 1 (cy 2 for line 0), plus
  `_fireRasterIrqMidLine` for the immediate LOW→HIGH write case. The
  comparator is edge-triggered (§3).
- **bit 1, sprite-bg (IMBC)** and **bit 2, sprite-sprite (IMMC)**: from the
  collision commit path.
- **bit 3, light-pen** (`_latchLightpen`).

`irqHandler(asserted)` is the line to the CPU. `irqStatus` bit 7 is the "any
enabled source active" flag. `clearRasterIrq` / the `$D019` write path
acknowledge.

**Light-pen** (§3.11): negative-edge triggered on the LP pin
(`setLightpenLevel`, wired to CIA1 port-B bit 4 in `machine.js`). It triggers
once per frame (`_lpLatchedThisFrame`, re-armed at frame start), and
`$D013`/`$D014` latch LPX/LPY. An LP input held low across the frame boundary
re-triggers at L0 c1. The light-pen testprogs pass. Only an R1 silicon quirk at
the exact frame boundary is unmodelled.

---

## 12. Chip variants

Selectable at runtime (the UI button cycles them, no machine reset):

| `vicVariant` | Model | Distinguishing behaviour |
|--------------|-------|--------------------------|
| `6569` | original PAL NMOS (breadbin) | baseline, `regOffset = 0` |
| `8565` | late PAL HMOS (C64C/C128) | **1-cycle register-pipeline delay** (`regOffset = -1`), grey-dot artifact on same-value `$D02x` writes, VSP glitch address `$3807` |

The setter caches `_is8565` / `_regOffset` / `_vspIdleGlitchAddr` as primitives
so the hot path tests a boolean instead of comparing strings. `regOffset`
shifts every segment-builder snapshot read by one cycle: that is the entire
8565 pipeline-delay model.

---

## 13. Open bus & the internal data bus

`vicInternalBus` is the VIC's data-bus latch: reset to `$FF` at the start of
each master cycle, driven by VIC RAM/char-ROM fetches and CPU `$D000-$D3FF`
accesses. It sources the **sprite idle fetch** leak and open-I/O behaviour. The
idle-fetch sample point is in `phi2()` (after the CPU step), so a same-cycle
`STA $D0xx` leaks before the next cycle's reset. CPU accesses outside the VIC
register range do not drive this internal latch.

---

## 14. Renderer optimizations

Selective fixups, versioned capture and sprite idle skipping are always on.
Test-only reference implementations check them for equivalence, so the shipped
code carries no alternate implementations.

- **Selective fixups**: `_fixupColumns` re-renders only the columns whose
  mode, scroll or background-color sampling windows changed.
- **Versioned capture**: `_captureCycleState` shares unchanged register,
  matrix/color and sprite snapshots, and owned buffers keep historical values.
  `captureDedupVerify` adds a runtime cross-check.
- **Sprite idle skipping**: sprites with no visible work keep their required
  bookkeeping and skip pixel processing.
- **Scratch objects**: `_scratchRasterSeg`, `_scratchSpriteSeg`, split parts and
  per-pixel/cell return objects are reused in place.
- **Automatic line batching**: see
  [Automatic line batching](#automatic-line-batching) below.

### Sprite interval scheduling
At the start of a visible line, the renderer samples the eight display
latches. If all are clear it skips sprite pixel dispatch and same-cycle X
corrections. The two DMA checks at cycles 55 and 56 still sample the live
enable bits independently. A display turn-on at cycle 58 admits sprites on
that same line, including idle-fetched data at X ≥ $164. A turn-off leaves
the line eligible so a shifter can finish its last row. After a state
restore the renderer takes the full path until the next line.

Border rollback snapshots and collision-pipe drains remain independent of
this check. The VIC reserves the off-canvas collision buffer and a pooled
rollback snapshot when it is constructed.

During deferred replay, an unchanged sprite waits until the segment that holds
its next horizontal output position, or until cycle 58 once its shifter is
exhausted. A register or sprite-payload change wakes it at once. A pending
wrap, an invalid row or an uninitialized shifter keeps per-cycle processing.
On lines with displayed sprites, cycle 58 runs the wrap and off-canvas passes.
The off-canvas pass counts active shifters with a bit mask. It skips clearing
and scanning the collision strip when fewer than two remain, except when a
final row can clear an earlier collision. It checks opacity once per shifter
unit and tags each overlapping dot separately for early or late visibility.
Live rendering and tracing keep per-cycle dispatch for phi2 rollback.

Each segment spans eight pixels. Integer division of the next X position
by eight gives the segment offset from cycle 11. When resuming a sprite, the
low bits of the pixel offset give the phase within its current unit. A unit
spans one pixel, two with multicolour or X expansion, and four with both.

### Fetch-fed graphics
The renderer records 40 packed graphics/matrix/color samples per line. Live
rendering, deferred replay and correction passes all read them through the same
combined color/foreground decoder as the RAM-reading path, while mode and
background colors keep their output-stage timing. The captured bytes survive
RAM/DMA, bank and register writes, XSCROLL tails included.

Fetch-fed lines skip RAM-write watches and fetch-configuration catch-ups, but
keep the collision/IRQ observer drains. Save states keep the captured samples.
A save state without them uses the reference path until line wrap. The 8565
span guard covers its earlier register snapshots.

Cartridge and tracing lines use the reference renderer, and hardware bus
behavior is the same on both paths. Write-boundary tests use the hardware fetch
rules, because the reference renderer can re-read memory after the original
fetch.

### Automatic line batching

The per-cycle render pays a fixed dispatch/build/split cost on every cycle,
whatever the content: about 28% of frame time, varying by no more than ~6%
across raster_time_gp's scenes. Line-batch mode **defers pixel emission**.
Eligible lines defer output until line end or until a CPU observer needs it.
State capture, FF evaluation, the collision-pipe drain and every patch-up's
*state* rewrite still run per cycle, but nothing paints. The line is then
replayed in one burst through the *same* incremental machinery
(`_catchUpDeferredLine`). Tracing lines and lines with armed collision IRQs
render live.

- **At line end** (the common case): graphics are emitted as **maximal uniform
  spans**, one wide segment per stretch of cycles whose captured inputs are
  identical. `_spanExtends` checks graphics-version equality over `[c-1..c+2]`
  for compact 6569 history, register-snapshot pointer equality otherwise, plus
  idle-byte and per-cycle scalar equality. `_renderCycleSegmentGraphics`
  derives its columns from segment geometry, so widening `seg.end` is exact.
  Segments 15/53/54 stay solo (the CSEL border edges must remain single-edge
  per segment for the splitter). Sprites replay after the spans, with stable
  shifters eligible for interval scheduling. Collision-pipe drains keep every
  virtual cycle. That is order-safe, since graphics never feeds the pipe and
  sprite paints are segment-bounded.
- **Immediately on a mid-line observer**, i.e. anything that would let the CPU
  see render-derived state: a `$D019/$D01E/$D01F` read, a `$D01A` write arming
  the collision IRQs (armed lines render live outright), or `serialize()`.
  The reference path also drains on a fetch-config change (`$D018` base bits,
  `$D011` BMM, VIC bank) or a CPU write into the line's g-access RAM window.
  The RAM case is a fetch watch armed in `memory.js`. The renderer re-reads
  glyph/bitmap bytes at paint time, and beam-racing charset animation would
  otherwise reach the replay ~40 cycles later than the live paints saw it.

**Contract:** byte-identical to the live path at every *CPU-observable* point
(register read values, IRQ timing, line-end framebuffer rows). Mid-line
framebuffer state is not part of the contract (no C64 program can read pixels
back). Tests that inspect per-cycle rendering use the test-only
`forceLiveRendering()` helper. `vic2-line-batch-spec-test.js` locksteps
live vs deferred machines through collision reads at the detection cycle,
same-cycle sprite-X writes, rasterbars, armed IRQs and mid-line serialize.

The lockstep tests compare live and deferred output. The default renderer also
passes the full suite, screenshot comparisons and demo-status checks. Frequent
CPU observers reduce the gain from batching, but fetch-fed memory writes alone
do not force early rendering.

---

## 15. Debug / trace facilities

All behind `frameTraceEnabled` (off by default, with ~zero overhead when off,
toggled via `window.c64Trace`):
- Per-cycle border traces (`frameTraceHBorder`/`VBorder`).
- Per-line scalar snapshots of every interesting register (D011/D016/D015/
  D01C/D01D/D017/D01B/D010/D021/D012/D019/D01A/D020), sprite pointers,
  MC/MCBASE, Y-expand FF, sprite XY/colors, VIC bank, DMA/display state.
- Per-write logs for raster-IRQ-relevant registers + IRQ assertion/acceptance
  timestamps (interrupt latency across two snapshots).
- `_staleRowRenderHits`: a §3.7.1 invariant counter (renderer consuming row data
  while idle).

The optional `VIC_COLLISION_OVERLAY` captures the final graphics/sprite
collision buffers at visible line end without enabling tracing. The
presentation tints a separate RGBA buffer, and hardware state, raw pixels and
serialization stay unchanged. Its buffers are allocated only when it is
enabled, and reset/restore clear its diagnostic snapshots.

The project's private VICE-compare tooling (headless trace scripts, not in the
shipped tree) builds on these hooks.

---

## Optional captured fetch provenance

Monitor's frame recording rests on a bounded capture of one frame. A detailed
capture adds the register, fetch and output data that Monitor checks against
Bauer's rules. None of it changes what the emulator does (see
[Limits of capture](#limits-of-capture)).

### Bounded educational frame capture

`vic2-frame-capture.js` owns preallocated storage for a single PAL frame. A
request attaches `_frameCapture` to the VIC, waits for the next raster wrap,
then records exactly 312 × 63 cycles. While attached, capture forces dense
renderer history and live rendering, independently of console frame tracing.
It leaves the console tracing flag alone and does not reuse its accumulating
event arrays.

A capture records:

- **Cycle flags**: border gates, the bad-line condition, matrix fetches, bus
  arbitration and IRQ state.
- **Final line maps**: border and sprite coverage. A sprite owner can stay
  recorded behind foreground graphics, so the owner map does not prove what
  finally showed.
- **Sprite pointers, banks and DMA**, sampled at line end.
- **VIC writes and raster IRQ assertions**, in bounded typed event arrays.
  Writes made in the CPU phase also keep the dispatched opcode and instruction
  address. Other writers stay unattributed, and event links show the current
  code rather than claiming the memory is unchanged since the capture.

Overflow is reported. At the final phi2, after the last CPU write, capture
copies the completed framebuffer and removes its core hook. The facade hands
over this detached result once. Cancel, reset and state restore discard a
pending capture. No capture state is serialized, and no UI callback runs in the
cycle loop. Replay shows the final pixels against the recorded cycle slots. It
does not rebuild the video pipeline below cycle level.

### Detailed analysis capture

A detailed analysis capture also stores:

- the register and counter snapshot at the frame boundary, and the VIC model,
- per-cycle phi1 `$D011` and DEN-latch values,
- per-cycle CPU arbitration samples,
- a versioned sequencer block that copies registers, counters, sprite flags and
  IRQ state at the capture's usual observation point, after VIC work and before
  CPU access.

Each phase has a validity marker. The buffers are allocated before recording,
detached with the frame, and exist only for an explicit detailed capture.

After capture, Monitor applies its own Bauer predicates, with stable rule IDs
and explicit unknown or inapplicable results. Separate checks cover DEN
latching, bus windows, graphics counters, timed fetch addresses, sprite row
progression, IRQ masking and refresh.

### Fetch and output sources

Detailed capture records the actual VIC bus, matrix, graphics and sprite fetch
values through nullable observation points. Graphics events keep the matrix
code and colour nibble the fetch sample used. Final line buffers supply
foreground and visible-sprite masks apart from sprite coverage. These are what
the renderer recorded, not independent predictions.

For each recorded graphics paint, the per-pixel output map keeps the
output-stage byte, mode, bit offset, screen and colour data, and background
controls. Split-column corrections and the final merge keep the source that
belongs to the selected paint. Dense reference rendering tags these
renderer-source samples apart from timed bus fetches. Monitor decodes all eight
graphics-mode combinations itself and compares both colour and foreground class
with the recorded output. Mode, charset, scrolling and colour changes are
covered when those inputs are present. When inputs are missing or the output
conflicts, the result stays unresolved.

Captures without that output map use a conservative column-based fallback,
which needs agreeing source samples and stable graphics settings. Sprite source
tracing is separate. It rejects changing geometry or sources when the line-end
samples cannot pin down the exact attribution.

### Border and rule checks

The six border comparator checks use before/after gate samples. Final line gate
history supports the cycle-17 and cycle-56 CSEL cancellation checks. Full
border-mask replay is a separate check, limited to stable controls.

Raw transition records cover sprite shifting, expansion and colour selection,
collision detection and latching, collision read clearing, IRQ acknowledgement
and lightpen edges. The version-2 rule log also records register reads, ignored
writes, raster comparator inputs, collision IRQ states, MC reloads before
grouped fetches, sprite byte packing, lightpen rearming, and the actual memory
routes and bus values. Observers append to preallocated buffers only while
provenance recording runs, without changing emulator decisions or replacing hot
methods. Identical raw records within one cycle are merged, and records with
different inputs stay separate.

### Limits of capture

Grouped sprite reads do not confirm the timing of each half-cycle fetch or the
exact sprite X-comparator phase. The rendering-stage display flag does not show
logical display entry before cycle 14, so the capture cannot settle that
interval. Analog output, unstable VMLI behaviour and output effects that are
not recorded are also outside what capture checks.

The split between renderer-source samples and timed bus fetches only affects
what Monitor shows and explains. It does not change the renderer's source
selection, memory reads, pixel output or emulated timing. Observation points
record values from operations that run anyway, and only while provenance
capture is active. State and framebuffer equivalence tests compare captured and
uncaptured runs. Recording can take more host CPU time, which is separate from
emulated C64 timing and behaviour.

---

## 16. Key invariants & gotchas (quick reference)

- **VIC acts before CPU**: phi1 logic in `clock()`, same-cycle CPU-write
  reconciliation in `phi2()`. A cycle-N write is visible to VIC at N+1.
- **The matrix line buffer is retained** across lines *and* frames, never wiped
  at the frame boundary.
- **Snapshot offsets**: background colors are output-stage (+3), mode bits +2,
  `$D018` CB / bitmap base +1 (g-access). Get them wrong and mid-line splits
  shift by a character.
- **Collisions are visible ~2 cycles late**, sticky across lines, cleared
  phi-resolved by a read (the read cycle's late half is retained).
- **`displayEnabled` ≠ live DEN**: latched from raster `$30`.
- **Don't reset sprite DMA/display at the frame boundary**: a sprite mid-display
  when raster wraps 311→0 carries into the next frame's top border.
- **Canvas row `r` = raster `r+15`**. VICE reference PNGs are cropped one row
  off (`row0 = raster16`), a recurring source of "1px" false diffs.
