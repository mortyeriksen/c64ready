<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: How the Virtual Breadbin 3D viewer works: a three.js scene of the C64, 1541 and 1702 monitor, with the live emulator picture on its screen. -->

# Virtual Breadbin 3D viewer (`src/virtual/virtual-breadbin.js`): Architecture Overview

Virtual Breadbin is a browser-window-filling [three.js](https://threejs.org/) scene
that shows the Commodore 64 as a 3D model (the breadbin, a 1541 disk drive and a
1702 monitor) in one of seven built-in scenes, with the **live emulator picture
playing on the modelled monitor's CRT**. Drag to rotate, scroll / two-finger
pinch to zoom, double-click to power the machine on, Esc or the ✕ to close.

![Virtual Breadbin in Wizball Pipeworks with the C64 READY. prompt on the 1702 monitor and Commando Arcade selected in the open Library rack.](/guide/virtual-breadbin-library.webp)

> Just want to *use* it? See [Getting started](GETTING-STARTED.md) §7 and the
> [Features](FEATURES.md) tour. This document is the implementation deep-dive.

`ModelViewer` owns the renderer, camera, scene transitions and WebXR
sessions. `src/main.js` creates it once around `#model-viewer-overlay` and
connects it to the emulator and Library (§9). `virtual-controls.js` manages
keyboard focus and the Library rack. Each built-in scene has its own module
in `src/virtual/` (§5).

The glTF model is *"Commodore 64 || Computer (Full Pack)"* by **dark_igorek**,
**CC BY 4.0**, credited in the overlay's ⓘ model-credit popup.

## 1. Opening & closing

The **Virtual Breadbin** button (`#btn-vibes` in Controls) opens the viewer. Its label shortens to **BREADBIN** on narrow panels. `main.js`
lazy-imports the module, builds the `ModelViewer` once, then calls `open()`:

- `virtual-controls.js` routes keys to the camera when focused. The Library
  uses a modal list inside the fullscreen overlay. It opens on the latest
  mounted Library ID and calls the same loaders and eject handlers as the
  device panels. Returning to play gives the keyboard back to the C64.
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
  `preload()` fetches its own files (§5), and waits for
  both, so the C64 never appears in an empty scene. Only the scene that started
  the load can attach the model, report progress or end the pause on failure.
  Late models are disposed when the scene has closed or been replaced.
  The page's own tick draws the view, and three is given only
  the callback a headset session calls per frame (see "One loop" below).

Closing happens three ways, all routed to the idempotent `close()`: the ✕
button (`#btn-model-viewer-close`), **Esc**, or **exiting native fullscreen**.

- `open()` pushes the viewer onto the escape stack above the page dialogs.
  The Library pushes another layer while open, so Esc dismisses the rack
  first. Tab moves focus from the game into the viewer controls (§6).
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
(`disposeRenderTargets()` in `virtual-scene-common.js`, by the link three keeps
from a target's texture back to the target). This includes the water mirror in IK+. A lost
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
  failure). The full `EffectComposer` runs these passes: `RenderPass` → `FocusPass` →
  `VolumePass` → `GTAOPass` → `UnrealBloomPass` → `OutputPass` (tone-map +
  sRGB) → `SMAAPass` → `ShaderPass(GradeShader)`. The volume, occlusion and blur
  passes run only for a scene that asks (`volume`, `ao`, `dof`, see Foggy
  Spotlight below). Focus and smoke share the depth texture from the main
  render. When focus swaps colour buffers, smoke reads the depth that focus
  sampled. SMAA stores its two edge flags in RG8 and its four
  blend weights in RGBA8. The main colour buffers stay floating point.
  When post-processing applies at all is in §5.
- **Post-processing, low-power `LeanComposer`** (`virtual-grade.js`). A low-power
  device (a coarse pointer, or four cores or 4 GB at most) draws the scene once
  into one four-sample half-float buffer, then runs `OutputGradePass`, which
  does the tone mapping, the sRGB conversion and the grade in one fullscreen
  pass onto the canvas. Multisampling replaces SMAA and the lean pipeline
  skips bloom, smoke, depth of field and screen-space contact shadows.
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
- **Quality** (`virtual-quality.js`). The drawing buffer, and with it every
  post-processing buffer, fits within `PIXEL_BUDGET` (3840 × 2160 pixels).
  `viewPixelRatio` takes the smallest of the display ratio, the quality cap
  and the square root of the budget divided by the viewport area in CSS
  pixels. A 1920 × 1080 viewport can use ratio 2. A 3840 × 2160 viewport
  tops out at 1. `qualitySteps()` lists what a view gives up when it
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
so the saved distance is not clamped away). Built-in scenes share the camera,
target and spin setting. Bedroom 1984 sets a camera box from the room anchor
and scale, inset 10 cm from its six faces. On entry and after orbit or glide
updates, the viewer shortens an outside sightline to the first face or the wardrobe doors. A pan
beyond the room also brings the target inside by the minimum orbit radius.
Head tracking owns the XR pose.

