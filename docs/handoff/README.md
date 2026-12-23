# Handoff: ten new worlds, ten tracks, two worlds reworked

For the one agent who continues. Read this first, then the file of the world you are working on. Written on 23 December 2026, when the owner went back from fifteen agents to one at a time.

## What the owner asked for

> add 10 more levels and make improvemnt on the last recentyl with savana (improve movments animals, and make them made from dots like how we have all other) and the underwater (improve the animation the dots). Also 5 agent each a new unique tracks. Lanch 10 agents each working on its own new level (we will add the 3d models at the very end). NOW FOCUS ON IMPLEMANTATION CODE GENERATION + TEST GENERATION (Once finished, only then we test and we add the improvement 3D objects)

And later: one agent at a time.

So the order is: **1. code and unit tests of everything, 2. the test phase, 3. the 3D models.** We are near the end of 1: every world is built, but some still lack tests of their own (see the table).

## Where everything stands

All ten agents stopped on 24 December 2026, just after midnight. The whole project was then checked once: lint, all three typechecks and 2,056 unit tests pass. That state is committed on `main`, world by world. Not run yet: the build, the end-to-end tests, performance, the measurement of the tracks.

| World | Folder and handoff | State |
|---|---|---|
| Valley of Giants | [valley-of-giants](valley-of-giants.md) | complete and valid (123 tests). Next: most of the giants' steps, and the answer to a landing, are not heard; the day, WebGL 2, 16:9, reduced motion and low detail still to be looked at; insects do not answer a clear |
| Sundog Coast | [sundog-coast](sundog-coast.md) | complete and valid (141 tests). Next: a small clear is hardly seen; the whale's flukes are a flat black shape by day; several states never looked at; parameters still to be written into the manifest |
| Star Atlas | [star-atlas](star-atlas.md) | complete and valid (118 tests). Next: the QUAD does not look close; the finished grid, the lock and clear strips and WebGL 2 never looked at; no `slots.json`, no `assets.json` |
| Event Horizon | [event-horizon](event-horizon.md) | complete and valid (95 tests). Next: the rocks look pasted on; WebGL 2, 16:9, reduced motion and low detail never looked at; some tests missing |
| Echo Hollow | [echo-hollow](echo-hollow.md) | complete and valid without its models (83 tests). Next: look at the states not seen with the newest code, WebGL 2 first (the bats read a float texture in the vertex stage); then tests of the bats and the components, `slots.json`, `assets.json` |
| Ink and Water | [ink-and-water](ink-and-water.md) | finished; small things left to look at |
| Painted Springs | [painted-springs](painted-springs.md) | complete and valid (184 tests), stands without models. Next: look at clears and QUAD by night, which nobody has seen; block hue |
| Night Train | [night-train](night-train.md) | complete and valid, but **no tests of its own yet** (the 40 that pass are the track's and the general ones) and **no `slots.json`**. Next: two tiny fixes (block hue, QUAD at the start of a run), the tests, then tunnel wall, lighthouse beam, reflections |
| Monsoon Terraces | [monsoon-terraces](monsoon-terraces.md) | complete and valid, but **no tests of its own yet** (the 37 that pass are the track's and the general ones). Next: put `weather` before `land` in the manifest, write the tests, then the looks never taken (WebGL 2, reduced motion, low detail, 16:9) |
| Monarch Grove | [monarch-grove](monarch-grove.md) | complete and valid (148 tests). **By day the weakest of the ten to the eye:** the floor reads as water and the clusters as autumn leaves. Next: the floor, then the strips of its motion, WebGL 2 and the settings, never looked at |

The ten tracks are finished as code and not yet measured or heard: [music.md](music.md). What is the same for every world (what the owner wants, the stage, how dots read, budgets, how to check): [making-a-world.md](making-a-world.md).

### Finished besides the new worlds

- **SDK 1.10**, all new options off by default, so existing worlds look as they did. Dots for components (`dotCloud`, `sampleModelDots`, `currents`), and for the `model` layer trails, pulses, a body under the dots, crisp and even dots, finer colours, strolling, stops on call. Documented in CONTENT_GUIDE.md (version table, sections 6.6 and 9) and PARTICLE_SURFACE_RENDERING.md, with tests beside every module.
- **Savanna Dawn**: every animal in dots (points of light at night, painted by day, about 324,000 dots), three zebra companies, six elephants, giraffes, rhinoceros and lion that walk, stop and graze. `src/stages/walkers.test.ts` follows them for minutes: nobody walks through anybody.
- **Blackwater**: water, lanterns and bait ball in its own `stage.ts`, dots that drift together, a great white that comes for the bait ball.
- **The Abyss**: its great white swam tail first; her `yaw` is now 0.
- **Shaders of dotted animals compile ahead** (`src/rendering/renderer/unveil.ts`): objects hidden by their layer mask had been left out.
- Tools: `scripts/check-world.ts` and `scripts/view-world.ts` (in CLAUDE.md).
- Documents: licences and rows of the ten tracks, the models' uses in Savanna Dawn and Blackwater.

## What is left, in order

1. **Each world**, one after the other: the next steps in its file, then `node scripts/check-world.ts <world>` and pictures by night and by day on both backends.
2. **Shared work**, better done once all worlds rest:
   - **Strokes and perspective.** `stretch` in `dotCloud` (`src/rendering/particles/dotCloud.ts`) uses only the sideways part of a direction, so a stroke that lies on the ground or flies towards the eye comes out too short and level. Right is `s.xy - p.xy * s.z / p.z` in view space. Only the new worlds and Blackwater draw strokes with it; look at each one afterwards.
   - **The blocks' hue.** `litGlass` lets it wander by 34° after clears. Most handoffs found their stack leaving the world's colour: `"overrides": { "hueDrift": 8 }` in `blocks`, as Ink and Water has it.
   - **The first half minute of a real game.** After the menus `game.daylight` takes about 14 s to fall to 0, and a world that reads it can begin the night in the wrong state. The viewer builds a world already dark and never shows this: watch every world that reads the daylight in the real game.
   - **Ultra** multiplies the counts by 1.4 (detail) and by 1.5 (particle density): 2.1 times High, about 330,000 dots a world. The worlds' own Ultra tests use a density of 1. Measure before deciding whether that needs a limit.
   - **The night's numbers.** The host dims every world material at night (`src/rendering/environments/daylight.ts`), and most new worlds undo that with numbers copied from there (0.72, 0.13, the tint). Export `DAYLIGHT` from `src/sdk/index.ts`, let the worlds use it, and say so in CONTENT_GUIDE.md (row 1.10 and section 6.1). Find the copies with `grep -nE "0\.72|0\.13|NIGHT" content/stages/<world>/*.ts`.
   - Look for leftovers: `grep -nE "console\.|performance\.now" content/stages/*/*.ts`.
3. **Documents:** a licence row for each world's own files (in its handoff), FEATURES.md (28 worlds become 38, 120 tracks become 130: the rows about distinct worlds, original music, §27 A and §40.8, and the notes at the end), README.md line 3, PROTECTED_PLAYFIELD.md (its count and its table) with `node scripts/protectedPlayfield.ts --update`, MUSIC_REACTIVE_ENVIRONMENTS.md (written by `node scripts/living-report.ts`).
4. **The test phase**, in small parts because the machine is shared:
   - `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`;
   - end-to-end tests on a fresh test build (stop your own old preview server on 4174 first);
   - every world in the game camera at progress 0 and 1, filmstrips of clears and QUADs, WebGPU and WebGL 2; Moving Sands must look exactly as before;
   - the ten tracks measured ([music.md](music.md));
   - frame times with `npm run perf`: Savanna Dawn first, because of its many dots; only measured numbers go into PERFORMANCE.md;
   - thumbnails: `npm run content:thumbnails -- --stages <ids>` for the ten and for Blackwater and Savanna Dawn, whose old pictures no longer match.
5. **Commit** after each world or shared change that passes, and push `main` to the private `origin`.
6. **The models, last.** Every world has or will have a `slots.json`: complete layers waiting for a model. Give the owner one exact list (link, author, licence, what it is for; look at the thumbnail first; only CC0, CC BY or CC BY-SA, at most 500,000 faces, nothing from a game or film). They download, `node scripts/fetch-sketchfab.ts <uid> <name> --zip <archive>` imports. REAL_ASSET_PIPELINE.md already lists checked models for the dinosaurs and for Antarctica.
7. **Clean up:** `node_modules/.tmp/` (`dottest`, `clips`, `where`, `feet.test.ts`, `vitest.*.config.ts`, `tsconfig.world-*.json`, `tsconfig.viewer.json`, `tsconfig.next.json`), `test-results/views/`, and this folder when nothing in it is needed any more.

## Rules that matter most here

- One agent at a time. Memory of the machine under 90 % (other programs' agents run on it as well); never stop a process that is not yours.
- Real models only, never creatures, plants, rocks or buildings made in code; the low-poly kit is never used.
- Moving Sands is the owner's favourite: it is not touched, and shared code must leave it as it is.
- Nothing on or over the board: no beams, rings or flares, no flashes; light stays inside the blocks.
- Nothing is taken from Tetris Effect or any other game, neither a level's look nor a tune.
- The owner's private data and the project's name never go into requests to other services.
