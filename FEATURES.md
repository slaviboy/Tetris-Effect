# Features: requirements audit

This audit checks the brief (`prompt.md`, §1–§27, and the §40 background overhaul) against the code as of 2026-12-22.

| Status | Meaning |
|---|---|
| **Done** | Implemented, with the main evidence listed. |
| **Partial** | Some of it is implemented; the note says what is missing. |
| **Not done** | Not implemented. |
| **Manual check** | Implemented, but whether it is good can only be judged by a person or on real hardware; see [MANUAL_CHECKS.md](MANUAL_CHECKS.md). |

How to read the Evidence column:

- It lists the main source file(s), then the tests that cover them.
- Unit tests sit next to their modules, for example `src/game/core/engine.test.ts`.
- Browser tests are in `e2e/`.
- "No automated test" means the item was verified only by reading the code.
- Performance and soak results are not repeated here; they are in [PERFORMANCE.md](PERFORMANCE.md).

## The core rule: this must be guideline tetromino play

| Requirement | Status | Evidence |
|---|---|---|
| Only the seven tetrominoes (I, O, T, S, Z, J, L) | Done | `src/game/pieces/pieces.ts`; `pieces.test.ts` ("exactly the seven tetrominoes"). Two modes the owner asked for later have pieces of their own: see "Hexagons and triangles" below |
| Falling, moving, rotating, soft and hard drop, locking, line clears, scoring, levels, previews, hold, combos | Done | `src/game/core/engine.ts`; `engine.test.ts` |
| SRS rotation with wall kicks | Done | `pieces.ts`, `engine.ts`; `pieces.test.ts` (SRS states, kick tables), `engine.test.ts` (I kick off the wall) |
| Every mode stays the same game | Done | One engine and the seven pieces for all of them. The first modes only set `RuleConfig` values; the special ones add modifiers, which the owner asked for (`src/game/mods/`, see the section on game modes below). Hexagons and Triangles, also at the owner's request, have seven pieces of their own for the same seven letters (`src/game/grid/`). Modes without modifiers run the same code as before (`golden.test.ts`) |

## §1 Non-negotiable requirements

| Requirement | Status | Evidence |
|---|---|---|
| Runs in a modern browser; TypeScript throughout | Done | `tsconfig.base.json` (`strict`, `noUncheckedIndexedAccess`); `npm run typecheck` |
| React for menus, settings, HUD and overlays | Done | `src/ui/` |
| three.js, WebGPU preferred, WebGL 2 fallback | Done | `src/rendering/renderer/RenderSystem.ts`; `e2e/rendering.spec.ts` (real WebGPU adapter, forced WebGL 2, no-WebGPU fallback) |
| Custom deterministic engine | Done | `src/game/`; `engine.test.ts` (replay reproduces the state hash; 200k-tick fuzz) |
| Web Audio API | Done | `src/audio/engine/AudioEngine.ts`; `e2e/audio.spec.ts` |
| Keyboard and controllers | Done | `src/input/`; `input.test.ts`, `e2e/controls.spec.ts`, `e2e/gamepad.spec.ts`. Touch as well since 2026-12-27 (`src/input/touch/`, `e2e/touch.spec.ts`) |
| Mouse control (optional): piece follows the pointer, left click hard drop, right click rotate, middle click hold | Done | `src/input/mouse/mouseControl.ts` (one-cell `nudge` actions, replay-safe); `mouseControl.test.ts`, `e2e/mouse.spec.ts` |
| Level creator: your own levels from any world, music and block design, saved with the settings and played in any free-play mode | Done | `src/ui/menus/LevelCreator.tsx`, `src/app/levels.ts`, `GameShell.ts`; `levels.test.ts`, `e2e/level-creator.spec.ts` |
| Block design setting: one design (46 in the library) in every world; a design may bring its own piece colours (Azure, Ember glass, Hologram) | Done | `src/rendering/materials/blockDesigns.ts`, `RenderSystem.applyBlockStyle`; `blockDesigns.test.ts` (palettes keep the seven pieces a clear step apart) |
| Every world and every Voyage area is always open: nothing to unlock, no switch (the owner's request, 2026-12-22) | Done | The unlock gate is gone (`src/stages/progression.ts` removed; a manifest's `unlock` rule is parsed but not read); settings v7 drops the old switch from saves; `e2e/stage-select.spec.ts`, `e2e/voyage.spec.ts`, `storage.test.ts` |
| Extensive settings | Partial | See §11: reflection quality is not implemented |
| Data-driven levels | Done | `src/stages/`, `content/stages/`; `src/stages/content.test.ts` |
| High-DPI and high-refresh displays | Done / Manual check | `e2e/rendering.spec.ts` (DPR 2, resize to 2560×1080); 144 Hz feel is a manual check |
| Saves settings and progress | Done | `src/storage/`; `storage.test.ts`, `e2e/smoke.spec.ts` (a setting survives a reload) |
| Private repository, no public deployment | Done | Private GitHub repository `slaviboy/Tetris-Effect` as the only remote (backup, laptop); `.github/workflows/deploy.yml` prepared but dormant (manual runs, deploy off by default, Pages disabled); [DEPLOYMENT.md](DEPLOYMENT.md) |
| No analytics, ads, trackers or needless third parties | Done | No external requests in `src/` or `index.html` (no automated test) |
| Single player only | Done | No multiplayer, accounts or social code |

## §2 Reference-game investigation

| Requirement | Status | Evidence |
|---|---|---|
| Play and observe the Steam game; screenshots and clips | Not done | No desktop-control tools were available. [REFERENCE_NOTES.md](REFERENCE_NOTES.md) §0 records this; the repository has no reference screenshots |
| REFERENCE_NOTES.md covering gameplay, UI, settings and feedback | Partial | The document exists, but every reference column reads "Not observed". The design follows genre conventions and the brief |
| Feature-parity checklist | Partial | REFERENCE_NOTES.md §C says no parity can be claimed. This file is the implementation checklist |

## §3 Technical stack and rendering subsystem

| Requirement | Status | Evidence |
|---|---|---|
| Vite, Zustand, Vitest, Playwright; pinned dependencies | Done | `package.json` (exact versions), `package-lock.json` |
| Separate rendering subsystem with renderer code isolated | Done | `src/rendering/renderer/` |
| High DPI, configurable render resolution, manual and dynamic scale | Done | `RenderSystem.ts` (`updateDynamicResolution`); `e2e/rendering.spec.ts` (render scale 0.6 and 1.5, DPR 2). No automated test of dynamic resolution itself |
| Post-processing: bloom, tone mapping, AA (FXAA, SMAA, MSAA), GTAO, DOF, FSR 1 upscaling | Done | `src/rendering/postprocessing/PostPipeline.ts`; `e2e/rendering.spec.ts` (toggles applied live) |
| Ambient lighting and shadows | Done | `src/rendering/lighting/LightRig.ts`, PMREM environment in `RenderSystem.ts` |
| Particle systems | Done | `src/rendering/particles/BurstSystem.ts`, `environments/components/particles.ts`, `emitter.ts`, `swarm.ts` |
| Fullscreen | Done | "Enter fullscreen" in Settings → Graphics (`src/ui/settings/graphicsPanels.tsx`). No automated test |
| Camera control | Done | `src/rendering/camera/CameraRig.ts`, Camera settings tab |
| React never re-renders per frame; the loop is independent of React | Done | Single rAF loop in `src/app/GameShell.ts`; the HUD uses a zustand vanilla store, and the timer is written through a ref (no automated test) |

## §4 Gameplay engine

| Requirement | Status | Evidence |
|---|---|---|
| 10 × 20 playfield with configurable hidden rows | Done | `src/game/rules/rules.ts` (20 hidden rows by default; set per rules, not a player option); `board.test.ts` |
| 7-bag randomiser and deterministic seeds | Done | `src/game/random/`; `randomizer.test.ts` |
| Movement, CW, CCW and optional 180° rotation, soft and hard drop, ghost, hold, next queue (1–6), gravity, lock delay, collision | Done | `engine.ts`; `engine.test.ts` (movement, rotation, gravity and locking, hold), `board.test.ts` |
| A switch that lets hard drops go through blocks into an empty space the piece fits into, with the ghost there (the owner's wish of 2027-01-01) | Done | Settings → Gameplay, "Hard drop goes through blocks": with hexagons and triangles by default (the owner's wish of the same evening), in all modes, or off; it takes effect in the middle of a game and is part of its replay. `Engine.gapUnder`; `engine.test.ts` ("hard drops that go through blocks"), `mods.test.ts` (two pieces in the air), `grid/play.test.ts` (hexagons and triangles), `e2e/drop-through.spec.ts`, `e2e/touch.spec.ts`. Results and high scores tell of it |
| Line clears, scoring, levels, combos, back-to-back, T-spins and minis, perfect clears | Done | `src/game/scoring/scoring.ts`, `src/game/rules/spin.ts`; `scoring.test.ts`, `engine.test.ts` |
| Game over, pause and resume, restart | Done | `engine.test.ts`, `e2e/smoke.spec.ts` ("pauses, resumes, restarts and quits") |
| High scores and session statistics | Done | `src/storage/repositories.ts`; `storage.test.ts`, `e2e/smoke.spec.ts` (Sprint result recorded) |
| Replays (extra) | Done | `src/game/simulation/replay.ts`, `src/ui/menus/ReplayControls.tsx`; `engine.test.ts`, `e2e/smoke.spec.ts` (viewer seek, speed, restart) |
| Configurable DAS and ARR, input buffering, no dropped inputs, timing independent of frames | Done / Manual check | `engine.ts`, `src/app/GameSession.ts`; `engine.test.ts` ("DAS and ARR timing to the millisecond", "inputs at their timestamp tick", "clamps late inputs"). Feel is a manual check |
| Visual effects never affect gameplay timing | Done | The frame limiter skips only rendering (`GameShell.ts`), and the engine has no rendering dependencies |
| Score, best, level, lines, time, combo and back-to-back shown | Done | `src/ui/hud/Hud.tsx` |
| Scoring configurable and testable in isolation | Done | `scoring.test.ts` ("accepts a custom table") |
| Placement AI for automated play (extra) | Done | `src/game/ai/bot.ts`; `engine.test.ts` ("the AI completes a 40-line Sprint") |

## §5 3D art direction

