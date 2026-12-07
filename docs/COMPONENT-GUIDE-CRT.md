<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: The story, connections and specifications of Cartridges, with practical Live Monitor exploration. -->

# Cartridges

A cartridge can make ROM or other hardware visible directly in the C64 address space. Its presence can change what a memory address means.

## The story

A cartridge is another way to run a program. Instead of sending every byte over
tape or disk, it puts ROM straight into the CPU's address space. The processor
can run code from that ROM where it is mapped. A cartridge program may still
copy data into RAM, but it does not have to just to read its ROM.

The expansion connector also lets cartridge hardware help decide what memory
the CPU sees. Larger cartridges use bank switching to show different parts of
their contents through a smaller window. Utility and freezer cartridges can add
RAM, registers and ways to interrupt the running machine. Think of a cartridge
as a piece of hardware, not just another file.

A CRT image records the cartridge type as well as its chip data. To behave
correctly, the emulator has to know the hardware type, not just load the bytes.
The [VICE format specification](https://vice-emu.sourceforge.io/vice_17.html)
documents this.

## How a bank switch changes a program's view

Imagine a cartridge with an 8 KB window beginning at `$8000`:

1. One selected bank supplies the bytes at `$8000–$9FFF`.
2. The program changes a cartridge control register.
3. Another bank supplies bytes at those same addresses.
4. The CPU carries on with whatever code and data the mapping now shows.

The address is the same, but the bytes come from somewhere else. To understand a
captured instruction, you need the bytes that were there at the time. The
current bank may show different code.

The cartridge's bank is only part of the picture. CPU banking and the
cartridge's mapping signals decide what the CPU sees. Storage's map shows what
the CPU sees at each address. Its bank trail shows sampled bank settings. The
RAM underneath, shown in Memory, can hold different bytes from the cartridge
bytes you see in Code.

## Fun fact: a freezer is more than a pause button

Freezer hardware can request an interrupt and map in its own memory so a utility
can take over the machine. An emulator's Pause just stops the clock. Both seem
to stop the action, but they are different things. The supported cartridge
types and how they map memory are described in the
[cartridge architecture](MEMORY-ARCHITECTURE.md#6-cartridges).

CRT in this part of Monitor means a cartridge image. It has nothing to do with
the cathode-ray tube that originally displayed the C64 picture.

## How it connects

**Cartridge hardware + mapping signals → memory selection → CPU-visible bytes**

| Specification | Meaning |
| --- | --- |
| GAME and EXROM | Signals involved in cartridge memory mapping. |
| 8 KB / 16 KB / Ultimax modes | Different address-space arrangements. |
| Bank selection | Chooses which stored region is exposed. |
| CRT hardware type | Describes behaviour beyond a collection of ROM bytes. |

The [memory model](MEMORY-ARCHITECTURE.md) describes cartridge decoding and the supported banking paths. The [machine model](MACHINE-ARCHITECTURE.md) covers insertion and machine integration.

## Try it in Monitor

1. Open **Storage → CRT** and compare the cartridge's selected mode with its CPU-visible memory window.
2. Choose the play icon to resume the program and watch the sampled bank trail.
3. Click a mapped window to inspect CPU-visible Code there.
4. Compare that with the RAM underneath in Memory. The bytes can differ and both be right, since the two views read different sources.

## What the readings can tell you

An inserted or mapped cartridge does not mean data was copied. Its ROM can be read in place. The bank trail holds sampled settings, not every switch.

## Continue exploring

Compare [CPU memory banking](COMPONENT-GUIDE-MEMORY.md) with [REU transfers](COMPONENT-GUIDE-REU.md), another use of the expansion connector.

Explore more in [Inside the C64](INSIDE-THE-C64.md), or open the
[Live Monitor guide](GUIDE-MONITOR.md) for controls and workflows.
