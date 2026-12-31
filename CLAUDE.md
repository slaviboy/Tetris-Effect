# CLAUDE.md

Guidance for AI-assisted work on Tetris Effect, a personal browser 3D falling-block game. The owner named it after the commercial game, which these documents call "the reference game" or "the original Tetris Effect": nothing in here comes from it. Brief: `prompt.md`. Overview: [README.md](README.md). Design: [ARCHITECTURE.md](ARCHITECTURE.md). Requirement status: [FEATURES.md](FEATURES.md).

## Commands

```sh
npm run typecheck          # tsc: app, node-side files, audio worklet
npm run lint               # ESLint (also enforces content import rules)
npm test                   # Vitest unit tests
npm run test:e2e           # Playwright, installed Chrome, real GPU, one worker
npm run test:e2e:light     # the same without the tests that go through every world, in four workers
npm run test:e2e:worlds    # those tests: 4 GB of memory or more each, so never two at a time
npm run build              # content validation + typecheck + vite build → dist/
```

**Running a single test:**
- Unit tests: `npx vitest run src/game/core/engine.test.ts`. Add `-t "name"` to filter by test name.
- End-to-end: `npx playwright test e2e/smoke.spec.ts`. Add `-g "title"` to filter by title.
- `PW_DEV=1` runs the e2e tests against the dev server on 5173 instead of the test build.
- `PW_WORLDS=sundog-coast,moving-sands` keeps the tests that go through every world to these: the ones that changed.

**Other commands:**
- `npm run test:soak`: long run, `SOAK_MINUTES`, both backends.
- `npm run perf`: perf matrix; results in `perf-results/`.
- `npm run build:test`: test build in `dist-test/`, with the debug hooks.
- `npm run content:validate`: stage manifests, profiles and the campaign.
- `npm run content:record`: gameplay video of every world (transitions, play, clears 1–4) plus frame pacing, into `reference-capture/ours/`. `-- --stages <id>` for one world.
- `node scripts/inspect-world.ts --stage <id> …`: looks closely at one thing. It parks a camera beside a creature (`--layer <id> --moving --frames 12`) and films a filmstrip on a frozen clock, plays a scripted QUAD (`--game --board --quad --frames 12 --dt 50`) or a landing among other blocks (`--quad --lines 0 --piece T`, `--hover 9` to leave the piece hanging), or prints how every walking model is paced against the ground (`--strides`: a clip rate far from 1 means racing or dragging legs). `--dev` uses the dev server, `--webgl2` the other backend. **Judge animation from a filmstrip, not from the code.**

