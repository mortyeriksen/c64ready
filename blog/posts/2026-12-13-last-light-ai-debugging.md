---
title: Debugging Last Light with AI, one C64 frame at a time
date: 2026-12-13
tag: Debugging
summary: I threw away a faster staircase. Two minutes of identical jumps, 16 pixels under Eirik’s boots and a very late message from the game explain why.
image: media/last-light-ai-debugging/frame-48-cover.png
card_image: media/last-light-ai-debugging/frame-48-left.png
card_image_alt: Eirik crossing a lit step on the original staircase in Last Light.
image_alt: On frame 48 two strips under Eirik’s boots change colour. The original scroller spent 126 frames above 18,000 cycles. Copying the stairs raised that to 324.
turbo:
  - I gave two emulated C64s the same staircase and the same key presses. On frame 48 they disagreed about 16 pixels under Eirik’s boots.
  - Copying the stairs saved 861 cycles per frame on average. It also more than doubled the number of frames close to the deadline. I kept the original scroller.
  - Eirik earned a bonus at 13.68 seconds. The game explained it at 26.56. I needed the event log to see what a timing graph had missed.
  - All 69 checks passed for Last Light 1.3. Watch the sunrise below and see how much time the C64 had left to draw it.
tools:
  - Claude Code Opus 5.5
  - C64 READY.
  - ACME cross-assembler
  - Python and Pillow
  - FFmpeg
---

The faster version of *Last Light* saved 861 cycles per frame. I threw it away.

Look at the yellow arrows under Eirik’s boots. On the left, one strip of stone is red and the other is white. On the right, both are yellow. Both machines are on frame 48. I’d given them exactly the same keys.

The figures underneath worried me more.

## The cheaper staircase

In [the last post](last-light-inner-workings) I wrote about how the C64 draws those stairs. The game prepares the next screen a few columns at a time, ready for the moment the view moves across by one character.

I asked Claude Code, “Can we do a copy and shift experiment?” If we already have 39 of those 40 columns on screen, why draw them again? Copy them one place to the left and draw the new edge.

There's a small inconvenience when you've just copied the sky one column to the left. The stars are supposed to stay put.

The experiment copied 20 columns at a time, then went back to tidy up the stars. A diagonal move still needed a redraw. Most frames got cheaper. A few got very crowded.

On a PAL C64 the picture changes 50 times a second. Each frame gives the machine **19,656 cycles**. I put a warning mark at 18,000 so there'd still be a little room for a bell, a line of text or a busy bit of music.

Here’s what I got on the same two-minute climb with two SID sound chips. I left the first 100 frames out of the figures while the game drew its opening screens.

- **Average cost** fell from 15,550 to 14,689 cycles per frame.
- **Busiest frame** came in at 19,649 cycles in both versions.
- **Frames over the warning mark** went from 126 to 324.

Even the worst frame was a draw. I had to count how often we came close. Crossing my warning mark 324 times told me where to look. I still had to check whether the game missed a picture.

[Open the full two-minute comparison](media/last-light-ai-debugging/scroller-comparison.png)

## How I got the same jump twice

My test pilot has one considerable advantage over me. It can read the stairs out of memory.

It knows how far Eirik is from the next gap, how wide it is and how high the far landing sits. For a gap up to 16 pixels wide with a rise of at most 12, it taps Jump for two frames. For a bigger gap it holds the key. The game’s own movement code still has to get his boots onto the stone.

![Slow replay of Eirik jumping a gap with the pilot’s keys and the game’s ground contact flag alongside.](media/last-light-ai-debugging/pilot-hop.webp)

*Jump goes down on frame 138 and comes up on 140. Eirik lands on 156. That’s two frames on the key and quite a few more in the air.*

The first time I tried to repeat a climb after a rebuild, I got a different staircase. The game takes part of its random seed from the raster line, the line the television is drawing when the run starts. Change when the program gets there and you can change the route.

For the picture comparison I fixed the seed, lined up the first step in two copies of C64 READY and sent both machines the keys chosen by the pilot on the first. Otherwise I could have spent the evening optimising the difference between a staircase and a hole.

## Was it the same picture?

The 16 pixels in the title picture came from comparing what the two machines **displayed on the same frame**. I also wanted to compare the screens they were **preparing for the same camera position**. One machine might finish a perfectly good screen a frame earlier.

[See both complete screens on frame 48](media/last-light-ai-debugging/frame-48-pair.webp)

Of 960 prepared screens, 957 matched. One of the clues in the other three was a star under a short stone pier. The original renderer knew that a blank character there belonged to the pier and hid the star. The copier saw a blank.

