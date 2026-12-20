<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: How the Virtual Breadbin 3D viewer works: a three.js scene of the C64, 1541 and 1702 monitor, with the live emulator picture on its screen. -->

# Virtual Breadbin 3D viewer (`src/vibes/retrovibes.js`): Architecture Overview

Virtual Breadbin is a browser-window-filling [three.js](https://threejs.org/) scene
that shows the Commodore 64 as a 3D model (the breadbin, a 1541 disk drive and a
1702 monitor) in one of five built-in scenes, with the **live emulator picture
playing on the modelled monitor's CRT**. Drag to rotate, scroll / two-finger
pinch to zoom, double-click to power the machine on, Esc or the ✕ to close.

![Virtual Breadbin: a spotlit scene, with the live C64 `READY.` screen playing on the modelled 1702 monitor.](/screens/c64rdy-3d-vibes-v5.webp)

> Just want to *use* it? See [Getting started](GETTING-STARTED.md) §7 and the
> [Features](FEATURES.md) tour. This document is the implementation deep-dive.

The whole viewer is the `ModelViewer` class, constructed once around the
`#model-viewer-overlay` element. It is self-contained: `src/main.js` only ever
calls `open()` / `close()` and wires a handful of callbacks (§9). The WebGL
context, the glTF model, the scenes, the post-processing and WebXR all live
inside `ModelViewer`. It shares one trait with the powered-off attract
animation in `src/vibes/pausedemo.js`: both **lazy-import three.js** on first
use, so the library never bloats the main bundle (§10).

The glTF model is *"Commodore 64 || Computer (Full Pack)"* by **dark_igorek**,
**CC BY 4.0**, credited in the overlay's ⓘ model-credit popup.

## 1. Opening & closing

The **Virtual Breadbin** button (`#btn-vibes` in Controls) opens the viewer. Its label shortens to **BREADBIN** on narrow panels. `main.js`
lazy-imports the module, builds the `ModelViewer` once, then calls `open()`:

- `_enterBusy()` pauses + mutes the machine (§9) for the heavy transition.
- `_ensureRenderer()` builds the `WebGLRenderer` + its canvas, the shared IBL
  cubemap and the canvas-level input/XR/context-loss listeners **once for the
  app lifetime**, reused across every open/close.
- `_initGL()` builds the per-open scene/camera/controls/composer (§2), once per
  open cycle. Teardown resets its flag.
- The overlay is unhidden and `overlay.requestFullscreen()` is requested inside
  the click gesture (true fullscreen past the browser chrome). It falls back to
  the CSS full-viewport overlay if the browser refuses.
- `_loadModel()` loads the GLB (§8) while the current scene's optional
  `preload()` fetches its own files (the Bedroom 1984 assets, §5), and waits for
  both, so the C64 never appears in an empty scene. Only the scene that started
  the load can attach the model, report progress or end the pause on failure.
  Late models are disposed when the scene has closed or been replaced.
  The page's own tick draws the view, and three is given only
  the callback a headset session calls per frame (see "One loop" below).

Closing happens three ways, all routed to the idempotent `close()`: the ✕
button (`#btn-model-viewer-close`), **Esc**, or **exiting native fullscreen**.

- Esc is an escape-stack layer pushed by `open()`, so the overlay outranks any
  dialog beneath it. There is no `keydown` listener of its own, and other keys
  stay live, so you can type and watch the result on the modelled TV.
- A `fullscreenchange` handler closes the viewer when fullscreen is lost,
  unless it was left deliberately to enter VR or AR, or a session is being
  requested or presents.

`close()` persists the camera, hides the overlay, exits fullscreen, stops the
loop (`_stopLoop()`), then `_teardownGL()` disposes the per-open scene while
**keeping the renderer and its GL context alive**. The next `open()` rebuilds
only the scene and reloads the model onto the same context. The module-level
procedural texture caches and the IBL cubemap survive (tagged `_shared`),
resident across opens.

**Why the context is kept**: WebKit does not reclaim a discarded WebGL
context's memory (`forceContextLoss()` is not honoured there). A context per
open lets a few enter/exit cycles climb into the gigabytes and trip Safari's
"significant memory" tab reload.

**What teardown frees instead**, explicitly, via `_disposeObject()`: geometry,
materials **and their textures**, each post-processing pass's render targets
(three's `EffectComposer.dispose()` frees only its own ping-pong targets, not
the passes), reflector/shadow-map render targets, and instanced buffers. A
render target that only its owner's shader knows is reached through that shader
(`disposeRenderTargets()` in `vibes-scene-common.js`, by the link three keeps
from a target's texture back to the target). Two such targets are
`THREE.Water`'s mirror in the IK+ scene and Starry Plain's baked sky. A lost
context is recovered by a `webglcontextrestored` handler that rebuilds the open
scene.

## 2. The three.js scene

`_initGL()` builds the scene once per open, on top of the renderer and IBL
cubemap that `_ensureRenderer()` made once for the app lifetime:

- **Renderer**: `WebGLRenderer({ antialias: true, alpha: true })`, cleared with
  alpha 0 so the CSS backdrop shows through a scene without a sky texture,
  `SRGBColorSpace` output, `ACESFilmicToneMapping` at exposure 1.05,
  soft shadow maps (`PCFShadowMap`). `renderer.xr.enabled = true` (§7). The
  pixel ratio is the display's, up to the current quality step's cap and no
  more than the pixel budget allows (see "Quality" below).
- **Environment (IBL)**: `RoomEnvironment` is baked once into a PMREM cubemap so
  the glossy / clearcoat surfaces catch real reflections. Its strength is set
  per scene via `scene.environmentIntensity` (`envInt`).
- **Camera**: `PerspectiveCamera(45, 1, 0.01, 2000)`, parented in a `_rig`
  group. The rig stays at identity on desktop (camera local space == world
  space), so it is transparent to `OrbitControls` and framing. VR moves the
  whole viewer by moving the rig (§7).
- **OrbitControls**: left-drag rotate, wheel / pinch zoom, right-drag pan,
  damping 0.08 for inertia. `zoomToCursor = false` so the dolly runs along the
  camera→target axis (§3). A slow idle auto-spin (`autoRotate`, speed 0.35) is
  restored from its saved state and yields to the user on drag (§6). `_loop`
  passes the time since the previous frame to `controls.update()`, so the spin
  turns at one speed on a 60 Hz and a 120 Hz display.
- **Post-processing, full composer** (wrapped in try/catch → plain render on
  failure). On a computer, an `EffectComposer`: `RenderPass` → `FocusPass` →
  `VolumePass` → `GTAOPass` → `UnrealBloomPass` → `OutputPass` (tone-map +
  sRGB) → `SMAAPass` → `ShaderPass(GradeShader)`. The volume, occlusion and blur
  passes run only for a scene that asks (`volume`, `ao`, `dof`, see Foggy
  Spotlight below). Bedroom focus and Spotlight smoke each read the depth
  texture from the main render. SMAA stores its two edge flags in RG8 and its four
  blend weights in RGBA8. The main colour buffers stay floating point.
  When post-processing applies at all is in §5.
- **Post-processing, low-power `LeanComposer`** (`vibes-grade.js`). A low-power
  device (a coarse pointer, or four cores or 4 GB at most) draws the scene once
  into one four-sample half-float buffer, then runs `OutputGradePass`, which
  does the tone mapping, the sRGB conversion and the grade in one fullscreen
  pass onto the canvas. That is two full-frame draws where the full pipeline
  has six, with the multisampling standing in for SMAA and no bloom.
- **The grade.** `GradeShader` and `OutputGradePass` share one grade
  (`GRADE_BODY`): a gentle cinematic grade (edge chromatic aberration, vignette
  and film grain) running on the final sRGB image. Its `uTime` (grain) is
  advanced each frame in `_loop`. It runs after SMAA, so the changing grain
  never reaches SMAA's edge detection and static edges stay still. Each scene's
  `grade` sets `aberration`, `vignette`, `grain` and optional split-tone
  colours. `_applyScene` resets all grade uniforms on each switch, including
  explicit zero values. Foggy Spotlight has almost no chromatic aberration and
  minimal grain. IK+ Sunset and Bedroom use restrained, separate settings.
  Bloom parameters are also overridden per scene.
- **Quality** (`vibes-quality.js`). The drawing buffer, and with it every
  post-processing buffer, never holds more than a 4K picture's pixels
  (`PIXEL_BUDGET`): laptop screens and 4K monitors keep ratio 2, and 5K and 6K
  screens draw at less. `qualitySteps()` lists what a view gives up when it
  cannot keep up, mildest first: pixel ratio 2, then 1.5, then 1, then the
  bloom, then smoke, contact shadows and depth of field. A low-power device starts at ratio 1.5
  without bloom and extras. `QualityGuard` takes each drawn frame's time from
  `_loop` and steps down when the median of a run stays above 40 ms, so a 30 Hz
  display is not mistaken for a slow view. It skips caps that the display or
  pixel budget already meets. It stops watching once a run keeps up and
  measures again on a scene, viewport size or pixel density change, keeping
  the level reached while the page lives. A software rasteriser never steps, since no step makes it keep up
  and the screenshot tools need the whole picture. `?VIBES_QUALITY_GUARD=0`
  turns the guard off.

## 3. Framing, zoom-to-monitor & the persisted camera

`_frameModel()` measures the model's `Box3` + bounding sphere and pulls the
camera back to `dist = (r / sin(fov/2)) × 0.56`. The sub-1 factor crops
slightly into the sphere so the flat C64 silhouette fills the frame. It sets the
dolly limits (`minDistance = r×0.2`, `maxDistance = dist×4`) and near/far to
suit.

The default view orbits and dollies around the **live screen**: the orbit
target is the centre of the `monitor_screen` mesh. Because `zoomToCursor` is
off, zooming moves the camera straight toward the monitor, and the CRT is the
star. If a saved view exists it is restored instead (dolly limits are widened
so the saved distance is not clamped away). Five small `localStorage` keys
persist viewer state:

| Key | Holds |
|-----|-------|
| `c64emu.modelViewerCamera` | camera position + orbit target (`_saveCamera`, on the controls `end` event and on close) |
| `c64emu.modelViewerScene` | active scene, by name (§5) |
| `c64emu.modelViewerFog` | Foggy Spotlight's fog switch, `'0'` when off (§5) |
| `c64emu.modelViewerAutoRotate` | idle-spin on/off (§6) |
| `c64emu.modelViewerStudio` | Studio mode on/off (§6) |

## 4. The live screen: emulator framebuffer → CRT texture

This is the defining integration: the running C64 picture appears **on** the
modelled 1702's glass. `_wireScreen()` sets it up and `_updateScreen()`
refreshes it every frame:

- **`_wireScreen(root)`** finds the mesh carrying the `monitor_screen` material
  and recomputes clean planar UVs from the glass geometry (local X→u, Y→v) so
  the framebuffer projects onto it upright and undistorted.
  - It creates a `THREE.DataTexture` of **384 × 272** (the VIC-II canvas, see
    [VIC-II](VIC2-ARCHITECTURE.md)) in `RGBAFormat` / `UnsignedByteType`,
    `SRGBColorSpace`, `flipY = true`.
  - Magnification is `NearestFilter`, for crisp chunky pixels up close.
    Minification is trilinear with mipmaps and the renderer's highest
    anisotropy, since point-sampling a shrunken picture makes one-pixel font
    stems crawl as the camera moves.
  - The texture is wrapped in a
    `MeshBasicMaterial({ map: tex, toneMapped: false })`, **unlit and
    tone-map-exempt**, so the screen reads as a self-emitting CRT at the true
    VIC palette, untouched by the scene's lighting or ACES grading.
  - A CRT effect (horizontal scanlines, corner vignette, gain) is injected via
    `onBeforeCompile`, after the material's own sRGB decode. Its output is
    capped at 1.0, and every scene's bloom threshold is at least 1.0, so the
    picture never glows.
  - The mesh's original material and atlas UVs are kept so the powered-off
    monitor can be restored exactly as shipped.
- **`_setScreenLive(live)`** swaps the glass between the live-feed material
  (+ planar UVs) and the model's original material (+ atlas UVs), in lockstep.
- **`_updateScreen()`** (called first thing in `_loop`) asks the screen provider
  for the current frame.
  - `null` (machine powered off) → `_setScreenLive(false)`, the untouched glass.
  - Otherwise it goes live. Only when the framebuffer array reference changes
    (the machine is re-created on power / reset) does it re-point `tex.image`
    at the new buffer.
  - It flags `tex.needsUpdate = true`, so the bytes re-upload and the mipmaps
    rebuild, only when the provider's `serial` has moved. The view draws at
    display rate, the machine makes 50 pictures a second, and a paused machine
    makes none.
  - At 10 Hz it also samples a fixed 16 × 12 pixel grid, converts the sRGB
    bytes to linear light and records average colour + luminance.
- **The CRT area light.** Foggy Spotlight and Bedroom use that allocation-free
  result through `vibes-crt-light.js` to tint and brighten a smoothed,
  outward-facing CRT area light. Smoothing uses elapsed time. Black, missing or
  powered-off pictures fade to zero light. Area dimensions track the glass, and
  intensity is luminance, which needs no model-scale compensation. Bedroom uses
  a gentler strength, independent of its decorative television's own flicker.
  Neither emitter adds a mesh, shadow map or post-processing pass.

`main.js` supplies the provider via `setScreenProvider()`, reusing one
`{ data: vic.frameBuffer, width: 384, height: 272, serial }` object while the
machine runs, or returning `null` otherwise. `serial` is a counter `main.js`
advances each time it has a new picture to show. A provider that leaves it out
gets an upload on every frame.

### One loop

The emulator and the view share one tick, `rafLoop` in `main.js`: it runs the
machine's frames, then calls `renderFrame(time)`. The view's screen therefore
shows the frame just made, and the order cannot change with which of two loops
happened to register first. `setFrameDriver(start, stop)` is how the view asks
for that tick: `start` on open, so it also runs over a paused or powered-off
machine, and `stop` on close, which ends the tick when the machine is off. A
hidden tab draws no view frame. Without a frame driver the view falls back to
three's `setAnimationLoop`.

While the view covers the page, `main.js` does not draw the machine's picture
on the page canvas underneath (`coversPage()`), and draws it once when the view
closes. It also sets `body.vibes-open`, under which the page's own animations
are paused (`styles-vibes.css`). Nothing over the view uses a
`backdrop-filter`: the view changes every frame, so such a blur would be redone
every frame. In VR and AR the overlay steps aside and the session calls `_loop`
per frame through `renderer.xr.setAnimationLoop`. VR shows the page again. AR
does not (`coversPage()` stays true), so the machine's picture is not drawn
there.

A headset may stop the page's animation frames while it presents, so the XR
frame runs the machine: `_loop` calls the frame driver's `tick(now)` before the
screen upload, and `rafLoop` skips the machine while `drivesMachine()` is true.
`_machineTick` clamps a negative step to zero at the hand-over.

## 5. Scenes (moods)

Each entry in the module-level `SCENES` array keeps the **same model + camera**
and only changes the lighting, surroundings and backdrop.

- A scene's `build(group, ctx)` adds its lights and props to a group that is
  torn down wholesale on switch, and an optional `animate(group, t)` runs each
  frame.
- `envInt` scales the IBL. A scene may replace the shared neutral
  RoomEnvironment PMREM with its own via `envMap(renderer)` (IK+ bakes one from
  its sunset sky).
- `bg` / `fog` / `tone` / `exposure` / `bloom` tune the look.

The first visit opens Bedroom 1984. The 🎬 button (`#btn-model-viewer-scene`) calls `nextScene()` →
`_applyScene()`, which disposes the old group, builds the new one, applies its
env-intensity / tone-mapping / background / fog / bloom, and persists the
scene's name. `vibes-scene-pref.js` reads it back. It also accepts a scene
stored by position, mapped against the scene list that position referred to, so
a remembered scene survives scenes being added or removed. A removed scene
opens as the one that replaced it (Spotlight as Foggy Spotlight).

| # | `name` | Backdrop / mood | Post pipeline |
|---|--------|-----------------|---------------|
| 0 | **Bedroom 1984** | modelled bedroom at night with a desk lamp, live monitor spill, a television and moonlight through the blinds | **full composer** with optional VHS |
| 1 | **Synthwave** | neon highway driving toward a banded sun behind cloud streaks: wet mirror road, modelled palms and contoured mountains (a GLB, below), twinkling stars, a shooting star | **full composer** (bloom on neon pushed past 1.0, Khronos PBR Neutral tone mapping), a sunset IBL via `envMap`, inverse-square neon lights scaled by model radius squared |
| 2 | **Starry Plain** | dark Tron-grid plain: scanner ripple, star layers, a procedural Milky-Way band, shooting stars | basic, raw tone map |
| 3 | **Foggy Spotlight** | Cycles-baked studio floor (a GLB, below): theatre spotlight, stage smoke in the beam (switchable), beam dust, live monitor spill | **full composer** with smoke and contact shadows, Khronos PBR Neutral tone mapping, a Cycles light probe via `envMap` |
| 4 | **IK+ Sunset** | stone courtyard at dusk: torii and low sun over reflective water, autumn maple, layered headlands | **full composer** (bloom + warm halation + dusk split-tone grade), cool-shadow sunset IBL via `envMap`, ACES exposure 0.66, purple haze fog |
| 5 | **Your Room** | the user's own room, from an AR room scan trained into Gaussian splats (only once one is loaded, below) | basic, Khronos PBR Neutral tone mapping, splats drawn by Spark |

Scenes flagged `basic` render with a plain `renderer.render` and bypass the
composer. The post pipeline (§2) runs for the non-basic scenes (**Synthwave**,
**Foggy Spotlight**, **IK+ Sunset**, **Bedroom 1984**).

Starry Plain also uses raw tone mapping and bakes its glow into its own
shaders. Its Milky Way band depends only on the direction looked in, so the
first frame draws the sky above the horizon once into a half-float texture
(4096 × 1024, or 2048 × 512 on a low-power device), and the dome looks it up
from then on.

Backdrop gradients are cached equirect `CanvasTexture`s. The procedural props
(star sprites, sunset sky/sun, water normal map, checker floor) are built once
and cached at module level.

### Synthwave

- **Neon that glows.** Grid lines, road rails, the sun and the chevrons are
  pushed past 1.0 in linear light, so the bloom (threshold 1.0) catches only
  them and the live picture stays crisp. The shaders' colours are written in
  sRGB and turned linear (`lin()`) before that, since the composer treats
  shader output as linear.
- **Wet mirror road.** The road is a `Reflector` refreshed at 30 Hz through
  `cacheWaterReflection`, smeared slightly along the road and kept to bright
  reflections, strongest at grazing angles. Low-power devices draw a painted
  sun streak instead (the viewer passes `lowPower` to `build()`).
- **One driving speed.** Grid, road marks, palms and chevron signs all move
  toward the viewer at `FLOW` model radii per second, the props looping from
  the far fog to just behind the setup.
- **Modelled scenery.** `public/models/synthwave.glb` (Blender, in model radii
  around the model's centre) holds three palms, cloned for the fourteen that
  drive past with a rim-lit silhouette material, the two flank mountains, their
  coarse contour grids (drawn as lines along the grid's axes, `gridLines()`),
  and the rear range. `preload()` fetches it so the scene arrives whole.
- **City skyline.** `makeSkyline()` builds two seeded rows of towers, taller
  toward the sun, between where the palms appear and the sun, and merges them
  into one mesh. One shader draws everything on it from world position and a
  per-tower attribute (seed, roof height, trim). Windows switch on and off
  every 23 s or so and fade to their average below a pixel, so they never
  shimmer. Some rooftops get a pink or cyan neon rim, and the tallest towers a
  spire with a blinking beacon, both pushed past 1.0 to bloom. It costs no
  measurable GPU time.
- **Fixed layout.** Stars, palms and towers are placed from seeded sequences,
  so the scene looks the same on every visit.

### Foggy Spotlight

A theatre spotlight with stage smoke in its beam, photographic. Its surroundings
come from files in `public/models/`, made in Blender around the C64 model, which
is never moved:

- **Baked floor.** `spotlight_real.glb` holds a worn studio floor whose light
  (the lamp's pool, the machine's soft contact shadows and its bounce) is baked
  in Cycles into a 1024 px emissive map. It is a smooth bake, which 2048 px did
  not improve. Its base colour is black, so the live lamp adds only glints off
  the roughness and normal maps, never a second pool. Those two maps are one
  seamless 1024 px tile repeated three times across the floor
  (`KHR_texture_transform`). `spotlight_real_small.glb` halves the tiles. The
  file also holds the hanging lamp, and `Light Key` / `Light Key Target`
  markers carry the live light's intensity (candela), angle, penumbra and
  colour as extras.
- **Light probe.** `spotlight_real_env.hdr`, 512 px for both builds, is a Cycles
  equirect taken from the computer's centre with the computer and the lamp's
  lens hidden. As the scene's `envMap` it gives the machine the studio's bounce
  light and reflections. `tone: 'neutral'` keeps the live picture's blue
  saturated.
- **Smoke.** `VolumePass` (`vibes-volume-pass.js`) ray-marches the key light's
  cone against the scene depth at no more than 800 px wide, lit with
  inverse-square falloff, penumbra, Henyey-Greenstein scattering and the
  light's shadow map, so the machine casts a wedge through it. The screen's
  RectAreaLight lights it too, as a Lambertian panel in the live picture's
  colour (`screenGlow` times its physical share). Density is domain-warped 3D
  noise that drifts and settles toward the floor. Without the pass (low-power
  devices) the scene draws an additive cone instead.
- **Fog switch.** On devices that run the smoke, a button under the framer
  (`#btn-model-viewer-fog`, shown only for a scene with `volume`) turns the
  smoke off and on. `setFog()` drops the pass and shows the scene's stand-ins
  (`userData.fogStandIn`, the additive cone), so with the fog off the scene
  looks as it does on a phone. The choice is remembered, on unless turned off.
- **Contact shadows.** `ao` turns on a half-resolution `GTAOPass`. A scene lists
  its see-through effects in `userData.noDepth` so the pass does not treat them
  as surfaces. Bedroom 1984 focuses on the orbit target with a single
  fullscreen draw before contact shadows. Both effects require the large model,
  the desktop composer and a quality level with extras enabled.

### Bedroom 1984

Bedroom 1984 is built from a model file too: `public/models/bedroom.glb`,
modelled in Blender. The viewer places the C64 as in every scene, and the room
is fitted around it (carpet 0.72 m below the model, `R * 1.04` world units per
metre, the room 6 cm behind the model's centre so the monitor's cables lie on
the desk). `vibes-scene-bedroom.js` loads it.

Both model sizes join the carpet panels at the threshold on load and allow
5 mm for the pile above the landing floor. Static room meshes keep their
local transforms. Opaque surfaces draw in groups by shader features to
reduce light uploads. Transparent surfaces keep their depth order.

The Cycles bake combines soft shadows, light from the landing and window, and
warm spill from the lamp. The upper seven eighths of `bedroom84_light.webp`
(or `bedroom84_light_small.webp`) use the room's existing lightmap coordinates.
At load time the viewer maps the curtains and duvet into the bottom strip
using their weave coordinates. This keeps one 2048 or 1024 px lightmap.
The matte desk has a separate contact shadow map. The desk lamp casts
across the computer. A warm spotlight in the frosted ceiling dome replaces
the lamp fill and uses a cached 512 px shadow map. The TV lights the
back corner. Only the large model samples wood grain for surface relief.
The contact map stores occlusion in red and varnish wear in alpha. The
room lightmap includes light through the blinds, the landing spill and
carpet wear. The listing, book cover, lamp switch, score slip, price
sticker and disk labels share one print texture. The four movie posters
and the corkboard share another. The open door carries a separate
[Kraftwerk concert poster](https://eil.com/shop/moreinfo.asp?catalogid=827593)
from Würzburg in 1981. All five posters share one batch of nail heads.
The machine and bedroom GLBs stay intact.

`vibes-bedroom-window.js` shapes both curtains around the suspension rings
before assigning the cloth lightmap. The pole, rings, sill and slats share
one mesh that replaces the pelmet. The original slats are removed from
the corkboard batch. The small model uses fewer vertices for folds and rings.
The window pane skips depth passes. On large models its shader estimates
reflections from the view ray, room lights and the live CRT colour.

`vibes-bedroom-props.js` combines the closed handheld, skateboard, wardrobe
and pegs with the stereo in one draw. `vibes-bedroom-stereo.js` draws
the tape windows, dial and speaker grilles into the same texture at load
time. The [Sharp GF-777](https://www.thehenryford.org/collections/explore/artifact/494532)
sets the dimensions. The drivers use revolved profiles and the cassette
doors stand proud of the faceplate. `vibes-bedroom-floor.js` adds the disks,
joysticks, toys and folded paper to this batch and its texture. The clothes use a separate curved mesh and a
size-specific denim texture with an alpha cutout. `vibes-bedroom-tv.js`
moves the television, aerial, player, bench and light to the back wall.
The sunset and car are painted once. Only the road markings and scanner
change when the powered TV refreshes its canvas.

The large model meters the lamp and CRT by their projected positions and
apparent sizes. The final grade eases the exposure, softens the frame
edges and compresses highlights without another render pass. Small models
and reduced quality bypass this treatment.

`vibes-bedroom-details.js` bends the paper and bedding at load time. The
clock checks local time once a second and uploads only changed minutes.
The small room omits the dust, wax motion, curtain sway, headlight sweep and
view-dependent lamp and blind reflections. The large room shares one time
uniform for the motion, held still when the quality guard drops the accent
lights. Reduced motion skips these animations. The plastic tint and glass
reflections use temporary shader hooks on the viewer's materials. Detaching
the room for AR suppresses them. Switching scenes restores the hooks.

The VHS switch is available only in Bedroom 1984 with post-processing.
The desktop and low-power renderers mix the tape signal in the final shader.
Friday Night adds warm highlights at a 70% mix. Rental Copy uses a 40% mix
with faded colour, dropouts and a rolling tracking band. Both sample the
picture at seven points along a scanline and update noise at 25 Hz. The third
press restores the standard grade. Switching scenes keeps the selected preset
but disables the effect outside Bedroom 1984.

- **Two builds.** `bedroom.glb` (~2.8 MB) and `bedroom_small.glb` (~1.2 MB,
  512 px textures, lighter cloth) follow **3D MODEL** like the C64 model does
  (§8), through `wantsLargeModels()`. Both are meshopt-compressed and decoded by
  three's `MeshoptDecoder`. Draco is never used.
- **Packed for few draw calls.** The export flattens the room and joins every
  untagged mesh that shares a material into one, about 100 draws in place of
  some 300. Untextured opaque materials carry their colour in the vertices, so
  those that differ only in colour become one material and one draw, and every
  such material needs the same shader variant. Each object's mesh is
  simplified within 0.4% of its size (0.1% for the cloth, whose folds show
  coarse steps first), and colour maps and data maps (normal, roughness) are
  encoded as WebP at separate qualities. GPU instancing is not used: its
  shader variants cost compile time on the scene switch and save no bytes
  once repeated props join their material's mesh.
- **Loaded with the model.** The scene's `preload()` fetches the room's files
  once each and decodes nothing. `build()` parses them inside the pause the
  viewer puts around an open or a scene swap, since a parse holds the main
  thread and would starve the sound of a running machine. The scene is drawn
  only once its build has settled, so opening the viewer on the bedroom shows
  room and computer together. Switching to it with the 🎬 button keeps the
  current scene on screen until the room is ready and then swaps whole.
  `LOADING SCENE…` appears only if that takes longer than 300 ms. Clicks while
  it loads step on to the next scene.
- **Scene tags.** The scene reads glTF node extras (three's
  `userData`) and never looks a node up by name, since joined meshes keep no
  names. Empty nodes tagged `extras.marker` (`room-origin`, `lamp`,
  `lamp-target`, `moon`, `moon-target`, `tv`, `clock`, `lava`, `beam-start`,
  `beam-end`) place its real-time lights. Bedroom 1984 also uses surface
  colours and file-space bounds to isolate props inside joined meshes.
  `extras.tvScreen` marks the TV picture, and `extras.castShadow` or
  `extras.receiveShadow` set to `false` opt a node and the meshes under it out
  of shadows.
- **Baked bounce, live direct light.** The room uses one lightmap for
  indirect light. The desk lamp, ceiling light and moon cast cached shadows.
  The TV, alarm clock and lava lamp have short-range lights.
- **Single-pass transparency.** Transparent double-sided materials (cassette
  cases, the smoked window) get `forceSinglePass`. three.js otherwise draws them
  in two passes by flipping `material.side`, which re-checks the shader program
  and re-uploads every light uniform on each pass of every frame.
- **Offline.** The service worker serves the GLBs and lightmaps cache-first from
  the model cache (`c64emu-models-v4`) under fixed names, so replacing one of
  these files needs that cache's name bumped in `src/sw.js`.

Bedroom and Foggy Spotlight set `staticShadows`. `vibes-shadow-cache.js`
watches the casters, their ancestors, shadow lights and light targets.

- Transforms, visibility, vertex/index buffer versions, instanced matrices and
  shadow camera parameters invalidate the maps.
- Camera orbit, light intensity and non-casting dust do not. Nor do vertex
  uploads on a mesh marked `userData.steadyShadow`: the keyboard, whose caps
  sink too little to show in its shadow.
- Scene switches rebuild dependencies and request fresh maps. Reparenting
  tracked objects rebuilds the dependencies too. Code adding casters to a built
  scene must call the cache's `rebuild()`.

A scene whose casters move only slowly sets `shadowHz` instead
(`ShadowThrottle`): its maps refresh at that rate rather than every frame. IK+
uses 10 Hz, since only the maple's sway moves a caster, and at that rate the
sway shifts its shadow by a fraction of a texel per refresh.

IK+ (water) and Synthwave (road mirror) refresh their offscreen reflection at
30 Hz at full quality. On the first quality reduction IK+ caps the mirror
at 512 px. It refreshes at 15 Hz once bloom is off and drops to 256 px on
the final step. A resize invalidates the cached reflection. In Bedroom 1984
the final step hides the clock and lava lamp point lights while keeping their
glowing surfaces and the live desk and screen lighting. On a low-power device IK+'s mirror is
256 px and refreshes at 15 Hz (`waterMirror()`), and Synthwave paints its road
without one. The water's wave time advances every display frame. Projection
changes and XR eye renders bypass the rate limit. Outside XR the viewer
refreshes the mirror before the main render, not inside it: three keeps one
light state per render nesting depth, and a nested mirror makes every lit
material rebuild its program parameters each frame.

Every draw costs three a round of matrix and colour uploads that allocate, so
IK+ builds its props from many primitives and then folds the still, opaque
ones into one mesh per material and shadow setup (`mergeStatic` in
`vibes-scene-common.js`). The swaying maple merges within its own group, and
what animates on its own (gulls, falling leaves, the fish) and what blends
(ripples, foam) keeps its own mesh. Starry keeps one hidden meteor, reusing its
geometry, material and direction vector. Its maximum lifetime is shorter than
the minimum spawn interval.

### Your Room

Experimental, and off unless the `roomScan` switch is on (`?ROOM_SCAN=1`). A
room scan (§7) trained into Gaussian splats by a trainer that keeps the
dataset's world frame, such as Brush, lies in the AR session's space. The
trained `.ply` and the scan's `.zip` (or `transforms.json`), dropped on the
viewer or picked with the room button in either order, add Your Room to the
scene list until the page closes (`_onRoomDrop()`).

`vibes-room-rules.js` holds the pure parts. `cropSplatPly()` keeps the visible
splats within 2.5 m across and 1.5 m up or down of the machine, dropping the
haze a trainer leaves along empty rays. `roomPlacement()` inverts the AR
placement, so the machine stands where it stood in AR (`standingFootprint()`
and `standingOffset()` in `vibes-scene-common.js`, shared with AR). Spark
(`@sparkjsdev/spark`) draws the splats. It is imported on demand and left out
of the precache, and `disposeScene` in the group's `userData` frees it.

The model is lit to match the room. The main light comes from the AR session's
(`scanLight()`) and casts a soft shadow on a fading catcher
(`fadeShadowShader()`), the hemisphere fill takes the splats' colours
(`roomTone()`), and the backdrop is the room's colour, darker. Splats smear
when seen from where no photo was taken, so `view()` opens at a scan camera and
limits the orbit to where the scan walked (`orbitFromCameras()`).
`_applySceneView()` restores the viewer's limits on the next scene.

## 6. Interactions on the model

- **Double-click to boot.** A `dblclick` anywhere on the canvas fires
  `onDoubleClick`. `main.js` wires it to power the C64 on when it is off
  (reusing the power button's full boot path), so the modelled TV lights up.
- **Idle auto-spin.** A plain click (press + release under a 5 px threshold, so
  a rotate-drag never triggers it) toggles the `OrbitControls` idle spin, and
  each restart reverses direction. The choice is saved to `localStorage`.
- **Studio mode (Cmd/Ctrl+Shift+X).** Strips the viewer to the scene and the
  C64 READY. logo (no hint, no credit, no buttons, no mouse pointer) for
  screenshots and video. Everything hidden is CSS-only (a `.studio` class on the
  overlay), so the render loop, the camera and the live screen texture carry on
  untouched. The shortcut is the only way in and out (from a closed viewer it
  opens straight into Studio mode). Esc keeps its usual job of closing the
  viewer. The preference persists (`isStudio()` / `setStudio()` /
  `_applyStudio()`), so the viewer reopens as bare or as furnished as it was
  left.
- **Keycap press.** The keycaps on the `computer_keyboard` mesh sink while their
  C64 keys are held (`attachKeycapPresses`, advanced each frame via
  `this._keycap.update()`). A moving cap uploads only its own span of the
  keyboard's vertex buffer.
- **Power LEDs.** The GLB bakes each LED lens into a shared mesh. `_wireLeds` /
  `_recolorLeds` / `_wireMonitorPowerLed` isolate a lens's triangles, by
  base-texture hue within a gated region or, for the monitor lamp, by a
  world-space box plus a face-normal test. They then reindex them into their
  own geometry group with a dedicated emissive material. `_loop` ramps each
  material's `emissiveIntensity` from the emulator state:

| LED | Location | Driven by |
|-----|----------|-----------|
| C64 power (red) | case top, by the badge | machine powered on |
| 1541 power (green) | drive front, bottom-left | machine powered on |
| 1541 read/activity (red) | drive front, at the slot | 1541 read/activity |
| 1702 power (green) | monitor front lamp window | machine powered on |

## 7. WebXR VR and AR modes

Immersive-VR renders the scene in stereo with head tracking. The 🥽 **ENTER VR**
button (`#btn-model-viewer-vr`) starts hidden. `_initVrButton()` reveals it only
when `navigator.xr.isSessionSupported('immersive-vr')` resolves true (a real
headset or the WebXR emulator browser extension), so it never appears on
desktop without VR or on any phone / tablet. It stays disabled until the model
is loaded and framed, because the rig is seeded from the current camera.

`_toggleVr()` first **exits DOM element-fullscreen**, suppressing the
auto-close. In fullscreen the browser will not route pointer events to elements
outside the fullscreen element, which would leave the injected page controls
visible but dead. It then requests `immersive-vr` with the optional
`local-floor` feature.

- On `sessionstart`, `_onXrStart()` pauses and mutes for the first per-eye
  shader compile, disables the orbit controls, hides the 2D overlay and
  snapshots the desktop camera pose. It places the rig at that world pose so VR
  **continues from the exact 3D view (1:1 scale)** with the headset pose added
  on top. A plain hemisphere fill light is added because VR skips the composer.
- On `sessionend`, `_onXrEnd()` synchronously restores the desktop camera
  (position, orientation, fov, target), so no headset pose is ever persisted,
  then re-enables controls and re-grabs fullscreen.

In VR, `_loop` always uses a plain `renderer.render` (the `EffectComposer` is
not XR-compatible), so **the neon post-processing is skipped** and the headset
view is flatter than the 2D view.

### AR mode

Immersive-AR stands the C64, 1541 and 1702 on the real desk at real size, live
and playable. 🥽 **ENTER AR** (`#btn-model-viewer-ar`) follows the VR button's
rules: shown only when `isSessionSupported('immersive-ar')` resolves true,
enabled once the model is framed. Inside the click `_toggleAr()` requests the
session (`arSessionInit()` in `vibes-ar-rules.js`: `hit-test` required,
everything else optional) and imports `vibes-ar.js`, so no AR code loads before
the press. The reference space is `local`.

One `ArMode` lives per session. It turns the open scene into the AR scene
without tearing it down: the Virtual Breadbin group leaves the graph, sky and fog go off,
tone mapping is neutral and the canvas clears to transparent. The model hangs
from `root` (placed, turned, scaled) through `pivot`, which puts the middle of
the footprint (every mesh but the cables and plugs) at root's origin. The scale
is 0.404 m over the measured case width. `end()` puts everything back, from
`sessionend` or from `close()`.

| Part | Phone (screen-space) | Headset (world-space) |
|------|----------------------|-----------------------|
| Placement | viewer-space hit test drives the reticle, a tap places | hit test along the controller or hand ray, trigger or pinch places |
| Turning | tap to select, drag one finger (a full turn per screen width, `dragTurn()`) or twist two, tap to let go | squeeze and turn the controller |
| Controls | `#ar-overlay`: ✕ EXIT, ↺ RE-PLACE, ⏻ POWER (while off), ⌨, the model credit, the touch joystick moved in | a 3D panel beside the machine: EXIT, RE-PLACE, POWER |
| Joystick | the touch joystick | thumbstick and trigger or pinch, ANDed into port 2 (`setXrJoystick` in `input.js`) |
| Power | ⏻ POWER on the overlay while it is off | a trigger or pinch on it |

Hit tests ask for planes, points and meshes, falling back through
`HIT_TEST_ENTITY_TYPES`. With planes alone a ray passes through a table not yet
found and lands on the floor behind it, and the nearest hit wins.

Where a phone's hit test finds nothing (a plain, light desk), two stand-ins
follow: a level surface in the CPU depth at the screen's centre
(`levelSurface()`), else the centre ray at the height of the last surface found,
within 3 m (`rayToHeight()`), drawn fainter. After 180 frames without a reticle
the hint says why.

A placement uses the reticle from `selectstart`, since the ray moves before
`select`. It faces the CRT to the viewer and anchors there, keeping the spot as
an offset in the anchor's frame, so only the anchor's drift (past 1 mm) moves
it. On Quest the anchor persists under `c64emu.arAnchor` and the next session
restores it. Anchors are made in the next XR frame, which they need.

Lighting uses what the session grants:

- One directional light casts a cached soft shadow (`ShadowCache`) on a catcher
  that fades out past the footprint (`fadeShadowShader()`). It comes from above
  and behind the viewer, or from Android's light estimate kept at least 55°
  high (`sunFromEstimate()`) so a low lamp cannot throw the shadow off the
  catcher.
- The estimate also feeds a `LightProbe`, and the runtime's reflection cube
  map, where granted, becomes the environment. That GL texture stays the
  runtime's: a three cube texture wraps it without allocating, and each
  `reflectionchange` bumps its `pmremVersion`.
- Soft patches under each unit darken the contact, and remain once the guard
  drops the shadow map. The CRT's light (§4) is an additive pool on the desk.
- GPU depth gives occlusion through three's depth mesh, else detected meshes
  draw as depth-only occluders.
- On a headset, plane detection gives the reticle a fallback: the desk
  outline's point nearest the viewer, stepped in by half the setup's depth plus
  8 cm (`deskSpot()`). A phone places at its reticle only.

The quality guard (`XrFrameGuard`) judges frame intervals against the session's
frame rate. A phone starts at framebuffer scale 0.8. Steps drop the scale (from
the next ENTER AR, as a layer keeps its size), then the shadow map, then the
glow.

#### Room scan

Experimental, and off unless `roomScan` is on. Then the session asks for
`camera-access`, and where it is granted the overlay offers ● SCAN. `RoomScan`
(`vibes-scan.js`) keeps a camera frame every 3 cm or 5° of movement
(`isKeyframe()`), at most about six a second. It draws the camera texture into
its own render target during the XR frame, reads it back asynchronously, drops
blurred frames (Laplacian variance under half the median) and stores a JPEG of
at most 1600 px. One readback is in flight at a time and its buffers are reused.
When half the recent frames are blurred (`tooFast()`), the hint asks the user to
slow down.

For a starting point cloud, a 5 x 9 fan of viewer-fixed hit-test rays
(`gridRays()`) and, with CPU depth, a 40 x 40 depth grid (`depthPoint()`, 0.15
to 3.5 m) add coloured points each kept frame, one per centimetre cell
(`voxelKey()`), saved as `init.ply`. Poses come from the view and the lens from
its projection (`intrinsicsFromProjection()`), so no structure-from-motion is
needed. ⬇ SAVE downloads a store-only ZIP of `images/`, `init.ply` and a
Nerfstudio `transforms.json` (with the machine's placement and light under
`c64ready`) and ends the session.

## 8. Screen-adaptive model resolution

The model ships in two GLB builds. `_loadModel()` calls `resolveModelUrl()`
when loading the model, so reopening the viewer uses the current preference:

- **`commodore_64_4k.glb`**: a heavy 4K-texture build (~95 MB) for large screens.
- **`commodore_64.glb`**: a lighter build (~18 MB) for phones and tablets.

`resolveModelUrl()` defaults to the lighter `commodore_64.glb` on every device,
because the 4K build's large single-open memory peak makes the light model the
safe default. The user can change this in **Options ▸ Display ▸ 3D MODEL**
(`#btn-vibes-model`), which cycles `SMALL → AUTO → LARGE` and stores the choice
under `c64emu.vibesModel`, read fresh on each open.

- **SMALL** (default) forces the light build.
- **LARGE** forces the 4K build.
- **AUTO** defers to `autoWantsLargeModel()`: 4K only when the longest screen
  dimension is ≥ 1024 CSS px **and** the device is not touch
  (`navigator.maxTouchPoints > 0` / `ontouchstart`), so phones and tablets get
  the light asset.

The same choice, read through `wantsLargeModels()`, picks Bedroom 1984’s
room files (§5). The path is resolved against Vite's `BASE_URL` so it stays
correct under a non-root deploy. `GLTFLoader` reports load progress into the
overlay's `LOADING MODEL…` label.

## 9. Integration with `main.js`

`main.js` builds the viewer lazily (`_ensureModelViewer()` →
`import('./vibes/retrovibes.js')`) and injects everything it needs through
setters, reading the machine fresh each call because it is re-created on
power / reset:

| Setter | What `main.js` supplies | Used for |
|--------|-------------------------|----------|
| `setScreenProvider` | reused `{ data: vic.frameBuffer, width: 384, height: 272, serial }` while running, else `null` | live CRT texture (§4) |
| `setOnDoubleClick` | power the C64 on when off (`powerBtn.click()`) | double-click-to-boot (§6) |
| `setPowerProvider` | `running` | C64 / 1541 / monitor power LEDs (§6) |
| `setDriveActiveProvider` | `drive1541.ledOn || drive9LedActive()` | 1541 red activity LED (§6) |
| `setTouchControls` | the `#touch-controls` element | keep the touch joystick inside the active fullscreen element |
| `setBusyHooks` | pause + mute / resume, the same mechanism as the PAUSE button | freeze the machine across heavy transitions |
| `setFrameDriver` | start and stop the page's tick, and `tick(now)` to run the machine | one loop for machine and view, the XR frame driving both while presenting (§4) |
| `setXrJoystick` | `setXrJoystick` from `input.js` | a headset's thumbstick and trigger on port 2 (§7) |
| `setSoftKeyboard` | `#mobile-kbd` and a function that raises it | the AR overlay's ⌨ button (§7) |

The fullscreen API only displays and routes pointer input to descendants of its
fullscreen element. On open, the viewer therefore moves the touch-control
element from the 2D monitor into its overlay before requesting fullscreen. On
every close path it restores the element to its original DOM position. The
element keeps the same listeners and joystick state throughout.

The **busy hooks** matter for audio. `open()`, `close()`, scene swaps and VR
entry all stall the main thread (GL init, model load, scene build, first shader
compile, exit-fullscreen reflow), which would starve the SID AudioWorklet's ring
buffer and make the sound jerk. `ModelViewer` holds the machine paused across
each transition and resumes only once the scene has rendered a couple of frames
and the resizes have settled (`_loop`'s busy-exit logic). `close()` resumes off
a short timer, since the loop is already stopped.

## 10. Performance notes

- **Lazy chunk.** three.js and its addons (~700 kB) are imported only on the
  first open, so they split into their own bundle chunk instead of weighing
  down startup.
- **No shader error checks.** `renderer.debug.checkShaderErrors` is off. Reading
  each new program's info log makes the page wait for the GPU process to finish
  linking it, which on a scene switch's first frames costs about 100 ms warm and
  0.8 s with a cold shader cache. A switch's time is otherwise mostly the GPU
  process compiling its shader programs, so a scene's count of distinct
  material variants sets how long its first visit takes.
- **Runs only while open.** The view draws from the page's tick between `open()`
  and `close()` (§4, "One loop"), so the viewer costs nothing when closed.
  `_updateScreen` also bails unless `running`.
- **Scene teardown on close.** `_teardownGL()` frees every per-open resource and
  reference but keeps the renderer/context and the `_shared` module-level caches
  alive for the next open. The full disposal inventory and the WebKit rationale
  are in §1.
- **Cheaper scenes skip the composer.** `basic` scenes render plain (§5), and the
  device-adaptive model (§8) keeps phones on the light asset.

## 11. Key invariants & gotchas (quick reference)

- **One WebGL context for the app lifetime**: only the per-open scene is ever
  rebuilt. Never create a context per open, because WebKit does not give the
  memory back (§1).
- **The fullscreen element owns pointer input**: the touch-control element is
  reparented into the overlay before fullscreen is requested and restored on
  *every* close path, keeping its listeners and joystick state (§9).
- **The CRT material is unlit and tone-map-exempt** (`toneMapped: false`), so
  the live screen shows the true VIC palette untouched by scene lighting or
  grading (§4).
- **Every heavy transition runs inside the busy hooks** (open, close, scene
  swap, VR and AR entry, an AR shadow step). An unpaused machine would starve
  the SID worklet's ring and the sound would jerk (§9).
- **Transparent double-sided materials in a loaded room get `forceSinglePass`**.
  Otherwise three.js re-checks their programs and re-uploads all light uniforms
  every frame (§5).
- **VR skips the composer** (plain render + a hemisphere fill light), and the
  desktop camera pose is restored synchronously on session end. A headset pose
  is never persisted (§7).
- **In a session the XR frame runs the machine**, never the page tick as well:
  a headset may stop page animation frames (§4).
- **AR changes the scene and puts it back, it never rebuilds it**: the Virtual Breadbin
  group is detached, not freed, and the model returns to the scene root on every
  exit path. Only an anchor's handle is stored, never a pose (§7).
- **Esc is an escape-stack layer, not a `keydown` listener**: the overlay
  outranks dialogs beneath it while every other key stays live to the C64 (§1),
  and it closes the viewer in Studio mode too (§6).
