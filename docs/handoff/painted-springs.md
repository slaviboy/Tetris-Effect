# Handoff: Painted Springs

`content/stages/painted-springs/`, order 37, blocks sulphur lemon (`#ffe23e`), track "Sulphur and Sky" (102 BPM, F sharp mixolydian). **Finished as code, and it stands without the coming models.** After the last edit, on 23 December 2026: 184 of 184 tests, types and lint pass; no errors or warnings in the viewer on WebGPU and WebGL 2. Nothing is committed. What is left is looking, a few numbers, and the models.

`stage.json` is the source of the manifest. Only `slots.json` has a generator (see "Places for models"). `music/` and `music.test.ts` are the composer's and final.

## The direction

A geyser basin at the edge of a wooded plateau. By night it is seen by its heat, through the run its true colours come in from the rims to the middles, by day it is an iris in full colour. The dots are bubbles, droplets, microbial grains and heat itself. All of it is built except the following, given in full:

- **"A bison herd in the steam (the classic picture), a heron at the pool's edge, lodgepole pines and dead white trunks standing in sinter."** Models the owner will download. Their places are written and tried with stand-ins. Until the pines are there, the wooded edge of the plateau is only a hazy ridge.
- **"Water running back"** after an eruption, the last item of what a geyser should do (pulses, height, a fan of droplets on ballistic paths with drag, spray that turns to mist and drifts with the wind, water running back). Not built: there is only a skirt of splashes round each vent.
- **"White steam lit from behind", "a low sun".** Given up on purpose: a rainbow stands opposite the sun, so the sun had to go behind the viewer (see "Decisions"). The steam takes its light from the front right and the sun is not in the picture.

## What the player sees

- **Night:** on the left the great spring, a wide glowing ellipse: white-gold over the vent, then orange, magenta and violet out to a ragged rim; five smaller pools behind it. On the right a travertine hill whose steps are drawn by glowing threads of water, and on its lowest broad step the near pool. Motes rise from all of it in winding strands, cool to violet and drift away from the board. Violet steam, stars, the Milky Way slanting down on the left.
- **Through the run:** the heat goes out and the true colours come in, from the cold rims (progress 0.12) to the boiling middles (0.5), under a cold violet dawn. At 0.2 the wide fan geyser wakes; from about 0.4 three elk cross behind the great spring, one by one; at 0.6 the geyser on top of the travertine wakes; at 0.8 the steam of seven far springs stands along the foot of the plateau. In the menus and in Zen all this goes by the light instead (`arrivalAt`), so nothing is missing there.
- **Day:** a blue morning with thin cloud, both pools as irises (blue, turquoise, green, yellow, orange, rust) with runnels over pale sinter, white steam that takes the pool's colour near the water, cream and ochre travertine.
- **Lock:** a bubble swells in the pool on that side of the board, bursts, and rings spread on the water. A hard drop does it more strongly the further it fell.
- **Clear of one to three lines:** the front runs through pools, ground, heat and steam, and a geyser plays, the sides taking turns. Left: the fan, 16, 23 or 34 units high (three lines: with the grand one behind it); before the fan has woken the grand geyser stands in at about half strength. Right: the spouter, from 0.6 of the run or for three lines with the summit geyser. They last 5.2, 6.2 and 7.4 seconds.
- **QUAD or perfect clear:** the grand geyser rises to its full 69 units for 9.6 seconds, in surges of one bar each; the summit answers after 1.7 seconds. In the grand geyser's spray stands a rainbow, red outside and violet inside, made only of the drops that are at its angle. A second QUAD inside it makes it last longer.
- **By itself:** the spouter plays for 7 to 13 seconds with short pauses, the fan every 30 to 52 seconds, the summit every 44 to 78, the grand one every 58 to 96, each after bubbling up in its vent, the large ones never together. Strands of heat come and go over about a minute, grains drift out and down the runnels, water runs over the lips. In danger the spouter boils over and the pools boil harder.

## Files

Plain functions, each with its test: `basin.ts` the land (the eye, `project`, `bearing`, the calm middle, pools, travertine steps, plateau, vents, `height`); `thermal.ts` a pool by temperature (rings, heat colours, runnels, how the true colours come in); `hours.ts` the colours of night, dawn and day, and how a colour survives the engine's night; `eruption.ts` geysers as functions of time (surges, flight with drag and wind, `Fountains`, `EruptionClock`, `arrivalAt`); `bow.ts` the rainbow, from the refraction of water.

