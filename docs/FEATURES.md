<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: Everything C64 READY. supports, seen from the user's side: file formats, control port devices, display and sound options, saving, and installing as an app. -->

# Feature list

Everything the emulator supports, seen from your side: the file formats it
loads, the devices you can plug into the control ports, the display and sound
options, saving, and installing it as an app. For a step-by-step walkthrough,
see the [Getting Started](GETTING-STARTED.md) guide.

---

## App & platform (PWA)

- **First-visit welcome screen**: a one-time introduction in a random built-in
  theme, which the app keeps. **POWER ON** boots straight into BASIC with sound.
  It shows once per browser, and never in the installed app.
- **Works on a modern smart phone**: the full emulator runs in a mobile
  browser, sized to fit the screen.
- **Installable Progressive Web App**: "Add to Home Screen" from your browser
  to run it like a native app. Supported desktop browsers also offer
  **Open With** for D64, CRT, TAP and PRG files.
- **Works offline**: after the first load, the app (and its docs) run without a
  network connection.
- **Mobile touch keyboard**: tap the screen to summon your device's keyboard
  and type into the C64.
- **Mobile touch joystick**: an on-screen stick for touch devices. See
  **Control-port devices** below.
- **Background-safe**: switching apps pauses and mutes the machine. Coming back
  resumes cleanly, with no audio blip or stutter. **RUN IN BACKGROUND**
  (Options ▸ Other, off by default) keeps it running instead.
- **Stay awake**: **STAY AWAKE** in Options ▸ Display (on by default) keeps your
  phone's display from sleeping mid-demo.
- **Persistent settings**: SID/VIC model, palette, CRT mode, autorun, cached
  ROMs, your media library, and save states all survive a reload.

## Loading & file formats

