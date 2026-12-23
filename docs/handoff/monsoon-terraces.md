# Handoff: Monsoon Terraces

`content/stages/monsoon-terraces/`, order 26, blocks emerald (`#3ddc84`), track "Water Steps" (`music/main.ts`, 140 BPM, finished: leave `music/` and `music.test.ts` as they are). Stopped on 23 December 2026, when work went back to one agent.

**State (24 December 2026):** complete, with its own tests (141 in 12 files), looked at by night, at dawn and by day, at a clear and at a QUAD, on WebGPU and WebGL 2, with reduced motion, at low detail and at 16:9. Missing: the real game with its track, GPU time, the thumbnail, and the models. `stage.json` is the source; there is no generator. It writes out every parameter of this world's own layers, also where it equals the default in the code (`stage.test.ts` holds the two together).

What is the same for all ten worlds is in [making-a-world.md](making-a-world.md). The direction for this one stands word for word at the end of this file.

## Checks

| Check | Result |
|---|---|
| `node scripts/check-world.ts monsoon-terraces` (24 December, 00:40) | tests, types and lint pass |
| Viewer, WebGPU and WebGL 2 | no error, no warning; 42 or 43 draw calls with the board |
| `slots.json` against this world's land (`slots.test.ts`) | all places fit |

## What the player sees

- **Night:** blue-black hills left and right, cut into 45 flooded steps (the lowest lie below the picture). The moon stands on the left between drifting clouds, and the steps there mirror it, the clouds and the stars. Rain passes in curtains; near the viewer each drop leaves a ring and a tiny crown. Lanterns are carried along the banks, seven at first: they walk, rest, sink a little, turn round and swing from a hand that is not drawn. Fireflies light up company by company, drops glint along every bank, mist climbs the hills.
- **Through the run:** the rain thins (half of it at 0.4 of the run, almost none at the end). More fields are planted, 36 % at first, all at 0.9. Twelve lanterns are out from 0.2 to 0.42, none after 0.7. Violet and pink enter the lowest steps first and climb. Steam rises off the banks from 0.45.
- **Day:** silver water with clouds and sun in it, yellow-green rice, the sun low on the right, rays on the left. A storm cloud over the head of the valley keeps the middle of the picture, behind the board, dark.
- **Lock:** one large drop falls for 0.55 s into open water on that side (further out for a column near the edge), throws a crown, and its rings run to the banks. A hard drop is a little stronger.
- **Clear:** the engine's front ruffles rice, water and mist outward. After 0.35 s water comes over the banks, first near eye level, then step after step downhill: to 0.44, 0.3, 0.16 and 0 of the stair for one to four lines (0 is its foot; four lines take about 5 s).
- **QUAD or perfect clear:** the rain stops within a second. By day a dusk falls, so that lanterns can be seen at all. From 0.4 to 8.4 s about 600 lanterns light from the lowest step to the highest on both hills, each with its reflection; a third of them rise a little and settle again. They stay 3.4 s, go out over 5 s, and the rain returns over 7 s. A second QUAD keeps them 6 s longer (28 s at most) and sends more up.
- **By itself:** a gust crosses the valley every 24 to 46 s; fireflies and mist swell now and then; water runs over the top banks when a musical phrase begins; in the outro a fifth of the lanterns are set out.
- **Menus:** the valley in full daylight, as at 0.6 of a run: a quarter of the rain, four fields in five planted, the first steam.

## Changed on 24 December

- `weather` stands before `land`; `feast.dusk` (6 s) is a parameter; the same water is never hit twice running.
- **The hour is `hourNow`,** the light the run has earned without the lift a clear gives the night for a second. With the lift a QUAD at night let a moment of violet dawn into the sky. Only `written()` reads the host's own daylight, because it has to undo the host's grade.
- **`written()` is right at every hour** (within 9 %): before, bright things were up to half too dark between night and day. The dawn's colours were deepened after that, or it would have turned pastel.
- The valley has no level floor any more (`land.shape.valley.floor` [0, 0], `wander` 18), so it no longer looks like a basin in the menus; the places in `slots.json` were moved with it.
- Broader and longer rays by day, warmer sun, fresher rice, more light in the drops where the moon does not reach.
- Fireflies and lanterns are not drawn while none is lit: 12 draw calls by night, 11 by day.

