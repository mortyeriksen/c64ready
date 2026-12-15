<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: Every setting in the Options dialog of C64 READY., from video and sound to themes and ROM files, and the first-run setup. -->

# Options and setup

Every setting in the Options dialog, and the first-run setup. Part of the [User
Guide](USER-GUIDE.md).

## Options

Opened with **⚙ OPTIONS**. Hardware, display, sound and other settings, plus
ROM management. All choices persist in this browser.

![The Options dialog with Display, Theme, Video, Sound, Media, Other and ROM Files sections, TOAST: TOP CENTER beside ACHIEVEMENTS in Other.](/guide/options.webp)

### Display

| Button | What it does |
| --- | --- |
| **🖥 CRT** | Cycles the CRT look: **ON** (basic scanlines) → **TUBE** (phosphor mask, vignette, glow) → **B&W** (monochrome tube) → **ARCADE** (bright, sharp scanlines) → **HUM** (tube with a slow rolling hum bar) → **OFF** (flat, crisp pixels). |
| **CRT SETTINGS** | Opens the CRT settings panel (also **Cmd/Ctrl+Shift+F**). See below. |
| **ATTRACT MODE** | Off by default, showing a simple "press power to boot" hint while the machine is off. Turn it on for the animated attract demo. |
| **3D MODEL SIZE** | Choose the model for [Virtual Breadbin](GUIDE-LOOKS.md#virtual-breadbin): **SMALL** (default, light on memory), **AUTO** (lighter on phones and tablets, detailed 4K on desktop) or **LARGE** (always 4K). Takes effect next time you open the viewer. |
| **STAY AWAKE** | Keeps the screen from dimming or locking (which would pause the emulator) while a demo runs. |
| **BREADBIN BUTTON FX** | On by default: a tiny demo plays inside the BREADBIN button, dark pixels drifting through ten 3D sine patterns. Turn it off for a plain button. |

The CRT settings panel has the six looks and a slider for every setting behind
them, remembered per look, plus **Reset preset**. Drag it by its title bar, and
press **Esc** to close it. The header logo follows the scanline, brightness,
contrast, saturation and hum sliders too.

The attract demo steps aside if your system asks for reduced motion or the GPU
can't keep up.

![The CRT settings panel floating over the top-right of the picture: six look buttons with ON selected, sliders for scanlines, beam width, softness, mask, brightness, contrast, saturation, vignette, black level and hum bar, a mask type selector, and a Reset preset button.](/guide/crt-settings.webp)

### Theme

| Button | What it does |
| --- | --- |
| **THEME** | Opens a visual picker for the eight built-in themes and any you have imported. Preview the **Dark** and **Light** colours, choose a card, then **APPLY THEME**. See [Themes](GUIDE-LOOKS.md#themes). |
| **APPEARANCE** | **SYSTEM** (the default) follows your device's dark or light setting. **DARK** and **LIGHT** keep one. The screen, CRT looks and Virtual Breadbin look the same in both. The header's appearance button does the same. |
| **IMPORT** / **EXPORT** / **REMOVE** | Load a theme file, save the current theme as a complete file, or remove an imported theme from this browser. |

### Video

| Button | What it does |
| --- | --- |
| **VIC** | Switches the VIC-II graphics chip: **6569** (original PAL breadbin, NMOS) ↔ **8565** (late PAL C64C/C128, HMOS, with a 1-cycle pixel delay some demos use). |
| **PAL** | Switches the palette: **Colodore** (VICE's modern default, sharper and more saturated) ↔ **Pepto** (the classic 2001 palette, from measurements). Applies within one frame. |

### Sound

The **master volume** at the top of this section sets how loud the SID and
drive sounds play. Drag to set the volume, or click the speaker to mute. It
starts at 70%, which keeps the emulator close in loudness to other apps. The
scale follows your ears: mid-slider is about half as loud. Muted, the speaker
shows a red ✕ and the machine keeps playing silently. Raising the volume from
silent un-mutes.

| Button | What it does |
| --- | --- |
| **SID** | Switches the SID sound chip model: **6581** (original) ↔ **8580** (later revision). |
| **SID2** | A second SID: **OFF** → **8580** → **6581**. Its row also has **STEREO/MONO** and **ADDRESS** (default `$D420`). Stereo puts SID 1 left and SID 2 right. |
| **ENGINE** | **reSID WASM** (default) or **reSID JS**. They sound the same, but WASM uses far less CPU. If WebAssembly can't start, it switches to reSID JS. |
| **DRIVE SOUND** | Plays synthesized 1541 sounds (motor hum, head-stepper clicks, fast-load chatter) while the drive is active. |

The mix and address buttons are disabled while SID2 is off.

**ADDRESS** cycles `$D420`, `$D500`, `$DE00` and `$DF00`, skipping any that
clash. A tune can also pick another `$20` step in `$D420-$D7E0` or
`$DE00-$DFE0`. `$DE00-$DFFF` needs an empty cartridge slot, and `$DF00-$DFFF`
can't be used with RAM Expansion.

A single SID plays centered at the same volume in either mix. Recordings keep
the stereo mix. A saved state restores the SIDs it was saved with.

Both engines are the same port of **VICE's reSID**, Dag Lem's
transistor-level model of the real chip's oscillators, envelopes, analog filter
and DACs. It is checked against VICE recordings, and runs as JavaScript or as
WebAssembly. What you hear is the modelled chip, not a lookalike synthesizer.

Audio runs at **48 kHz**, the usual device rate on modern hardware. If sound
trails the picture (noticeably in **Safari on macOS**), set your output device
to **48 000 Hz** in **Audio MIDI Setup** (Applications ▸ Utilities). A mismatched
system rate makes the browser resample the SID stream, which adds a fixed lag.

### Media

| Button | What it does |
| --- | --- |
| **AUTORUN** | Starts media automatically. A PRG loaded through a drive runs if it is BASIC or has a BASIC `SYS` stub. Other machine code stays at `READY.`. Off, loading and starting is up to you. See [Loading a .prg](GUIDE-MEDIA.md#loading-a-prg) for loading without a drive ROM. |

### Other

| Button | What it does |
| --- | --- |
| **RECORDER** | The largest size **● RECORD** captures: **720p → 1080p** (default) **→ 1440p → 4K → NATIVE**. |
| **RUN IN BACKGROUND** | **OFF** (default): the machine pauses when the app leaves the foreground, and resumes when it returns. **ON**: it keeps running and playing. |
| **ACHIEVEMENTS** | **ON** (default): games with a set earn [achievements and high scores](GUIDE-ACHIEVEMENTS.md). **OFF**: nothing you load is checked. The chat still works. |
| **TOAST** | Where [achievement toasts](GUIDE-ACHIEVEMENTS.md#toasts) show on the screen: a corner or the middle of the top or bottom border, **TOP CENTER** by default. Virtual Breadbin has its own, set with its toast button. |

See [Recording](GUIDE-LOOKS.md#recording) for how the recorder size works.

The app leaves the foreground when another window takes focus, the tab is
hidden or the phone locks. A hidden tab runs at full speed only while it makes
sound, so keep the sound on. Muted, the browser slows it to a crawl until you
return.

### ROM Files

The C64 needs Commodore's KERNAL, BASIC and CHARGEN ROMs (plus an optional 1541
ROM for True Drive Emulation). A status line shows which are present. On first
run the [Setup dialog](#setup-c64-ready) walks you through loading them.

| Control | What it does |
| --- | --- |
| **LOAD…** (per ROM) | Loads a ROM file from your device for KERNAL, BASIC, CHARGEN or 1541 DOS. |
| **CLEAR** | Removes all cached ROM uploads from browser storage. |

> ⚠️ Commodore's ROMs are copyrighted and **not** bundled. Supply them
> legally. See [Getting Started](GETTING-STARTED.md#1-set-up-roms).

---

## Setup C64 READY.

![The Setup C64 READY. dialog with the Fetch ROMs tab selected and editable example URLs.](/guide/setup-dialog.webp)

Appears on first run, when no ROMs are found. The C64 can't boot without
them. The closing button reads **Find them later** until the three required
ROMs are in, then **Done**. **Done** closes setup and powers on the C64. **Find
them later**, the close button and Escape dismiss setup without powering on.

[Getting Started](GETTING-STARTED.md#1-set-up-roms) has the walkthrough: the
three tabs (**Fetch ROMs**, **VICE folder**, **Upload files**), the filenames
and the licensing note. Fetch opens first with editable links when defaults
are available. Downloads begin only after pressing **FETCH ROMS**.
