# Handoff: Echo Hollow

`content/stages/echo-hollow/`, order 41, blocks orchid (`#d872ff`), track "What the Dark Says Back" (86 BPM, four beats to the bar, C phrygian). **Finished, with its models in** (24 December 2026): every state has been looked at on both backends, at 16:9, Low, Ultra and with reduced motion; the real game with its track as well; measured (PERFORMANCE.md, before the models) and photographed for the menus. Crystals ring after every echo, a boat with a lantern lies on the lake, trout swim under it, and scanned stones stand among those of the cave.

**Checks** (`node scripts/check-world.ts echo-hollow`, run after the last edit): tests ok (11 files, 150 tests), types ok, lint ok. The viewer prints no error and no warning.

`stage.json` was written by hand and is the source; there is no generator. What is the same for every world is in [ADDING_LEVELS.md](../../ADDING_LEVELS.md). One helper: `node docs/handoff/echo-hollow/places.mjs` tells whether a place in this cave can be seen and is free (how to use it is at the top of the file).

## The direction it was given

A vast cave in complete darkness, seen only by its echoes. Every sound the player makes sends a wavefront through the dark; where it touches rock, the cave appears as thousands of points, coloured by how far away they are, and fades to a faint memory. The board plays the cave like a bat.

- **The cave:** one real, deep place that opens left, right and far behind the board: a high ceiling, columns, curtains of flowstone, galleries that lead off, a lake that mirrors the points. A distance field, surveyed by rays from the player's eye, in rows like a laser scan. Near rose and orchid, then violet, then deep blue, a trace of warm on edges that face the player.
- **Echoes:** a thin bright shell at a finite speed, a softer afterglow of several seconds, a weaker second echo from the far walls. *Near rock answers first and the far galleries last: that delay is the beauty of it.*
- **Night:** black, with memory only, and a drip far away. **Through the run** glow-worms fill the ceiling, like a sky being born underground (the light, not the animal). **Day:** the whole ceiling shines, the lake mirrors it, the cave is softly visible all the time and echoes still run through it. Never bright behind the board.
- **By itself:** drips at irregular times, slow mist, a bat now and then with tiny echoes of its own.
- **Answers:** a landing small and low on its side; a clear large, further with more lines; a QUAD the whole cavern from near to far over eight to ten seconds, and a stream of bats out of a gallery and round the board on both sides. Never a flash.
- **Dangers it named:** a cloud of random points in place of a cave (edges, columns, rows of stalactites and depth must read), and too much darkness for too long.

All of that is built, and so is its last sentence, *"large crystal clusters, an explorer's lantern and small boat on the lake, blind cave fish, photogrammetry scans of stalagmites and flowstone"*: see "The models in it". The fish are trout; there is no free model of a blind one.

One limit is missed: loading takes about 1.5 s of CPU where 1.2 s was asked, and the models add 0.6 s. All of it runs in slices of 45 ms, so the page never stands still.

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
| `crystals`, `stalagmites`, `flowstone`, `boat` | `echoFigures`, `figures.ts` | 8,000, 2,600, 2,700 and 570, their images included | 2 each |
| `cave-fish` | `model`, the host's own | 4 × 380 | 1 |

About 154,400 dots and 5 draw calls of its own, 15,400 dots and 9 draw calls for the models. With the board: 41 to 51 draw calls, 0.65 to 0.8 million triangles, 1.4 to 2.1 ms of work a frame.

**Pure TypeScript, without shaders:**

- `field.ts`: the cave as a distance field: halls, galleries, columns, banks, stalactites along the joints of the roof, stalagmites, draperies, the skin of folds and tiers. `air` (distance to the rock), `floor`, `roof`, `look` (a line of sight, through the mirror of the lake).
- `scan.ts`: the survey: where the points are, with their rows, outlines, ridges and shores.
- `figureScan.ts`: the survey of a model: rows over its faces, closer points along its edges, nothing where one cannot see; and how much of it the rock leaves uncovered.
- `sight.ts`: a map of 256 × 112 distances made from the survey, so that bats pass behind columns.
- `echo.ts`: how a pulse lights rock, the ring of sixteen pulses, what a landing and a clear send out.
- `seep.ts`: the water that runs down the rock: threads, beads, spells.
- `drips.ts`: which stalactites drip (only those the player can see), when, and how a drop falls.
- `colony.ts`: the colonies of glow-worms, their threads and images, their growth through the run.
- `flight.ts`: the lanes of the stream, six from either gallery, and the ways of single bats.

**With shaders:** `shared.ts` holds what all layers share in one built world (cave, pulses, drops, growth, the lantern) and the shader side of the modules above; the other files are the layers of the table; `stage.ts` registers them.

