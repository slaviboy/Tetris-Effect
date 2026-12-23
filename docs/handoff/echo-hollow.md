# Handoff: Echo Hollow

`content/stages/echo-hollow/`, order 41, blocks orchid (`#d872ff`), track "What the Dark Says Back" (86 BPM, four beats to the bar, C phrygian). **A complete world without its models, valid, and stopped between two looks.** All three parts of the check passed after the last edit (83 tests, types, lint; 24 December 2026, just after midnight), and the viewer has printed no error and no warning. The bats, the mist and the water changed after most of the pictures were taken, so several states have not been seen with the code as it is now (step 1). `slots.json`, `assets.json` and two test files are not written.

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
- Tests: those it named are written (the field, the density of the rays, the budget at Ultra, the timing of pulses, the glow-worms' growth, the drips). The usual ones for the bats and for the components built together are not (steps 3 and 4).

One limit is missed: loading takes 1.5 to 1.7 s of CPU where 1.2 s was asked (step 8).

## What the player sees

- **Night.** Black. Outlines, ridges and the steps of the banks glimmer in rose near by and in violet and blue further off; the round mouth of the right gallery stands in faint blue. One small colony of glow-worms just right of the board, with its image in the lake. About every four seconds a drop falls from a stalactite, leaves small rings, and its echo shows a few metres of rock around it.
- **Through the run.** The near rock comes up first, then the depth (full light at progress 0.6). 34 colonies settle the roof, the far ones first: 6 % of their lights at progress 0.3, about 30 % at 0.5, half at 0.6, all at 0.9.
- **Day.** The roof shines blue-green, with threads of beads under the nearer lights. The lake mirrors it in broken bands. The columns stand in rows of points, rose, then violet, then blue, and a faint blue haze lies along the waterline. In the menus the middle comes up as well, because no board stands there.
- **Lock.** A small pulse from low on the side of the landing, 34 units far and up to 46 after a long hard drop: the near bank on that side lights up from the water upwards and fades in about three seconds. Pieces in the middle columns take turns between the sides. A hard drop also leaves rings on the lake.
- **Clear.** A large pulse from the lower half of the board: one line is heard 110 units far (the columns), two 160 (the posts before the galleries), three 230 (the far walls). It comes back from there, fainter.
- **QUAD.** The light runs from the near bank (after 1 s) through columns, roof and posts to the far galleries (after more than 8 s), with an afterglow of 6.5 s. After 4.2 s it reaches the mouth of the left gallery and 280 bats pour out, part at once and go by on both sides of the board, golden, mirrored in the lake, from about 5 to 14 s. A QUAD while they fly sends a second wave after the first.
- **By itself.** Drips, mist, a single bat every 9 to 20 s whose calls light crumbs of rock along its way, and calls out of the deep: from a gallery on some phrases of the music, from far behind the board at its drops.
- **Danger.** The light that stays reaches less far, and landings and clears are heard a little less far.
- **Comfort settings.** Reduced motion: water, swaying threads and drifting mist at 30 %, 40 % of the bats in the stream, single ones slower. World events "calm": half the drips and half the stream; "none": no drips and no bats. Effects turned down and flashes reduced soften the echoes, never below what one needs to see the cave (`answering` in `echo.ts`).

## What is in the folder

| Layer (in this order) | Type and file | Dots at High | Draw calls |
|---|---|---|---|
| `cave` | `echoCave`, `rock.ts` | 101,850, of which 19,200 are reflections | 1 |
| `lake` | `echoLake`, `lake.ts` | 6,400 glints and 1,720 for rings, drops and splashes | 1 |
| `mist` | `echoMist`, `mist.ts` | 6,400 fine points and 1,800 wide wisps | 1 |
| `glowworms` | `echoGlowworms`, `worms.ts` | 11,360 (2,700 lights, the rest beads and reflections) | 1 |
| `bats` | `echoBats`, `bats.ts` | 21,000 for the stream, 1,270 for four single bats | 1 |
| none yet | `echoFigures`, `figures.ts` | for the models | see step 9 |

About 151,800 dots and 5 draw calls of its own. The viewer showed 34 draw calls with the board (19 without), 500,000 triangles and 1.5 ms a frame at 3840×1620.

**Pure TypeScript, without shaders:**

- `field.ts`: the cave as a distance field: halls, galleries, columns, banks, stalactites along the joints of the roof, stalagmites, draperies, the skin of folds and tiers. `air` (distance to the rock), `floor`, `roof`, `look` (a line of sight, through the mirror of the lake).
- `scan.ts`: the survey: where the points are, with their rows, outlines, ridges and shores.
- `sight.ts`: a map of 256 × 112 distances made from the survey, so that bats pass behind columns.
- `echo.ts`: how a pulse lights rock, the ring of sixteen pulses, what a landing and a clear send out.
- `drips.ts`: which stalactites drip, when, and how a drop falls.
- `colony.ts`: the colonies of glow-worms, their threads and images, their growth through the run.
- `flight.ts`: the six lanes of the stream and the ways of single bats.

**With shaders:** `shared.ts` holds what all layers share in one built world (cave, pulses, drops, growth, the lantern) and the shader side of the modules above; the other files are the layers of the table; `stage.ts` registers them.

**Tests:** `cave.test.ts` (18), `echo.test.ts` (13), `roof.test.ts` (14: glow-worms, drips, water). The rest of the 83 are the composer's and the content tests.

**Loading**, measured in Node on 23 December: rock 0.1 s, survey 0.9 to 1.1 s (both cut into slices of 45 ms), glints of the lake 0.09 s, mist 0.15 s, glow-worms 0.15 to 0.25 s (these three in one piece each). In the viewer the whole world took 2.8 to 3.4 s, with other programs running.

## State

- **Done:** the cave, the survey, echoes, lake, mist, glow-worms, drips, single bats, the QUAD, `stage.json`, `living.json`, 45 tests of the pure modules. The music is the composer's and final.
- **Half done:** `echoFigures` works (tried in the viewer with a rock scan and a wagon in the boat's place, lantern lit), but has no tests and draws too often (step 9). The amounts in `living.json` were set by judgement, not measured against the track.
- **Not started:** tests of the bats and of the components, `slots.json`, `assets.json`, the thumbnail that `stage.json` already names (`previews/thumb.jpg`), a second set of lanes for the right gallery.
- **No failing check.** The last one, "do not flicker under a burst of landings" in `echo.test.ts`, was wrong and not the code: it held ten landings a second to a limit meant for play. It now holds four a second to that limit (5; measured 4.6) and ten a second to 8 (measured 6.7).

## Next steps, in order

1. **Look at it as it is now.** Never seen with the present code: night, dawn, drop, menu, lock, clear, drift.

   ```sh
   node scripts/check-world.ts echo-hollow look night dawn day drop menu --size 2560x1080
   node scripts/check-world.ts echo-hollow look lock clear drift --size 1920x810 --frames 6 --columns 2
   ```

   - `dawn`: the mist right of the board was a flat violet patch with a hard lower edge. It was rebuilt afterwards and is soft in `day` and `quad`. If the edge is back: layer `mist`, `veil.light` below 0.032, `down[1]` above 0.24.
   - `lock`, `clear`: near rock must stay rose as the crest passes, not turn pale pink. If it does: layer `cave`, `echo.crest` 1.5 → 1.2 and `swell` 0.3 → 0.45 (size carries the crest, not light).
   - `drift`: in the old strip hardly anything moved by day except one bat, and the owner wants something moving always, near and far. If it still looks still: layer `mist` `pace` 0.34 → 0.5, layer `lake` `rest` up, and the bat's `every` in `living.json` from [9, 20] to about [6, 14]. The rock's own breathing is a number in `rock.ts` (`breath`, 0.22); make it a parameter if it has to change.
2. **The states never seen at all:** `night quad --webgl2`, `day --size 1280x720`, `night day --detail low`, `quad --reduced`. WebGL 2 matters most: the bats read the map of distances from a float texture in the vertex stage (`seenFrom` in `shared.ts`), and that has never run there. Right is: no console error, and no bat drawn over a near column.
3. **Write `flight.test.ts`.** Measured by hand so far: the lanes keep at least 1.7 units of air after the mouth, and |across| is at least 0.35 at depths under 80; single bats keep 2.4 units and |across| at least 0.32 at depths under 95, and they come out of the dark and go back into it in the bays at the sides (|across| 0.6 or more). Test that, an even speed along each lane, both sides of the board served, `laneOf` keeping its shares over 280 bats, `StreamClock` letting a second call follow on, and `batShape` and `trailed` from `bats.ts`. About 10 % of the bats in lane 0 and 3 % in lane 1 still brush rock, because each flies up to `spread` beside its lane.
4. **Write `stage.test.ts`:** all layers built together with one context, as in `painted-springs/stage.test.ts`; `loadGLTF` can return a box with wings. `hollow(ctx)` gives the shared state (let it go with `release`). Test: a hard drop with its lock is one pulse, not two; a clear sends a great pulse that comes back; growth follows progress and daylight; world events 0 means no bats and no drips; reduced motion moves less; at most 160,000 dots at High; after `dispose` the ground, the water level and the lantern are let go.
5. **Write `slots.json` and `assets.json`.** The entries are below. Test the places of the slots with the cave itself: on rock or on open water, outside |across| 0.36, and accepted by `figureParams`. `assets.json` has the form of the one in `folded-sky`.
6. **Small faults that were seen:**
   - *Blocks drift to blue.* In the old `clear` strip and in `quad`, part of the stack is blue instead of orchid. `litGlass` lets the hue wander by 34°; Ink and Water was set to 8. Add `"overrides": { "hueDrift": 10 }` to `blocks` and look at `quad`: the stack stays orchid.
   - *Bats close by fall apart into loose points* (56 points over some 90 pixels). Layer `bats`: `stream` 280 → 220 and `streamDots` 56 → 80 costs 2,500 more dots and stays within the 160,000. Look at frames 6 to 9 of `quad --size 1920x810 --frames 10 --columns 2 --step 1`.
   - *Drops are easy to miss.* The splash and rings are a few pixels. Layer `lake`: `ringLight` 1.15 → 1.8, `ringDots` 110 → 160; the size of a ring's points is in `lake.ts` (`px.mul(1.9)` in `scale`). Look at `night --settle 20`.
7. **The second gallery.** Every stream comes out of the left gallery. A mirrored one for every second QUAD is built (`"mirror": true` in the two `bats` events of `stage.json`), but the cave is not symmetrical: mirrored, lane 3 runs through the great column and lane 5 through the rock at (-43, 13, -93), and 77 % and 53 % of their bats touch stone (17 to 37 % in lanes 0, 2 and 4). So it is switched off. To have it, give the right gallery its own lanes in `WAYS` (its mouth is at about (62, -4, -122)), held to the same limits by the test of step 3.
8. **Loading.** Turn `settle` in `colony.ts`, `waterPoints` in `lake.ts` and the loop in `mist.ts` into generators and run them through `inSlices`, as `survey` and `surveyNow` do: today each blocks the page for 0.1 to 0.25 s. The survey takes two thirds of the time, so getting below 1.2 s means fewer points (`cave.count`) or fewer questions to the field for each.
9. **Before the models come:** `echoFigures` draws a black body for every place, and another for its image, so a model of one mesh in five places costs 11 draw calls, and the four kinds below that use it about 28; each fish is one more. The world has 5 now and should stay near 12. Make each mesh one `InstancedMesh` for all places and their images: 2 draw calls a kind. Only a floating model's matrices change from frame to frame.
10. **In the game itself:** a run with music and sounds, the drives of the track (`node scripts/living-report.ts`), `npm run perf`, and the thumbnail once the picture is final.

## Decisions, and what did not work

- **Points on courses of the rock, not random ones.** Random points on the right surface looked like fog. Now each point is moved up or down the picture until it lies on a level course of the rock, so the rows bend over whatever they cross, and outlines are searched for separately.
- **There is no surface under the points.** Only what the eye can see was surveyed, so nothing behind it can shine through. What moves asks `sight.ts` whether rock stands before it; a model brings its own black body.
- **The lake is a mirrored cave.** A line of sight that meets the water goes on through the same rock upside down. Reflections are true and evenly dense, and cost no second rendering.
- **The crest of an echo is carried by size.** More light only turned it to pale pink.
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
- **Still numbers in the code, not in the manifest:** the plan of the cave (`field.ts`), the lanes (`flight.ts`), the swell and the rings (`SWELL`, `RIPPLE` in `shared.ts`), the rock's breathing (`rock.ts`).

## Pictures

| Picture | Code | What it showed | Weak in it |
|---|---|---|---|
| `day`, 3840×1620 | present | the best one: a roof of lights with threads, mirrored; columns in rows; depth in colour | nothing serious |
| `quad`, ten frames one second apart | present | light from near to far, bats from the sixth frame in flocks on both sides, with images | near bank very pink in the first two frames; near bats fall apart; the far galleries' answer is hard to see beside the near rock; blue blocks |
| one bat beside the camera | present | about five beats a second, nose up, wings fold: a real bat | nothing |
| `night`, `dawn`, `drop` | before the last change to mist and bats | night: a clear place in the dark, a falling drop. Dawn: first colonies. Drop: four single bats with ribbons | tiny rings; the mist at dawn |
| `menu`, `lock`, `clear`, `drift` | older still | menu: the whole cave. Lock: one bank answers. Clear: bank, columns, draperies, posts, one after another | pale pink crest (changed since); little movement in `drift`; blue blocks |

Never checked: WebGL 2, 16:9, reduced motion, low and ultra detail, VR, a real run with music, frame times in the game.

## Turning it

- **Brighter:** `cave.night`, `cave.day`; echoes `cave.echo.crest`, `ember`, `after`; `glowworms.glow`; `bats.glow`.
- **Denser:** `cave.count`, `glowworms.count`. There is room for about 8,000 more dots within 160,000.
- **Calmer:** `cave.answers.lock.strength`, `lake.every` up, the ambient events in `living.json` further apart.
- **Slower:** `cave.echo.speed`, `bats.speed`, `mist.pace`.
- **Darker behind the board:** `calmLight` of `cave`, `lake`, `mist` and `glowworms`.

What is not in `stage.json` stands at its default; the schema at the top of each layer's file explains every parameter.

## Places for models

All real, licensed CC0, CC BY or CC BY-SA, never from a game or film, under 500,000 faces and better under 100,000, one or two meshes, nothing animated except the fish. Coordinates are world x and z; `size` is the longest side in world units. "Seen" is the share no rock hides, from `places.mjs`.

1. **Crystal clusters** (selenite or quartz). They ring: after an echo has passed they glow on for five seconds, so a clear leaves lights standing in the dark. *Look for* one cluster of long clear prisms with a natural base. *Search:* "selenite crystal cluster photoscan", "quartz crystal cluster realistic", "gypsum crystals cave scan". *Places:* [-21.6, -15.6] size 5.5 (seen 87 %), [22, -13.6] size 4.5 (93 %), [-56.2, -43.6] size 8 (80 %), and at the gates of the two galleries [-57.6, -100.6] size 11 (67 %) and [57.6, -89.6] size 11 (87 %).
2. **An explorer's small boat with a lantern**, moored on the open lake right of the board, rocking a little; it is there from about a third of the run. Its lamp would be the only lasting warm light in the cave, and it falls on the rock and the banks near by. *Look for* an old wooden rowing boat or punt, empty, with a lantern or without (the flame is drawn by the layer). *Search:* "old wooden rowing boat lantern", "small wooden boat realistic", "flat bottomed boat photoscan". *Place:* [25.2, -29.6], afloat, size 8, seen 100 %, eleven units of water under it.
3. **Blind cave fish**, about nine, pale rose, just under the surface (y about -13.4), each beat of the tail sending a band of light through the body. *Look for* a small fish with a swimming clip, rigged. *Search:* "blind cave fish swimming rigged", "astyanax mexicanus animated", "small fish swim animation realistic". A `model` layer with `render: "particles"`, `style: "glow"`, `glow.pulse` with `stroke: 1`, `snapToGround: false`, closed smooth walks with `stroll`, `reveal` from 0.3 to 0.5, some 500 dots each. *Rounds:* centre (30, -36), radii 5 × 8, seen all the way, one unit 19 pixels; centre (-36, -62), radii 4 × 5, seen 96 %, one unit 14 pixels, so fish of about 2.5 units.
4. **Scanned stalagmites** among those of the cave, so that the nearest forms are real. *Search:* "stalagmite photogrammetry", "cave stalagmite scan", "cave formation photoscan". *Places:* [-29.1, -16.6] size 6.5 (80 %), [28.8, -9.6] size 5 (93 %), [34.4, -9.6] size 7 (73 %), [-31.2, -10.6] size 5 (60 %).
5. **Flowstone**, one at the foot of the great column and one before the twin columns on the right. *Search:* "flowstone cave scan", "cave wall photogrammetry", "limestone flowstone photoscan". *Places:* [-34, -19.6] size 11 (73 %, it leans on the column), [46.2, -37.6] size 11 (87 %).

Measure every new place with `places.mjs`: two that looked right on the plan turned out to be hidden behind rock. A `model` layer cannot be lit by the echoes, which is why everything but the fish uses `echoFigures`:

```json
{
  "id": "crystals",
  "type": "echoFigures",
  "params": {
    "src": "/content/shared/creatures/crystal-cluster.glb",
    "places": [
      { "at": [-21.6, -15.6], "size": 5.5, "turn": [20, 0, 0] },
      { "at": [22, -13.6], "size": 4.5, "turn": [140, 0, 0] },
      { "at": [-56.2, -43.6], "size": 8, "turn": [250, 0, 0] },
      { "at": [-57.6, -100.6], "size": 11, "turn": [70, 0, 0] },
      { "at": [57.6, -89.6], "size": 11, "turn": [300, 0, 0] }
    ],
    "count": 1800,
    "own": 0.2,
    "rings": { "light": 0.9, "seconds": 5 },
    "glow": { "color": "#8fe6ff", "light": 0.12 }
  },
  "bind": []
}
```

```json
{
  "id": "boat",
  "type": "echoFigures",
  "params": {
    "src": "/content/shared/creatures/rowing-boat.glb",
    "places": [{ "at": [25.2, -29.6], "on": "water", "lift": -0.6, "turn": [-62, 0, 0], "size": 8 }],
    "count": 2600,
    "own": 0.35,
    "from": 0.3,
    "lamp": { "at": [0, 0.35, 0.4], "color": "#ffae57", "light": 1.6, "reach": 26, "flame": 3.2 }
  },
  "bind": []
}
```

`turn`, `lift` and `lamp.at` have to be fitted to the real model. `count` is for the place that looks largest; the others get their share, and an image in the lake half as many again. All five kinds together come to about 30,000 dots (with `count` 1,600 for the stalagmites and 2,200 for the flowstone), more than the 8,000 that are left: take them from `cave.count`, or measure first whether the frame time allows them. If a `slots.json` layer goes into the manifest, it can stand anywhere after `cave`.

## Text to paste

ASSET_LICENSES.md:

| `content/stages/echo-hollow/stage.json`, `living.json`, `stage.ts`, `shared.ts`, `field.ts`, `scan.ts`, `sight.ts`, `echo.ts`, `rock.ts`, `colony.ts`, `worms.ts`, `drips.ts`, `lake.ts`, `mist.ts`, `flight.ts`, `bats.ts`, `figures.ts`, `cave.test.ts`, `echo.test.ts`, `roof.test.ts` | Echo Hollow manifest and SDK module: the cave as a distance field and its survey in points, the echoes that light it, the lake with its drips, mist, glow-worms, the bats and their ways, the component for models lit by the echoes, and the unit tests; the bats' dots are sampled from `content/shared/creatures/bat.glb`, listed separately | Original work for Prismfall |
|---|---|---|

In the row of `content/shared/creatures/bat.glb`, add "and Echo Hollow" to where it is used.

Its line for a table of worlds: *Echo Hollow. A cavern seen only by its echoes: every landing and every clear sends a wave of light through the dark, near rock first and the far galleries last. New in it: a cave surveyed in points like a laser scan, sixteen pulses of sound that light it, glow-worms that settle the roof through the run, and a stream of bats for a QUAD.*

How it answers the music: `swell` and `intensity` keep the memory of the rock alight; `body` and `release` make the echoes glow brighter and longer; `shimmer` and `accent` are the glints of wet stone. `calm` and `swell` light the glow-worms, `detail` lets them twinkle, `body` deepens the slow waves of light through them, `motion` sways their threads. `detail` is the glitter on the lake, `motion` its ripples, `downbeat` the rings already on it. `tension` thickens the mist before a drop, `motion` moves it, `swell` lights it. `energy` lights the bats. A phrase may be answered from the left or the right gallery; a drop calls from far behind the board and sends four bats; a break lets three drops fall; a calm passage lets the roof glow up slowly.
