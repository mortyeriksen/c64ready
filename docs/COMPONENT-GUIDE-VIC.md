<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: The story, connections and specifications of The VIC-II, with practical Live Monitor exploration. -->

# The VIC-II

The VIC-II turns memory and register settings into the C64 picture. It also decides when it needs the memory bus, affecting the time left for the CPU.

## The story

The VIC-II is the C64's graphics chip. Character patterns, colours and sprite
data live in memory, and the chip turns them into a video signal over and over.
The CPU can focus on changing the scene instead of sending every pixel to the
display itself.

A television picture is drawn one raster line at a time. That opens a door:
change a setting after the top of the picture is drawn, and the bottom can use
something different. One frame can hold several screen layouts, even though no
single set of register values describes the whole result.

Games and demos turn this timing into techniques. Sprite slots can be reused
farther down the picture, screen regions can scroll differently, and carefully
timed writes can change the border. The question becomes “what did the chip see
at that moment?” rather than “what are its registers now?” The
[VIC-II model](VIC2-ARCHITECTURE.md) explains how this emulator follows the
changing state, including rendering, borders, sprites and bus sharing.

## Follow one line of the picture

Think of the VIC-II as working through a schedule:

- It fetches the graphics data the line needs.
- Sprite fetches supply data for active sprite DMA.
- Internal counters and shift registers turn those bytes into candidate pixels.
- Priority, transparency and border state decide what reaches the final picture.

A **bad line** is a line on which the VIC-II fetches a row of screen information.
The extra memory access leaves less time for the CPU. “Bad” is about the CPU's
lost time, not an error or a damaged line on the display.

Sprites have their own fetch and display rules. An enabled slot does not always
add visible pixels. It may be outside the picture, under a border, transparent
at that spot or hidden by higher-priority graphics. Video's captured coverage
and pixel explanations help tell these cases apart.

For the PAL timing used here, 312 lines × 63 cycles gives **19,656 cycles per
frame**. That is the frame's time budget, not 19,656 cycles the CPU is sure to
get. The captured budget shows how the time is shared.

## Fun fact: Nine mixes techniques to preserve the illusion

In Nine, a digit can be drawn with character graphics when the sprite layout
gets difficult. Linus Åkesson also explains how sprite priority decides which
hardware slot can show each moving digit. Something that looks like a sprite
need not be one. His [Nine explanation](https://www.linusakesson.net/scene/nine/explanation.php)
is a good companion when you study your own captured frame.

## How it connects

**RAM / character ROM + registers → graphics, sprites and border → picture**

| Specification | Meaning |
| --- | --- |
| 40 × 25 character cells | A normal text screen. |
| 320 × 200 graphics area | The usual high-resolution picture area. |
| Eight sprite slots | Hardware slots can be reconfigured during a frame. |
| 16 colours | Colour values select entries in the palette. |
| PAL 6569 model | 312 raster lines with 63 cycles per line. |

## Try it in Monitor

1. Read the configured graphics mode on Live. Its diagram shows the screen window, sprite-enable slots, fine scroll and colours.
2. Choose **Inspect Video** to capture and pause, then read the TL;DR or replay the frame story.
3. Select a pixel, then follow its explanation to recorded sources and timing rules.

## What the readings can tell you

The Live overview draws the current settings. Open-border tricks, bad-line
activity and changes during the frame show up in Video's recording.

**Ghost bytes** are another use of the graphics sequencer. While idle, it repeats
the byte at the end of its selected bank ($3FFF within the bank, or $39FF with
ECM, extended colour mode), with zero screen and colour data. Video's
**Observed techniques** checks recorded reads and links the source to captured
Memory. A read alone does not mean the byte reached the screen. See §3.7.3.9 of [Christian Bauer’s VIC-II article](https://www.cebix.net/VIC-Article.txt).

Enabled sprites are not a count of visible objects. Some character bytes come
from the renderer rather than a timed bus fetch, and Video labels them that way.
Where Monitor lacks enough recorded data to explain a pixel, it says so.

## Continue exploring

Explore [memory](COMPONENT-GUIDE-MEMORY.md) to understand the fetched bytes, then [the CPU](COMPONENT-GUIDE-CPU.md) to understand the timed writes.

Explore more in [Inside the C64](INSIDE-THE-C64.md), or open the
[Live Monitor guide](GUIDE-MONITOR.md) for controls and workflows.
