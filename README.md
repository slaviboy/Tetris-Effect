# Tetris Effect

A personal 3D, music-reactive falling-block puzzle game for the browser, made to be played daily on one PC. It carries the name of the commercial game it was inspired by and nothing else of it: worlds, music, sounds, blocks and code are its own. It stays private. The gameplay is guideline-style play with the seven standard tetrominoes, SRS rotation with wall kicks, a 7-bag randomiser, hold, next queue and lock delay. Around the playfield, each world has its own 3D environment, block material, particles, creatures, music and sound design. The music is original and synthesised live in the browser; only Christmas Eve plays old carols, in settings of our own, one track of Morning on Mars is built on a rhythm and three notes by Gustav Holst, one of Eternal City on the song of Seikilos, the oldest one that has come down whole, one of Dawn Patrol sets a song of 1868, two of Open Arms set a march by Chiquinha Gonzaga (1899) and a tango by Ernesto Nazareth (1909), one of Ten Thousand Li the old song of Meng Jiangnü, who wept until the Great Wall fell down, and one of Crane Castle Rentarō Taki's "Kōjō no Tsuki" (1901), about the moon over a ruined castle. There are no recorded stems and no DAW projects. There are 43 [modes](#modes), from Marathon and Sprint to blocks with six or three sides, bombs, soft blocks and a well that stands on its head, a new challenge every day, and a workshop for modes of your own. There are 49 worlds, one folder each under `content/stages/`. Folded Sky is one of them: a content-only world added to prove the content system can grow without engine changes. Optional immersive VR runs through WebXR.

Stack: TypeScript, React 19, Vite 8, three.js r187 `WebGPURenderer` (WebGPU with automatic WebGL 2 fallback, materials in TSL), Web Audio, Zustand, zod, idb (IndexedDB), Vitest and Playwright.

## Screenshots

![Savanna Dawn: zebra, giraffes, elephants and a lion around the playfield as the sun comes up](docs/screenshots/savanna-dawn.jpg)

