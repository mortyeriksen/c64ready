<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: A tour of every panel, dialog and button in C64 READY., in topics: the interface, media and drives, input, looks, options and the command line. -->

# User Guide

A tour of every panel, dialog and button in **C64 READY.** For a walkthrough
from blank screen to running demo, start with
[Getting Started](GETTING-STARTED.md). For what the machine can do, see
[Features](FEATURES.md).

Play RetroMorty’s [Last Light 1.3](https://mortyeriksen.itch.io/last-light) from **LOAD LIB**.

<!-- gallery overview label="Theme" -->

**Phosphor**
![The interface in the Phosphor theme's dark mode: amber on black.](/guide/overview-phosphor.webp)

**Classic**
![The C64 READY. interface in the Classic theme's dark mode: Commando Arcade's title screen on the CRT, the side panel of controls, and the Achievements window docked on the right.](/guide/overview-classic.webp)

**GEOS**
![The interface in the GEOS theme's dark mode: white on black.](/guide/overview-geos.webp)

**Breadbin**
![The interface in the Breadbin theme's dark mode: the brown keyboard with cream text.](/guide/overview-breadbin.webp)

**Out Run**
![The interface in the Out Run theme's dark mode: a magenta horizon glow over violet night.](/guide/overview-outrun.webp)

**Commando**
![The interface in the Commando theme's dark mode: sand on dark brown with orange accents.](/guide/overview-commando.webp)

**Art Deco**
![The interface in the Art Deco theme's dark mode: ivory text on peacock midnight with gilt borders and gold accents.](/guide/overview-artdeco.webp)

**Lookout Point**
![The interface in the Lookout Point theme's dark mode: moonlit lavender text on a starry indigo sky with campfire-amber main buttons.](/guide/overview-lookout.webp)

<!-- /gallery -->

Four regions: the **header** (branding, links and **ACHIEVEMENTS**), the
**display** (the emulated CRT), the **side panel** of control cards, and the
[Achievements window](GUIDE-ACHIEVEMENTS.md), docked on the right here with
Commando Arcade loaded.

The default **2.5X** picture leaves a single stack of controls beside it. A
smaller picture can give the controls room for two columns. On a phone the panel moves
[below the screen](GUIDE-INTERFACE.md#mobile-support). Most of it stays greyed
out until the ROMs load and you power on.

---

## Topics

- **[The interface](GUIDE-INTERFACE.md)**: The header, the display and the cards that run the machine, how to arrange them, on desktop and mobile.
- **[Live Monitor](GUIDE-MONITOR.md)**: See what the C64 is doing, understand how it works and inspect captured evidence.
- **[Media and drives](GUIDE-MEDIA.md)**: Loading programs, disks, cartridges, tapes and tunes, and the Assembly64 catalog.
- **[Input](GUIDE-INPUT.md)**: Joysticks, mice, paddles and the keyboard and touch sticks on the two control ports.
- **[Themes](GUIDE-THEMES.md)** covers the eight built-in themes and how to design your own.
- **[Recording](GUIDE-RECORDING.md)** explains how to save a game as an MP4 with sound.
- **[Virtual Breadbin](GUIDE-VIRTUAL-BREADBIN.md)** lets you explore seven scenes, take the [Bedroom 1984 tour](GUIDE-VIRTUAL-BREADBIN.md#bedroom-1984) and place the C64 on your desk in AR.
- **[Achievements](GUIDE-ACHIEVEMENTS.md)**: Achievements and high scores for games, everyone's activity, profiles, the chat, and your passkey account.
- **[Options and setup](GUIDE-OPTIONS.md)**: Every setting in the Options dialog, and the first-run setup.
- **[The command line](GUIDE-CLI.md)**: The `c64rdy` tool for your cassettes, cartridges and disks: convert, inspect, repair and run them in batches.

---

To explore the running machine, open **MONITOR** in Controls. Its workspace
fills the browser window and follows your selected theme. See the
[Monitor walkthrough](GUIDE-MONITOR.md).

## Updates

![The "New version available." toast: the message, a Reload button, and a Later… button.](/guide/update-toast.webp)

C64 READY. is a Progressive Web App, so it updates itself in the background.
It checks for a new version when it starts, every ten minutes, and each time
you come back to it. Once one is downloaded and ready, a toast appears at the
bottom of the screen:

| Button | What it does |
| --- | --- |
| **Reload** | Applies the update and reloads into the new version. |
| **Later…** | Dismisses the toast and keeps your session running. The update applies the next time you launch the app. |

Your running machine is never swapped out from under you. Nothing changes until
you choose **Reload** (or relaunch later).

---

## Keyboard shortcuts

### App shortcuts

Hold **Cmd+Shift** on a Mac, or **Ctrl+Shift** on Windows and Linux. Both work
on every platform.

| With the modifier | Action |
| --- | --- |
| **O** | Opens the **ACHIEVEMENTS** window: the loaded game's achievements and high scores, everyone's activity, the chat and your account. Press it again, or **Esc**, to close. |
| **V** | Pastes the clipboard into the C64 as keystrokes, same as **PASTE**. |
| **F** | Opens **CRT SETTINGS** (also a button in [Options](GUIDE-OPTIONS.md#options)): the six looks and a slider for every setting behind them, remembered per look, with **Reset preset**. Drag it by its title bar. Press again, or **Esc**, to close. |
| **Y** | Switches to the next [theme](GUIDE-THEMES.md), the same as **THEME** in Options. The status line shows which one. |
| **Z** | Zooms the BREADBIN button 10x so you can watch its little demo, at your display's refresh rate. It still works as a button and opens [Virtual Breadbin](GUIDE-VIRTUAL-BREADBIN.md). Press again or **Esc** to shrink it. |
| **X** | Opens [Virtual Breadbin](GUIDE-VIRTUAL-BREADBIN.md) in Studio mode: the 3D scene and the C64 READY. logo, nothing else. Press it again to bring the controls back. The mode is remembered between visits. |

Only those letters are borrowed. **Ctrl** on its own is a real C64 key and
reaches the machine, and a text box keeps its own keys.

The **KEY MAP** dialog lists the same shortcuts under *App shortcuts*. It adds
**S**, a debug snapshot, handy when reporting a bug.

### Reserved keys

| Key | Action |
| --- | --- |
| **Esc** | Closes the topmost dialog, or the 3D viewer. Also leaves fullscreen, which the browser does itself. |
| **F9–F12** | RUN/STOP · C= · CLR/HOME · RESTORE (see [Key Map](GUIDE-INTERFACE.md#key-map)). |

While the screen has focus, every other key goes straight to the C64 per the
[Key Map](GUIDE-INTERFACE.md#key-map). Tab moves from the screen to the rest of
the interface. There, **Enter** and **Space** press the focused button, and the
keys stay with the interface. To type on the C64 again, click the screen or Tab
back to it. Clicking a button with the mouse hands the keyboard straight back to
the screen.

### Keyboard and accessibility

Every control can be reached and used without a mouse. **Tab** and
**Shift+Tab** move between controls, and **Enter** or **Space** presses the
focused one. A list, such as the Library or a drive directory, is a single Tab
stop: the arrow keys move inside it, **Home** and **End** jump to its first or
last row, and Tab leaves it. Every control has a name a screen reader can
announce, and all text in the Classic theme meets 4.5:1 contrast.

**Safari:** by default, Safari's Tab key skips buttons and links and stops only
at text fields, so most of the interface can't be reached. To change that, open
**Safari ▸ Settings ▸ Advanced** and turn on **Press Tab to highlight each item
on a webpage**. Or press **Option+Tab** instead of Tab, which reaches every
control without the setting.
