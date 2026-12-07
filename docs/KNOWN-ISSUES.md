<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: What is missing, approximate or still rough in C64 READY., from hardware that is not emulated to file format limits and performance. -->

# Known Issues

What is missing, approximate or still rough in C64 READY. For what works, see
the [Features](FEATURES.md) overview; for how each chip stands against the real
hardware, see [Component status](COMPONENT-STATUS.md).

Found something broken? Note the demo and where it breaks, and
[open an issue on GitHub](https://github.com/mortyeriksen/c64ready/issues).

---

## Open demo bugs

- **None at the moment.**

## Demos & games in general

- **NTSC-only productions won't run**: the machine is PAL.
- On **slower phones and tablets**, the heaviest demos may drop visible frames
  or slow down.

## Graphics boundaries with cartridges or tracing

With a cartridge attached or tracing enabled, mid-line memory or video-bank
changes can affect the wrong pixels. Normal rendering passes these boundary
tests. See the [VIC-II architecture](VIC2-ARCHITECTURE.md#fetch-fed-graphics).

## Hardware not emulated

- **NTSC machines**: only the PAL C64 is modelled. NTSC raster geometry and
  timing are out of scope, so NTSC-only software is too.
- **Three-SID tunes** are not supported. Two-SID tunes play in Safe view only;
  their Voices view is unavailable. Expansion addresses `$DE00-$DFFF` need an
  empty cartridge slot, and `$DF00-$DFFF` cannot share an attached REU.
- **Cartridge families beyond the five in the Features list and
  ACIA modem cartridges** (SwiftLink) are not implemented.
- **The Hayes Modem needs a relay** to reach the internet. `c64rdy serve`
  provides one. A relay on your own computer used from the public site is
  blocked by Safari, and Chrome asks for permission first.

## IEC plugin limits

- The standard serial helper receives data. Custom TALK senders can use the raw
  line API. SRQ, burst serial, JiffyDOS and printer firmware CPUs are not modelled
  by the helper.
- IEC Printer implements an MPS command subset, with browser text fonts and
  approximate character mapping. Reverse text, full PETSCII graphics and printer
  ROM fonts are not supported. Print Shop compatibility depends on its selected
  printer driver and disk version, its Epson output uses different commands.
  Jobs hold up to 512 KB, and each print action shows at most 100 Letter pages.
  The browser controls the print dialog and available PDF destinations.
  Headless CLI runs export SVG or HTML, with PDF saving through a browser.

## Unmodelled hardware quirks

Deliberate simplifications inside otherwise-emulated chips, each a
model-specific glitch or corner case with negligible impact on practical
software:

- **6569 fetch-address glitch**: an obscure video-fetch artifact of the original
  6569 (not the 8565) is not reproduced. No known demo depends on it.
- **C64C glue-logic glitches**: two variant-specific banking glitches exist in
  the code but are off by default, because real chips are unstable about them.

## File formats

- **`.p00`** downloads from the Assembly64 browser but does not load.
- **`.nib`**, the uncompressed nibbler dump, does not load; only its
  compressed form, `.nbz`, does. The CLI's `info` reads either.

## G64 disk images

- **Writing where nothing was recorded**: a half-track the image never
  recorded has no bytes to write into, so what the DOS writes there is lost. A
  `N:` format of an image with gaps leaves the gaps empty. Every track of a
  normal image is recorded, so this only shows on partial dumps.

## D71 and D81 disk images

- D71 and D81 uses the virtual drive. Loaders that upload drive code or use 1571
  hardware/burst mode are unsupported. Existing virtual-drive file-type and
  command limitations apply.

## D81 disk images

- **Partitions** are listed as `CBM` but cannot be entered or loaded.

## D64 disk images

None of these affect ordinary loading:

1. **GEOS disks**: filenames render as text, but the per-entry GEOS info bytes
   are ignored.
2. **40-track images**: tracks 36-40 count only for the three known
   BAM-extension layouts; an unrecognised one leaves those tracks alone rather
   than guessing.

## SID tunes

A `.sid` runs inside a program that carries a 6502 player, which sets these
limits (see [Playing a .sid tune](GUIDE-MEDIA.md#playing-a-sid-tune)).

**Tunes that are refused.** The player needs somewhere to live and a screen to
draw on. Across a 264-file test collection about one in sixteen was refused,
for one of these reasons:

- **Over `$D000-$DFFF`**: the I/O registers, where the SID itself is.
- **Over screen memory** (`$0400-$07FF`), which the player draws on.
- **No room left**: the player needs about 3 KB clear of the tune, and a few
  very large tunes leave nowhere to go, even under the BASIC ROM.

**BASIC tunes stay silent.** A handful of `.sid` files are BASIC programs
rather than machine code (an `RSID` with the BASIC flag set, meant to be `RUN`).
The player banks BASIC out and drives a tune through `init` and `play`, so
those files load and produce nothing.

**The three-voice view (`F1`) costs accuracy.** SID registers are write-only,
so the view catches the driver's writes before they reach the chip. A driver
that plays digi samples gets its many `$D418` writes per frame collapsed into
one value, and a driver that reads `$D012` or the CIAs while playing loses its
timing. The default view is always exact. Switching into the three-voice view
restarts the song, because what the driver set up before the switch was never
seen.

**The oscilloscope shows voice 3 only**, in both views: it is the one voice a
program on real hardware can read back.

**Song lengths and STIL notes are not shown.** Both live in High Voltage SID
Collection data files rather than in the tune, so there is no total and no
scrubber.

**NTSC tunes run about 17% slow**, like any NTSC software here; the player says
so on screen.

## Keyboard shortcuts

- **Most of the app's own controls have no keyboard shortcuts.** POWER, PAUSE,
  RESET, FULL, SIZE, RECORD, LOAD and the save-state library are mouse or touch
  only. The ones that exist are listed under **App shortcuts** in the **KEY
  MAP** dialog.
- **F9-F11 are C64 keys** (RUN/STOP, C=, CLR/HOME), so the browser's own F11
  fullscreen does not reach it while running; use the FULL button. F12 is
  RESTORE.

See the [key map and shortcut list](USER-GUIDE.md#keyboard-shortcuts).


## VR (WebXR), experimental

- **Enter VR** in the 3D viewer needs a real headset or the desktop WebXR
  emulator; phones and iOS have no WebXR. The neon post-processing (bloom and
  grade) is skipped in VR, so the look is flatter there.

## AR (WebXR), experimental

- **Enter AR** needs a browser with WebXR AR: the Quest Browser, or Chrome on an
  Android phone with ARCore. Safari has none, so iPhone, iPad and Vision Pro get
  no AR button.
- Real objects hide the machine only where the device shares depth or room
  meshes with the browser (Quest 3 with room setup). Elsewhere the machine
  always draws in front, which looks right on a clear desk.
- On a Quest the light in the room is not measured, so the lighting is a fixed
  one chosen by eye.
- If the view has to lower its resolution to keep up, the lower resolution
  applies from the next time you enter AR.
- The neon post-processing is skipped in AR, as in VR.

## Performance

- On mobile and older machines the heaviest demos can dip below full frame
  rate. Phones are also less predictable than desktops (tighter memory, thermal
  throttling, background apps), so the same demo may be reliable on a desktop
  and intermittently slow on a phone.

---

Bug reports are welcome on [GitHub](https://github.com/mortyeriksen/c64ready/issues). See
also the [Getting Started](GETTING-STARTED.md) guide and the
[Features](FEATURES.md) overview.
