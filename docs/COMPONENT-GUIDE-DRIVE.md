<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: The story, connections and specifications of The 1541 disk drive, with practical Live Monitor exploration. -->

# The 1541 disk drive

The disk drive is a computer beside the computer. It can run its own program while the C64 waits for data or keeps an effect playing.

## The story

Commodore put a processor, working memory and a disk operating system inside
the 1541. The C64 sends commands over a serial connection, and the drive does
the mechanical and data work. Its operating system lives in the drive's ROM,
so it never has to take up C64 RAM.

Because the drive is programmable, a loader can put code in the drive and run a
matching routine on the C64. The two machines can then use a transfer method
made for that program. Commodore's
[1541 User's Guide](https://retro-bobbel.de/zimmers/cbm/manuals/drives/1541_Users_Guide.pdf)
documents commands for writing and running drive memory.

For a demo, loading while the show goes on is a juggling act. Disk work, serial
transfer, unpacking, music and graphics must all fit together. Seeing the drive
beside the C64 in Monitor is a reminder that a loader can involve two programs
and two memories, not just a file slowly filling RAM.

## Follow a disk read

A file read passes through several layers:

1. The head moves to a track while the disk spins beneath it.
2. The read electronics pick up an encoded stream from the magnetic surface.
3. Code in the drive decodes that stream and finds the data it needs.
4. The serial protocol carries data to the C64.
5. The receiving program decides where to store it and whether to unpack it.

The encoding on the disk is called Group Coded Recording, or GCR. A media-byte
rate counts bytes on the disk, not program bytes arriving in C64 RAM. Reading
framing, waiting for the right sector to spin past, or rereading a track all
take time that a simple progress percentage would hide.

In **true drive** mode, Monitor shows sampled head positions and the drive CPU's
program counter. In **accelerated** mode, the file/channel rate tells you more
than a mechanical trace would. The two modes run different code paths, so do not
compare their rates as if they measured the same stream.

## Fun fact: the drive has a tiny workshop of its own

The 1541's 2 KB of RAM is just one thirty-second of the C64's 64 KB, but code
can run there. The manual's programming chapter lists `MEMORY-WRITE` and
`MEMORY-EXECUTE`. Running uploaded routines is a documented drive feature, not
an emulator trick.

## How it connects

**Disk surface ↔ drive processor and memory ↔ serial bus ↔ C64**

| Specification | Meaning |
| --- | --- |
| 6502 processor | Runs drive-side code. |
| 2 KB RAM | Working memory inside the drive. |
| 16 KB ROM | Contains the drive's operating system. |
| Two 6522 VIA chips | Connect processor, disk mechanism and bus. |
| Serial interface | Carries communication between C64 and peripherals. |

The [drive model](DRIVE-ARCHITECTURE.md) explains the emulator's disk mechanism, serial bus and execution paths.

## Try it in Monitor

1. Open **Storage** while a disk program is loading and select **Drive 8** or **Drive 9**.
2. Choose the play icon to continue loading. In true drive mode, compare the head-position trail with the drive CPU address, motor and LED readings.
3. In accelerated mode, follow the file/channel rate instead of expecting a mechanical trace.
4. Compare those readings with Memory changes. They do not tell you which file is loading or where it goes.

## What the readings can tell you

A motor or LED sample shows only that signal. It does not tell you which sector was read, where the data went in RAM or how far loading has got.

Accelerated loading can skip the cycle-level motor timeline. Monitor labels that mode instead of making up mechanical activity.

## Continue exploring

Follow the serial connection through [CIA2](COMPONENT-GUIDE-CIA.md), then examine where received bytes land in [memory](COMPONENT-GUIDE-MEMORY.md).

Explore more in [Inside the C64](INSIDE-THE-C64.md), or open the
[Live Monitor guide](GUIDE-MONITOR.md) for controls and workflows.