| Requirement | Status | Evidence |
|---|---|---|
| Real 3D bevelled blocks: PBR-style, edge highlights, controlled emissive, inner light | Done / Manual check | `src/rendering/board/blockGeometry.ts`, `blockLibrary.ts` (Blender GLBs: chamfer, faceted, framed, pillow, soft), `src/rendering/materials/blockMaterial.ts`; `e2e/blocks.spec.ts`, `e2e/block-themes.spec.ts` |
| Instanced rendering | Done | `src/rendering/board/BoardView.ts` (instanced meshes, one packed interleaved buffer) |
| Stage themes change materials without logic changes | Done | `blockPresets.ts`, `blockSurfaces.ts`, manifest `blocks` |
| Playfield: composed camera, frame, grid, landing effects, readability | Done / Manual check | `BoardView.ts`, `boardMaterials.ts`, `src/rendering/fx/FeedbackDirector.ts` |
| "Carefully controlled reflections" | Partial | PMREM environment reflections and per-material fresnel (the water surface) only. There are no screen-space or planar reflections, and the reflection quality setting does nothing (§11) |
| GPU particle systems: dust, distant fields, atmosphere, glow, trails, clears, streams, transitions, beats | Done | `particles.ts`, `emitter.ts`, `swarm.ts`, `BurstSystem.ts`, `lineClearEffects.ts`, `transitions.ts`; `transitions.test.ts` |
| Real 3D environments, not recoloured backdrops | Done / Manual check | 17 built-in components (`src/rendering/environments/builtins.ts`: terrain, water, sky, city, galaxy, aurora, lava, creatures and more); `e2e/stages.spec.ts` |

## §6 Stage and level system

| Requirement | Status | Evidence |
|---|---|---|
| Data-driven definition: name, description, environment, palette, lighting, particles, geometry, music, BPM, intensity, camera, line clears, unlocks | Done | `src/stages/schema.ts`; `content.test.ts` |
| Special environmental events | Done / Manual check | Manifest `events` call-ins (clears, combos, back-to-back, level-ups, sections, progress, heat, danger; quantised to beat, bar or phrase) drive layers through `onCall`: creature clips, near-field passes, show and hide, reveals, meteor bursts. Every clear also sends a front out through the world (`clearFront()`), and `sectionStates` change layers per song section. Wired in Moving Sands, Luminous Tide and Northern Lights so far. `callins.test.ts`, `worldSignals.test.ts`, `StageEnvironment.test.ts`, `model.test.ts` |
| At least 10 distinct, playable worlds | Done | 49 worlds in `content/stages/` (Coral Shallows, Mirror Flats, Golden Steppe and Blackwater added 2026-12-22, built from the engine's own layers and models already in the project; Savanna Dawn added 2026-12-23 from seven models the owner downloaded for it; Monsoon Terraces, Night Train, Echo Hollow, Star Atlas, Event Horizon, Valley of Giants, Sundog Coast, Monarch Grove, Painted Springs and Ink and Water added 2026-12-24, drawn by layers of their own; Wall of Sand added 2026-12-25, Christmas Eve, Morning on Mars, Eternal City, Ozymandias, Dawn Patrol, Open Arms and Ten Thousand Li 2026-12-26, Crane Castle 2026-12-27, Earthlight 2026-12-31, Broken Skyline 2027-01-02); `e2e/stages.spec.ts` ("every stage loads, renders and plays") |
| Stage selection (every stage open), saved completion | Done | Picture cards in tabs by theme with a large view of the one in focus (`src/ui/menus/WorldCards.tsx`, `themes.ts`), or a list (`StageSelect.tsx`; Settings → Interface → Choosing a world); `e2e/stage-select.spec.ts`, `e2e/voyage.spec.ts`, `campaign.test.ts` |
| New stages need no engine changes | Done | Folded Sky (see §22 I) |

## §7 Music and audio reactivity

| Requirement | Status | Evidence |
|---|---|---|
| Music, SFX and ambience channels; master and individual volumes; mute; enable and disable | Done | `AudioEngine.ts`; `e2e/audio.spec.ts` ("mute silences the output and volume scales it"), `e2e/audio-settings.spec.ts` |
| Track selection, looping, fades, transitions, pause and resume | Done | `src/audio/music-director/`, `src/ui/menus/MusicRoom.tsx`; a world's tracks take turns game by game in free play (`trackRotation.ts`); `trackRotation.test.ts`, `e2e/audio.spec.ts` (bar-line crossfade, stop-mode pause, tracks taking turns), `e2e/music-room.spec.ts` |
| Original music | Done / Manual check | 130 procedural compositions in `content/stages/*/music/*.ts` (sixty-two added 2026-12-22, with organ, plucked-string, flute and brass voices, the four of Savanna Dawn on 2026-12-23 and one for each of the ten worlds of 2026-12-24); `composition.test.ts`, `content.test.ts`; whole-track mix measurements in `e2e/audio-tracks.spec.ts` (on demand). Musical quality is a manual check |
| Architecture for the owner's own audio files | Done | `FileTrackPlayer` in `src/audio/music-director/tracks.ts`, `src/audio/library/UserMusic.ts`; `tracks.test.ts`, `e2e/audio.spec.ts` (WAV with beat metadata) |
| Beat metadata: BPM, beat and bar position, sections, intensity, cues | Done | `src/audio/sequencer/composition.ts`, `tracks.ts`; `tracks.test.ts` |
| Analyser-driven reactivity; gameplay never depends on analysis | Done | `src/audio/analysis/`, `src/rendering/environments/reactivity.ts`; `reactivity.test.ts`, `e2e/stages.spec.ts` |
| Reusable Music Director | Done | `src/audio/music-director/MusicDirector.ts` |

## §8 Gameplay feedback

| Requirement | Status | Evidence |
|---|---|---|
| Spawn, move, rotate, land, clears 1–4, combos, major events and level transitions each have visual and audio responses | Done / Manual check | `FeedbackDirector.ts`, `lineClearEffects.ts`, `src/audio/sound-effects/SfxBank.ts`; `e2e/rendering.spec.ts` (level-up tint and surge), `e2e/audio-acceptance.spec.ts` |
| Effects never block gameplay | Done | Events are drained after simulation, and rendering may be skipped without affecting the engine (`GameShell.ts`) |
| A clear the way the reference does it: white blocks, then dust | Done / Manual check | The cleared rows turn to solid white blocks, stand for as long as the mode's clear delay allows (`clearHold`), break up into fine dust in the blocks' light, and only then does the stack fall (`clearSettle`); more dust for bigger clears, some thrown past the walls from three lines. No beams, rings or flares (`FeedbackDirector`, `FeedbackDirector.test.ts`; measured against the reference frame by frame in VISUAL_REFERENCE_AUDIT.md). Reduced motion keeps the white rows and calms the dust |
| Blocks that hold light, in the world's one colour | Done / Manual check | The `litGlass` preset: dark glass with a lit rim at rest, a little light while it falls (`FALLING_LIGHT`), full of light when it lands, the light draining over the next seconds (per-block lock time). The light is in the block: a lit body and a bright rim in a hotter tone of its colour, with no halo and no extra bloom. The flat of a face is satin, so it never mirrors the studio lights. Every world but Moving Sands uses it in its own colour; Moving Sands keeps its own blocks. Also a Block design ("Lit glass") |
| A landing is told by the blocks' own light, with no flash | Done / Manual check | On blocks that hold light, a lock starts a swell where the piece came down: it rises over a tenth of a second, spills into the blocks about 2.6 cells around and drains in a second; a hard drop is stronger the further it fell (`landingStrength`, `emitLanding`, `landingSpill`; `blockLight.test.ts`, `FeedbackDirector.test.ts`). No sparks, no spawn flare and no lock flare there; the world answers a drop with only the faintest lift (`playKick`). Blocks that hold no light (Moving Sands) keep their sparks and flares |
| The well as a line of light | Done | Around blocks that hold light the well is one thin luminous line in the world's accent (level tint, level-up surge and danger tint as on the rails); the other block designs keep the metal rails (`createFrameLineMaterial`, `BoardView.wellStyle`; `BoardView.test.ts`) |
| The stack recolours in a ripple after a clear | Done / Manual check | Every clear moves the stack's tone on (`frameUniforms.stackTone`, the preset's `hueDrift`): a front of light leaves the cleared rows and the standing blocks shift within the world's colour family as it passes; a fresh board is one colour |
| Hard-drop trail, outline landing shadow, one next piece | Done | A faint trail in the piece's own colour above a hard drop of three rows or more, as wide as the piece at its foot, narrower above, gone a third of the way up and in a fifth of a second (`DropBeams`; it was a white column, which the owner found an extreme flash); the ghost is a line around the piece's silhouette (`createGhostMaterial`); one next piece by default (settings v6 moves saves still on the old default of five) |
| Every run begins at night and the light comes up | Done / Manual check | A world starts a run in near darkness and its light rises with the run: full by 60 % of its goal, by 30 lines cleared, or after five minutes of play, whichever comes first, eased over seconds; a clear lifts it for a moment. Lit surfaces go dark and moonlit while light itself (aurora, lava, lamps, glowing creatures, stars) keeps shining; worlds that are dark by day are not crushed to black. One grade on every material of a world's layers, the materials a loaded model brings with it included (`rendering/environments/daylight.ts`, `daylight.test.ts`); the board is never dimmed; menus and previews show worlds in full light |
| Light through water | Done / Manual check | `godRays`: a field of soft, shifting rays that fade with depth; terrain caustics `style: "waves"`: the light a rippling surface focuses on the ground, from the surface's curvature. Used by Coral Shallows and The Abyss |
| Wind-blown grass | Done / Manual check | `grass`: tussocks of blades planted on the terrain in a fan in front of the game camera, bent by a travelling field of gusts, lit through by a low sun, with drifting cloud shadows; a clear's front lays it over and the player's kick lifts the wind (`components/grass.ts`, `grass.test.ts`). Used by Golden Steppe |
| The world answers play | Done / Manual check | Every clear, and a little every drop and lock, lifts the world's music drives for about a second (`living/playKick.ts`, `playKick.test.ts`), so whatever follows the music gets more vivid; `particles` layers also brighten and swell (`play`). Scaled by Background intensity → events, halved with flash reduction |
| Play-along: the music answers the player's moves | Done / Manual check | Moves, turns, drops, locks and holds play notes of the chord the track is on, on its grid, in the track's own voice; clears run up the chord (`src/audio/music-director/playAlong.ts`, `AudioSystem.onGameEvents`; `playAlong.test.ts`: every phrase stays in the scale). Settings → Audio → Play-along notes |

## §9 UI, HUD and menus