That gave me a much better question for the AI. What did the old routine know about that blank square that the new one had forgotten?

I kept the old scroller and worked on the cost of drawing a single column. We moved frequently used variables into zero page, the first 256 bytes of memory, checked whether a spark was due before calling the drawing routine and set up a couple of table addresses once per screen.

A column went from **483 cycles to 424**. All 1,464 prepared screens matched over three minutes. On a separate five-minute run, the number of frames with fewer than 500 cycles left fell from 100 to 48.

## How much time is left?

There's a handy little clock in the game. When the main loop finishes its work, it checks whether the next update is due. If it isn’t, it branches back and checks again. Each empty trip round that loop takes seven cycles.

For the scroller graph I counted those trips, multiplied by seven and subtracted the result from 19,656. That gives an estimate of how much of the frame was busy, including time spent in interrupts. For long comparisons I kept Eirik’s power topped up. A high-score screen would make a very economical staircase.

[Compare ten minutes of play with one SID and two SIDs](media/last-light-ai-debugging/cycles-per-frame.png)

To find out where the time went, I replayed the eight busiest frames of a five-minute climb and counted CPU reads by routine. On frame 2,775 the game had seven cycles left. Drawing stair columns accounted for 4,654 reads. Preparing the trail took 771.

On frame 3,152, copying the score panel suddenly cost 2,322 reads. I'd have missed that job if I'd stopped at the first spike.

<details>
<summary>See the three busiest routines in each of the eight frames</summary>
<p><img loading="lazy" src="media/last-light-ai-debugging/busy-frame-replay.webp" alt="Eight profiler readings. The stair routine leads on frames 2,775 and 3,152. Copying the score panel moves into second place on 3,152."></p>
<p>Each bar counts CPU reads. The number at the top right shows spare cycles.</p>
</details>

## Give the video a notebook

A hitch on the stairs feels much the same whether the camera moves too far or the old picture stays up too long. I’d ask the AI to put three things on the same line of the log for each frame.

> Where is the camera? Which screen did the video chip display? Was the next update still waiting?

On a 2,000-frame camera test in version 1.3, the largest vertical step was two pixels. It happened 54 times. The game reported no skipped screen updates.

An earlier hitch had a much better culprit. An enemy waiting up to 800 pixels ahead shared a bookmark in the list of stairs with objects near Eirik. Asking for the height of the floor under each of them sent the code walking back and forth through the list. Giving the enemy its own bookmark saved about 3,700 cycles a frame. Eirik wasn't even walking the distance we were paying for.

The recording tool also writes the time of each bell, district change and lost life alongside the film. That lets me go straight from a suspicious number to the few seconds when it happened.

<video controls preload="metadata" playsinline poster="media/last-light-ai-debugging/clockworks-poster.png" width="768" height="544" aria-label="An earlier Clockworks run with three bells and a fall at a lift">
<source src="media/last-light-ai-debugging/clockworks-bell.mp4" type="video/mp4">
<a href="media/last-light-ai-debugging/clockworks-bell.mp4">Open the Clockworks recording</a>
</video>

*Watch the BELL counter in this earlier build. Bell 13 rings at 3.8 seconds, bell 14 at 7.4 and bell 15 at 10.9. At 13 seconds Eirik runs into an empty lift shaft. Keep a second or two before the fall and you can see why he missed the lift.*

## A bonus looking for an explanation

In an early build of 1.3 the score panel flashed `CLEAN` after a bell. Clean what? Had I picked up every spark, avoided a hit or done both?

There was room for the answer in the top border. The C64 uses all eight sprites to put those words up there.

![The game explains the bonus in gold above the stairs. All sparks, no hits. Clean climb bonus +250.](media/last-light-ai-debugging/clean-hint.png)

*On the first clean climb of a run, the message stays up for three seconds. The player has already banked the points.*

I asked how much time those two lines cost. The first thing the log told me was how long it took to get an explanation.

- **13.68 seconds** · Eirik earns the bonus.
- **26.16 seconds** · The game starts drawing the message.
- **26.56 seconds** · Both lines are finally readable.

I'd given Sunna’s letters and the story first use of the border. By the time the game told me what I’d done right, **12.88 seconds** had gone by. Try remembering which spark you picked up nearly 13 seconds ago.

For the timing comparison I gave both builds the same route seed, `$DB5A`. With both SIDs on, they agreed at all 60 checkpoints over ten minutes. Same 104 bells, same 59 clean climbs, same 130,595 points.

Across the whole run the median time left dropped by just seven cycles. While the game drew and showed the caption, it fell from 3,878 to 3,311. That's **567 fewer cycles to spare**. If I want to put anything else in the border, those are the three seconds I’ll replay first.

