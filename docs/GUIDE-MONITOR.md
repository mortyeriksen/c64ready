<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: Explore the running C64 with Live Monitor, from visual overviews to captured frames and technical evidence. -->

# Live Monitor

**See what’s happening → understand it in plain language → inspect the technical details.**

Open **MONITOR** in Controls while the C64 is on. Monitor fills the browser
window and follows your theme. Live shows the running machine. The other
sections pause on one shared moment so you can look closely.

## Start exploring

1. Open Monitor. It always starts on **Live**, showing the machine's parts working together.
2. Choose a component card or section to pause and look at that moment. Click the small C64 display to open Video.
3. Compare sections on the same moment. Choose the play icon to watch activity, or **Back to C64** to carry on playing.

| Control | What it does |
| --- | --- |
| **Running / Paused button** | The rounded button before Live. It stops or continues the C64 itself. Pausing takes a last live snapshot and keeps the latest recorded frame for every section. The pause icon turns into a play icon while paused. |
| Click the live display | Pauses the C64 and opens Video on the latest recorded frame. |
| **Back to C64** or **Escape** | Closes Monitor and resumes the machine. |
| Keyboard and control ports | Stay connected to the C64 while its display has focus. |

While the C64 runs, Monitor records one complete frame about once a second.
Code, Video, Memory, Sound and Storage all work from that same frame until the
next one replaces it. Pausing keeps the latest one, so its picture can be a
moment older than the live display. Its values are also separate from the live
readings, which Monitor samples many times a second (see
[Shared snapshots and recorded frames](#shared-snapshots-and-recorded-frames)).
While paused, the live readings refresh only when input or settings change.

If you open Monitor while paused, it runs the C64 for up to two PAL frames
(about 40 ms) to record one frame, then stays paused. Every section shares that
frame, and closing Monitor lets it go. If you pause before the first frame is
ready, resume briefly to record one. Replay never runs the machine. After a
reset or restore, recording carries on while the C64 runs.

## Choose a section

All sections share one open layout, with soft panels and thin dividers. On
phones, scroll within a section to reach its details. Video stacks the picture
above its inspector. Sound stacks its voice cards, with **SID 1** and **SID 2**
buttons to switch chips. Compact tablets also show one SID at a time.

| Section | Start here to understand… | Go deeper with… |
| --- | --- | --- |
| **Live** | How the machine's parts work together | Choose Inspect or About. |
| **Code** | What the program changes during a frame | Register writes, cycle budgets, assembly and interrupts. |
| **Memory** | Where data is changing in RAM | Hex bytes, graphics interpretations and captured RAM. |
| **Video** | How the picture relates to raster timing | Replay, sprites, borders, pixel sources and rules. |
| **Sound** | How SID voices are configured | Waveforms, envelopes, filters and captured writes. |
| **Controls** | How input and timers reach the machine | Keyboard matrix, both ports, paddles and CIA interrupts. |
| **Storage** | Which devices are attached or active | Drives, tape, cartridges and REU transfers. |

Opening a section pauses the C64, and switching sections keeps that moment. Use
Resume to watch a section update. Going back to Live resumes the C64, unless
you paused it yourself. Closing Monitor always resumes. The playback button
shows **Running** or **Paused**.

## Live: the living machine

![Live Monitor showing connected component cards.](/guide/monitor-live.webp)

Six softly outlined cards sit on the open workspace. Each has its label and
title at the top, a picture in its right third, and **Inspect** and **About**
at the bottom. Click a card or **Inspect** to open its section. Voice buttons
and storage badges open that voice or device. The storage badges fill two rows
at the top of the card's picture. **About** opens the hardware story without
leaving your section or recording a frame.

| Card | What to look for | Component guide |
| --- | --- | --- |
| **Code** | Recent instruction patterns, sampled CPU locations, and whether an IRQ is requested and allowed. | [6510 CPU](COMPONENT-GUIDE-CPU.md) |
| **Memory** | Changed pages and distinct byte locations. | [Memory and banking](COMPONENT-GUIDE-MEMORY.md) |
| **Video** | Configured screen window, larger sprite-enable slots, fine scroll, colours. | [VIC-II](COMPONENT-GUIDE-VIC.md) |
| **Sound** | Three or six pitch lanes, with voice labels at the top left. Gate, waveforms and filter routing per voice. | [SID](COMPONENT-GUIDE-SID.md) |
| **Controls & timing** | Held keys, control-port signals and the four CIA timers. | [CIA and controls](COMPONENT-GUIDE-CIA.md) |
| **Storage** | Selected device, media and activity. Badges open a specific device. | [Disk](COMPONENT-GUIDE-DRIVE.md), [tape](COMPONENT-GUIDE-TAPE.md), [cartridges](COMPONENT-GUIDE-CRT.md), [REU](COMPONENT-GUIDE-REU.md) |

- One shared snapshot refreshes RAM, chip settings, controls and storage. Click the sampling button beside **The living machine** to cycle through **1 → 10 → 25 → 50 samples/s**. The default is 10.
- Descriptions sum up the last two seconds. Histories keep every sample, while the screen redraws at most ten times a second.
- Above 10 samples/s, Code shows the PC without changing instruction labels, and Sound keeps simple voice labels above each graph. Pausing brings back the full detail.
- Trails keep up to eight seconds at every rate. The Code trail plots sampled CPU positions from $0000 to $FFFF, oldest to newest. A cluster hints at repetition. It is not a proven loop.
- Code patterns count sampled instructions, so they are not a measure of CPU time.
- **IRQ request** shows the sampled line. **IRQ allowed** means the CPU's I flag is clear, not that a handler ran. Brief requests can fall between samples.
- The Code card shows the current **PC** apart from the sampled instruction address. The PC can point into the middle of an instruction.
- Frame cycle budgets and detailed chip actions live in Code and Video, tied to their recorded frame.
- RAM counts show addresses whose value changed since the previous snapshot.
- Pitch lanes show settings, not audio levels.
- Video shows a screen diagram, eight sprite-enable slots, X/Y fine scroll and colour swatches. Its textures hint at character or bitmap mode, not the program's real artwork.
- An enabled sprite is not always visible. Border openings and bad lines are shown in Video's recorded frame.
- Solid lines show C64 connections. The dashed line shows external storage.
- On desktop the overview fits one screen. Smaller windows scroll the cards.

[Inside the C64](INSIDE-THE-C64.md) collects the component guides in one place:
history, connections, specification tables, things to try, primary references
and links to this emulator's architecture documents. Close an About dialog with
**×** or **Escape** to return to the same section.

Your sampling rate is saved in this browser and comes back after a reload. If
browser storage is unavailable, it lasts until the page reloads. The rate is a
target, so a busy browser can deliver fewer samples. Monitor stops sampling
while it is closed or hidden. A lower rate saves snapshot work but doesn't
change how often frames are recorded. Recording a frame is heavier than a
snapshot and can cause a brief hitch on slower devices.

A lit sprite slot means that sprite was enabled at some point in the latest
recorded frame. It may not have moved, or been visible, the whole time. Before
the first frame arrives, the slots show the current sample's enable bits.

## Controls: inputs and timing

![Controls showing the keyboard matrix, control ports and CIA timers.](/guide/monitor-controls.webp)

Open **Controls** in the header or **Inspect Controls** on Live.

| Reading | Meaning |
| --- | --- |
| Keyboard matrix | Highlighted keys close switches in the CIA's eight-by-eight matrix. |
| Control ports 1 and 2 | Highlighted direction and fire pins are low, the active state. |
| Paddle readings | SID POTX and POTY input values, without guessing the device type. |
| CIA timers | Current counts, reload values, start bits and clock selections. |
| Interrupts | Pending source bits and masks. CIA1 can request IRQ, CIA2 can request NMI. |

These readings use the live sampling rate, so brief presses can fall between
samples. Looking at them doesn't acknowledge interrupts or advance timers.

## Memory: find out what the bytes do

![Memory showing graphics sources, the RAM map and screen bytes.](/guide/monitor-memory.webp)

- Start with the pictures above the map: **Screen cells**, **Character shapes** or **Bitmap pixels**, and the eight sprite slots. Click one to find its source and decode it on the right.
- **Screen cells** opens a 40 × 25 grid of hex bytes. Click a cell or use the arrow keys to see its address, value and character source or bitmap colour nibbles.
- **Static picture** rebuilds the screen from the sampled settings, if you want it. Raster tricks can make it look scrambled, so follow the Video link to see the finished frame.
- Sprite previews start on **Captured frame**, showing what was visible in the recorded frame. Click a sprite to see its recorded shape and end-of-line settings on the right. Click that preview or its link to inspect a visible pixel in Video. These update with each recorded frame, not each live sample.
- **Current pointers** shows all eight sprite shapes from each live sample, including disabled slots (dashed outline, dim number). **Inspect current pointer bytes** opens their data. A checkerboard sets off transparent areas from black sprites.
- Character patterns, bitmap bits and current-pointer previews decode the memory the VIC sees, including character ROM. Bitmap previews show raw bits even in invalid graphics modes.
- Each square in the **64 KB RAM map** is 256 bytes. **S**, **C**, **B** and **●** mark configured graphics regions. The selected source range is highlighted. Arrow keys move between pages.
- Bright fills show sampled RAM changes, separate from the graphics markers.
- A page with no known role says what is known and suggests a graphics source to try. It is never shown as a picture.
- Choose an interpretation in **View**, or open **Hexadecimal bytes** for the raw data. **Zero page**, **Stack** and **CPU location** are always there.
- Switch from **Live memory** to **Captured memory** to see RAM at a recorded cycle. Follow its last change, the instruction that made it and later graphics reads. Long lists have Previous and Next pages.

| Selected area | What the right pane shows |
| --- | --- |
| Screen cells | Byte grid, selected address and value, with an optional static picture. |
| Configured bitmap | Raw bits, with outlines around data from the selected page. |
| Character patterns | The configured character set with this page's shapes outlined. |
| Sprite source | The chosen slot’s shape, colours and pointer, including slots that share a page. |
| CPU stack | Its purpose and the address of the next push. |
| Current CPU location | The sampled address, its memory source and a link to Code. |
| Other RAM | Its known role and sampled changes. Memory with no known role is marked unknown. |

The map shows RAM, including RAM hidden under ROM and I/O, but not chip
registers or colour RAM. Selecting a RAM page under ROM explains the difference
and links to the bytes the VIC sees. Current-source links open those bytes
directly. Map letters describe the settings in the shared snapshot.

Video records the actual screen reads. A read doesn't always produce a visible
pixel, and missing reads are marked. The static picture ignores raster
changes, scrolling and layering, and shows invalid graphics modes as black.
Byte maps and raw bits stay readable. For changing settings and the final
picture, use Video's recorded frame.

## Code: understand the program's actions

![Code explaining captured video-register writes, with a frame cycle budget and raster-line map.](/guide/monitor-code.webp)

**Code** uses the shared recorded frame. **Explain actions** turns its VIC-II
and SID writes and RAM changes into plain-language actions.

| Tool | How to use it |
| --- | --- |
| Shared frame timeline | One cursor lines up CPU availability, recorded actions and the explanation. Your category and cursor stay put when a new frame arrives. |
| **Previous / Next action** | Step through matching writes, including several at the same cycle. |
| **See in Video** | Open the same frame and cycle in Video, even on a cycle with no action. Links like this hold the recording. **Back to…** restores your previous selection, while the header buttons start fresh. |
| Frame cycle budget | Compare cycles free for the CPU with video stalls, REU holds and halted time. |
| Raster-line map | Click a line to move the shared cursor. Its actions appear beside the explanation. |
| **Execution & interrupts** | A full-page view of recorded instruction bytes, dispatch groups, IRQ/NMI acceptance and RTI returns. Follow the same cycle into Video or Memory. |
| **Assembly & registers** | Decode current CPU-visible memory and inspect CPU registers. |

A cycle with no recorded action says so plainly. That doesn't mean the CPU was
idle. Free cycles aren't always useful work either: wait loops count too.
Dispatch intervals include stalls and interrupt entry. Writes don't show every
calculation or input read.

Instruction links from the recording show the recorded opcode and operand
bytes, and bytes that weren't recorded show as unknown. Following a target
keeps the same recording in Memory. The plain assembly address field and
**Follow PC** use current memory instead. **Follow PC** samples the program
counter, which may be partway through an instruction. Enter a known code
address to start decoding there.

## Video: explore one captured frame

Hover over the picture for an 8× pixel lens centred on your pointer. A
crosshair marks the pixel a click explains, even near the edges, and hides the
normal pointer. The lens uses the recorded frame and doesn't record a new one.
Move off the picture to close it.

![Video with one captured picture, replay timeline and a contextual inspector.](/guide/monitor-video.webp)

Video keeps the picture, timeline and explanation together. Its frame refreshes
while the C64 runs, and Pause holds it.

### Start with TL;DR

![Video TL;DR explaining a Nine frame with picture grabs and evidence cards.](/guide/monitor-video-summary.webp)

Selecting **Video** always opens **TL;DR**, while links from other sections go
straight to the detail. The buttons at the top switch between it and **Frame
story**, with the selected view highlighted.

- **TL;DR** holds the frame and gives a short explanation with picture grabs.
- Three large cards below the smaller picture each show a different trick. **More findings**, above the cards, cycles through the rest without making the page longer.
- Click a picture grab or **See the evidence** below it to open its explanation, then follow it into the frame story or pixel inspector. Headings are plain text, not links.
- The text comes from recorded facts and fixed rules, with no AI and no demo recognition.
- Resume returns to Frame story, where frames refresh again.

| Finding | What it can explain |
| --- | --- |
| Graphics | Character patterns, bitmap colours, mixed modes and black output from invalid modes, matched to real pixels. |
| Controls and memory | Changes to scrolling, the screen window, display enable and graphics-memory selectors. |
| Sprites and borders | Visible layers, opened borders, source changes, priority, expansion and colour-mode controls. |
| Timing | Screen fetches, extended sprite fetching, ghost-byte output and recorded CPU waits. |

A control change says what was written. It doesn't prove a shape moved or
changed colour.

### Follow the frame story

Start with the numbered stops below the picture. Scroll the strip or use
**Previous change / Next change** to follow the whole frame, including later
setting changes, sprite sources and the bottom border. Writes on the same raster
line share a stop, and runs of lines with the same writes form one range. Every
recorded write is still listed. **This frame** groups what was found by topic.

- Select a stop to pause the C64 and hold the frame.
- **Selected change** ties the recorded writes, VIC rules and a strip of the picture together.
- For a changed setting, compare the old and written values and pick another occurrence.
- Follow the instruction into Code, a source into Memory, or the matching rules.
- The border story covers top, bottom, left and right, with opened positions and recorded sprite output. Select an edge to explain a pixel there.
- **Previous change / Next change** move between stops. The slider still selects any cycle.
- **Play replay** moves the selected stop along as it passes each change. **Next change** carries on from there.

The story comes from this frame alone, with no program recognition or AI. A
write doesn't always change the picture. Picture strips show the final output,
not simulated before and after images.

### Click the picture

- Click a pixel to open **Why this pixel?** in the inspector on the right.
- Focus the picture and use the arrow keys, then **Enter**, to inspect from the keyboard.
- Choose **Sprite appearances** in the inspector to highlight any of the eight slots.
- Expand **Technical evidence** for the recorded bytes and what they can't show.
- Follow **Inspect captured source in Memory** to keep the frame, cycle and address.

The explanation enlarges the area around the pixel, highlights its source bit
or bit pair and shows which colour it picks. A multicolour pair paints two
neighbouring pixels. Colour changes within the line are followed too.

### Control the recording

| Control | What it does |
| --- | --- |
| **Pause / Resume** | Holds the latest frame, or resumes the C64 and recording. |
| **Play replay** | Pauses the C64 and plays the frame slowly. Replay never runs the machine. |
| Timeline | Select any cycle in the frame. |
| **Previous change / Next change** | Pause and move between frame-story stops. |
| **Step & speed** | Step a raster line or cycle, jump to the next event or change replay speed. |
| Layer checkboxes above the picture | Right-aligned toggles for border masks, sprite coverage, bad lines, events and Reveal scan. |
| **Live display (top right)** | Always shows the current C64 on every page. Click it to pause and inspect the latest frame. Pause / Resume sits before Live in the menu. |

A topic, sprite, pixel or cycle you select stays selected when the next frame
arrives, and selecting it doesn't pause the C64. To hold one frame, use
**Pause** or **Play replay**, or select a frame-story stop. Leaving sprite
details clears the sprite selection and its outline.

### Choose what to inspect

| Inspector topic | What you can explore |
| --- | --- |
| **This frame** | What the picture shows, with the frame's CPU budget below the timeline. |
| **Selected change** | Picture strip, recorded changes, hardware explanation and links to the details. |
| **Why this pixel?** | Border coverage, the visible sprite or the recorded graphics bytes. |
| **Sprite appearances** | Coverage and source intervals for each slot. An interval ends when DMA stops or the end-of-line pointer or bank changes. |
| **Border** | Recorded border gates and related writes, with a link to all four edges in the frame story. |
| **Timing & rules** | **Rules at this cycle**, with the indexed rule catalogue, expandable explanations, what each rule needs and references. |
| **Events on this line** | VIC writes, raster IRQs and the instructions behind them. |
| **Observed techniques** | What was seen and possible techniques, labelled apart. Ghost bytes show their idle graphics source, values and timing, with a link to captured Memory. |

The five timing rows have their labels on the left. Click a label to open its
explanation, or click the timing chart to inspect a cycle. Rules and picture
share this cursor, with no separate playback bar. Expanding a rule doesn't
move the cursor.

### Try it with Nine

Open Monitor during the effect you want to understand. Linus Åkesson’s
[Nine explanation](https://www.linusakesson.net/scene/nine/explanation.php)
describes how timed colours, idle graphics and sprite layers work together.
Compare those tricks with the current frame:

| Look for | Follow in the frame story |
| --- | --- |
| Digits above the usual screen | Opened border rows, then a recorded pixel source. |
| The all-border screen | Compare all four edges, visible sprite slots and changing source intervals. |
| Repeated graphics with different colours | Idle-source bytes, colour writes and matching output pixels. |
| Sprites continuing vertically | Long DMA runs, row-counter changes and separate source intervals. |
| Carefully timed code | CPU availability and the BA/AEC rules. |

Different parts of Nine give different findings. Monitor doesn't guess nine
objects, the author's intent, multiplexing or a crunch trigger from looks
alone.

### Find a timing rule

In **Timing & rules**, search by name, rule ID or Bauer section. Filter the
catalogue to rules checked, failed or missing data in this frame. **Expected
half-cycles** explains the PAL bus schedule, beam X comparisons and the
display state the recorded settings predict. These predictions are shown apart
from measured matches.

Each expanded rule shows what it needs and its totals for the frame. Rules
about changes also show the recorded values at the selected cycle. Use **Show
next mismatch** to jump straight to the next failure.

### Help and evidence limits

**How to use Video** and **Evidence & limits** open small dialogs. Close them
with **×** or **Escape** to return to the workspace. Video's inspector always
works from the recorded frame. Use **Memory** for the current screen, character
and sprite sources.

| Evidence | Limits |
| --- | --- |
| Timing rules | Fixed checks from Bauer's VIC-II article cover the display-enable (DEN) latch, bus windows, graphics counters, sprite order, raster IRQs, and memory refresh addresses and counters. Screen-slot and sprite-block checks tie each read to its source. No AI is used. |
| Border checks | All six border comparator rules, plus the cycle 17 and 56 conditions that cancel a border opening (CSEL). A full mask comparison needs settings that hold steady. |
| Pixel source | Keeps the source byte and output settings through changes to graphics mode, character set, scroll and colour. All eight graphics modes check colour and foreground. Normal sprite sources are traced separately. |
| Grouped sprite reads | Checks the block each pointer picks, the three-byte order, the counter and where DMA stops. They don't claim exact half-cycle timing. |
| Transition checks | Register readback, sprite counter reloads and byte order, collision interrupts, raster compare edges and light pen rearming, all from recorded inputs and outputs. Sprite output, priority and collisions are checked separately. |
| Memory and bus | Checks the real VIC routes to RAM and character ROM, bus values left by fetches, colour RAM high bits and writes beneath the processor port. |
| Missing stages | Grouped sprite reads don't prove half-cycle timing. The exact phase of sprite X comparisons isn't recorded. The renderer's display flag can't prove the display began before cycle 14. Analog effects and unstable VMLI (row index) behaviour aren't checked. |
| Renderer-source sample | Labelled apart from a timed bus fetch. The selected paint and end-of-line correction decide the source. If its colour or foreground class disagrees with the final picture, the explanation says it can't tell. |
| Technique finding | Repeated writes alone don't prove a technique or what the programmer meant. |
| Reveal scan | Reveals the recorded final pixels. It doesn't simulate output within a cycle. |

Click graphics before and after a raster effect to compare their recorded
sources. An empty graphics shifter is explained apart from a fetched byte.
These explanations always use the recorded frame, never current RAM.

Sprite coverage can include pixels hidden behind foreground graphics. Related
writes and end-of-line samples don't prove which write caused each visible
effect. The timing chart covers all 312 PAL lines, including the margins
outside the picture.

### Ghost bytes

When the graphics sequencer is idle, it can repeat one byte instead of fetching
normal character or bitmap data. Video checks the recorded bank, ECM setting,
sequencer state and bus reads. The byte comes from bank + $3FFF, or bank + $39FF
with ECM.

- **Observed** means matching idle graphics reads were recorded.
- **Candidate** means nonzero text-mode data lines up with open border gates.
- Neither label proves which pixels appeared or what the programmer meant.
- Ordinary idle reads that get thrown away are left out.

## Sound: inspect the SID voices

![Sound displaying SID voice settings, waveforms, envelopes and filter controls.](/guide/monitor-sound.webp)

Sound handles one or two SID chips and shows each chip's model and address. On
desktop all voices are visible, and SID 1 keeps the same width either way. When
SID 2 is off, faded cards preview its three extra voices and filter, and
**Recent activity** keeps a faded SID 2 column with empty plots. Turn it on
with **SID2** in **Options → Sound**.

Each voice explains its settings beside its readings. The numbers refresh more
slowly than the meters so you can read them. Pause to see exact held settings.
Follow each voice through its envelope, filter or bypass, and output.

| Area | Details |
| --- | --- |
| Voices | Frequency, the approximate note for simple tones, pulse width percentage, waveform, gate, sync, ring and test. Each box shows its register values. |
| Envelopes | A diagram labels attack, decay, sustain and release, with the four exact settings below it. |
| Filter and output | Routing, cutoff, resonance, modes, voice-3 off and volume. |
| Readbacks | POTX/POTY, OSC3 and ENV3, read without side effects. |
| **Recent activity** | Up to eight emulated seconds of real writes, with separate pitch and gate plots for each chip. Short pitch changes still show. Descriptions update every two seconds. Pause holds the history and updates the description. |
| **Captured voice changes** | Step through recorded SID writes with **Previous**, **Next** or the slider. All voice settings and graph markers follow, including filter and volume. Return with **SID settings**. |

These are settings and shadow readbacks, not measured audio levels. Envelope
shapes are drawings, not timed traces. A voice with its gate off can still
sound during release, and gate on doesn't guarantee you hear it. Captured
writes show how settings change, without rebuilding the sound itself.

Moving the captured slider pauses updates and holds that frame. **Frame start**
shows the starting settings. Highlighted voices got a write at the selected
moment. Upper traces show pitch, lower bars show gate on. An incomplete
recording shows the writes it has and doesn't invent the rest.

Recent history starts when Monitor opens. A reset, restore, SID routing change
or leaving Monitor starts it afresh. A full buffer is marked.

## Storage: follow the connected devices

![Storage showing drive 8, its disk and transfer activity.](/guide/monitor-storage.webp)

Storage opens on an active device, or an attached one when nothing is busy.
Your choice then stays put while you look. The rate shows kB/s, with read and
write apart. The Live card shows the same rate below its device buttons. One kB
is 1,000 bytes. Rates cover up to one second of real time and drop to zero when
traffic stops, including while paused.

| Rate label | Bytes counted |
| --- | --- |
| Disk data bytes | Decoded bytes the drive reads for its program or writes to the disk. Bytes that pass under the head unread don't count. |
| File/channel bytes | Accelerated LOAD data and virtual drive data channels. |
| TAP stream bytes | Encoded pulse bytes used during playback or made while recording. |
| CPU ROM reads | CPU reads from mapped cartridge ROM, not counting Monitor's own. |
| REU DMA bus bytes | C64-side reads and writes, including verifies and both sides of swaps. |

Each rate counts different work, and disk and tape rates are not program
loading speeds. Counters run only while Monitor is open and visible.

| Device | What you can inspect |
| --- | --- |
| **Drive 8 / Drive 9** | Media, hardware state, head position and accelerated loading mode. Recent completed accelerated LOADs show their byte count and destination. |
| **Tape** | Inserted tape, transport state and position. |
| **CRT cartridge** | Type, mapping and bank, with a link to CPU-visible code. |
| **REU** | Capacity, transfer settings and controller flags. |
| **Captured REU transfers** | Recorded C64-side accesses, expansion addresses and command types. |

The activity strip keeps up to eight seconds at every sampling rate and shows
the span it actually covers. Drive activity doesn't prove a given file loaded,
and tape position isn't loading progress. Cartridge mapping doesn't count ROM
reads, and an REU read alone doesn't prove a finished copy.

Completed LOAD links open current memory, which may have changed since. I/O and
special mappings are labelled apart from confirmed RAM writes. Hardware loader
traffic alone doesn't show where data landed in RAM.

## Shared snapshots and recorded frames

| Kind of information | What it means |
| --- | --- |
| Live display | The C64 picture, updated at your screen's refresh rate. |
| Sampled live values | RAM, chip settings and device readings, sampled together at 1, 10, 25 or 50 times a second. Changes between samples can be missed. |
| Shared recorded frame | One complete frame that feeds replay, rule checks and recorded memory, instruction, fetch, sound and REU details in every section. Detailed reports are worked out when you open them. |
| Captured RAM | Rebuilt from a starting snapshot plus recorded changes. It's unavailable for a frame with an incomplete recording, a paste, a PRG or command injection, or accelerated load or status writes. |

Recording costs some host CPU time while it runs. Labels and explanations never
change emulated timing or how the C64 draws its picture. When data is missing or
conflicting, Monitor says so instead of guessing.