## Next steps, in order

1. **Measure.** The stage takes 3 to 5 s to build in the viewer (11 s on WebGL 2), but its own work on the CPU is only about 0.6 s in Node; most of the rest is probably the compiling of shaders. GPU time was never measured. The water is the most expensive shader: 12 lamps, 6 drops, 5 trains of waves, 2 layers of rings and 3 octaves of cloud for every pixel. First things to save: `octaves: 3` in `water.ts` to 2, one of the two `RING_LAYERS`.
2. **In the real game,** with the track: does the rain stop at "the rain stops", do the lanterns of the outro come and go, does water run over the top banks on a phrase; the sound of rain, gusts and drops; the first half minute after the menus.
3. Thumbnail and documents with the shared work, then the models. **After any change to `land.shape`:** make the same change in `landShape.ts`, run the layout tool (see "Places for models"), and correct the ways in `slots.json` and `rice.fallow` (`slots.test.ts` says which no longer fit).

## Files

| File | What it is |
|---|---|
| `stage.ts` | registers the ten components |
| `valley.ts` | what the layers share (land, sky, director, uniforms), kept for each built world; steps the director |
| `director.ts` | what happens when: rain, planting, steam, wind through the run; drops, spills, gusts, the lanterns of a QUAD |
| `weather.ts` | component without a picture: runs the director, takes the call-ins, feeds the weather's sound |
| `landShape.ts`, `terraces.ts` | the hills as parameters; the hillside read in steps: levels, banks along contours, what the eye sees |
| `stair.ts`, `land.ts` | cuts the meshes along the contours; the component |
| `water.ts`, `earth.ts` | their materials: mirrors, rings, wind; banks and hillside |
| `light.ts`, `nodes.ts` | the light from night to day in plain numbers; the same for the shaders, with clouds, stars, mist, gusts, lamplight |
| `sky.ts` | component: sky and three ranges in mist |
| `field.ts` | how a step is parted into fields that are planted in turn |
| `placing.ts` | where everything drawn in dots stands |
| `rings.ts` | when and where single drops of rain fall, in plain numbers and for the shaders |
| `groundMap.ts` | the hillside's height as a small texture, so that mist can thin out where it touches the ground |
| `spillNodes.ts` | which banks water runs over now |
| `walkers.ts` | how a carried lantern moves |
| `rice.ts`, `mist.ts`, `glints.ts`, `spill.ts`, `rain.ts`, `lanterns.ts`, `fireflies.ts` | the components drawn in dots |

## Layers, dots, draw calls (High)

| Layer | Component | Draw calls | Dots |
|---|---|---|---|
| `sky` | `monsoonSky` | 2 | – |
| `land` | `monsoonLand` | 2 | – (299,000 vertices, 199,000 triangles, 9.3 MB) |
| `weather` | `monsoonWeather` | 0 | – |
| `rice` | `monsoonRice` | 1 | 24,700 blades, 18,000 of grass, 5,700 mirrored |
| `mist` | `monsoonMist` | 2 | 780 large soft ones; 12,000 grains and up to 3,600 of steam |
| `glints` | `monsoonGlints` | 1 | 13,800 along the banks, 9,200 of glitter |
| `spill` | `monsoonSpill` | 1 | 14,800 |
| `rain` | `monsoonRain` | 1 | about 12,000 |
| `lanterns` | `monsoonLanterns` | 1 | 5,500 (601 places and 12 carried, with reflections) |
| `fireflies` | `monsoonFireflies` | 1 | 520 |
| `rays` | the engine's `godRays` | 1 | – |

About 121,000 dots and 12 draw calls of its own, of 160,000 and 12 allowed: **no draw call is left.** The numbers were counted by calling the placing functions, before `fallow` took out a few hundred blades; spill, rain and lanterns are partly reckoned.

## Decisions, and why

