<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: How the emulated C64 is wired together: the master-cycle ordering, bus arbitration, interrupts, the 1541 and tape coupling, and the load paths. -->

# C64 Machine (`src/machine.js`): Architecture Overview

A high-level map of the top-level orchestrator: how the chips are wired
together, the per-cycle master-cycle ordering that drives everything, bus
arbitration (BA/RDY/AEC), the interrupt delay pipeline, the IEC/1541 drive
coupling, SID audio, input, the load paths (ROM/PRG/cartridge/disk/tape), and the
reset model.

This document describes *the implementation* and points at the real method and
field names so it can be used as a guide into `machine.js`. The machine owns
no chip behaviour itself. It **wires** the `CPU`, `CIA` ×2, `VIC2`, `Memory`,
`Drive1541`, `Datasette`, and SID together and clocks them in the correct
order. For the chips' internals see the sibling docs
([6510 CPU](CPU-ARCHITECTURE.md), [VIC-II](VIC2-ARCHITECTURE.md)) and the
per-chip source files.

---

## 1. Big picture

`C64Machine` is instantiated once. It builds every chip, wires their cross-
references and I/O callbacks, then runs the system **one PAL frame per
`runFrame()` call** (driven from the browser's `requestAnimationFrame` in
`main.js`). A frame is `CYCLES_PER_FRAME = 19656` master cycles. Each master
cycle steps the whole machine in a fixed phase order.

```
   main.js  (requestAnimationFrame)
        │  machine.runFrame()
        ▼
   for 19656 cycles:  _runMasterCycle()
        │
        ├─ shadow SID voices  (OSC3/ENV3 readback)
        ├─ POT sample-and-hold (every 512 cy; reads gated, see step 2)
        ├─ _iecClock()       [if drive]  ← advance drive→C64 pin delay line
        ├─ _sampleCpuInterrupts()        ← apply PREV cycle's pending IRQ/NMI
        ├─ vic2.clock(1)        [phi1]   ← VIC acts first; sets BA/AEC
        ├─ cia1/cia2.clock(1)   [phi1]   ← timers count, IR latch
        ├─ cpu.clock()          [phi2]   ← unless RDY/AEC blocks it (or load trap)
        ├─ vic2.phi2()                    ← reconcile same-cycle CPU writes
        ├─ datasette.clock(1)
        └─ drive1541.clock(steps)        ← steps=1 or 2 (PAL ratio), or idle-skip
        ▼
   (after the loop)  cia1/cia2.tick50Hz()   ← TOD clock
        │
        ▼
   caller blits vic2 framebuffer to canvas
```

---

## 2. Component wiring (constructor)

The constructor builds the chips and connects them. The key cross-references and
callbacks:

| Wiring | Purpose |
|--------|---------|
| `mem.vic2 / cia1 / cia2 / sid / machine` | Memory routes `$D000-$DFFF` I/O reads/writes to the chips |
| `vic2.ram / colorRam / charRom / cia2 / cpu / memory` | VIC fetches from RAM/color-RAM/char-ROM, reads the VIC bank from CIA2, drives the shared open-bus latch in Memory |
| `cia2.writePortA / readPortA` | IEC bus serialization + VIC bank selection (see §6) |
| `cia1.writePortB` → `_updateLightpen` | CIA1 PB4 / joystick-1 fire drive the VIC light-pen pin |
| `cia1.writePortA/B` → `_neosStrobe` | only for a port with a NEOS mouse plugged in: the FIRE-bit strobe steps its nibble sequencer (see §10) |
| `cia1/cia2/vic2.irqHandler` | feed the per-source interrupt delay pipeline (see §5) |
| `cpu.onInterruptAccept` | diagnostic: forwards accept events to the VIC frame trace |
| `datasette.flagCallback` → `cia1.setFlag` | tape pulse edges raise the CIA1 FLAG line |
| `reu.busHoldHandler` / `irqHandler` *(optional)* | only when a RAM Expansion is attached: it drives `_reuBusHold` (the arbitration boolean in §4) and `_reuIrqPending` (the /IRQ level in §5) |

`SIDProxy` (top of file) is the object Memory sees as "the SID". Writes forward
to `_sidWrite` (worklet ring + shadow voices). Reads serve POTX/POTY
(sample-and-held), `$D41B/$D41C` (OSC3/ENV3 from the shadow voices), and
otherwise the register shadow.

