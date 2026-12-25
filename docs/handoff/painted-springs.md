# Handoff: Painted Springs

`content/stages/painted-springs/`, order 37, blocks sulphur lemon (`#ffe23e`), track "Sulphur and Sky" (102 BPM, F sharp mixolydian). **Finished as code** (24 December 2026, second pass, which gave it woods, a real ground and answers that can be seen by night): every state has been looked at on both backends, at 21:9 and 16:9, at Low and with reduced motion; tests, `slots.json` and `assets.json` are written. Left for the test phase: the real game with its track, GPU time, thumbnail, the three models.

`stage.json` is the source; there is no generator. What is the same for every world is in [ADDING_LEVELS.md](../../ADDING_LEVELS.md).

## The idea it was written from

> A geyser basin at the edge of a wooded plateau. By night it is seen by its heat, through the run its true colours come in from the rims to the middles, by day it is an iris in full colour. The dots are bubbles, droplets, microbial grains and heat itself.

## What the player sees

- **Night:** the great spring on the left, white-gold over its vent, then orange, magenta and violet out to a ragged rim, five smaller ones behind it. On the right a hill of travertine whose steps are drawn by glowing threads of water, and on its lowest step the near pool. Heat rises from all of it in winding strands. Black firs on the plateau, stars, the Milky Way.
- **Through the run** the heat goes out and the true colours come in, from the cold rims (0.12) to the boiling middles (0.5), under a violet dawn. At 0.2 the fan geyser wakes, from about 0.4 three elk cross behind the great spring, at 0.6 the geyser on top of the travertine, at 0.8 the steam of far springs.
- **Day:** golden meadow, crusted pale sinter, dark firs, blue-green pools with orange rims, white geysers with a rainbow in their spray.
- **Lock:** a bubble swells in the pool on that side and bursts, rings spread on the water. **Clear:** warmth runs out from the board, up the terraces step by step and through the pools, and stays a second behind its front; a geyser plays, left and right in turns. **QUAD or perfect clear:** the grand geyser at its full 69 units for 9.6 s in surges of one bar, the summit 1.7 s later; its light falls on the front of the wood.
- **By itself:** the spouter every few seconds, the fan every 30 to 52, the summit every 44 to 78, the grand one every 58 to 96, never two large ones together; grains drift, water runs over the lips, banks of steam pass.

## What is in the folder

| Layer, in this order | Component and file | At High | Draw calls |
|---|---|---|---|
| `ground` | `springsGround`, `ground.ts`: sinter, travertine, meadow, plateau (two photographs from Poly Haven laid over the shapes) | | 1 |
| `sky` | `springsSky`, `sky.ts` | 4,800 stars | 2 |
| `woods` | `springsWoods`, `woods.ts`: firs as upright cards, eight pictures of two scanned firs with three kinds of light | 2,600 trees | 1 |
| `pools` | `springsPools`, `pools.ts` | 42,660 dots | 4 |
| `cascade` | `springsCascade`, `cascade.ts` | 14,000 | 1 |
| `steam` | `springsSteam`, `steam.ts` | about 340 banks | 2 |
| `heat` | `springsHeat`, `heat.ts` | 46,000 | 1 |
| `geysers` | `springsGeysers`, `geysers.ts` | 52,000 | 1 |
| `elk` | engine: `model` | 3 x 4,200 | engine's |

159,460 dots of its own. Plain functions with tests beside them: `basin.ts` (the land), `thermal.ts` (a pool by temperature), `hours.ts` (colours of the hours, and how a colour survives the engine's night), `eruption.ts` (geysers as functions of time), `bow.ts` (the rainbow), `wake.ts` (the warmth behind a clear's front). `nodes.ts` mirrors them for the shaders from the same constants: change a number in the plain file, never there. `shared.ts` is the state the layers have in common; `pictures.ts` loads the pictures.

**Tests** (175 with the engine's own checks): the functions above; `wake` works the shader's expression out on the CPU and compares; `woods` where trees stand and what they must not hide; `stage` the world built, played and let go; `slots` the places for models; `music` is the composer's.

## Numbers that depend on each other

- **The eye.** `EYE` in `basin.ts` is the camera at the manifest's `camera.pitch` of 5. No test ties the two: change both.
- **Sun and moon stand behind the viewer's right shoulder,** because a rainbow is only seen around the point opposite the light. Their places and the grand geyser's belong together (`bow.test.ts`).
- `JET.surge` in `eruption.ts` (2.35 s) is one bar at 102 BPM.
- **Geysers in order** grand, summit, fan, spouter in `basin.geysers`; `shares` and `habits` in `geysers.ts` and `billows` in `steam.ts` follow it. Neighbours differ in height by more than 1.3 times, except the fan and the summit, which stand on different sides.
- **The wood** keeps off pools, vents and travertine and keeps the line of sight to every spring open: `plant` in `woods.ts` takes these from the basin.
- `clearWave` in the manifest (near 20, travel 2.4) with `WAKE` in `wake.ts`: a clear must reach the terraces within its second.
- **Dots:** raise one `count`, lower another: `stage.test.ts` holds the 160,000.
- **Walkers.** Elk, bison and trunks share the ground behind the great spring; `slots.test.ts` follows them for ten minutes.

## What was tried and did not work

- A hazy ridge instead of a wood, and sinter without texture: the day looked like plastic. The pictures of real firs and two ground photographs solved it.
- A clear as a narrow band of light: not seen by night. The warmth stays behind the front.
- The grand geyser's light on the wood in its own orange: autumn trees. Cooler, and only on the front rows.
- A lower fan leaning far out (lost in the steam by day), a pool on the right behind the hill (never visible), near-black under the elk's dots (spots).

## Rebuilding the pictures

`python -I scripts/painted_springs_textures.py ground` (crust and meadow, from `assets/external/polyhaven/`) and `… firs <folder of cards> …` (the cards come from `assets/blender/scripts/tree_cards.py`; the addresses of the models are in `assets/external/polyhaven/fir_tree_01` and `fir_sapling_medium`).

## The places for models

`slots.json`, most important first: `bison` (seven in two families on closed rounds), `heron` (behind the near pool), `dead-trunks` (twelve white ones in the sinter). The world stands without them. Ask for one mesh and one material. Bring the clip names, `animation.stride`, `occlude.color` and `tint` in line with the real model, and check the gait with `inspect-world.ts --strides`.

```sh
node docs/handoff/painted-springs/size.mjs content/shared/creatures/bison.glb Walk     # its height, length, width, meshes, clips
node docs/handoff/painted-springs/place.mjs bison --tall 1.62 --clips Walk=…,Graze=…,Idle=…   # puts it into stage.json
```