- **One smooth hillside, read in steps.** Mesh, water, rice, banks, lanterns and spills ask the same function, so edges are contour lines that cannot cross and everything stands where it should.
- **The hills are laid out from the eye, not from a map.** Water shows only from above. `climb` gives 1.7 to 1.9 times as much mirror as bank at every distance. Land nearer than about 57 units lies below the picture; only a headset sees it.
- **One description of the sky** (the parameters of `sky`) lights dome, mirrors, mist and banks. Change a colour there and it changes everywhere.
- **Colours are written as the screen should show them.** `written()` turns them round against the night grade of the host, which cannot be switched off. Its numbers come from the SDK's `DAYLIGHT`.
- **The storm cloud and `calm` keep the middle dark,** because blocks and rice are both green. The cloud gives that dark a reason.
- **A QUAD by day makes its own dusk,** or lanterns on silver water would not be seen.
- **People are never drawn,** only what they carry, until there are models.

## Tried, and given up

- Round puffs of mist looked like cotton balls and ended in an upright line 17° beside the board. They are drawn out now (`veil.long`) and thin out towards the middle (`veil.aside`).
- Mist that did not know the ground was cut by the banks in straight lines: hence `groundMap.ts`.
- Broad rice blades looked like feathers, hard-edged lanterns like dice, warm light on the banks like gold, reflections of one long dot like worms (now five dots each).
- Plain trains of waves and an even gust laid a pattern of tiles on the water. The waves are bent twice now, and gusts come in patches.
- Borders between fields pointed at the viewer and stood upright in the picture: hence `FIELD.bend`.
- Drops of landings in the nearest water fell below the picture: hence `inPicture(…) > -0.86` in `openWaters`.

## Numbers that hang together

- `FIELD` (`field.ts`): `fieldOrder` in `placing.ts` and `fieldNode` in `nodes.ts`.
- `land.water.rings`, `RING` and `RING_LAYERS`: `rain.ts` draws the drops that make these rings.
- `weather.drop`, `.spill`, `.feast`: read by water, earth, spill, rain and lanterns, all built after `weather`. `GUST` (`director.ts`): `gustNode`.
- Lengths of shader arrays: `LAMPS` 12 (`walkers.each` × 2), `DROPS` 6, `SPILLS` 3.
- `land.shape` in the manifest = the defaults in `landShape.ts`. On it depend `rice.fallow` and every place in `slots.json`.
- Moon (-27°, 12.4° high) and sun (31°, 8.2°): `rays.sun`, and `light` in the slots. `sky.mist.density` 0.0027: `haze` in the slots.
- `HOURS`, `WATER_LEAD`, `DUSK`, `HALO`, `CLOUD_LIGHT`, `NIGHT` in `light.ts` serve TypeScript and shaders alike. The lines marked "Mirrored in" are written twice: change both.
- **Music.** `sectionStates` sets the rain by the names of the track's sections: "before the rain" 0.5, "the top terrace" 0.8, "the rain thickens" and "water steps" 1.35, "the rain stops" 0.05, "light on the water" 0.25, "emerald", "and silver" and "lanterns along the bank" 0.5; "one step down, in the rain" is left at 1. The lanterns of the outro burn 13 s, its eight bars last 13.7 s.

## Pictures looked at, and what is weak

`lock`, `clear` and `quad` run at 0.45 of the run unless `--progress` is given.

| Shot | Good | Weak |
|---|---|---|
| `night` | moonlit mirrors on the left, rain, lanterns with reflections, fireflies, mist | the right hill is quieter than the left; the rings in the dark water below the board are faint |
| `dawn` | violet and pink in sky and water, lanterns still lit | that the lowest steps lead cannot be seen in one picture; never watched as the run goes on |
| `day`, `drop` | silver and yellow-green, blocks stand out | |
| `menu` | the whole valley, sharp mirrors | |
| `lock` | drop, crown and rings show, on the hill of the column the piece fell in | easy to overlook by day |
| `clear` (two lines) | the front in rice and water, then bright threads on the banks from the fifth frame | the threads are faint by day; judge them at full size |
| `quad` | lanterns climb the hills in 8 to 9 s, with reflections, some rise | the end, when they go out and the rain returns, lies outside the strip and was never seen |