---

## 3. The master cycle: ordering is everything

`_runMasterCycle()` is the heart of the emulator. The phase order models the real
chip's **phi1 (VIC/CIA) → phi2 (CPU)** split, and is the single most important
correctness invariant in the file. `_masterPhase` is set to a string label at
each step (read by the VIC IRQ handler's late-tag and the bus trace).

1. **Shadow SID voices** clock, for cycle-exact `$D41B/$D41C` (OSC3/ENV3)
   readback only. Voice 3 gets the full core clock. Voices 1 & 2 (only the
   sync/ring source chain) advance **phase-accumulator only**
   (`clockPhaseOnly()`), skipping their unread envelope/LFSR/waveform. There is
   no filter or mixing here, since those only matter for audio.
2. **POT sample-and-hold**: every 512 cycles, latch `paddleX/Y` into
   `potXSampled/Y` (the real SID's 8-bit SAR ADC cadence). Whether the latch is
   what `$D419/$D41A` actually return depends on two gates in front of it:
   `potConnected` and `potXOverride` (see SID-ARCHITECTURE.md).
3. **`_iecClock()`**, when a drive is attached (the default): advances the
   drive→C64 pin delay line so the C64's `$DD00` reads sample the drive's
   CLK/DATA pins one master cycle late. The drive-facing bus is untouched (the
   drive sees C64 edges instantly). See §6.
4. **`_sampleCpuInterrupts()`**: apply the *previous* cycle's pending IRQ/NMI to
   the CPU pins. Reading last cycle's pending is what gives interrupts their
   delay (see §5).
5. **`vic2.clock(1)`, phi1**. VIC runs first so it reads its own registers
   *before* a same-cycle CPU write ("VIC acts before CPU"). CPU writes land in
   the register file afterwards and are visible to the VIC next cycle. This sets
   BA/AEC for the cycle.
6. **`cia1/cia2.clock(1)`, phi1**. Timers count + the ICR data→IR latch advance
   before the CPU's phi2, so a CPU register read this cycle sees this cycle's
   underflow (the 6526 interrupt-acknowledge race), while the timer *counter*
   registers deliberately read one cycle behind.
7. **`reu.dmaCycle()`, phi2**, when a RAM Expansion transfer holds the bus and
   the VIC has not taken this cycle: one C64-bus access per call, tagged as its
   own bus master. The CPU is skipped entirely on these cycles (see §4).
8. **`cpu.clock()`, phi2**, *unless* blocked (see §4), or the **KERNAL load
   trap** fires instead (see §8).
9. **`vic2.phi2()`**: VIC behaviour that depends on same-cycle CPU writes (the
   cycle-56 `$D017` reconciliation, the cycle-58 bad-line transition).
10. **`datasette.clock(1)`**: a tape edge sets the CIA1 FLAG bit, picked up by
    next cycle's phi1 CIA clock.
11. **`cia*.endMasterCycle()`** closes the per-cycle read window, and the bus
    trace records the cycle if it is on.
12. **`drive1541.clock(steps)`**: `steps` is 1 or 2, carried by the 16.16
    drive:C64 ratio accumulator (true PAL 66517/65536), or
    idle-skip (see §6). A second drive (device 9) clocks in lockstep here. The
    C64 CPU runs *before* the drive each cycle so a `STA $DD00` lands in the
    drive's input latches before its next `$1800` read.

After the 19656-cycle loop, `runFrame()` ticks the **TOD clocks**
(`cia*.tick50Hz()`, the PAL 50 Hz time-of-day) and returns so the caller can
blit.

---

## 4. Bus arbitration: BA / RDY / AEC / DMA

Two devices can take the bus away from the 6510: the VIC, for bad-line
character fetches and sprite DMA, and an attached RAM Expansion, for the length
of a transfer. The machine reads the VIC's `isBaLow()` and `isAecLowPhi2()`
each cycle, ORs in `_reuBusHold`, and decides whether the CPU may run, per
Bauer §3.5 / §3.6.1:

- **RDY (BA low)** halts any **non-write** CPU bus cycle (reads, opcode fetches,
  dummy reads, internal cycles, all of which do a real bus access). Writes
  proceed. The next CPU op's kind comes from `cpu.peekNextBusKind()`.
- **AEC low (phi2)** means the VIC owns the address bus: **every** CPU bus phase
  is blocked, write or not. `isAecLowPhi2(true)` reads the VIC's arbitration
  sample from the current `clock()`: BA low now and in each of the preceding
  three cycles. The default, no-argument form evaluates live state.
- **REU DMA (`_reuBusHold`)** behaves like AEC low, not like RDY: the processor
  is halted outright, writes included, for every cycle of the transfer. The
  boolean lives on the machine (driven by the device's `busHoldHandler`) so the
  per-cycle test is one monomorphic load.
- `busBlocked = aecLowPhi2 || _reuBusHold` and
  `cpuBlocked = rdyBlocked || busBlocked`. When blocked, `cpu.clock()` is skipped and **IRQ sampling is not
  refreshed** (interrupts are only recognized when RDY is high, so the CPU
  resumes sampling only when it resumes running).

Between the two bus masters the **VIC wins**: `reu.dmaCycle()` runs only when
`aecLowPhi2` is false, so bad lines and sprite DMA stretch a transfer instead
of overlapping it. The bus trace's `phi2Owner` reports `'vic'`, `'reu'`,
`'cpu'` or `'none'` accordingly.

This is what makes VSP / FLI / sprite-heavy demos cycle-correct: the CPU stalls
exactly the cycles the VIC takes.

---

## 5. Interrupt delay pipeline

Real interrupt latency is a few cycles, and IRQ vs NMI must reach the CPU with
*equal* total latency (the `irqdelay2` testprog). The machine implements a
**per-source staged pipeline** so each source's delay is independent and the net
CPU-visible latency matches the VICE oracle:

| Source | Stages | Notes |
|--------|--------|-------|
| VIC raster IRQ | 1 machine stage | deassertion held one extra cycle (symmetric with the 1-cycle assert latency) so an IRQ raised *and* acked by the same `ASL/INC $D019` RMW is still delivered (the Hat raster-wall case) |
| CIA1 IRQ | 1 machine stage | the in-CIA ICR data→IR latch supplies the other cycle, which is also what makes the 6526 ack bug behave |
| CIA2 / RESTORE / cartridge NMI | 1 machine stage | all sources are wired into one physical-line level before edge detection. NMI is recognised from its immediately-latched `nmiEdge` FF (it skips the IRQ line's `sampledIrq` cycle), so one stage already matches IRQ's net latency |

The chip `irqHandler` callbacks set per-source pending flags
(`_cpuVicIrqPending`, `_cpuCiaIrqPending`, `_nmiSources`). `_sampleCpuInterrupts`
(step 4 above) combines `cpu.setIrqLine(CIA || VIC, late)` and
`cpu.setNmiLine(staged)` each cycle. The CIA2, RESTORE, and cartridge levels
are ORed before edge detection, so asserting a second source while the line is
already active does not create a false NMI. NMI's 0→1 edge is latched **stickily**
(`_cpuNmiEdgeSeen`) so a brief `/NMI` pulse (e.g. a racing `$DD0D` read that
deasserts a cycle later) still reaches the CPU edge FF.

For test and setup paths, `_updateC64Irq` forces a synchronous IRQ update that
bypasses staging. The NMI has no such helper: tests drive
`cpu.setNmiLine`/`_cpuNmiEdgeSeen` directly.

---

## 6. IEC bus & the 1541 drive

The serial bus is modelled as **open-collector wired-AND**. `_syncIecBus()` (a
constructor closure) is the single point of truth:

- Computes each C64 line (ATN/CLK/DATA) from CIA2 port A through the 7406
  inverter model: **DDR direction bits are part of the line state** (a pin
  switched to input floats high → inverter pulls the line low), which
  fastloaders like NOSDOS rely on.
- Wired-ANDs the C64 lines with the drive's `clkOut_pin` / `dataOut`. The bus is
  low if *any* device pulls it low.
- Pushes the resulting bus state back into the drive (`setIecLines`) so it sees
  the reflection, and wakes the drive from idle-skip on any bus change.

`cia2.writePortA` also re-derives the **VIC bank** (`noteBankChange`) on every
port-A write, with the opt-in NMOS DDRA-set delay quirk. `cia2.readPortA`
returns output-register bits for outputs and bus levels for the CLK/DATA input
pins, carefully *not* returning bus levels for output bits, so KERNAL
read-modify-write idioms (`$EE97`) don't accidentally re-pull DATA.

**Drive timing & idle-skip.** A missing 1541 ROM leaves `drive1541 === null`, so
device 8 has no per-cycle drive work. Once attached, drive 8 remains live in both
trap-load and TDE modes: TDE only decides whether `$FFD5` LOAD is intercepted or
left to the real IEC protocol. Enabling TDE first runs the drive forward (up to
3M cycles) until its DOS ROM reaches the idle scheduler, so the first LOAD
doesn't race the boot. The drive clock uses the true PAL 1 MHz / 985248 Hz
ratio via a 16.16 accumulator. To save CPU, a safely idle drive is **skipped**
(`canIdleSkip` → `_skipDriveIdleCycle`), and the deferred cycles are settled
(`settleIdleCycles`) when a bus change or timed wake (`_driveIdleWakeInCycles`)
arrives. See the [1541 drive](DRIVE-ARCHITECTURE.md) for the deeper drive
mechanics.

---

## 7. SID audio

An optional `sid2` owns its address, model, proxy and shadow voice trio.
`configureSecondSid()` validates address conflicts before changing the machine.
Both trios share the master cycle. In packed ring writes, bit 5 identifies the
chip and the upper 16 bits identify the second-chip configuration generation.
SID 1 lives in the machine's base SID fields with the default behavior. A
disabled SID 2 allocates no shadow voices and runs no synthesis. See [SID](SID-ARCHITECTURE.md) for mixing,
readback, engine synchronization and snapshot behavior.

SID has a **split architecture** because audio runs in a separate AudioWorklet
thread:

- **Writes** (`_sidWrite`) are pushed into a lock-free **`SharedArrayBuffer` ring
  buffer** (`sidShared` / `sidCtrl` / `sidRing32`), tagged with
  `sidCycleCounter`, for the worklet to consume and render at audio rate. (This
  is why the machine requires `SharedArrayBuffer` + COOP/COEP headers.)
- **Shadow voices** (`shadowV1/2/3`, the same `SIDVoice` code the worklet uses)
  are clocked in lockstep on the main thread (step 1 of the master cycle), but
  only the oscillator + envelope, no filter/mixing. Their sole purpose is
  **cycle-exact `$D41B` (OSC3) / `$D41C` (ENV3) readback** for demos that poll
  voice 3 in tight loops (NOISE-waveform RNG, model detection like lft's
  "Lunatico"). The worklet's ~ms latency can't serve these.
- **SID model** (`setSidModel`, 6581 vs 8580) is set on the shadow voices (and
  messaged to the worklet by `main.js`). The combined-waveform/pulse-zero
  difference is exactly how demos detect the chip.
- **POTX/POTY** use the 512-cycle sample-and-hold (step 2), read `$FF` when no
  device on either port reports a position, and `$D419` yields to
  `potXOverride` when a device drives it directly (the NEOS right button).

---

## 8. Loading & program injection

Several entry points get code into the machine:

| Method | What it does |
|--------|--------------|
| `loadROMs({kernal,basic,charRom})` | install system ROMs, `reset()`, mark `ready` |
| `loadPRG(data)` | copy a PRG into RAM and fake the zero-page/CPU state a KERNAL `LOAD",8,1` leaves (BASIC pointers $2D-$32, $AE/$AF, $90, $BA) so demos don't take an error path |
| `loadCartridge(crtBytes)` | parse a `.CRT`, construct its registered hardware device (types 0, 1, 3, 19, 32), attach it to Memory, and cold boot |
| `setD64` / `loadTap` / `attachDrive` | attach disk / tape image / 1541 drive |
| `injectSys` / `injectRun` / `injectLoadAndRun` / `bufferKeyboardText` | stuff the KERNAL keyboard buffer ($0277, count at $C6, max 10 bytes) to auto-type SYS/RUN/LOAD |

The browser's public `openMedia(request)` entry point in `src/media.js`
validates PRG/D64/D81/G64/CRT/TAP/REU through `src/media/open.js` and hands
each file to its media loader. Assembly64 and Library open files through it,
and Assembly64 holds no machine reference. A request picks autorun, drive 8 or
9, write protection, and whether to save to the Library. Per media type:

- Power-on goes through the usual ROM checks.
- A disk swap waits for the eject.
- A cartridge uses the normal cold boot.
- An REU image loads through the expansion control.
- A D64 offers TDE when it is off and the drive ROM is available.
- A D81 turns TDE off for the target drive, since only the load trap can serve
  it.

Library metadata can include the source, the release title and a versioned
record of where the file came from. Its blob stores and export format still
read every earlier entry. Library storage lives in `src/media/library.js`.
Tape conversion, inspection, repair and the WAV import worker live in
`src/media/`.

**Virtual drive** (`src/media/virtual-drive.js`): with TDE *off*, the KERNAL's serial
primitives (TALK, LISTEN, SECOND, TKSA, CIOUT, ACPTR, UNTALK, UNLISTEN at
`$ED09` to `$EE13`) are trapped for device 8, and for device 9 in trap mode,
and answered by a DOS over the mounted image. Files open, read, write and
close, the directory reads as a channel, and channel 15 takes commands and
reports the status. `onTrapDiskWrite` tells the app when the image changed.
A stock KERNAL is required. With TDE on, the real drive keeps the bus.

**KERNAL load trap** (`_trapLoad`): with TDE *off*, the machine intercepts a
LOAD from device 8 when the CPU reaches the KERNAL LOAD entry `$FFD5`, or the
routine behind the ILOAD vector at `$F4A5` (loaders that save the vector jump
there directly). The trap then:

1. reads the file straight from the disk image, a D64 or a D81
   (`buildDirectoryPRG` for `$`, `loadFile` for a name or `*` wildcard),
2. writes it into RAM,
3. fixes up the KERNAL end-of-load pointers and the carry/X/Y return state,
4. simulates the `RTS`.

The call's own arguments (A for LOAD vs. VERIFY, X/Y for where a secondary
address of 0 loads at) are banked on the first pass, because printing the load
messages runs ROM code that returns with its leftovers in the registers. A
deferred `_pendingAutoRun` (from `injectLoadAndRun`) types `RUN\r` once the
load succeeds. With TDE on, the trap is disabled and the real drive ROM + IEC
protocol do the work.

---

## 9. Reset model

Three public entry points, mirroring real hardware, all ending in the shared
`_resetChips()` tail:

- **`reset()`**: cold boot / power cycle: `mem.reset()` regenerates DRAM with the
  VICE-style power-up pattern.
- **`softReset({allowSoft:true})`**: a `/RESET` line pulse: `mem.softReset()`
  preserves RAM (real `/RESET` doesn't touch DRAM, and the KERNAL boot re-inits
  screen + zero page) and applies each cartridge's reset-line behavior (FC3 keeps
  its latch). The UI RESET button uses neither entry point: `main.js` destroys
  the machine and builds a fresh one, identical to a power cycle, so an in-place
  reset can never leave the 1541 mid-IEC-handshake.
- **`resetCartridge()`**: asks the attached cartridge device to press its
  physical RESET control, pulses the chip reset path, and preserves DRAM.
  Action Replay and Final Cartridge III expose this capability.

`_resetChips()`, the shared tail, resets CIA1/CIA2/VIC2/SID, clears all
interrupt-pipeline flags + IEC line caches + joystick bytes, resets the
datasette, resets any attached drive (a plain `/RESET`, not a boot-to-idle),
brings the CPU out of reset (fetches `$FFFC`), and pre-copies the char ROM into
the Bank-1 `$6800` shadow.

---

## 10. Input & memory map

This section collects the machine's input paths, the facade the UI talks
through, Monitor's inspection hooks, and the devices that plug into the ports
and the serial bus.

### Input

Input is byte-level and active-low: `joyPort1` / `joyPort2` (refreshed per
frame by `input.js` from keyboard/gamepad/mouse), the light-pen node
(`_updateLightpen` combining CIA1 PB4 and joystick-1 fire), and the paddle X/Y
feeding the POT sample-hold.

### The UI facade

UI modules (`main.js`, `media.js`, `input.js`, `debug.js` and the rest) drive
the machine only through `machine-facade.js`, the `c64` binding in `state.js`,
rebuilt with every machine. It forwards the load, tape, disk, cartridge, REU,
savestate, video and audio calls. It exposes the tape deck, the drives and the
REU as read-only views whose getters read the live chip, and it keeps console
tooling under `c64.debug`. No UI code holds a chip object or runs inside the
cycle loop. `test/machine-facade-spec-test.js` fails if a UI module reaches
past the facade.

Autopilot receives only `readRamByte(address)`, a stable function per machine.
It reads physical RAM under ROM and I/O without bus side effects. The input
module applies the returned joystick and keyboard actions through the facade.

### Monitor inspection and capture

The facade keeps read-only snapshots of the current state apart from recorded
frame history:

| API | Contract |
| --- | --- |
| `inspectInto()` | Copies CPU/VIC settings and both SID banks into caller-owned buffers. The CPU is identified by the opcode and address it dispatched, not the next PC. |
| `copyCpuMemory()`, `copyVicMemory()` | Peek CPU-visible memory or a selected VIC bank, including ROM mappings, without changing bus latches or acknowledging interrupts. |
| `inspectControlsInto()` | Copies keyboard, port, paddle and CIA timer/interrupt state without read side effects. |
| `inspectStorageInto()` | Copies media, loading mode, drive/tape state, cartridge mapping and REU settings. REU flags are peeked, and decoded addresses use the device bank mask. |
| `setStorageMonitoring()` | Turns on scalar transfer counters. Inspection alone does not turn them on. A media or path change advances an epoch, and Monitor detaches the counters when it closes, hides or is replaced. |
| `setMonitorActivityMonitoring()`, `inspectMonitorActivityInto()` | Turn on a 32,768-entry ring of SID writes and completed accelerated LOADs. It keeps eight emulated seconds, copies incrementally into caller-owned buffers and reports overflow. Reset, restore and SID routing changes invalidate its epoch. |
| `requestVicFrameCapture()` | Waits for a boundary, records a complete frame through the final phi2 and detaches it. Taking the result hands ownership to the UI. Cancel, reset and restore invalidate pending work. |

With `analysis: true`, preallocated cycle samples record bus permission after
arbitration and before CPU/REU execution. A permission sample shows that the
CPU was allowed on the bus, not that an instruction ran or did useful work.

`provenance: true` also turns on analysis, and records the frame's memory,
instruction, SID and REU accesses through fixed nullable observers. The
collector is capped at 8 MiB and reports overflow. It holds eight access slots
per master cycle and a 65,536-entry raw rule log. It watches completed accesses
without extra I/O reads, per-cycle allocations, method replacement or changes
to clock ordering. Completing or cancelling a capture detaches the frame
observers.

The activity ring is separate. It uses nullable SID/LOAD hooks only while
Monitor is visible, records CPU load destinations, and counts confirmed direct
RAM writes without extra memory reads.

Host writes that bypass the recorded CPU/REU paths leave the recorded RAM
history incomplete, and reconstruction is then refused. Output-stage pixel
sources and raw rule transitions are reported as recorded, and their reference
expectations are calculated offline. Samples of where the renderer took its
data are labelled apart from timed bus fetches. See the
[VIC-II model](VIC2-ARCHITECTURE.md) for the limits on phase and attribution.

The UI owns the sampling rate, the bounded histories, tape-pulse decoding and
replay. None of them clocks the machine. See
[Live Monitor](ARCHITECTURE.md#live-monitor) for the shared snapshot and
recording lifecycle, and [Performance](PERFORMANCE-ANALYSIS.md#1-cost-model)
for collection limits.

### NEOS mouse

The NEOS mouse runs inside the machine, because its protocol reacts to every
CIA1 port write. `setNeosPort(port, on)` plugs one in (port 2 strobes on PRA,
port 1 on PRB). Each data or DDR write to that register then advances the
sequencer in `control-port.js` and rewrites the port's joystick byte at once.
The UI only reports host motion (`neosMove`) and buttons (`setNeosButtons`),
and the right button sets `potXOverride`. NEOS state is not part of a
savestate, and `input.js` resets it (`neosResetPort`) on power-off, reset and
state load.

### User port

The user port (`userport.js`) exists only while a device is plugged in.
`attachUserport` hooks CIA2's port B read and write, its PC strobe and the
port A write (PA2), CIA2's PB6/PB7 timer outputs, and both CIAs' SP and CNT
pins (`serialPinsChanged`, `setSp`, `setCnt`). The master cycle ticks it after
the datasette, behind a null check, and a tick only does work when a device
timer or a PC2 pulse is due. Input pins read the pull-ups ANDed with the
device. FLAG2 goes through `cia2.setFlag` to the NMI. A throwing device is
unplugged and reported through `userport.onError`.

Plugins own relay settings and optional audio through the browser host. Audio
follows master volume and feeds the recorder before mute, without affecting
emulated serial timing. Device API:
[Writing device plugins](DEVICE-PLUGINS.md). Browser installers parse constant
metadata without running the source. Only accepted files are imported.

### Additional IEC devices

Additional IEC devices (`iec.js`) share the open-collector bus with the drives.
`_syncIecBus` combines their CLK/DATA pulls while keeping the delayed C64 view.
Addresses 8 and 9 stay reserved for drives. Devices receive line changes and
timers, with faults isolated per device and no per-cycle allocations. The
standard serial helper (`iec/listener.js`) handles addressed reception and EOI.
ATN asserted with CLK high holds the DATA acknowledgement until the talker
first pulls CLK low, before entering the byte-ready handshake. Snapshots keep
this phase and match device ids and addresses. See
[Device API](DEVICE-PLUGINS.md#iec-device-plugins).

### IEC printer

The IEC printer (`iec/devices/printer.js`, `iec/print-job.js`) receives into a
fixed 512 KB spool and withholds acknowledgement when it is full. Storage, UI,
MPS rendering and browser printing run outside the emulation loop. Snapshots
include the spool and listener state. The CLI uses the same bus and a Node host
for plugin frame hooks, storage and TCP sockets. Printer export renders the
shared MPS page operations as SVG or HTML outside the cycle loop.

### Memory map and banking

Memory map & banking live in `memory.js`, not here. `_rebuildMemoryMap()`
builds per-page read/write tables from the 6510 port ($01) LORAM/HIRAM/CHAREN
bits + cartridge EXROM/GAME, and routes `$D000-$DFFF` to VIC/SID/CIA/color-RAM
(or the cartridge I/O at `$DE00-$DFFF`). Both CPU and VIC accesses update the
shared `externalDataBus8` open-bus latch. That coupling is why the VIC holds a
`mem` back-reference.

---

## 11. Debug facilities

- **Bus trace** (`enableBusTrace(depth)` / `busTraceSnapshot(n)`): a ring of
  per-master-cycle records (raster/cycle, BA/AEC/RDY, CPU op kind, phi2 bus
  owner, external + VIC internal bus latches). Off by default. Spec
  tests use it to assert cycle-exact bus ownership.
- **SID trace** (`sidTraceStart` / `sidTraceDump`): capture the next N SID
  register writes with cycle stamps (for diagnosing digi / `$D418` sequences).
- **`snapshot()`**: a JSON-serializable dump of CPU/chip/RAM state (RAM base64-
  encoded) for debugging.

---

## 12. Key invariants & gotchas (quick reference)

- **Phase order in `_runMasterCycle` is load-bearing**: VIC phi1 → CIA phi1 →
  CPU phi2 → VIC phi2. A CPU write this cycle is visible to the VIC/CIA next
  cycle. Don't reorder.
- **Interrupts are applied from the *previous* cycle's pending state**. That lag
  *is* the interrupt delay. Sampling pauses while the CPU is RDY/AEC-blocked.
- **RDY halts reads (and internal/dummy cycles), never writes. AEC-low halts
  everything.**
- **The IEC bus is wired-AND and DDR-direction-aware**: `_syncIecBus()` is the
  only place that computes it. The drive sees the reflected bus, not its own
  output.
- **The load trap only runs with TDE off**, at `$FFD5` or `$F4A5` for device
  8, and so do the serial traps. With TDE on, the real drive handles loading. A
  mounted D81 turns TDE off for its drive, since the 1541 holds no disk it can
  read.
- **SID needs `SharedArrayBuffer`** (COOP/COEP): the constructor throws without
  it. Voice-3 readback comes from the main-thread shadow voices, not the worklet.
- **`reset()` wipes RAM (cold boot). `softReset()` preserves it** (/RESET pulse).
- A frame is exactly **19656 cycles**. The TOD clocks tick once per `runFrame()`,
  not per cycle.