`nodes.ts` mirrors them for the shaders from the same constants: change a number in the plain file, never there. `shared.ts` is the state the layers have in common (basin, hour, wind, eruptions, rings on the water, noise), opened by the `ground` layer with its parameters. `stage.ts` registers the seven components.

| Layer | Component and file | Own draw calls | Dots at High |
|---|---|---|---|
| `ground` | `springsGround`, `ground.ts`: sinter, travertine, plateau | 1 | none |
| `sky` | `springsSky`, `sky.ts`: dome, clouds, stars | 2 | 4,800 |
| `pools` | `springsPools`, `pools.ts`: water, its heat, the grains, the bursting bubbles | 4 | 42,000 and 660 |
| `cascade` | `springsCascade`, `cascade.ts`: water over the steps | 1 | 14,000 |
| `steam` | `springsSteam`, `steam.ts`: about 330 soft banks, and their heat | 2 | none |
| `heat` | `springsHeat`, `heat.ts`: the rising strands | 1 | 58,000 |
| `geysers` | `springsGeysers`, `geysers.ts`: four geysers and the rainbow | 1 | 38,000 |
| `elk` | the engine's `model` | the engine's | 3 × 4,200 |

That is 157,460 dots of its own (the budget is 160,000) and 12 draw calls. The viewer counted 41 to 86 draw calls for the whole picture, the board included, and 1.1 to 2.8 ms on the CPU for a frame; the world was ready after 1.6 to 2.3 seconds with WebGPU and 3.3 with WebGL 2, loading included. The GPU's time has never been measured.

**Where things are**, in degrees from the view axis (left negative) and units from the eye: the great spring -28 at 115, the near pool 29 at 63, the small pools -17 to -39 at 190 to 410; the fan -21 at 160, the grand geyser -30 at 189, the summit 30 at 170, the spouter 32 at 82; the elk walk from -41 to -19 at 175 to 240.

**Where a number lives.** The numbers that decide the look are commented parameters in the schema at the top of each file; the few that are not are `JET` in `eruption.ts` (how a geyser breathes), `EYE` and `CALM` in `basin.ts`, `REDUCED` in `shared.ts` (reduced motion) and `billows` in `steam.ts`. `basin`, `thermal`, `field`, `sun`, `moon`, `wind`, `gravity`, `drag`, `spray`, `haze` and the light of the hours belong to the `ground` layer, the rest to the layer that uses it. The tests check the **defaults in the schemas**; only `stage.test.ts` and `slots.test.ts` read the manifest. So a value that is meant to stay goes into the default: written only into `stage.json`, nothing tests it.

## State

- **Done:** everything under "What the player sees", tests beside every file, `living.json`, `slots.json`, `assets.json`.
- **Half done:** the four models (places written, real ones missing); the far steam columns (step 6); the drift of the block colour (step 3).
- **Not started:** water running back to the vents; `previews/` (the manifest names `previews/thumb.jpg`, which does not exist yet); performance, end-to-end tests, VR, listening to it with its music.
- **Failing checks:** none. The helper scripts in `docs/handoff/painted-springs/` have been run but not linted (`npm run lint` covers `docs/` too).

## Next steps, in order

Pictures land in `test-results/views/`. In the viewer every clear counts as a turn, the QUAD too: `clear` alone shows the left side, `clear` after `quad` in the same call the right side. A column needs about three seconds to stand, so give the strips a `--step` of a second or more.

1. **Look at the answers by night**, which nobody has seen yet:

   ```sh
   node scripts/check-world.ts painted-springs look quad clear --progress 0 --step 1.4 --size 1920x810 --frames 6 --columns 2
   node scripts/check-world.ts painted-springs look clear --progress 0 --step 1 --size 1920x810 --frames 6 --columns 2
   ```

   Expected: a column of white-gold drops that cool to violet, with a pale moonbow a little below the middle of its height, before the dark ridge. No bow to be seen: in `shared.ts`, `setHour`, raise the night's share of `u.bow` (0.7) and lower that of `u.pale` (0.62). Column brighter than the blocks: `heatLight` in `geysers.ts` (0.72) down.
