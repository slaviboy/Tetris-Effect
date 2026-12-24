# Making a world: what the ten new worlds were written from

The common part of the brief that the ten authors had (23 December 2026). It says what is the same for every world: what the owner wants, the stage a world dresses, how dots read, night and day, the answers to play, budgets, the places for models. What is special to a world is in its own handoff file.

## 1. What the owner wants

- **A world made of dots.** The house style is points of light: creatures, landforms, water, weather drawn as thousands of small luminous or coloured points that move together like one living thing. The best example is the camel caravan of Moving Sands. A new world must have that quality, with its own reason for the dots.
- **Rich and alive, from the first second to the last.** Always something moving near, in the middle distance and far away; things that happen on their own; things that answer the player; things that arrive as the run goes on.
- **Real models, never home-made ones.** Never build creatures, plants, corals, rocks, buildings or props out of code, not even simple ones or silhouettes, and never use the low-poly kit `content/shared/flora/flora.glb` or the layers that draw home-made things (`scatter`, `swarm`, `conifers`, `kelp`, `jellyfish`, `fishSchool`, `dragonflies`, `city`). What nature itself makes by a process is yours to write: sky, light, stars, water, weather, terrain, snow, sand, smoke, steam, grass, ink, gas, swarms of points.
- **The 3D models come last.** The owner downloads them after all worlds are written. So a world must look finished **without** them, and it has exact places for them (section 7). Models already in the project may be used now (section 6).
- **Original.** Never re-create a level, look or sound of Tetris Effect or any other game. If your world starts to resemble one, turn away from it.
- **Every number that decides how it looks** (sizes, counts, brightness, colours, positions, speeds, thresholds) is a documented parameter in the manifest with a sensible default, not in the code, so that anyone can tune it.

## 2. The stage

- The board is 10 × 20 cells of one unit at the origin: x −5..5, y −10..10, z 0. The camera stands at about (0, 1.5, 31), looking towards −z; vertical field of view 42°. The owner plays at **2560×1080 (21:9)**, so the picture spans about ±42° horizontally and ±21° vertically; check 16:9 (±34°) too.
- With its hold and next boxes the board covers about ±12° horizontally and the full height. **Keep the cone within about 20° of the view axis calm**: nothing bright, busy, large or fast behind or in front of the board. The scene lives left and right of it (14° to 42°), below it, and far behind it where it stays dim. Anything that flies past close goes around the board, never across it.
- A thing at distance d and angle a stands at x = d·sin a, z = 31 − d·cos a. Typical distances: near 30 to 60 units, middle 60 to 140, far 140 to 400, horizon beyond (camera far plane about 2300). Put large quiet shapes far, detail in the middle, a little texture near.
- **The lens stretches what stands far from the middle** (1.16 times at 30°, away from the middle). Land, clouds and creatures hide it; a moon or a sun becomes an egg. Draw a disc that much narrower: `moonPlane` in Night Train's `sky.ts`.
- One world unit is one block. For living things use about three units to the metre near the board; landscapes may be compressed.
- **Never add scene lights** (three.js lights): they would light the blocks. Light your own materials in their shaders.
- **Never draw beams, rings, flares, halos or any invented effect on or over the board**, never pulse global light on the beat, never flash. The blocks' look (`litGlass`) and the clear and landing effects are the engine's.
- Bright backgrounds: keep the region behind the board darker than the blocks in every state, night and day, so the pieces read.

## 3. What makes dots read well (measured in the finished worlds)

The tools are in CONTENT_GUIDE.md: `dotCloud`, `currents`, `sampleModelDots` ("Dots" in section 9) and the `model` layer (section 6.6).

- **Size on screen decides.** At 2560×1080 one pixel at distance d is d/1410 units. Bodies read best with dots 1.5 to 4 px across: 0.08 to 0.12 units at 40 to 60 units away, 0.3 to 0.4 at 100 to 170 (Moving Sands' camels: 8,000 dots of 0.115 × 1.3 at 100 units, height 9; the Abyss' whale: 16,000 of 0.34 at 100).
- **Density decides form.** A form needs neighbouring dots about 1 to 3 dot-widths apart where it should look like a body, and thinning towards its edges or its wake. Evenly scattered dots read as noise: cluster them along what the thing *is* (contours, streamlines, fibres, crests), and vary their size (many small, few large).
- **Additive dots add up.** Brightness about 0.3 to 0.6 for a dense cloud, 0.8 to 1.2 for a normal body, 2 to 4 only for single sparks. Two or three hues per world, saturated, never grey-white mush.
- **Motion must be shared.** Neighbours move nearly together; waves and streams travel through the cloud; a few individuals break away. Combine a slow large movement, a medium one and a very fine one. Nothing should loop visibly within 20 seconds.
- **Depth.** Far dots dimmer, bluer and finer, near ones larger and few.

