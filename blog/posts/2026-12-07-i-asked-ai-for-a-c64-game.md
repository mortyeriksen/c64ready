---
title: I asked AI for a C64 game. It gave me a dog who became God.
date: 2026-12-07
new_badge: false
tag: Game design
summary: How a conversation about endless stairs turned into Last Light, a father called Eirik, and a playable HTML and JavaScript prototype.
image: media/stairway-to-heaven/last-light-title.webp
image_alt: The Last Light title artwork, showing the father, his lantern, the stairway, and the distant city.
image_focus: 48% 75%
image_zoom: 1.6
turbo:
  - Stairway to Heaven started as an endless stair climb, and the question "why is he running?" shaped everything else.
  - Of three story pitches, Last Light won. Eirik carries the last ember of daylight up the stairs, and every bell he reaches sends light home to his daughter Sunna.
  - A playable HTML and JavaScript prototype, The Endless Stair, came out of it. Proving it on a real C64 is the work still ahead.
coming:
  - The full game design of Stairway to Heaven
  - The inner workings of Stairway to Heaven
tools:
  - ChatGPT Astra 6.1
---

At one point in this process, a dog called Kevin had swallowed a cosmic tennis ball, become God, and started creating more stairs every time he wagged his tail.

We eventually went in a different direction. But Kevin deserves his moment.

The project started with a fairly straightforward idea: a Commodore 64 game called **Stairway to Heaven**. An endless runner where a character climbs stairs and platforms toward a top he can never reach. Moving platforms. Ninjas. Smooth scrolling. Human-looking animation.

There was plenty to build. There was also a fairly obvious question.

> “The story is important. why is he running?”

That question ended up shaping almost everything else.

## First, make it a bit ridiculous

I asked for three story directions. Then I added:

> “Make some crazy ones too”

The results covered quite a bit of ground.

![The original concept board comparing Last Light, Heaven Is a Scam, and Good Dog God.](media/stairway-to-heaven/three-story-directions.webp)

*The early story exploration. Same basic climbing idea, three very different reasons to keep going.*

**Last Light** was the emotional one. A father carries the last ember of daylight up an impossible stairway. His daughter waits in the dark city below. Every bell he reaches sends light home.

**Heaven Is a Scam** went for celestial workplace comedy. Len, a dead maintenance worker, discovers that Heaven's endless stairs are a power plant exploiting souls. The promised rest is always on a higher floor. He starts opening bells with his wrench to free the people trapped in the machinery. Management sends ninja debt collectors. Naturally.

Then there was **Good Dog God**. Max's dog Kevin accidentally becomes God. Max follows him up the stairs with a leash, but getting closer makes Kevin excited, and the tail-wagging creates even more stairs. Ringing bells helps calm the cosmic chaos. Someone needs to bring this dog home before he fetches Saturn.

The silly ideas were useful. Each gave the endless staircase a cause. Heaven's management keeps extending the building. Kevin keeps extending the universe. The structure of the game starts making sense inside the fiction.

But Last Light was the one I wanted to keep.

> “Go with Last Light — a father keeping morning alive. I like it.”

## Give the next stair a reason to exist

The father is **Eirik**. His daughter is **Sunna**.

When the sun fails, Eirik saves an ember of daylight. He believes that carrying it to Heaven will restore the sun. So he climbs, while Sunna waits at their window.

The first bell sends a pulse of light down into the city. Her window lights up. The player gets a small, visible answer to the question: *Is this helping?*

Later, Eirik learns there is no final landing. The stairs keep growing, and the bells are what sustain the light below. He keeps climbing because another bell means another morning for Sunna.

That gave the endless format something to work with. A run can end without reaching the summit, but the bells along the way still matter.

![The Last Light title artwork, showing the father, his lantern, the stairway, and the distant city.](media/stairway-to-heaven/last-light-title.webp)

*The title concept established the mood early: a small human figure carrying warm light through a very large, cold world.*

The story also suggested practical visual details: a lantern secured at the belt, a scarf that makes the runner easy to recognize, bell chains carrying light downward, and one window that matters more than the rest.

There was no need to explain all of that in a wall of text before playing. The opening became a short, roughly eight-second sequence: the sun goes out, the ember survives, Sunna stays at the window, and Eirik starts climbing.

## Then we had to make something move

The next step was an HTML version with three gameplay directions.

I had to clarify that these were meant to be **gameplay** directions. Three different ways of moving through the same story, rather than another set of story pitches.

The first studies explored flowing stairs with automatic turns, faster switchbacks with manual reversals, and more deliberate crossings between moving platforms.

Then I asked for another one:

> “Make one more that is just from the side and never ending stairs, not back and forth like the two first ones”

That became **The Endless Stair**. The character runs to the right and the world scrolls along with him. No repeated turnarounds at the sides of the screen.

Here is the prototype in motion:

<video controls preload="metadata" playsinline poster="media/stairway-to-heaven/prototype-poster.webp" width="960">
  <source src="media/stairway-to-heaven/endless-stair-prototype.mp4" type="video/mp4">
  <a href="media/stairway-to-heaven/endless-stair-prototype.mp4">Watch or download the prototype video.</a>
</video>

[Watch or download the prototype video](media/stairway-to-heaven/endless-stair-prototype.mp4)

*A scripted run of the prototype's actual JavaScript game logic and Canvas renderer. The audio is rendered from its three-voice sequencer's note events. This is prototype footage, not an animation of the concept artwork.*

