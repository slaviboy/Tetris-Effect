# Handoff: Night Train

`content/stages/night-train/`, order 61, blocks ruby glass (`#ff3d5a`), track "Sleeper to the Coast". **It runs from beginning to end and passes its checks; it is not finished.** Everything of the idea is drawn; only the lighthouse's beam is not yet what it should be. Still missing: its own unit tests, `slots.json`, and the corrections under "Next steps". Written in the night to 24 December 2026; nothing is committed.

`stage.json` and `living.json` are the source, no generator is needed. Read [making-a-world.md](making-a-world.md) first: the owner's wishes, the stage, the budgets. This file only says what is special here.

**Checks** (`node scripts/check-world.ts night-train`, last run after the last edit): tests ok (3 files, 40 tests: the shared world and content tests and the composer's `music.test.ts`), types ok, lint ok. Nothing fails. The viewer prints no error and no warning on WebGPU and on WebGL 2.

## The direction it was given

In full, with what became of it.

- **Idea:** you look out of a sleeper train at night, and a country made of points of light goes by. The whole world streams sideways with true parallax: snow and track-side lamps quick in the foreground, villages in the middle, mountains hardly moving, moon and stars standing still. By morning the train reaches the sea. *Built.*
- **Journey, region flowing into region, never a cut:** 1. dark fields with a few far farm windows, fence posts of frost, telegraph wires dipping (dots of light on wire, not built poles); 2. a valley with villages: warm windows on slopes, a church hill, street lamps with small cones of falling snow; 3. a frozen lake that mirrors lights and moon, with skating-rink lanterns far out; 4. high mountains, avalanche-pale faces in dots, a pass with driving snow; 5. a river gorge; 6. the coast at dawn: long swells, fishing lamps, the first sun on water. Night is the start of a run, day is region 6. Without progress the train travels on through all regions on its own clock. *Built.*
- **A lighthouse's slow turning light, seen as a lit cone of haze far to one side, never over the board.** *Built, but not yet a cone: a thin streak at first light, a few specks by full morning. Step 5.*
- **How:** one distance clock integrated from speed; every layer a set of dots with real places in space that wrap far outside the picture; the landscape a deterministic function of the distance, so that it can be tested and nothing pops; hills as rows of dots along contours; windows in real groupings (rows, floors, dark gaps, some going out as it grows late), no houses, only their light. *Built.* Slight sway and the lilt of rail joints in the near layer, optional and tiny. *Not built.*
- **Comfort:** cruise is calm, speed eases with the music over many seconds and never jerks; behind the board only far, slow, dim layers; reduced motion at about a fifth of the speed; fast dots draw out along the motion. *Built.*
- **Answers:** a landing wakes a signal lamp on that side or throws a puff of snow; a clear sends another train past on the far track, longer for more lines, its front running through the snow; a QUAD is a tunnel: over two seconds the landscape is swallowed from the front side, wall lamps pass in an even rhythm (never more than two or three a second at any speed, no strobing, inside the flash limit, steady under reduced motion), then the mouth opens on a new region under a clearing sky. *Built.*
- **Life of its own:** snowfall that streams with the speed and swirls when it slows, meteors now and then. *Built.* An owl or deer from the project's models may appear once in a while if it truly helps. *Not built: step 12.*
- **Places for models:** steam locomotive or express on the far track, small station with a clock, village church, stone viaduct, snow-covered firs beside the line (streamed as instances), lighthouse. *The layer for them exists and has never run with a model: see "Places for models".*
- **Tests worth having:** *not written: step 9.*

## What the player sees

- **Night, the start:** snowed fields as beads of light in furrows that turn past like spokes, wires dipping as frost, fence posts, ruby and amber signal lamps low over the snow with flat pools of light, far farms with smoke, a dotted waxing moon with cloud at the upper left, the Milky Way at the right, falling snow.
- **Through the run** (progress): valley of villages (0.14), frozen lake with cracks, the moon's path and reflections (0.29), high mountains with driving snow (0.44), gorge with a river, frozen falls and first dawn colour (0.57), coast (0.70). Trains of 6 and 9 coaches pass at 0.22 and 0.52. Each region comes in from the right edge with the land itself.
- **Day:** the sun low at the right over a blue and gold sea in rows of dots, a headland with the lighthouse at the left, fishing boats.
- **Lock:** the signal lamp on that side wakes and lights the snow for about 1.7 s, and a puff of snow rises beside the board; a hard drop throws a bigger one.
- **Clear:** the clear front brightens and lifts the land, sleeping windows light up again, all signal lamps glow, and a train of 3, 5 or 8 coaches (2 more for a spin) comes from the right after about a second, reflected where there is ice or water.
- **QUAD or perfect clear:** the tunnel: 2.1 s closing, 3.8 s of wall with lamps, 2.3 s opening on the next region (within a run never past the coast); the sky stays clear for 75 s. A second one inside adds 3.4 s (12 s at most). Within 26 s after a tunnel a train of 12 coaches passes and the sky clears instead.
- **By itself:** a train or a meteor every 48 to 95 s, windows going out as it grows late, the song's break opens the tunnel. A new run begins in a short dark passage, so that the leap back to the fields is never seen.

## Files

One line each. Most numbers that decide the look are commented parameters in the schema at the top of their layer; some finer ones are still constants in the code (the next steps name those that matter). A new one that anybody may want to turn belongs in the schema.

| File | What it is |
|---|---|
| `maths.ts` | `Real`: arithmetic that a number (`num`) and a shader node both have, so a formula is written once. `ramp` and its way back `unramp`, `hash2`, `follow` |
| `tile.ts` | the relief: one repeating square of 1,024 units with hills, eroded ridges, cracks and drifts; `soften` rounds the ridges |
| `country.ts` | the six regions as formulas of distance travelled and distance away: heights, borders (`FRONT`), rows, swells, the far track, the gorge's wall |
| `journey.ts` | the clock: speed, story, borders, hours, new runs (`pending`), leaps in the dark (`leap`) |
| `hours.ts` | ten colours for each of six hours, sun and moon |
| `shared.ts` | the state all layers share (`lineOf`, `tick`) and its shader side (`regionNode`, `heightNode`, `mirrored`, `calm`, `paint`, `asShown`, `asMeant`) |
| `settlements.ts` | which farm, village, rink or fleet stands where |
| `traffic.ts`, `tunnelRun.ts` | the passing trains and the tunnel as pure logic |
| `journeyLayer.ts` … `tunnel.ts`, `scenery.ts` | the layers below |

| Layer (type `nightTrain…`) | Dots at High | Draw calls |
|---|---|---|
| `journey` (`Journey`): timetable, weather, hours | none | 0 |
| `sky` (`Sky`): dome, stars, Milky Way, moon | 8,900 | 2 |
| `meteors` (built in) | | |
| `land` (`Land`): ground mesh and the country's dots | 94,000 | 2 |
| `lights` (`Lights`): 14 places of 784 dots | 10,976 | 1 |
| `lighthouse` (`Lighthouse`): light 3,951, headland 5,200; only at the coast | 9,151 | 2 |
| `express` (`Express`): two trains of up to 14 coaches; only while one passes | 6,994 | 1 |
| `trackside` (`Trackside`): wires, posts, lamps, puffs | 7,504 | 1 |
| `snow` (`Snow`): 8,200 flakes, 3,400 of spindrift | 11,600 | 1 |
| `tunnel` (`Tunnel`): wall and masonry; only in a passage | 10,452 | 2 |
| `scenery` (`Scenery`): registered, not in the manifest; for models | | 1 each |

**Together 159,577 of the 160,000 dots allowed, 12 draw calls at most.** Whatever is added has to come out of `land.dots` (its rows stay evenly spaced by themselves). The viewer's totals with board and blocks: 40 to 43 draw calls, 610,000 to 655,000 triangles, loaded in 1.2 to 1.6 s on WebGPU and 2.5 s on WebGL 2. How much of that is the world's own building on the CPU (limit 1.2 s) was not measured.

## Looking at it

```sh
node scripts/check-world.ts night-train look quad --size 1920x810 --frames 12 --step 0.75
```

The journey goes on from shot to shot, so **put the shot you want first**. As the first shot each opens at once in its own region: `night` fields, `menu` valley, `dawn` lake, `lock` `clear` `quad` mountains, `drift` mountains, `drop` gorge, `day` coast. `lock`, `clear` and `quad` take `--progress`: 0.05 fields, 0.2 valley, 0.35 lake, 0.48 mountains, 0.62 gorge, 0.95 coast. After most other shots a `quad` shows the long train instead of the tunnel (step 2).

The lighthouse turning, as a strip: `look close --at 0,1.5,31 --target -16.5,3,0 --fov 16 --progress 0.72 --settle 12 --step 1.1` (0.95 for the full morning). Do not turn a camera further to the left or widen it: the ground ends at 47 degrees, just outside a 21:9 picture, and its edge comes into view.

### What was looked at, and what is weak in it

- `night`: very good on both backends and at low detail. `dawn` (lake): the best picture of all. `menu` (valley), 16:9: good. `drop` (gorge): good, but the falls are all alike (step 8).
- `quad`: closing, lamps and opening are good. The light of our own windows on the wall reads as a row of **grey-brown pillars**, the more so at low detail; the wall is brown fog rather than stone (step 3).
- `lock`, `clear` in the mountains: lamp, puff and train can be seen; the summits are round as dunes (step 7).
- `day`: good; the sun's halo is large and pale and its disc hardly brighter. At first light (`start` 5.05, `menu`) a band of sun glow with a hard lower edge lies under the horizon (step 6).
- The lighthouse strip: the lamp floats well above the headland; the beam turns, but is as thin as a comet's tail at first light and lost by full morning (step 5). The rose and violet dawn behind it is very good.
- The light of the fishing boats lies on the sea as round clouds of specks, not as paths (step 4).
- Lake: the reflection of a high far village is brighter and larger than the village (step 4). A dark band runs across the ice where the far track's bed lies.
- After the first clear the blocks turn orange and magenta (step 1).

**Never checked:** the music's own calls (the viewer has no song: tunnel on `section:break`, wave on `music:drop`, glitter on `music:peak`); all six regions in a row on the train's own clock, with the evening after the coast; a border between two regions followed across the picture; Ultra; pictures wider than 21:9; `npm run perf`; VR.

## Next steps, in this order

1. **Blocks stay ruby.** `stage.json`, `blocks`: `"overrides": { "hueDrift": 8 }` instead of the 34 degrees of `litGlass`, as Ink and Water has it. See: `look clear`; the pile stays red.
2. **The short passage of a new run must not count as a tunnel.** Now a QUAD in the first 26 s of a run is refused and sends the train. In `tunnelRun.ts` remember `quick` in `call()` where a passage begins (`this.brief = quick`) and end a passage in `step()` with `this.rested = this.brief ? Infinity : 0`. See: `look night quad` shows the tunnel.
3. **The tunnel's wall.** In `tunnel.ts` take the panes off the surface (the last term of `glow`) and keep them on the dots (`ours`), so that stones light up as they run through the light of our windows. Give the lower half more dots (`if (rnd() < 0.55)`, which gathers them at the lamp, to 0.4). Try `reach` 5.5 instead of 7.5, so that it is dark between two lamps. See: `look quad`, also with `--detail low`.
4. **Reflections as large as their lights.** A mirror image lies nearer than its light but should look equally large; now it is drawn up to 1.8 times too large. `mirrored()` in `shared.ts` knows the ratio (`toward`): return it as well and multiply the size of the mirror dots by it, in `lights.ts` (`size`) and `express.ts`. See: `look dawn`; the orange dashes on the ice to the right of the board become as small as the village high above them. On the sea narrow the path as well: in `lights.ts` `sideways`, 2.6 → about 1.2. See: `look day`, or the lighthouse strip, where boats pass.
5. **The lighthouse.** `lampY` 205 → about 105 (add it to the manifest; back to about 150 when a tower stands there). In `lighthouse.ts` open the beam: `width` 4.2 → about 7 degrees, with `SLICES` 20 → 15 (a mote has to be dark where it changes from one slice to the next); its light, the factor 0.62 at the end of `beamLight`, → about 1.8; the share left by day, 0.42 in `light`, → 0.75. If it still is no cone, give it a body: some forty large faint dots along its axis (`maxPixels` allows 140). It must stay a swell: `beamLook` and the flash limit see to that. See: the strip under "Looking at it", at 0.72 and at 0.95.
6. **The sun.** In `sky.ts` multiply `glare` by `smoothstep(-0.013, 0, dir.y)` (the ground ends 0.77 degrees under the horizon, and the glow shines through that gap) and lower its 0.75 to about 0.45. See: `day`, and `menu` with `start` 5.05 in the journey layer for one look (then back to 1.7).
7. **Summits.** `tile.ts`, last lines of `buildLandTile`: soften once instead of three times (`(3 * n) / 512` → `(1 * n) / 512`). Watch for saw teeth on a crest in front of the moon, which is why it is three. See: `look clear`, then `menu` and `dawn`, which are good as they are.
8. **Falls.** In `land.ts` (`plot`, `hangs`, `up`) give each its own top, width and number of threads from more numbers of `hash2(number, …)`, and let fewer plots have one (0.72 → about 0.55). See: `look drop`.
9. **Unit tests** beside the code, for behaviour:
   - `journey`: distance and speed continuous whatever the music does, change of speed bounded; regions in order and blended without going back, a new border never changes what is in view; new run and leap → `pending`; reduced motion about a fifth; the hour never runs back within a run.
   - `country`, `maths`: relief and heights repeat after `PERIOD` and are finite; wraps longer than the picture at 21:9 and 16:9; nearer dots pass faster; `unramp(ramp(x)) = x`; `wallAway` lands at the share of height asked for; the rock always behind the ledge; `toCrack` lands on a crack or does nothing.
   - `land`: `packed` equals the real density of `landDots`; rows never closer on screen than `ROW_SHOWN` (`country.ts`, not exported yet); the ground's far corners inside the dome (`HORIZON · hypot(1, EDGE)` < 1800).
   - `settlements`, `lights`: same places every time, never more than 14 in view, none appears inside the picture, lights within their pools.
   - `traffic`, `tunnelRun`: length by lines, lengthening only out of sight, a train leaves completely; tunnel times, extension, rest; the wall covers the picture while the country changes; lamps under the limit at every speed.
   - `trackside`, `snow`, `lighthouse`, sky: glow rises and falls without a jump and within the flash limit; `puffAt`, flakes, moon, sun and lighthouse stay out of the clear zone at both aspects; `beamLook` never a flash.
   - `shared`: `luminanceAsMeant` and `shownFrom` undo the host's night and the tone curve; night and morning are clearly different palettes. Dots within the budget at High and at most 1.4 times that at Ultra; every layer and slot parses.
10. **`slots.json`** from the last section.
11. **Picture and papers:** `npm run content:thumbnails -- --stages night-train` (until then a generated card is shown), its entry in `assets.json`, the rows below.
12. **Only if it helps:** two or three does trotting beside the train in the fields and the valley (`content/shared/creatures/doe.glb`, clip `Trot`, 5,216 triangles). They need a small layer of their own: poses of the clip in a texture, the gait driven by the ground they cover, feet on `heightNode`; about 7,000 dots out of `land.dots`. `snowy-owl.glb` has no skeleton and cannot fly.

Shared work that touches this world: the host's night is undone with copied numbers in `shared.ts`, in `publish()` (0.72 and 0.28), `asMeant()` and `luminanceAsMeant()` (0.13, 0.42 = 0.55 − 0.13, 0.07, the tint).

## Decisions, and why

- **One clock, one landscape.** What belongs to the land never moves over it; only the way travelled (`along`) grows. Each dot wraps on its own share of `PERIOD`, longer than the picture is wide at its distance, so parallax is free and nothing is seen to come or go.
- **Borders are lines in the land**, laid beyond the right edge and never moved again. Nothing on screen changes shape.
- **The world keeps its own hours**, the same in menus and runs: the journey is the time of day. That is why it undoes the host's night grade. Hours follow the story: 2.5 → 0, 3 → 0.1, 4 → 0.32, 4.6 → 0.5, 5 → 0.64, 5.35 → 0.84, 5.75 → 1.
- **Rows, not strewn dots.** Furrows on level ground, contours on slopes, cracks on ice, crests on the sea. Dots that would fall too close together on screen are hidden (`packed`), and the furthest are moved on to the gorge's wall and the mountains' faces, where they would otherwise be hidden behind them.
- **The tunnel is drawn on a plane just behind the board**, so it hides all of the land, and the country is changed behind it.
- **Only light, never a building**, as the owner wants no home-made models.

**Tried and dropped:** evenly strewn dots (noise); tall lamp posts with round pools (read as red balls, hence low signals with flat pools); ribs in the gorge from |sin| (pyramids in front of the train); falls placed after their depth was taken (bright patches); the SDK's `linear()` (too dark, hence `paint()`); dark colours without `asShown` (the tone curve turns navy into pure blue or black); a dome without depth test (shone through the ground); ground out to 1,760 units (pierced the dome: a bright line under the horizon); patterns in the air counted by `along` (jump once a period, hence `u.miles`); rows on level ground far away (one hard line, hence the fade from 220 to 420 units).

## Numbers that hang together

- `PERIOD` 8192 = 8 tiles = 64 fields (128) = 128 plots for falls (64) = 192 spans of wire = 960 posts = 32 or 16 village plots. Every wrap divides it.
- `RIVER` −32 + ledge 16.5 = −15.5 = the far track's bed in the gorge. The track (150 away) runs between the end of the apron (141) and the rock (170, at most 11 nearer).
- `weather.contrast` of the journey layer = `grade.contrast` in the manifest; `asShown` also counts on `toneMapping: "neutral"`.
- `HORIZON` 1200 · hypot(1, `EDGE` 1.1) must stay under the dome's 1800. `EDGE` 1.1 is enough for pictures up to 2.86 : 1.
- The meteors' `avoid` direction is the moon at −27, 14 degrees.
- Lamps in the tunnel: at least top speed ÷ `mostPerSecond` apart (22.8 ÷ 1; they stand 27.3 apart, 0.83 a second at top speed). Top speed is 1.2 · `fast`.
- `packed()` must stay the exact density of `landDots()`.
- **Music** (152 bpm, final, leave it): the tunnel section is 8 bars, 12.6 s; the world's tunnel closes in 2.1 s and stays 9.6 s, so the drop comes while its far mouth is opening. Sections: intro 8 bars, fields 16, villages 16, lake 16, pass 12 and summit 4 (builds), tunnel 8 (`break`), coast 16 and sea 16 (`drop`), outro 8. A run is not tied to them: region and song meet only in the tunnel. The song's level-crossing bell passes from left to right, the world from right to left.

## Turning it

- Brighter: `land.brightness`, `lights.brightness`, the colours in `journey.hours`. Denser: smaller `land.spacing`, more `snow.flakes`.
- Calmer: `journey.slow`, `cruise`, `fast`; `snow.swirl`; `trackside.wake` and `puff`; each layer's `calm` (the light left behind the board).
- Clears: `land.wave`; `express.coaches`. QUAD: `tunnel.inside`, `rest`. When regions come: `journey.arrivals`; without a run: `regionSeconds`.

## Text to paste

ASSET_LICENSES.md, table of section 8 (the row of the track is there already):

| `content/stages/night-train/stage.json`, `living.json`, `stage.ts`, `maths.ts`, `tile.ts`, `country.ts`, `journey.ts`, `journeyLayer.ts`, `hours.ts`, `shared.ts`, `sky.ts`, `land.ts`, `settlements.ts`, `lights.ts`, `trackside.ts`, `snow.ts`, `traffic.ts`, `express.ts`, `tunnelRun.ts`, `tunnel.ts`, `lighthouse.ts`, `scenery.ts`, `assets.json` | Night Train manifest and SDK module: the distance clock, six regions as formulas of the distance travelled, land, ice, rock and sea in rows of dots, villages as their light, wires and signal lamps, snowfall, passing trains, the tunnel, the lighthouse and a sky with its own hours (all procedural, no external models). |
|---|---|

Its line for a table of worlds: *Night Train. The window of a sleeper train: a country of points of light streams past with true parallax, from dark fields to the sea at sunrise. New in it: one landscape, written once, for shaders, lamps and tests; six regions that follow each other without a cut; passing trains and a tunnel as answers.*

How it answers the music (14 reactions, 6 calls in `living.json`): `intensity` sets the speed over many seconds; `swell` and `body` breathe through the land, the villages and the light on ice and sea; `motion` stirs the wires; `detail` and `shimmer` the snow crystals, flakes and stars; `tension` thickens snow and cloud before a drop; `release` keeps the windows warm after it; `calm` belongs to the stars. The break is the tunnel; a drop sends a wave over the land; a peak brings glitter.

## Places for models

`slots.json` is not written. The layer is `nightTrainScenery` (`scenery.ts`): it samples a model into dots that belong to the land and take its light. **It has never run with a model**: look at the first one closely. Models stand with the nose along +z; `yaw` 0 looks towards us. Heights are in units; trains, houses and lamps here are built at about one unit to the metre (the comment on `height` says a third: correct it). All of them realistic, under 500,000 faces, CC0, CC BY or CC BY-SA, never a rip. The dots have to come out of `land.dots`.

1. **Steam locomotive** at the head of every far train. Its lamps are drawn already, 1.5 and 4.1 units up at its front. Look for a complete engine with tender, dark, with rods and boiler bands that catch light. Search: "steam locomotive", "express train engine 4-6-2", "vintage locomotive". Set `ENGINE` in `express.ts` (16) to its length at that height, and `shift` to half of it.
2. **Snow-covered firs** beside the line, streaming past: the nearest tall thing, up to eighteen at a time. Look for single trees with snow on the boughs. Search: "snow covered fir tree", "winter spruce snow", "snowy pine photoscan".
3. **Village church**, where its windows (1.1 to 3.4 units up) and belfry (4.6 to 7.5) are lit already. Look for a small one with a slim tower. Search: "village church", "alpine chapel", "stone church bell tower".
4. **Small station with a clock**, one about every two minutes in the valley and the fields. Look for one storey, a canopy, a platform clock. Search: "railway station small", "old train station building", "station platform clock".
5. **Stone viaduct** under the far line in the gorge (150 away, 16.5 high). The apron in front of it (118 to 141) would hide it: `regionHeights` first needs a side valley there. Search: "stone viaduct", "railway arch bridge", "aqueduct viaduct photoscan".
6. **Lighthouse** on the headland. `scenery.ts` cannot place it yet: it needs an `at: "lighthouse"` with the foot that `lighthouse.ts` works out (`bearing · away`, drawn at 1,250 of 4,000 units). Search: "lighthouse", "old stone lighthouse", "coastal lighthouse photoscan".

The first four as layers, first guesses, never tried:

```json
[
  { "id": "engine", "type": "nightTrainScenery", "params": { "src": "/content/shared/creatures/steam-locomotive.glb", "at": "express", "height": [4.4, 4.4], "yaw": [-90, -90], "shift": 8, "dots": 5000, "dotSize": 0.16, "own": 0.35, "edge": 0.8 } },
  { "id": "firs", "type": "nightTrainScenery", "params": { "src": "/content/shared/creatures/snow-fir.glb", "at": "land", "height": [9, 17], "away": [26, 46], "spacing": 13, "regions": [0.25, 0.5, 0.15, 0.75, 0.4, 0], "dots": 900, "dotSize": 0.16 } },
  { "id": "church", "type": "nightTrainScenery", "params": { "src": "/content/shared/creatures/village-church.glb", "at": "church", "height": [10, 11], "yaw": [-30, 30], "dots": 1600, "dotSize": 0.35 } },
  { "id": "station", "type": "nightTrainScenery", "params": { "src": "/content/shared/creatures/small-station.glb", "at": "land", "height": [7, 7], "away": [24, 24], "spacing": 900, "regions": [0.5, 0.8, 0, 0.3, 0, 0.4], "yaw": [-6, 6], "dots": 4000, "dotSize": 0.11 } }
]
```

They cost 10,000, 16,200, 6,400 and 8,000 dots.