## 4. Night, day and the run

Every run begins at **night** and earns the light: `environmentUniforms.daylight` (TSL) and `game.daylight` / `game.night` (bindings) go 0 → 1 with progress. The host already grades every material: at night lit surfaces keep 13 to 55 % of their light, tinted towards moonlight; additive layers keep 72 %; anything brighter than about 2.2 to 4.5 (HDR) shines through.

- Design **both** states as pictures in their own right. The night must be full of things to see (light of its own: stars, lamps, glowing dots, reflections), never a dark version of the day. The day must be worth earning.
- Also give the run stages of its own: things that arrive at 0.2, 0.4, 0.6, 0.8 of `game.progress` (`reveal` on `model`, `progress>=x` events, or your own component reading `frame.game.progress`). In menus and Zen there may be no progress: nothing essential may depend on it.
- The menus show the world at full daylight with no game running.

## 5. Playing and hearing

Answer the player, in proportion, always as something the world itself would do:

| Moment | Size of answer |
|---|---|
| lock, hard drop (`onGameEvent` `lock`, `hardDrop` with `column` 0..10) | small and near: a ripple, a puff, a few dots stirred below the board or in the near ground. Never on the blocks. |
| clear of 1, 2, 3 lines | the world's clear front (`clearFront(p)` for light, `clearFrontMotion(p)` for movement) rolls out through everything you draw, plus one event of your world's own, growing with the lines |
| QUAD (4 lines) or perfect clear | the set piece of your world: 6 to 12 seconds, unmistakable, outside the clear zone, never a flash; with a cooldown so a second one inside it extends or varies it |
| combo, back-to-back, `heat` | things grow busier; use `game.heat` |
| danger | the world tightens a little (never alarming light) |

Follow the **music** through the director's drives (`living.json` reactions, or `environmentUniforms.music.*` / `frame.music` in your code), never through raw audio or `beatPulse`: `swell`, `body`, `intensity` move the large slow things; `motion` the middle ones; `detail`, `shimmer` the fine glitter; `tension` winds up before a drop; `release` lingers after; `calm` belongs to quiet passages; `beat`, `accent`, `downbeat` only on small things. Every world needs a `living.json` with 10 to 20 reactions, 4 to 8 ambient or cue events, and a one-line description.

Respect: `ctx.quality.detail` and `.particles` (via `scaledCount`), `ctx.quality.reducedMotion` (large movements to a third or less), `frameUniforms.waveLight` / `waveMotion` (already inside `clearFront*`), `frameUniforms.worldEvents` (1 full, 0.5 calm, 0 none: scale sudden events and creatures), `frameUniforms.flashLimit`.

## 6. Engineering