The zoom button cycles through a fit to the glass, a 40 cm viewing distance
using the AR case scale, and the guide's three-quarter view. The guide and
viewer share the `GUIDE_VIEW` offset relative to the default orbit distance.
`zoomToScreen()` turns off idle spin and the viewer saves the new framing
when the glide finishes.

The viewer stores these settings in `localStorage`.

| Key | Holds |
|-----|-------|
| `c64emu.modelViewerCamera` | camera position + orbit target (`_saveCamera`, on the controls `end` event and on close) |
| `c64emu.modelViewerScene` | active scene, by name (§5) |
| `c64emu.modelViewerFog` | Foggy Spotlight's fog switch, `'0'` when off (§5) |
| `c64emu.modelViewerFighters` | IK+ Sunset fighters, `'0'` when hidden |
| `c64emu.modelViewerFrost` | Starry Plain frost, `'0'` when hidden |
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
  - `MeshBasicMaterial({ map: tex, toneMapped: false })` keeps the picture
    independent of scene lights and skips material tone mapping. The
    composer's tone mapping and final grade still apply to the whole frame,
    including the glass.
  - `onBeforeCompile` adds scanlines, a corner vignette and gain after sRGB
    decoding. It caps the base picture at 1.0 before adding the optional
    IK+ Sunset glint or Synthwave rim.
- **`_setScreenLive(live)`** switches the material and UVs together. With the
  machine off, the glass uses the original atlas UVs and material. Bedroom
  1984 requests glossy near-black glass with `screenOff`.
- **`_updateScreen()`** reads a descriptor reused by `main.js`. It contains
  the current `c64.frameBuffer()`, its dimensions and `pictureSerial`. A
  missing frame switches the glass off. A new buffer after power or reset
  changes the texture's data pointer. A new buffer, a changed serial or an
  omitted serial triggers a GPU upload and mipmap rebuild. This lets a fast
  display reuse the last PAL picture between machine frames.
- **CRT light.** At 10 Hz, the viewer samples a 16 × 12 grid with a lookup
  table that converts sRGB bytes to linear light. All seven built-in scenes
  use `virtual-crt-light.js` to aim a rectangular light out of the glass.
  Its target intensity is the square root of mean luminance times the
  scene's strength. Colour and intensity ease toward their targets using
  elapsed time. A black or powered-off screen fades the light to zero.
  Bedroom's decorative television flickers independently. AR has its own
  desk lighting (§7).

### One loop

The emulator and the view share one tick, `rafLoop` in `main.js`: it runs the
machine's frames, then calls `renderFrame(time)`. The view's screen therefore
shows the frame just made, and the order cannot change with which of two loops
happened to register first. `setFrameDriver(start, stop, tick)` is how the view asks
for that tick: `start` on open, so it also runs over a paused or powered-off
machine, and `stop` on close, which ends the tick when the machine is off. A
hidden tab draws no view frame. Without a frame driver the view falls back to
three's `setAnimationLoop`.

While the view covers the page, `main.js` does not draw the machine's picture
on the page canvas underneath (`coversPage()`), and draws it once when the view
closes. It also sets `body.vibes-open`, under which the page's own animations
are paused (`virtual-breadbin.css`). Nothing over the view uses a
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

### Blender and runtime assets

Blender is part of the artwork workflow for all seven built-in scenes.
The browser loads the finished assets from `public/models/` and renders
them with three.js. Running the app and building it require no Blender
installation. Editable `.blend` projects stay outside the runtime assets.

