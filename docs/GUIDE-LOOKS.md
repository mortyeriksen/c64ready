<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: Themes and the theme file format, the Virtual Breadbin 3D viewer with its scenes, and recording video of what you play in C64 READY. -->

# Looks and Virtual Breadbin

Themes and their file format, the Virtual Breadbin 3D viewer, and recording what you
play. Part of the [User Guide](USER-GUIDE.md).

## Themes

A theme sets the interface's colours and lays a faint pattern on the page
behind the panels. **Classic** is the default, seven more are built in, and you
can import your own. The screen, the CRT looks and Virtual Breadbin keep their own
colours whatever the theme. The monitor takes its corners from the theme, from
square in GEOS to rounded in Lookout Point. **CRT OFF** and fullscreen keep
square corners. The documentation follows your theme and its dark or light
appearance.

On a first visit, the welcome screen wears a built-in theme picked at random,
and the app keeps it when you leave. Once your ROMs are loaded, a visual picker
appears once so you can choose another.

The gallery shows each theme in dark mode on the left and light mode on the
right. Step through it with **Previous** and **Next**.

<!-- gallery themes -->

**Phosphor**: An amber monitor with scanlines in dark mode, green-bar printer paper in light.

![Phosphor: amber on black in dark mode, black ink on white paper ruled in green over a green-bar page in light mode.](/guide/theme-phosphor.webp)

**Classic**: The C64's own blue, from the boot screen, over a large, subtle grid.

![Classic: deep VIC blue in dark mode, white Paper panels with blue text in light mode.](/guide/theme-classic.webp)

**GEOS**: Black on white over a dither, like the C64's own desktop.

![GEOS: white on black in dark mode, black on white in light mode.](/guide/theme-geos.webp)

**Breadbin**: The machine itself: brown keys in dark mode, the beige case in light, over a woven crosshatch.

![Breadbin: brown keyboard with cream text and orange accents in dark mode, the beige case outlined in key brown with red and blue accents in light mode.](/guide/theme-breadbin.webp)

**Out Run**: The sunset over the road: neon night in dark mode, a pink and orange sky in light, over a fine grid.

![Out Run: a magenta horizon glow over violet night with yellow and cyan accents in dark mode, a pink-to-orange sunset sky with lilac panels and magenta edges in light mode.](/guide/theme-outrun.webp)

**Commando**: Night road and muzzle flash in dark mode, khaki and olive drab in light, over dots.

![Commando: sand on dark brown with orange accents in dark mode, khaki outlined in olive drab with muzzle-flash orange accents in light mode.](/guide/theme-commando.webp)

**Art Deco**: Gold and jade: ivory type on peacock midnight in dark mode, navy ink on ivory paper in light, over rows of fans.

![Art Deco: ivory text on deep peacock blue with gilt borders, gold and jade accents in dark mode, navy ink on ivory paper ruled in gilt with gold and jade accents in light mode, rows of fans on the page in both.](/guide/theme-artdeco.webp)

**Lookout Point**: A pirate's lookout: the night watch under twinkling stars in dark mode, the sea by day in light, over rows of waves.

![Lookout Point: moonlit lavender text on a starry indigo sky with campfire-amber main buttons in dark mode, indigo ink on twilight lavender with solid indigo main buttons over rows of waves in light mode.](/guide/theme-lookout.webp)

<!-- /gallery -->