**Tests:** `cave`, `echo`, `roof` (glow-worms, drips, water), `seep`, `flight`, `figures` (how a model is stood in the cave), `figureScan` (its points) and `stage` (all layers built together, the settings, the manifest, the models); `music` is the composer's.

**Loading:** built in about 2.7 s in the viewer (WebGPU), 3.4 s (WebGL 2), 1.9 s (Low); before the models 2.0, 2.8 and 1.1 s.

## Decisions, and what did not work

- **Points on courses of the rock, not random ones.** Random points on the right surface looked like fog. Now each point is moved up or down the picture until it lies on a level course of the rock, so the rows bend over whatever they cross, and outlines are searched for separately.
- **There is no surface under the points.** Only what the eye can see was surveyed, so nothing behind it can shine through. What moves asks `sight.ts` whether rock stands before it; a model brings its own body, black or faintly lit.
- **A model is surveyed like the rock** (`figureScan.ts`). Dots strewn over it, as `sampleModelDots` gives them, said nothing about its form: a crystal was a pale ball of light. Now it is drawn into a grid of lines of sight, its edges get points of their own and its faces rows.
- **A lit body must know the rock before it** (`Uncovered`). The crystals and the boat have a faint light of their own under their points (`solid`), and shone through the bank they stand behind, which is only points. The survey says how much of each is seen, as a picture of 48 × 48.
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
- **Denser:** `cave.count`, `glowworms.count`. The limit was 160,000 without the models; with them the world draws about 170,000 and still takes 2 ms of work a frame.
- **Calmer:** `cave.answers.lock.strength`, `lake.every` up, the ambient events in `living.json` further apart.
- **Slower:** `cave.echo.speed`, `bats.speed`, `mist.pace`.
- **Darker behind the board:** `calmLight` of `cave`, `lake`, `mist` and `glowworms`.

What is not in `stage.json` stands at its default; the schema at the top of each layer's file explains every parameter.

## The models in it

Four are `echoFigures` layers, because a `model` layer cannot be lit by the echoes; the fish are a `model` layer in dots. All were read on their own pages; sources, authors and licences are in [ASSET_LICENSES.md](../../ASSET_LICENSES.md). Coordinates are world x and z, `size` is the longest side in world units.

1. **`crystals`** (`crystal-cluster.glb`): five clusters, cold blue in a cave of rose and violet. They ring: after an echo has passed they glow on for five seconds, so a clear leaves lights standing in the dark. Two stand at the board's sides on the near banks, one behind the left bank, two at the gates of the galleries. `crease` is low, because a crystal is its edges.
2. **`boat`** (`rowing-boat.glb`, an empty Victorian rowing boat): moored right of the board, rocking a little, there from about a third of the run. Its lantern hangs from a post over the bow (`lamp.at` fits this file) and is the only lasting warm light in the cave.
3. **`cave-fish`** (`cave-fish.glb`, a redband trout): four, rose, under the surface on closed rounds; each beat of the tail sends a band of light through the body. Its nose points along -z, so `yaw` is 180.
4. **`stalagmites`** (`tiered-stalagmite.glb`): three among those of the cave, on the near banks. The mesh came from a generator, as the names in the file say; its author published it under CC BY.
5. **`flowstone`** (`flowstone.glb`, a museum's scan of real dripstone): a row of pillars on a wedge of rock. The wedge is sunk into the bank with `lift`. The file has no normals: `bodyOf` gives each face its own.

The scans take `crease` 0.95 and larger points further apart (`apart` 4.6): with less, every bump of weathered stone became an edge.

**Another model or another place:** measure the place with `places.mjs` first; two that looked right on the plan turned out to be hidden behind rock. `turn`, `lift` and `lamp.at` have to be fitted to the file. The number of points follows from how large the thing is in the picture (`apart`); an image in the lake takes half as many again.

## Text to paste

Its line for a table of worlds: *Echo Hollow. A cavern seen only by its echoes: every landing and every clear sends a wave of light through the dark, near rock first and the far galleries last. New in it: a cave surveyed in points like a laser scan, sixteen pulses of sound that light it, glow-worms that settle the roof through the run, and a stream of bats for a QUAD.*

How it answers the music: `swell` and `intensity` keep the memory of the rock alight; `body` and `release` make the echoes glow brighter and longer; `shimmer` and `accent` are the glints of wet stone. `calm` and `swell` light the glow-worms, `detail` lets them twinkle, `body` deepens the slow waves of light through them, `motion` sways their threads. `detail` is the glitter on the lake, `motion` its ripples, `downbeat` the rings already on it. `tension` thickens the mist before a drop, `motion` moves it, `swell` lights it. `energy` lights the bats. A phrase may be answered from the left or the right gallery; a drop calls from far behind the board and sends four bats; a break lets three drops fall; a calm passage lets the roof glow up slowly.
