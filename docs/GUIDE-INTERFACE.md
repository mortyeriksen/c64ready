<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: The C64 READY. interface: the header, display, mobile layout, control cards, key map and panel arrangement. -->

# The interface

The header, display, mobile layout and control cards. Part of the [User Guide](USER-GUIDE.md).

![The desktop at 2.5X with Status, Controls, Media Load, Assembly64 and Control Ports beside the READY screen.](/guide/overview.webp)

## Header

![The header: the C64 READY. wordmark on the left, and the appearance switch, BLOG, ABOUT, DOCS, ACHIEVEMENTS, GitHub, YouTube and Facebook buttons on the right.](/guide/header.webp)

| Control | What it does |
| --- | --- |
| **C64 READY.** wordmark | The logo. Purely decorative. |
| **Appearance** (moon, sun or screen) | Switches between dark, light and following your system (the default). From the default, the first click shows the other mode, the second your system's mode, the third follows the system again. The icon: moon for dark, sun for light, screen for system. Also **APPEARANCE** in Options ▸ Theme. Shown on phones too. |
| **ABOUT** | Opens the About panel: what the emulator is, how the project started, known issues and credits. |
| **DOCS** | Opens this documentation site. |
| **ACHIEVEMENTS** (the trophy) | Opens the [Achievements window](GUIDE-ACHIEVEMENTS.md): achievements, high scores, activity and the chat with other C64 READY. users. A number on the button counts chat messages that arrived while the window was closed. Shown on phones too, as the trophy alone. |
| **GitHub** | The full source, on GitHub. Desktop only. On a phone the link is in the About panel. |
| **YouTube** | The C64 READY. channel. Desktop only, likewise. |
| **Facebook** | The C64 READY. page on Facebook. Desktop only, likewise. |

> **Install as an app.** On supported browsers a small *"Install C64 READY."*
> card appears at the top of the side panel. Installing gives you an offline,
> app-like launcher. Dismiss it with its **✕** and it won't return.

On supported desktops, install C64 READY. in Chrome or Edge. Right-click a
`.d64`, `.crt`, `.tap` or `.prg` file and choose **Open With → C64 READY**.
Allow access if prompted. The app uses your **AUTORUN** setting and keeps a
copy in Library. The original file stays unchanged. Certificates also use
`.crt`, so choose C64 READY. only for C64 cartridges.

---

## Display

The screen is a live canvas showing the C64's video output, framed by a CRT
bezel (styled by the **CRT** effect in Options).

**The picture is never stretched.** It keeps the C64's own 384x272 proportions
at every size, window shape and CRT look. A narrower window makes it smaller,
never squashed, and the bezel shrinks with it. On a phone held sideways a large
size may be taller than the screen: scroll, or pick a smaller size. **⛶ FULL**
centres the picture on the whole screen with bars around it.

- **Click the screen** to give it keyboard focus, needed before typing or
  before a game that polls the keyboard will see your keys. While something
  else has the keyboard, the screen says so in the middle of the picture.
- **Drag & drop** a `.PRG`, `.D64`, `.CRT`, `.TAP`, `.T64`, `.SID` or `.REU` file
  onto the screen to load it (pointer devices). The hint below the monitor reminds you.
- **On touch devices**, tap the screen to raise the on-screen keyboard. The
  screen says so until your first tap.

---

## Mobile support

On phones and tablets, the display sits above the control cards. Scroll to reach
media and equipment, and use **+** to add panels. The cards stack into one column
whenever the controls area is narrow, including in a resized desktop window. Your
saved two-column layout returns when it fits.