**Never checked:** `drift`, a second QUAD while the lanterns burn, `worldEvents` in the picture, everything the real track sets off, sound, GPU time, VR, the protected-playfield and other end-to-end tests, memory when worlds change.

## Turning it

All in `stage.json` unless another file is named.

- Brighter night: `sky.night.*`, `sky.moon`, `sky.calm.night`, `land.water.mirror`, `land.earth.ambient[0]`, `rice.ambient[0]`.
- Day: `sky.day.*`, `sky.calm.day`, `sky.clouds.storm.light`, `land.earth.sun`, `rice.sun`.
- Denser: `rice.blades`, `rice.grass.blades`, `mist.veil.count` and `cover`, `glints.dew.count`, `rain.counts`.
- Calmer: `weather.rain.run`, `weather.wind`, and `every` in `living.json`. Slower: `mist.life`, `lanterns.walk.speed`, `weather.spill.pace`.
- QUAD: `weather.feast` (times), `lanterns.feast` (count, light), `lanterns.rising` (share, height).

## Places for models (`slots.json`)

Seven layers, ready to paste into `stage.json` with their events (into `living.json`), most important first. Looks, search phrases and clips to look for are in the file. File names, clip names (Walk, Graze, Idle, Preen, Fly, Planting) and scales are placeholders: scales are for a model one metre tall, at 1.9 units to the metre.

| Id | What it does |
|---|---|
| `buffalo` | a cow with her calf in the bare field on the right, 73 to 77 units away, a second cow far up on the left; they graze for half a minute, take a few steps, graze again |
| `egrets` | seven white egrets in shallow water, by day; three lines or the music's break send them off for 27 s |
| `egrets-flying` | the same birds, six on a round over the left hill for 24 s when the others have gone |
| `planters` | four people in conical hats who plant backwards along the rows on the right, by day; at a QUAD they stand and look |
| `stilt-house` | on the broad step at [-73.8, -92.7], one window lit all night |
| `palms` | six near the viewer at the edges of the picture, three far up |
| `bamboo` | seven clumps in the middle distance and higher |

- The first four are drawn in dots: 20 figures, about 30,500 dots and 22,000 more of their glow, three draw calls each. Measure after putting them in.
- The second cow (left, level 17) walks in planted rice. If that looks wrong, give `rice.fallow` a third entry `[-44.4, -73.6, 9]` (x, z, radius).
- **Room, measured:** cow and calf never come nearer than 1.5 units, the planters 0.6 and 1.3. The cow's way lies 1.3 units from the bank, but the ends of her body touch it when she turns; the egrets' ways are close to their banks as well. The palm at [44.9, -39.8] stands near a level that lanterns walk along: check that.
- **The layout tool** behind these ways is `docs/handoff/monsoon-terraces/ways.test.ts.txt`; its head says how to run it (four seconds, last run 23:56). It is needed only when the land or a place changes. It reads `landShape.ts`, not `stage.json`.

## Text to paste

