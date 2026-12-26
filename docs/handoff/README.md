# Handoff: ten new worlds, waiting for their models

For whoever continues. Read this first, then the file of the world you are working on. Brought up to date on 24 December 2026, after the test phase.

## What the owner asked for

> add 10 more levels and make improvemnt on the last recentyl with savana (improve movments animals, and make them made from dots like how we have all other) and the underwater (improve the animation the dots). Also 5 agent each a new unique tracks. Lanch 10 agents each working on its own new level (we will add the 3d models at the very end). NOW FOCUS ON IMPLEMANTATION CODE GENERATION + TEST GENERATION (Once finished, only then we test and we add the improvement 3D objects)

And later: one agent at a time; finish all levels, then say when they are ready.

So the order was: **1. code and unit tests of everything, 2. the test phase, 3. the 3D models.** 1 and 2 are done. Of 3, six worlds have their models. The other four stand without: see the first rule at the end.

## Where everything stands

| World | Its handoff file | Places kept for models |
|---|---|---|
| Valley of Giants | [valley-of-giants](valley-of-giants.md) | **done**: eight models, 14 walking giants |
| Sundog Coast | [sundog-coast](sundog-coast.md) | **done**: nine models from seven downloads |
| Monsoon Terraces | [monsoon-terraces](monsoon-terraces.md) | **done**: seven models from six downloads (the rice planters were given up: no suitable free model) |
| Ink and Water | [ink-and-water](ink-and-water.md) | **done**: six models |
| Night Train | [night-train](night-train.md) | **done**: five models |
| Echo Hollow | [echo-hollow](echo-hollow.md) | **done**: five models |
| Star Atlas | [star-atlas](star-atlas.md) | **done**, without models: the owner found it better without its four instruments |
| Event Horizon | [event-horizon](event-horizon.md) | 4, left empty: the world is complete as it is, models only if the owner wants them |
| Painted Springs | [painted-springs](painted-springs.md) | 3, left empty: the world is complete as it is, models only if the owner wants them |
| Monarch Grove | [monarch-grove](monarch-grove.md) | 1, left empty: the world is complete as it is, models only if the owner wants them |

All ten are playable, tested, measured, photographed for the menus, licensed and documented. The ten tracks ([music.md](music.md)) are measured and in range; nobody has listened to them yet. What is the same for every world (what the owner wants, the stage, how dots read, budgets, how to check): [ADDING_LEVELS.md](../../ADDING_LEVELS.md).

Done besides: SDK 1.10 (dots), Savanna Dawn in dots with zebras drawn by their stripes, Blackwater's own water, lanterns and bait ball, the great white of The Abyss turned round. The other worlds are as they were: the old and the new build were photographed beside each other on both backends, world by world, and compared pixel by pixel (Red Horizon on WebGPU only; its machines never stand the same way twice).

Since 25 December 2026 (SDK 1.11) animals and things are **solid 3D models by default** in every world, at the owner's request; dots are a choice in the settings ("Animals and objects"). What the files of this folder say about dots describes that other look. How the solid one is made: [CONTENT_GUIDE.md](../../CONTENT_GUIDE.md), section 6.7.

## What is left: the models

1. **They are downloaded** (24 December 2026, with the owner's Sketchfab token): each lies on the owner's PC as `assets/external/sketchfab/<name>/<name>.gltf.zip`, unpacked beside it in `gltf/`; git keeps only its `source.json`. The list, with link, author, licence and purpose, is in [REAL_ASSET_PIPELINE.md](../../REAL_ASSET_PIPELINE.md) under "Wanted for the ten new worlds" (35) and in the table above it (the 13 dinosaur and Antarctic rows). Another one is fetched with `node scripts/fetch-sketchfab.ts <uid> <name>`; where the token is kept stands there too.
2. **Import:** `node scripts/fetch-sketchfab.ts <uid> <name> --zip assets/external/sketchfab/<name>/<name>.gltf.zip` writes `content/shared/creatures/<name>.glb` and records the source; `--max-triangles`, `--max-texture` and `--clips` keep it small. Look at the printed clip names and the size: both are unknown until then.
3. **Read the model's page before importing** if that has not been done: a CC BY label does not make a model taken from a game clean.
4. **Place it:** the world's `slots.json` holds a finished layer for each model (and the call-ins it adds). Set its `src`, its real clip names and its scale (the scales there are for a model one metre tall), and move it into `stage.json`. The entry leaves `slots.json`. Some places have a counterpart in the world's own code that has to know the model is there: the entry says so. An animal without a walk gets one from `scripts/bake-clips.ts` (and, if it is only a sculpt, its bones from `scripts/skeleton.ts`).
5. **Look at it moving**, at night and by day, in the game's own camera: `node scripts/view-world.ts <world> close --layer <id> --centre`, then `night dawn day`. `node scripts/inspect-world.ts --stage <id> --strides` prints whether legs race or drag. A creature is judged from the strip, never from the code.
6. **Record it:** a row in [ASSET_LICENSES.md](../../ASSET_LICENSES.md) and the entry in the world's `assets.json`, the world's pictures again (`npm run content:thumbnails -- --stages <id>`), `node scripts/protectedPlayfield.ts --update`, its handoff file, and the numbers in PERFORMANCE.md if it is heavy.
7. What these ten worlds were written from is part of [ADDING_LEVELS.md](../../ADDING_LEVELS.md) now, the guide for any new level.

## Learnt in the test phase

- **Ultra is the preset the game recommends for the owner's card.** It draws about twice the dots of High (`scaledCount`: 1.4 for the detail, 1.5 for the particle density), at 1.25 times the resolution. Look at a new model there as well.
- **`mx_noise_float` is dear**: about four hundred operations a call. `bakedNoise` (SDK 1.10) reads the same noise from a small volume. Monsoon Terraces, whose sky and mirrors ask for it more than twenty times a pixel, uses nothing else.
- **A solid sky is drawn after the land** (`renderOrder` above the land's), or it is worked out for every pixel the land then covers.
- `scripts/perf.ts` waits until the world asked for is alone on screen, built for the preset asked for. Before 24 December 2026 it did not, and the game itself did not apply a change of quality to the world on screen (PERFORMANCE.md).

## Rules that matter most here

- **A finished world is not filled up.** A place kept for a model is no reason to put one there: ask first what the world lacks without it. The owner had the four instruments of Star Atlas taken out again.
- One agent at a time. Memory of the machine under 90 % (other programs' agents run on it as well); never stop a process that is not yours.
- Real models only, never creatures, plants, rocks or buildings made in code; the low-poly kit is never used.
- Moving Sands is the owner's favourite: it is not touched, and shared code must leave it as it is.
- Nothing on or over the board: no beams, rings or flares, no flashes; light stays inside the blocks.
- Nothing is taken from the original Tetris Effect (the commercial game) or any other game, neither a level's look nor a tune.
- The owner's private data and the project's name never go into requests to other services.
