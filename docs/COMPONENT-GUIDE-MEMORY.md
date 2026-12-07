<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: The story, connections and specifications of Memory and banking, with practical Live Monitor exploration. -->

# Memory and banking

Memory gives the program somewhere to keep instructions, pictures and working values. The meaning of a byte depends on who reads it and how the chips are configured.

## The story

The 64 in C64 stands for its 64 KB of RAM. That memory holds a program's
instructions, variables, pictures, music and scratch work. Space saved in one
place makes room for something else, so how data is stored matters as much as
how much there is.

RAM is working storage you can write to. ROM holds what the machine should
already know when it starts: the BASIC interpreter, KERNAL routines and
character shapes. The CPU has only 65,536 addresses, so RAM, ROM and hardware
cannot each have their own fixed place. Banking changes which device answers a
read at certain addresses. It does not move the bytes around.

The video chip has its own view of memory. A CPU read and a VIC-II fetch at a
similar-looking address can come from different places. That is why a bare hex
dump can mislead. First find out who is reading and how memory is mapped, then
read the bytes. The [memory model](MEMORY-ARCHITECTURE.md) describes these
overlapping views, with address decoding and banking in the emulator.

## How a byte becomes a character

A normal text screen separates the choice of character from its shape:

1. Screen memory supplies a character code for a cell.
2. That code selects a pattern in the current character set.
3. The current row of the pattern supplies eight bits of shape information.
4. Colour settings decide how those bits appear on the display.

Changing a screen code replaces one character. Changing a character pattern
changes every cell that uses it. That makes it easy to animate repeated details
without redrawing each pixel. A custom character set can hold bricks, leaves or
parts of a logo just as easily as letters.

The same RAM can later hold something else entirely. A loader may replace a
picture with music data, or a demo may reuse a work area between parts. Memory
has no fixed label saying “graphics” or “code”. Monitor's outlines show where
the chips are set to read from, and captured fetches show how the bytes were
really used.

## Fun fact: eight sprite pointers hide beside the text screen

A screen matrix reserves 1,024 bytes, while 40 × 25 visible cells use only 1,000.
The last eight bytes of that matrix hold sprite pointers. So moving the screen
matrix also moves where the VIC-II reads all eight pointers, even when the text
itself does not matter. Commodore documents both areas in its
[Programmer’s Reference Guide, page 133](https://www.devili.iki.fi/Computers/Commodore/C64/Programmers_Reference/Chapter_3/page_133.html).

## How it connects

**CPU mapping → RAM / ROM / I/O**<br>
**VIC bank → screen, patterns, bitmap and sprites**

| Specification | Meaning |
| --- | --- |
| 64 KB underlying RAM | 256 pages of 256 bytes in Monitor. |
| CPU port at $0000 / $0001 | Direction and data control memory selection. |
| Colour RAM | A separate source of colour information. |
| VIC view | A selected 16 KB window with its own ROM visibility. |

## Try it in Monitor

1. Watch which squares change on Live.
2. Choose **Inspect Memory** to open the page with the most changed bytes in the latest nonempty observation.
3. Choose **Screen cells**, then select a byte to see its address, character source or bitmap colour nibbles.
4. Compare **Character shapes** or **Bitmap pixels** with those bytes. Bitmap previews show raw bits even when the graphics mode outputs black.
5. Follow the Video link to investigate the finished picture. **Static picture** applies only the sampled settings and can look scrambled during raster effects.

## What the readings can tell you

Bright squares show bytes that differ between samples. A byte that changes and changes back before the next sample can be missed. Several changes to one address count once in the shown interval.

Outlines show where the video chip is set to read. The VIC may not fetch every outlined byte. Use a captured frame in Video to see the recorded fetches.

## Continue exploring

Follow a graphics byte into [the VIC-II](COMPONENT-GUIDE-VIC.md), or compare CPU mapping with [cartridge banking](COMPONENT-GUIDE-CRT.md).

Explore more in [Inside the C64](INSIDE-THE-C64.md), or open the
[Live Monitor guide](GUIDE-MONITOR.md) for controls and workflows.
