# Handoff: Echo Hollow

`content/stages/echo-hollow/`, order 41, blocks orchid (`#d872ff`), track "What the Dark Says Back" (86 BPM, four beats to the bar, C phrygian). **Finished as code** (24 December 2026, second pass): every state has been looked at on both backends, at 16:9, Low, Ultra and with reduced motion; its own tests, `slots.json` and `assets.json` are written. Left for the test phase: the real game with its track, GPU time, thumbnail, models.

**Checks** (`node scripts/check-world.ts echo-hollow`, run after the last edit): tests ok (10 files, 140 tests), types ok, lint ok. The viewer prints no error and no warning.

`stage.json` was written by hand and is the source; there is no generator. What is the same for every world is in [making-a-world.md](making-a-world.md). One helper: `node docs/handoff/echo-hollow/places.mjs` tells whether a place in this cave can be seen and is free (how to use it is at the top of the file).

## The direction it was given

A vast cave in complete darkness, seen only by its echoes. Every sound the player makes sends a wavefront through the dark; where it touches rock, the cave appears as thousands of points, coloured by how far away they are, and fades to a faint memory. The board plays the cave like a bat.

- **The cave:** one real, deep place that opens left, right and far behind the board: a high ceiling, columns, curtains of flowstone, galleries that lead off, a lake that mirrors the points. A distance field, surveyed by rays from the player's eye, in rows like a laser scan. Near rose and orchid, then violet, then deep blue, a trace of warm on edges that face the player.
- **Echoes:** a thin bright shell at a finite speed, a softer afterglow of several seconds, a weaker second echo from the far walls. *Near rock answers first and the far galleries last: that delay is the beauty of it.*
- **Night:** black, with memory only, and a drip far away. **Through the run** glow-worms fill the ceiling, like a sky being born underground (the light, not the animal). **Day:** the whole ceiling shines, the lake mirrors it, the cave is softly visible all the time and echoes still run through it. Never bright behind the board.
- **By itself:** drips at irregular times, slow mist, a bat now and then with tiny echoes of its own.
- **Answers:** a landing small and low on its side; a clear large, further with more lines; a QUAD the whole cavern from near to far over eight to ten seconds, and a stream of bats out of a gallery and round the board on both sides. Never a flash.
- **Dangers it named:** a cloud of random points in place of a cave (edges, columns, rows of stalactites and depth must read), and too much darkness for too long.

All of that is built. **Not built yet, in the words of the direction:**

- *"Large crystal clusters, an explorer's lantern and small boat on the lake, blind cave fish, photogrammetry scans of stalagmites and flowstone."* The component they need exists (`echoFigures`); what each one is and where it goes is under "Places for models".
- Tests: all written.

One limit is missed: loading takes about 1.5 s of CPU where 1.2 s was asked. All of it runs in slices of 45 ms, so the page never stands still.

## What the player sees

- **Always.** Water seeps out of the roof and runs down columns and curtains in beads of light, one thread here and one there; it runs for a while and dries up again. Every ten seconds or so something in the deep answers by itself.
- **Night.** Black. Outlines, ridges and the steps of the banks glimmer in rose near by and in violet and blue further off; the round mouth of the right gallery stands in faint blue. One small colony of glow-worms just right of the board, with its image in the lake. About every four seconds a drop falls from a stalactite, leaves small rings, and its echo shows a few metres of rock around it.
- **Through the run.** The near rock comes up first, then the depth (full light at progress 0.6). 34 colonies settle the roof, the far ones first: 6 % of their lights at progress 0.3, about 30 % at 0.5, half at 0.6, all at 0.9.
- **Day.** The roof shines blue-green, with threads of beads under the nearer lights. The lake mirrors it in broken bands. The columns stand in rows of points, rose, then violet, then blue, and a faint blue haze lies along the waterline. In the menus the middle comes up as well, because no board stands there.
- **Lock.** A small pulse from low on the side of the landing, 34 units far and up to 46 after a long hard drop: the near bank on that side lights up from the water upwards and fades in about three seconds. Pieces in the middle columns take turns between the sides. A hard drop also leaves rings on the lake.
- **Clear.** A large pulse from the lower half of the board: one line is heard 110 units far (the columns), two 160 (the posts before the galleries), three 230 (the far walls). It comes back from there, fainter.
- **QUAD.** The light runs from the near bank (after 1 s) through columns, roof and posts to the far galleries (after more than 8 s), with an afterglow of 6.5 s. After 4.2 s it reaches the mouth of a gallery and 240 bats pour out, part at once and go by on both sides of the board, golden, mirrored in the lake, from about 5 to 14 s. The galleries take turns: the first QUAD empties the left one, the second the right one. A QUAD while they fly sends a second wave after the first.
- **By itself.** Drips, mist, a single bat every 6 to 13 s whose calls light crumbs of rock along its way, and calls out of the deep: from a gallery on some phrases of the music, from far behind the board at its drops.
- **Danger.** The light that stays reaches less far, and landings and clears are heard a little less far.
- **Comfort settings.** Reduced motion: water, swaying threads and drifting mist at 30 %, 40 % of the bats in the stream, single ones slower. World events "calm": half the drips and half the stream; "none": no drips and no bats. Effects turned down and flashes reduced soften the echoes, never below what one needs to see the cave (`answering` in `echo.ts`).