Open the visual picker with **THEME** in [Options ▸ Theme](GUIDE-OPTIONS.md#theme).
Each card shows the theme's pattern and its **LOAD ANY** button. Click anywhere
on the card or use the arrow keys to select it. **Dark** and **Light** preview
the cards only. **APPLY THEME** saves the theme and keeps your appearance
setting, including **System**. Choose **KEEP CURRENT** or press Escape to cancel.

Imported themes appear as extra cards with a diamond icon. A theme with only
one mode shows the same colours in both previews.

![Choose your look, with eight illustrated theme cards and Keep current and Apply theme buttons.](/guide/theme-picker.webp)

**IMPORT** loads a theme file, which then stays in this browser. **REMOVE**
takes an imported one out again. **EXPORT** saves the current theme with every
colour filled in. The one exception is the button colours (see **Buttons**
below): a theme that leaves them out exports without them, so they keep
following its other colours as you edit.

A theme file is JSON. Here is the start of one, with Classic's colours. The `…`
lines stand for the rest. A theme only needs the colours it changes. Each mode supports 156 colours. Export Classic to get a template to edit.

```jsonc
{
  "format": "c64ready-theme/2",
  "name": "My theme",
  "author": "optional",
  "modes": {
    "dark": {
      "crt-bg": "#070a1c",
      "ui-bg": "#0b0e24",
      "panel-bg": "#11142e",
      "border": "#2c2f63",
      "control-bg": "#1a1a30",
      "text": "#ccd0ec",
      "dim": "#8e8eb7",
      "accent": "#7471ec",
      "green": "#8fe985",
      "amber": "#e6dd6b",
      "red": "#d76b70",
      …
    },
    "light": {
      "crt-bg": "#e8e9f3",
      "ui-bg": "#f4f5fb",
      "panel-bg": "#ffffff",
      "border": "#cfd2e7",
      "control-bg": "#eef0f8",
      "text": "#23264d",
      "dim": "#53567d",
      "accent": "#4c49c0",
      "green": "#2a7337",
      "amber": "#7a5d00",
      "red": "#b8323b",
      …
    }
  },
  "look": {
    "dark": { "pattern": "stars", "size": "medium", "twinkle": true }
  }
}
```

- **Modes**: give `dark`, `light` or both. A theme with only one mode always
  shows that one, whatever the appearance setting.
- **Colours**: each key is one of the interface's colour names (an exported
  file lists them all), and each value a plain colour: `#rgb`, `#rrggbb`,
  `#rrggbbaa`, `rgb()` or `rgba()`. Any colour you leave out keeps its Classic
  value for that mode.
- **Buttons**: buttons have colours of their own. `button-bg` is the face,
  and the labels use `button-text`, `button-dim`, `button-accent`,
  `button-accent2`, `button-green`, `button-amber`, `button-red`. Left out,
  buttons use the theme's `control-bg`, `text`, `dim` and accent colours, like
  the fields.
- **Main buttons** such as **FETCH ROMS** use `primary-bg`, `primary-text`,
  `primary-dim`, `primary-accent`, `primary-accent2`, `primary-green`,
  `primary-amber`, `primary-red` and `primary-border`. These default to the
  button colours and the border.
- **Equipment panels** use `panel-title` for headings and `load-bg` and
  `load-ink` for the face and text of **LOAD ANY**. The picker shows the same
  colours. Use `load-secondary` for **LOAD LIB**, **LOAD STATE**, drive 8's
  **LOAD** and **BLANK**, and **EXPLORE**. These four colours follow `dim`,
  `primary-bg`, `primary-accent2` and `button-accent2` when omitted.
- **Stripes**: `accent-stripe` colours stripes laid over a fill, such as the
  Monitor's memory pages a captured screen was read from. Left out, it is the
  theme's `accent` at 30% opacity.
- **Keys**: key labels, and the keys you can press in Control Ports and
  **KEY MAP**, are neutral tints of the theme's `text` colour. `kbd-bg`,
  `kbd-border`, `kbd-hover` and `kbd-ink` have no effect, but a theme that sets
  them imports fine.
- **Page pattern**: the optional `look` names a pattern for each mode, drawn
  on the page behind the panels: `dither`, `bars`, `scanlines`, `grid`,
  `dots`, `fans`, `weave`, `stars`, `waves` or `none`, with a `size` of
  `small`, `medium` (the default) or `large`. It is drawn in `pattern-ink`,
  which has to be faint (an alpha of 0.15 or less, such as
  `rgba(0, 0, 0, 0.08)`) so the header text over it stays readable. Left out,
  the pattern uses the theme's `text` colour at 0.07. On a system set to ask
  for more contrast, the page stays plain. A file in the version 1 format
  (`c64ready-theme/1`) imports too, with no pattern.
- **Twinkle**: add `"twinkle": true` to a mode's look and its pattern
  twinkles. With `stars`, a few bright stars at a time flash and fade, each
  flash somewhere new. Other patterns flash a fainter copy of themselves the
  same way. Twinkle is drawn in the theme's `text` colour, brighter than the
  pattern ink, since it only shows for a moment. A system set to reduce motion
  keeps the pattern still, and so does the full-screen display.