- **Budget per world**, High detail: at most about 160,000 dots of your own in all, 12 draw calls of your own, 0.3 ms of CPU a frame, 1.2 s of building on the CPU (yield with `await` between slices if you need more than 200 ms), 30 MB of GPU data. No loops over dots per frame: motion lives in the vertex shader.
- **What fills the screen decides the frame rate**, not the dots. Noise in a sky, in water or in a veil is `bakedNoise` (SDK 1.10), never `mx_noise_float`; a solid sky is drawn after the solid land; a hundred large soft dots over each other cost more than a hundred thousand small ones.
- At most 8 vertex buffers per material (`dotCloud` uses 4). No compute shaders, no storage buffers: everything must run on both WebGPU and WebGL 2. Loops in shaders: small and fixed. Uniform arrays (`uniformArray`) up to about 16 entries are fine for recent events.
- Everything created is disposed in `dispose()`; every `ctx.assets.loadGLTF` has its `release`.
- No allocation in `update()`. Clocks integrate `frame.dt` (a bindable speed must not make things jump). `frame.time` is the audio-independent frame clock, the same as `frameUniforms.time`.
- Built-in layers' colours come out about the 2.2 power darker than written: write them paler. In your own code use `linear(hex)` / `colorUniform(hex)` from the SDK (same behaviour) or `new Color(hex)` (already linear), and know which one you used.
- Additive materials of your own: `fog = false` and fade yourself (`dotCloud` does).
- Ground: give the world a `terrain` layer (or your own that calls `ctx.ground.provide(height)`) before anything that stands on it. Typical `base` −12.5 (an eye 4.5 m above the plain) to −16. Set the `haze` of terrain, grass and models to the same colour and density.
- The manifest's `fog`, `grade` and `lighting` also colour the blocks. Copy the proportions of a finished dark world (Moving Sands, Northern Lights); keep `fog.density` between 0.0004 and 0.002 (up to 0.006 under water or in a cave), `toneMapping: "neutral"`, `beatResponse` 0.2, two accents of intensity 5 to 8.
- **Blocks**: `"geometry": "soft"`, `"material": "litGlass"`, and a palette of seven near-identical shades around the world's one block colour (each handoff file names it), a few degrees of hue and a few percent of lightness apart, as in `northern-lights/stage.json`.
- `requires.sdk`: `"^1.10.0"`; `sdkVersion: '1.10.0'` in `defineStage`.
- Models already in the project, usable now as dotted or solid `model` layers (`/content/shared/creatures/<name>.glb`): akhal-teke, bald-eagle, bat, bear, blue-whale, crow, doe, dolphin, elk, flamingo, fluttering-butterfly, gazelle, giraffe, great-white, humpback-whale, hummingbird, jaguar, lion, quetzal, red-deer, rhino, scarlet-macaw, seagull, snowy-owl, sperm-whale, ulysses-butterfly, whooping-crane, wolf, zebra, elephant, camel caravans' dromedary, and others in that folder. Use one only where it truly belongs. Their sizes mean nothing: measure (`node` can read the GLB's JSON chunk: accessor min/max, node scales, clip names) or copy the scale from a world that already uses it.

## 7. Places for the coming models: `slots.json`

Write `content/stages/<your world>/slots.json`: an array, most important first, three to seven entries. For each: what the model is and what it does in the scene; what to look for (rigged with which clips, realistic, colours or shape that suit dots, under 500,000 faces, CC0 / CC BY / CC BY-SA only, never a rip from a game or film); three search phrases; and `layer`: the complete manifest layer to insert when the model is there (instances with positions, scale for a model one metre tall as a starting point, walk paths that avoid the clear zone and stand on your ground, `render: "particles"` with dot count, size and glow chosen for its distance, reveal, clear-wave and call-in parameters), with `"src": "/content/shared/creatures/<name>.glb"`; and `events`: the call-ins it adds. Creatures walk, turn, stop and start like living things: varied speeds, pauses with their own clips, smooth curved paths, no lockstep.

A layer in `slots.json` is ready to go into `stage.json` as it stands, once the model lies at its `src`. The scales are for a model one metre tall (or long, where it says so): measure the real one first.

## 8. Checking

```sh
node scripts/check-world.ts <world>                        # its tests, its build, the types and lint of its folder
node scripts/check-world.ts <world> look night dawn day    # pictures, in test-results/views/
node scripts/check-world.ts <world> look quad --size 1920x810 --frames 6 --columns 2
```

Both wait while the machine is short of memory. A world is not finished while the viewer prints an error or a warning. Shots: `night`, `dawn`, `day` (the start of a run, a third of the way, near its end), `menu`, `drop` (the music's drop), the strips `lock`, `clear`, `quad` and `drift`, and `close --layer <id> --centre` beside a creature. `--webgl2` is the other backend, `--reduced` reduced motion, `--detail low` the lowest quality, `--size 1280x720` 16:9.

Look for: a clear picture at a glance (what is this place?), depth (near, middle, far), enough light at night and enough colour by day, dots that read as forms and not as noise, blocks that stand out against what is behind them in every state, a calm centre, an answer to the QUAD that can be seen in the strip, motion that is shared and organic.

Tests stand beside the code and are for behaviour, not for constants: the logic of the components (schedules, paths, optics, placement, envelopes), that everything placed stays out of the clear zone at 21:9 and 16:9, that motion has no jumps at its wraps, that budgets hold at Ultra, that reduced motion and the flash limit do what they say, that night and day differ as intended. Mathematics that matters lives in plain TypeScript and is mirrored in TSL from the same constants.