ASSET_LICENSES.md (the row of the track is there already; the files are listed one by one in the world's `assets.json`):

```
| `content/stages/monsoon-terraces/stage.json`, `stage.ts` and its modules, `living.json`, `slots.json`, `assets.json` | Monsoon Terraces manifest and SDK module: the hillsides and their stair of flooded steps, sky, weather, rice, mist, falling water, lanterns and fireflies, all authored; no external files | Original work for Prismfall |
```

Its line for a table of worlds: *Monsoon Terraces. Flooded rice terraces climb both sides of the board like a stairway of mirrors, at planting time, in the rains. New in it: steps cut along the contours of one hillside, each mirroring the real sky; a dawn that enters the water from below; fields planted as the run goes on; clears that spill from step to step; a QUAD that lights hundreds of lanterns from the lowest step to the highest.*

How it answers the music: `body` deepens the mirrors and the rain; `swell` lifts sky, mist and rays; `motion` sways the rice, the falling water and the fireflies' dance; `flux` drifts the mist; `detail` and `shimmer` glint in the drops along the banks, on the rice and in the rain; `accent` stirs the lanterns; `calm` brings out the fireflies; `tension` raises the wind before a drop; `release` lies on the water afterwards. A phrase sends water over the top banks, a drop a clear's front at half strength, a peak a glitter, the outro a fifth of the lanterns.

## Wishes for the engine

- The night's numbers from the SDK (already in "Shared work").
- Large soft dots that fade at the ground, in `dotCloud`: `mist.ts` had to build a material of its own on top of it.
- `section:<name>` as a trigger refuses names with spaces, while `sectionStates` takes them.
- The rays of `godRays` begin with tips that can be seen, and a component cannot dim them.

## The direction, word for word

> Fixed: id `monsoon-terraces`, name "Monsoon Terraces", `order` 26, block colour emerald around `#3ddc84`. Default track `music/main.ts` ("Water Steps", 140 BPM, 4 beats a bar, F in the in scale; copy the exact values from the stand-in file into the manifest).
>
> **The idea.** Flooded rice terraces climb the hills on both sides of the board like a stairway of mirrors, at the time of planting, in the rains. Every step holds a piece of the sky. Rain draws rings on them, water spills from step to step, mist climbs the valley, and at night people carry lanterns along the narrow banks.
>
> **The terraces.** A height function of your own (`ctx.ground.provide`): natural hills left and right with a valley falling away behind the board, cut into steps along the contours, 25 to 45 of them, their widths following the slope (narrow where steep, broad where gentle), edges flowing in long curves that never cross, each with a low bank. The water surfaces are flat mirrors: reflect the sky by an analytic gradient, with the moon, the stars, lanterns and the dawn in them; the banks are dark, wet, with a fringe of grass; young rice stands in the water in rows as fine points and short blades (dense where a terrace is planted, empty mirrors where it is not). Seen from the low camera the steps must read clearly: tilt and place the hills so that the player looks across and down onto many shining crescents, with haze separating the layers.
>
> **The dots.** Rain: fine streaks at different depths, and where they land a ring and a tiny crown of points on the water (rings drawn as dots or in the water shader, a deterministic schedule on the terraces near the viewer, statistical farther off). Water spilling over the lip of a step as strings of points that fall to the next. Mist as large, faint, slow dots drifting uphill with `currents`. Lanterns with their reflections. Fireflies over the young rice.
>
> **Night (start of a run).** Blue-black hills, moonlit mirrors between clouds, soft rain, a few lanterns moving along the banks (each walks a real path along the contours, pauses, turns, sways as if carried by a person who is not drawn), fireflies. **Through the run** the rain thins and the clouds open, more terraces are planted, dawn colours enter the water from the lowest step upward before they reach the sky's middle. **Day**: silver and emerald, sun breaking through (`godRays` far to the sides), steam rising from the banks, sharp sky in every step. The blocks are emerald too, so keep the ground behind the board dark, blue and misty, and the greens of the rice yellower and paler than the blocks.
>
> **Answers.** Lock: a drop falls into the nearest terrace on that side and its rings run to the banks. Clear: wind goes up the steps: the front ruffles mirrors and rice, and water spills over the lips in sequence from top to bottom, further for more lines. QUAD: the rain stops; within ten seconds hundreds of lanterns light from the lowest step to the highest on both sides, each with its reflection, some rising a little on the warm air before they settle; then the rain returns softly. Never a flash.
>
> **Dangers.** This is rice, not a tea plantation, and there are no buildings, people, animals or trees made in code. Steps must not alias or shimmer in the distance: fade detail with distance.
>
> **Slots.** A water buffalo with calf in the mud, egrets that stand and fly off, a stilt house with a warm window, palms and bamboo clumps, a farmer in a conical hat planting.
>
> **Tests worth having.** Terraces are level, ordered and stepped (every water surface flat to a hair, banks higher than the water, no gaps), lanterns stay on banks and out of the calm cone, lantern order in the QUAD from bottom to top, spill sequence from top to bottom, rain ring schedule bounded and seeded, water behind the board darker than a given limit in every state, and the usual ones from the brief.