- **Checks**: a file with an unknown name, a value that is not a colour, a
  pattern or size that is not on the list, a `twinkle` that is not `true` or
  `false`, an ink stronger than 0.15, or a missing `name` or `modes` is
  refused, and the message says which. Importing a file with the same name as
  an imported theme replaces it.

---

<div id="retro-vibes"></div>

## Virtual Breadbin

![The Virtual Breadbin 3D scene: a Commodore 64, 1541 drive and 1702 monitor on the desk of a darkened 1980s bedroom, lit by a desk lamp, with venetian blinds and a corkboard on the wall behind.](/guide/retro-vibes.webp)

In Controls, choose **BREADBIN** (or **VIRTUAL BREADBIN** on a wide panel) to see your C64 in a full-screen 3D scene.

If the view slows down, Virtual Breadbin can soften the water reflections in
IK+ Sunset and reduce the light cast by the clock and lava lamp in 80s Bedroom.
It checks performance again when you resize the window or change scenes.

When **Touch Joystick** is assigned to a control port, its stick and buttons remain
available over the 3D scene.

| Control | What it does |
| --- | --- |
| **Drag** | Rotate the view. |
| **Scroll / pinch** | Zoom. |
| **Double-click / double-tap** | Powers the C64 on when it's off, so you can boot the machine without leaving the 3D scene. |
| **🎬** | Change the scene. |
| **⛶** | Glides the camera to a head-on view that fills the frame with the monitor, a virtual fullscreen. From the side or behind, it swings around the monitor to its screen. Drag or scroll to break out of it. |
| **Toast** | While achievements are on: drag a sample [toast](GUIDE-ACHIEVEMENTS.md#toasts) to where toasts should show, and its corner to size them. Click again or press **Esc** when done. |
| **Trophies** | While a game with achievements is loaded: shows and hides the [trophy HUD](GUIDE-ACHIEVEMENTS.md#trophies-in-virtual-breadbin). |
| **Fog** | In Foggy Spotlight on a computer, turns the stage smoke off and on. With it off, the beam shows as a soft cone, as on phones and tablets. It is remembered. |
| **🥽 ENTER VR** | View in VR (shown when a headset or the WebXR emulator is available). |
| **🥽 ENTER AR** | Put the machine on your real desk (shown on a Meta Quest and on Android phones that support AR). See [Virtual Breadbin in AR](#virtual-breadbin-in-ar). |
| **ⓘ model credit** | Shows attribution for the 3D model. |
| **Cmd+Shift+X** / **Ctrl+Shift+X** | **Studio mode**: hides everything else in this table (the mouse pointer included) and leaves the scene alone with the C64 READY. logo, for screenshots and video. Toasts and the trophy HUD still show. The same keys bring the controls back. It is remembered, so the scene reopens the way you left it. |
| **✕** or **Esc** | Close and return to the emulator. |

### Scenes

The **🎬** button cycles through five scenes. Each strip in the gallery shows
the scene from the default view, up close, and from a low angle. Step through
them with **Previous** and **Next**.

<!-- gallery scenes -->

**Synthwave**: A glowing neon highway toward a banded sun and a city skyline, palms and contoured mountains driving past.

![Three views of the Synthwave scene: the C64 setup on a glowing neon grid under a banded Outrun sun, a lit city skyline and wireframe mountains.](/guide/retro-vibes-synthwave.webp)

**Starry Plain**: A pulsing grid beneath the Milky Way and the occasional meteor.

![Three views of the Starry Plain scene: the machine on a dark pulsing grid beneath a blue-violet Milky Way, deep star field and occasional meteor.](/guide/retro-vibes-starry-plain.webp)

**Foggy Spotlight**: A theatre spotlight cutting through stage smoke onto a worn studio floor. On a computer, the **Fog** button turns the smoke off.

![Three views of the Foggy Spotlight scene: the setup in a pool of warm light on a worn, scuffed studio floor, stage smoke drifting through the beam and settling low around the machine, the rest of the studio dark.](/guide/retro-vibes-foggy-spotlight.webp)

**IK+ Sunset**: A courtyard by the bay at dusk, a torii gate before the setting sun.

![Three views of the IK+ Sunset scene: a stone courtyard by a bay at dusk, a black torii gate rising from the water in front of the setting sun, an autumn maple and a fishing village on the shores.](/guide/retro-vibes-ikplus.webp)

**80s Bedroom**: A teenager's bedroom at night, the C64 under an amber lamp.

![Three views of the 80s Bedroom scene: a 1980s teenager's bedroom at night, the C64 on a wooden desk under an amber lamp, a plaid-duvet bed, venetian blinds with stars beyond, posters and a corkboard on patterned wallpaper, a wood-grain TV beside the desk and clutter on the floor.](/guide/retro-vibes-80s-bedroom.webp)

<!-- /gallery -->

Which model loads is set by **3D MODEL** in [Options](GUIDE-OPTIONS.md#options).

<div id="retro-vibes-in-ar"></div>

### Virtual Breadbin in AR

**🥽 ENTER AR** stands the C64, the 1541 and the 1702 on your own desk at their
real size, the case 40 cm wide, with the running machine on the monitor. Walk
around it and it stays where you put it.

<figure class="portrait-shot">
  <a href="/guide/retro-vibes-ar-on-a-desk.webp"><img src="/guide/retro-vibes-ar-on-a-desk.webp" width="1008" height="2244" loading="lazy" alt="A phone view of the C64 and 1702 monitor on a real desk, with RE-PLACE, keyboard and EXIT controls. Open the full-size screenshot."></a>
  <figcaption>Virtual Breadbin in AR on a phone. Tap the C64 and drag sideways to turn it.</figcaption>
</figure>

| | Phone | Headset |
| --- | --- | --- |
| **Place it** | Point at a table until the ring and the outline of the machine show, then tap. | Point at a table and pull the trigger or pinch. With room setup it finds the desk by itself. |
| **Turn it** | Tap the machine to select it, drag one finger sideways to turn it, and tap again when done. Twisting with two fingers also works. | Squeeze the grip and turn the controller. |
| **Power on** | **⏻ POWER** while it is off. | Point at it and pull the trigger or pinch. |
| **Play** | The touch joystick, and **⌨** for the keyboard. | The thumbstick and trigger (or a pinch) are the joystick in port 2. A Bluetooth keyboard types on the C64. |
| **Move it** | **↺ RE-PLACE** | **RE-PLACE** on the panel beside the machine |
| **Leave** | **✕ EXIT**, or the back button | **EXIT** on the panel, or the system button |

A Quest remembers where the machine stood and puts it back there the next time.
What the headset knows about your room stays on the device.

---

## Recording

Capture the whole browser window, with sound, to an `.mp4` video using the
**● RECORD** button in [Controls](GUIDE-INTERFACE.md#controls), enabled once
the machine is powered on. Click it, pick the window (or screen) to share in the
browser prompt, and the button becomes **⏹ STOP RECORDING**. Press stop and
the file downloads as `c64ready-<date-and-time>.mp4`.

- **It records everything on screen**, [fullscreen](GUIDE-INTERFACE.md#controls)
  and [Virtual Breadbin](#virtual-breadbin) included. Share **"Entire Screen"** in the
  browser's prompt for those, since a window or tab share does not follow the
  picture into fullscreen. The button lives in the side panel, so start
  recording *before* you enter those modes. To stop from inside them, use the
  browser's "Stop sharing" control, or leave the mode and press
  **⏹ STOP RECORDING**.
- **The audio is the emulator's own output**, tapped directly, so it stays clean
  and in sync even while the machine is muted.
- **The video has a resolution ceiling**, set by **RECORDER** in
  [Options ▸ Other](GUIDE-OPTIONS.md#other): 720p, 1080p (the default), 1440p,
  4K or **NATIVE**. Without it, a HiDPI display would record far more pixels
  than the C64 picture needs. A larger surface is scaled down to fit, aspect
  ratio intact. A smaller one is recorded as it is. **NATIVE** removes the
  ceiling. A new ceiling applies from the next recording, not the one running.
  Browsers that ignore the request record at native size.
- **Desktop Chrome and Safari** (and other Chromium browsers such as Edge, Opera,
  Brave). Elsewhere the button explains why instead of recording.
- **Safari may end the capture when the page loses focus**, for example on a
  file dialog or an app switch. The recording so far is saved and the status
  line says what happened. For a long take, load what you need before pressing
  RECORD, or use Chrome.
