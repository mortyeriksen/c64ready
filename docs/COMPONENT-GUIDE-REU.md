<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: The story, connections and specifications of RAM expansion, with practical Live Monitor exploration. -->

# RAM expansion

A RAM Expansion Unit holds extra data outside the CPU's ordinary address space. A controller transfers data between that memory and the C64.

## The story

Adding memory does not give an eight-bit computer a bigger address space. The
6510 uses 16-bit addresses whatever is plugged in. Commodore's RAM Expansion
Units get around this by putting extra memory behind a transfer controller,
which moves data between the expansion and the C64's memory.

A program can keep data in expansion RAM and bring a block into the C64 when it
needs it. That could be a picture, a work buffer or part of a larger data set.
The program must know how to drive the REU. Plugging one in does not make every
game use it.

The 1764 added 256 KB to the C64. Commodore's
[1764 User's Guide](https://files.commodore.software/reference-material/manuals/commodore-64-manuals/hardware-manuals/1764-ram-expansion-module-users-guide.pdf)
covers its uses and the software that came with it. Monitor shows how much RAM
is attached separately from whether the running program has moved any data.

## Follow a block transfer

The program sets up a few controller registers:

1. A C64 address gives one end of the transfer.
2. An expansion address gives the other end.
3. A length says how much data to process.
4. The command picks copy to REU, copy from REU, swap or compare.

The controller then uses direct memory access, or DMA. It drives the bus itself,
with no CPU instruction for each byte. The CPU waits while the controller holds
the bus, and the video chip's fetches keep their own timing. So extra memory
also raises the question of who gets the bus when.

A compare reads data to check it, without copying it. A swap moves data both
ways. A byte-rate meter can count these bus accesses too, so its number is not
always the rate of newly loaded data.

The controller can update its address and length registers as it runs, and
auto-load can restore earlier settings. So the current registers are neither a
progress bar nor a record of the last transfer. Storage shows those settings
apart from the accesses recorded in a frame.

## Fun fact: the 1764 came with a power supply

Commodore shipped a stronger power supply with the 1764 because the module drew
its power through the C64. The original manual explains why owners should swap
out the old supply. Adding RAM meant budgeting power as well as memory. See
page 2 of the User's Guide linked above.

## How it connects

**C64 memory ↔ transfer controller ↔ expansion RAM**

| Specification | Meaning |
| --- | --- |
| Separate expansion memory | Capacity is additional to the C64's 64 KB. |
| Address and length registers | Describe the source, destination and transfer size. |
| Direct memory access | The controller transfers bytes using the memory bus. |
| Transfer commands | Select operations such as copying between the two memories. |

The [memory model](MEMORY-ARCHITECTURE.md#the-ram-expansion-s-ff00-snoop) explains the C64-side address decoding and the REU’s deferred-start trigger. The [machine model](MACHINE-ARCHITECTURE.md) explains DMA bus ownership and how its registers are inspected.

## Try it in Monitor

1. Open **Storage → REU** and check the attached capacity and current command settings.
2. Inspect REU accesses in the shared recording. Choose the play icon to gather newer activity, then pause to hold it.
3. Select a recorded access in the diagram, then follow **Inspect cycle in Video** or **Inspect captured RAM**.
4. Compare its address and direction with the current registers. They may describe different moments.

## What the readings can tell you

An attached REU can sit idle. The overview shows activity its samples caught, without guessing what the bytes mean. A detailed capture can show transfers the samples missed.

However large the expansion, the CPU's address space stays 16 bits.

## Continue exploring

Compare expansion transfers with [cartridge mapping](COMPONENT-GUIDE-CRT.md), then follow their effect on [CPU time](COMPONENT-GUIDE-CPU.md).

Explore more in [Inside the C64](INSIDE-THE-C64.md), or open the
[Live Monitor guide](GUIDE-MONITOR.md) for controls and workflows.
