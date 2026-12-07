<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: The story, connections and specifications of The 6510 CPU, with practical Live Monitor exploration. -->

# The 6510 CPU

The CPU follows the program's instructions. A store instruction can change memory or a chip register, turning code into something visible or audible.

## The story

The C64's main processor comes from the 6502 family, which puts a small set of
registers and instructions at the centre of the machine. The 6510 adds an I/O
port of its own. That port helps choose the memory map and operates some of the
tape signals.

The CPU does not need to draw every pixel or make every sound sample. It sets up
memory and gives the VIC-II and SID their settings, and those chips carry on
from there. A game can move a sprite, run its game logic and leave the video
hardware to draw the sprite again on the next frame.

This split makes timing part of programming. The CPU shares memory with the
video chip, and an REU transfer can hold it off the bus too. A routine that
fits easily into one part of the picture may have less time in another. The [CPU model](CPU-ARCHITECTURE.md)
explains those interactions in this emulator.

## From an instruction to a visible change

Imagine a program changing the border colour:

1. It loads a colour number into the accumulator, the CPU's main working register.
2. A store instruction sends that byte to the VIC-II border register at `$D020`.
3. The VIC-II uses the setting as it continues drawing the picture.
4. A later store can change the colour again, producing a timed colour band.

In assembly, the first two steps might be `LDA #$06` and `STA $D020`. In plain
language: take colour number six, then give it to the border control. The
register write links the program to the picture. A frame capture lets you
inspect that link without having to understand the whole program.

An interrupt is another link. Instead of checking a clock or raster position
over and over, a program can ask the hardware to call for its attention. The
CPU enters an interrupt routine when it accepts the request. The request, its
acceptance and the handler's work are separate events.

## Fun fact: a processor that operates the tape motor

Thanks to the 6510's built-in port, an ordinary write can help switch ROM in or
out, or control the Datasette motor. So the computer's first two addresses have
hardware jobs instead of acting like ordinary RAM. See the
[6510 port and banking explanation](MEMORY-ARCHITECTURE.md).

## How it connects

**Memory → CPU instructions → memory and chip registers**

While the video chip holds the bus, the CPU waits. That matters when a write must land on a given raster line.

| Specification | Meaning |
| --- | --- |
| 8-bit data | An ordinary transfer moves one byte. |
| 16-bit addresses | The CPU addresses 65,536 locations. |
| A, X and Y | Registers used for arithmetic, data and indexing. |
| Program counter | Address of the next byte to fetch in the instruction stream. |

## Try it in Monitor

1. Watch the Code card's plain-language instruction and sampled address trail. The opcode and its start address appear underneath.
2. Choose **Inspect Code** to capture and pause. Explore the shared recording without the program moving on.
3. Follow an explained register write to its assembly instruction.

## What the readings can tell you

**IRQ request** shows the line at the latest sample. **IRQ allowed** means the
CPU's I flag is clear. Neither one shows that an interrupt handler ran, and a
short request can come and go between samples.

An address that keeps repeating may be a working loop or a wait loop. The Live trace cannot tell which. A captured cycle budget counts the bus time the CPU had, including time spent waiting in software. It is not a measure of useful work.

## Continue exploring

Follow a register write into [Video](COMPONENT-GUIDE-VIC.md), or trace an input or timer request through [CIA and controls](COMPONENT-GUIDE-CIA.md).

Explore more in [Inside the C64](INSIDE-THE-C64.md), or open the
[Live Monitor guide](GUIDE-MONITOR.md) for controls and workflows.