Turn to landscape and tap **FULL** for a larger picture. Choose
[Touch Joystick](GUIDE-INPUT.md#touch-joystick) on the Control Ports card to play,
or tap the display to bring up the keyboard. USB and Bluetooth gamepads can
also use the control ports.

<div class="mobile-views">
<figure><img src="/guide/mobile-portrait.webp" alt="C64 READY. in portrait on a phone, with the display above the Phosphor dark controls."><figcaption>Portrait</figcaption></figure>
<figure><img src="/guide/mobile-landscape.webp" alt="C64 READY. in landscape on a phone, with a game and touch joystick controls."><figcaption>Landscape</figcaption></figure>
</div>

Use **Add to Home Screen** in your browser to
[install the app](GETTING-STARTED.md#9-on-phones-and-tablets).

---

## Status

![The Status card showing live performance and a Running line.](/guide/status.webp)

A read-only card. The badge reports live performance: **frames per second**,
**frame time** in milliseconds, and the JavaScript **heap** in megabytes. The
line below is the current activity: `Running`, load progress, or an error.

---

## Controls

![The Controls card with POWER, RESET, PAUSE, MONITOR, VIRTUAL BREADBIN, SIZE, FULL, KEY MAP, PASTE, OPTIONS and RECORD buttons.](/guide/controls.webp)

| Button | What it does |
| --- | --- |
| **⏻ POWER** | Cold-boots the machine (and powers it off). Enabled once the ROMs are loaded. |
| **↺ RESET** | Cold-resets the running machine, equivalent to a power-cycle, so it re-runs the boot sequence. |
| **⏸ PAUSE** | Freezes emulation. Press again to resume. |
| **MONITOR** | Opens [Live Monitor](GUIDE-MONITOR.md) to explore the machine, inspect a frame and follow its activity. |
| **BREADBIN** | Opens [Virtual Breadbin](GUIDE-VIRTUAL-BREADBIN.md), a full-screen 3D scene of the C64. The button reads **VIRTUAL BREADBIN** when space allows. |
| **SIZE: 2.5X** | Cycles the picture size **1X → 2X → 2.5X → 3X → MAX** (more below). |
| **⛶ FULL** | Enters fullscreen. Exit with **Esc** or the **✕** button. |
| **KEY MAP** | Shows the full [keyboard mapping](#key-map). |
| **📋 PASTE** | Reads your system clipboard and types it into the C64 keyboard buffer, handy for pasting BASIC listings. |
| **⚙ OPTIONS** | Opens [Options](GUIDE-OPTIONS.md#options): VIC-II / SID / palette variants, display and sound toggles, and ROM files. |
| **● RECORD** | Records the whole window with sound to an `.mp4`. See [Recording](GUIDE-RECORDING.md). Needs a browser that supports screen capture and media recording. |

The screen starts at **2.5X** (960 × 680) where it fits. **MAX** fills the width instead.
Nothing is stretched. A size too big for your window is skipped. On a landscape
phone the cycle is 1X → 2X → MAX. The side panel narrows to make room for the
larger sizes.

---

## Autopilot

**Experimental.** Choose **+** in the bottom-right corner, then **Autopilot**.
Open **Supported games** and press **▷** beside **Last Light** to try it offline.
Press **STOP** to take over. Trophies and scores stay off until reset.

![Autopilot playing Last Light, with the joystick grid, Fire indicator, Stop button and supported games.](/guide/autopilot.webp)

Search by title or choose **IN LIBRARY**. A dashed play button means
you need the cartridge. Select **?** for the exact edition.

| Game | How to start |
| --- | --- |
| Last Light 1.3 | Included in your library. |
| Bomb Jack | Use the OneLoad64 v5 cartridge. |
| Commando Arcade | Press **START** at the Nostalgia EasyFlash menu. |
| The Last Ninja | Press **START** at the MultiLoad64 EasyFlash title screen. |
| Maniac Mansion and Zak McKracken | Use **▷** on the game's own row. Both share one EasyFlash cartridge. Zak plays until Annie joins. |
| Ghosts 'n Goblins Arcade | Use **▷** for a fresh start. Later stages are experimental. |

The grid and **FIRE** show the inputs on port 2. You can collapse the
panel or open [Virtual Breadbin](GUIDE-VIRTUAL-BREADBIN.md) while Autopilot
plays. Return to the panel to stop it. See [Known Issues](KNOWN-ISSUES.md#demos-games-in-general)
for games that need a fresh start.

---

## Live Monitor

Open **MONITOR** in Controls to explore the running machine visually.
See the [Live Monitor guide](GUIDE-MONITOR.md) for the overview, captured frames
and technical details.

## Rearranging the interface

The side panel is yours to lay out: reorder cards, move them between the
columns, hide them and bring them back. The default order is Status, Controls,
Media Load, Assembly64 and Control Ports.
Other panels start hidden. Loading media reveals new controls at the bottom of
each column in turn: 1, 2, 1, 2. The same goes for Library, Load Any and saved
states. A layout you have customised keeps its order and visibility. Changes are
remembered in this browser.

### Rearranging

Drag a card by its grip handle (**⠿**) to move it within its column or across to
the other. A dashed outline shows where it will land. You can put every card in
one column. The other then stays an outlined empty target.

From the keyboard, Tab to a card's handle, then use **↑** / **↓** to move the
card within its column, **←** / **→** to move it to the other column, and
**Home** / **End** to send it to the top or bottom.

### Hiding

While you drag, a square **Hide** target appears in the bottom-right corner. Drop
a card there and it leaves the panel, keeping its place in the saved layout.
From the keyboard, press **Delete** (or **Backspace**) on a card's handle.

![The Media Load card over the highlighted Hide target in the bottom-right corner.](/guide/panel-hide.webp)

### Adding one back

While anything is hidden, a **+** sits in that corner. It opens a picker of the
hidden cards. Choosing one puts it back at the bottom of its column. After ROM
setup, an animated hint points to **+** until you click it once. From the
keyboard, Tab to the **+** and press **Enter**, use **↑** / **↓** to pick a card
in the list, and press **Enter** again.

![The "Show hidden panels" dialog listing Cartridge and Datasette, each a row you can click to bring that panel back.](/guide/panel-restore.webp)

**Options ▸ Display ▸ RESET PANELS** restores the default layout.

---

## Key Map

![The Key Map dialog showing the PC-to-C64 key mapping for special keys, letters, digits and symbols.](/guide/keymap.webp)

A reference (opened with **KEY MAP**) for how your PC keyboard maps onto the C64.
The special keys are worth memorising:

| PC key | C64 key |
| --- | --- |
| **F9** | RUN/STOP |
| **F10** | C= (Commodore key) |
| **F11** | CLR/HOME |
| **F12** | RESTORE (NMI) |
| **Enter** | RETURN |
| **Backspace / Delete** | INST/DEL |
| **Arrows** | CRSR movement |
| **^** | ↑ · **_** produces ← |
| **Esc** | reserved (closes dialogs, exits fullscreen) |

Click the screen to capture keyboard focus before typing.

---

## Directory zoom

![The Directory zoom viewer showing a disk's directory enlarged: a rainbow PETSCII "Genesis Project" logo over "Raster Time", hidden in the filenames, reads as a full picture.](/guide/directory-zoom.webp)

Opened with the **🔍** button in a drive's directory panel. It shows the disk's
filenames large (filenames only, no block counts or type tags), so the PETSCII
artwork many demos hide inside their directory listing reads clearly (above,
the *Raster Time* disk by Genesis Project).

---

## Chat

Open **ACHIEVEMENTS** in the header (the trophy) for the chat, the loaded game's
achievements and high scores, everyone's activity and your account. See
[Achievements](GUIDE-ACHIEVEMENTS.md#chat).
