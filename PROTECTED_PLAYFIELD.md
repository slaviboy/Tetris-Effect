# Protected playfield

The board, the seven pieces and the gameplay feedback are approved as they are (brief §40). Background and world work must leave them visually identical. This page lists what is protected, how it is checked, and the baseline it is checked against.

## 1. What is protected

| Area | Protected | Where it lives |
|---|---|---|
| Gameplay | Engine, rules, spawning, rotation, scoring, AI | `src/game/**` |
| The board | The well, frame line, plate, grid, ghost, hold and next pods, block instancing and animations | `src/rendering/board/**` |
| The blocks | Geometry, bevels, materials, shaders, surfaces, presets and designs; the block GLBs | `src/rendering/materials/**`, `content/shared/blocks/**` |
| Block lighting | The fixed light rig that lights the blocks | `src/rendering/lighting/LightRig.ts` |
| Framing | The gameplay camera | `src/rendering/camera/CameraRig.ts` |
| The final image | Bloom, grade, tone mapping, AA | `src/rendering/postprocessing/PostPipeline.ts` |
| Gameplay feedback | Landing, spawn and clear effects, and the board burst particles | `src/rendering/fx/FeedbackDirector.ts`, `lineClearEffects.ts`, `src/rendering/particles/BurstSystem.ts` |
| Uniforms the blocks read | `time`, `bass`, `beatPulse`, `reactivity`, `flashLimit`, `danger`, `clearPulse` and the rest of `frameUniforms` | `src/rendering/shaders/uniforms.ts` |
| Per-world board settings | `palette` (frame line, plate, clear colours), `lighting`, `grade`, `fog` (blocks are fogged too), `camera`, `blocks`, `effects.lineClear`, `effects.landing` | every `content/stages/*/stage.json` |

Rules that follow from this:

- **Environment signals are separate.** World-only uniforms (the music drives and the Background intensity levels) live in `src/rendering/shaders/environmentUniforms.ts`. They are never read by board, block or post code, and the existing `frameUniforms` keep their meaning.
- **No scene lights in worlds.** Worlds never add lights that reach the blocks. They light their own materials, as Dark Storm does.
- **Atmosphere control leaves scene fog alone.** The Background intensity atmosphere setting scales a world's own fog, cloud and haze layers, never the scene fog.
- **A world's air is its own.** The manifest's `fog` and `grade` also colour the blocks, so relighting a world leaves them as approved. A world that needs a brighter or thinner distance gives its layers their own (`terrain` `haze`, `beams` `fog`, layer colours and exposures), as The Abyss and Ember Foundry do.
- **Not protected:** `RenderSystem.ts`, which wires the environment. Its board lines are left as they are.
- **Deliberate changes** to the board are the owner's to ask for. They go in their own commit with a rewritten snapshot and a row in the results table below.

## 2. How it is checked

1. **Source and manifest snapshot** (runs in `npm test`). `scripts/protectedPlayfield.test.ts` hashes every protected file and every world's protected manifest fields, and compares them with `scripts/protected-playfield.json`, written at the baseline (tag `bg-baseline`). Any change fails the test.
   - `node scripts/protectedPlayfield.ts` lists the differences.
   - `--update` writes a new snapshot. Use it only for a deliberate board change, in its own commit.
2. **Pixel baseline** (run after significant changes). `node scripts/playfield-baseline.ts --compare reference-capture/protected/baseline` renders the board alone in every world's look and diffs it with the baseline:
   - the world's blocks, palette, lights, grade, fog and camera, with every environment mesh hidden but its lights left on;
   - a fixed seed and a fixed tall stack;
   - a frozen clock stepped 60 frames;
   - no music and no reactivity.

   It reports identical, within noise (at most 6 levels, and at most 0.05 % of pixels over 2 levels) or CHANGED, and writes `diff-<world>.png` for changed worlds. Because world lights stay on, a world light that starts lighting the blocks would show up here too.
