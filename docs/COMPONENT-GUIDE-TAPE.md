<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: The story, connections and specifications of The Datasette, with practical Live Monitor exploration. -->

# The Datasette

Tape stores programs as timed signals on a cassette. Loading involves both transport controls and decoding a sequence of pulses.

## The story

A cassette stores data in order along the tape. To reach something later, the
tape has to wind past the head. Position, winding and finding the start of a
recording are part of using tape, not details hidden behind a filename.

Commodore's Datasette links the cassette mechanism to read, write, sense and
motor signals the computer understands. The
[1530 User's Manual](https://retro-bobbel.de/zimmers/cbm/manuals/drives/1530_Datasette_Users_Manual.pdf)
covers the controls and how to load. Inside the C64, software has to make sense
of the timing of the pulses as they arrive.

That leaves room for different recording schemes. A custom loader can have its
own way to spot pulses, lock onto a block or encode data. So one cassette
mechanism can serve many kinds of loader. The pulse scope shows this timing
without assuming every program uses the same encoding.

## Follow the timing into the program

What matters is the time between pulses:

1. Tape moving past the head produces a read signal.
2. The C64 receives those events through CIA1's FLAG input.
3. The loader measures timing and applies its decoding rules.
4. Decoded bytes are checked, stored or passed to another loading stage.

A run of similar pulse lengths might be a sync region. A mixed pattern might be
encoded data. The waveform alone cannot name a file or give a bit its value,
because only the loader knows how to read it. The
[Datasette model](DATASETTE-ARCHITECTURE.md) follows the signal into the
machine's timing, playback and recording paths.

TAP images store pulse lengths. For ordinary full-wave TAP entries, the scope
draws a square wave of that length. The width is real data. The drawn duty
cycle is not, since no real pin was measured. While recording, the scope shows
the pulses being written. See the
[VICE TAP specification](https://vice-emu.sourceforge.io/vice_17.html).

## Fun fact: PLAY can stay down while the tape stops

The PLAY key and the motor the computer controls are separate. A program can
stop the motor while PLAY is down. That is why Monitor shows both, and why a
tape that is not moving does not mean someone pressed STOP.
The motor, sense and read connections are described in the
[Datasette signal path](DATASETTE-ARCHITECTURE.md#1-signal-path).

## How it connects

**Tape pulses → read signal → CIA event → loader program**

| Signal or control | Meaning |
| --- | --- |
| Motor | Whether the transport is driven. |
| Sense | Reports the transport key state to the C64. |
| Read pulses | Carry the recorded data's timing. |
| Write signal | Supplies pulses while recording. |

## Try it in Monitor

1. Open **Storage → Tape** while a tape loader is running.
2. Choose the play icon to continue loading, then compare the transport key, motor state and tape position with the pulse scope.
3. Use **Zoom ×2** to look at a shorter timing window. The scope shows pulse counts and timing ranges, without selecting individual pulses.
4. Pause to keep the window on screen, then compare it with the loader's Code and Controls readings.

## What the readings can tell you

Tape percentage is the position in the whole tape stream. It does not mean a given program is that far through loading. A stream can hold pauses, several files or a loader that reads data its own way.

Monitor reads the transport state without moving the tape.

## Continue exploring

Explore [CIA timing](COMPONENT-GUIDE-CIA.md) and the [CPU](COMPONENT-GUIDE-CPU.md) to connect pulse events with the loader that interprets them.

Explore more in [Inside the C64](INSIDE-THE-C64.md), or open the
[Live Monitor guide](GUIDE-MONITOR.md) for controls and workflows.
