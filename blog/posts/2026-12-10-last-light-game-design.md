---
title: I made an endless runner. Then I had to let him stop.
date: 2026-12-10
new_badge: false
tag: Game design
summary: Inside the design of Last Light on the C64, from the first few jumps to the bells, lifts and score bonuses that shape a run.
image: media/last-light-game-design/sunna-at-the-window.png
image_alt: Sunna draws a sun on the windowpane in the opening scene of Last Light.
turbo:
  - You start with one life and a lantern. Climb for points, spend five power to flare the lantern and stun a guard, then pick up the Dawnblade at the fifth bell.
  - Run across 32 treads and the lit steps behind Eirik fade more slowly. He runs about 8% faster, and waiting for a lift keeps the streak. Pressing left or taking a hit ends it.
  - Bells restore power and send light home to Sunna. Every sixth wave ends at a great bell that opens the next district. After seven districts, the climb loops back to Rooftops and gets harder.
tools:
  - Claude Code Opus 5.5
  - ACME cross-assembler
  - C64 READY.
---

*Last Light* is a side-scrolling platform game for the Commodore 64. You start on the rooftops with one life, 100 power and a lantern. The aim is to climb as high as you can and put three initials in the top ten. The game builds a new route each run, so knowing how far Eirik can jump is rather more useful than remembering where you jumped last time.

The first few flights give you the shape of the game. Run up the steps, jump a gap, pick up a spark and reach the bell on the next landing. Height earns points. Sparks earn points and a little power. The bell pays more of both and sends light back to Eirik's daughter Sunna. Every sixth wave ends at a tower. Ring its great bell and the next district brings something new to deal with. There are seven districts, then the climb starts round again, harder.

![Eirik picks up a spark on a landing, with the bell ahead and the score panel below.](media/last-light-game-design/spark.png)

*The spark is worth 25 points. The bell a few steps ahead is worth 250. Along the bottom you can see your score, height, bell count, power and lives.*

Enemy hits cost power. An empty power bar or a long fall costs a life. The early towers give you a spare, which changes the stakes considerably. Lose your last life and the run ends at the high-score table. There's no time limit. You can stand at the edge of a gap and size it up for as long as you like.

In the [browser prototype](i-asked-ai-for-a-c64-game), Eirik ran right by himself. You held the brake to stop him. On the C64 you push the stick to run and let it go to stop. That difference starts to matter at the first lift.

## How much jump do you need?

Push right and Eirik takes a moment to get up to speed. Pull left and he brakes before he turns. Tap up for a hop onto a ledge, hold it for a full jump across a gap. Down crouches under a thrown ring. That leaves the joystick's one Fire button free for the lantern and, later, the sword.

The little allowance I like is at the lip of a step. Eirik can have a foot in the air and still get his jump if you were a fraction late. Press a fraction early, just before he lands, and he remembers that too. It makes for an odd pair of requirements for the same two boots. They should look heavy on the stairs and feel quick on the stick.

## One bell's worth of stairs

Each wave has a quiet flight, a harder stretch and a bell landing. The quiet flight gives you room to get up to speed and see the problem coming. What you do with that speed depends on what's holding the next few steps up.

Take a crumbling bridge. The first cracked slab shakes under Eirik's foot. Keep running and he's already on the second by the time the first gives way. A lift asks for the opposite decision. Wait for it to come down, step aboard, and let it do the climbing. If the platform is still up, stepping into the empty shaft costs you a life.

![Eirik waits at a shaft, rides the lifts and steps onto the bell landing in Clockworks.](media/last-light-game-design/lift-ride.webp)

*Watch his feet. He only has to walk when the platform draws level with the ledge.*

An earlier version had darkness rising from below while you stood there. Between that and a lift that hadn't arrived yet, the game had rather strong opinions about two incompatible things. The darkness went. In the finished game you can wait for the lift, and stopping keeps the stride you've earned. Turning back or getting hit still breaks it. If you're chasing a score, there's a separate incentive to hurry. Reach the next bell within six seconds and you build a chain.

## How do you tell when he's in stride?

Watch the steps just behind Eirik. Run across 32 ordinary treads without pressing left or taking a hit and the lit edges take twice as long to fade. The lantern flame in his hand gets a few extra pixels of glow. It's a small change, easy to miss while you're lining up a jump.

![Two enlarged gameplay captures compare the small lantern flame during a normal run on the left with the wider glow in stride on the right.](media/last-light-game-design/stride-comparison.png)

*Same lantern, enlarged from two frames of play. Look by Eirik's hand. An oil flask can give you the bigger glow too, so the trail behind him is the better clue.*