## What is in the folder

| Layer (in this order) | Type and file | Dots at High | Draw calls |
|---|---|---|---|
| `cave` | `echoCave`, `rock.ts` | 101,850, of which 19,200 are reflections | 1 |
| `lake` | `echoLake`, `lake.ts` | 6,400 glints and about 2,100 for rings, drops and splashes | 1 |
| `mist` | `echoMist`, `mist.ts` | 6,400 fine points and 1,800 wide wisps | 1 |
| `glowworms` | `echoGlowworms`, `worms.ts` | 11,360 (2,700 lights, the rest beads and reflections) | 1 |
| `bats` | `echoBats`, `bats.ts` | 23,000 for the stream, 1,270 for four single bats | 1 |
| none yet | `echoFigures`, `figures.ts` | for the models | 2 for each kind |

About 154,400 dots and 5 draw calls of its own; 34 with the board.

**Pure TypeScript, without shaders:**

- `field.ts`: the cave as a distance field: halls, galleries, columns, banks, stalactites along the joints of the roof, stalagmites, draperies, the skin of folds and tiers. `air` (distance to the rock), `floor`, `roof`, `look` (a line of sight, through the mirror of the lake).
- `scan.ts`: the survey: where the points are, with their rows, outlines, ridges and shores.
- `sight.ts`: a map of 256 × 112 distances made from the survey, so that bats pass behind columns.
- `echo.ts`: how a pulse lights rock, the ring of sixteen pulses, what a landing and a clear send out.
- `seep.ts`: the water that runs down the rock: threads, beads, spells.
- `drips.ts`: which stalactites drip (only those the player can see), when, and how a drop falls.
- `colony.ts`: the colonies of glow-worms, their threads and images, their growth through the run.
- `flight.ts`: the lanes of the stream, six from either gallery, and the ways of single bats.

**With shaders:** `shared.ts` holds what all layers share in one built world (cave, pulses, drops, growth, the lantern) and the shader side of the modules above; the other files are the layers of the table; `stage.ts` registers them.

**Tests:** `cave`, `echo`, `roof` (glow-worms, drips, water), `seep`, `flight`, `figures` and `stage` (all layers built together, the settings, the manifest, the slots); `music` is the composer's.

**Loading:** built in about 2.0 s in the viewer (WebGPU), 2.8 s (WebGL 2), 1.1 s (Low).

## What is left

1. **In the game itself:** a run with music and sounds, the drives of the track (`node scripts/living-report.ts`), `npm run perf`, and the thumbnail (`previews/thumb.jpg`, then its entry in `assets.json`).
2. **The models** (`slots.json`; what each one is and why it stands where it does is under "Places for models"). The component was tried with stand-ins in the real places: a rock scan in the five places of the crystals, the wagon as the boat with its lantern lit. Each model costs two draw calls (its points, and one instanced black body for each part of it). They look a little paler than the rock: `held` in `rock.ts` could be used in `figures.ts` as well.

## Decisions, and what did not work