| Scene | What the browser loads and builds |
|-------|------------------------------------|
| Bedroom 1984 | A Blender room export, baked indirect light and surface textures. The viewer adds the live lights and moving props. |
| Foggy Spotlight | A studio GLB and a Cycles light probe. The viewer draws the spotlight, dust and smoke. |
| Synthwave | Blender exports the gate frames and glow. Shaders animate the road, sky and weather. |
| Starry Plain | Blender exports the basalt ridges with vertex colours. The viewer adds the ground, frost, stars and orbital motion. |
| IK+ Sunset, Maniac Mansion and Wizball Pipeworks | These scenes share `ik_contact.webp` under the hardware. Their modules build the courtyard, hillside and pipework from geometry and textures at runtime. |

The C64, 1541 and 1702 share a separate hardware GLB (§8). The optional
**Your Room** scan takes a different path through the splat renderer.

### Switching scenes

The first visit opens Bedroom 1984. The scene button calls `nextScene()`,
which starts the requested scene's `preload()` while the current scene
continues running. Only the latest pending request can start `_swapScene()`.

- `_swapScene()` pauses and mutes the machine. `_applyScene()` disposes the
  outgoing group, keeps the hardware and camera, and calls `build(group, ctx)`.
  It sets the background, fog, exposure, tone mapping, bloom and grade.
  `envInt` controls reflection strength. Synthwave, IK+ Sunset and Foggy
  Spotlight supply their own environment maps.
- `_readyScene()` waits for asynchronous construction, compiles the scene
  for the active render target and polls shader readiness. The canvas holds
  its last picture until the new scene is ready. Closing the viewer or
  switching again invalidates the pending compile.
- The optional `animate(group, t, powered, sample, driveOn)` hook receives
  time in seconds, the power state, the sampled CRT light and disk activity.
  `applyQuality` adapts scene details when the quality guard steps down.
  Scene-specific `userData.disposeScene` hooks release resources on teardown.

The viewer saves the scene name. `virtual-scene-pref.js` reads it back. It also accepts a scene
stored by position, mapped against the scene list that position referred to, so
a remembered scene survives scenes being added or removed. A removed scene
opens as the one that replaced it (Spotlight as Foggy Spotlight).

| # | `name` | Backdrop / mood | Post pipeline |
|---|--------|-----------------|---------------|
| 0 | **Bedroom 1984** | modelled bedroom at night with a desk lamp, live monitor spill, a television and moonlight through the blinds | **full composer** with optional VHS |
| 1 | **Synthwave** | Electric Highway, split neon gates, wireframe hills and a striped sun | **full composer** with neutral tone mapping, neon bloom and sunset IBL |
| 2 | **Starry Plain** | blue grid, basalt ridges, a crescent planet, the Milky Way and shooting stars | basic, no tone mapping |
| 3 | **Foggy Spotlight** | Cycles-baked studio floor (a GLB, below): theatre spotlight, stage smoke in the beam (switchable), beam dust, live monitor spill | **full composer** with smoke and contact shadows, Khronos PBR Neutral tone mapping, a Cycles light probe via `envMap` |
| 4 | **IK+ Sunset** | stone courtyard at dusk: torii and low sun over reflective water, autumn maple, layered headlands | **full composer** (bloom + warm halation + dusk split-tone grade), cool-shadow sunset IBL via `envMap`, ACES exposure 0.87, dusk haze |
| 5 | **Maniac Mansion** | moonlit hills, a Victorian mansion and a falling meteor | **full composer** with bloom and cached shadows |
| 6 | **Wizball Pipeworks** | suspended brass tubes, floating islands and three pigment cauldrons | **full composer** with bloom and cached shadows |
| 7 | **Your Room** | the user's own room, from an AR room scan trained into Gaussian splats (only once one is loaded, below) | basic, Khronos PBR Neutral tone mapping, splats drawn by Spark |

The table describes the full pipeline. Low-power devices substitute
`LeanComposer` (§2). Scenes marked `basic` and XR sessions bypass the
composer. The viewer caches backdrop gradients, pine silhouettes and
water normals. IK+ decodes its paving and panorama textures for each
visit and releases their bitmaps on exit.

### Starry Plain