In stride he runs about 8% faster, and every fourth new tread gives him one power back. If the music is playing its groove, listen for a snare on beats two and four. To try it for yourself, let go on a safe landing. The streak holds while you wait. Press left and you'll see the shorter trail again when you set off. Picking up wind boots puts you straight back into stride.

![Trapdoor panels flash red in the landing ahead of Eirik.](media/last-light-game-design/trapdoor.png)

*The red flash is the warning. A closed hatch will carry Eirik, but once it opens he has to jump.*

The music has a job up ahead, too. Those trapdoors open on the beat. The tune can build through a hard stretch. Ring a bell and it can shift back into the groove at the next four-bar boundary. There's a [frame-by-frame example in the next post](last-light-inner-workings).

## That lantern is doing a lot of work

There's a hooded Prowler on the early landings. You can jump over him. You can also press Fire and spend five power to flare the lantern. He freezes just long enough for you to get past. Early on, the thing you're carrying for Sunna is also the thing that can get you out of trouble. Using it costs a little of what you're trying to keep.

![Eirik's lantern flares white beside a Shadowblade.](media/last-light-game-design/flare.png)

*Five power buys a moment to get past with both feet on the stairs.*

The Dawnblade waits on the fifth bell's landing. Pick it up and the same Fire button swings the sword. The first tower gives you someone to try it on. A Bell Warden guards the great bell and takes two strokes. Jumping over him still works, which is worth remembering if that first stroke went poorly.

## Let some of the light go the other way

A bell is worth 250 points and gives Eirik some power back. Take every spark in the hard stretch and get through it untouched by the Order, and the bell pays double. The score floats up. The light goes down the treads you've just climbed. At a story bell, Sunna's window lights up.

![Sunna's window appears above a story bell as Eirik reaches it.](media/last-light-game-design/bell.png)

*The first story bell puts Sunna's lit window above the stairs while the climb carries on.*

![Eirik climbs past a Bell Warden and rings the great bell. The brown Clockworks stairs turn blue as he enters Storm Galleries.](media/last-light-game-design/great-bell.webp)

*Watch the city below the Warden. The bell sends light through the windows, the district colours change and the lives counter goes up by one.*

That extra life buys another try at the obstacle that got you. Eirik comes back on safe ground at or just before the fall. There's a short pause and room for a run-up, so you can actually try a different jump.

## What changes after the rooftops?

Rooftops gives way to Cloisters and then Clockworks, where you meet those lifts. In Storm Galleries the rain blows sideways as a gust pushes against Eirik. Jump and you keep your forward speed through it. Higher up, Cloudtops gives you a whole staircase of cloud. By Star Ruins, the crooked city roofs below have given way to mountains. In the seventh district there's snow on the steps.

![Snow falls on white steps above a moonlit mountain range in the seventh district.](media/last-light-game-design/snowy-mountains.png)

*The Snowy Mountains, six districts on from the rooftops. By this point lifts, broken flights and moving crossings can all turn up in the same district.*

Sunna has a letter hidden on a quiet landing in each district. They're worth a thousand points apiece, and finding all seven in one session earns a life. It's worth checking those quiet landings even on a run where you're well short of your best height.

![A letter from Sunna appears in the top border while Eirik climbs.](media/last-light-game-design/play.png)

*Sunna gets two lines above the playfield. You can read them with the climb still going underneath.*

After the snow you're back in Rooftops, with tougher combinations and fewer extra lives from the towers. On the high-score screen it's points that count. Two players can reach the same bell with quite different scores. One got there in one piece. The other took every spark, ducked a ring and just squeezed in a bell chain. Both are perfectly good reasons to press Fire again.

![The game-over screen shows the Order's portrait and the top ten scores and initials.](media/last-light-game-design/highscore.png)

*Three initials if you make the table. Fire to climb again.*

<!-- tools -->

<section class="playbox" aria-labelledby="play-h">
<h2 id="play-h">Now play it</h2>
<p>On the way to the fifth bell in <b>Stairway to Heaven: Last Light</b>, try jumping one guard and using the lantern flare on the next. Which leaves you in better shape for the tower?</p>
<a class="yt" href="https://www.youtube.com/watch?v=h-qbwiq_CiA" data-yt="h-qbwiq_CiA" target="_blank" rel="noopener"><img src="media/stairway-to-heaven/last-light-video.webp" alt="The Last Light title screen on a Commodore 64" width="1280" height="720"><span class="yt-play" aria-hidden="true"></span><span class="yt-label">Watch Last Light on YouTube</span></a>
<p class="playbox-cta"><a class="itch" href="https://mortyeriksen.itch.io/last-light" target="_blank" rel="noopener">Download free on itch.io ▶</a></p>
</section>
