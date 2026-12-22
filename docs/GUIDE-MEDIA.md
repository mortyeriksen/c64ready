<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: Loading programs, disks, cartridges, tapes and SID tunes in C64 READY.: the disk drives, RAM expansion, Datasette, and the Assembly64 catalog. -->

# Media and drives

Loading programs, disks, cartridges, tapes and tunes, and the Assembly64
catalog. Part of the [User Guide](USER-GUIDE.md).

## Media load

![The Media load card with LOAD ANY and LOAD LIB on the first row, LOAD STATE and SAVE STATE on the second.](/guide/media-load.webp)

| Button | What it does |
| --- | --- |
| **▶ LOAD ANY** | Picks any C64 file (`.prg`, `.d64`, `.d71`, `.d81`, `.g64`, `.nbz`, `.crt`, `.tap`, `.t64`, `.sid`, `.wav`, `.dmp` or `.reu`) and does the right thing with it. With the machine off, it powers it on first, as dropping a file on the screen does. |
| **📂 LOAD LIB** | Opens the [Library dialog](#library-dialog) with Last Light 1.3 and the files you have cached in this browser. |
| **📂 LOAD STATE** | Opens the [Save states dialog](#save-states-dialog) to restore a frozen machine. It also imports and exports state files. |
| **💾 SAVE STATE** | Freezes the *whole* machine (RAM, every chip register, and whatever disk / tape / cartridge is inserted) into a named slot stored in this browser (browse them later with LOAD STATE). |

### Save states dialog

![The Save States dialog with a filter box and three saved states, each with a thumbnail of the frozen frame, its name and age, and a ✎ rename, ⤓ export and ✕ delete button, above the IMPORT, EXPORT and CLEAR ALL buttons.](/guide/save-states-loaded.webp)

Open it with **📂 LOAD STATE**. It lists the machine snapshots (full RAM, chip
registers and inserted media) saved in this browser. Each row shows a
thumbnail of the frozen frame, the state's name and how long ago you saved it.

Restoring turns the machine into the snapshot, media and all. Whatever is
inserted now is swapped out, cartridge included. So a state saved with no
cartridge takes out the one you have in, because a program that never ran with
that cartridge shouldn't suddenly find its ROM there. To get it back, insert it
again from the [Library](#library-dialog). Or save your states with the
cartridge already in, and it comes back by itself.

| Control | What it does |
| --- | --- |
| **Filter…** | Narrows the list by save-state name as you type. |
| *List item* | Click to restore that state. From the keyboard the list is one Tab stop: **↑** / **↓** move between states, **←** / **→** reach a state's ✎, ⤓ and ✕, and **Enter** restores. |
| **✎** (on a row) | Renames that save state. |
| **⤓** (on a row) | Downloads that single state as a `.c64state` file. Take it to another browser or machine and bring it back in with **📥 IMPORT**. |
| **✕** (on a row) | Deletes that save state. |
| **📥 IMPORT** | Imports state files (`.c64state`, `.c64states`, `.json`). |
| **📤 EXPORT** | Exports your saved states to a file. |
| **🗑 CLEAR ALL** | Deletes every save state (asks first). |

Create a state with **💾 SAVE STATE** while a program is running. Until then the
dialog is empty, with just an **IMPORT** button:

![The empty Save States dialog before any state has been saved, showing only the IMPORT button.](/guide/save-states.webp)

### Library dialog

![The Library with Last Light 1.3 and three disk images. Each disk has a QUEUE button.](/guide/library-loaded.webp)

**📂 LOAD LIB** includes [Last Light 1.3](https://mortyeriksen.itch.io/last-light).
If you remove it, it stays removed. Games with achievement icons show the
same artwork here and in the [Virtual Breadbin Library](GUIDE-VIRTUAL-BREADBIN.md#library).

Every `.PRG` / `.D64` / `.CRT` / `.TAP` / `.T64` / `.SID` / `.WAV` / `.DMP` you open is
cached here so you can reload it without picking it from disk again. Each row is
tagged with its file type and shows the name, size and when you loaded it.

A `.WAV` is the exception: cassette audio is around twenty times the size of the
tape it encodes (a six-minute side runs to some 17 MB against 700 KB), so the
recording itself is not kept. It is converted to a tape as it loads, and that
`.TAP` is what lands in the library. A `.DMP` dump is converted the same way,
and lands as its `.TAP` too.

Assembly64 can save PRG, D64, CRT, TAP and REU files here, including supported
media selected from ZIP archives. Saved files can be loaded again offline.

| Control | What it does |
| --- | --- |
| **Filter…** | Filters the list by filename, title or file type. |
| *List item* | Click to load that file again. From the keyboard the list is one Tab stop: **↑** / **↓** move between files, **←** / **→** reach a file's QUEUE and ✕ buttons, and **Enter** loads. |
| **📥 IMPORT** | Imports a `.rdy` library archive. |
| **📤 EXPORT** | Exports your library to a `.rdy` file (to move it to another browser / device). |
| **🗑 CLEAR ALL** | Removes every cached file (asks first). |

After **CLEAR ALL**, you can still use **IMPORT** to restore an exported library.

![The empty Library after CLEAR ALL.](/guide/library.webp)

---

## Disk drive 8

Load or queue a disk to show Drive 8, or open **+** and choose **Disk drive 8**.

![Disk drive 8 with a disk inserted: LOAD, BLANK, EJECT, write-protect, FORMAT and EXPORT buttons, a TDE toggle, INSERT FIRST and QUEUE controls, the disk name, and the directory listing with a magnifier button.](/guide/drive8-loaded.webp)

The primary 1541 floppy drive (IEC device 8).

| Control | What it does |
| --- | --- |
| **💾 LOAD** | Inserts a `.d64`, `.d71`, `.d81` or `.g64` disk image (or drop one on the screen). A `.nbz` nibbler dump becomes a `.g64` on the way in. A `.prg` works too: see [Loading a .prg](#loading-a-prg). |
| **💾 BLANK** | Inserts a **blank, unformatted** disk (shows 0 blocks free). Format it (with **FORMAT**, or from BASIC with `N:name,id`) before you can save to it. |
| **⏏ EJECT** | Removes the disk. |
| **NEXT DISK / INSERT FIRST** | Inserts the next queued disk without resetting or autorunning. Also **Cmd+Shift+8** or **Ctrl+Shift+8** when no dialog or text field owns the keys. |
| **QUEUE (count)** | Opens the drive 8 queue to reorder, insert or remove disks, clear the queue or enable looping. |
| **🔒 / 🔓** | Write-protect toggle. Loaded disks start **protected** (🔒). Click to let the drive write (🔓). A freshly inserted blank disk starts writable. |
| **🧹 FORMAT** | Erases the inserted disk to an empty format (asks for a name). Disabled while the disk is write-protected (🔒). Formatting a `.g64` replaces it with a standard blank `.d64`. D71 and D81 keep their formats. |
| **⤓ .D64** | Downloads the disk, with your changes, as a `.d64` file. For other disk formats the button reads **.D71**, **.D81** or **.G64** and downloads that. **It lights up once the disk has changes** and dims again after you export. |
| **TDE: OFF / ON** | With **True Drive Emulation** on, the real 1541 handles `LOAD` over the IEC bus, needed for custom fastloaders. With it off, a built-in drive serves the disk image directly: `LOAD` is instant, and files, the directory, the command channel and `SAVE` work through the KERNAL, but loaders that drive the hardware themselves won't. Remembered between sessions. |
| **Drive LED** | Lights while the drive is active. |
| **▼ *n* files** | Expands the directory: disk name, blocks free, and the file list. It updates itself when the running program changes the disk. Click a **PRG** or **USR** row to load and run that file. SEQ and REL rows are data, so they stay dim. From the keyboard, Tab into the list, use **↑** / **↓** and press **Enter**. |
| **🔍** | Opens the [Directory zoom](GUIDE-INTERFACE.md#directory-zoom) viewer: enlarged, filenames only, so PETSCII directory art reads clearly. |

### Disk queue

Click **QUEUE** beside a D64, D71, D81 or G64 file in Assembly64 or Library.
Adding a disk leaves the running program and inserted disk alone. When starting
an empty queue with a disk already inserted, that disk becomes its first entry.

Open **QUEUE** on drive 8 to see the list. Drag a grip or use **↑ / ↓** to reorder,
**INSERT** to choose a particular disk, or **REMOVE** to take one out of the list.
Removing a disk or clearing the queue does not eject the current disk.
**NEXT DISK** stops at the end unless **Loop queue** is checked. If the inserted
disk is outside the queue, **INSERT FIRST** starts at the first entry.

The queue holds up to 64 disks and 128 MiB. Its images, order, write protection
and loop setting are stored in this browser independently of Library. Removing
files from Library does not remove queued disks. A reload restores the list
without inserting anything. Drive 9 has no queue.

**When you need TDE.** True Drive Emulation runs a real 1541 on the bus. You
need it for `.g64` and `.nbz` images (raw tracks, so it turns on by itself)
and for fastloaders and copy protections that drive the hardware directly. You
don't need it for `LOAD`, `SAVE`, files, the directory or the command channel
on a `.d64`, `.d71` or `.d81`. With TDE off, a built-in drive serves those from
the image instantly and needs no 1541 ROM. With TDE on, they load at the real
drive's speed. D71 and D81 always use the built-in drive.
When in doubt, try TDE off first and turn it on if a disk does not load.

**Loading with TDE off.** When the 1541 ROM is available, loading a `.d64`
asks whether to turn TDE on before inserting the disk. **Turn TDE on** enables it
for that drive and remembers the setting. **Keep TDE off** carries on loading
with it off. This applies to the drive's LOAD picker, LOAD ANY, drag-and-drop,
Library and Assembly64. No prompt appears when TDE is already on or the drive
ROM is missing.

**Raw disk images.** A `.g64` holds every track exactly as the original floppy
recorded it, half-tracks and non-standard layouts included, so copy protections
that check the disk surface pass as on a real 1541. It needs TDE, so inserting
one turns TDE on for that drive when the 1541 ROM is available. Without the
ROM, the built-in load can only serve the standard sectors it finds on the
disk. The directory, click-to-load and export work as for a `.d64`. A `.nbz`
nibbler dump becomes a `.g64` on the way in and is kept as one.

**1571 disk images.** A `.d71` holds two sides, 70 tracks and 1328 free blocks.
It uses the virtual drive: insertion turns TDE off for that device. LOAD, SAVE,
files and block commands work on both sides, and formatting and export keep
D71.
Loaders that require 1571 hardware are unsupported.

**1581 disk images.** A `.d81` is a 1581 disk: 80 tracks, 3160 blocks free
when empty, the same `LOAD` commands. A 1541 cannot read one, so the emulator
serves it directly. Inserting a `.d81` turns TDE off for that drive, and it
stays off after you eject. The directory, click-to-load, FORMAT and export
work as for a `.d64`, and programs `SAVE` to it and use its command channel
as on a 1581.

**Writing to disk.** `SAVE`, scratch and rename write straight to the `.d64`,
`.d71` or `.d81`. Unlock the disk first (🔓), since loaded disks start
protected. Changed disks **save to your Library automatically**, so they
survive a reload, and **⤓ .D64** lights up until you download a copy.

With no disk inserted, **LOAD**, **BLANK** and **QUEUE** are available.
**INSERT FIRST** enables after you add disks to the queue:

![Empty Disk drive 8 showing LOAD, BLANK and QUEUE controls, with INSERT FIRST disabled until disks are queued.](/guide/drive8-empty.webp)

---

### Loading a .prg

With a 1541 ROM loaded, a `.prg` is written onto a disk of its own in drive 8.
It loads like anything else, shows up in the directory, and can be exported as
a `.d64`. Inserting the disk keeps the machine running, and the **TDE** setting
applies as usual.

Nothing on that disk needs the real drive, so with **TDE** on, loading a `.prg`
offers to switch it off and load at once. Declining lasts until you reload the
page or switch **TDE** on again.

The disk arrives write-protected. Flip the tabs to `SAVE` onto it.

With **AUTORUN** on, BASIC programs and machine-code programs with a BASIC
`SYS` stub start through `RUN`. Other machine-code PRGs are left at `READY.`.
The status line suggests a `SYS` address, but the program's own instructions
have the final say on where it starts.

Without a 1541 ROM, the program loads directly into RAM. This fallback resets
the machine first unless it is still at a fresh boot. With **AUTORUN** on, it
uses `RUN` for a program loaded at `$0801`, or `SYS` at the load address otherwise.

A `.prg` that loads over `$D000` to `$DFFF` is a memory image, which a `LOAD`
would write into the I/O chips, so it goes straight into RAM after a reset,
and the status line says so. One that loads over the IRQ vector at `$0314`
starts itself.

## Disk drive 9

![Disk drive 9 powered on, showing its power switch and the same LOAD, BLANK, EJECT, write-protect, FORMAT, EXPORT and TDE controls as drive 8.](/guide/drive9.webp)

An optional second drive (IEC device 9). Add it with **+** and switch it on to
connect it to the C64. It reads, writes, and formats just like drive 8.

| Control | What it does |
| --- | --- |
| **Power switch** | Connects / disconnects device 9. Turning it on opens a confirmation dialog first (see the warning below). |
| **💾 LOAD / 💾 BLANK / ⏏ EJECT** | Insert / insert-blank / remove a `.d64`, `.d71`, `.d81`, `.g64` or `.nbz` as device 9. |
| **🔒 / 🧹 FORMAT / ⤓ .D64** | Write-protect toggle, format, and export, the same as [drive 8](#disk-drive-8). |
| **TDE: OFF / ON** | True Drive Emulation for device 9 (needs the 1541 ROM). With it off, the built-in drive serves the disk. |

Loading a `.d64` with TDE off offers to enable it for drive 9, using the same
[prompt as drive 8](#disk-drive-8). The choice affects only the selected drive.
A `.d71` or `.d81` turns TDE off for drive 9, as it does for drive 8.

> ⚠️ **A second drive on the bus can crash fastloader demos and games.** When
> you flip the power switch on, a confirmation dialog appears:
> *"Demos might not work when disk drive 9 is active"* (**Turn on** to proceed,
> or decline to revert). This is not a formality: many custom fastloaders drive
> the IEC bus with cycle-exact timing and assume they are the *only* device on
> it. A connected drive 9 changes the bus timing and can make such a loader
> hang, glitch, or crash outright, **even the disk running from drive 8.** Only
> turn drive 9 on when you specifically need two drives, and turn it back off
> before loading a fastloader-based title.

---

## Cartridge

![The Cartridge card with LOAD and EJECT buttons.](/guide/cartridge.webp)

| Button | What it does |
| --- | --- |
| **🎮 LOAD** | Inserts a `.crt` cartridge image (or drop one on the screen). |
| **⏏ EJECT** | Removes the cartridge. |
| **↻ RESET** | On cartridges that provide it: presses the cartridge's reset button while preserving C64 RAM. |
| **❄ FREEZE** | On freezer cartridges that provide it: presses and releases the physical freezer button. |

RESET and FREEZE are capability-driven: they are shown only for inserted
cartridges that provide those controls (Action Replay and Final Cartridge
III). They remain visible but disabled while the C64 is powered off.

![The Cartridge card with a freezer cartridge loaded: LOAD and EJECT on the first row, RESET and FREEZE on the second, and the cartridge name (ACTION REPLAY VI) below.](/guide/cartridge-freezer.webp)

---

## RAM Expansion

Add RAM Expansion with **+**, or load a `.reu` image to show it automatically.

![The RAM Expansion card switched on, with a Generic 16 MB unit selected, LOAD, BLANK and .REU buttons, and a loaded blu.reu image.](/guide/ram-expansion.webp)

A Commodore RAM Expansion Unit, the box that plugs into the expansion port and
gives the C64 a bank of extra memory. The C64 can't see that memory directly.
A controller inside the unit shifts blocks between it and normal C64 memory,
about a megabyte a second, with the processor stopped while it works. GEOS and
a good number of demos ask for one. As on the real machine, it shares
`$DF00-$DFFF` with an Action Replay, Final Cartridge III or EasyFlash
cartridge, and answers there ahead of it.

Nothing is fitted until you turn the switch in the card header on. Pick the
unit from the dropdown:

| Unit | RAM |
| --- | --- |
| **1700** | 128 KB, the smallest Commodore unit |
| **1764** | 256 KB, the one sold for the C64 |
| **1750** | 512 KB, the one most software expects |
| **1750 XL** | 2 MB, a later third-party expansion |
| **Generic** | 1, 4, 8 or 16 MB, for demos that ask for more |

Software can tell these apart, so a title that wants a 1750 may refuse a 1700.
If you don't know which to pick, leave it on the 1750.

The lamp beside the dropdown is the same one the disk drives use: it lights
whenever the expansion is moving data. Transfers are far too quick to see, so
it stays lit for a moment after each one.

| Button | What it does |
| --- | --- |
| **📥 LOAD** | Fills expansion RAM from a `.reu` image file. |
| **🧹 BLANK** | Wipes expansion RAM back to zeroes. |
| **⤓ .REU** | Downloads the current contents as a `.reu` image. |

You can also drop a `.reu` straight onto the screen, or pick one with **LOAD
ANY** in the Load card. Both work like the card's own LOAD button. Unlike
other file types, an REU image you load from your computer doesn't go into the
Library. Assembly64 can save one there, and **LOAD LIB** restores it offline.
If no expansion is fitted, dropping an image fits one. If the image is bigger
than your unit, you get the smallest unit that holds it, not a cut-off load.

Changing the unit swaps the hardware, so whatever was in expansion RAM goes
with it. The contents are included in save states, so a snapshot taken partway
through a demo resumes properly.

A cartridge can stay inserted while an expansion is fitted. On real hardware
that combination needs a port expander. Two limits:

- **Action Replay, Final Cartridge III and EasyFlash** use the same corner of
  the expansion port as the RAM Expansion, so those three don't get along with
  it. Other cartridges are fine.
- **With one of those three, the port holds whichever you insert first**:
  switching the expansion on says so.

---

## User Port

The edge connector at the back of the C64, for modems, printers and home-made
boards. Add User Port with **+**. The card holds one device at a time: pick a
device from the dropdown, then
switch the card on (or click its header) to plug it in.

<span id="wifi-modem"></span>
<span id="modem"></span>

### Hayes Modem

![The User Port card with Hayes Modem selected, its speaker enabled, carrier and activity lights, relay field and plugin controls.](/guide/user-port-modem.webp)

**Hayes-compatible TCP/Telnet modem.** It uses the Zimodem command set and user
port RS-232 wiring, including the UP9600 bridges for 9600 baud. Its lights show
carrier (CD), receive (RX) and transmit (TX).

The speaker button beside the lights enables ringing, connection and failed-call
sounds. It starts off, remembers your choice and follows master volume and mute.
These are sound effects, independent of connection speed and timing.

| Command | What it does |
| --- | --- |
| `ATDT"host:port"` | Dials a BBS over Telnet. `ATD"host:port"` connects raw. |
| `+++` | Back to command mode, with a second's pause either side. `ATO` returns. |
| `ATH` | Hangs up. |
| `ATB9600` | Changes only the modem’s serial speed. The terminal must use the same speed. For CCGMS, select UP9600 and 9600 baud first, then send `AT` to let autobaud match it. |
| `ATP"5551212=host:port"` | Stores a number for programs that dial digits. |
| `AT&V` / `AT&W` | Shows the settings / saves them. |

A web page cannot open internet connections, so the modem goes through a
relay: run the app with `c64rdy serve`, or enter one under **Relay** in the
modem’s controls.
`ATD"echo"` connects to a loopback, for trying it without a network.

### Calling a BBS

![An animation of a call at 9600 baud: CCGMS dials The Oasis BBS through the Hayes Modem, the board asks for RETURN and whether the terminal shows Commodore graphics, then draws its palm tree title screen.](/guide/user-port-bbs.webp)

1. Start the app with `c64rdy serve` and switch the User Port on.
2. Load a terminal program such as CCGMS. Its defaults suit the modem. For
   9600 baud, press F7, then M until the modem type is UP9600 and B until the
   baud rate is 9600. Press RETURN to close the settings.
3. Type `AT` and check that `OK` comes back. You do not need `ATB9600`:
   autobaud follows the terminal. Sending it while CCGMS is still set to 2400
   changes only the modem and makes communication appear to hang. F7 still opens
   the settings, where you can select UP9600 and 9600 baud to recover.
4. Click the C64 screen and type `ATDT"oasisbbs.hopto.org:6400"` to call
   [The Oasis BBS](https://theoasisbbs.com/), a Color 64 board on a real C64.
   What you type shows as the modem echoes it.
5. Press RETURN when it asks, then Y for Commodore graphics. Other boards may
   ask for DEL instead.
6. To hang up: pause, `+++`, pause, `ATH`.

Boards to call: the [Commodore BBS Outpost](https://www.commodorebbs.com/) for
Commodore boards, the [Telnet BBS Guide](https://www.telnetbbsguide.com/) for
all kinds.

### Installing devices

| Button | What it does |
| --- | --- |
| **INSTALL…** | Installs a device from a `.js` file. Dropping one on the card does the same. |
| **FROM URL…** | Choose LED board or **Custom URL** to fetch a device from a web address. |
| **MANAGE** | Exports or removes installed devices. Built-ins can be exported as a starting point. |

A device runs inside the app with no sandbox, so the install dialog warns first,
lists anything risky it finds in the code (sending data, reading your storage,
logging keys and the like), and keeps **INSTALL** off until you tick that you
trust it. Findings describe capabilities, such as printing or decoding saved
data. Finding nothing is not a guarantee.
[Writing device plugins](DEVICE-PLUGINS.md) shows how to make one, with
an LED board to try.

While a device is plugged in, **📋 PASTE** types about 12 characters a second,
so terminal programs keep up. Device state travels with save states.

---

## IEC Devices

Connect serial-bus plugins alongside drives 8 and 9.

1. Add IEC Devices with **+** and switch it on. Use **FROM URL…** for a
   ready-made plugin or custom URL, or **INSTALL…** for a local `.js` file.
2. Choose the device and an address, then **CONNECT**. Addresses 4 to 30 are
   available, except 8 and 9. Each connected device needs a different address.
3. Use **DISCONNECT** for one device, or the card's switch for all IEC plugins.
   Drives and User Port have their own switches.

**MANAGE** exports or removes plugins. Connections and printer jobs stay in
this browser between visits.

### IEC Printer

![IEC Printer connected at address 4, with its status above the Preview / Print and Clear job buttons.](/guide/iec-printer.webp)

Connect at address **4** and select a Commodore MPS-801/803-compatible driver
in your printing software. Text and bitmap graphics are supported. For Print
Shop, use its Commodore-printer disk side.

**Preview / Print** opens the browser's print dialog for paper output or saving
as PDF. **Clear job** empties the captured output. The status above the buttons
shows receiving activity and the amount received.

Text uses an approximate browser font. Jobs hold up to 512 KB, then pause until
cleared. Each print action shows up to 100 Letter pages.

Try it from BASIC:

```basic
OPEN 1,4
PRINT#1,"HELLO WORLD"
CLOSE 1
```

### IEC Monitor

An example plugin that displays received bytes. Connect at address **5** and
try `OPEN 1,5:PRINT#1,"TEST":CLOSE 1`. **MANAGE → EXPORT** saves its source.

---

## Datasette

![Animation of the Datasette card loading the Commando tape: PLAY latched, the motor dot lit green, the bar and timer climbing.](/guide/datasette-loading.webp)

A 1530 Datasette, shown when loading a tape or added with **+**. It reads `.tap`
tape images, records them, and can
play them out loud.

It also takes `.wav` recordings of real cassettes (a C64 tape stores its data
as audible pulses, so a recording of one still is the data) and `.dmp` dumps
from a DC2N, which are pulses already. **Either becomes a `.tap`**: that is what
the deck holds and what goes into your Library. Downloading it as `.WAV` again
re-renders the audio from those pulses, so you get the same data back as clean
square edges, not your original recording.

### The buttons

In the order they sit on the deck:

| Button | What it does |
| --- | --- |
| **📼 LOAD** | Inserts a `.tap`, a `.wav` recording or a `.dmp` dump of a cassette (a `.tap` can also be dropped on the screen). |
| **⏏** | Removes the tape. |
| **🔒 / 🔓** | The write-protect tabs. Protected blocks the **REC** key, just like a cassette with its tabs broken out. A tape you load arrives protected. A blank one doesn't. |
| **⤓ .TAP** | Downloads the tape as a `.tap` file, recording and all. |
| **⤓ .WAV** | Downloads the tape as audio. Play it into a real C64 and it loads. |
| **📼 BLANK** | Inserts a fresh blank tape to record onto, after asking you to name it (up to 12 characters). |
| **⏹ STOP** | Releases whichever key is down. |
| **⏮ START** | Jumps straight back to the start of the tape, instantly and with no winding. The one button a real 1530 doesn't have. |
| **▶ PLAY** | Presses PLAY. In BASIC, type `LOAD` then press PLAY and the machine reads the tape. |
| **⏺ REC** | Presses RECORD. `SAVE"NAME",1` from the C64 then writes to the tape. RECORD engages PLAY with it, so both keys light up. That's how the deck works, not a glitch. |
| **⏪ REW** / **⏩ FF** | **Hold** to wind, let go to stop. They release themselves if the tape reaches an end. |

### The bar

The bar shows tape position and turns red while recording. The dot beside it
lights when the motor runs, and the three-digit counter and the timer track the
tape. It is also a scrubber: click or tap anywhere on it to move the tape
there, drag along it to hunt, and hover first to preview: the timer shows the
tape time under your pointer without moving anything. With the bar focused,
← and → step by 2 % (hold Shift for 10 %), and Home and End jump to the ends.

A tape under a pressed key is moving past the head, so the key comes up first:
clicking while it plays means stop here, and while it records it means stop,
keep what was written, and move. Scrubbing is blocked while RECORD is engaged,
since a real deck can't move the head mid-write either.

### Saving to tape

Press **📼 BLANK**, then **⏺ REC**, then `SAVE"NAME",1` in BASIC. Recording
writes from wherever the head is and overwrites anything past that point, as a
real head erases as it goes. When you're done, press **⏹ STOP** and **⤓ .TAP**
to keep the file. A recorded tape also goes into the Library automatically, so
a reload doesn't lose it.

### Winding

A real datasette's motor is switched by the C64, not by the deck, so **REW**
and **FF** only move tape while the machine has the motor line on. The KERNAL
turns it on as soon as a key goes down (a freshly pressed key starts the tape
by itself at the `READY.` prompt), but right after a load the deck sits parked
even with PLAY still latched, until the key is released. The one liberty taken:
the wind keys run only while held, where a real deck latches them until STOP.

### Restoring real cassettes

Point the deck at a transfer of a 1980s cassette and it recovers the tape,
damage and all, then mends what the tape can prove: the readings a transfer
offers (the other channel of a stereo recording, the treble lifted, a standard
tape's second copy) are played against each other until two agree and the
file's own checksum passes. Nothing is invented: a file that cannot be proved
is left alone and struck through in the listing. On the eight worn cassettes
this was built against, it went from 66 of 129 programs loading to 121 of 130.
[Tape restoration](TAPE-RESTORATION.md) explains how it works and how to get
the most from a transfer. The full method is on the
[Datasette architecture](DATASETTE-ARCHITECTURE.md) page.

It takes a while: a 30-minute side is a few hundred megabytes of audio, read
several times over. A dialog says which pass it is on, and the emulator keeps
running behind it. The Status card reports what came out: how long the tape
was, how many files, and whether any needed mending.

### Hearing and seeing the signal

**🔊** beside the card title plays the tape out loud, the real signal the head
is reading, not a sound effect. A loader sounds like a loader.

**The scope** to its left draws that same signal instead of playing it: a C64
tape *is* a square wave, so the trace is the signal itself, read from the
`.tap` entries passing under the head, pulse for pulse.

Both are greyed out until there is a tape in the deck and the machine is on,
since until then there is no signal to hear or see.

![The Tape signal dialog shows a square wave with pulses ranging from 384 to 688 cycles over 20 ms.](/guide/tape-scope.webp)

The window is about 20 ms of tape, and the readout under it says what the deck
is doing and what has just gone past: how many pulses, and the shortest and
longest of them in C64 cycles. A KERNAL tape settles at 384, 528 and 688, the
three widths the format is built from. A turbo tape uses two much shorter
ones. The scope is independent of the speaker, works while recording (there
the trace is what has just been written), and a deck that is not moving draws
a flat line.

### What is on the tape

**🔍** at the end of the tape's info row lists the tape's contents. A `.tap`
carries no directory, so the tape is read the way the C64 reads it and the
file headers are picked out (on the press, in a few milliseconds).

![The tape listing for a tape called 80S MIXTAPE: seven rows, each with a CBM or TURBO badge, a filename, its size and its start time. One filename is struck through in red, and a note under the list says one file is struck through because the tape lost part of it.](/guide/tape-listing.webp)

The listing is laid out like the Library: a row per file with the format it was
written in, its size, and the time it starts. **Click a row to wind the tape to
that file**: the head lands at the start of its lead-in, ready for the loader.
A filename **struck through** could not be read whole: the file stays in the
listing and the head can still be wound to it, but it will not load. Hover it
to see why. The note under the list counts them and says what was mended on
the way in. Turbo tapes are read too, in the formats the
[Datasette architecture](DATASETTE-ARCHITECTURE.md) page lists. A tape written
by a loader that isn't known yet says so instead of listing anything.

---

## Playing a .sid tune

![The C64 SID player running Phat Frog with two stacked oscilloscope traces and blue SID1 ENV 3 and SID2 ENV 3 bars](/guide/sid-player.webp)

A `.sid` is a tune, not a program, so C64 READY. wraps one around it: a small
6502 player goes in front of the file. The C64 then runs the tune's own driver
on the emulated SID chip. That's why tunes timed by CIA interrupts or the
raster, and tunes that play digi samples, all work just as they do on hardware.

The player draws its own screen. You see the title, author and year from the
file's header, plus the chip and clock the tune was written for. An NTSC tune
is flagged in red: this machine is PAL, so it plays about 17% slow. The
oscilloscope shows voice 3, the one voice a program on a real C64 can read
back.

| Key | |
| --- | --- |
| **`1`–`9`, `0`** | Pick a song. |
| **`+` / `-`** | Step through the songs, wrapping at either end. |
| **`SPACE`** | Pause and resume. |
| **`F7`** | Start the song again. |
| **`F1`** | Switch between the two views. |

**`F1`** shows all three voices: waveform, frequency and ADSR for each, plus
the filter and volume. Real hardware can't read any of that back, so the player
catches the driver's writes on their way to the chip. Tunes that play digi
samples don't survive that trick. If a tune sounds wrong in this view, press
**`F1`** to go back. Tunes marked `RSID` (files that say they need a real C64)
start in the safe view for that reason.

Switching to the three-voice view restarts the song, because the player never
saw what the driver set up before the switch.

A tune for two SIDs asks before it turns SID2 on or moves its address. Confirm
to play it, or cancel to leave playback and settings as they were. These tunes
play in the safe view with two half-height scopes and separate ENV 3 bars, SID 1
above SID 2. They have no F1 voice view. The SID2 settings you confirm last for
the session.

## Assembly64

Explore the C64 demoscene: demos, intros, music, graphics, diskmags and the
people who make them. Find a production by title, browse a group's releases,
or discover something new in the catalog.

Assembly64 starts open below Media Load. If you have arranged the panels
yourself, your layout wins.

### Quick search

![The Assembly64 control with Group / producer set to lft and matching demo results.](/guide/assembly64-control.webp)

- Type a production title, a **Group / producer**, or both. For example, type
  `lft` in Group / producer to see that creator's demos.
- Narrow it down with **Source** and **Type**. Demos is picked to start with.
  Choose Intros, Music, Graphics or another category to see more.
- Press Enter or the search icon for up to ten results.
- A result with one supported file offers **LOAD D64**, **LOAD CRT**, **LOAD
  TAP**, **LOAD REU** or **LOAD PRG**. Click the title or producer to see all
  its files.
- **REFINE SEARCH** takes your search into the browser. **CLEAR** empties the
  results and puts the quick search back to its defaults.

### Explore and refine

![The Assembly64 Browser showing demo search results for Group / producer lft.](/guide/assembly64-browser.webp)

- **EXPLORE** starts fresh with the newest dated demos. Choose **Relevance**
  to include releases with no date. Changing the title, type, source or update
  period switches **Newest (dated)** back to **Relevance**.
- Type three characters of a title, group or artist for suggestions. Click one
  or use **↑** / **↓** and **Enter**. **Escape** dismisses the suggestions.
- On a phone, tap **Refine search** to show the filters.
- Filter by file format, release year and minimum rating. **Recently updated**
  finds catalog changes, including older releases added this week.
- Results show the release date, rating, party, competition and placing when
  available. Click a filter above the list to remove it.
- **ADVANCED** has more filters and shares the browser's search. **SHOW
  RESULTS** applies them and **Reset** clears them.
- **LOAD MORE** adds ten results.
- Tab moves through the control and dialogs. A list of results is a single
  Tab stop: **↑** / **↓** move between results, **←** / **→** between a result's
  buttons, **Home** / **End** to the first or last. Escape closes the top dialog.
- What you type in either quick text field stays there. Clicking any other
  quick control hands the keyboard back to the emulator. While a field or
  dialog has the keyboard, the screen shows "Click the screen to capture the
  keyboard" over the picture.

### Charts

- **Charts** in the browser lists the top-rated demos, one-file demos, games,
  music, graphics or tools, ranked by the average of CSDb visitors' votes.
- Pick a chart above the list. Each release opens and loads just as it does in
  Explore.

### Favorites and saved searches

- Click a production's star to bookmark it. **FAVORITES** opens your
  bookmarks, separate from the quick search.
- Name and save a search to come back to a group's demos, intros or music later.
- Favorites and saved searches live in this browser, with no account needed. A
  favorite doesn't keep the media for offline use.

### Loading and saving

Open a production's details to see all its files.

- **DOWNLOAD** saves a file to your computer, whatever its format.
- **LOAD** opens PRG, D64, CRT, TAP and REU files in the emulator. SID files
  and other disk formats can be downloaded.
- **QUEUE** adds a disk to drive 8’s queue, whichever drive is selected.
- **SAVE TO LIB** stores compatible files in Library. Files already there show
  **SAVED IN LIB**, and **LOAD** opens them from Library instead of downloading
  them again. **DOWNLOAD** always fetches a fresh copy, and a ZIP is always
  downloaded so you can choose from it.
- D64 files go to drive 8, write protected, and follow the app's autorun
  setting. Choose drive 9 or **MOUNT ONLY** when you need to. Loading
  a disk can offer to turn on True Drive Emulation for compatibility.
- A ZIP lets you pick from the files inside it that the emulator supports.
  Only the file you pick is saved to Library.

A successful load closes the dialogs. While a file downloads, its card (or the
quick-result card) fills up to show progress. A verified link to the original
release appears when its details are available.

### Offline use

- Searches and new downloads need a connection.
- Favorites and saved searches stay visible offline.
- Media you saved earlier opens through **LOAD LIB** with no connection.
