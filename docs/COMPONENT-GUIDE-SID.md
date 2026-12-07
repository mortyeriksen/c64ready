<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: The story, connections and specifications of The SID, with practical Live Monitor exploration. -->

# The SID

SID settings describe a small synthesizer. A program changes pitch, waveform, envelope and filter controls to create music and effects.

## The story

The SID was designed with musical instruments in mind. Bob Yannes loved
electronic music before he designed it, and he wanted a synthesizer chip that
instrument makers would care about. In his
[interview with Andreas Varga](https://trondal.com/c64sid/yannes.html), he explains
how development time and chip area limited the design.

You can see that musical thinking in the controls. A voice has an oscillator
that makes a repeating waveform and an envelope that shapes its level over
time. The voices can then go through a shared filter. Music software feeds in
the settings, much like a player choosing notes and phrasing.

A voice is not tied to one instrument. A player routine may use it for bass,
drums or an effect, switching settings fast enough to sound like more parts
than there are. Follow those changes rather than reading each of the three
boxes as one fixed instrument.

## Follow a single note

A simple note gives you a path through the whole chip:

1. A frequency value sets the oscillator's pitch.
2. A waveform selection sets the basic shape and harmonics.
3. Opening the gate starts the envelope's attack and decay.
4. While the gate stays open, the envelope settles at its sustain level.
5. Closing the gate starts the release, so the sound fades out after it.

Pulse width changes the shape of the pulse waveform. Filter cutoff sets which
frequencies pass through the selected filter mode. Resonance boosts the
frequencies around the cutoff. These controls can change a held note's
character while its pitch stays the same.

The filter belongs to the chip, not to each voice. Its routing bits pick which
voices go through it. Read the three voice panels together with the filter and
volume controls to see the whole sound path.

With two SIDs, you get two of everything. Follow each chip's three voices and
filter on their own, then see how the two outputs mix. Two chips mean two
filters, not six.

## Fun fact: the design reached beyond the C64

Yannes later co-founded Ensoniq. In the interview, he compares SID's separate
oscillators with later Ensoniq chips that shared oscillator hardware over time
to play many more voices. The C64's sound chip is part of the wider story of
digital synthesizers, not just game sound effects.

## How it connects

**Program writes → oscillators and envelopes → filter and mixer → sound**

| Specification | Meaning |
| --- | --- |
| Three voices per chip | Each has its own oscillator and envelope. |
| Triangle, saw, pulse, noise | Waveform selections shape the sound. |
| ADSR envelope | Attack, decay, sustain and release shape a voice over time. |
| Shared filter | Selected voices can pass through the chip's filter. |
| 6581 and 8580 | Variants with different analogue characteristics. |

The [SID model](SID-ARCHITECTURE.md) explains audio generation and the register shadow used for inspection.

## Try it in Monitor

1. Compare the three pitch lanes, or six with two SIDs.
2. Choose **Inspect Sound** to follow each voice through its envelope and filter or bypass path. Each voice box includes its explanation and register bytes. Choose the play icon to watch settings change.
3. Explore **Captured voice changes** while paused to connect SID writes with the program in the shared recording.

## What the readings can tell you

A bright trace means the voice's gate bit is set. It does not show loudness. A voice keeps sounding through its release after the gate closes, and a selected waveform is not always audible.

With two SIDs, each chip's readings stay separate, so you can always tell which chip, voice and model you are looking at.

## Continue exploring

Follow the music routine in [Code](COMPONENT-GUIDE-CPU.md), then explore [CIA timers](COMPONENT-GUIDE-CIA.md) as one way software can schedule updates.

Explore more in [Inside the C64](INSIDE-THE-C64.md), or open the
[Live Monitor guide](GUIDE-MONITOR.md) for controls and workflows.