- **`.prg` programs**: single games and tools. With a 1541 ROM loaded, a program
  is written onto a disk of its own in drive 8, so it shows in the directory,
  loads again, and exports as a `.d64`, without resetting the machine. Without
  the drive ROM it loads directly into RAM, resetting first if the machine has
  already been used. See [Loading a .prg](GUIDE-MEDIA.md#loading-a-prg) for how
  programs start.
- **`.d64` disk images**: 35-, 40- and 42-track floppies, with directory
  listing and wildcard loading, and **read/write**: programs can `SAVE` to them.
  An image's recorded error table is honoured, so a disk protected by a sector
  that must fail to read still behaves like the original. GEOS disks show
  readable filenames. Loading a disk with TDE off offers to turn TDE on when
  the 1541 ROM is there. Either answer carries on loading.
- **`.g64` raw disk images**: the tracks exactly as the original floppy
  recorded them, half-tracks and longer-than-standard tracks included, so copy
  protections that check the disk surface load as on a real 1541. They need TDE,
  so loading one turns it on for that drive. The directory listing,
  click-to-load and export work as for a `.d64`, and the drive can write to an
  unlocked `.g64`.
- **`.nbz` nibbler dumps**: the C64 Preservation Project's raw dumps become a
  `.g64` on the way in, one revolution per half-track, and load like one.
- **`.d71` disk images**: 1571 disks, 70 tracks and 1328 blocks, with loading,
  saving, directory and command-channel access through the virtual drive.
  Inserting one turns TDE off for that drive. Formatting and export keep it a
  D71.
- **`.d81` disk images**: 1581 disks, 80 tracks and 3160 blocks, with
  directory listing, wildcard loading and click-to-load. A 1541 cannot read
  them, so the emulator serves the disk itself: inserting one turns TDE off
  for that drive.
- **`.crt` cartridges**: the supported families are listed under
  **Cartridges & expansions** below.
- **`.tap` tapes**: datasette images (v0 / v1 / v2), played like real hardware.
- **`.wav` tape recordings**: a recording of a real cassette loads as an
  ordinary tape (and any tape downloads as one).
- **`.dmp` tape dumps**: a DC2N's record of a cassette, taken at the port,
  loads as an ordinary tape.
- **`.t64` archives**: despite the name, not a tape. It holds ready programs,
  and the one you pick loads like a `.prg`. Almost every archive holds just one.
- **`.sid` tunes**: a player on the C64 itself runs the tune's own driver on the
  real chip. Its screen shows title, author and year, the song and its playing
  time, an oscilloscope and all three voices. Two-SID tunes get two half-height
  scopes in Safe view. See
  [Playing a .sid tune](GUIDE-MEDIA.md#playing-a-sid-tune).
- **`.reu` expansion-RAM images**: load a RAM Expansion Unit's contents, and
  save them back out.
- **Drag-and-drop**: drop any supported file on the screen and it goes to the
  right slot automatically.
- **LOAD ANY and file pickers**: one button takes any supported file and works
  out what to do with it. Each media card also has its own load button.
- **LOAD library** includes the **Last Light 1.3** cartridge for offline play.
  It shares 22 trophies and three leaderboards with the 1.3 disk and tape
  and the 1.2 disk.
  Files you open are cached in the browser and
  re-loadable from a searchable list, with import/export of the whole library.
- **Auto-run**: disk loads type `LOAD` and `RUN` for you (you can turn this
  off). A PRG loaded through a drive runs if it is BASIC or has a BASIC `SYS`
  stub. Other machine code waits for you to start it.
- **Insert while powered off**: disks, tapes, and cartridges can be attached
  before power-on.

## Assembly64 catalog

Discover C64 demos, intros, music, graphics and diskmags, and explore the work
of scene groups and creators.

- **Quick search**: search production titles and groups/producers, with Type and
  Source filters, and see ten results in the control. Demos is the default type.
- **Explore** opens with the newest dated demos. Get suggestions for titles,
  groups and artists. Filter by source, category, file format, release year,
  rating or recent catalog updates. Refine Search carries a quick search into
  the browser.
- **Charts**: the top-rated demos, one-file demos, games, music, graphics and
  tools, ranked by CSDb visitors' votes.
- **Load or download**: PRG, D64, D71, D81, G64, CRT, TAP and REU files go
  straight to the emulator's media controls. ZIP archives offer a choice of
  files. Disks load write-protected into drive 8 or 9, autorun or mount only.
- **Local collections**: favorites and named searches survive a reload. Save
  selected media to Library to reopen it offline, including REU images.
- **Network use**: searches and new downloads need a connection. Favorites alone
  do not download files.

## Control-port devices

Each of the two ports is assignable independently, with a **SWAP PORTS** button:

- **Digital joystick** via a connected **gamepad**. Each controller drives one port at a time.
- **Touch Joystick**: an eight-way stick with two buttons on screen. **A** is
  fire, and **B** is the usual second button (it presses UP).
- **Key Joystick 1 & 2**: two keyboard sticks, no gamepad needed. Either can go
  in either port, so two people can share the keyboard. **Key Joystick 1** is
  the arrow keys with **J** / **K** to fire. **Key Joystick 2** is **WASD** with
  **C** / **V** to fire. Click "redefine" under the port to remap any key.
- **Mouse (1351)**: proportional GEOS-style mouse (pointer-lock).
- **Mouse (NEOS)**: the NEOS nibble-strobe mouse.
- **Paddle**: mouse-driven paddle pair for paddle games.
- **None**: an empty port.
- **Light pen**: wired to the port so "stable raster via light pen" software
  works.

## Keyboard & input

- **Full C64 keyboard** mapped to your physical keyboard.
- **Host-friendly remaps** for the C64-only keys: `TAB` = INST/DEL,
  `F9` = RUN/STOP, `F10` = Commodore key, `F11` = CLR/HOME, `F12` = RESTORE.
- **On-screen key map**: a clickable keyboard for finding symbols.
- **Paste**: type clipboard text or a BASIC listing straight into the machine.
- **PETSCII directory listings**: disk directories render through the real
  character ROM, so custom cracker-art charsets display correctly.
- **App shortcuts**: **Cmd+Shift** on a Mac, **Ctrl+Shift** on Windows and
  Linux (both work everywhere) for paste, the CRT settings, the BREADBIN zoom and
  Virtual Breadbin Studio mode. The **KEY MAP** dialog lists them. Only those letters
  are taken. **Ctrl** on its own still belongs to the C64.

## Disk drives

- **Drive 8 queue**: add D64, D71, D81 or G64 disks with **QUEUE** in Assembly64
  or Library. **NEXT DISK** or **Cmd/Ctrl+Shift+8** inserts the next disk without
  resetting or autorunning. The queue dialog supports drag sorting, arrow
  buttons, removal and optional looping. Images and order persist in this browser.

- **Two drives**: device **8** and device **9**.
- **Directory artwork viewer**: the drive panel lists each disk's files, and
  **🔍** opens just the filenames, enlarged, in their own window. The PETSCII
  artwork many demos hide in their directory reads clearly there, tinted as a
  **C64 raster rainbow** in your palette's hues (see
  [Directory zoom](GUIDE-INTERFACE.md#directory-zoom)).
- **True Drive Emulation (TDE)**, on by default: a fully emulated 1541, with its
  own CPU and DOS, for fastloaders, cracked intros, demos and copy-protected
  disks.
- **Disk I/O with TDE off**: a built-in drive answers the KERNAL's file and
  command calls, with no 1541 ROM needed. Programs can open, read and write
  files, list the directory, read the status and use block commands on a
  `.d64`, `.d71` or `.d81`. Loaders that drive the hardware themselves need TDE.
- **Fast loading**: with TDE off, plain games load instantly. Loading a `.prg`
  with TDE on offers to switch it off, since nothing on that disk needs the
  real drive.
- **Disk writing**: `SAVE`, scratch and rename write back to the `.d64`, `.d71`
  or `.d81`. A D64 with TDE on uses the real 1541 DOS. With TDE off, the
  virtual drive handles all three. Changed disks auto-save to your Library, and
  the directory listing updates as files change.
- **Blank & format**: insert a fresh blank (unformatted) disk, then format it
  from the panel or with BASIC `N:name,id`, ready to save to.
- **Export**: download the current disk, with your changes, as a `.d64` file
  (or a `.d71`, `.d81` or `.g64`, for a disk that came in as one).
- **Write-protect toggle**: lock or unlock a disk per drive. Loaded disks start
  locked, so nothing changes by accident.
- **Eject** control per drive.
- **Drive sounds**: optional synthesized motor hum and head-stepper clicks.

## Datasette (tape)

- **`.tap` playback**, cycle-exact like a real 1530 Datasette. It has all five
  keys (**REC / PLAY / REW / FF / STOP**), a rewind-to-start shortcut and a
  three-digit counter. The C64 switches the motor, so the deck only moves when
  the machine asks it to.
- **Tape recording.** `SAVE` writes real pulses, timed to the cycle, so both the
  KERNAL's saver and turbo savers make tapes that load. Insert a **BLANK** tape,
  press **REC**, and download the result as a `.tap`. Recordings are also kept
  in the Library.
- **Write-protect tabs** that block the RECORD key the way a real cassette does.
- **Listen to the tape.** A speaker button on the deck plays the signal the head
  is reading. A C64 tape's data is audible square-wave pulses, so what you hear
  is the loader itself, not an effect. A SAVE plays too, as it is written.
- **Watch the tape.** Beside it, a scope draws that same signal: the waveform
  under the head, pulse for pulse, whether or not the sound is on.
- **See what is on a tape.** A `.tap` has no directory, so the tape is read the
  way a C64 reads it and its programs are listed, one row per file with format,
  size and start time. Click a row to wind the tape there. It reads KERNAL tapes,
  Turbo Tape 64 (which covers most home turbo programs), GRL-Supertape and seven
  commercial loaders. Damaged files are struck through, and a line under the
  list says what is wrong and what was mended.
- **`.wav` in and out.** A recording of a real cassette loads as an ordinary
  tape, and any tape downloads as a `.wav` that loads on real hardware. A DC2N
  `.dmp` loads the same way, with the same KERNAL repair and turbo block
  cleanup.
- **Tape preservation.** A worn cassette is recovered, not just played. Several
  readings of the signal are compared, a file is mended only when the tape
  itself proves the fix, and every proved file is written back with clean
  pulses. Nothing is invented: a file that can't be proved stays as it is and
  is marked in the listing (see the [user guide](GUIDE-MEDIA.md#datasette)). On
  the eight worn cassettes it was built against, 121 of 130 programs load.
  Recordings are read in pieces, so a long side fits in a phone's memory.

## Cartridges & expansions

- **`.crt` support** for generic (8K/16K/Ultimax), Action Replay v4.x/v5/v6,
  Final Cartridge III, Magic Desk / Domark / HES and EasyFlash carts, even while
  powered off. Action Replay and Final Cartridge III show their **RESET** and
  **FREEZE** buttons in the Cartridge card.
- **RAM Expansion Unit**: the RAM Expansion card fits a 1700 (128 KB), 1764
  (256 KB), 1750 (512 KB), 1750 XL (2 MB) or a generic 1, 4, 8 or 16 MB unit,
  with an activity lamp. Fill it from a `.reu` image, save it to one, or wipe
  it. It keeps its contents through RESET and new media, and travels with save
  states. Nothing is fitted until you switch it on.
- **Modem speaker**: optional ringing and connection effects that follow master
  volume and mute.
- **User port**: one device at a time. Choose the built-in Hayes Modem (Zimodem
  commands, 300 to 2400 baud and 9600 with UP9600, Telnet) or your own device
  from a `.js` file or a web address
  ([Writing device plugins](DEVICE-PLUGINS.md)).
- **Ready-made plugins**: **FROM URL…** offers the LED board, or **Custom URL**
  for another plugin. Pick the included modem in Device.

- **IEC Devices**: serial-bus plugins besides drives 8 and 9. Connect several at
  addresses 4 to 30 (8 and 9 are the drives'). The card follows Drive 9 by
  default and has its own power switch. Each plugin keeps its own controls,
  state and settings.
- **IEC Printer**: Commodore MPS-style text and seven-pin bitmaps, printed to
  paper or PDF through the browser's print dialog. Jobs are saved, with a
  Receiving/Idle status and a Clear job control. **IEC Monitor** shows serial
  data arriving.

## Video & display

- **CRT display modes**: one button cycles scanlines → colour tube → black and
  white tube → bright arcade → tube with a rolling hum bar → off. The lines
  follow the C64's own raster lines, so the looks hold at every size and pixel
  density. Browsers without WebGL get a simpler version.
- **CRT settings**: **CRT SETTINGS** in Options (or **Cmd/Ctrl+Shift+F**)
  opens a draggable panel with the six looks and a slider for every setting
  behind them, remembered per look.
- **Picture size**: 1X / 2X / 2.5X / 3X of the C64's 384x272 screen. The
  default is 2.5X where it fits. **MAX** fills the width, and there is
  **fullscreen**. Sizes too big for the window are skipped. The picture is
  never stretched: it keeps the C64's proportions at any size or window shape.
- **VIC-II model**: switch between **6569** (original PAL) and **8565** (C64C).
- **Colour palette**: **Colodore** (modern, saturated) or **Pepto** (classic
  2001 measurements).
- **Dark and light mode**: the interface follows the system's colour scheme, or
  stays dark or light, from a button in the header or Options ▸ Theme. The
  screen and the CRT looks are the same in both.
- **Themes**: eight built in (Classic, GEOS, Breadbin, Phosphor, Out Run,
  Commando, Art Deco, Lookout Point), plus your own as a file of colours and an
  optional, twinkling page pattern, for dark mode, light mode or both. Export
  any theme to start from (see [Themes](GUIDE-THEMES.md)). A visual
  picker appears once ROMs are loaded and opens from Options. Preview light
  and dark colours, including **LOAD ANY**, before choosing a theme. The docs
  follow your theme.
- **FPS and per-frame timer** readout on the Status card.

## Sound

- **SID model**: switch between **6581** (original) and **8580** (later C64C).
- **SID2 (second SID chip)**: a second three-voice SID with its own
  **6581/8580** model, filter and digi playback. Choose its address (default
  `$D420`) and **stereo** (SID 1 left, SID 2 right) or **mono**. Two-SID tunes
  pick the chip models, and ask before turning SID2 on or moving it.
- **reSID engine**: Dag Lem's transistor-level reSID model (oscillators,
  envelopes, analog filter and DACs), checked against VICE. It runs as
  WebAssembly by default, with a reSID JS version that sounds the same.
- **Master volume**: a slider that follows your ears, starting at 70%, with a
  speaker button to mute. Muted, the machine keeps playing silently, and
  raising the volume un-mutes.

## Save, resume & state

- **[Live Monitor Beta](GUIDE-MONITOR.md)**: explore code, memory, video, sound,
  controls and storage visually, with plain explanations and component stories.
  Pause to inspect one recorded frame across sections.

- **Pause / resume**: freeze and continue exactly where you were.
- **Hard reset**: a clean restart, like switching off and on.
- **Save states**: freeze the whole machine (RAM, every chip, and the inserted
  disk/tape/cartridge) into named, thumbnailed slots, rename them, and restore
  them later from an alphabetical list.
- **Export / import state files**: move a snapshot to another browser or
  machine.

## ROMs

- **Bring-your-own ROMs**: supply KERNAL, BASIC, CHARGEN (and an optional 1541
  ROM for TDE) through the **Fetch ROMs**, **VICE folder** or **Upload files**
  setup tabs. Download links are editable, with a status for each ROM and
  retries that keep successful downloads.
- **Cached in the browser**: provide them once and they come back on later
  visits. A **CLEAR** button wipes the cache.

## Achievements

- **Achievements and high scores**: read from the running machine by
  RetroAchievements' rcheevos, with your best score on the game's own
  high-score screen.
- **The Achievements window**: the loaded game's progress, everyone's latest
  unlocks, every game and player profiles. It opens when such a game loads, and
  floats, docks or shares the screen in fullscreen.
- **Your games from a folder**: GAMES finds every game with achievements in a
  folder of your own files and adds it to the library.
- **Trophy HUD in Virtual Breadbin**: your trophies and the next player to pass, in
  a bar, column or pill you place anywhere.
- **Challenges out for now**: a challenge trophy you can no longer earn this
  time powers down in the HUD and is stamped OUT until you can try again.
- **Attract mode**: when a game ends, its high scores, Trophy Hunters and trophies
  cycle as on an arcade cabinet.
- **Passkey accounts**: no password and no email. A recovery code, and passkeys
  on more than one device, keep you from losing the account.
- **Private by design**: the app matches a loaded file against the list of
  games with achievements in the browser, so only those games are ever looked
  up (see [Achievements](GUIDE-ACHIEVEMENTS.md)).

## Chat

- **One chat for everyone signed in**, a tab of the Achievements window, under your
  username. A dot flags new messages before you join. After you join, the tab
  counts unread messages. The chat is logged for 90 days, so abuse can be investigated
  (see [Chat](GUIDE-ACHIEVEMENTS.md#chat)).
- **[Share game](GUIDE-ACHIEVEMENTS.md#share-a-game)** lets you invite up to four
  signed-in players to watch your game with trophies, scores and optional
  SID sound. Each viewer can watch fullscreen, inspect recent frames and
  return to live play independently. Either player can choose **Relay only**
  to hide their IP address from the other player.
- **Games in messages**: type @ to mention a game with achievements. It shows
  as a link to the game's page.
- **Moderated by the members**: a majority vote removes someone for an hour,
  and anyone can hide someone's messages or report them to the admin.
- **A floating window**: dragged and resized on a desktop, full screen on a
  phone, and counting unread messages on the **ACHIEVEMENTS** button while closed.

## Extras & conveniences

- **Virtual Breadbin 3D viewer**: the C64 in a full-screen 3D scene, its monitor
  showing the live picture, in seven scenes including [Bedroom 1984](GUIDE-VIRTUAL-BREADBIN.md#bedroom-1984). Open it with
  **VIRTUAL BREADBIN** or **BREADBIN** in Controls. Load or eject media from the
  slide-out Library. **Cmd/Ctrl+Shift+X** opens Studio mode for clean
  screenshots and video. See [Virtual Breadbin](GUIDE-VIRTUAL-BREADBIN.md).
- **VR (WebXR), experimental**: with a headset, the 3D viewer offers
  **🥽 Enter VR**, the scene in stereo with head tracking. Its limits are in
  [Known Issues](KNOWN-ISSUES.md#vr-webxr-experimental).
- **AR (WebXR), experimental**: on a Meta Quest or an Android phone the 3D
  viewer offers **🥽 Enter AR**: the running C64, 1541 and 1702 stand on your
  real desk at real size, lit by the room (and on Android reflecting it). Place
  and turn it by touch or controller, and play with the touch joystick or the
  headset's controllers. A Quest remembers where it stood. Its limits are in
  [Known Issues](KNOWN-ISSUES.md#ar-webxr-experimental).
- **[Autopilot](GUIDE-INTERFACE.md#autopilot)** plays seven games through
  joystick port 2. Watch in either view and take over at any time.
- **Record to MP4**: **● RECORD** in Controls captures everything on screen,
  fullscreen and Virtual Breadbin included, with the emulator's own sound, as
  `c64ready-<date>.mp4`. Browser support and the size setting are in the
  [user guide](GUIDE-RECORDING.md).
- **Rearrangeable side panel**: drag the control cards into the order and
  columns you like, and hide the ones you never use. The browser remembers it,
  the handles work from the keyboard too, and **Options ▸ Display** resets it
  all (see
  [Rearranging the interface](GUIDE-INTERFACE.md#rearranging-the-interface)).
- **BREADBIN button demo**: a small pixel demo plays inside the BREADBIN button.
  **Cmd/Ctrl+Shift+Z** zooms it to ten times the size. Switch it off in
  Options ▸ Display.
- **Powered-off attract animation**: an animated idle screen. Off by default,
  and it steps aside on slow GPUs or when your system asks for reduced motion.
- **About**: a short in-app project note, with full specifications, source
  material, and credits in the docs.

## Command line (c64rdy)

The same tape and disk engine, in a terminal. `npx c64rdy` converts, inspects,
repairs and runs cassettes, cartridges and disks in batches. Turn a shelf of
`.wav` recordings into mended `.tap` files in one command, convert between
formats in every direction they allow, or boot every program on a tape side and
tile them into one captioned sheet. It needs Node 20.19 or newer and nothing else.
The [CLI guide](GUIDE-CLI.md) walks through every command.

`c64rdy serve` runs the app on your computer with the relay the Hayes Modem
needs. Headless runs accept `--userport` and repeatable `--iec ADDRESS:FILE`
plugins. `--iec-output` saves printer jobs as SVG or printable HTML.
`serve --device` recognizes either connector and reloads edits.

`sid2prg` wraps SID tunes with the same C64 music player as the browser UI.
`sid2wav` renders a song as 16-bit WAV audio (mono for one SID, stereo for
two), with duration, sample-rate and SID-model options.

---

New here? Start with the [Getting Started](GETTING-STARTED.md) guide, or dive
into the [Architecture](ARCHITECTURE.md) for how it all works. For what's out
of scope or still rough, see [Known Issues](KNOWN-ISSUES.md).