- Small pairs a 2K panorama and 512 px ground map with 8,000 stars.
  Large uses a 4K panorama, 2K ground map and 35,000 stars. The stars
  share one draw. The panorama and both basalt ridges have a fixed bearing
  relative to the computer. Vertex colours mark frost on exposed ledges.
- The ground map holds the contact shadows in alpha. The central disk stays
  level while the grid and ridges share a slope beyond the C64. Polished
  patches sample the sky directly. A blue point light picks up the cables.
- Frost on the C64, monitor, drive, joystick base and power supply shares
  the ground texture. One mesh follows the exposed edges and leaves with
  the scene. The hardware keeps its original materials.
- A shared eight-minute cycle tints the sky, ground and rim light. Reduced
  motion freezes the cycle, scanner and stars and hides the satellite,
  orbiting station and meteors. The live CRT still lights the keyboard.

### Maniac Mansion

The stone platform and contact shadows stay in machine space. A separate
group holds the hillside, mansion and moon. One height function places
the path, trees, fence, grass and meteor impact. Extra grid lines around
the strike let the ground shader form a crater. The grass and an instanced
smoke plume follow the same one-minute recovery clock. The window glass shares
one clock with the reflected light on the porch roof and the bats.
The attic follows the same activity signal as the 1541 LED. A short hold
bridges gaps in disk reads before a shadow crosses the window and the
light fades. The sky follows camera translation while keeping its
orientation relative to the hill. One texture holds the cloud field and
lightning. The same clock controls the light on the C64, branch and flag
movement and the door hinge. The steps use the door angle for light spill. Small
uses lighter textures, fewer branches and blades, and simpler joinery.
Reduced motion holds the scene clock still and suppresses lightning,
the meteor, smoke and bats.

### Wizball Pipeworks

The dial and contact shadows stay in machine space. A rotated group holds
the islands, brass tubes and cauldrons. The sky follows translation
and keeps its bearing. Small loads a 2K sky, Large a 4K sky. Both use
the same rock texture. Low power uses the simpler geometry.

The sun sits behind the left pipe bank. A stack of depth-tested grids
samples drifting mist in the same space as the pipes. The three pipe
profiles shade the mist, and the camera angle controls the scattering.
The sky texture carries no light shafts.

One 18-second clock samples the flight, its trail and the pigment drops.
On arrival each cauldron launches a spherical light wave. The islands,
brass and dial measure distance from the same world-space origin. A point
light follows the wave over the hardware. The three colour passes persist
after the first flight. Subsequent waves are dimmer. The bottom ring rises
on the 1541 activity signal and rebounds after the drive goes quiet.
Reduced motion freezes the fully coloured scene while CRT spill stays live.

### IK+ Sunset

The torii sits along the C64's negative Z axis. Both sizes share its
curved profile, post spacing and bronze fittings. The sky and reflection
share a panorama, 2K on Small and 4K on Large. Two nearer ridges give the
bay depth as the camera moves. The paving has separate contact shadow UVs.

One texture holds timber grain, mottled stone and underwater pebbles.
On capable devices Large adds paving normals and roughness, underwater
caustics and a volume under the maple that samples the sun's shadow map.
The quality guard can hide the volume. Low-power devices use the lighter
canopy, terrace and mirror at either model size.

The sky, moon, waves, vegetation and lights share a ten-minute cycle.
Switching scenes clears the CRT glint and restores the casing materials.
Reduced motion freezes the scenery while the CRT follows the machine.

The fighters share a 14 by 10 atlas of paired poses. The opening bout
lasts 12 seconds. Two shuffled rounds follow, each with three four-second
exchanges that begin and end in guard. A 16 Hz clock also cues impacts
and landing dust. Both faces and the contact shadow share one texture
offset. A two-pixel rim follows each opaque outline. Hiding the pair
also hides the effects and stops pose updates.

### Synthwave

Electric Highway runs along the C64's Z axis. The road uses a single
horizontal plane at the base of the machine. The horizon, mist and
guardrails keep the same height at every viewing angle.

- **Gates and lights** fade near the camera.
  Blender exports the frames and glow in two batches. A third batch draws
  the light streaks, distant traffic lights and drifting dust. Two point
  lights cast pink and cyan light onto the hardware.