![Spare cycles with the old panel and the new caption. The lowest margin with the caption was 301 cycles at 28.4 seconds.](media/last-light-ai-debugging/caption-margin.png)

*Here the graph measures time left between display interrupts. Look for the dips. The yellow dot marks 301 cycles left at 28.40 seconds.*

Both builds skipped one screen update, at exactly **9:45.20**. Three frames earlier Eirik had lost a life. The game was putting him back on safe ground. The caption had been gone for more than nine minutes.

[Inspect the full ten-minute graph and the caption close-up](media/last-light-ai-debugging/clean-climb-cycle-budget.png)

## The morning the counter read zero

At the 42nd bell, the city lights up and Sunna answers her father. If he’s found all seven letters, the sun rises behind the stairs. I wanted to see whether the C64 could get that first bright picture ready in time.

<div data-turbo>
<video controls preload="metadata" playsinline poster="media/last-light-ai-debugging/bell-42.png" width="768" height="544" aria-label="Bell 42 in Last Light 1.3. Eirik clears the Snowy Mountains and the sun rises behind the steps.">
<source src="media/last-light-ai-debugging/bell-42.mp4" type="video/mp4">
<a href="media/last-light-ai-debugging/bell-42.mp4">Watch the sunrise at bell 42</a>
</video>
<p class="caption"><em>Two seconds in, the bell turns the sky blue. Watch the sun disappear behind each step. During the 253 updates with the sky lit, the smallest margin was 105 cycles.</em></p>
</div>

The update that triggered the scene had **zero measured idle cycles**. The sky appeared on the next update. Had we missed a picture?

Zero tells me the counter saw no complete seven-cycle wait. To find out whether the picture stuck, I had to check the game’s separate count of skipped screen updates.

In the six-minute release recording I found 96 intervals with no measured wait in 14,171 intervals of active play. Skipped screen updates in that run? **Zero.**

That’s why I keep both numbers. One tells me where to look. The other tells me whether the game actually held the picture.

## A test for three rows of blue pixels

One of the best instructions I could give Claude was also one of the smallest. Look at the right edge of the city, just above the score panel. Are there any light-blue dashes?

The C64 switches to a wider display for the score. For a couple of lines that exposed a column the city normally hid. At some camera positions the game read past the end of the city tables. They were eight character codes short.

![The sampled rectangle at the right edge of the city and an enlarged view of the clean strip.](media/last-light-ai-debugging/city-test-window.webp)

*The box is 32 pixels wide and three rows high. The [test](https://github.com/mortyeriksen/lastlight-c64/blob/v1.3/investigation/band-edge-check.mjs) checks those 96 pixels in every frame. In the original comparison, 464 of 2,400 frames had blue dashes. After the fix, none did.*

## What happens at bell 100?

All **69 automated checks** passed for [Last Light 1.3](https://github.com/mortyeriksen/lastlight-c64/tree/v1.3). If you’re writing your first one, I’d start with this.

Give Eirik 99 bells, a height of 999 and a score of 99,990 in memory. Let the pilot earn the next bell through play. Then read the characters on the screen. A counter can be perfectly correct in memory and still lose its leading digit on the way to the television.

The panel showed `SCORE:100355`, `BELLS:100` and `HEIGHT:1008`. All three leading digits made it.

The [letter test](https://github.com/mortyeriksen/lastlight-c64/blob/v1.3/investigation/letter-districts-check.mjs) tries each of Sunna’s seven letters as the last one in the set. Finish with 98 lives and you should have 99. Finish with 99 and you should still have 99. I’m happy to let the computer play that one.

For a jump, I still want a turn with the joystick. The pilot can tell me whether Eirik reached the far ledge. It has fairly limited opinions about whether that was a satisfying jump.

<!-- tools -->

<section class="playbox" aria-labelledby="play-h">
<h2 id="play-h">Now play it</h2>
<p>Try stopping at the first raised lift in Clockworks. See how late you can let go of Right and still come to a stop at the edge.</p>
<a class="yt" href="https://www.youtube.com/watch?v=h-qbwiq_CiA" data-yt="h-qbwiq_CiA" target="_blank" rel="noopener"><img src="media/stairway-to-heaven/last-light-video.webp" alt="The Last Light title screen on a Commodore 64" width="1280" height="720"><span class="yt-play" aria-hidden="true"></span><span class="yt-label">Watch Last Light on YouTube</span></a>
<p class="playbox-cta"><a class="itch" href="https://mortyeriksen.itch.io/last-light" target="_blank" rel="noopener">Download free on itch.io ▶</a></p>
</section>