- **Points on courses of the rock, not random ones.** Random points on the right surface looked like fog. Now each point is moved up or down the picture until it lies on a level course of the rock, so the rows bend over whatever they cross, and outlines are searched for separately.
- **There is no surface under the points.** Only what the eye can see was surveyed, so nothing behind it can shine through. What moves asks `sight.ts` whether rock stands before it; a model brings its own black body.
- **The lake is a mirrored cave.** A line of sight that meets the water goes on through the same rock upside down. Reflections are true and evenly dense, and cost no second rendering.
- **Too much light bleaches.** The crest of an echo turned to pale pink because light far over 1 is white after tone mapping. `held` in `rock.ts` (parameter `hold`) lets it rise ever less beyond full, so the rose stays; the crest is carried by size.
- **Water instead of more creatures.** By day nothing moved unless something sounded. Seeping water costs no dot and no draw call: a light passes from row to row of the points that are there.
- **The cave is no mirror of itself.** A mirrored stream ran through columns, so the right gallery has lanes of its own, held to 2 units of air and to |across| 0.345 by `flight.test.ts`.
- **Fewer points are larger ones** (`fullness`): at Low the columns fell apart into dust.
- **Pulses have three kinds with places of their own** (4 great, 7 small, 5 of the world itself), so that landings cannot cut off a QUAD. The oldest leaves over 0.4 s; nothing goes out at once.
- **The bats are golden** because everything else is rose, violet or cold.
- **The stream parts at the gallery's mouth.** The gallery lies along the line of sight: a stream that came straight on stayed one bush of light in one spot.
- **Also tried and dropped:** glints strewn over the lake (white specks; now they follow the slope of the swell); a dense veil of mist (a flat patch); single bats on fixed ways (they flew through the posts; now each picks a way that keeps clear); bats that fly level (squiggles; now nose up, with wings that fold).

## What hangs together

- **`seed` 11 and `lake` -12.5** fix the whole geometry. The lanes in `flight.ts`, the places in `living.json`, `LANDING` in `lake.ts` and every place for a model were measured for them.
- **Any change of the plan in `field.ts` changes the cave elsewhere:** columns, hanging and standing stones all draw from one row of random numbers, and an entry more or less (in `COLUMNS`, `HANGERS`, `JOINTS`, `STALAGMITES`, or a bank under one of them) shifts all that grow after it. To make room for a scan, lower the height of a stalagmite; do not delete it.
- **`EYE` in `field.ts` is the game's camera** (`camera.pitch` 1, `targetY` 0). If the camera of the manifest changes, `EYE` must follow, or outlines no longer fit what stands behind them.
- **`cave` stays the first layer.** It makes what the others share.
- **`echo.speed` 36** sets when everything answers. The bats wait for it by themselves. The engine's own clear front does not: `clearWave` (24 to 330 in 8 s, 38 units a second) should keep about the same speed.
- **Colours:** `cave.colors` serves the rock and the models. The lake (`color`, `deepColor`) and the mist (`near`, `far`) have their own and must be changed with it.
- **Sizes of the shader arrays:** `PULSE_SLOTS` (16 in all), `DRIP_SLOTS` (6), `LANE_POINTS` (14).
- **The music:** `music.bpm` 86, four beats, id and title must equal `music/main.ts` (a content test checks it). `living.json` relies on its phrases, two drops, one break and calm passages. A call from the left gallery needs 4.2 s to the board, which is just the six beats of a phrase of the tune. That is chance, but worth keeping.
- **`performance.now` in `shared.ts` is no leftover:** it cuts the loading into slices. The world undoes none of the host's night grading; its 0.72 and 0.13 mean other things.
- **Still numbers in the code, not in the manifest:** the plan of the cave (`field.ts`), the lanes (`flight.ts`), the swell and the rings (`SWELL`, `RIPPLE` in `shared.ts`), how a thread of water wanders (`seep.ts`).

## Turning it

- **Brighter:** `cave.night`, `cave.day`; echoes `cave.echo.crest`, `ember`, `after`; `glowworms.glow`; `bats.glow`.
- **Denser:** `cave.count`, `glowworms.count`. There is room for about 8,000 more dots within 160,000.
- **Calmer:** `cave.answers.lock.strength`, `lake.every` up, the ambient events in `living.json` further apart.
- **Slower:** `cave.echo.speed`, `bats.speed`, `mist.pace`.
- **Darker behind the board:** `calmLight` of `cave`, `lake`, `mist` and `glowworms`.

What is not in `stage.json` stands at its default; the schema at the top of each layer's file explains every parameter.

## Places for models

`slots.json` is the source: complete layers with their numbers, and what to give up for them in `cave.count`. This section says why.

