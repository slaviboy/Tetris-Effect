# Handoff: Night Train

`content/stages/night-train/`, order 61, blocks ruby glass (`#ff3d5a`), track "Sleeper to the Coast". **Finished, with its models in** (24 December 2026): all of the idea is drawn, both backends, 16:9, Low and Ultra have been looked at, the real game with its track as well; measured (PERFORMANCE.md, before the models) and photographed for the menus. An engine heads every train that passes, firs stand by the line, a chapel over the villages, a station goes by, a tower carries the light of the coast.

`stage.json` and `living.json` are the source, no generator is needed. Read [ADDING_LEVELS.md](../../ADDING_LEVELS.md) first: the owner's wishes, the stage, the budgets. This file only says what is special here.

**Checks** (`node scripts/check-world.ts night-train`, last run after the last edit): tests ok (12 files, 156 tests, of which 116 are this world's own: `journey`, `country`, `land`, `places`, `passing`, `beside`, `bodies`, `shared`, `stage`), types ok, lint ok. Nothing fails. The viewer prints no error and no warning on WebGPU and on WebGL 2.

## The direction it was given

In full, with what became of it.

- **Idea:** you look out of a sleeper train at night, and a country made of points of light goes by. The whole world streams sideways with true parallax: snow and track-side lamps quick in the foreground, villages in the middle, mountains hardly moving, moon and stars standing still. By morning the train reaches the sea. *Built.*
- **Journey, region flowing into region, never a cut:** 1. dark fields with a few far farm windows, fence posts of frost, telegraph wires dipping (dots of light on wire, not built poles); 2. a valley with villages: warm windows on slopes, a church hill, street lamps with small cones of falling snow; 3. a frozen lake that mirrors lights and moon, with skating-rink lanterns far out; 4. high mountains, avalanche-pale faces in dots, a pass with driving snow; 5. a river gorge; 6. the coast at dawn: long swells, fishing lamps, the first sun on water. Night is the start of a run, day is region 6. Without progress the train travels on through all regions on its own clock. *Built.*
- **A lighthouse's slow turning light, seen as a lit cone of haze far to one side, never over the board.** *Built.*
- **How:** one distance clock integrated from speed; every layer a set of dots with real places in space that wrap far outside the picture; the landscape a deterministic function of the distance, so that it can be tested and nothing pops; hills as rows of dots along contours; windows in real groupings (rows, floors, dark gaps, some going out as it grows late), no houses, only their light. *Built; since the models came, a chapel, a station and the coaches have a body too.* Slight sway and the lilt of rail joints in the near layer, optional and tiny. *Not built.*
- **Comfort:** cruise is calm, speed eases with the music over many seconds and never jerks; behind the board only far, slow, dim layers; reduced motion at about a fifth of the speed; fast dots draw out along the motion. *Built.*
- **Answers:** a landing wakes a signal lamp on that side or throws a puff of snow; a clear sends another train past on the far track, longer for more lines, its front running through the snow; a QUAD is a tunnel: over two seconds the landscape is swallowed from the front side, wall lamps pass in an even rhythm (never more than two or three a second at any speed, no strobing, inside the flash limit, steady under reduced motion), then the mouth opens on a new region under a clearing sky. *Built.*
- **Life of its own:** snowfall that streams with the speed and swirls when it slows, meteors now and then. *Built.* An owl or deer from the project's models may appear once in a while if it truly helps. *Not built: see "Next steps".*
- **Places for models:** steam locomotive or express on the far track, small station with a clock, village church, stone viaduct, snow-covered firs beside the line (streamed as instances), lighthouse. *Built, all but the viaduct: see "The models in it".*

## What the player sees

- **Night, the start:** snowed fields as beads of light in furrows that turn past like spokes, wires dipping as frost, fence posts, ruby and amber signal lamps low over the snow with flat pools of light, far farms with smoke, a full moon in dots with cloud at the upper left, the Milky Way at the right, falling snow.
- **Through the run** (progress): valley of villages (0.14), frozen lake with cracks, the moon's path and reflections (0.29), high mountains with driving snow (0.44), gorge with a river, frozen falls and first dawn colour (0.57), coast (0.70). Trains of 6 and 9 coaches pass at 0.22 and 0.52. Each region comes in from the right edge with the land itself.
- **Day:** the sun low at the right over a blue and gold sea in rows of dots, a headland with the lighthouse at the left, fishing boats.
- **Lock:** the signal lamp on that side wakes and lights the snow for about 1.7 s, and a puff of snow rises beside the board; a hard drop throws a bigger one.
- **Clear:** the clear front brightens and lifts the land, sleeping windows light up again, all signal lamps glow, and a steam train of 3, 5 or 8 coaches (2 more for a spin) comes from the right after about a second, its steam lying over the coaches, its windows reflected where there is ice or water. At the coast it runs along a dam, before the sun.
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
| `bodies.ts` | the dark surface under the dots of a model (`unitSurfaces`, `bodyMaterial`) and the dark of a coach (`coachBody`) |
| `journeyLayer.ts` … `tunnel.ts`, `scenery.ts` | the layers below |

| Layer (type `nightTrain…`) | Dots at High | Draw calls |
|---|---|---|
| `journey` (`Journey`): timetable, weather, hours | none | 0 |
| `sky` (`Sky`): dome, stars, Milky Way, moon | 8,900 | 2 |
| `meteors` (built in) | | |
| `land` (`Land`): ground mesh and the country's dots | 89,600 | 2 |
| `lights` (`Lights`): 14 places of 784 dots | 10,976 | 1 |
| `lighthouse` (`Lighthouse`): light 3,951, headland 5,200; only at the coast | 9,151 | 2 |
| `express` (`Express`): two trains of up to 14 coaches, their steam and their dark sides; only while one passes | 8,194 | 2 |
| `trackside` (`Trackside`): wires, posts, lamps, puffs | 7,504 | 1 |
| `snow` (`Snow`): 8,200 flakes, 3,400 of spindrift | 11,600 | 1 |
| `tunnel` (`Tunnel`): wall and masonry; only in a passage | 14,052 | 2 |
| `engine`, `firs`, `church`, `station`, `lighthouse-tower` (`Scenery`): the models; engine, churches and tower only while there is one | 22,800 | 2 each, the firs 3, the engine 8 |

**The world's own come to 159,977 of the 160,000 dots allowed, its models bring 22,800 more. 12 draw calls of its own at most, 17 for the models. While the tunnel's wall covers the picture only its own two are drawn (`inSight` in `shared.ts`).** The viewer's totals with board and blocks: 43 to 60 draw calls, 550,000 to 860,000 triangles, 0.9 to 1.7 ms of work a frame, built in 1.4 to 2 s. How much of that is the world's own building on the CPU (limit 1.2 s) was not measured, nor were its frame rates with the models.

## Looking at it

```sh
node scripts/check-world.ts night-train look quad --size 1920x810 --frames 12 --step 0.75
```

The journey goes on from shot to shot, so **put the shot you want first**. As the first shot each opens at once in its own region: `night` fields, `menu` valley, `dawn` lake, `lock` `clear` `quad` mountains, `drift` mountains, `drop` gorge, `day` coast. `lock`, `clear` and `quad` take `--progress`: 0.05 fields, 0.2 valley, 0.35 lake, 0.48 mountains, 0.62 gorge, 0.95 coast. A second `quad` within 26 s shows the long train instead of the tunnel.

The lighthouse turning, as a strip: `look close --at 0,1.5,31 --target -16.5,3,0 --fov 16 --progress 0.72 --settle 12 --step 1.1` (0.95 for the full morning). Do not turn a camera further to the left or widen it: the ground ends at 47 degrees, just outside a 21:9 picture, and its edge comes into view.

### What changed on 24 December, after a look at each

- **Blocks**: `hueDrift` 1.2. The drift turns colours in linear light, where a red has very little room: from 1.3 on its lit blocks flip from crimson to orange (`src/stages/hueDrift.test.ts`).
- **Tunnel**: the light of our windows is on the stones only (on the wall itself it read as brown pillars), narrower pools of lamplight, courses of masonry with more dots, rings of the lining between the lamps, a sharper mouth. The short passage in which a run begins no longer counts, so the first QUAD of a run has its tunnel.
- **Reflections** are as large as their lights; the boats' light on the sea is a path.
- **Lighthouse**: the lamp stands on the headland, the beam is a cone that turns.
- **Sun**: its glow ends at the horizon. **Summits** sharper (softened once). **Falls**: each has its own height, width and number of threads.
- **Models**: the untested defaults of `scenery.ts` were a fifth of the land's light, now 3.2; new place `at: "lighthouse"`; `express.engine` is the room for the engine.

**Checked on 24 December:** Ultra at 2560×1080; the whole journey of six minutes in the game, region after region, to the sunrise; the frame rate (PERFORMANCE.md). The moon was a waxing one before, and the lens made an egg of it so far from the middle: it is full now and drawn round on the screen (`moonPlane` in `sky.ts`).

**Never checked:** the music's own calls in the real game (tunnel on `section:break`, wave on `music:drop`, glitter on `music:peak`); the evening after the coast in a very long run (its logic is tested); pictures wider than 21:9; VR.

## Next steps

1. **Only if it helps:** two or three does galloping beside the train in the fields and the valley (`content/shared/creatures/doe.glb`, 5,216 triangles). At 13 units a second they would nearly stand still in the window. They need a small layer of their own: poses of the clip in a texture, the gait driven by the ground they cover, feet on `heightNode`; about 7,000 dots. `snowy-owl.glb` has no skeleton and cannot fly.

## Decisions, and why

- **One clock, one landscape.** What belongs to the land never moves over it; only the way travelled (`along`) grows. Each dot wraps on its own share of `PERIOD`, longer than the picture is wide at its distance, so parallax is free and nothing is seen to come or go.
- **Borders are lines in the land**, laid beyond the right edge and never moved again. Nothing on screen changes shape.
- **The world keeps its own hours**, the same in menus and runs: the journey is the time of day. That is why it undoes the host's night grade. Hours follow the story: 2.5 → 0, 3 → 0.1, 4 → 0.32, 4.6 → 0.5, 5 → 0.64, 5.35 → 0.84, 5.75 → 1.
- **Rows, not strewn dots.** Furrows on level ground, contours on slopes, cracks on ice, crests on the sea. Dots that would fall too close together on screen are hidden (`packed`), and the furthest are moved on to the gorge's wall and the mountains' faces, where they would otherwise be hidden behind them.
- **The tunnel is drawn on a plane just behind the board**, so it hides all of the land, and the country is changed behind it.
- **No building of our own**, as the owner wants no home-made models: the villages are only their light. What has a body is a real model; the one exception is the coach, and that is no more than the dark between its windows (one outline, drawn once for each coach).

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

## How it answers the music

14 reactions, 6 calls in `living.json`: `intensity` sets the speed over many seconds; `swell` and `body` breathe through the land, the villages and the light on ice and sea; `motion` stirs the wires; `detail` and `shimmer` the snow crystals, flakes and stars; `tension` thickens snow and cloud before a drop; `release` keeps the windows warm after it; `calm` belongs to the stars. The break is the tunnel; a drop sends a wave over the land; a peak brings glitter.

## The models in it

All five are one layer, `nightTrainScenery` (`scenery.ts`): it samples a model into dots that belong to the land, take its light and are carried by with it, and draws **the model's own surface under them**, dark as the snow round about (`bodies.ts`). Without that surface the land's dots shone through: an engine was a pale cloud among other dots, and the firs could not be seen at all. It is lit as the ground is, bright along the edges that turn up to the moon (`edge`), sinks into the same air and stands a little behind its own dots.

| Layer | File | What it is |
|---|---|---|
| `engine` | `steam-locomotive.glb` | the German express engine BR 01: black boiler, red wheels, 23.6 units long. Its nose is along +x in the file, so `yaw` 180 looks to the left, the way every train runs |
| `firs` | `snow-fir.glb` | one spruce under snow, 9 to 17 units, fifteen places, by region: most in the mountains, few in the fields and at the lake, none at the coast |
| `church` | `village-church.glb` | a wooden chapel with an open belfry, up to four at once, where a village has its church. Its windows and the lantern in the belfry are `lamps` |
| `station` | `small-station.glb` | the brick station of Nieborowice; its round gable window is the clock. About once in two minutes |
| `lighthouse-tower` | `lighthouse.glb` | the tower under the turning lamp: 40 units, 4,000 away, so a dozen pixels |

- **`lamps`**: lit panes of a model. A box in heights of the model from the middle of its foot (a pane at 2.65 to 3.3 units of a chapel 13.7 high is 0.193 to 0.241); its dots spread over the two longer sides, shine to all sides and pale in the morning as the villages' do. `lights.church` is 0 since the chapel brings its own light.
- **The train is measured on its engine** (`stage.test.ts` holds it): `express.engine` 24 is its length and a coupling, `engine.shift` half its length, `express.cab` 13.85 and `express.chimney` [2.4, 4.7] are where its cab and its chimney are. Another engine needs these four again.
- **Steam** (`express.steam`): fourteen puffs, three a second, two thirds of the dots wide and soft, a third fine. They stay where they were breathed out while the train runs on under them.
- **The coaches' sides** (`express.solid`) hide the land behind the windows. The windows stand on the wall (1.5 from the middle of the track), not in it.
- **At the coast the far track runs on a dam** (`onDam`, `country.ts`): the ground was always raised there, but it was coloured and moved as water, and a train with a body floated.
- To look at a station, which is rare: set its `spacing` to 70 and its `regions` to 1 for a moment.

How each was imported (`node scripts/fetch-sketchfab.ts <uid> <name>`; the uids are in their `source.json`):

- `steam-locomotive`: `--without holzschiene,eisen,boden,glass --max-texture 512 --max-triangles 24000 --stand` (rails, sleepers, ground and panes left out)
- `snow-fir`: `--max-texture 512 --stand --without "Plane*,BushBare*,SnowTree1*"`
- `village-church`: `--max-triangles 9000 --max-texture 512 --stand` (23,000 is as far as it goes; `--far` smears its boards)
- `small-station`: `--max-texture 1024 --stand`; `lighthouse`: `--max-texture 512 --stand`

Left out: a **stone viaduct** under the far line in the gorge (150 away, 16.5 high). The apron in front of it (118 to 141) would hide it, so `regionHeights` would first need a side valley there.