- **Road and sky** share a background shader. One panorama covers the
  valley and the moonlit bridge. Its alpha masks the lightning and meteor
  behind the peaks. `uWeather` carries both effects and the heat shimmer.
- **Atmosphere** follows a six-minute cosine cycle from scene entry. The
  sky, mist, asphalt and hardware lights reach midnight together at three
  minutes. `uAtmosphere` carries the blend and aircraft lights. Reduced
  motion holds the sunset and disables the aircraft and weather effects.
- **Road texture** stores grain and surface variation in RGB. Alpha stores
  contact shadows in the C64's fixed coordinates while the markings drift
  at 0.4 units per second. Small and low-power devices use a single mist
  layer. Only Large on the full renderer enables the shadow light, caster
  tracking, brushed steel shading and heat shimmer. With depth effects
  enabled, focus fades in within 1.18 model radii.

### Foggy Spotlight

A theatre spotlight with stage smoke in its beam, photographic. Its surroundings
come from files in `public/models/`, made in Blender around the C64 model, which
is never moved:

- **Baked floor.** `spotlight_real.glb` holds a worn studio floor whose light
  (the lamp's pool, the machine's soft contact shadows and its bounce) is baked
  in Cycles into a 1536 px emissive map. Its black base prevents a second pool
  of light. Scuffs catch the live light on 1024 px normal and roughness tiles.
  An occlusion map fades reflections at the stage edge. The hanging Fresnel
  has barn doors and a power lead. `Light Key` and `Light Key Target` carry
  the lamp position, aim and optics. `spotlight_real_small.glb` uses the same
  placement with a simpler fixture, a 768 px bake and 384 px tiles.
  Both fixtures use `KHR_mesh_quantization` for 16-bit positions and 8-bit
  normals. The GPU reads the packed attributes directly.
- **Light probes.** Cycles captures the floor and reflector panels from the
  computer's centre with the machine and lamp hidden. Large loads the 512 px
  `spotlight_real_env.hdr`. Small loads only the 256 px
  `spotlight_real_env_small.hdr`. The shadow maps are 2048 and 1024 px respectively.
- **Smoke.** `VolumePass` (`virtual-volume-pass.js`) ray-marches the key light's
  cone against the scene depth at no more than 800 px wide, lit with
  inverse-square falloff, penumbra, Henyey-Greenstein scattering and the
  light's shadow map, so the machine casts a wedge through it. The screen's
  RectAreaLight lights it too, as a Lambertian panel in the live picture's
  colour (`screenGlow` times its physical share). The cone starts at the lens
  disk and widens to the light pool. Smoke settles around the computer.
  The march projects each ray into shadow space once and divides by the
  homogeneous coordinate at each sample. Low-power devices draw wisps on
  the far side of the beam in the same
  draw as the shaft, keeping the keyboard clear.
- **Lamp glow.** After warm-up, the desktop composer skips the bloom pass
  when the lamp and its halo are out of view. Close-ups within 1.4 model
  radii keep bloom for reflections on the hardware.
- **Fog switch.** On devices that run the smoke, a button under the framer
  (`#btn-model-viewer-fog`, shown only for a scene with `volume`) turns the
  smoke off and on. `setFog()` remembers the choice. When the pass is off,
  `userData.fogStandIn` shows an additive cone. At quality levels without
  extras, the cone shader also draws wisps.
- **Contact shadows.** `ao` turns on a half-resolution `GTAOPass`. A scene lists
  its see-through effects in `userData.noDepth` so the pass does not treat them
  as surfaces. Focus follows the orbit target in Bedroom 1984 and fades in
  for Spotlight close-ups inside 1.32 model radii. Both focus and contact
  shadows require Large, the desktop composer and a quality level with extras.

### Bedroom 1984

Bedroom 1984 is built from a model file too: `public/models/bedroom.glb`,
modelled in Blender. The viewer places the C64 as in every scene, and the room
is fitted around it (carpet 0.72 m below the model, `R * 1.04` world units per
metre, the room 6 cm behind the model's centre so the monitor's cables lie on
the desk). `virtual-scene-bedroom.js` loads it.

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