All real, licensed CC0, CC BY or CC BY-SA, never from a game or film, under 500,000 faces and better under 100,000, one or two meshes, nothing animated except the fish. Coordinates are world x and z; `size` is the longest side in world units. "Seen" is the share no rock hides, from `places.mjs`.

1. **Crystal clusters** (selenite or quartz). They ring: after an echo has passed they glow on for five seconds, so a clear leaves lights standing in the dark. *Look for* one cluster of long clear prisms with a natural base. *Search:* "selenite crystal cluster photoscan", "quartz crystal cluster realistic", "gypsum crystals cave scan". *Places:* [-21.6, -15.6] size 5.5 (seen 87 %), [22, -13.6] size 4.5 (93 %), [-56.2, -43.6] size 8 (80 %), and at the gates of the two galleries [-57.6, -100.6] size 11 (67 %) and [57.6, -89.6] size 11 (87 %).
2. **An explorer's small boat with a lantern**, moored on the open lake right of the board, rocking a little; it is there from about a third of the run. Its lamp would be the only lasting warm light in the cave, and it falls on the rock and the banks near by. *Look for* an old wooden rowing boat or punt, empty, with a lantern or without (the flame is drawn by the layer). *Search:* "old wooden rowing boat lantern", "small wooden boat realistic", "flat bottomed boat photoscan". *Place:* [25.2, -29.6], afloat, size 8, seen 100 %, eleven units of water under it.
3. **Blind cave fish**, about nine, pale rose, just under the surface (y about -13.4), each beat of the tail sending a band of light through the body. *Look for* a small fish with a swimming clip, rigged. *Search:* "blind cave fish swimming rigged", "astyanax mexicanus animated", "small fish swim animation realistic". A `model` layer with `render: "particles"`, `style: "glow"`, `glow.pulse` with `stroke: 1`, `snapToGround: false`, closed smooth walks with `stroll`, `reveal` from 0.3 to 0.5, some 500 dots each. *Rounds:* centre (30, -36), radii 5 × 8, seen all the way, one unit 19 pixels; centre (-36, -62), radii 4 × 5, seen 96 %, one unit 14 pixels, so fish of about 2.5 units.
4. **Scanned stalagmites** among those of the cave, so that the nearest forms are real. *Search:* "stalagmite photogrammetry", "cave stalagmite scan", "cave formation photoscan". *Places:* [-29.1, -16.6] size 6.5 (80 %), [28.8, -9.6] size 5 (93 %), [34.4, -9.6] size 7 (73 %), [-31.2, -10.6] size 5 (60 %).
5. **Flowstone**, one at the foot of the great column and one before the twin columns on the right. *Search:* "flowstone cave scan", "cave wall photogrammetry", "limestone flowstone photoscan". *Places:* [-34, -19.6] size 11 (73 %, it leans on the column), [46.2, -37.6] size 11 (87 %).

Measure every new place with `places.mjs`: two that looked right on the plan turned out to be hidden behind rock. A `model` layer cannot be lit by the echoes, which is why everything but the fish uses `echoFigures`:

`turn`, `lift` and `lamp.at` have to be fitted to the real model. `count` is for the place that looks largest; the others get their share, and an image in the lake half as many again. All five kinds together come to about 30,000 dots (with `count` 1,600 for the stalagmites and 2,200 for the flowstone), more than the 8,000 that are left: take them from `cave.count`, or measure first whether the frame time allows them. If a `slots.json` layer goes into the manifest, it can stand anywhere after `cave`.

## Text to paste

Its line for a table of worlds: *Echo Hollow. A cavern seen only by its echoes: every landing and every clear sends a wave of light through the dark, near rock first and the far galleries last. New in it: a cave surveyed in points like a laser scan, sixteen pulses of sound that light it, glow-worms that settle the roof through the run, and a stream of bats for a QUAD.*

How it answers the music: `swell` and `intensity` keep the memory of the rock alight; `body` and `release` make the echoes glow brighter and longer; `shimmer` and `accent` are the glints of wet stone. `calm` and `swell` light the glow-worms, `detail` lets them twinkle, `body` deepens the slow waves of light through them, `motion` sways their threads. `detail` is the glitter on the lake, `motion` its ripples, `downbeat` the rings already on it. `tension` thickens the mist before a drop, `motion` moves it, `swell` lights it. `energy` lights the bats. A phrase may be answered from the left or the right gallery; a drop calls from far behind the board and sends four bats; a break lets three drops fall; a calm passage lets the roof glow up slowly.
