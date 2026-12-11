---
title: Eight sprites and a staircase full of trouble. How Last Light works.
date: 2026-12-11
tag: Under the hood
summary: A frame-by-frame look at ten effects in the C64 game Last Light, from the title escaping its borders to the sound of two SIDs playing one melody.
image: media/last-light-inner-workings/sprite-reuse-cover.webp
image_alt: Eirik on a lift between two platforms. From top to bottom the platforms use sprites 6, 7 and 6. A pink line marks raster line 150, where sprite 6 is reassigned.
image_focus: 41% bottom
turbo:
  - Three lift platforms share two hardware sprites. At raster line 150 the game gives sprite 6 its second job, drawing the lowest platform.
  - Two screens take turns drawing the eight-way climb. The near roofs scroll at half the camera speed, the distant roofs at a quarter, and the stars stay put.
  - A bell can change the tune at a four-bar boundary. With two SID chips, the right channel doubles the lead about 40 milliseconds later. Listen for it in the full recording below.
tools:
  - Claude Code Opus 5.5
  - ACME cross-assembler
  - C64 READY.
---

There's a frame of *Last Light* with three lift platforms on screen. The game has set aside two sprites to draw them. The cover labels each platform with the number from the game's sprite queue. Read them from top to bottom and you get **6, 7, 6**.

The trick is in those words *top to bottom*. The Commodore 64's video chip, the VIC-II, takes time to draw a picture. By the time it reaches the third platform, the first one is already on the television. Sprite 6 is available for work again.

[The previous post](last-light-game-design) covered what happens when you step off one of those lifts. This time we're following the picture, from the title screen through a run, with a detour into the sound chips. The screenshots come from the game. The added outlines, readouts and slowed-down replays show what the hardware was doing.

## 1. How the title gets into the border

Look at the blue roofs along the bottom and the moonlit artwork at the right edge. The thin rectangle marks the C64's usual 320 × 200 picture. Some of the best bits of the title are outside it.

![The Last Light title screen with a rectangle marking the normal 320 by 200 display.](media/last-light-inner-workings/title-borders-still.webp)

The middle of the title is a bitmap. To continue the picture sideways, the title routine switches the VIC-II's screen-width setting at a particular point on each line. The chip misses the point where it would normally close the side border. A change to the row setting opens the vertical border, and expanded multicolour sprites supply the pieces of artwork around the edges. Opening a border gets you the space. Somebody still has to draw a roof in it.

![The same title with the border art masked, then revealed around the central bitmap.](media/last-light-inner-workings/title-borders.webp)

*The mask in the first view is added for comparison. Watch how much of the title returns outside the outline.*

## 2. Sunna's window slides into place

After the title, the opening story shows the city going dark. Its second picture is Sunna at her window. It's quite a lot of artwork to move every frame, especially to achieve something as modest as a gentle stop.

![Sunna drawing on the glass with both lines of the opening story below her.](media/last-light-inner-workings/story-slide-still.webp)

The intro uses an old demo effect called **flexible line distance**, or FLD. The VIC-II checks its vertical scroll setting to decide when to fetch a row of screen data. For a few lines the game keeps changing that setting just before the row would start. When it finally allows the fetch, the whole picture begins farther down the screen.

Start with a long delay, then shorten it from frame to frame and Sunna's window rises. Make the last changes small and it settles gently. The sunset fills the exposed lines. Once the picture lands, the two lines of text get their own entrance, one from each side.