`virtual-bedroom-window.js` shapes both curtains around the suspension rings
before assigning the cloth lightmap. The pole, rings, sill and slats share
one mesh that replaces the pelmet. The original slats are removed from
the corkboard batch. The small model uses fewer vertices for folds and rings.
The window pane skips depth passes. On large models its shader estimates
reflections from the view ray, room lights and the live CRT colour.

`virtual-bedroom-props.js` combines the closed handheld, skateboard, wardrobe
and pegs with the stereo in one draw. `virtual-bedroom-stereo.js` draws
the tape windows, dial and speaker grilles into the same texture at load
time. The [Sharp GF-777](https://www.thehenryford.org/collections/explore/artifact/494532)
sets the dimensions. The drivers use revolved profiles and the cassette
doors stand proud of the faceplate. `virtual-bedroom-floor.js` adds the disks,
joysticks, toys and folded paper to this batch and its texture. The clothes use a separate curved mesh and a
size-specific denim texture with an alpha cutout. `virtual-bedroom-tv.js`
moves the television, aerial, player, bench and light to the back wall.
The sunset and car are painted once. Only the road markings and scanner
change when the powered TV refreshes its canvas.

The large model meters the lamp and CRT by their projected positions and
apparent sizes. The final grade eases the exposure, softens the frame
edges and compresses highlights without another render pass. Small models
and reduced quality bypass this treatment.

`virtual-bedroom-details.js` bends the paper and bedding at load time. The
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
  512 px textures, lighter cloth) follow **3D MODEL SIZE** like the C64 model does
  (§8), through `wantsLargeModels()`. Both are meshopt-compressed and decoded by
  three's `MeshoptDecoder`. Draco is never used.
- **Packed for few draw calls.** The export flattens the room and joins every
  untagged mesh that shares a material into one, about 100 draws in place of
  some 300. Untextured opaque materials carry their colour in the vertices, so
  those that differ only in colour become one material and one draw, and every
  such material needs the same shader variant. Each object's mesh is
  simplified within 0.4% of its size (0.1% for the cloth, whose folds show
  coarse steps first), and colour maps and data maps (normal, roughness) are
  encoded as WebP at separate qualities. The room export avoids GPU instancing. Its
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
  the model cache (`c64emu-models-v5`) under fixed names, so replacing one of
  these files needs that cache's name bumped in `src/sw.js`.

### Shadow and reflection reuse

Bedroom 1984, Foggy Spotlight, Maniac Mansion and Wizball Pipeworks set
`staticShadows`. Synthwave enables it on the detailed scene group.
`virtual-shadow-cache.js`
watches the casters, their ancestors, shadow lights and light targets.
It visits parents first so each shared ancestor updates once per check.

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

IK+ refreshes its offscreen water reflection at
30 Hz at full quality. On the first quality reduction IK+ caps the mirror
at 512 px. It refreshes at 15 Hz once bloom is off and drops to 256 px on
the final step. A resize invalidates the cached reflection. In Bedroom 1984
the final step hides the clock and lava lamp point lights while keeping their
glowing surfaces and the live desk and screen lighting. On a low-power device IK+'s mirror is
256 px and refreshes at 15 Hz (`waterMirror()`). The water's wave time advances every display frame. Projection
changes and XR eye renders bypass the rate limit. Outside XR the viewer
refreshes the mirror before the main render, not inside it: three keeps one
light state per render nesting depth, and a nested mirror makes every lit
material rebuild its program parameters each frame.

To reduce matrix and colour uploads in three.js, IK+ folds still, opaque
primitives into one mesh per material and shadow setup (`mergeStatic` in
`virtual-scene-common.js`). The swaying maple merges within its own group, and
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

`virtual-room-rules.js` holds the pure parts. `cropSplatPly()` keeps the visible
splats within 2.5 m across and 1.5 m up or down of the machine, dropping the
haze a trainer leaves along empty rays. `roomPlacement()` inverts the AR
placement, so the machine stands where it stood in AR (`standingFootprint()`
and `standingOffset()` in `virtual-scene-common.js`, shared with AR). Spark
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

- **Power on.** Double-click the canvas, double-tap within 300 ms and 32 px,
  or press Enter with the stage focused. `main.js` invokes the power button
  only when the machine is off and the ROMs are ready.