2. **Look at the right-hand answer late in a run:** the same with `look quad clear --progress 0.7 --step 1.4`. The spouter and the summit should be clear of the hill's white lips.
3. **Decide the drift of the block colour.** `litGlass` turns the hue by up to 34 degrees either way with every clear, so lemon wanders to orange and lime. Ink and Water got `"overrides": { "hueDrift": 8 }` for the same reason; put it into `blocks` in `stage.json` (not 0, which also switches off the light that travels with the change). Check with `look clear clear quad day` (three clears bring the full drift; no `menu` in between, it starts the board afresh): the pile in the last picture should still be lemon.
4. **Check the elk's gait:** `node scripts/inspect-world.ts --stage painted-springs --strides` (it needs the test build, or `--dev`), and a strip with `look close --layer elk --centre`. The clip rate should be near 1; otherwise change `walk.speed` of all three in proportion and run the tests again (they must not meet).
5. **The models**, when the owner has downloaded them: "Places for models" below.
6. **The far steam columns** look a little as if they hung on the dark slope: nothing explains their foot. The pines will stand in front of most of them, so look again after step 5. If it still shows: `far.at` in `steam.ts` (the one that shows it most is `[-172, -372, 44]`), or a somewhat quicker start of the fade in `poolAlpha`, now `up(0.08, 0.78, age)`; the quick start of the pools' own banks, `up(0, 0.22, age)`, gave them a hard lower edge.
7. **The night's numbers** (shared work, see the [README](README.md)): `NIGHT` in `hours.ts` is a copy of the engine's `DAYLIGHT` (`floor`, `dark`, `scale`, `tint`). Take those four from the SDK once it exports them; `lamp` (just under the 2.2 at which the engine lets a surface shine on) and `steps` are this world's own. `hours.test.ts` checks that the one undoes the other. The other 0.13 and 0.72 in this folder have nothing to do with the night (air drag, light, shares): leave them.
8. **In the game**, with the test phase: `content:validate`, build, end-to-end, `npm run perf`, sound on, VR; then `npm run content:thumbnails -- --stages painted-springs`.
9. **Only if there is time:** water running back. The simplest way is a wet film on the cone in `ground.ts` that follows the geyser's strength (`throwNode(u.eruptions, …)` in `nodes.ts`, asked for a few past moments) and dries over some ten seconds; no new draw call.

## Decisions, and what did not work