- `node scripts/view-world.ts <world> [night dawn day hours drop lock clear quad drift close]`: a quick look at one world in about ten seconds, without a build or a dev server (the real renderer and board, no menus, no audio). Prints every console error and warning. `--dots` draws animals and things in dots; `close --layer <id> --centre` travels beside a creature; `call --call <layer>.pass` films something being called in; `--stack 14` plays with a pile that high; `--full` keeps the frames of a strip in their own size; `--smooth` draws every sixtieth of a second between two of them (waves worked out live run too slowly in a strip without it); `--webgl2` is the other backend. Use it while making a world, and `inspect-world.ts` for the scripted thorough looks.
- `node scripts/view-world.ts <world> blocks --blocks knit,gold --bare` shows block designs on a small pile that is the same every time, and `node scripts/block-pictures.ts [design...]` takes the pictures of the designs that are earned (`content/shared/block-previews/`): take one again whenever its design changes.
- `node scripts/view-world.ts <world> play|film|event --mode <id>` looks at a game mode, played by the built-in player: a picture after `--seconds 20`, a strip from there on, or a strip from the moment something happens (`--event explosion`). `npx playwright test e2e/every-mode.spec.ts -g "Jelly"` plays one in the real game, from its card to its results, and leaves a picture in `test-results/modes/`.
- `node scripts/fetch-sketchfab.ts <uid> <name>`: downloads a model from Sketchfab, records its source and licence and optimises it into `content/shared/creatures/`. `--keep`, `--drop`, `--pale` and `--pieces` cut one piece out of a scan, `--lift` takes it off the ground it was scanned on, `--stand` puts it on the ground, `--paint` recolours a material, `--without` leaves materials out (in both, a name with a `*` means meshes), `--pane` sets a flat pane into a window so that it can be lit, `--nearest` parts things that stand in one file, `--cards` cuts out tufts painted on white cards whose mask is missing, `--rough` takes a mirror's shine off a coat, `--straighten` lays out a body modelled in a turn, `--shorten` draws its tail together, `--far` fuses a building of a million tiles that is only seen small, `--as` makes a second file of the same download (`scripts/model-cuts.ts`). The owner's token is in the git-ignored `.env.local` and in the user environment variable `SKETCHFAB_TOKEN`: never print it, and never write it into a tracked file, a commit or a document. Read the model's page first: a CC BY label does not make a model taken from a game clean ([REAL_ASSET_PIPELINE.md](REAL_ASSET_PIPELINE.md), "Sketchfab models").
- `node scripts/new-world.ts <id> "<Name>" --theme woods [--color #3a9cff]`: starts a new level from the working one in `content/template/` (which is never a level itself). **Read [ADDING_LEVELS.md](ADDING_LEVELS.md) before you make a level**: the whole way, and what the owner likes.
- `node scripts/models.ts search|about|look|record …`: finds Sketchfab models under a free licence, reads where they come from, photographs them, and writes licence row, `assets.json` entry and in-game credit. Needs no key.
- `node scripts/build-relief.ts <level> [--look]`: real land from the heights of the U.S. Geological Survey, as it is seen from one place, for a level to paint and light (`relief.json` in the level's folder says where; [CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 9, "Real land and a still lake"). No key needed; the heights stay in the git-ignored `.cache/relief/`.
- `node scripts/fish-model.ts <name>` (a scan of a fish, made three light bodies for shoals), `node scripts/still-model.ts <name> --triangles 4000,420` (light, still copies of an animated model, for flocks), `node scripts/build-cave.ts` (Echo Hollow's cave out of `field.ts`: run it again whenever that file changes), `node scripts/build-lake-ice.ts <folder>` (Frozen Kingdom's ice and snow out of three CC0 photographs of surfaces), `node scripts/build-cherry.ts tree|blossom|moss` (Ancient Garden's old cherry cut out of the scan of its hillside, its strands of blossom, its moss) and `node scripts/build-christmas.ts cottage|tree|sleigh|trim|moon|snow` (Christmas Eve's cottage cut out of its hillside, its spruce, Santa sat down in his sleigh, star and baubles, the full moon, the snow's surface) and `node scripts/build-forge.ts hall|hammer|furnace|cart|light|models|stuff` (Ember Foundry's hall and machines out of four scans, with the light of its fires worked out into them: run `light models` again whenever `place.ts` moves something) and `node scripts/build-eruption.ts look|maps|land|stuff` (Ember Core's volcano and the country round it, out of a scan of its first morning and public maps of heights, which `scripts/geotiff.ts` reads piece by piece: run `maps land` again whenever its `place.ts` changes) and `node scripts/build-veil.ts trees|cards` (The Veil's dead trees: the near ones as light models, all of them as pictures with fine twigs for the wood behind) and `node scripts/build-web.ts spider|thistle|meadow` (The Web's spider with joints in her legs, its thistle, and pictures of its other plants that are out of focus already) and `node scripts/build-storm.ts foam|ship` (Dark Storm's net of foam, and the Flying Dutchman out of one model: light timber and sails, her ropes as lines, the name on her stern painted over) and `node scripts/build-wilderness.ts trunks|things|caps|fungi|plants|far|tufts|floor` (Enchanted Wilderness' oaks, stump, owl, mushrooms and ferns out of fifteen scans: run `fungi` again whenever its `place.ts` moves the stump or the fallen trunk) and `node scripts/build-mars.ts look|try|land|ground|light|stand|rover|copter` (Morning on Mars: its canyon out of maps of Mars, its ground out of five scans made from the rover's photographs, NASA's rover and helicopter: run `land` again whenever its `place.ts` moves the viewer or a light, `ground` whenever a piece of the ground moves) and `node scripts/build-city.ts bare|cut|light|arches|galley|trees|shore|stars` (Eternal City: both banks of its river out of one model whose painted sunlight is taken out first, the light of its fires, moon and sky worked out by Blender, its aqueduct, galley, trees, far shore and the stars of the year 204: run `cut light` again whenever its `place.ts` moves a bank or a fire) and `node scripts/build-giza.ts pyramid|king|sphinx|sand|stars` (Ozymandias: the pyramid of Menkaure with its walls laid flat and cleaned of sky and sun, the colossus of Ramesses II set upright, a sphinx, the ripples of the sand, the stars by their place in the sky: run the step of a thing again whenever its `place.ts` moves that thing) and `node scripts/build-balloon.ts` (Dawn Patrol's balloon: a finer envelope over a balloonist's own model, with the light of its burner worked out into it) and `node scripts/build-bosque.ts` (its cottonwoods: five whole trees in autumn leaves as pictures) and `node scripts/build-rio.ts city|stars|look` and `node scripts/build-corcovado.ts summit|stuff|trees` (Open Arms: Rio de Janeiro out of its own open maps as it is seen from the level's eye, and the statue of Christ on its terrace with the light of its lamps and of the sun worked out into it: run the step of a thing again whenever the level's `place.ts` moves the viewer or that thing) and `node scripts/build-watch.ts scene|paint|pack|stars|leaves [--rough]` (Ten Thousand Li: the Great Wall out of two drone scans, maps of heights and the open map, its light worked out by Blender one source at a time: run `scene paint pack` again whenever its `place.ts` moves the viewer, first with `--rough`, which takes minutes instead of an hour; `mend` draws only pieces of the view again) and `node scripts/build-crane.ts scene|paint|pack|stars [--rough]` and `node scripts/build-shinobi.ts` (Crane Castle: Tsuruga Castle out of a scan, with its garden, a samurai and the light of moon, sun, lanterns and fires worked out by Blender; and its ninja, a scan with bones and recorded movements: run `scene paint pack` again whenever its `place.ts` moves the viewer or a light) and `node scripts/build-kingdom.ts scene|paint|air|pack|pool|fall|stars [--rough]` (The Lost Kingdom: scans of Maya stones, a wood and a pool, its light worked out by Blender, and the ways its water takes over the stones: run `scene paint air pool fall pack` again whenever its `place.ts` moves the viewer or a thing; at full size it needs 10 to 12 GB of memory). `scripts/baked-view.ts` and `scripts/bake_view.py` hold what every view painted by Blender needs: build the next one on them. `scripts/scan.ts` holds what most of them share.
- `node scripts/check-world.ts <world>`: one world without the rest of the project (its tests, its build, the manifest checks, the types and lint of its folder; about twenty seconds). `… <world> look night day` takes the pictures of `view-world.ts`. It waits while the machine is short of memory, which other programs share.

**Ports** (all `strictPort`):
- 5173 dev;
- 4173 preview and `Play.cmd`;
- 4174 e2e test build. `PW_PORT=<n>` lets the tests use another one, for a second session beside the first.

**Stale-build trap:**
- Playwright reuses any server already listening on 4174 (`reuseExistingServer: true`). After changing code, **stop the 4174 preview server**; otherwise the tests run the old build. With the server stopped, Playwright rebuilds `dist-test/` and restarts it.
- `scripts/perf.ts`, `content:thumbnails`, `content:shots` and `content:record` also reuse 4174 and only build `dist-test/` when it is missing. Run `npm run build:test`, with no stale server, before using them on new code.

**E2E behaviour:** tests fail on any console error or page error (`e2e/fixtures.ts`). They drive the game through the `window.__GAME__` debug hooks and the built-in AI (`shell.aiStep()`).

## Architecture pointers

- **`src/app/GameShell.ts`** is the orchestrator. It owns the **single `requestAnimationFrame` loop**, which runs in this order:
  1. input poll;
  2. `GameSession.update` (1 ms fixed engine ticks from timestamped inputs);
  3. event dispatch to feedback, SFX, music and the HUD store;
  4. music features;
  5. render.

  The frame limiter may skip only the render step. In VR the XR session drives the same frame function.
- **A still picture stands in for the world in every menu, the home screen included** (`appStore.picture`; `usePicture` in `src/ui/menus/WorldBackdrop.tsx`): the owner wants the menus fast. While it is there, nothing is drawn and no world is built (`StageManager.hold`), so no code or test may count on a world getting ready behind a menu: a script or test that looks at one without a game sets `interface.liveWorldPreviews` first (`showLiveWorlds` in `e2e/fixtures.ts`). A `MenuScreen` shows the chosen world's picture unless it passes `picture`; the results of a game pass null and keep the world.
- **Worlds are chosen from picture cards** (`WorldCards.tsx`), sorted into tabs by the manifest's `theme`, beside a large view of the one in focus; the older list (`WorldList` in `StageSelect.tsx`) is the second option in the settings. The owner turned down a design of thin strips of all worlds at once: they want the big cards, the tabs and the preview that games use.
- **`src/game` is deterministic and pure TypeScript.** No DOM, three.js, audio or React imports. It uses integer milliseconds, fixed-point gravity and a seeded `sfc32` 7-bag. Replays must re-simulate to the same state hash.
- **Game modes are data, and what is special about them is modifiers** (`src/game/modes/`, `src/game/mods/`): a mode is an entry in a list, a modifier a small module that any other can be combined with, and players build modes of their own from the same parts. **Read [docs/game-modes/GAME_MODES.md](docs/game-modes/GAME_MODES.md) before you change or add one.** Never change `golden.test.ts`, the deal of the challenges (`deal.ts`), the order of `GAME_ACTIONS` or an id that was played: scores, codes and replays go by them. A moving well, jelly and explosions are drawing alone; which cell is taken is decided on whole cells.
- **Progress** (`src/progress/`: points, levels, achievements, goals of the day) is read from counts of a game's events (`tally.ts`). Only the extras in `extras.ts` are earned.
- **Room on the screen** is worked out in one place, `src/app/screenLayout.ts`: where the well, the numbers, the power-ups and the buttons for the thumbs stand on a wide, a low and a high screen. Touch is `src/input/touch/`. Every menu has to work with keys, pad, mouse and finger: `e2e/touch.spec.ts` opens them all on a phone. A long text that keys should scroll carries `data-nav-scroll`.
- **Rendering reads engine state only.**
  - `src/rendering` never mutates the engine and never touches audio nodes. It consumes the `AudioFeatures` interface.
  - React is never in the frame loop. The HUD updates through a zustand vanilla store.
- **Content goes through `@game/sdk` only** (`src/sdk`).
  - Worlds live in `content/stages/<id>/`: a `stage.json` manifest, plus an optional `stage.ts` that registers components, effects or materials through the SDK.
  - They are discovered with `import.meta.glob`, at build time.
  - ESLint forbids `content/**` from importing `src/**`.
  - See [CONTENT_GUIDE.md](CONTENT_GUIDE.md).
- **VR:** `src/xr/XRManager.ts` uses its own WebGL 2 renderer for the XR session. Game state is untouched on enter and exit. VR has been tested only under IWER emulation. See [VR_ARCHITECTURE.md](VR_ARCHITECTURE.md).
- **Audio:**
  - The bus graph is in `src/audio/engine/AudioEngine.ts`.
  - Music is synthesised live from TypeScript compositions (`content/stages/*/music/*.ts`).
  - The analysis engine (`src/audio/analysis`) taps the music bus before the fader.
  - See [AUDIO_ANALYSIS.md](AUDIO_ANALYSIS.md) and [AUDIO_ASSETS.md](AUDIO_ASSETS.md).

## Conventions

- **Materials are written in TSL**: one shader codebase for the WebGPU and WebGL 2 backends. Do not require compute shaders. Keep instanced pipelines within 8 vertex buffers by packing per-instance data, as the board does.
- **Additive sprites** must set `material.fog = false` and fade with `additiveFog()` (`src/rendering/shaders/uniforms.ts`). Built-in fog draws visible rectangles on additive quads.
- **New worlds are content-only.** Add a folder under `content/stages/`. Never touch the engine, menus or scoring for a stage, and never write stage-specific React components. Run `npm run content:validate`.
- **Persisted data uses zod schemas** where every field has a `.catch()` and a default, so old or corrupt saves still parse.
  - Structural changes go in `migrateSettings` (`src/settings/schema.ts`): bump `SETTINGS_VERSION`.
  - Stage manifests carry `schemaVersion`.
  - Keep the old-save fixture tests in `src/storage/storage.test.ts` passing.
- **Tests sit next to their modules** (`foo.ts` → `foo.test.ts`). Browser flows go in `e2e/*.spec.ts`.
- **Debug hooks** (`window.__GAME__`) exist only in dev and test builds, behind the `__GAME_HOOKS__` define. Never rely on them in game code, and never ship them in production.
- **Walking creatures** (`model` layers with `walk`): the clip's ground speed must match the distance walked, or feet slide and legs race. Leave `animation.stride` out when the clip has root motion, set `"feet"` when it plays on the spot, and pick `walk.speed` so the clip rate stays near 1 (`inspect-world.ts --strides`). A model's `yaw` of 0 means "face the way the clip walks".
- **Every run begins at night.** The host grades every world material by `environmentUniforms.daylight` (`src/rendering/environments/daylight.ts`), so a world needs no work for it; what must shine through the night has to be an additive layer or brighter than white (HDR). Review worlds in both states: `inspect-world.ts --game --board --shot --progress 0` and `--progress 1`. Judge a creature's brightness there as well, in the game's own camera beside what stands around it: a close-up filmstrip shows its gait but flatters its light (Dead Acre's solid zombies looked right close up and pasted-on in the game). A world that wants more than the grade binds the same light, `game.daylight` or `game.night` (SDK 1.9): stars, fireflies and a sun that rises, as in Savanna Dawn ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 6.1).
- **Pictures of the game in README.md** come from `npm run content:readme` (test build first): take them again when a world or a menu they show changes its look.
- **Menu pictures must match the game.** Take a world's `previews/` again whenever its look changes: `npm run build:test`, then `npm run content:thumbnails -- --stages <id>`, which photographs it as it is 60 % into a run ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 12). They are all a player sees of a world until its game starts, and no test notices a stale one: The Warden's Spire showed a building that had long been replaced. `--out <dir>` photographs into a folder instead, to compare.
- **Animals and things are solid 3D models by default** (the setting "Animals and objects", `quality.objects`; the owner's wish of 2026-12-25), and in dots for who switches it. A `model` layer written for dots draws itself solid by its `solid` block ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 6.7); a component of a world's own reads `ctx.quality.objects`. Every one of them is a real model, never home-made. Judge both looks: `view-world.ts` shows the solid one, `--dots` the other.
- **Animals in dots** (`render: "particles"`), the other look: points of light in a dark world (`style: "glow"`), dabs of paint on a body that hides what is behind it in a bright one (`glowEdges` with `occlude` and `crisp`, its light bound to `game.daylight`). See [CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 6.6. Herds walk, halt and graze on rounds that cannot meet (`src/stages/walkers.test.ts`); solid ones whose way ends in view turn round there, in file (`herdRounds`).
- **Natural light** in a world is the `godRays` layer and the terrain's `caustics.style: "waves"`; `beams` are stage lights and read as stripes.
- **Ground cover** is the `grass` layer, after the `terrain` it grows on and with the same `haze`. It is planted for the game camera (a fan in front of `viewer`, from `near`); thin blades are what make it grass, so raise `count` before `width`.
- **Relighting a world** never goes through the manifest's `fog` or `grade`: they colour the blocks too, and the protected-playfield test fails. Use the layers' own colours and exposures, `terrain` `haze` and `beams` `fog` ([PROTECTED_PLAYFIELD.md](PROTECTED_PLAYFIELD.md)).
- **Visual taste:** the bar for the playfield is the reference frames in `reference-capture/frames`, read frame by frame in [VISUAL_REFERENCE_AUDIT.md](VISUAL_REFERENCE_AUDIT.md). Blocks are light-holding glass in the world's one colour (`litGlass`): dark with a lit rim at rest, a little light as they fall, full of light when they land. A landing is a swell, never a flash: the light rises in the piece over a tenth of a second, spills into the blocks around it and drains; a hard drop adds only a faint trail. **The light is in the block** (a lit body and a bright rim, in a hotter tone of the same colour): nothing is drawn around a block, no halo and no extra bloom. A clear is white blocks that stand, then dust. Never add beams, rings, flares or other invented spectacle over the board; keep colours saturated (no washed-out pastels) and bloom soft. Before calling an effect done, film it (`inspect-world.ts --game --board --quad --frames 30 --dt 17`; a landing: `--quad --lines 0 --piece T`) and put it beside the reference.
- **Nothing is locked.** Every world and every Voyage area is open from the first launch, at the owner's request; there is no unlock gate and no setting for one. A manifest's `unlock` rule is still parsed but no longer read. Voyage keeps its completion records. The one exception is things to wear that were made for it, as the owner asked for with the game modes: ten block designs and eight sets of colours for the menus open with levels and achievements (`src/progress/extras.ts`), or all at once with a switch. Never put anything there that was open before.
- **Colours of the interface** come from the custom properties under `:root` in `app.css`, never as fixed values: a player can wear another set of them (`src/config/colorSets.ts`).
- **Measurements, not estimates:** performance numbers go in [PERFORMANCE.md](PERFORMANCE.md) only when measured with `npm run perf` or `npm run test:soak`.

## Windows tooling

- **Shell:** Git Bash or PowerShell on Windows. Bash heredocs that contain nested quotes or backticks are fragile and can break the tool wrapper. Write multi-step scripts to a file in the scratchpad and run that file instead.
- **Python file writes:** text mode writes CRLF on this machine, but the repository is LF (`.gitattributes`). Use `open(path, 'w', encoding='utf-8', newline='')`.
- **Run Vitest from `D:/…` with an upper-case drive letter** (`cd "D:/Projects/Web/TetrisEffect"`). When the working directory is `d:\…`, every test file fails before collecting with `Cannot read properties of undefined (reading 'config')`: the lower-case path loads a second copy of the runner. The shell tool sometimes resets to the lower-case path.
- **Node cannot run `src/**` TypeScript directly** (extensionless imports). For quick experiments, use a temporary Vitest file and delete it before committing. `node:fs` imports also fail the app typecheck.
- `scripts/*.ts` run with plain `node`.

## Git

- **One private remote.** `origin` is the private GitHub repository `slaviboy/Tetris-Effect`, the backup and the way the laptop gets the code. Push `main` (and any new tags) after each commit. Never make it public, never add another remote.
- Commit after each coherent, tested unit of work, never with failing typecheck or tests.
- End every commit message with the Co-Authored-By line used in `git log`. Currently: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Hard rules

- No assets, audio or code from the original Tetris Effect (the commercial game) or any other game. Do not imitate specific copyrighted compositions.
- No VLC code. VLC was studied for research only, and its visualisers are GPL.
- Never deploy publicly. Remote access needs HTTPS plus real server-side access control; see [DEPLOYMENT.md](DEPLOYMENT.md). Never disable browser security features as a workaround.
  - `.github/workflows/deploy.yml` is prepared but dormant: manual runs only, its `deploy` box off by default, and GitHub Pages disabled for the repository. A Pages site is public even from a private repository. Never enable Pages or run with `deploy` ticked without the owner's explicit decision, and only after the fan-made placeholder models are swapped out.
- No analytics, trackers, ads or external network calls.
- Record every new asset's source and licence in [ASSET_LICENSES.md](ASSET_LICENSES.md).