| | |
|---|---|
| ![Moving Sands: a caravan of light under the Milky Way](docs/screenshots/moving-sands.jpg)<br>Moving Sands | ![The Abyss: jellyfish and shoals of fish in shafts of light](docs/screenshots/the-abyss.jpg)<br>The Abyss |
| ![Northern Lights: four rows clear at once over a lake that mirrors the sky](docs/screenshots/northern-lights.jpg)<br>Northern Lights, as four rows clear | ![The Warden's Spire: the dark tower and its searching eye](docs/screenshots/wardens-spire.jpg)<br>The Warden's Spire |
| ![The Last Frontier: a frontier town at dusk](docs/screenshots/last-frontier.jpg)<br>The Last Frontier | ![Golden Steppe: horses at full gallop in the last hour of sun](docs/screenshots/golden-steppe.jpg)<br>Golden Steppe |
| ![Frozen Kingdom: a wall of ice between the mountains, first sun](docs/screenshots/frozen-kingdom.jpg)<br>Frozen Kingdom | ![Christmas Eve: a great lit tree, a snowed-in cottage and the full moon over a white valley](docs/screenshots/christmas-eve.jpg)<br>Christmas Eve |
| ![The Veil: a giant stag stands in a drowned wood, the moon between his antlers](docs/screenshots/the-veil.jpg)<br>The Veil | ![Ancient Garden: a weeping cherry in full blossom over a pond, a pagoda behind the woods](docs/screenshots/ancient-garden.jpg)<br>Ancient Garden |
| ![Ember Core: the first night of a volcano, rivers of lava on both sides of the playfield](docs/screenshots/ember-core.jpg)<br>Ember Core | ![Ember Foundry: an old forge by night, a steam hammer and a furnace of eight fires](docs/screenshots/ember-foundry.jpg)<br>Ember Foundry |
| ![The Web: a wasp spider beside the playfield, in a web full of dew that glitters in the morning sun](docs/screenshots/the-web.jpg)<br>The Web | ![Dark Storm: lightning strikes the masthead of the Flying Dutchman](docs/screenshots/dark-storm.jpg)<br>Dark Storm, just after four rows cleared |
| ![Enchanted Wilderness: a stag calls in the moonlit mist while the mushrooms on an old stump light up](docs/screenshots/enchanted-wilderness.jpg)<br>Enchanted Wilderness, just after four rows cleared | ![Wall of Sand: a wall of dust rolls towards an old airliner in the desert](docs/screenshots/wall-of-sand.jpg)<br>Wall of Sand |
| ![Morning on Mars: the rover Perseverance in a canyon at blue sunrise, a whirlwind behind it](docs/screenshots/morning-on-mars.jpg)<br>Morning on Mars, just after four rows cleared | ![Alpine Horizon: the first sun on the Tetons, mirrored in a lake](docs/screenshots/alpine-horizon.jpg)<br>Alpine Horizon |
| ![Eternal City: Rome by night from the river, a fire on every post of the quays, a galley under the Milky Way](docs/screenshots/eternal-city.jpg)<br>Eternal City | ![Night Train: a steam express crosses a snowed-in valley under the full moon](docs/screenshots/night-train.jpg)<br>Night Train |
| ![Ozymandias: a colossus sunk in a dune by night, and the lost white casing of a pyramid shining through](docs/screenshots/ozymandias.jpg)<br>Ozymandias, just after four rows cleared | ![Star Atlas: the constellations of an old star chart around the playfield](docs/screenshots/star-atlas.jpg)<br>Star Atlas |
| ![Dawn Patrol: hot-air balloons over a sea of mist before sunrise, alight like lanterns](docs/screenshots/dawn-patrol.jpg)<br>Dawn Patrol, just after four rows cleared | ![Open Arms: fireworks over Rio de Janeiro on the last night of the year, the statue of Christ beside the playfield](docs/screenshots/open-arms.jpg)<br>Open Arms, just after four rows cleared |
| ![Ten Thousand Li: signal fires on the watchtowers of the Great Wall by night, from tower to tower to the far ridge](docs/screenshots/ten-thousand-li.jpg)<br>Ten Thousand Li, just after four rows cleared | ![Crane Castle: the full moon over the dark roofs of a Japanese castle, and a samurai beside his fire in front of cherry trees in blossom](docs/screenshots/crane-castle.jpg)<br>Crane Castle, just after four rows cleared |
| ![The Lost Kingdom: quetzals fly past the painted temple of a Maya city, a stream falls out of its gate into a green pool](docs/screenshots/lost-kingdom.jpg)<br>The Lost Kingdom, just after four rows cleared | ![Choosing one of the 49 worlds from picture cards, the one in focus large beside them](docs/screenshots/worlds.jpg)<br>Choosing one of the 49 worlds |
| ![Earthlight: a crater on the Moon in the blue light of the full Earth, the first sun on its rim, and a high veil of dust where a stone has fallen](docs/screenshots/earthlight.jpg)<br>Earthlight, just after four rows cleared | ![Broken Skyline: a mushroom cloud rises over a burning, bombed city in the rain, a red sun in the smoke](docs/screenshots/broken-skyline.jpg)<br>Broken Skyline, just after four rows cleared |
| ![The main menu](docs/screenshots/main-menu.jpg)<br>Main menu | |

Some of the modes, and what goes with them:

| | |
|---|---|
| ![The page Modes: a plain list in tabs, and under the mode in focus what it is, how hard and how long](docs/screenshots/modes.jpg)<br>Choosing a mode | ![The same with the new menus: a card for each mode, and beside them a well in which the mode in focus plays itself](docs/screenshots/modes-new.jpg)<br>The same with the new menus |
| ![Gravity Flip: the stack has fallen to the top of the well, and pieces rise to it from below](docs/screenshots/mode-gravityFlip.jpg)<br>Gravity Flip | ![Darkness: only a small light around the falling piece shows the stack](docs/screenshots/mode-darkness.jpg)<br>Darkness |
| ![Purification: infected blocks glow green at the bottom of the stack, and beside the well stands when the infection spreads](docs/screenshots/mode-purification.jpg)<br>Purification | ![Mystery: a surprise makes every piece twice as large, and beside the well stands which one it is and how long it lasts](docs/screenshots/mode-mystery.jpg)<br>Mystery |
| ![Hexagons: blocks with six sides in Coral Shallows, in a well whose walls follow them](docs/screenshots/mode-hexagons.jpg)<br>Hexagons, here in Coral Shallows | ![Triangles: blocks with three sides in Folded Sky, in a well with a floor of zigzags](docs/screenshots/mode-triangles.jpg)<br>Triangles, here in Folded Sky |
| ![Bomb: four rows clear, and the three bombs in them take a round, a cross and a square of blocks along](docs/screenshots/mode-bomb.jpg)<br>Bomb | ![Making a mode: a row for each of the modifiers, off or as strong as you like](docs/screenshots/mode-maker.jpg)<br>Making a mode |
| ![The progress screen: level, goals for today and what is nearest](docs/screenshots/progress.jpg)<br>Progress | |

<img src="docs/screenshots/phone-marathon.jpg" width="240" alt="The game on a phone held upright, with the next pieces in a row above the well"> The same game on a phone.

`npm run content:readme` takes all these pictures again.

## Requirements

| Need | Version / note |
|---|---|
| Node.js | 22 or newer (`engines.node` is `>=22` in `package.json`) |
| Browser | Current Chrome or Edge. WebGPU is used when available, and WebGL 2 otherwise. VR needs a WebXR-capable browser and headset. |
| Blender (optional) | 5.2, only for regenerating 3D assets with `npm run assets:blender`. Set `BLENDER_PATH` if it is not at `C:/Program Files/Blender Foundation/Blender 5.2/blender.exe`. Playing never needs Blender. |
| ffmpeg (optional) | Only for `npm run audio:encode`, when adding recorded music. Put it on `PATH` or set `FFMPEG_PATH`. |

## Quick start

**Play (Windows):** double-click `Play.cmd` in the repository root. It:

1. installs dependencies if `node_modules/` is missing;
2. builds the game if `dist/` is missing (`Play.cmd --rebuild` forces a fresh build after updating the code);
3. serves the production build with `vite preview` on http://localhost:4173;
4. opens Chrome (or Edge) in app mode with its own profile under `%LOCALAPPDATA%\Tetris Effect\chrome-profile` (the profile of the game's first name, Prismfall, moves there by itself).

That profile keeps its own saves, separate from your normal browser window. See [Saves and data](#saves-and-data). The server keeps running in a minimised "Tetris Effect server" window after you close the game; close that window to stop it (the next `Play.cmd` starts it again).

**On another PC (the laptop):** clone the private GitHub repository (`gh repo clone slaviboy/Tetris-Effect`), then run `Play.cmd` there. See [DEPLOYMENT.md](DEPLOYMENT.md#on-another-pc-the-laptop).

**Develop:**

```sh
npm install
npm run dev          # http://localhost:5173
```

Other common commands:

```sh
npm test             # unit tests (Vitest)
npm run test:e2e     # browser tests (Playwright, installed Chrome, real GPU)
npm run build        # typecheck + production build into dist/
npm run preview      # serve dist/ on http://localhost:4173
```

All three ports use `strictPort`. If a port is taken, the server refuses to start rather than moving to another port, because a different port would also mean a different save.

## npm scripts

| Script | What it does |
|---|---|
| `dev` | Vite dev server on http://localhost:5173 with hot reload. The dev/test debug hooks are enabled. |
| `typecheck` | `tsc --noEmit` for the app, the Node-side files (scripts, configs) and the audio worklet. |
| `lint` | ESLint over the repository. It also enforces that `content/` imports only `@game/sdk`, `three` and `three/tsl`. |
| `test` | Vitest unit tests (`src/**/*.test.ts`, `content/**/*.test.ts`, `scripts/**/*.test.ts`). |
| `test:watch` | Vitest in watch mode. |
| `test:e2e` | Playwright end-to-end tests in the installed Chrome. They run against a test build served on http://localhost:4174, which is built and started automatically when nothing is listening there. `PW_DEV=1` targets the dev server instead. |
| `test:e2e:light`, `test:e2e:worlds` | The same tests in two halves: everything but the tests that go through every world, four at a time, and those, one at a time (each takes 4 GB of memory or more). `PW_WORLDS=<id>,<id>` keeps them to the worlds that changed. |
| `test:soak` | Long-run stability test (`playwright.soak.config.ts`, `e2e/soak.spec.ts`). The AI plays Zen for `SOAK_MINUTES` (default 30) on each backend, WebGPU and WebGL 2, and switches world every five minutes. Results go to `perf-results/soak-*.json`. |
| `content:validate` | Validates every stage manifest, reactivity profile and the Voyage campaign (`src/stages/content.test.ts`). |
| `prebuild` | Runs `content:validate` automatically before `build`. |
| `build` | `typecheck`, then a production build into `dist/`. The debug hooks are compiled out. |
| `build:test` | Builds into `dist-test/` with the debug hooks (mode `test`). Used by the e2e, perf and capture scripts. |
| `preview` | Serves `dist/` on http://localhost:4173. |
| `perf` | Performance matrix (`scripts/perf.ts`): plays Zen with the AI across resolutions, presets, backends and stages, and writes `perf-results/perf-*.json`. Needs a test build. See [PERFORMANCE.md](PERFORMANCE.md). |
| `assets:blender` | Runs the Blender generators headless and optimises the GLBs into `content/` (meshopt geometry, WebP textures). Needs Blender 5.2. |
| `content:thumbnails` | Photographs each world as it looks in play for the menus, into `content/stages/<id>/previews/`. Run it again when a world's look changes. |
| `content:readme` | Takes the pictures of this README again, into `docs/screenshots/`: real games in many worlds and some modes, played by the built-in player, the menus, and the game on a phone. Needs a test build. |
| `content:shots` | Captures acceptance screenshots of every world (default output `docs/acceptance/`). |
| `audio:encode` | Encodes WAV masters from `assets/audio/` into Ogg Opus in `content/stages/<id>/music/`. Needs ffmpeg. |

To run one test file: `npx vitest run src/game/core/engine.test.ts`, or `npx playwright test e2e/smoke.spec.ts`.

## Modes

**Play** in the main menu lists Marathon, Sprint, Ultra, Zen, Practice, Hexagons and Triangles, and its last entry, **Modes**, leads to all the others, in tabs. **Settings → Interface → Menu style** puts on the new menus instead: a card for every mode, a well beside the cards in which the mode in focus plays itself, and more to see before and after a game. Everything is in both.

Every mode has a world it is at home in and settings of its own, such as its length, the speed, power-ups or which way the keys go in a well that is turned. The world can be swapped for any other. Each combination of settings has its own high scores, with replays.

| Tab | Modes |
|---|---|
| Today | The **daily challenge**, one for the whole day, and **random challenges**: each has a code of five letters and digits, and whoever types it in gets the same one |
| My modes | What you put together yourself |
| Classic | **Marathon**, **Sprint**, **Ultra**, **Endless**, **Time Attack** (every task buys you time), **High Score** (so many pieces and no more), **Hexagons** and **Triangles** (the same game with other blocks, in a well whose edge follows their shape; the floor of Triangles folds over when a line goes, and it has short straight pieces, or long and bent ones for experts). **Voyage**, the journey through the worlds, has its own entry in the main menu |
| Relax | **Zen** and **Practice**, which never end, **Jelly** (soft blocks that sink into the gaps), **Floating** (pieces like balloons) |
| Challenge | **Master** (pieces are down before you blink), **Narrow Well**, **Survival** (rows come up from below), **Countdown** (blocks with time inside), **Target Hunt**, **Purification** (an infection that spreads), **Combo**, **Challenge** (fifteen tasks), **Perfect Clear** (puzzles that end with an empty well), **Colour Challenge**, **Shape Challenge** |
| Chaos | **Mystery** (a surprise every few pieces), **Upside-Down**, **Mirror**, **Gravity Flip**, **Bomb**, **Double Trouble** (two pieces at once) |
| Experimental | **Invisible**, **Darkness**, **Giant**, **Tiny**, **Earthquake**, **Slippery**, **Sticky**, **Speed Burst**, **Rotating Board**, **Randomizer**, **Reverse Queue**, **Chain Reaction**, **Unstable Stack** |

**Modes of your own:** choose any of 27 modifiers and how strong each of them is, the size of the well, the pieces that come, the speed, the goal or time limit, the power-ups, the world and the blocks. With the new menus, a well beside it plays what you have so far. They are saved with your settings and have their own high scores.

**Power-ups:** a mode that has them takes three of nine along: slow motion, freeze, bomb, line cleaner, shuffle, gravity control, shield, double points and clear screen. Clearing lines fills the energy that they cost, and each needs a while before it can be used again. Games with power-ups have score tables of their own.

**Progress** (main menu): every game brings points for your level. There are 72 achievements, at least one for each mode, three small goals a day, and statistics for every mode. Levels and achievements open extras: ten block designs and eight sets of colours for the menus. Worlds, modes and all other blocks are open from the start, and **Settings → Interface → Open all extras** opens the extras too.

A guide for changing modes or adding one is in [docs/game-modes/GAME_MODES.md](docs/game-modes/GAME_MODES.md).

## Controls

All gameplay controls can be rebound in **Settings → Controls** (keyboard and controller) and **Settings → VR**. Each action holds up to two bindings. Conflicts within the same context can swap or replace, and Pause, Confirm and Back can never be left unbound.

| Action | Keyboard | Controller (standard layout) | VR controllers |
|---|---|---|---|
| Move left / right | ← / → | D-pad left / right, left stick | Either thumbstick left / right |
| Soft drop | ↓ | D-pad down, left stick down | Either thumbstick down |
| Hard drop | Space | D-pad up | Right A, right thumbstick up |
| Rotate clockwise | ↑, X | Cross / A | Right trigger |
| Rotate counter-clockwise | Z, Left Ctrl | Circle / B, Square / X | Left trigger |
| Rotate 180° (always in Hexagons and Triangles, elsewhere off until enabled in Gameplay settings) | A | Triangle / Y | unbound |
| Hold | C, Left Shift | L1 / LB, R1 / RB | Either grip |
| Power-ups 1, 2 and 3 (in modes that have them) | 1, 2, 3 or Q, W, E | L2 / LT, R2 / RT, either stick pressed | Right B, right thumbstick press, left thumbstick up |
| Pause | Esc, P | Options / Menu | Left Y, left thumbstick press |
| Mute and unmute (also the speaker at the top of the screen) | M | Touchpad / Share | unbound |
| Practice: undo | Backspace | Create / View | Left X |
| Practice: reset board | R | unbound | unbound |
| Confirm (menus) | Enter, Num Enter | Cross / A | Right trigger, right A |
| Back (menus) | Esc, Backspace | Circle / B | Right B, left Y |

Menu navigation also uses fixed controls:

- **Keyboard:** arrows or WASD; Q/E or Page Up/Page Down switch tabs.
- **Controller:** D-pad or left stick; L1/R1 (LB/RB) switch tabs.
- **VR:** either thumbstick, or point a controller ray at a panel and pull the trigger; the grips switch tabs.

Button names and glyphs follow the detected controller family (PlayStation, Xbox, generic), and you can override them per controller. Settings → Controller has a live button tester, a mapping wizard for non-standard pads, rumble test, dead zones and thresholds. It can also "Use only this controller" or ignore a pad, which helps when Steam Input or DS4Windows creates a duplicate.

In play, the mouse wheel zooms the camera. With developer tools enabled (Settings → Data), F9 toggles the audio analysis dashboard. Every world and every Voyage area is open from the first launch: nothing has to be unlocked.

**Touch:** phones and tablets are played with gestures anywhere on the screen: drag to move, tap to turn (on the left of the well the other way), pull down slowly to drop softly, flick down to drop, flick up to hold, and tap with two fingers for half a turn where a game has it. **Settings → Touch** puts buttons under your thumbs instead, or both, and sets how fast a piece follows the finger. On a screen that is higher than wide, the held piece and the next ones are above the well.

**Choosing a world:** picture cards, in tabs by theme (Q/E, L1/R1 or a click), beside a large view of the one in focus, whose music plays. Random picks another one. Settings → Interface → Choosing a world switches to a simple list, and Live worlds in the menus shows them moving in 3D instead of as pictures.

**Level creator** (main menu): make your own levels from any world, any world's music (or your own files from the Music Room) and any block design. Levels are saved with your settings. Play one and it becomes the world in the mode setup, until you choose another world or press "Play … as it is". **Block design** (Settings → Graphics) uses one design in every world.

**Animals and objects** (Settings → Graphics): solid 3D models, the default, or the same models drawn in thousands of dots, in every world. Stars, snow and mist are dots either way.

**Background intensity** (Settings → World): how alive the world around the board is. Choose Subtle, Balanced (each world as authored), Immersive or Cinematic. Custom gives seven sliders: environmental animation, music reactivity, particles, lighting, event frequency, creature activity and atmosphere. The board and blocks never change. Reduced motion, Reduce flashing and World events are on the same tab.

**Mouse control** (Settings → Gameplay, off by default): move the mouse and the piece, with its ghost, follows the pointer across the board. Left click hard drops, right click rotates clockwise and middle click holds. The keyboard and controllers keep working; the mouse steers again as soon as it moves or clicks.

**Hard drop goes through blocks** (Settings → Gameplay, also in the pause menu; on with hexagons and triangles, and for all modes or none if you like): where the piece fits into an empty space further down, its ghost shows there, and a hard drop puts it in, through the blocks above. Of several spaces it is the one where the piece completes the most rows, then the lowest. A soft drop still lands it on top. Results and high scores tell how many drops went through.

## Saves and data

- **Where saves live:** in the browser's IndexedDB (database `prismfall`, the game's first name: it stays, so that no save is lost). If IndexedDB is unavailable, web storage is used instead.
- **Saves are per origin**, meaning scheme, host and port. Each of the following has its own, separate save:
  - http://localhost:5173 (dev);
  - http://localhost:4173 (preview and `Play.cmd`);
  - http://localhost:4174 (e2e);
  - every browser profile, including the `Play.cmd` Chrome profile.
- **What is saved:** settings and the modes and levels you made, world and Voyage completion records, your level, achievements and the statistics of every mode, high scores, replays and music files you add in the Music Room.
  - The newest 40 replays are kept, plus every replay attached to a high score.
  - The game asks the browser for persistent storage, so saves are not evicted automatically.
- **Export and import:** **Settings → Data** can export a JSON save file and import one. Use it to back up a save or move it between origins and profiles. Settings saved by older versions are migrated on import.
  - The export holds settings with your own modes and levels, progress, lifetime statistics, high scores and replays.
  - It does **not** include music files you added in the Music Room.
- **Reset:** Settings → Data can also erase progress or restore all settings.

## Project layout

| Folder | Contents |
|---|---|
| `src/` | The application. Main subsystems: `app` (`GameShell` orchestrator, session loop), `game` (deterministic engine with its modes and modifiers: no DOM, three.js or audio), `progress` (points, levels, achievements and goals, as plain data), `rendering`, `audio`, `input`, `settings`, `stages`, `storage`, `sdk` (the public Content SDK), `ui` (React), `xr` (WebXR). Unit tests sit next to the modules they test. |
| `content/` | Game content, loaded only through the Content SDK. `stages/<id>/` holds one world each (manifest, music compositions, models, previews). `shared/` holds block GLBs, creature rigs, flora and reactivity profiles. `campaigns/voyage.json` defines the campaign. |
| `assets/` | Production sources that do not ship: `blender/` (generator scripts, `.blend` sources, exports, `pipeline.json`) and `audio/` (the layout for lossless masters). |
| `e2e/` | Playwright specs and fixtures, including `soak.spec.ts`. |
| `scripts/` | Node tools: perf matrix, Blender build, thumbnails, acceptance shots, audio encoding, GPU probe. |
| `perf-results/` | JSON output of `npm run perf` and `npm run test:soak`. Ignored by git except `.gitkeep`. |

Generated and ignored: `dist/`, `dist-test/`, `node_modules/`, `playwright-report/`, `test-results/`.

## Documentation

| Document | Topic |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Systems, boundaries, frame loop, determinism, milestones |
| [FEATURES.md](FEATURES.md) | Requirements audit against `prompt.md`: status, evidence and known limitations |
| [docs/game-modes/GAME_MODES.md](docs/game-modes/GAME_MODES.md) | How the modes are built, how to add a mode, a modifier or a power-up, and what must not change any more |
| [MANUAL_CHECKS.md](MANUAL_CHECKS.md) | What only a person can verify: feel, listening, visuals, controllers, touch, VR |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Local play, static builds and private access from other devices |
| [PERFORMANCE.md](PERFORMANCE.md) | Benchmark method and measured results (perf matrix and soak test) |
| [AUDIO_ANALYSIS.md](AUDIO_ANALYSIS.md) | Music analysis engine, reactivity, acceptance corpus, dashboard |
| [AUDIO_ASSETS.md](AUDIO_ASSETS.md) | Soundtrack, sound effects, ambience and the audio asset pipeline |
| [ADDING_LEVELS.md](ADDING_LEVELS.md) | How to add a level from start to finish, written for an AI: the idea, 3D models and the API key, code, music, tests, integration |
| [CONTENT_GUIDE.md](CONTENT_GUIDE.md) | Reference for authoring worlds, components, materials and content packs |
| [BLENDER_PIPELINE.md](BLENDER_PIPELINE.md) | Blender generators, export and optimisation settings |
| [ASSET_LICENSES.md](ASSET_LICENSES.md) | Source and licence of every asset and dependency |
| [REFERENCE_NOTES.md](REFERENCE_NOTES.md) | Reference investigation (brief §2) and its limitations |
| [VR_ARCHITECTURE.md](VR_ARCHITECTURE.md) | WebXR subsystem design |
| [VR_SETTINGS.md](VR_SETTINGS.md) | VR settings reference |
| [VR_TESTING.md](VR_TESTING.md) | What has been tested in VR and the real-headset checklist |
| [VR_REFERENCE_RESEARCH.md](VR_REFERENCE_RESEARCH.md) | Moon Rider and WebXR research notes |
| [CLAUDE.md](CLAUDE.md) | Guidance for AI-assisted work in this repository |

The original brief is `prompt.md`. The repository is private and local-only, and nothing is deployed. The game makes no analytics or external network calls.