- **Sun and moon stand behind the viewer's right shoulder** (`sun` [116, 20], `moon` [119, 29], azimuth and elevation in degrees), because the primary bow is only seen around the point opposite the light. It then crosses the grand geyser's column, by sun at two thirds of its height and by moon just under half. The price is steam that is not lit from behind.
- **The basin lies 30 units down and the viewer stands on a hill** (`floor` -30, `hill.top` -14), so that the great spring is seen from above and reads as round. A higher floor flattens it to a line.
- **The night shows heat, not a dark day.** Lit surfaces go through `asSeen`, which undoes the engine's night so that they look as written; what glows is additive and is left to the engine. The white heat is carried by the dots: painted on the water it became a flat white disc (`mellow` 0.83).
- **The elk are shown by a binding on `visible`** (from `game.night`), not by `reveal`: `reveal` knows only the progress of a run, so the menus and Zen never showed them.
- **The clear effect is `bubbleAscent`** (as in The Abyss and Coral Shallows), because the pools bubble. It draws small rings that rise over the board. If the owner finds that too much, `fadeToLight` is the quiet one.
- **Tried, and dropped or changed:** a pool on the right behind the hill (never visible); one on the bare slope of the plateau (it floated, and now has a level terrace); a lower fan leaning far out (lost by day in the great spring's steam: it is taller and more upright now, and the pool steam thinner); the clear front brightening the steam (the whole left side went white); near-black under the animals' dots (the gaps read as spots: use the middle tone of the coat); the plain dipping early under the travertine (a ditch at its foot).

## Numbers that hang together

- **The eye.** `EYE` in `basin.ts` is the camera at the manifest's `camera.pitch` of 5. Dot sizes, the calm middle and the bow are computed from it, and **no test ties the two**: change both.
- **The music.** `JET.surge` in `eruption.ts` (2.35 s) is one bar at 102 BPM; no test ties it either. The track's two builds last eight bars, and the world answers them with `tension` on the warmth, the fan at a little over half its height at their start and the grand geyser as the drop begins (`living.json`; its cooldown of 40 s is a little longer than a drop).
- **The geysers' order.** Grand, summit, fan, spouter in `basin.geysers`; `shares` and `habits` in `geysers.ts` and the plain list `billows` in `steam.ts` follow it.
- **Heights.** Neighbours differ by more than 1.3 times (15, 32, 42, 69), and answers must grow with the lines on both sides: `clear`, `standIn` and `quad` in `geysers.ts` with the heights in `basin.ts` (`geysers.test.ts`, `basin.test.ts`).
- **Arrivals.** `habits[].from` (0.2, 0.6), the elk's binding (about 0.4), `far.from` in `steam.ts` (0.8) and the two `progress>=` events in the manifest (`stage.test.ts`).
- **The bow.** `sun`, `moon` and the grand geyser's place and height (`bow.test.ts`: it must cross the upper part of the column by both lights and never come near the board).
- **The near pool.** Its place is the travertine's `mound.aim`, and its level is that of the step named in `mound.shelf.below` (-17).
- **Dots.** Raise one `count`, lower another: `stage.test.ts` holds the 160,000.
- **Walkers.** Elk, bison and trunks share the ground behind the great spring; `slots.test.ts` follows them for ten minutes.

## Turning it

- **Brighter night:** `heat` `heatLight` 1.1; `pools` `heatLight` and `glow` 0.62; `ground` `glow` 0.42; `steam` `warmth` 0.2; `sky` `stars.brightness` 1.5.
- **Stronger day:** `pools` `paint` 1.25; `ground` `tint` 0.85; `geysers` `dayLight` 0.5. Clearer air: `ground` `hazeDensity` 0.0021, `steam` `opacity`.
- **Calmer or slower:** `geysers` `habits[].every`; `heat` `seconds` and `eddies.reach`; `ground` `wind.speed`; `pools` `flow`.
- **Rainbow:** `geysers` `bow` (`light` 2, `jet` 0.22, `pure` 0.9).

## Pictures: seen, weak, never checked

**Seen**, at 2560×1080 unless noted, in the state that stands now or one small step before it: `night`, `dawn`, `day`, `menu`, `drop` (the best picture: the grand geyser with its bow), `drift`, `lock`, `clear` on the left and `quad` with WebGPU; `night` and `quad` with WebGL 2, the same picture; night and day at low detail in 1280×720; a QUAD with reduced motion, slower and about half as high; day and night with stand-ins for all four models.

**Weak:**
- the far steam columns (step 6) and the block colour's drift (step 3);
- the fan by day is the hardest of the answers to see: white water before pale steam;
- steam never veils an animal: the `model` layer draws after it. Their legs fade into mist colour instead (`ground` in the layer);
- a model's `haze` cannot follow the hour. It is a day colour, so by night the pines will be a little paler than the ridge behind them.

**Never checked:** clears and QUADs by night; the right-hand answer to a clear; combo, back-to-back and danger; medium and ultra detail, and 16:9 at High; the elk's gait; the call-ins `music:build`, `music:phrase` and `music:calm` (the viewer has no music); anything longer than about half a minute (a test simulates 200 seconds); the game itself with its menus, HUD and sound; VR; performance.

**Wishes for the engine**, none of them needed: `DAYLIGHT` exported from the SDK; a draw order for `model` layers, so that steam can pass in front of an animal; a `haze` that follows the hour; `reveal` by light as well as by progress.

## Places for models (`slots.json`)

Complete layers, most important first. All were tried once with other models of the project and stood and walked where they should.

| Slot | What | To be tuned with the real model |
|---|---|---|
| `bison` | seven in two families on closed rounds behind the great spring, each stopping to graze twice a round; on a double or more one lifts its head, on a QUAD they walk faster | clip names (Walk, Graze, Idle are placeholders), `stride`, `occlude.color` and `tint` (they assume a dark coat, `#3d2c20`) |
| `heron` | one behind the near pool, long waits and slow steps | the same; `Preen` may not exist: use the idle |
| `lodgepole-pines` | sixteen stands along the foot of the plateau, 350 to 550 units away | best as one model of a small group; `haze.density` (0.0016) against the ridge, by night too |
| `dead-trunks` | twelve in groups of three, feet white with sinter | `occlude.color` to the bark's middle tone; turn them so that they do not look alike |

Ask for **one mesh and one material**: every dotted animal costs up to three draw calls for each of its meshes, and one more for its trail. With stand-ins of several meshes the picture came to about 405 draw calls and 6 to 7.6 ms on the CPU. `lookFor` and `search` in each entry say what to look for.

When a model is there:

```sh
node docs/handoff/painted-springs/size.mjs content/shared/creatures/bison.glb Walk     # its height, length, width, meshes, clips
node docs/handoff/painted-springs/place.mjs bison --tall 1.62 --clips Walk=…,Graze=…,Idle=…
```

`place.mjs` puts the layer and its call-ins into `stage.json` with the scales divided by the model's height and the clips renamed (`--clips none` for a model without any; `--to <file>` to look first). With `--src content/shared/creatures/bear.glb` it takes a stand-in; copy `stage.json` aside before that. Then:

1. Take the entry out of `slots.json`, and out of the list in `slots.mjs` or it will write it back.
2. In `slots.test.ts`: let `slot()` look in `stage.environment.layers` as well as in the slots; take the name out of the expected list and lower the count beneath it; put the model's length and width into `BODY` (without horns or antlers); for the trunks compare `scale` times the model's height with 9.
3. `animation.stride`: `"feet"` is for a clip that walks on the spot; leave it out when the clip carries the animal forward. Check with `inspect-world.ts --strides`. A family's speeds belong together: change the leader's in `slots.mjs` and take the numbers from there.
4. `node scripts/check-world.ts painted-springs`, then `look night day menu --size 2560x1080` and `look close --layer bison --centre`. The checker names a clip that the model does not have.

`slots.mjs` in the same folder writes `slots.json` (it reproduces the present file exactly). It is only needed to change the rounds of the bison, whose speeds, phases and stops follow from their leader's.

## Text to paste

ASSET_LICENSES.md, a row for the world's own files:

| File | Origin | Licence |
|---|---|---|
| `content/stages/painted-springs/stage.json`, `living.json`, `slots.json`, `assets.json`, `stage.ts`, `basin.ts`, `thermal.ts`, `hours.ts`, `eruption.ts`, `bow.ts`, `nodes.ts`, `shared.ts`, `ground.ts`, `sky.ts`, `pools.ts`, `cascade.ts`, `heat.ts`, `steam.ts`, `geysers.ts` and their tests | Painted Springs manifest and SDK module: the basin and its travertine steps from a height function, pools painted by temperature, heat, overflow and steam, four geysers with ballistic droplets and a rainbow worked out from the refraction of water, the sky (all procedural, no external files) | Original work for Prismfall |

In the existing row of `content/shared/creatures/elk.glb` (CC BY 4.0, WildMesh 3D), after "Frozen Kingdom on the near shore in breaks": "; in Painted Springs three of them, in dots, cross the basin behind the great spring in the second half of a run". The heading of that table lists the worlds: add Painted Springs.

For a table of worlds:

| World | Idea | New in it |
|---|---|---|
| Painted Springs | A geyser basin seen by its heat; the morning brings its true colours in, ring by ring | Colour is temperature, by night and by day; geysers whose every drop flies on its own path; a rainbow that stands only in the drops at its angle |

How it answers the music: `body` warms the pools and the streams on the steps; `swell` brightens the rising heat and lifts the steam; `motion` drives the flow of the water, over the steps too, and the climb of the heat; `flux` curls the strands; `detail` and `shimmer` are the glitter on the water and the stars; `tension` heats the springs through a build; `intensity` thickens the steam and lights the geysers; `release` makes the bow clearest after a drop; `accent` moves nothing but the bubbles over the vents. A build lets the fan play, a drop sets off the grand geyser and a wave through the pools, a phrase the small spouter; quiet passages brighten the heat.