- **Keyboard.** Tab and Shift+Tab cycle through the visible controls. On the
  stage, arrows orbit, Shift+arrows pan, + and - zoom, and Space toggles spin.
  With viewer focus, L opens the Library and G returns input to the game.
- **Library.** `virtual-controls.js` opens `#vibes-rack` inside the fullscreen
  overlay and selects the most recently mounted entry still in the list.
  The rack filters the Library in memory and renders up to 30 rows at a time.
  Enter loads the selected title or ejects mounted media. The rack temporarily
  hosts the shared confirmation dialog so a prompt stays accessible in
  fullscreen. Successful loads close the rack. Ejection leaves it open.
- **Idle auto-spin.** A plain click (press + release under a 5 px threshold, so
  a rotate-drag never triggers it) toggles the `OrbitControls` idle spin, and
  each restart reverses direction. The choice is saved to `localStorage`.
- **Studio mode (Cmd/Ctrl+Shift+X).** Strips the viewer to the scene and the
  C64 READY. logo (no hint, no credit, no buttons, no mouse pointer) for
  screenshots and video. Entering Studio closes the rack and releases
  control focus. The `.studio` class hides the interface while leaving the
  render loop, camera and live screen texture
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
  world-space box plus a face-normal test. The C64 and drive sample only
  the 64 × 64 tiles touched by candidate triangles. Each mesh reuses its
  tiles during setup. The viewer reindexes the selected triangles into their
  own geometry group with a dedicated emissive material. `_loop` sets each
  material's `emissiveIntensity` to its on value or zero each frame. The
  activity signal also drives the mansion attic and the lowest Pipeworks ring.

| LED | Location | Driven by |
|-----|----------|-----------|
| C64 power (red) | case top, by the badge | machine powered on |
| 1541 power (green) | drive front, bottom-left | machine powered on |
| 1541 read/activity (red) | drive front, at the slot | drive 8 or 9 active |
| 1702 power (green) | monitor front lamp window | machine powered on |

## 7. WebXR VR and AR modes

Immersive-VR renders the scene in stereo with head tracking. The 🥽 **ENTER VR**
button (`#btn-model-viewer-vr`) starts hidden. `_initVrButton()` reveals it only
when `navigator.xr.isSessionSupported('immersive-vr')` resolves true.
It stays disabled until the model
is loaded and framed, because the rig is seeded from the current camera.

`_toggleVr()` first **exits DOM element-fullscreen**, suppressing the
auto-close. In fullscreen the browser will not route pointer events to elements
outside the fullscreen element, which would leave the injected page controls
visible but dead. It then requests `immersive-vr` with the optional
`local-floor` feature.

- On `sessionstart`, `_onXrStart()` pauses and mutes for the first per-eye
  shader compile, disables the orbit controls, hides the 2D overlay and
  snapshots the desktop camera pose. It places the rig at that world pose so VR
  continues from the desktop camera with the headset pose added
  on top. A plain hemisphere fill light is added because VR skips the composer.
- On `sessionend`, `_onXrEnd()` synchronously restores the desktop camera
  (position, orientation, fov, target), so no headset pose is ever persisted,
  then re-enables controls and re-grabs fullscreen.

In VR, `_loop` always uses a plain `renderer.render` (the `EffectComposer` is
not XR-compatible), so the headset skips the desktop post-processing passes.

### AR mode

Immersive-AR stands the C64, 1541 and 1702 on the real desk at real size, live
and playable. 🥽 **ENTER AR** (`#btn-model-viewer-ar`) follows the VR button's
rules: shown only when `isSessionSupported('immersive-ar')` resolves true,
enabled once the model is framed. Inside the click `_toggleAr()` requests the
session (`arSessionInit()` in `virtual-ar-rules.js`: `hit-test` required,
everything else optional) and imports `virtual-ar.js`, on demand. The reference space is `local`.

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
(`virtual-scan.js`) keeps a camera frame every 3 cm or 5° of movement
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

Before framing either model or wiring the LEDs, `levelDrive()` in
`virtual-model.js` aligns the 1541 feet with the case feet. It measures
the case separately because the cable dips lower. The rear plug follows the drive and the lead
curves back to its resting height. All scenes share this placement.

The hardware GLBs are separate manual downloads (see the repository README)
for a local build. `_loadModel()` calls `resolveModelUrl()`
when loading the model, so reopening the viewer uses the current preference:

- **`commodore_64_4k.glb`**: a heavy 4K-texture build (~95 MB) for large screens.
- **`commodore_64.glb`**: a lighter build (~18 MB) for phones and tablets.

`resolveModelUrl()` defaults to the lighter `commodore_64.glb` on every device,
because the 4K build's large single-open memory peak makes the light model the
safe default. The user can change this in **Options ▸ Display ▸ 3D MODEL SIZE**
(`#btn-vibes-model`), which cycles `SMALL → AUTO → LARGE` and stores the choice
under `c64emu.vibesModel`, read fresh on each open.

- **SMALL** (default) forces the light build.
- **LARGE** forces the 4K build.
- **AUTO** defers to `autoWantsLargeModel()`: 4K only when the longest screen
  dimension is ≥ 1024 CSS px **and** the device is not touch
  (`navigator.maxTouchPoints > 0` / `ontouchstart`), so phones and tablets get
  the light asset.

All seven built-in scenes use `wantsLargeModels()` to choose their assets.
Low-power devices can still use simpler geometry and fewer effects with
Large selected. Vite's `BASE_URL` keeps the paths relative to the deployment.
`GLTFLoader` reports load progress into the
overlay's `LOADING MODEL…` label.

## 9. Integration with `main.js`

`_ensureModelViewer()` imports `virtual-breadbin.js` on demand. It passes
`achievements.hash`, `loadLibraryEntry`, `ejectLibraryEntry` and `_romsReady`
to the constructor for the rack. The following hooks read current machine
state across power cycles and resets.

| Setter | What `main.js` supplies | Used for |
|--------|-------------------------|----------|
| `setScreenProvider` | reused `{ data: c64.frameBuffer(), width: 384, height: 272, serial: pictureSerial }` while running, else `null` | live CRT texture (§4) |
| `setOnDoubleClick` | power the C64 on when off with ROMs ready (`powerBtn.click()`) | double-click-to-boot (§6) |
| `setPowerProvider` | `running` | C64 / 1541 / monitor power LEDs (§6) |
| `setDriveActiveProvider` | `c64?.drive(8)?.ledOn` or `drive9LedActive()` | 1541 red activity LED (§6) |
| `setTouchControls` | the `#touch-controls` element | keep the touch joystick inside the active fullscreen element |
| `setVisibilityHooks` | toggle `body.vibes-open`, stop the attract demo and boot hint, restore the page picture on close | avoid rendering the covered page (§4) |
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

- **Lazy loading.** Both the viewer and the powered-off attract demo load
  three.js on demand. Either can be first to request it.
- **No shader error checks.** `renderer.debug.checkShaderErrors` is off. Reading
  each new program's info log makes the page wait for the GPU process to finish
  linking it, which on a scene switch's first frames costs about 100 ms warm and
  0.8 s with a cold shader cache. A switch's time is otherwise mostly the GPU
  process compiling its shader programs, so a scene's count of distinct
  material variants sets how long its first visit takes.
- **Runs only while open.** The view draws from the page's tick between `open()`
  and `close()` (§4, "One loop"). When the machine is off, the viewer
  continues drawing the scene with the unpowered glass.
- **Scene teardown on close.** `_teardownGL()` frees every per-open resource and
  reference but keeps the renderer/context and the `_shared` module-level caches
  alive for the next open. The full disposal inventory and the WebKit rationale
  are in §1.
- **Cheaper scenes skip the composer.** `basic` scenes render plain (§5), and the
  Auto model setting (§8) selects the light asset on touch devices.

## 11. Key invariants & gotchas (quick reference)

- **Reuse the viewer’s WebGL context**: only the per-open scene is ever
  rebuilt. Never create a context per open, because WebKit does not give the
  memory back (§1).
- **The fullscreen element owns pointer input**: the touch-control element is
  reparented into the overlay before fullscreen is requested and restored on
  *every* close path, keeping its listeners and joystick state (§9).
- **Keep the CRT material unlit.** `toneMapped: false` skips material tone
  mapping. Full-frame post-processing still affects the picture (§4).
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
- **Esc follows the stack.** The Library closes before the viewer. Outside
  Studio, Tab moves keyboard focus into the controls and G returns it to
  the game (§6).