![Sunset stripes give way to Sunna's rising window, followed by the two sliding captions.](media/last-light-inner-workings/story-slide.webp)

*Follow the top edge of the window. The artwork stays in memory while the game changes the line where the VIC-II starts drawing it.*

## 3. How the staircase scrolls eight ways

Running across a landing moves the view sideways. Riding a lift can move it straight up. Climbing a flight moves it on both axes at once. The two fine-scroll settings, horizontal in `$D016` and vertical in `$D011`, let the camera take any of the four diagonals as easily as left, right, up or down.

The catch is that each setting has only eight positions. Getting from pixel six to pixel seven is cheap. Getting from seven into the next character cell requires a new view of the stair. Down below, the two little screens show where that view comes from.

![A gameplay capture above monochrome views of the front and hidden screen matrices, with horizontal and vertical offsets.](media/last-light-inner-workings/eight-way-scroll-still.webp)

While one screen is on display, the game normally paints ten of the other screen's forty columns per frame. At the cell boundary the two exchange jobs. A lift makes a good test. Eirik can ride straight up without moving sideways at all, so the scroller has to prepare the next row in the lift's direction before the camera needs it.

There's one awkward piece of hardware left. Both screens share the same colour RAM. Most of the stair is masonry, so the game can leave that colour in place and keep a short list of exceptions, such as a glowing tread or a spark. It commits those colours in the border, out of sight.

![Slowed capture of a diagonal climb with live fine-scroll offsets, column progress and the two screens exchanging roles.](media/last-light-inner-workings/eight-way-scroll.webp)

*Watch the “front” label trade places. The monochrome views expose the character shapes in the two screen buffers. Eirik and the fixed score panel belong to other parts of the picture.*

## 4. Pick a star and watch the roofs go by

At the bottom of the playfield, pick a distant spire and a nearby chimney. Run right. The chimney gains on the spire, while the score underneath stays perfectly still. The entire city fits into four character rows.

![Eirik climbing above two overlapping rows of rooftops and the fixed score panel.](media/last-light-inner-workings/parallax-still.webp)

A raster interrupt lets the game change video settings when the chip reaches a particular line. At the distant rooftops it selects a horizontal scroll position that advances at a quarter of the camera speed. At the near roofs it switches to half speed. A little farther down, the score panel gets its own settings and stays put.

The star takes a different trick. It shares the scrolling playfield with the stairs, where the fine scroll would drag it along by as much as seven pixels. The game moves the lit pixel inside the star's character shape the other way. All that bookkeeping to get one dot to sit still.

![Three strips from the same run isolate a fixed star and two roof layers moving across a reference line at different speeds.](media/last-light-inner-workings/parallax.webp)

*The ring marks a star. Use the vertical line to compare how much roof passes in the two strips below.*

## 5. Which sprite gets the lift?

Here are the three platforms from the start of the post. This capture comes from a test route that deliberately puts lifts close together. The numbers beside the platforms come from the game's actual sprite queue.

![Three platforms in a lift-chain test frame labelled sprite 6, sprite 7 and sprite 6 from top to bottom.](media/last-light-inner-workings/sprite-reuse-still.webp)

First the game sorts the platforms by height. It assigns the top two to sprites 6 and 7. For a third, it looks back at which sprite finished higher up and checks the distance. A platform sprite occupies 21 raster lines. The game schedules the next setup 16 lines before it’s needed. That puts the minimum distance between the two sprite tops at 37 lines.

In this frame the interrupt at raster line 150 gives sprite 6 its new coordinates. The lower sprite starts at line 166. By then the chip has finished drawing the upper one. Bells, pickups and effects have arrangements of their own, so the whole frame can contain up to fifteen objects on a machine with eight hardware sprites. Height matters as much as the count. Put everything at the same height and the trick runs out of road.

![An annotated scan sweeps down the captured frame and marks line 150, where sprite 6 is reassigned to the lowest platform.](media/last-light-inner-workings/sprite-reuse.webp)

*One frozen game frame. The pink line is an explanatory overlay slowed down enough to follow the handover.*

## 6. Eirik can swing a sword and keep his footing

Take a sword stroke halfway up a flight. Eirik's arm needs to draw back, strike and recover. His front foot is already on a step. Starting his whole animation over at that point would give him quite a distinctive limp.

![Eirik with the Dawnblade extended while climbing a stair flight.](media/last-light-inner-workings/sword-stride-still.webp)

The upper body and legs have separate sprite poses. The distance Eirik travels advances the leg animation, with twelve poses for an ordinary run and another twelve with higher knees for stairs. A sword stroke can replace the upper pose while the legs carry on through the stride. The blade itself follows the stroke.

The pose numbers make it easy to see. In this capture the upper body holds pose 41 while the legs advance from 17 to 18. A few frames later the blade is recovering and the legs are still climbing.

![A magnified sixteen-frame sword stroke with the actual upper-body and leg pose numbers beside Eirik.](media/last-light-inner-workings/sword-stride.webp)

*One stroke in slow motion. Watch his leading foot while the upper pose number holds.*

## 7. Three characters' worth of bad weather

In Storm Galleries a gust pushes Eirik back. The first time it happens, the player needs a pretty good clue that the joystick is still working. Eirik leans into the gust and the rain blows nearly sideways.

![Eirik in Storm Galleries with rain streaking across the night sky.](media/last-light-inner-workings/weather-still.webp)

The rain occupies the cells that held stars in the earlier districts. Three character shapes do the work. The game copies a prepared rain pattern into one of them each frame, and every place that uses that character changes together. A gust selects a set of longer, flatter strokes. That gives the wind a direction you can read while you're busy lining up a jump.

Up in the Snowy Mountains the game calls the same routine with the calm patterns and white flakes. Look past the white stair lips and the snowy peaks. Down at the level of eight pixels, you've seen this weather before.

![Storm Galleries rain and Snowy Mountains snow moving side by side in two cropped gameplay recordings.](media/last-light-inner-workings/weather.webp)

*Two districts in motion. The storm can switch to its gust patterns. The snow keeps the calm pattern.*

## 8. Where the light goes when you ring a great bell

The best place to look when a great bell rings is well below Eirik. Watch the windows first. They flash together. Then a strip of light travels across the roofs in both directions. Those are two different operations.

![A great bell rings above the city at the transition from Clockworks to Storm Galleries.](media/last-light-inner-workings/city-light-still.webp)

The windows share a colour register. One write can turn all the lit windows white. For the travelling wave, the game finds the bell's column and steps outward one character column per frame on each side. White leads, yellow follows two frames behind, then red, then the district colour. It only needs a list of the columns changing on this frame.

There's a nice place to do the writing, too. Once the raster reaches the score panel, it has already drawn the city. The interrupt can recolour those four rows then. By the time the television comes back around, the next stage of the wave is waiting.

![A slowed great-bell recording with the city band repeated at higher magnification so the white, yellow and red fronts are visible.](media/last-light-inner-workings/city-light.webp)

*The strip at the bottom enlarges the same frame. Start at the bell and follow the two bright edges apart.*

## 9. The tune knows you reached the bell

A bell can ask the SID tune to move on. Let every bell restart the best bit and you'd spend a great deal of the game listening to the first few bars of the best bit. The score has eighty bars and twelve sections. I wanted to hear the rest of it too.

![The game beside the music driver's bar counter and a bell request waiting during bar 27.](media/last-light-inner-workings/music-phrase-still.webp)

The game leaves a request for the music driver. Every four bars the driver checks where it is in the arrangement. A difficult stretch can take a breakdown into a build. A waiting bell can take the tune past a build and into the next theme. Those choices go forward, and only particular phrases allow them.

You can catch a real decision in the loop below. A bell request appears during bar 25. The tune plays on through bar 27. At the boundary, the request clears and the counter reads **32**. Bars 28 to 31 were the build. You can also change what happens *inside* a bar. Get Eirik into his stride during a groove and the drummer puts a snare on beats two and four.

![Live gameplay with the queued bell, four beat markers and the score jumping forward from bar 27 to bar 32 at the phrase boundary.](media/last-light-inner-workings/music-phrase.webp)

*The bar numbers are the music driver's own, counting from zero. Watch the request first, then the counter.*

## 10. Is there really a second SID in there?

The SID is the C64's three-voice sound chip. On a machine fitted with a second one, press F1 during a run. The caption switches between six-voice music and music with sound effects. Before it can offer either arrangement, the game has to answer a surprisingly fiddly question. Does the second address actually lead to a second chip?

![A dual-SID gameplay capture with the first and second sound chips both assigned to music.](media/last-light-inner-workings/dual-sid-still.webp)

Some addresses mirror the first SID. The game checks four possible addresses. At each one it freezes oscillator 3 first as a sawtooth, then as a pulse, and looks for zero followed by 255. It sets the first chip to the opposite waveform each time, so a mirror gives itself away. Finally it releases the oscillator at the candidate address and checks that the readback changes while the first chip stays frozen.

With two chips, both sides play the same drums. The right-hand bass is tuned a hair sharp. On the lead, the right channel plays the line in a different waveform two PAL frames later, about 40 milliseconds. Try listening on headphones when the lead comes in on the [full recording below](#six-voice-score).

![A run with F1 switching the second SID between stereo doubling and sound effects while the first SID keeps playing music.](media/last-light-inner-workings/dual-sid.webp)

*Follow SID 2 through the switch. The first chip keeps the tune going while the second picks up footsteps and impacts, then goes back to doubling the music.*

If you play another run, try watching one lift all the way up. The scroller is getting the next row ready, the rooftops have their own idea of how fast you're moving, and the platform under your feet might already have drawn something else higher up. From Eirik's point of view, it's just as well a lift looks like a lift.

<!-- tools -->

<h2 id="six-voice-score">Hear the full six-voice score</h2>

I left Eirik standing on the Rooftops so you can hear all 80 bars in order. After 2 minutes and 34 seconds the game loops back to bar eight. That's where this recording ends.

<audio controls preload="metadata" aria-label="Last Light, full six-voice score in stereo" src="/blog/media/last-light-inner-workings/last-light-six-voice.mp3"></audio>

[Open the full stereo MP3](/blog/media/last-light-inner-workings/last-light-six-voice.mp3)

<section class="playbox" aria-labelledby="play-h">
<h2 id="play-h">Now play it</h2>
<p>Try the climb on a PAL Commodore 64 or in an emulator. Keep an eye on the city when you ring the first great bell.</p>
<a class="yt" href="https://www.youtube.com/watch?v=h-qbwiq_CiA" data-yt="h-qbwiq_CiA" target="_blank" rel="noopener"><img src="media/stairway-to-heaven/last-light-video.webp" alt="Stairway to Heaven: Last Light running on a Commodore 64" width="1280" height="720"><span class="yt-play" aria-hidden="true"></span><span class="yt-label">Watch Last Light on YouTube</span></a>
<p class="playbox-cta"><a class="itch" href="https://mortyeriksen.itch.io/last-light" target="_blank" rel="noopener">Download free on itch.io ▶</a></p>
</section>
