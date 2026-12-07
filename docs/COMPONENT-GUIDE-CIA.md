<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: The story, connections and specifications of CIA and control interfaces, with practical Live Monitor exploration. -->

# CIA and control interfaces

The two Complex Interface Adapter chips connect much of the C64's input, timing and communication. They help the program react to events while the CPU is busy doing something else.

## The story

The C64 needs more than a processor, picture and sound. It must find out which
keys are held, talk to peripherals and make things happen at the right time.
Two 6526 Complex Interface Adapters do much of that work.

The same chip plays different roles depending on how it is wired. CIA1 handles
the keyboard and control ports. CIA2 helps select the VIC-II memory bank and
connects to the serial bus and user port. The circuit around it and the
software turn one general interface chip into a keyboard reader, a video-bank
selector or a communication helper.

Each CIA also has programmable timers. They count while the CPU runs other
instructions and can call for attention when an event happens. The original
[MOS 6526 data sheet](https://www.retrodocs.fr/wp-content/uploads/pdf/MOS-6526.pdf)
describes the ports, timers, interrupt control, serial register and time-of-day
clock.

## How the machine notices a key

The keyboard is a matrix of switches. A key joins one row to one column instead
of having a dedicated wire all the way to the processor.

1. Software drives a pattern on one side of the matrix.
2. It reads the other side to find which connections are closed.
3. Repeating this with different patterns finds the held keys.
4. The program decides what those keys mean right now.

The control ports share some of these connections. So read input as pin states
and wiring first, and only then as a named action. A low signal can mean a
pressed switch. It does not mean the interface is idle.

Timers add another kind of input: the passing of time. A timer's current count,
reload value, running flag, pending interrupt and interrupt mask each tell you
something different. A pending event with its interrupt disabled does not reach
the CPU the way an enabled request does.

CIA1 and CIA2 also drive different CPU interrupt inputs. To find where an IRQ
or NMI came from, follow the [machine wiring](MACHINE-ARCHITECTURE.md) between
the CIAs, CPU, keyboard, control ports and tape. Interrupt indicators are not
interchangeable.

## Fun fact: both interface chips contain a clock and alarm

Besides its two interval timers, the 6526 has a time-of-day clock with tenths
of a second and an alarm. These are separate. A music routine that uses a
countdown timer never needs to touch the time-of-day registers. See the time-of-day section of the data sheet.

## How it connects

**Keys and port signals → CIA1 → program**<br>
**Timers and external events → interrupt requests → CPU**<br>
**CIA2 outputs → VIC bank and serial bus**

| Specification | Meaning |
| --- | --- |
| Two eight-bit ports per CIA | Pins can be configured for input or output. |
| Two 16-bit timers per CIA | Four timers across the C64's two chips. |
| Timer clock selection | Counts can come from system cycles or selected input events. |
| Interrupt status and mask | Pending events and enabled interrupt sources are distinct. |
| Time-of-day and serial functions | Additional timing and communication facilities. |

## Try it in Monitor

1. Choose **Inspect Controls** to see the keyboard matrix, control-port pins and CIA timers.
2. Choose the play icon to resume, give the live C64 display focus, then press a key or use a controller and watch the input states.
3. Compare a timer's current count, reload value and running flag before interpreting an interrupt indicator.
4. Pause and use Code's interrupt records to look into accepted interrupts in the shared frame.

## What the readings can tell you

Port pins do not tell you which device is plugged in. A joystick, mouse or other controller can use the same pins. A started timer only means its control bit is set. It is not a measured interrupt rate.

Keyboard and control-port input reach the C64 while its live display has focus.

## Continue exploring

Follow a pulse into [tape loading](COMPONENT-GUIDE-TAPE.md), or follow the serial connection to [the 1541](COMPONENT-GUIDE-DRIVE.md).

Explore more in [Inside the C64](INSIDE-THE-C64.md), or open the
[Live Monitor guide](GUIDE-MONITOR.md) for controls and workflows.