3. **Eyes.** `docs/protected/baseline-full.jpg` is the approved composition of every world with the same tall stack. Compare new tall-stack screenshots against it.

## 3. Baseline (2026-11-04, tag `bg-baseline`)

| File | Contents |
|---|---|
| `scripts/protected-playfield.json` | 34 protected files, 38 worlds (23 at the baseline; Coral Shallows, Mirror Flats, Golden Steppe and Blackwater were added on 2026-12-22, Savanna Dawn on 2026-12-23, and ten on 2026-12-24) |
| `docs/protected/baseline.json` | Pixel hashes of the 23 board-only captures (2560×1080, RX 9070 XT, WebGPU) |
| `docs/protected/baseline-board.jpg` | The board-only captures |
| `docs/protected/baseline-full.jpg` | The full frames with the world |
| `reference-capture/protected/baseline/` | The lossless captures the comparison uses (local, git-ignored) |

## 4. Results

Each verification run is recorded here. See also BACKGROUND_VISUAL_QUALITY_REPORT.md.

| Date | Build | Snapshot test | Pixel comparison |
|---|---|---|---|
| 2026-11-04 | `bg-baseline` | passes (written) | baseline captured; a second capture of the same build matches it exactly in 22 worlds and within 1 level in Luminous Tide (the noise floor) |
| 2026-11-04 | `01c45b0` (living worlds: music director, event director, Background intensity, 23 profiles, sky exposure, phase-continuous rates) | passes | identical in 22 worlds, Luminous Tide within noise (max 1 level, same hash as the noise-floor run): **playfield unchanged** |
| 2026-12-22 | deliberate board change, at the owner's request (more spectacular clears, more block designs) | **rewritten** (`--update`): `blockMaterial.ts` (clear ripple), `boardMaterials.ts` (frame and grid answer clears and the beat), `FeedbackDirector.ts` (beams, flares, pillars, rings), `BurstSystem.ts` (thin ring), `uniforms.ts` (`clearRipple`), `blockSurfaces.ts`, `blockPresets.ts`, `blockDesigns.ts` (16 new designs) | run with the next row's build. At rest the board is the same by construction (every addition is zero without a clear, a beat or music); the existing surfaces and presets are untouched |
| 2026-12-22 | the build after `d30576f`: a light streak under a long hard drop and a light on level-up (the owner's request for more dynamics), relit worlds, 30 new tracks | **rewritten** (`--update`): `FeedbackDirector.ts` only. No world's protected manifest fields changed: The Abyss and Ember Foundry are brighter through their own layers, with `fog` and `grade` as approved | identical in 21 worlds, Luminous Tide and The Web within noise (max 1 level): **playfield unchanged at rest**, the previous row's changes included |
| 2026-12-22 | **the playfield is rebuilt to the reference**, at the owner's request after seeing the day's first effects ("make it look like the reference"). Taken out: row beams, flares, pillars, rings, the hard-drop streaks, the level-up lights, the rails' beat runner, the grid's beat lift and the clear ripple (`ClearBeams.ts` is gone; `BurstSystem.ts`, `uniforms.ts` and `boardMaterials.ts` go back to the baseline before the changes below). Put in: cleared rows stand as white blocks and break into dust, with the stack falling a beat later (`FeedbackDirector.ts`, `BoardView.ts`: `clearHold`, `clearSettle`); one soft hard-drop column (`DropBeams.ts`); blocks that hold light and a ripple that recolours the stack (`blockMaterial.ts`, `blockSurfaces.ts`, `blockPresets.ts`, `blockDesigns.ts`, `uniforms.ts`: `stackTone`); the ghost as an outline (`boardMaterials.ts`); and `blocks` in 22 world manifests (`litGlass`, one colour each; Moving Sands untouched) | **rewritten** (`--update`) | **not comparable**: the baseline shows the old blocks and ghost in every world but Moving Sands, so the comparison reports those worlds as changed by design. Capture a new baseline (`node scripts/playfield-baseline.ts --out reference-capture/protected/baseline`, then `docs/protected/`) once the owner has approved the new look |
| 2026-12-22 | **the landing and the blocks' light**, at the owner's request ("when I fast drop the block there is extreme flash", then "the glow is too big" and "the glow is within the blocks themselves, not going outside"), read off the reference a third time (VISUAL_REFERENCE_AUDIT.md, "A landing, at 60 fps") | **rewritten** (`--update`): `FeedbackDirector.ts` (the drop column becomes a faint trail in the piece's colour; a lock starts the landing light; sparks and the spawn stars only on blocks that hold no light), `uniforms.ts` (`landing0..2`, `emitLanding`), `blockMaterial.ts` (the landing's swell and spill; no lock or spawn flare on blocks that hold light), `blockSurfaces.ts` (`litglass`: darker at rest, a hotter tone when lit, a satin face), `blockPresets.ts` (`landing`, `well`, less reflection on lit glass), `boardMaterials.ts` and `BoardView.ts` (the well as a line of light around lit glass; the falling piece and the previews hold less light). Moving Sands' blocks, rails, sparks and flares are untouched; only its drop trail is fainter | not run: the pixel baseline has been out of date since the rebuild above and waits for the owner's approval of the new look |
| 2026-12-22 | three new worlds (Coral Shallows, Mirror Flats, Golden Steppe) and the night-to-day light | **rewritten** (`--update`) to take the three new worlds in; no protected file and no existing world's protected field changed. The daylight grade is put only on the materials of world layers (`rendering/environments/daylight.ts`): the board, its blocks and its effects are not graded | not comparable (see the row above) |
| 2026-12-22 | a fourth new world, Blackwater | **rewritten** (`--update`) to take the new world in; no protected file and no existing world's protected field changed | not comparable (see the rows above) |
| 2026-12-23 | a fifth new world, Savanna Dawn, with SDK 1.9 (the run's daylight as a bindable signal; a sky whose sun rises) | **rewritten** (`--update`) to take the new world in; no protected file and no existing world's protected field changed. The SDK additions are in `rendering/environments/` (`EnvironmentHost.ts`, `reactivity.ts`, `components/sky.ts`), `stages/schema.ts` and `sdk/`, none of them protected; a sky that does not ask for a rising disc compiles the shader it had, and its Milky Way is multiplied by a uniform that is 1 | not comparable (see the rows above) |
| 2026-12-24 | ten new worlds, Savanna Dawn's animals and Blackwater redrawn in dots, SDK 1.10 (dots for the `model` layer and for a world's own components) | **rewritten** (`--update`) to take the ten new worlds in; no protected file and no existing world's protected field changed. The new worlds set their own `blocks.overrides.hueDrift` (how far the stack's colour wanders after clears), an override that existed already; the others keep the preset's | the whole picture, not only the board, was compared between the build before this work (`e3d8ec7`) and the one after it: all 28 older worlds at night and in full light, on a frozen clock with a fixed seed (WebGPU, 1280×540). 22 worlds are **pixel-identical**, Moving Sands among them. Savanna Dawn and Blackwater differ on purpose. Enchanted Wilderness differs in the halos of its fireflies (round now, by up to 16 levels in 0.05 % of the pixels). Lost Kingdom, The Last Frontier and Red Horizon differ only as much as the old build differs from itself between two runs (models that arrive a moment sooner or later) |
| 2026-12-25 | a new world, Wall of Sand | **rewritten** (`--update`) to take the new world in: one line, its own; no protected file and no existing world's protected field changed | not compared: nothing outside the new world's folder draws anything |
| 2026-12-26 | a new world, Christmas Eve | **rewritten** (`--update`) to take the new world in: one line, its own; no protected file and no existing world's protected field changed | not compared: nothing outside the new world's folder draws anything |
| 2026-12-26 | **Ember Foundry is rebuilt** round scans of a barn and of the machines of a Swedish forge, at the owner's request | **rewritten** (`--update`): its own line only. Its camera stands level now (pitch 2, yaw 0, as in the other rebuilt worlds) and its `grade` and `fog` are those of a hall lit by fires (no tint, thinner air); its blocks, their palette, the light rig, the clear and the landing are what they were | not compared: the world behind the board is another one |
| 2026-12-26 | **Ember Core is rebuilt** as the first night of a real volcano, at the owner's request | unchanged: its camera already stood level, and its blocks, their palette, the light rig, `grade` and `fog`, the clear and the landing are what they were | not compared: the world behind the board is another one |
| 2026-12-26 | **The Veil is rebuilt** as a drowned wood of real dead trees with a giant stag in it, at the owner's request | unchanged: its camera, its blocks, their palette, the light rig, `grade` and `fog`, the clear and the landing are what they were | not compared: the world behind the board is another one |
| 2026-12-26 | **The Web is rebuilt** as a corner of a meadow with a real spider in a web full of dew, at the owner's request | unchanged: its camera, its blocks, their palette, the light rig, `grade` and `fog` are what they were; the clear is drops of dew and threads now (`effects.ts`, not protected) | not compared: the world behind the board is another one |
| 2026-12-26 | **Dark Storm is rebuilt** as the Flying Dutchman in a storm at sea, at the owner's request | unchanged: its camera, its blocks, their palette, the light rig, `grade` and `fog` are what they were; the clear is wind and spray now (`effects.ts`, not protected) | not compared: the world behind the board is another one |
| 2026-12-26 | **Enchanted Wilderness is rebuilt** as an old oak wood in mist with real deer in it, at the owner's request | **rewritten** (`--update`): its own line only. Its clear is its own now, spores that a gust carries off to both sides (`wildSporesAway`), in the place of the built-in `bloomSeeds`; its camera, its blocks, their palette, the light rig, `grade`, `fog` and the landing are what they were | not compared: the world behind the board is another one |
| 2026-12-26 | a new world, Morning on Mars | **rewritten** (`--update`) to take the new world in: one line, its own; no protected file and no existing world's protected field changed | not compared: nothing outside the new world's folder draws anything |
| 2026-12-26 | a new world, Eternal City; `stillLake.ts` can average its mirrored picture (`soft`, SDK 1.15) | **rewritten** (`--update`) to take the new world in: one line, its own; no protected file and no existing world's protected field changed | not compared: `soft` is off unless a world asks for it, and nothing else outside the new world's folder draws anything |
| 2026-12-26 | a new world, Ozymandias | **rewritten** (`--update`) to take the new world in: one line, its own; no protected file and no existing world's protected field changed | not compared: nothing outside the new world's folder draws anything new |
| 2026-12-26 | a new world, Dawn Patrol; SDK 1.16 with a sound for flames | **rewritten** (`--update`) to take the new world in: one line, its own; no protected file and no existing world's protected field changed | not compared: nothing outside the new world's folder draws anything new |
| 2026-12-26 | a new world, Open Arms; SDK 1.17 with sounds for fireworks and sections of music that say how much higher they stand | **rewritten** (`--update`) to take the new world in: one line, its own; no protected file and no existing world's protected field changed | not compared: nothing outside the new world's folder draws anything new |
| 2026-12-26 | a new world, Ten Thousand Li | **rewritten** (`--update`) to take the new world in: one line, its own; no protected file and no existing world's protected field changed | not compared: nothing outside the new world's folder draws anything new |
| 2026-12-27 | a new world, Crane Castle | **rewritten** (`--update`) to take the new world in: one line, its own; no protected file and no existing world's protected field changed | not compared: nothing outside the new world's folder draws anything new |
| 2026-12-27 | **The Lost Kingdom is rebuilt** as a stream that comes through an old gate into a pool, at the owner's request | unchanged: its camera, its blocks, their palette, the light rig, `grade` and `fog`, the clear and the landing are what they were | not compared: the world behind the board is another one |