The implementation is worth spelling out: **this prototype was built with HTML and JavaScript**. HTML supplies the page, Canvas, and controls. JavaScript handles movement, collisions, the camera, enemies, and input. Canvas draws the graphics, and Web Audio generates the browser game's music and effects.

It is a way to explore a C64 game before building the native version. It uses a restrained palette, chunky pixels, a simulated sprite budget, and PAL/NTSC-style timing options. Proving that the same game runs within real C64 memory and raster timing is still separate work.

The prototype is also a single HTML file with its image and scripts embedded. [Play the standalone game](media/stairway-to-heaven/endless-stair.html) right here in your browser. That copy uses Eirik and Sunna's updated names.

## The stairs needed to be more like stairs

A continuous diagonal climb was a useful starting point. It also needed more variety.

So the route became a mixture of broad stair flights, flat landings, terraces, broken bridges, raised platforms, and moving crossings. Some sections keep the original long-stair rhythm. Others ask the player to pause, read the next surface, and commit to a jump.

That led to changes beneath the graphics too. The steps needed physical treads. Landing on a step edge had to work properly. And the camera couldn't follow a jump's peak so aggressively that a perfectly good flat landing disappeared into the lower danger zone.

Those are the kinds of details a story pitch won't tell you. Getting something moving makes the next questions much more specific.

## I changed my mind about dying

Early on, I wanted one life and an immediate end when the player got hit. Make it hard.

Later, I wanted room to recover from a mistake.

The revised version starts Eirik with **100 power**. Hazards drain it. Hits give him a brief period of protection so touching the same enemy doesn't remove everything in a few frames. Bells restore a little power. Empty power or a fatal fall still ends the attempt.

I also wanted the ninjas to be something you could fight.

A sword pickup near the start equips Eirik with the Dawnblade. After that, a timed attack can defeat a ninja in front of him. Keyboard players use X. A single-button joystick can use down plus fire.

The game still has one attempt and a quick retry. It now gives the player a few more decisions within that attempt.

## “Lifelike” needed to mean something concrete

> “Also, character movement will be life like.”

That's a useful ambition. It also leaves a lot unspecified.

For this prototype, it became a set of visible goals: planted feet, higher knee lifts on stairs, arms moving against the legs, a slight lean into the climb, and knees bending on landing. The stride follows distance travelled rather than just cycling because time passed. Rising and falling have different poses. Standing still doesn't mean running on the spot.

The current movement uses a 12-frame stride. Jumping responds immediately; a nice-looking anticipation pose must never make the controls wait.

There are automated checks for route traversal, damage, combat, and animation bounds. Those help catch mistakes. They don't replace watching the movement and playing it with real controls.

Music and feedback belong in the same conversation. The original request was for effects and music that make you want to keep running. Foot taps, jump sounds, landing puffs, pickup notes, sword impacts, and bells all need to make the action feel connected. The browser prototype provides a starting point for that with an original three-voice score and synthesized effects.

## Three looks, one game

Once the side-view route had become the focus, I asked for three graphics sketches.

These were different looks for the same game, rather than three more game modes.

![Gothic Dawn graphics sketch with cold stone, blue darkness, and warm light.](media/stairway-to-heaven/gothic-dawn.webp)

**Gothic Dawn** stays closest to the title image: cold rooftops and stone, with amber light doing a lot of the emotional work.

![Skybound Ruins graphics sketch with floating platforms, pale columns, and lavender skies.](media/stairway-to-heaven/skybound-ruins.webp)

**Skybound Ruins** makes the ascent more dreamlike, with floating structures, pale ruins, and more open space around the platforms.

![Clockwork Night graphics sketch with brick galleries, chains, and bell machinery.](media/stairway-to-heaven/clockwork-night.webp)

**Clockwork Night** leans into the bell-tower machinery: iron, brick, chains, gears, and pendulums.

These are art-direction sketches. They still need to become tiles and sprites that obey the real hardware limits. The final look is open.

The gameplay choice became much less open:

> “remove everything but endless stair”

The other modes and their shortcuts were removed. The page became a focused game rather than a menu of experiments.

## What the back-and-forth actually did

The useful part of this process was being able to ask for alternatives, look at something concrete, and then change the brief.

“Why is he running?” changed the story. “Just from the side” changed the camera and route. “More like stairs, platforms” changed the geometry. Adding power and a weapon changed what a mistake meant. Removing the other modes made the scope much clearer.

The crazy ideas helped open things up. The prototype helped narrow them down.

By the end, there was a playable HTML file, a detailed Markdown specification, artwork, and a much clearer game to pursue. There was also still plenty left to prove, particularly on an actual C64.

Kevin can keep his cosmic tennis ball. Eirik has bells to reach, and Sunna is waiting for the light.

<!-- tools -->

<section class="playbox" aria-labelledby="play-h">
<h2 id="play-h">Now play it</h2>
<p>And here is where all of this ended up: <b>Stairway to Heaven: Last Light</b>, running on a Commodore 64.</p>
<a class="yt" href="https://www.youtube.com/watch?v=h-qbwiq_CiA" data-yt="h-qbwiq_CiA" target="_blank" rel="noopener"><img src="media/stairway-to-heaven/last-light-video.webp" alt="The Stairway to Heaven: Last Light title screen on a Commodore 64" width="1280" height="720"><span class="yt-play" aria-hidden="true"></span><span class="yt-label">Watch Last Light on YouTube</span></a>
<p class="playbox-cta"><a class="itch" href="https://mortyeriksen.itch.io/last-light" target="_blank" rel="noopener">Download free on itch.io ▶</a></p>
</section>