| Requirement | Status | Evidence |
|---|---|---|
| HUD: next, hold, score, level, lines, combo, timer, pause button, callouts | Done | `Hud.tsx`; `e2e/smoke.spec.ts` |
| Mute while playing (the owner's request of 2027-01-01) | Done | The speaker beside Pause, the M key, or the touchpad / Share of a controller; also in the pause menu and in a replay. The music goes on unheard, so it is in time when it comes back. `HudButtons.tsx`, `GameShell.toggleMute`; `e2e/mute.spec.ts`, `e2e/touch.spec.ts` (room for it on a phone) |
| Customisable HUD: next on/off and count, per-element visibility, scale, opacity, mirroring | Done | Interface and Gameplay tabs (`src/ui/settings/definitions.ts`), `Hud.tsx` |
| Every listed menu: main, modes, campaign, stage select, pause, results, high scores, settings tabs | Done | `src/ui/menus/`, `src/ui/settings/`; `e2e/smoke.spec.ts`, `e2e/screens.spec.ts` |
| Keyboard and controller navigation everywhere | Done | `src/ui/navigation/MenuNavigator.ts`; `e2e/smoke.spec.ts`, `e2e/gamepad.spec.ts`. With a finger too: every menu has its way back and keeps within the screen (`e2e/touch.spec.ts`) |
| The menus stay smooth, the home screen included: a still picture of the world, nothing drawn or built behind it | Done | `WorldBackdrop.tsx`, `GameShell.ts` (`syncPicture`, `shouldRender`), `StageManager.hold`; `e2e/menu-pictures.spec.ts`, `StageManager.test.ts`, `EnvironmentHost.test.ts` |

## §10 Game modes

| Requirement | Status | Evidence |
|---|---|---|
| Voyage (campaign) | Done | `src/stages/campaign.ts`, `content/campaigns/voyage.json` (12 worlds in 4 areas); `campaign.test.ts`, `e2e/voyage.spec.ts` |
| Marathon (150 lines, endless), Sprint (20, 40, 100), Ultra (2, 3, 5 min), Zen (still, flowing), Practice | Done | `modes.ts`; `engine.test.ts` (Zen top-out, Ultra goal, AI Sprint), `e2e/smoke.spec.ts`, `e2e/practice.spec.ts` |
| One engine with per-mode rules | Done | `modes.ts` → `RuleConfig` |
| Thirty-five modes more, power-ups, modes of one's own | Done | See "Game modes, power-ups and progress" below |
| Hexagons and Triangles | Done / Manual check | See "Hexagons and triangles" below |

## §11 Settings

| Requirement | Status | Evidence |
|---|---|---|
| Typed settings with validation, defaults, versioned migrations, IndexedDB | Done | `src/settings/schema.ts`, `store.ts`, `src/storage/`; `storage.test.ts` (old-save fixture, corrupt data) |
| Graphics presets Low to Ultra, plus Custom | Done | `src/settings/presets.ts`; `storage.test.ts`, `e2e/rendering.spec.ts`. A change of detail, particle density or reduced motion builds the world on screen again and fades it in (until 2026-12-24 only the picture's own settings took effect at once, and the world kept the detail it had been loaded with; `StageManager.test.ts`, `EnvironmentHost.test.ts`) |
| Render scale, display info, fullscreen, frame-rate limit, AA, bloom, shadows, particle density, environment detail, AO, post-processing, DOF, FOV, zoom, screen-space effects, dynamic resolution | Done | Graphics and Camera tabs (`definitions.ts`), `RenderSystem.ts`, `PostPipeline.ts`; `e2e/rendering.spec.ts` covers part of this |
| Animals and objects as solid 3D models (the default) or in dots, in every world (the owner's request, 2026-12-25) | Done | Graphics → World → "Animals and objects" (`graphics.objects`, `quality.objects`). `components/model.ts` (`asSolid`), and in the worlds' own components; `model.test.ts`, `worlds.test.ts` (every world built both ways), `walkers.test.ts` (solid herds never walk through each other), `storage.test.ts`. Star Atlas' lion stays a figure of stars in both |
| Reflection quality | Not done | `graphics.reflections` is in the schema and presets, and it reaches environments as `quality.reflections`, but no world reads it any more (the marsh of the old The Veil did) and it is not in the Settings UI |
| Motion blur | Done | Graphics → Motion blur (off by default). Velocity MRT plus three's `motionBlur` in `PostPipeline.ts`, masked by depth so only the world behind the playfield blurs; off with reduced motion |
| Restore recommended graphics | Done | `graphicsPanels.tsx` (`recommendPreset`) |
| VSync explained honestly; live FPS and renderer indicator | Done | Frame rate limit description (`definitions.ts`), `src/ui/hud/PerfOverlay.tsx` |
| Audio: master, music, SFX, ambience, mute, enable, reactivity on/off, latency calibration | Done | Audio tab, `src/audio/calibration/LatencyCalibrator.ts`; `calibration.test.ts`, `e2e/audio-settings.spec.ts` (tap-along calibration) |
| Camera: zoom, zoom sensitivity, distance, FOV, shake, movement | Done | Camera tab, `CameraRig.ts`. No automated test of camera settings |
| Gameplay: next pieces, hold, ghost, grid, DAS, ARR, soft drop, buffering, effects intensity, reduced motion, high contrast | Done | Gameplay and Accessibility tabs; `e2e/smoke.spec.ts` (ARR persists) |
| Keyboard remapping: capture, conflict warnings, swap or replace, restore defaults, required actions | Done | `src/ui/settings/ControlsPanel.tsx`, `src/input/mappings/bindings.ts`; `input.test.ts`, `e2e/controls.spec.ts` |
| Gamepad API: connect and disconnect, DS4, DualSense, Xbox and generic families, glyphs, d-pad, sticks, dead zones, sensitivity, remapping, menus, status, button tester | Done | `src/input/gamepad/gamepadSource.ts`, `ControllerPanel.tsx`, `src/ui/components/Glyph.tsx`; `input.test.ts`, `e2e/gamepad.spec.ts`, `e2e/controls.spec.ts` |
| Custom mapping for unusual layouts (wizard) | Done | `MappingWizard` in `ControllerPanel.tsx`; `input.test.ts` (non-standard pad through a profile). The wizard UI itself has no e2e test |
| Vibration | Done / Manual check | `GamepadSource.rumble` (dual-rumble, trigger-rumble). The tests' fake pad has no actuator, so there is no automated test |

## §12 Input architecture

| Requirement | Status | Evidence |
|---|---|---|
| Device → action mapping → gameplay action, with separate gameplay, menu and capture contexts | Done | `src/input/inputManager.ts`, `bindings.ts`; `input.test.ts` ("routes by context", capture mode) |
| Key repeat, polling, buffering, simultaneous inputs, focus loss, visibility, pause, disconnects, remapping | Done | `keyboardSource.ts`, `gamepadSource.ts`, `GameShell.ts`; `input.test.ts` (OS repeat ignored, focus loss, keyboard plus gamepad merge, disconnect release) |

## §13 Performance and GPU engineering

| Requirement | Status | Evidence |
|---|---|---|
| Instancing, GPU particles, resource reuse, disposal, lazy stage loading, asset caching, fixed-step simulation | Done | `BoardView.ts`, `BurstSystem.ts`, `src/rendering/assets/AssetCache.ts`, `src/stages/StageManager.ts`; `e2e/stage-memory.spec.ts` |
| Monitoring: FPS, frame time, GPU time, draw calls, CPU per subsystem, load times, memory | Done | `src/rendering/renderer/PerfMonitor.ts`. GPU memory is reported as geometry and texture counts plus JS heap, not bytes |
| Measured at 1440p and 4K against the 60 and 120 fps targets | Done (results: see PERFORMANCE.md) | `scripts/perf.ts`: resolution × preset × backend × stage matrix |
| Graceful degradation | Done | Presets, `recommendPreset`, dynamic resolution, and a Canvas 2D fallback view if 3D fails to start (`GameShell.createView`) |
| GPU device loss | Done | `RenderSystem` `onDeviceLost` → `GameShell.recoverRenderer` (pauses, rebuilds on a fresh canvas). No automated test |

## §14 Architecture

| Requirement | Status | Evidence |
|---|---|---|
| Independent subsystems behind typed interfaces | Done | [ARCHITECTURE.md](ARCHITECTURE.md) §1, `src/sdk/` |
| No `any`; strict TypeScript | Done | ESLint `no-explicit-any: error`, `tsconfig.base.json` |
| Avoid giant files | Done | Largest file: `GameShell.ts`, about 1,100 lines |

## §15 Privacy and data

| Requirement | Status | Evidence |
|---|---|---|
| No registration, analytics, ads, personal data or needless API calls; local saves; no secrets | Done | Code inspection; `.gitignore` excludes `.env*` |
| Deployable privately later, with real access control; no automatic publishing | Done | [DEPLOYMENT.md](DEPLOYMENT.md) |

## §16 Accessibility and comfort

| Requirement | Status | Evidence |
|---|---|---|
| Reduced motion (follow system, on, off), particle intensity, screen effects, camera shake, flash reduction, background dimming | Done | Accessibility tab, consumed in `RenderSystem.ts`, `FeedbackDirector.ts`, `CameraRig.ts`, `transitions.ts`; `transitions.test.ts` ("reduced motion thins every transition") |
| High-contrast colours and per-piece symbols | Done | `src/config/palette.ts`, `RenderSystem.ts` |
| HUD scale, input repeat, keyboard-only and gamepad-only use, SFX volume | Done | `e2e/smoke.spec.ts` (keyboard only), `e2e/gamepad.spec.ts` (controller only) |
| Visual indicators for important sounds | Done | `src/ui/hud/SoundCues.tsx`; `e2e/audio-settings.spec.ts` ("beat lamp follows the music") |

## §17 Testing

| Requirement | Status | Evidence |
|---|---|---|
| Gameplay tests: generation, rotations, boundaries, collision, locking, drops, hold, queue, clears, scoring, combos, levels, game over, restart, pause | Done | `engine.test.ts`, `board.test.ts`, `pieces.test.ts`, `randomizer.test.ts`, `scoring.test.ts` |
| Input tests: remapping, recognition, mapping, multiple events, disconnect, focus, conflicts | Done | `input.test.ts`, `e2e/controls.spec.ts`, `e2e/gamepad.spec.ts` |
| Rendering tests: WebGPU start-up, WebGL 2 fallback, resizing, high DPI, post-processing toggles, stage load and dispose | Done | `e2e/rendering.spec.ts`, `e2e/stage-memory.spec.ts`, `e2e/stages.spec.ts` |
| Fullscreen transitions | Not done | No automated test |
| Long-running gameplay | Done (results: see PERFORMANCE.md) | `e2e/soak.spec.ts`, `playwright.soak.config.ts` (`npm run test:soak`, both backends; asserts GPU resource counts, heap floor and frame-time trend); engine fuzz test |
| Particle performance | Done (results: see PERFORMANCE.md) | `scripts/perf.ts` |
| Audio tests: initialisation, unlocking, volume, mute, pause and resume, transitions, beat sync, reactivity | Done | `e2e/audio.spec.ts`, `e2e/audio-settings.spec.ts`, `dsp.test.ts`, `reactivity.test.ts` |
| E2E flows: start-up, menus, a full session, pause, settings persistence, restart, results | Done | `e2e/smoke.spec.ts`. Every e2e test also fails on any console error (`e2e/fixtures.ts`) |

## §19 Acceptance criteria (summary)

| Area | Status | Notes |
|---|---|---|
| Gameplay: correct mechanics, no corrupt board, reliable saves | Done | Engine tests, including fuzz and replay hash, plus storage tests |
| Gameplay: responsive keyboard and controller | Manual check | Timing is unit-tested; feel needs a person |
| Graphics: real 3D, distinct worlds, particles, music-reactive visuals, no placeholders | Done / Manual check | `content.test.ts` rejects placeholder content in release builds; the art itself needs review |
| Audio: engine, SFX, independent volumes, transitions, beat-aware effects, original content | Done / Manual check | Audio e2e and unit tests; listening review pending |
| User experience: menus, settings, remapping, stage select, modes, persistence | Partial | Complete except reflection quality (§11) |
| Performance: no per-frame React, no leaks, no degradation, measured | Done (results: see PERFORMANCE.md) | Soak test and perf matrix |
| Project quality: strict TypeScript, no console errors, documented setup and deployment | Done | Typecheck, lint, e2e console-error guard, README.md, DEPLOYMENT.md |

## §20 Deliverables

| Deliverable | Status | Evidence |
|---|---|---|
| Game, source, worlds, modes, settings, input, audio, test suite | Done | This repository |
| README.md, ARCHITECTURE.md, REFERENCE_NOTES.md, PERFORMANCE.md, DEPLOYMENT.md | Done | Repository root |
| ASSET_LICENSES.md | Done | Repository root; Folded Sky also has a per-stage `assets.json` |
| List of tested features; known limitations | Done | This file |
| Exact commands to install, develop, test, build, preview | Done | [README.md](README.md) |

## §22 Content expansion system

| Requirement | Status | Evidence |
|---|---|---|
| A. Each stage is a self-contained, consistently structured module | Done | `content/stages/<id>/` (`stage.json`, `music/`, `models/`, `previews/`, optional `stage.ts`); [CONTENT_GUIDE.md](CONTENT_GUIDE.md) |
| B. Typed, versioned, validated manifest | Partial | `schema.ts` (`schemaVersion`), `validate.ts`; `content.test.ts`. Missing: a separate preview image (the thumbnail serves both roles), per-stage combo effects and per-theme spawn animation. `recommendedQuality` is declared but unused |
| No hard-coded stage names in the engine | Done | Discovery through `import.meta.glob` (`src/stages/registry.ts`) |
| C, D. Each world looks and sounds different, with independent audiovisual control | Done / Manual check | Per-world environment, blocks, palette, lighting, music, ambience, impact profile, clear effect and transition in each manifest |
| E. Discover, validate, load on demand, preview, cache, unload, dispose, handle errors, show progress, preload | Done | `registry.ts`, `StageManager.ts`, `EnvironmentHost.ts`, `LoadingScreen` in `src/ui/menus/screens.tsx`; `e2e/stage-memory.spec.ts`, `e2e/stages.spec.ts` |
| F. New worlds without core changes | Partial | Environments, line clears and transitions can come from content through the SDK. New block surface types, SFX timbre presets and impact profiles still need code in `src/`: the SDK has no registry for them, and manifests can only tune built-in presets (`blocks.overrides`, inline `sfx.material`) |
| G. Stage select built from manifests: art, name, description, theme, music preview, live preview (a setting, off by default), lock state, completion, loading | Done | `WorldCards.tsx`, `StageSelect.tsx`; `e2e/stage-select.spec.ts` |
| New stages never break saved progress | Done | `storage.test.ts` ("keeps old progress readable when new stages are added") |
| H. Documented local content packs | Partial | Build-time packs only: `content/packs/<pack>/pack.json` plus `stages/`, discovered at build time with an engine-version check (`registry.ts`). A pack needs a rebuild; there is no runtime (in-browser) pack import, no pack in the repository and no test that exercises packs |
| Versioned manifests, dependency validation, compatibility checks | Done | `requires.sdk`, `requires.components`, `satisfiesRange`; `content.test.ts` ("checks semver ranges", "reports unknown components…") |
| I. Scalability acceptance test | Done | `content/stages/folded-sky/`: its own `stage.ts` registers a paper-crane component, a fold-into-cranes clear and a paper-fold transition (rebuilt on 2026-12-31 as Crater Lake under a sky that folds, again without a change to the engine); own track "Paper Wind" at 136 BPM; no engine or menu changes. Its block material and impact sound use built-in presets (see F). Covered by `content.test.ts`, `e2e/stages.spec.ts`, `e2e/stage-memory.spec.ts` |

## §23 Blender pipeline

| Requirement | Status | Evidence |
|---|---|---|
| Blender availability checked; scripted, repeatable generation | Done | `scripts/build-blender-assets.ts` (Blender 5.2, headless), `assets/blender/pipeline.json`, `assets/blender/scripts/*.py` |
| GLB export optimised for the web | Done | `gltf-transform optimize` with meshopt geometry and WebP textures; meshopt decoder in `AssetCache.ts` |
| Reusable block asset library | Done | `content/shared/blocks/*.glb`; `e2e/blocks.spec.ts` |
| Stage environments built with Blender assets, combined with procedural three.js | Done | Desert, ice, Japan and foundry kits under `content/stages/*/models/`; creatures and flora in `content/shared/` |
| Editable `.blend` sources kept | Done | `assets/blender/source/` |
| Assets load and unload correctly | Done | Ref-counted `AssetCache.release`; `e2e/stage-memory.spec.ts` |
| Level of detail | Partial | Creature particles thin out with distance. Blender scenery has no mesh LOD levels |
| Workflow documented | Done | [BLENDER_PIPELINE.md](BLENDER_PIPELINE.md) |

## §24 Music analysis

| Requirement | Status | Evidence |
|---|---|---|
| A. VLC source researched and documented, with no code reused | Done | [AUDIO_ANALYSIS.md](AUDIO_ANALYSIS.md) §1 |
| B. Web Audio analysis with AnalyserNode and AudioWorklet paths, float data, FFT 2048 and 4096 profiled | Done | `AnalysisEngine.ts`, `analysis.worklet.ts`, `dsp/analyserFrame.ts`, `dsp/fft.ts`; `dsp.test.ts`, `e2e/audio-profile.spec.ts` |
| C. Six log-spaced bands; raw, normalised, smoothed and peak values, RMS, transients; silence handled | Done | `dsp/bands.ts`, `smoothing.ts`, `frameAnalyzer.ts`; `dsp.test.ts` |
| D. Spectral flux, onsets, beat detection, BPM, beat phase, centroid, energy, dynamic range, peaks | Done | `dsp/rhythm.ts`, `featureProcessor.ts`; `dsp.test.ts`, `trackAnalysis.test.ts` |
| E. Time-based smoothing: per-band attack and release, adaptive normalisation, noise gate, curves, limits | Done | `smoothing.ts`, `reactivity.ts`; `reactivity.test.ts` (same response at 60, 144 and 240 Hz) |
| F. Audio Features API with every named field; renderer decoupled from audio nodes | Done | `src/audio/analysis/features.ts` |
| G, H. Per-stage mapping profiles driving environments and GPU particles | Done / Manual check | `reactivity.ts`, `content/shared/reactivity/*.json`, `src/rendering/shaders/uniforms.ts`; `e2e/stages.spec.ts` ("stages wire their reactivity profiles") |
| I. Track metadata (sections, build and drop markers, intensity), anticipation, audio clock as reference | Done | `composition.ts`, `tracks.ts`, `MusicDirector.ts` (`anticipation`); `tracks.test.ts`, `e2e/audio.spec.ts` |
| J. Seven reaction presets plus master controls, applied live | Done | Reactivity tab; `e2e/audio-settings.spec.ts` |
| K. Developer dashboard, hidden unless enabled | Done | `src/devtools/AudioDashboard.ts`, `src/ui/devtools/AudioDashboardPanel.tsx`; `e2e/devtools.spec.ts` |
| L. Never blocks gameplay or rendering; typed arrays reused | Done | AUDIO_ANALYSIS.md §8; `e2e/audio-profile.spec.ts` |
| M. User-selected music files | Done | Music Room; `e2e/music-room.spec.ts` |
| M. External audio through user-mediated capture | Done / Manual check | Experimental and developer tools only: "Analyse shared audio (experimental)" in the dashboard uses `getDisplayMedia` (`src/audio/analysis/externalCapture.ts`, `AudioEngine.setAnalysisInput`). The shared audio replaces the game music as analysis input and is never played back; `externalCapture.test.ts`. The browser's share prompt cannot be automated |
| N. Acceptance across music styles | Done / Manual check | `e2e/audio-acceptance.spec.ts`, thresholds in AUDIO_ANALYSIS.md §7. The corpus is synthesised by the game's own synth, not taken from commercial recordings. Behaviour with real music is a manual check |

## §25 Worlds, creatures and block themes

### Worlds

| Brief world | Our world (folder) | Environment highlights | Creatures | Blocks / clear / entrance | Status |
|---|---|---|---|---|---|
| 1 Ice | Frozen Kingdom (`frozen-kingdom`) | The Great Gorge of the Ruth Glacier in Alaska from its measured heights, a wall of glacier ice across it and an iceberg (aerial scans) that light goes through, a frozen lake one looks down into, aurora, a low sun, drifting snow | A polar bear and her cub, a snowy owl | `frozenCrystal` / frost wave / frost | Done / Manual check |
| 2 Japan | Ancient Garden (`ancient-garden`) | The thousand-year-old weeping cherry of Miharu (scanned) in full blossom over a pond that mirrors it, scanned stone lanterns with fire, a pagoda over conifer woods, a thin moon, mist, sunrise; petals on the water, in the air and on the moss | Two toki (crested ibis) | `carvedWood` / petal shatter / petals | Done / Manual check |
| 3 Desert | Moving Sands (`moving-sands`) | Dune terrain, Blender ruins, blowing sand, sandstorm, golden motes | Particle camels on an animated rig: lone, groups and caravans at different speeds, fading in haze, spatial footsteps | `desertSandstone` / sand spiral / sand | Done / Manual check |
| 4 Dark space | Deep Cosmos (`celestial-drift`) | Galaxy, giant planet, asteroids, meteors, energy streams, nebula, pulsars, rings | Star whale | `cosmicCrystal` / supernova / stars | Done / Manual check |
| 5 Mountain | Alpine Horizon (`alpine-horizon`) | The Teton range from its measured heights, lit live from the moon to the first sun and the morning, 12,000 single trees on its slopes, a lake that mirrors all of it with rings under every landing, a stony shore with spruces and grass, mist, stars | Does, eagles, birds | `alpineStone` / crumble dust / mist | Done / Manual check |
| 6 Ocean | The Abyss (`the-abyss`) | Seafloor with caustics, sunken ruins, light shafts, kelp, reef, bubbles | Fish schools, jellyfish, rays, turtles, whale | `oceanGlass` / bubble ascent / bubbles | Done / Manual check |
| 7 Forest | Enchanted Wilderness (`enchanted-wilderness`) | An old oak wood in mist against the light: shafts of moon and sun, glowing mushrooms, threads of light in the ground, ferns, fireflies, falling leaves | A stag and his hinds, a bear, a barn owl | `forestEmerald` / spores / leaves | Done / Manual check |
| 8 Volcanic | Ember Core (`ember-core`) | The first night of a real volcano (Geldingadalir, Iceland: a scan of its first morning in the measured hills round it): three fountains, rivers of lava that run past the viewer, gas lit from below, the light of all of it on the land; then dawn and sun | None; the volcano is what moves | `litGlass` / ignite and quench / embers | Done / Manual check |
| 9 Aurora | Northern Lights (`northern-lights`) | Two aurora layers, tundra, mirror lake, frozen arches, taiga, light streams | Reindeer, light birds | `auroraCrystal` / frost wave (mixed colour) / aurora | Done / Manual check |
| 10 Neon city | Future Nights (`future-nights`) | Streets and skyline (city component), wet street, traffic, rain and splashes | Drones | `neonGlass` / glitch slice / digital | Done / Manual check |
| Extra | Luminous Tide, Folded Sky | Night ocean; Crater Lake under a folded sky | Paper cranes in Folded Sky only | `pearlGlass`, `litGlass` | Done / Manual check |
| Extra | Ember Foundry (`ember-foundry`) | An old forge in a scanned timber hall, lit by its fires alone: a steam hammer that strikes on the beat, a furnace of eight fires, hot iron, sparks and smoke; moonlight, then the morning sun through the great door | None; the hammer is what moves | `litGlass` / ignite and quench / embers | Done / Manual check |
| Extra | The Lost Kingdom (`lost-kingdom`) | A stream comes through the gate of a Maya city, falls over a carved wall and into a pool whose waves are worked out live; the painted temple Rosalila over the wood, a stela and an altar out of scans; from the night the Maya calendar came round (20 December 2012), with Venus and then the sun in the gate, to the next afternoon | A jaguar on the altar, quetzals (by day) or bats (at night) out of the gate for a QUAD, a kingfisher that dives, blue morphos, fireflies | `litGlass` / jade awakening / leaves | Done / Manual check |

### Systems

| Requirement | Status | Evidence |
|---|---|---|
| Every world: environment, identity, animation, blocks, particles, music, reactivity profile, clear effect, landing, lighting, preview image, manifest | Done / Manual check | All 13 manifests validate (`content.test.ts`); every world has `previews/thumb.jpg` |
| Living creature system: Blender models, procedural skeletal gait on the GPU, particles sampled from the mesh surface, paths, distance LOD, footsteps | Done | `src/rendering/creatures/` (`rig.ts`, `surface.ts`, `paths.ts`), `components/creatureHerd.ts`, `swarm.ts`; `creatures.test.ts` |
| Walkers keep their feet on the ground | Done | `model` walkers pace their clip by the distance covered; the clip's ground speed is given, taken from its root motion, or measured from its planted feet (`animation.stride: "feet"`, `feetSpeed` in `modelMotion.ts`), which also gives the model's forward axis. `modelMotion.test.ts`. Red Horizon's machines solve their own gait (heel strike, roll, toe-off, knee fold, hip vault, arm swing) in `content/stages/red-horizon/sentinels.ts` |
| BlockTheme: material, surface, palette, roughness, metalness, emissive, edges, internal effects, per-world clear and landing, classic option | Done | `blockPresets.ts`, `blockSurfaces.ts` (42 surface types), Graphics → Block style; `e2e/block-themes.spec.ts` (all themes, both backends) |
| BlockTheme: transparency, optional particles, spawn animation | Partial | Blocks are opaque: translucency (ice, glass, water) is simulated in the shader, with no refraction pass. No per-theme block particles or spawn animation |
| Seven pieces always distinguishable | Done / Manual check | Every surface keeps the piece colour (`blockSurfaces.ts`); high-contrast palette and piece symbols |
| Cinematic transitions with preloading, progress and music crossfade | Done | `src/rendering/fx/transitions.ts`, Voyage preloading (`StageManager.preload`); `transitions.test.ts`, `e2e/voyage.spec.ts`, `e2e/audio.spec.ts` |
| Final artistic acceptance test | Manual check | `npm run content:shots` captures each world; the judgement belongs to the owner |

## §26 Virtual reality (WebXR)

| Requirement | Status | Evidence |
|---|---|---|
| A. Moon Rider research | Done | [VR_REFERENCE_RESEARCH.md](VR_REFERENCE_RESEARCH.md) |
| B. Dedicated XR subsystem; the rest of the app is independent of WebXR | Done | `src/xr/XRManager.ts`, `xrInput.ts`, `vrPanel.ts`; [VR_ARCHITECTURE.md](VR_ARCHITECTURE.md) |
| C. Verified backend for VR: WebGL 2; WebGPU VR not enabled | Done | `XRManager.setUp` creates a `forceWebGL` renderer for the session |
| D. Detection, Enter VR button, explanation when unavailable, user gesture, exit back to the same game | Done | `XRManager.detect`, `enter`, `tearDown`; `src/ui/vr/VRControls.tsx`; `e2e/vr.spec.ts` (emulated Quest 3) |
| D. Session interruption and focus changes | Done | Session end restores the desktop game; the game pauses when the session becomes hidden or blurred (headset system menu), `XRManager.setUp` |
| E. Spatial playfield at real-world scale: seated default and standing; distance, height, scale, tilt, HUD distance and scale; reset | Done | `XRManager.applyLayout`, VR tab ("Reset this tab"), "Recentre view" in the headset panel; `e2e/vr.spec.ts`. There is no sideways board offset |
| F. All worlds in VR | Done / Manual check | VR renders the same scene graph; tested in emulation |
| G. Controllers: input profiles, remapping, sticks and touchpads, buttons, triggers, haptics, buffering, no double activation | Done | `xrInput.ts`, `src/ui/vr/VRBindings.tsx`; `xrInput.test.ts`, `e2e/vr.spec.ts` |
| G. VR controller sensitivity; detected-controller status in settings | Done | Settings → VR: stick sensitivity and trigger threshold (`XRControllerInput`, `xrInput.test.ts`); detected controllers are listed (`VRControls.tsx`) |
| H. VR menus with rays and sticks | Partial | The in-headset panel offers Marathon, Zen, Voyage, all other modes and the challenge of the day, world choice, recentre and exit, plus pause and results panels. The settings of a mode, the workshop for modes and the settings for audio, graphics and controllers are not available inside the headset; they are on the desktop |
| I. VR HUD | Done | Score, level, lines, time and combo or callout panel, following the Interface tab's visibility toggles; next and hold are 3D pods on the board; distance and scale adjustable |
| J. Same audio engine and analysis; spatial audio | Partial | Shared engine, and the listener follows the headset. Only creature sounds (footsteps, spider skitters and steps, silk, web hums) are positioned; ambience is stereo |
| K. VR graphics profiles | Partial | Three profiles (Performance, Balanced, Quality) set framebuffer scale, foveation and the particle cap. There is no Low/Medium/High/Ultra/Custom set and no separate VR render scale, particle, shadow or post-processing controls. VR renders without post-processing (no bloom) and without shadows |
| L. Comfort: stationary viewpoint, no shake or motion blur, world dimming, fades, exit at any time | Done | Fixed camera rig in `XRManager`, VR tab "Dim the world" |
| M. Dedicated VR settings category, persisted | Partial | The VR tab has enter and exit, seated and standing, board and HUD placement, remapping, vibration, graphics profile, dimming, rays and reset. Controller sensitivity, render scale and particle density have no VR-specific controls. Reduced motion and audio use the global settings |
| N. Secure context; HTTPS for remote access; no security bypass | Done | `XRManager.detect` reports `insecure`; [DEPLOYMENT.md](DEPLOYMENT.md) |
| O, P. Emulator testing | Done | `e2e/vr.spec.ts` with IWER (`src/xr/xrEmulator.ts`): enter mid-game, controller play, panels, exit with state intact |
| O, P. Real-headset testing | Not done | Never run on a real headset; see [VR_TESTING.md](VR_TESTING.md) |
| Q. VR documents | Done | VR_ARCHITECTURE.md, VR_SETTINGS.md, VR_TESTING.md, VR_REFERENCE_RESEARCH.md |

## §27 Soundtrack and sound design

| Requirement | Status | Evidence |
|---|---|---|
| A. An original soundtrack per world | Done / Manual check | 49 worlds, 161 compositions (three to five per world; one so far in each of the eleven worlds added on 2026-12-24 and 2026-12-25; the three of Christmas Eve set old carols, one of Morning on Mars is built on a rhythm and three notes by Gustav Holst, one of Eternal City on the song of Seikilos, first or second century, one of Dawn Patrol sets a song of 1868, two of Open Arms a march of 1899 and a tango of 1909, one of Ten Thousand Li a folk song from Wuxi, and one of Crane Castle Rentarō Taki's song of 1901, all in the public domain), each with its own tempo, meter, key and instrumentation; in free play a world's tracks take turns. All are procedural; listening review pending |
| B. Adaptive layers and sections that follow gameplay (calm, active, combo, climax, pause, transitions) | Done | Layer thresholds in `composition.ts`, intensity in `src/audio/AudioSystem.ts`, stems for recorded tracks in `tracks.ts`; `tracks.test.ts` (stems in sync, fading by intensity) |
| C. Full event library: spawn, move, both rotations, drops, lock, clears 1–4, hold, combo, back-to-back, spin, level up, stage complete, game over, pause, resume, menu sounds, unlock | Done | `SFX_IDS` in `SfxBank.ts`; `e2e/audio-acceptance.spec.ts` (headroom, no NaN or DC) |
| D. Material-aware impact profiles per world | Done | 14 profiles in `src/audio/sound-effects/materialAudio.ts`, `impactSynth.ts`; `impactSynth.test.ts`, `e2e/audio-acceptance.spec.ts` ("hard drop outweighs lock and soft drop, and each world has its own colour") |
| E. Layered hard drop that scales with drop distance; lighter soft drop and lock | Done | `AudioSystem.ts` (gain and the heavy variant by rows dropped, world response at 6+ rows) |
| F. Distinct single, double, triple and quad, plus combo escalation | Done / Manual check | `clear1`–`clear4`, `signature`, `combo`, `comboMid`, `comboHigh` |
| G. Buses for master, music, gameplay SFX, impacts, stage effects, ambience and menu, plus limiter and headroom | Done | `AudioEngine.ts`; `e2e/audio-settings.spec.ts` ("sound test plays a world's material sounds on their own buses") |
| H. Organised audio asset pipeline (OGG/Opus, stems, masters) | Done | `assets/audio/README.md`, `scripts/encode-audio.ts`. No recorded audio ships: all music and SFX are synthesised |
| I. Composition and mastering quality | Manual check | No DAW and no recorded masters; the TypeScript compositions are the source. Quality is the owner's judgement |
| J. Integrated with the analysis engine | Done | One analysis engine on the music bus |
| K. Spatial audio for VR and creatures | Partial | HRTF panning for creature footsteps, spider sounds (`skitter`, `crawl`, `silk`, `webHum`) and fireworks (`firework`, `crackle`; `SfxBank.playAt`, `src/audio/worldSounds.ts`, `creatureSynth.ts`, `fireworkSynth.ts`). Birds, marine life and ambience are not positioned |
| L. Audio settings, persisted, and a sound test screen | Done | Audio tab (hard-drop, world-effects and menu volumes, music intensity, adaptive music, spatial audio, variation, calibration) and Sound test; `e2e/audio-settings.spec.ts` |
| M. Audio acceptance | Done / Manual check | Automated: headroom, material weight and colour, bus routing, pause, transitions. Listening on headphones and speakers is pending |

## §40 Living backgrounds and music-synchronised worlds

| Requirement | Status | Evidence |
|---|---|---|
| Protect the board and the seven pieces (checklist, baseline, verification) | Done | [PROTECTED_PLAYFIELD.md](PROTECTED_PLAYFIELD.md). Snapshot of 34 protected files and every world's board fields (`scripts/protectedPlayfield.test.ts`, in `npm test`); deterministic board-only pixel baseline of all 23 worlds (`scripts/playfield-baseline.ts`) |
| 2. Reference-game investigation, played and recorded | Done | [BACKGROUND_VISUAL_REFERENCE.md](BACKGROUND_VISUAL_REFERENCE.md). The installed game was played by a screen-reading bot and recorded with audio (The Deep, a whole run, and Spirit Canyon's opening), with measured background-versus-music correlations |
| 3, 10. Professional, realistic assets; no cheap stand-ins | Partial | Photo panoramas, scans and licensed models in most worlds ([ENVIRONMENTAL_ASSET_REVIEW.md](ENVIRONMENTAL_ASSET_REVIEW.md)). Several worlds still rely on procedural scenery (Northern Lights' ridges and spruce, Luminous Tide's headlands, The Abyss's seafloor); see [BACKGROUND_VISUAL_QUALITY_REPORT.md](BACKGROUND_VISUAL_QUALITY_REPORT.md) |
| 4. Living worlds: large, midground, fine motion and background events | Done / Manual check | Ambient animation in every component; ambient call-in timers with groups and variety (`callins.ts`); creature passes, including side-on (`pass.path: "lateral"`); every world's `living.json` events |
| 5, 6. Music drives the environment through one music-to-environment system, using the existing analysis | Done | `EnvironmentMusicDirector` (`src/rendering/environments/living/musicDirector.ts`) reads only AudioFeatures and the beat grid. It publishes typed drives (`EnvFrame.music`, `music.*` bindings, `environmentUniforms`) and cues; `musicDirector.test.ts` |
| 7. Different reactions for bass, mids, treble, beats and sections | Done | Distinct drives with their own time constants (`DRIVE_TIMING`). Selected-beat and governed-accent pulses; build, drop, break, peak, phrase and calm cues |
| 8. A music-mapping profile per world | Done / Manual check | `content/stages/*/living.json` (49 worlds). The first 23 were tuned against offline drive measurements of each world's own track; the twenty-six worlds added since were surveyed the same way (fifteen on 2026-12-24, Wall of Sand on 2026-12-25, Christmas Eve, Morning on Mars, Eternal City, Ozymandias, Dawn Patrol, Open Arms and Ten Thousand Li on 2026-12-26, Crane Castle on 2026-12-27, Earthlight on 2026-12-31, Broken Skyline on 2027-01-02) and needed no change: on average no reaction adds more than 38 % to what it moves, but for the glints on Event Horizon's disc (49 %). All in [MUSIC_REACTIVE_ENVIRONMENTS.md](MUSIC_REACTIVE_ENVIRONMENTS.md). Listening review is the owner's |
| 9. Four time scales: ambient, music-reactive, beat, major events | Done | [LIVING_ENVIRONMENT_ARCHITECTURE.md](LIVING_ENVIRONMENT_ARCHITECTURE.md) §3 |
| 11. Cinematic composition around the board | Partial | Clear zone and framing rules kept ([ART_DIRECTION.md](ART_DIRECTION.md)); per-world review in BACKGROUND_VISUAL_QUALITY_REPORT.md |
| 12. Background intensity: Subtle, Balanced, Immersive, Cinematic, Custom; seven knobs; reduced motion and flash | Done | Settings → World (`WORLD_TAB`), `background` settings section, `resolveBackground` and class scaling (`living/intensity.ts`, `reactivity.ts`); `intensity.test.ts`, `reactivity.test.ts` |
| 13. Performance: GPU-side animation, no per-frame allocation, independent of React | Done | Music director 0.46 µs, reactivity 9.8 µs (60 bindings) and event director 0.06 µs per frame on the CPU; frame times in [BACKGROUND_PERFORMANCE_REPORT.md](BACKGROUND_PERFORMANCE_REPORT.md) |
| 14. One reusable environment animation framework; data-driven worlds | Done | SDK 1.7: drives, cues, `pulse` and `wave`, ambient triggers, classes, `living.json`. A new world needs no engine change |
| 15. Gameplay recordings of every world with the real soundtrack | Done / Manual check | `scripts/record-living.ts`: each world's clip, from a quieter passage through the build into the drop, with the game's own audio and a drive log; review in BACKGROUND_VISUAL_QUALITY_REPORT.md |
| 16. Desktop and VR tested independently | Partial | Desktop: e2e suite, recordings and the perf matrix. VR: the IWER emulation suite only; no real headset |

## Game modes, power-ups and progress (the owner's request of 2026-12-27)

The request asked for many new modes and what belongs to them, inspired by the variety of the reference game and with nothing taken from it. What was missing and how it was planned is in [docs/game-modes/PLAN.md](docs/game-modes/PLAN.md), how it is built in [docs/game-modes/GAME_MODES.md](docs/game-modes/GAME_MODES.md). Three tests hold for every mode below: the built-in player goes from its card to its results in the real game (`e2e/every-mode.spec.ts`, Voyage has its own), its preview shows what it is about within half a minute (`src/ui/preview/scripts.test.ts`), and its rules are no other mode's (`modes.test.ts`). `mods.test.ts` says what each modifier does, and `fuzz.test.ts` plays any three of them together with random keys and replays the game to the same state.

| Requirement | Status | Evidence |
|---|---|---|
| What was there plays as before | Done | A mode without modifiers runs the same code as ever; `golden.test.ts` compares the first modes with games recorded before the work began |
| A. Jelly: soft blocks that squash, wobble and settle, with sounds of their own, on whole cells | Done / Manual check | Landed pieces sag into gaps, *Runny* closes every gap after a clear (`modifiers/simple.ts`); the wobble is drawing alone (`blockMaterial.ts`, `soft`); `mods.test.ts` ("jelly") |
| B. Upside-Down, with keys of the screen or of the well, and *Tumbling*, which turns over every ten lines | Done | `mods.test.ts` ("which way is up"), `well.test.ts` |
| C. Mirror: the well flips without a plan, left and right with it | Done | The same tests |
| D. Gravity Flip: every twenty seconds or every twelfth piece, announced beforehand | Done | The whole stack changes sides, and the piece in the air turns back; `mods.test.ts`, `cellTimes.test.ts` |
| E. Mystery: a surprise every few pieces, named beside the well with the time that is left | Done | Every kind that was listed and more (`SURPRISES` in `modifiers/mystery.ts`); `mods.test.ts` ("mystery") |
| F. Bomb: cross, round and square explosions, chains, points for them | Done | Two bombs that touch go off without a clear; `mods.test.ts` ("bombs") |
| G. Purification, H. Target Hunt, I. Combo, J. Countdown | Done | An infection that spreads and is lost at 24 blocks; targets in rounds; a well with walls, three chances and a large counter; a clock with blocks that hold time. `mods.test.ts` ("infection", "targets", "combo well", "time") |
| K. Master: pieces are down before you blink, thirty levels, achievements | Done | `classicModes.ts`; `achievements.test.ts` |
| L. Zen: endless, no game over, its falling speed can be set until pieces wait | Done | `classicModes.ts` (`options`); `engine.test.ts` |
| §2. All twenty variations, balanced, and each to be switched on by itself | Done | Modes of their own, or parts for one's own modes: tiny, giant, invisible, darkness, earthquake, slippery, sticky, floating, speed burst, colours, shapes, a narrow well (six, five or four columns), rotating board, randomizer, reverse queue, double trouble, chain reaction, unstable stack, survival, perfect clear. One column alone cannot be played with seven pieces of up to four blocks, so the narrowest well has four |
| §3. Marathon, Sprint, Ultra, Endless, Time Attack, High Score, Survival, Challenge | Done | `classicModes.ts`, `specialModes.ts`; `modes.test.ts` |
| §4. Nine power-ups, with energy and cooldowns | Done | Three go along into a game; clears fill the energy (`abilities.ts`); games with power-ups have score tables of their own; `mods.test.ts` ("power-ups"), `loadout.test.ts` |
| §5. A world for each mode, smooth turns of the well, explosions, light, shake with a switch, a chain that grows, sounds, a close for every game | Done / Manual check | `modeWorlds.ts`, `BoardView.ts`, `modeSounds.ts`, `ending.ts`. Explosions are white blocks and dust, as a clear is; the shake of special events has its own switch (Camera), and a landing still shakes nothing. Nobody has listened to the sounds yet |
| §6. The mode screen: categories, cards, a preview that plays, words, difficulty, duration, best score, settings, Play | Done | One of the two styles of menus (Settings → Interface → Menu style), and not the one a player begins with; see the request of 2026-12-31 below. `src/ui/modes/`; the preview is the real engine in a small well (`src/ui/preview/`); `e2e/modes.spec.ts`, `modeFacts.test.ts` |
| §7. Modes of one's own: 27 modifiers with strengths, well, pieces, speed, goal, time, power-ups, world and look; saved, changed, played again | Done | `src/ui/modes/maker/`, `recipe.ts`, `made.ts`, `ownModes.ts`; `e2e/own-modes.spec.ts`, `recipe.test.ts`, `ownModes.test.ts` |
| §8. Levels and points, 72 achievements, extras to earn, score tables for each mode, the daily and random challenges, statistics | Done | `src/progress/`, `src/ui/progress/`, `deal.ts`; `e2e/progress.spec.ts`, `e2e/challenges.spec.ts` and the tests beside the modules. Only the 18 new extras (ten block designs, eight sets of colours) are earned, and Settings → Interface opens those as well: worlds, modes and older blocks stay open |
| §9. Keyboard, mouse, controller, touch | Done / Manual check | Gestures, buttons for the thumbs, or both (Settings → Touch); `e2e/touch.spec.ts`. Tried in Chrome's emulation of phones and tablets, not on a real one |
| §9. The interface on small and high screens | Done | `src/app/screenLayout.ts`, `TallHud.tsx`, `touch.css`; `screenLayout.test.ts`, `e2e/touch.spec.ts` (nothing outside the screen, nothing over the well, everything large enough) |
| §9. Switches for animations, shake and sounds | Done | Menu animations (Interface), Shake on special events (Camera), Reduced motion (Accessibility), volumes (Audio) |
| §9. New modes are easy to add | Done | One entry in a list, a sign and an achievement; the tests say what is missing (GAME_MODES.md, section 3) |
| The modes in VR (extra) | Done / Manual check | "Other modes" in the headset's menu, and what they have to say beside the well (`modeWords.ts`); `e2e/vr.spec.ts`, in the emulated headset only |

## Menus as they were, and the new ones by choice (the owner's request of 2026-12-31)

| Requirement | Status | Evidence |
|---|---|---|
| Play lists Marathon, Sprint, Ultra, Zen and Practice as before (and Hexagons and Triangles since 2027-01-01), and "Modes", which leads to the other modes | Done | `src/ui/classic/Play.tsx`; `sections.test.ts` (no mode is missing, none stands twice), `e2e/classic-menus.spec.ts`; `e2e/every-mode.spec.ts` goes through these lists into every mode |
| The other screens look as before too | Done | Home, set-up, results and high scores as they were; the pages that came with the modes (challenges, modes of one's own, power-ups, progress) in the same plain rows: `src/ui/classic/`, `classic.css`; `e2e/classic-menus.spec.ts`, also on a phone held upright and sideways |
| The new design by a setting, off by default | Done | Settings → Interface → Menu style (`interface.menuStyle`, also for saves from before); `storage.test.ts`, `e2e/classic-menus.spec.ts` ("one row in the settings") |

## Hexagons and triangles (the owner's request of 2027-01-01)

Two new modes with other blocks. They came in one level first, as the owner asked ("Make only 1 level with these new modes, once i test and approve we can do the other levels as well"), and went into all of them once the owner had played them: "visually it looks good I approve to do the other levels as well". How they are built is in [docs/game-modes/GAME_MODES.md](docs/game-modes/GAME_MODES.md), section 9.

| Requirement | Status | Evidence |
|---|---|---|
| A mode with hexagons and one with triangles, for the player to choose | Done / Manual check | Play → Hexagons, Play → Triangles, in both styles of menus. `src/game/grid/` (`grid.test.ts`: every turn, step and fall; `play.test.ts`: whole games and their replays), `e2e/shapes.spec.ts`, `e2e/every-mode.spec.ts`, `e2e/touch.spec.ts` |
| The same design and colours as the squares of the level | Done / Manual check | The same surfaces, measured from another outline (`blockShape.ts`); all 57 block designs work in every shape |
| A frame whose outer edges follow the shape | Done / Manual check | Steps of hexagons at the walls and the floor, a zigzag floor under triangles; plate, lines and the outline of the landing place as well (`outlines.ts`, `outlines.test.ts`) |
| Triangles that are easier to play (the owner's wish of 2027-01-01: "the triangles shapes are very hard to play with") | Done / Manual check | Short straight strips of one to five triangles that come in upright, at a speed that looks like the one of squares; the landing place is filled where the piece leaves no gap; half a turn in one go, over the same column (A, Y or Triangle, two fingers, a button). `latticePieces.ts` (`SHORT`), `shapeModes.ts`; `grid.test.ts` and `play.test.ts` ("short strips of triangles"), `shapeModes.test.ts`, `touchControl.test.ts`, `e2e/shapes.spec.ts`. The pieces of the first day are still there under "Rules" → "Long pieces" |
| Every line of triangles clears on its own (the owner's wish of 2027-01-01: "i cannot clear first line <> <> <> <> -> it should be albe to clean as a line") | Done / Manual check | A line is a row of eight triangles, `<><><><>`; before, it was two of them, one on the other. What stood above keeps its shape, and the floor folds over to fit it (`Board.fold`). `grid.test.ts`, `play.test.ts` ("a game with triangles"), `BoardView.test.ts` and `outlines.test.ts` (the floor on its way), `e2e/shapes.spec.ts` ("one row of triangles"). Scores from before stay, in a table called "Rules until …"; those games cannot be shown again, and say so (`e2e/shapes.spec.ts`, "from its first day") |
| Going through blocks is on by default in both modes (the owner's wish of 2027-01-01: "so user can place block on empty spaces") | Done | `dropsThrough` in `src/settings/store.ts`, also for saves from before; `store.test.ts`, `storage.test.ts`, `e2e/drop-through.spec.ts` (both modes, and switched off in the pause menu) |
| Both in every level | Done / Manual check | All 49 levels, and any that is made from now on, without a line in its files. Every one was looked at with both shapes, at night and by day. The clear effects of 14 levels counted on ten cells in a row and now ask the well; the same had sent their sparks to one side in Narrow Well (`worldClears.test.ts`: every level's effect in every kind of well) |
| The ground never hides the lowest row | Done | Christmas Eve's snow had covered the whole bottom row since the level was made, with squares as well, and the sand of Morning on Mars a corner of the frame. Both look as before, and the well stands free (`underWell`; its test) |
| The great moments of the levels can be reached with triangles | Done | They come with four rows at once, which the strips of four and five can clear (`play.test.ts`, `FeedbackDirector.test.ts`, `worldClears.test.ts`: every level's effect with one to six rows of triangles) |
| All levels stay as they are | Done | The board of all 48 levels was photographed with the version before and with this one: 46 are the same to the last pixel, the other two differ no more than two pictures of one version do ([PROTECTED_PLAYFIELD.md](PROTECTED_PLAYFIELD.md)). The 57 block designs were compared in the same way, and `golden.test.ts` holds the recorded games |

## Known limitations

1. **Reference game only partly inspected.** Gameplay rules and settings in REFERENCE_NOTES.md rest on genre conventions and the brief; no settings parity is claimed. The visual and background studies were made in the installed game (VISUAL_REFERENCE_AUDIT.md, BACKGROUND_VISUAL_REFERENCE.md); only two stages were recorded with sound.
2. **Motion blur is background-only by design.** It is off by default and never applied to the playfield; samples near the board's edge can pick up a little of the board's colour.
3. **Reflection quality does nothing.** The `graphics.reflections` setting is passed to environments but read by none, and it is not in the UI. Reflections come only from the environment map and material fresnel; there are no screen-space or planar reflections.
4. **VR is unverified on hardware.** It has been tested only under IWER emulation. In addition:
   - it renders without post-processing and shadows;
   - the in-headset menus are limited, and settings must be changed on the desktop;
   - the special modes were played there by the built-in player only.
5. **Music is synthesised live.** There are no recorded masters, stems or DAW projects. Whether it meets the "commercial soundtrack" bar is the owner's call. The analysis acceptance corpus is synthetic, too.
6. **Content packs are build-time only.** There is no runtime import. New block surfaces, SFX timbre presets and impact profiles still need code in `src/`.
7. **Save export leaves out Music Room files.** Settings, progress, stats, high scores and replays are exported; the player's own audio files are not. Every origin and browser profile has its own save (`Play.cmd` uses its own Chrome profile).
8. **Spatial audio is limited.** Only creature sounds (footsteps and the spider set) are positioned in 3D.
9. **Some features have no automated test:** fullscreen, GPU device-loss recovery, dynamic resolution, controller rumble and VR haptics, the mapping wizard UI, camera settings.
10. **Block themes have gaps.** Blocks are opaque (translucency is shader-simulated), and there are no per-theme spawn animations or theme particles.
11. **Some schema fields are unused:**
    - the manifest's `recommendedQuality` is unused;
    - hidden spawn rows are configurable only in `RuleConfig`, not by the player.
12. **External audio analysis is experimental.** It is a developer-tools feature, and it depends on the browser's screen-share prompt including audio.
13. **GPU memory is not measured in bytes.** It is reported as geometry and texture counts plus JS heap.
14. **Tempo detection has known weak spots.** It can lock to double or half tempo on very slow or very fast unknown music, and syncopated grooves take longer to lock (AUDIO_ANALYSIS.md §10). The game's own tracks use their exact beat grid.
15. **The Last Frontier has no mounted riders.** The two rider models (`horse-rider-a.glb`, `horse-rider-b.glb`, from `assets/blender/scripts/frontier_riders.py`) are corrupt at the source: the horse is tipped on its side and the rider is not seated, which is why the script's own previews are blank. They used to walk the road underground. The layers now use the saddled horse on its own; the rider files are left in place, unused, until the script is fixed.
16. **New music has been measured, not heard.** The sixty-two tracks added on 2026-12-22 (thirty, then eighteen and then fourteen, each batch written by a separate agent), the four Savanna Dawn tracks added on 2026-12-23, the ten tracks of the ten worlds added on 2026-12-24, Wall of Sand's of 2026-12-25, Christmas Eve's three, Morning on Mars's three, Eternal City's three, Ozymandias's three, Dawn Patrol's three, Open Arms's three and Ten Thousand Li's three of 2026-12-26, Crane Castle's three of 2026-12-27, Earthlight's three of 2026-12-31 and Broken Skyline's three of 2027-01-02 pass the composition tests and the whole-track mix measurements (the figures are in AUDIO_ASSETS.md), but nobody has listened to them yet.
17. **Seven worlds were relit on 2026-12-22, not all.** The Abyss, Luminous Tide, Northern Lights, Deep Cosmos, Ember Core, Ember Foundry and Dark Storm were brightened and enriched through their own layers. Moving Sands was left alone on purpose; the other fifteen got only what every world got that day (the clear light show, the beat in the well, the walkers' gait, new music). The relit worlds were judged by eye on WebGPU; on WebGL 2 only The Abyss was looked at.
18. **The three new worlds are built, not photographed.** Coral Shallows, Mirror Flats and Golden Steppe use only the engine's own layers (procedural terrain and water, sky gradients, shared creature models). They are stylised next to the worlds built on photographs or Blender scenes. Coral Shallows had no reef at first; it now has one made of six models the owner downloaded from Sketchfab (four coral mounds, sea fans, a school of reef fish), on a sand floor with ripple marks, patches and pools of shade, and its two heaviest coral models would not simplify below 312,000 and 179,000 triangles. Golden Steppe's ground was plain at first and was given the `grass` layer the same day; its grass is planted for the game's own camera, so in VR there is none behind the viewer.
19. **The playfield's pixel baseline is out of date.** The blocks, ghost and clear changed on purpose on 2026-12-22, and the same evening the landing light, the darker glass and the well as a line of light; `scripts/playfield-baseline.ts --compare` reports every world as changed until a new baseline is captured, which waits for the owner's approval of the new look. Moving Sands differs only in the two things every world shares, the ghost outline and the single next piece (0.9 % of the picture); its blocks, light and camera are pixel-identical.
20. **Worlds with shadows of their own and worlds with a mirror now cross without errors (fixed on 2026-12-24).** Going from Dark Storm, The Last Frontier or The Web straight to The Veil, Mirror Flats, Frozen Kingdom, Future Nights or Northern Lights, or back, used to raise WebGPU "ShadowMaterial" errors for as long as both were on screen: the mirror's own choice of outputs also reached the other world's shadow map, which is drawn inside the mirrored view. The mirrors share one helper now (`components/mirror.ts`), which answers only the mirror's own request; `mirror.test.ts`, `e2e/rendering.spec.ts`.
21. **`e2e/practice.spec.ts` is unreliable under load.** On 2026-12-22 it failed on the day's work and on the commit before it alike while other heavy jobs were running; it had passed earlier the same day.
22. **Dead Acre's near zombies are solid figures now**, at their animation's own pace and dimmed until they sit among the horde's silhouettes; the far horde is still the procedural figures and was not changed.
23. **Blackwater was measured on a busy machine.** Its animals are models that were already in the project (a hammerhead school, an anglerfish, mantas, a great white shark), solid in moonlight since 2026-12-25 or as glowing points on black water, by the player's choice; its bait ball is then five thousand scanned sardines, and its jellies are the engine's own. Since 2026-12-24 a `stage.ts` of its own draws the ring of lanterns and a ball of bait fish that parts before the shark, and one current carries everything small. Its frame rates in PERFORMANCE.md were taken while other programs were using the machine. Three optional models that would add to it are listed in REAL_ASSET_PIPELINE.md.
24. **The landing light is tuned by eye from film strips, not played by the owner yet.** How bright the swell is, how far it spills (about 2.6 cells) and how much light the falling piece holds (`FALLING_LIGHT`) were set from 60 fps strips beside the reference; they are single constants and easy to move.
25. **Savanna Dawn's new animals have been judged from film strips, not from play.** It was built on 2026-12-23 from seven models the owner downloaded (elephant, giraffe, zebra, lion, rhinoceros, acacia, baobab). Since 2026-12-24 every animal in it can be drawn in dots (the zebras by their own stripes; solid models are the default since 2026-12-25), walks, halts, turns and grazes on a round of its own, and there are six elephants. All of it was judged from frames and film strips at three states of the run (night, half-light, day). Its solid animals stand on a soft patch of shade and cast no true shadows on the grass (the playfield's shadow map does not reach the world), the acacia crowns thin into dots at a distance (alpha-tested leaf cards under the `model` layer's dithered fade), the rise the lion stands on is a terrain cone, and a zebra that bolts on a QUAD runs through whatever is on its line. Measured on a busy machine it runs at about 164 fps at 2560×1080 on WebGPU and at 73 to 76 fps at 4K on WebGL 2 (PERFORMANCE.md). It is not in the Voyage. Its four tracks are measured, not heard.
26. **The owner has not played the ten worlds of 2026-12-24.** Monsoon Terraces, Night Train, Echo Hollow, Star Atlas, Event Horizon, Valley of Giants, Sundog Coast, Monarch Grove, Painted Springs and Ink and Water are finished as landscapes, light, weather and dots, each with components, a track and tests of its own. Six of them have downloaded models: Valley of Giants its dinosaurs, great plants and a meadow of scanned ferns, Sundog Coast its whale, penguins, seals, petrels and icebergs, Monsoon Terraces its buffalo, ibises, palms, bamboo and house, Ink and Water its koi, boat, pine, pagoda, bamboo and dragon, Night Train its steam engine, carriages, poles, signals, firs, cabins, chapel, station, fishing boats and lighthouse, and Echo Hollow its crystals, boat, trout, bats, stalagmites and flowstone in a cave built out of scanned rock. Star Atlas stays without models, as the owner preferred it, and Event Horizon, Painted Springs and Monarch Grove need none beyond what they have. They were judged from frames and film strips on both backends, at night, in half-light and in full light, and played by the built-in AI; the owner has not played them. They are not in the Voyage. Frame rates are in PERFORMANCE.md, and what each world still wants is in [docs/handoff/](docs/handoff/README.md). The same holds for **Wall of Sand** (2026-12-25, at the owner's request: "huge sand storm in desert with wind"): a wall of dust three hundred metres high that rolls closer all through the run, lit by the moon, the sun and its own lightning, comes over the board at two thirds of it and lets go into a blue day; an old airliner and bent date palms stand before it, both real models. And for **Christmas Eve** (2026-12-26, at the owner's request: "santa claude and christmas (snowing and santa)"): a snowed-in cottage under the Gates of the Arctic in Alaska, whose mountains come out of the survey's heights; a twenty-metre spruce that lights up lamp by lamp with the run, its star last; and Santa Claus with four deer, who comes home out of the snowfall when a run begins and drives out past the moon on every QUAD. And for **Morning on Mars** (2026-12-26, at the owner's request: "Mars"): the floor of Ius Chasma in the greatest canyon of the solar system, its walls out of measured heights, its ground out of scans made from the rover's photographs, with NASA's own models of Perseverance and Ingenuity; from a night under clouds of mother-of-pearl to a blue sunrise and the day. And for **Eternal City** (2026-12-26, at the owner's request: "encient city"): Rome by the Tiber on a night of its festival in the year 204, with the stars where they stood then, two banks of temples and houses lit by their own fires, a galley that rows to the music, and the sun that climbs down the columns in the morning. And for **Ozymandias** (2026-12-26, at the owner's request: "Piramids and pharos"): Shelley's sonnet told backwards. Tonight a colossus of Ramesses II stands to the belt in sand before a pyramid stripped to the stone; with every line the stars turn back, the dune sinks and the white casing returns, until pyramid and king stand in the sun as they were built. And for **Dawn Patrol** (2026-12-26, one of the themes the owner knows from the reference and asked for in our own design): balloons before sunrise over a valley full of mist at the foot of the Sandia Mountains. Their burners fire with the music and answer every clear, each lights its balloon like a lantern and the mist below it, and with every line more of them come up until the sun stands over the hills. And for **Open Arms** (2026-12-26, at the owner's request: "rio de jeneiro with Jesus statue in the seen"): Rio de Janeiro on the last night of the year, from beside the summit of Corcovado, every house and street lamp out of the city's own open maps, the statue of Christ in its floodlight on the right. Every clear sends up fireworks that light the city and stand in the lagoon, a QUAD the great show along the beach of Ipanema, until the first sun of the year finds the statue and climbs down to the streets. The statue's model is the third placeholder of this private build, to be cleared or replaced before the game is ever shown to anybody else (DEPLOYMENT.md). And for **Ten Thousand Li** (2026-12-26, at the owner's request: "new china with chinese wall in the seen"): the Great Wall at Wulonggou in the mountains of Hebei, out of two drone scans of the real one, in the light of moon and torches. Every line lights a signal fire on the watchtower beside the board, as an order of 1466 counts the enemy, and the next tower answers, and the next, to the horizon; mist fills the valleys, the sky turns red, and the sun comes over the ridge on autumn woods. And for **Crane Castle** (2026-12-27, at the owner's request: "also new level japan like some samurai ninja level"): Tsuruga Castle in Aizu over the blossom of its cherry garden, out of a scan of the real one, on a night of full moon. A samurai keeps watch beside his fire, which leaps up at every landing; for every line light runs through the lanterns to the foot of the keep (ninja who ran over the roof were taken out at the owner's request on 2026-12-31). The moon goes down behind the gallery, a rosy band comes up over the hills, and the morning finds white walls and pink trees.
27. **The special modes have been played by the built-in player, not by the owner.** How hard they are, how long a game takes, what the power-ups cost and how fast one rises in level were set by counting what the built-in player does, and by eye from pictures and film strips. All of it is numbers in one place each (`MOD_DEFAULTS`, `ABILITIES`, the entries of the modes, `src/progress/levels.ts`).
28. **The sounds of the modes have been measured, not heard:** no gaps, no clipping, no clicks (`modeSynth.test.ts`), but nobody has listened to them yet.
29. **Touch has been tried in Chrome's emulation of phones and tablets only.** How a drag, a flick and the thumb buttons feel, the hum of the phone and the frame rate of the worlds on a phone have to be judged on a real one.
30. **A replay of a special mode plays by the rules of today.** It holds the keys of the game. If a modifier is changed later, older replays of it play differently from there; those of the first modes are held by a test.
31. **How hard Hexagons and Triangles are was set by simulated players.** The owner has played both: they look right, and the first set of triangles was too hard. The easier one, and the size of the well since every line goes on its own, were chosen by what a player does who sees only some of the places a piece could go to (docs/game-modes/GAME_MODES.md, section 9); the owner has not played these yet, and whether it is a good game is for people to say. Both modes cannot be put together with modifiers, so no mode of one's own and no challenge has them.
