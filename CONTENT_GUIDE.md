# Content guide

How to add a world (a stage) to the game without touching engine code. Folded Sky (`content/stages/folded-sky/`) was added this way as a scalability test: every file it needs lives in its own folder, and no file under `src/` was changed for it. This guide uses that first, small version of it as the worked example from start to finish; the level itself has been rebuilt since (section 9, "A lake that mirrors what is painted, and a sky that folds").

For the richest data-only example, read `content/stages/moving-sands/stage.json`: procedural dunes (`terrain`), Blender ruins snapped to the dunes (`gltfScene`), a camel caravan built from a Blender model and rig (`creatureHerd`), a themed line clear (`sandSpiral`) and a themed entrance (`sand`). Moving Sands has no `scatter` layer (instanced props of the project's own kit); real trees, stones and houses are copies of real models ("Copies of real models" in section 9). Its far background is the one part that is not data-only: the stage module (`content/stages/moving-sands/stage.ts`) registers `sandsNightSky` (a generated night sky: airglow, a Milky Way with dust lanes, coloured twinkling stars, the slow turn of the sky) and `sandsFarDunes` (receding ridgelines of a generated dune sea, scanned kopjes and spindrift), with the dune geometry in plain TypeScript in `duneField.ts`.

**Making a level from scratch?** Start with [ADDING_LEVELS.md](ADDING_LEVELS.md): the whole way from an idea to a pushed commit, with a command that creates a working level (`node scripts/new-world.ts <id> "<Name>"`). This guide is the reference behind it.

Related documents: `BLENDER_PIPELINE.md` (models), `AUDIO_ASSETS.md` (music and sound), `ASSET_LICENSES.md` (origin and licence of every shipped file).

## 1. How stages are found

There is no registration list. `src/stages/registry.ts` discovers content with Vite `import.meta.glob`, so the file set is fixed when Vite builds the module graph:

| Pattern | What it provides |
|---|---|
| `/content/stages/*/stage.json` | core stage manifests |
| `/content/packs/*/pack.json`, `/content/packs/*/stages/*/stage.json` | optional content packs (none ship) |
| `/content/**/stage.ts` | stage modules, loaded lazily the first time the stage is prepared (shown or preloaded) |
| `/content/**/music/*.ts` | composition modules, loaded lazily |
| `/content/**/music/*.json` | file-track metadata (`track.json`) |
| `/content/**/*.{glb,gltf,png,jpg,jpeg,webp,avif,ogg,mp3,wav,flac,m4a,opus}` | asset URLs (hashed in production builds) |
| `/content/**/*.rig.json` | data files (creature rigs) |
| `/content/shared/reactivity/*.json` | shared reactivity profiles |
| `/content/campaigns/*.json` | campaigns (Voyage) |

Every manifest is validated (section 9). Valid stages are sorted by `order`, then by id. Invalid stages are kept with their errors and marked unavailable; they never stop the game from starting.

Paths inside a manifest are relative to the stage folder (`models/desert.glb`, `./music/main.ts`). A path that starts with `/content/` is absolute, which is how stages share files from `content/shared/` or reuse another stage's model (`/content/stages/frozen-kingdom/models/ice.glb`).

Only the file types above can be referenced. In particular, `ctx.assets.json()` serves only `*.rig.json` files; any other JSON outside a `music/` folder is not bundled.

## 2. Folder layout

```
content/
  campaigns/voyage.json            the Voyage campaign
  shared/
    blocks/*.glb                   block designs (blocks.py)
    creatures/*.glb, *.rig.json    rigged creatures (creatures.py)
    flora/flora.glb                instanced props (flora_kit.py)
    reactivity/*.json              reusable binding profiles
  stages/<id>/
    stage.json                     required: the manifest
    stage.ts                       optional: SDK module (custom components, effects, transitions)
    assets.json                    licence metadata for the folder (documentation)
    music/<track>.ts               composition tracks
    music/<track>.track.json       metadata for audio-file tracks
    models/*.glb                   stage models
    previews/thumb.jpg             stage-select artwork
```

The first Folded Sky contained exactly:

```
content/stages/folded-sky/
  stage.json
  stage.ts
  assets.json
  music/main.ts
  textures/sky_band.webp
  textures/sky_detail.webp
  previews/thumb.jpg
```

| File | Required | Notes |
|---|---|---|
| `stage.json` | yes | The folder name must equal the manifest `id` (kebab-case). |
| `stage.ts` | no | Only if the stage registers its own components, line-clear effects or transitions. Named by the manifest's `module` field. |
| `music/*.ts` | one per composition track | Referenced from `music.tracks[].src`. |
| `music/*.json` | for file tracks | Referenced from `music.tracks[].meta`; must be inside a `music/` folder to be bundled. |
| `models/*.glb` | if referenced | Any path works as long as the extension is in the asset list; `models/` is the convention. |
| `previews/thumb.jpg` | no | Missing thumbnail = validation warning; the stage select paints a card from the palette instead. |
| `assets.json` | by convention | No code reads it. `ASSET_LICENSES.md` is the inventory that the test suite checks. |

## 3. What content may import

`stage.ts` and `music/*.ts` may import only the public Content SDK (`@game/sdk`) and three.js. `eslint.config.js` enforces this for `content/**/*.ts`:

```js
'no-restricted-imports': ['error', {
  patterns: [{ group: ['../../src/*', '../../../src/*', '**/src/**', '@/*'],
               message: 'Content may only import @game/sdk, three and three/tsl.' }],
}],
```

The rule blocks anything that reaches into `src/`; it does not list allowed modules. three.js entry points are therefore fine: Folded Sky imports node materials from `three/webgpu` and TSL functions from `three/tsl`. `@game/sdk` is an alias for `src/sdk/index.ts`, configured in `vite.config.ts`, `vitest.config.ts` and `tsconfig.app.json`.

The SDK exports:

| Export | Purpose |
|---|---|
| `defineStage`, `SDK_VERSION` | the stage module wrapper and the running SDK version |
| `z` | zod, for component parameter schemas |
| `zColor`, `zVec3`, `colorUniform`, `floatUniform`, `linear`, `seeded`, `scaledCount` | parameter types, TSL uniforms, sRGB-to-linear colour, deterministic random, quality-scaled counts |
| `frameUniforms` | per-frame TSL uniforms (time, music features, clear pulse, danger, fog density, flash limit, screen effects; since 1.5 also `heat`, `clearWave`, `comboLevel`, `pieceX`, `stackHeight` and the clear-front slots). The board and blocks read some of these, so their meaning never changes (PROTECTED_PLAYFIELD.md) |
| `environmentUniforms` | since 1.7, world-only uniforms: `music.*` (the music director's drives, already scaled by the Background intensity music level) and `level.*` (the Background intensity levels). Use these, not `frameUniforms.bass` or `beatPulse`, for music in a world's shaders |
| `MUSIC_DRIVES`, `MUSIC_CUES` | since 1.7, the drive and cue names |
| `clearFront`, `clearFrontMotion`, `clearFrontRaw` | the world clear wave in a shader (SDK 1.5): the travelling front at a world position, scaled for light or for motion (section 6.1) |
| `frameUniforms.worldEvents` | the accessibility World events setting: 1 full, 0.5 calm, 0 off. Worlds with creatures or sudden events read it (The Veil: at calm the mist opens less and the lights fly only half way to the giant; at off they stay where they are, and he stands and breathes) |
| `frameUniforms.weatherIntensity` | the Storm intensity setting (SDK 1.6): 0.55 subtle, 1 normal, 1.35 heavy, 1.7 extreme. Weather worlds scale rain, wind and lightning with it, never gameplay (Dark Storm) |
| `noBloom`, `additiveFog` | exclude a material from bloom; distance-fade an additive colour |
| `dotCloud`, `sampleModelDots`, `currents`, `currentsAt`, `CURRENTS_MAX`, `pixelSize`, `Noise2` | since 1.10, the worlds' dots: see "Dots" in section 9 |
| `bakedNoise`, `noiseAt` | since 1.10, `mx_noise_float` at a small part of its cost, and the same noise in plain numbers: see "Noise in a shader" in section 9 |
| `mirrorWorldOnly` | since 1.10, for a component with a mirror of its own (three's `reflector()`): it mirrors the world without the playfield, to the plain colour output, and leaves the passes inside it alone (the shadows of a world that is fading out). `stillLake` and the `water` layer use it. Since 1.14 it takes a `MirrorCast`: what only the mirror shows (`only`), and what it leaves out (`never`) |
| `DAYLIGHT` | since 1.10, the numbers of the night every run begins in: see "The run's light" in section 6.1 |
| `modelKinds`, `modelCopies`, `disposeKinds`, `turned`, `CopyStand` | since 1.11, a real model standing in many places at once: see "Copies of real models" in section 9 |
| `createGroundShadows` | since 1.11, the soft dark ovals under things that stand or walk on a ground of your own: one draw call for all of them (a `model` layer has its own, see its `shadow`) |
| `treeKinds`, `wood`, `TREES`, `FAR_TREES` | since 1.11, real trees for a slope or a valley: models near by, a lighter model further off, pictures of them far away (section 9) |
| `fishBody`, `shoalOf`, `poseFish`, `swimWave`, `fishPicture`, `lightOrgans` | since 1.11, shoals of scanned fish (section 9) |
| `loadRelief`, `reliefDome`, `landCover`, `landLit`, `levelCloud`, `hourColors`, `asShown` and others | since 1.12, real land out of survey heights, lit live: see "Real land and a still lake" in section 9 |
| `stillLake`, `LakeRings` | since 1.12, a lake that has the world a second time, with rings where something touches it; since 1.13 also a frozen one; since 1.14 at any scale (`ripples`, `ringSize`), leant by what wades in it (`lean`), and with a mirror picture of its own choice (`cast`); since 1.15 for rough water (`soft`) (section 9) |
| `starField` | since 1.13, the stars of a real sky for a `dotCloud`: a few bright and many faint, thicker along the Milky Way (section 9) |
| `revealMask` | since 1.11, the dithered fade by which the built-in layers cross from one world into the next, for a solid material of your own |
| `bodyDots`, `restOf` | since 1.14, for an animal that a component of your own poses and lights: `restOf(mesh, root)` gives the places of its corners at rest, `bodyDots(many)` turns its solid material into dots that sit on its skin, for whoever chose dots (Christmas Eve's team, The Veil's stag) |
| `paintedView`, `metresOf`, `unrooted`, `greyOf`, `heldBack` | since 1.20, a whole view that `scripts/baked-view.ts` has worked out once: the walls it is shown on, the place every point of it has in the world, what is hidden behind what (`shows`), and the numbers of its pictures as light again (section 9, "A whole view worked out in a renderer" and "Bombs, and rain that makes a mirror") |
| `flipbook`, `flipAt`, `flipCorner` | since 1.20, simulated smoke, clouds and flames as a sheet of pictures: each point moves on along the way it goes until the next picture, so that few pictures make a smooth film (`scripts/fluid.ts` makes the sheets; section 9, "Bombs, and rain that makes a mirror") |
| `makeRecipeEffect`, `runRecipe`, `BASE_RECIPE`, `ClearRecipe` | line-clear particle recipes |
| `resolveBlockPreset`, `BLOCK_PRESETS` | block surface presets |
| `composition`, `hold`, `arp`, `bassline`, `beat`, `melody`, `stab`, `once` | the music composition DSL |
| types | `ComponentFactory`, `EnvironmentComponent`, `EnvironmentContext`, `EnvFrame`, `LineClearEffect`, `TransitionEffect`, `GroundField`, `WorldSounds`, `StageAssets`, `AudioFeatures`, `FileTrackMeta`, and since 1.5 `SectionInfo`, `CallInfo`, `CallAction`, `ViewInfo` and others (`src/sdk/index.ts`) |

### SDK versions

`src/sdk/version.ts` holds `SDK_VERSION = '1.20.0'`. Minor versions add API, major versions break it.

| Version | Added |
|---|---|
| 1.0 | the base API: everything not listed in a later row |
| 1.1 | themed transitions (`TransitionEffect`, `sdk.transitions`), `WorldSounds` (`ctx.sounds.emit('footstep', …)`), `additiveFog` |
| 1.2 | `GroundField.surface(x, z)` and `GroundField.setWaterLevel(y)` (the water component declares its surface so a VR viewer stands on it) |
| 1.3 | `ctx.shakeWorld(strength, seconds)`: a decaying tremor of the world root only (never the board, HUD or camera; off under reduced motion and in VR, scaled by the screen-effects setting), and `frameUniforms.screenEffects` (the screen-effects setting, 0 in VR) for screen-space world effects. Ashen Vigil uses both |
| 1.4 | creature world sounds: `ctx.sounds.emit()` accepts `skitter`, `crawl`, `silk` and `webHum` (see "World sounds" in section 9), and the `WorldSoundName` type |
| 1.5 | liveliness (section 6.1): the world clear wave (`clearFront()`, manifest `clearWave`, the built-in components' `clearWave` parameters), the long-lived signals `game.heat`, `game.clearWave`, `game.backToBack` and `game.stackHeight`, section states (`sectionStates`, binding `when`, `onSection`), event call-ins (`events`, `onCall`, `ctx.view`), piece-motion events (`move`, `rotate`, `spawn`, `hold`, columns) and `AudioFeatures.sectionKind` |
| 1.7 | Living worlds (§6.5): the Environment Music Director's drives as bindable features (`music.body`, `music.motion`, `music.detail`, `music.intensity`, `music.tension`, …) and shader uniforms (`environmentUniforms.music.*`, `environmentUniforms.level.*`), `EnvFrame.music` and `EnvFrame.levels`, `EnvironmentComponent.onMusicCue`, the call-in triggers `music:<cue>` and `ambient` (with `every`), the call-in fields `group`, `weight`, `vary` and `when`, the `pulse` and `wave` actions, Background intensity classes, `living.json` per world, and side-on `model` passes (`pass.path: "lateral"`) |
| 1.8 | Music: the generators `riff`, `euclid` and `strum`, and the instrument kinds `organ`, `guitar`, `flute` and `brass`. Play-along: a composition's `stinger` instrument also voices the notes the music plays in answer to the player's moves (nothing to author). Worlds: `terrain` takes its own distance `haze` and `beams` a `fog` share, so a world's air or water can be brighter or thinner than the scene fog, which also falls on the blocks. Play: `environmentUniforms.play` is the player's kick (it jumps with every clear and decays in about a second; the music drives already include it), and `particles` layers answer it through `play` {`glow`, `swell`}. Blocks: the `litGlass` material (glass that holds light; set a one-colour `palette` with it). It also tells a landing itself, with light that swells in the piece and spills into the blocks around it instead of a flash and sparks (preset field `landing`, 1 for lit glass), and stands in a well drawn as one thin line of light in the world's accent instead of the metal rails (preset field `well: "light"`); a world can set either in `blocks.overrides`. Daylight: every run begins at night and the light comes up with its progress, its lines or its minutes (`environmentUniforms.daylight`); the host grades every layer's materials, a model's own included, so a world needs to do nothing, but whatever should shine through the night must be an additive layer or brighter than white (HDR), as lamps, lava and stars are. Natural light: the `godRays` layer and the terrain's `waves` caustics. Ground cover: the `grass` layer. Standing things: `model` layers take the world's `haze`, a soft foot in the `ground` and the water's `caustics`; the terrain takes `patches` and pools of `shade` |
| 1.9 | The run's light as a signal: `game.daylight` (0 at night, where every run begins, .. 1 by day and in the menus) and `game.night` (its opposite) are bindable features, and `GameSignals.daylight` reaches a component's frame. With them a world can have what belongs to the dark and what belongs to the day: stars, a Milky Way and fireflies that go out as the light comes up, a sun that is not there yet. The `sky` takes `disc.sunrise` (degrees the disc stands below its place while the bindable `rise` is 0) and its Milky Way's strength is bindable as `milkyWay`. Savanna Dawn uses all of it |
| 1.10 | Dots. For components: `dotCloud` (one cloud of points, posed, lit and sized by your own shader functions), `sampleModelDots` (dots off the real surface of a model), `currents` and `currentsAt` (water and air that carry things, the same flow in a shader and on the CPU), `pixelSize`, `Noise2`, `bakedNoise` (noise that a full-screen material can afford), `mirrorWorldOnly`, `DAYLIGHT` (the numbers of the host's night) and `ctx.layer(id)` (what another layer drew). For the `model` layer (section 6.6): trails of light (`particles.glow.trail`), bands of light through a body (`glow.pulse`), a body under the dots that hides what is behind it (`occlude`), `crisp` painted dots, `even` spacing on bodies of different sizes, fewer dots on hair (`thin`), dots only on the light parts of a coat (`pattern`), finer colour reading (`texels`), walkers that `stroll`, bones held still in a clip (`animation.hold`), call-in clips a walker stops for (`halt`), and the bindable targets `glow`, `pulse` and `emissive`. For the `particles` layer: `flow`, a current that carries the whole volume. For the `terrain`: `blockShadow`. Blackwater and Savanna Dawn use most of it |
| 1.11 | Solid models. The player chooses whether animals and things are drawn as solid 3D models (the default) or in dots, under Settings → Graphics → World; a component reads it from `ctx.quality.objects` (`'solid'` or `'dots'`). A `model` layer written for dots needs nothing for it, and takes its solid look from `solid` (section 6.7). For every solid `model`: `light` (a fill and a bright rim where no lamp of the scene reaches), `shadow` (a soft one on the ground under each) and the bindable target `exposure`. `fishSchool.src` and `glowSchool.solid`: scanned fish. For components: `modelKinds` and `modelCopies` (a real model in many places at once), `treeKinds` and `wood`, `fishBody` and its helpers, `revealMask`, and `material.userData.ownNight` for a material that works out its own night (section 9). Night Train, Echo Hollow and Valley of Giants use most of it |
| 1.12 | Real land. `scripts/build-relief.ts` works out what is seen from one place on earth from the survey's heights, and `reliefDome` with `landCover`, `landLit`, `levelCloud` and `hourColors` lets a level paint and light it live, shadows included. `stillLake` mirrors it, clear near its shores, with rings and breezes. Alpine Horizon uses all of it (section 9, "Real land and a still lake") |
| 1.13 | Winter. `stillLake` takes `frozen`: the lake is ice, its surface stands still and mirrors as polished ice does, and what lies on it and in it is the level's own (`over`, `below`). `starField` gives the stars of a real sky. Frozen Kingdom uses both |
| 1.14 | Water at another scale. `stillLake` takes `ripples` and `ringSize` (how large its waves and its rings are: a lake seen from high above, or one a giant wades in), `lean` (what else leans the surface: the wake of his steps) and `cast` (`MirrorCast`: what only the mirror has, and what it has not). `bodyDots` and `restOf` draw an animal of a component's own in dots. The Veil uses `lean` and the dots (section 9, "A wood in mist, and a giant in it") |
| 1.15 | A river at night. `stillLake` takes `soft`, for water that is rough: a point of a choppy river takes in a long strip of the mirrored world, and with `soft: 1` all of it is averaged. A calm lake reads five places of it, which shows as grain where the water is stirred. Eternal City uses it, and draws the streaks of its fires itself (section 9, "Fires over black water") |
| 1.16 | A flame one hears. `ctx.sounds.roar?.(id, level, brightness, pan)` keeps the roar of a burner or a blast sounding while you call it, and follows the flame closely; four at once (section 9, "World flames"). Dawn Patrol uses it for its balloons |
| 1.17 | Fireworks one hears, and music that knows where it stands. `ctx.sounds.emit()` accepts `firework` (a shell that bursts a long way off) and `crackle` (the glitter after a golden one), see "World sounds" in section 9. A section of a composition whose parts are raised says so with `up` (half tones), and the flourish of a QUAD and the play-along notes go up with it. Open Arms uses both |
| 1.18 | Blocks that are not squares. `cellToWorld(x, y)` gives the middle of a cell in the well that is being played: in one of hexagons or triangles a row goes up and down from cell to cell, and a row of triangles is only 0.7 high. Ask for it when something happens, and again the next time: a well of triangles folds over as its lines go, and then the same cell is elsewhere |
| 1.19 | Hexagons and triangles in every world; the line `blocks.shapes`, which one world had, is gone. Clear effects get `ctx.cols`, the cells in a row of the well: what runs along a row goes from `cellToWorld(-0.5, y)` to `cellToWorld(ctx.cols - 0.5, y)`, and which side of the well a cell is on is the sign of its `x` there (`awayFromMiddle(x)` is the way a spark leaves it: in a row of eleven one cell stands in the very middle, and sends its sparks to both sides). Never count on ten: Narrow Well has six, triangles eight. `lines` is how many rows go: 4 for a QUAD, and with triangles 5 or 6 at once can go too, so ask for `lines >= 4`. `underWell(mesh, eye)` is for ground that lies higher than the floor of the well: what of it lies before the well no longer hides the lowest rows (Christmas Eve, whose snow had covered the bottom row, and Morning on Mars) |
| 1.20 | Painted views and simulated clouds. `paintedView({ side, from, to, wide, high }, { eye, scale, reach })` holds what every level whose view was worked out in Blender had copied so far: `walls(deep)` to show it on, `look(…)` for the material (it finds the point of the picture that the moving eye sees, and gives its place), `shows(map, at)` for smoke, a bird or a train behind a wall of the picture, `toWorld` and `fromEye`. `flipbook(sheet, now, corner, points, moves)` shows a simulated cloud out of a sheet of pictures, blended along its own movement. Broken Skyline uses both; the older painted levels keep their own copies |
| 1.6 | Weather (Dark Storm): `ctx.sounds.weather?.(state)` keeps rain and wind beds sounding (call it every frame or so with `rain` 0..1.5, `wind`, `gust` and an optional `surfaces` mix of water, rock, wood and foliage; the beds fade out soon after the calls stop), `ctx.sounds.storm?.(sound)` schedules a thunder `delay` seconds ahead on the audio clock or a lightning crack (`{ kind, x, y, z, distance, energy, delay, seed, strokes, channel, tag }`; `distance` is the apparent distance that shapes the sound and picks the near or distant thunder bus), and `frameUniforms.weatherIntensity` (the Storm intensity setting: 0.55 subtle, 1 normal, 1.35 heavy, 1.7 extreme). Rain, wind, distant thunder, nearby thunder and the crack each have their own bus and volume setting (Settings → Audio → Weather). 1.4 is reserved for parallel work and may land with other additions |

Two version checks exist:

- `stage.json` `requires.sdk` (default `^1.0.0`) is checked during validation. A mismatch makes the stage unavailable.
- `stage.ts` `sdkVersion` is checked when the module loads. A missing `^` is added, so `'1.1.0'` means `^1.1.0`. A mismatch throws, and the stage fails to load at that moment.

Ranges support `^x.y.z` (same major, not lower), `>=x.y.z`, an exact `x.y.z`, and `*`. The first Folded Sky's module declared `sdkVersion: '1.1.0'` because it registered a transition, and its manifest set `requires.sdk` to `^1.1.0` to match. Always set `requires.sdk` to the same minimum as the module, so that an older build lists the stage as unavailable instead of failing when it loads.

## 4. Worked example, step 1: the manifest

Only a few fields are required: `schemaVersion` (1), `id`, `name`, `description`, `palette` (`accent`, `secondary`, `highlight`, `fog`), `lighting` (`key`, `rim`, `ambient`, `accents`), `environment.layers` (at least one) and `music.bpm` (30 to 300). Everything else has a default. Colours are `#rrggbb` strings. The minimal manifest used by the validation tests:

```json
{
  "schemaVersion": 1,
  "id": "test-stage",
  "name": "Test",
  "description": "",
  "palette": { "accent": "#ffffff", "secondary": "#ffffff", "highlight": "#ffffff", "fog": "#000000" },
  "lighting": {
    "key": { "color": "#ffffff", "intensity": 1, "azimuth": 0, "elevation": 30 },
    "rim": { "color": "#ffffff", "intensity": 1 },
    "ambient": { "sky": "#ffffff", "ground": "#000000", "intensity": 1 },
    "accents": []
  },
  "environment": { "layers": [{ "type": "sky" }] },
  "music": { "bpm": 100 }
}
```

The top of the first Folded Sky's manifest:

```json
{
  "schemaVersion": 1,
  "id": "folded-sky",
  "name": "Folded Sky",
  "description": "A granite summit above two lakes, under a sky folded into sweeping cirrus. Seeds drift on the wind, and cleared lines fold into paper cranes.",
  "order": 70,
  "theme": "heights",
  "tags": ["sky", "lakes", "mountains", "content-pack"],
  "module": "stage.ts",
  "palette": { "accent": "#f0e2c8", "secondary": "#7aa6d8", "highlight": "#fffaf0", "fog": "#c8d4e2", "plate": "#0c0f14" },
  "fog": { "color": "#c8d4e2", "density": 0.0008 },
  "backdrop": { "top": "#5f86b8", "bottom": "#4a5040", "glow": "#fff0d8" },
  "blocks": {
    "geometry": "chamfer",
    "material": "washiSheet",
    "palette": { "I": "#4ab0c8", "O": "#f2c14e", "T": "#9a6ac8", "S": "#6ab05a", "Z": "#e85a4a", "J": "#4a7ad8", "L": "#e8904a" }
  },
  "thumbnail": "previews/thumb.jpg"
}
```

### Manifest fields

| Field | Meaning |
|---|---|
| `schemaVersion` | Must be `1` (`STAGE_SCHEMA_VERSION`). `migrateManifest()` is the hook for future structural migrations; today it returns the input unchanged. |
| `id` | Kebab-case, equal to the folder name, unique across all stages and packs. |
| `order` | Sort key in stage lists (default 1000). |
| `theme` | Its tab in the world chooser: `space`, `heights`, `ice`, `woods`, `open`, `cities`, `deserts`, `shore`, `underwater` or `fire` (`WORLD_THEMES` in `src/stages/schema.ts`; `src/ui/menus/themes.ts` names them). Every world of the game has one (`themes.test.ts`); a pack's world without one stands under "Other worlds". |
| `module` | Stage-relative path of the SDK module. |
| `palette` | `accent`, `secondary`, `highlight`, `fog`, `plate` (playfield backing, default `#05060f`). Line-clear colours, transitions and the board accent read it. |
| `fog` | Scene fog `{ color, density }` (density 0 to 0.05). Without it the palette fog colour is used at the default density. |
| `backdrop` | Gradient backdrop colours `{ top, bottom, glow }`. |
| `lighting` | The fixed light rig's settings: `key` (colour, intensity, azimuth, elevation), `rim`, `ambient` (sky, ground, intensity), up to two point `accents`, `beatResponse` (default 0.4). |
| `grade` | `exposure`, `saturation`, `contrast`, `tint` [r, g, b], `vignette`, `bloomThreshold`, `bloomRadius`, `toneMapping` (`aces`, `agx`, `neutral`), `envIntensity`. |
| `camera` | `pitch`, `yaw`, `sway`, `targetY`. |
| `blocks` | `geometry` (`soft`, `chamfer`, `faceted`, `pillow`, `framed`, `procedural`, and the procedural `orb` and `tile`), `material` (a name from `BLOCK_PRESETS`, `src/rendering/materials/blockPresets.ts`; unknown names fall back to `prism`), `overrides` (any preset field), `palette` (colours for I, O, T, S, Z, J, L). Hexagons and triangles take the same material and colours by themselves ([GAME_MODES.md](docs/game-modes/GAME_MODES.md), section 9). With `litGlass` and a palette of one colour also set `overrides.hueDrift`: the degrees by which every clear turns the colour of the standing blocks (34 by default, a whole family of colours). It turns in linear light, where a pure colour has very little room: 8 is a gentle ±5 for gold, but from 1.3 on red blocks light up orange in one place and pink in the next (violet and blue have two to five degrees); `src/stages/hueDrift.test.ts` refuses a drift that goes so far. The named designs players can choose (`BLOCK_DESIGNS`, `src/rendering/materials/blockDesigns.ts`) pair a preset with a shape: the library designs `lumen`, `dichroic`, `ingot`, `ribbon`, `gel`, `rosette`, `marble` and `lantern`, plus every world's own design. |
| `environment.layers` | The world, built in order (section 5). |
| `reactivity` | Shared `profiles` and extra `bindings` (section 6). |
| `clearWave` | How the world's clear fronts travel (SDK 1.5, section 6.1): `near` (world units from the board where a front starts, default 6), `far` (where it has crossed the world, default 900: put the farthest scenery there), `travel` (seconds from near to far, default 3.2), `strength` (0 = no fronts in this world, default 1). |
| `sectionStates` | Section-keyed layer states with a crossfade (SDK 1.5, section 6.2): `fade` (seconds, default 3) and `states`. |
| `events` | Event call-ins (SDK 1.5, section 6.3): game and music moments that call a layer to act. |
| `phraseBars` | Bars per phrase for call-ins quantised to the phrase (default 4). |
| `effects` | `lineClear` `{ effect, params }` (default `prismBurst`), `transition` `{ effect, params }` (default `warp`), `landing` `{ shape, color }`. |
| `music` | `bpm`, `beatsPerBar` (default 4), `tracks`, `defaultTrack` (section 7). |
| `ambience` | `{ preset, level }` (section 8). |
| `sfx` | `preset`, `material`, `overrides` (section 8). |
| `unlock` | No longer read: every world is always open (section 10). Still parsed, so older manifests stay valid; default `{ "type": "always" }`. |
| `thumbnail` | Stage-relative image path. |
| `requires` | `sdk` range (default `^1.0.0`) and `components` (list). |
| `placeholder` | Marks unfinished content; validation warns, and release builds (`GAME_RELEASE=1`) fail the content test. |

A search of `src/` found no code that reads `tags`, `intensity`, `recommendedQuality`, `palette.pieceTint`, `effects.landing` or `requires.components`. The schema accepts these fields and gives them defaults, but they have no effect today.

## 5. Step 2: environment layers

Each layer names a registered component type and passes it parameters:

```json
{
  "id": "paper-scraps",
  "type": "particles",
  "params": { "count": 1600, "center": [0, 6, -40], "size": [160, 40, 80], "color": "#ffffff", "colorB": "#f2c14e", "shape": "petal", "spin": 2.2, "additive": false, "seed": 13, "bloom": 0 },
  "bind": [{ "target": "speed", "feature": "overallEnergy", "amount": 0.4, "category": "particles", "attackMs": 300, "releaseMs": 1500 }],
  "minDetail": "low"
}
```

| Key | Meaning |
|---|---|
| `id` | Optional but recommended. It is used by reactivity scopes, profile `layers` lists and error messages. |
| `type` | A component type: built-in, or registered by the stage module. |
| `params` | Validated against the component's zod schema when the environment is built. |
| `bind` | Reactivity bindings for this layer only (section 6). |
| `minDetail` | Lowest environment-detail setting that builds the layer (`low`, `medium`, `high`, `ultra`; default `low`). |

Layers are built in order. Put `terrain` before anything that stands on the ground (`gltfScene` with `snapToGround`, `scatter`, `creatureHerd`), because the terrain installs the ground-height function they query. When a layer fails to build (an unregistered type, invalid params, a missing file or an exception), it is skipped with a console warning `[stage <id>] …`, and the rest of the world still builds.

**Layer colours come out darker than written.** A built-in layer turns its `#rrggbb` parameters into shader colours with `linear()` (`src/rendering/environments/components/common.ts`), which linearises a colour that three.js has already linearised. A colour therefore reaches the screen at about the 2.2 power of what was written, per channel: `#808080` shows as about `#373737`, and a mid-tone is both darker and more saturated than its hex (a straw `#cbb47c` shows as a deep gold). Every world is tuned to this, so it is not to be corrected in the helper; write layer colours lighter and paler than wanted (about the 0.45 power of the target, as 0..1) and judge them on a frame. A `haze.color` (on `terrain`, `grass` and `model` alike) and a `model` layer's `tint` and `ground.color` do not go through the helper and show as written.

The first Folded Sky's environment was two layers: a `sky` with a photographic `panorama` (a Poly Haven HDRI, plus a high-resolution `detail` crop of the directions the camera sees; see REAL_ASSET_PIPELINE.md) and `particles` (seeds drifting on the wind).

Scatter and gltfScene layers recolour Blender materials by name (`BLENDER_PIPELINE.md`, section 7). For example, a grove of stone lanterns and cherry trees from the shared flora kit:

```json
"materials": [
  { "match": "^stone", "preset": "stone", "color": "#e8dfd0", "roughness": 0.95 },
  { "match": "^lanternGlow", "preset": "emissive", "color": "#f4e4c8", "emissive": "#ffb46a", "emissiveIntensity": 0.6, "musicGlow": 0.8 },
  { "match": "^blossom", "preset": "foliage", "color": "#f2a8b8" },
  { "match": "^bark", "preset": "stone", "color": "#8a6a50" }
]
```

### Built-in components

Registered by `src/rendering/environments/builtins.ts`. The parameter names below come from each component's zod schema; every parameter has a default unless marked required. "Reactive targets" are the uniform names that bindings can drive.

| Type | Purpose | Parameters | Reactive targets |
|---|---|---|---|
| `sky` | Gradient sky dome with hashed stars, drifting fBm nebula, an optional sun or moon disc, and an optional photographic panorama (a landscape horizon, or an all-sky space photo). | `top`, `horizon`, `bottom`, `mid`, `midHeight`, `horizonGlow`, `horizonWidth`, `stars`, `starSize`, `nebula`, `nebulaA`, `nebulaB`, `nebulaScale`, `nebulaDrift`, `disc` {`direction`, `color`, `size`, `halo`, `intensity`, `sunrise` (SDK 1.9: degrees below `direction` it stands while `rise` is 0)}, `milkyWay`, `panorama` {`src`, `elevation`, `offset`, `exposure`, `fade`, `occlude`, `detail`, `kind`: `landscape` or `space`}, `dusk`, `bloom` | `glow`, `stars`, `nebula`, `disc`, `dusk`, `exposure`, and since SDK 1.9 `rise` (0 = the disc `sunrise` degrees down, 1 = in its place) and `milkyWay` (x its strength) |
| `particles` | Ambient GPU particle volume (dust, plankton, snow, pollen, rain, embers) with drift, wrap-around, turbulence and twinkle in the shader. | `count`, `center`, `size`, `color`, `colorB`, `minSize`, `maxSize`, `velocity`, `turbulence`, `twinkle`, `brightness`, `shape` (`soft`, `star`, `spark`, `snow`, `bubble`, `streak`, `petal`), `angle`, `spin`, `additive`, `density`, `seed`, `bloom`, `clearWave` {`brightness`, `stir`} (SDK 1.5), `play` {`glow`, `swell`} (SDK 1.8: how much the player's actions light and swell the field; on by default), `flow` {`strength`, `scale`, `speed`, `streak`} (SDK 1.10: the particles are carried together by a field of slow eddies, as snow is by water: `strength` is how far, in world units, `scale` the size of an eddy; `streak` draws each out along its way) | `brightness`, `speed`, `size`, `turbulence`, `density` |
| `water` | Displaced ocean surface: fresnel sky reflection, moon glint, glowing crests, ripples on line clears. Declares its height as the water level (SDK 1.2). | `y`, `size`, `deep`, `shallow`, `skyTop`, `skyHorizon`, `glow`, `glowStrength`, `amplitude`, `wavelength`, `speed`, `moonDirection`, `moonColor`, `rippleColor`, `chop`, `chopScale`, `reflection`, `surf` (bioluminescent surf, off unless given: breaking stretches of the main swell's crest flash cold blue, the break runs along the crest and the foam behind it fades; {`color`, `strength`, `density`, `period`, `stretch`, `range`, `clearance`, `viewZ`, `clearGlow`, `bloom`, `seed`}) | `amplitude`, `glow`, `speed`, `surf` (with `surf`) |
| `godRays` | Sunlight under water or through haze (SDK 1.8): a field of many soft rays falling from a patch of surface along the sun's direction, each a strip that faces the viewer, with finer threads inside, brightest where it enters and taken by the water on the way down, coming and going as the surface moves. A hundred rays no wider than 5 or 6 units that end above the lower edge of the picture read as light; a few wide ones that cross it from top to bottom read as stripes. Use this for natural light; `beams` are stage lights. | `count`, `sun`, `center`, `size`, `length`, `width`, `color`, `intensity`, `shimmer`, `sway`, `near`, `fog`, `play`, `seed` | `intensity` |
| `grass` | Tall grass on the terrain (SDK 1.8): tussocks of single blades, each bent as an arc by its own lean and by the wind. The wind is a field of gusts travelling over the ground, so the grass moves in waves the eye can follow, and a blade laid over shows its pale side; cloud shadows drift over the field. Blades are dark at the root and light at the tip, lit by the sun where it falls on them and glowing where it is seen through them; some carry a seed plume. The planting follows the game camera: a fan in front of the `viewer`, fine and dense near, sparser and broader far away, never nearer than `near` (which keeps the playfield clear), bare on water and on ground steeper than `maxSlope`. A clear's front lays the grass over as it passes and the player's kick lifts the wind. Put it after the `terrain` it grows on and give both the same `haze`; pick the terrain's colours near the field's so the gaps and the far hills agree. One draw call. | `count`, `viewer`, `heading`, `fan`, `near`, `far`, `thinning`, `height`, `width`, `minWidth`, `tuft`, `tuftRadius`, `plumes`, `maxSlope`, `colors` {`root`, `blade`, `dry`, `tip`, `plume`}, `dryness`, `sun` {`direction`, `color`, `strength`, `through`}, `ambient`, `wind` {`direction`, `strength`, `speed`, `gust`, `flutter`}, `sheen`, `shade` {`strength`, `size`, `speed`}, `clearWave` {`push`, `sheen`, `color`}, `play`, `bloom`, `haze`, `seed` | `wind`, `sheen`, `light` |
| `beams` | Light pillars in an arc that flash in a beat-synchronised sequence. | `count`, `radius`, `y`, `z`, `arc`, `height`, `width`, `color`, `base`, `pulse`, `sequence`, `tilt`, `seed`, `fog` (SDK 1.8: how much of the scene fog dims far beams, 0..1) | `intensity` |
| `planet` | Planet with a real surface map (or procedural bands), a soft warm terminator, an atmosphere halo lit by the light path, and optional rings: simple bands, or Saturn's measured structure with ring and planet shadows and back-lit scattering. The sun can move with a bindable `phase`. | `position`, `radius`, `map`, `mapSaturation`, `mapTint`, `mapExposure`, `colorA`, `colorB`, `bands`, `atmosphere`, `atmosphereStrength`, `lightDirection`, `lightDirectionEnd`, `night`, `rotationSpeed`, `tilt`, `incline`, `ring` {`inner`, `outer`, `color`, `opacity`, `profile`: `bands` or `saturn`, `tilt`, `seed`} | `atmosphere`, `phase` |
| `rings` | Tunnel of glowing rings receding behind the board; a light pulse travels outward each beat. | `count`, `radius`, `growth`, `spacing`, `startZ`, `thickness`, `color`, `colorB`, `base`, `pulse`, `speed`, `segments` | `intensity` |
| `gltfScene` | A stage GLB placed in the world: materials remapped by name, named parts rotated or driven as beat-synced pistons, top-level objects optionally snapped to the ground. | `src` (required), `position`, `rotation`, `scale`, `materials`, `vertexAO`, `rotate` [{`match`, `axis`, `speed`, `alternate`, `beatSync`}], `pistons` [{`match`, `axis`, `distance`, `beats`, `stagger`}], `animationSpeed`, `castShadow`, `include`, `snapToGround`, `sink`, `snapRules` [{`match`, `mode` (`lowest`, `center`, `highest`, `fixed`), `sink`, `y`}] | `emissive` |
| `lava` | Flowing molten surface: crusted fractal noise with hot seams. | `position`, `rotation`, `width`, `depth`, `crust`, `hot`, `white`, `heat`, `scale`, `flow` | `heat` |
| `emitter` | Particle bursts from fixed points on every beat, every bar, at a rate, or on line clears. | `positions` (required), `trigger` (`beat`, `bar`, `rate`, `clear`), `rate`, `count`, `shape` (burst shapes: `soft`, `spark`, `shard`, `petal`, `bubble`, `square`, `ring`, `star`), `color`, `colorB`, `intensity`, `size`, `speed`, `direction`, `spread`, `gravity`, `drag`, `life`, `swirl` | `amount` |
| `eruption` | A living Strombolian eruption at a volcano's summit. Bursts at irregular intervals (never on the beat; swelled by long intense music sections, set off by QUADs and perfect clears) throw lava bombs on ballistic arcs that cool from yellow-white to deep red, trail a short streak, land on the terrain and roll down. A bent-over ash plume is lit orange from below by the crater. Large bursts may be followed by a rare, brief branching discharge in the ash, which lights only the ash around it; none at all with flash reduction (or `dim`). List it after the `terrain` layer: it reads the summit's heights. | `vent` (required, x, z), `rimY`, `crater`, `viewer`, `fog`, `bursts` {`interval`, `bombs`, `height`, `gravity`, `spread`, `trail`, `size`, `hot`, `warm`, `cool`, `brightness`, `music`, `clears`}, `plume` {`height`, `length`, `wind`, `width`, `puffs`, `rise`, `lit`, `ambient`, `opacity`, `litHeight`}, `glow` {`color`, `strength`, `size`}, `lightning` {`enabled`, `chance`, `cooldown`, `color`, `glow`, `brightness`, `reducedFlash` (`off`, `dim`)}, `bloom`, `seed` | `glow`, `plume` |
| `clouds` | Large soft billboards for nebulae, haze, steam or murk. | `count`, `center`, `spread`, `size`, `color`, `colorB`, `opacity`, `drift`, `additive`, `seed` | `opacity` |
| `creatureHerd` | Rigged Blender creatures drawn as surface particles, solid meshes or both. Groups walk paths in caravans or herds, assemble and dissolve at the path ends, raise dust and emit footstep sounds. | `model` (required), `rig` (required), `representation` (`particles`, `mesh`, `both`), `groups` (1 to 16; each has `path` {`line` from/to, `loop` center/radius/clockwise, `polyline` points/closed}, `members`, `formation` (`caravan`, `herd`), `spacing`, `speed`, `scale`, `scaleJitter`, `delay`, `start`, `rest`, `stopEvery`, `stopFor`, `fade`, `followGround`), `particles` {`perCreature`, `size`, `color`, `colorB`, `brightness`, `jitter`, `bloom`, `additive`, `scatter`, `wind`, `lodDistance`}, `mesh` {`color`, `roughness`, `rim`, `rimStrength`}, `dust` {`enabled`, `color`, `amount`, `size`}, `seed` | `brightness`, `size`, `jitter`, `pace` |
| `model` | A GLB (Blender export, scan or licensed model) with its own materials, skeletal or morph animation, and optionally particles sampled from its real surface; instances can walk paths. Particle sizes and distances are world units at any instance scale. | `src` (required), `include`, `recenter`, `instances` [{`position`, `yaw`, `scale`, `snapToGround`, `spin`, `walk` {`to`, `via`, `closed`, `smooth`, `speed`, `phase`, `fade`, `stops` [{`at`, `for`, `clip`}], `ease`, `tilt`, `bank`, `stroll` (SDK 1.10, 0..0.6: the pace wanders by so much around `speed`, for each walker in its own time, so a herd does not march)}}], `animation` {`clip`, `speed`, `vary`, `inPlace` (remove root motion), `hold` (SDK 1.10: regex of bones kept as they are in the clip's first frame, for a clip that carries the whole body about), `stride` (the clip's ground speed in model units per second, or `"feet"` to measure it from how fast the clip's planted feet travel: legs then follow the distance walked, so feet never slide)}, `flex` [{`match`, `axis`, `degrees`, `period`, `phase`, `offset`}] (procedural bone swing), `render` (`solid`, `surface`, `particles`, `dissolve`), `particles` {`count`, `exclude`, `size`, `brightness`, `tint`, `colorMix`, `blend`, `jitter`, `spread`, `wind`, `bloom`, `shading`, `light`, `saturation`, `seed`, and since SDK 1.10 `occlude`, `crisp`, `even`, `texels` (animals in dots, section 6.6)}, `dissolve` {`period`, `onBigClears`}, `materials`, `exposure`, `tint`, `haze` {`color`, `density`} (SDK 1.8: the terrain's haze on the solid model, in place of the scene fog), `ground` {`color`, `height`} (SDK 1.8: its foot fades into the ground's colour, so there is no hard line where it stands), `caustics` {`strength`, `scale`, `speed`, `color`} (SDK 1.8: the terrain's `waves` caustics on its upward faces), `castShadow`, and since SDK 1.11 `light` {`fill` {`color`, `strength`}, `rim` {`color`, `strength`, `width`}, `day`, `night`}, `shadow` {`strength`, `size`} and `solid` (section 6.7) | since SDK 1.11 `exposure` (with `light`, or on a layer written for dots) |
| `model` (call-ins, SDK 1.5) | The same component, reacting to the run: an `events` call-in plays a named clip once over the walk (`clip`), sends a hidden instance close past the camera (`pass`), shows or hides instances with a fade (`show`, `hide`), calls revealed creatures in (`reveal`) or makes the particles flare or dissolve (`burst`). See section 6.3. | `instances[].pass`, `pass` {`duration`, `distance` [near, far], `height`, `margin`, `direction` (`in`, `out`, `alternate`), `side` (`left`, `right`, `alternate`), `ground`, `y`, `arc`, `leaps`, `scale`, `way` (SDK 1.10: points of its own way through the world, in place of the one worked out from the view, for a heavy animal that must not walk through others: Valley of Giants' Tyrannosaurus; keeping it off the board is then the world's own business)}, `particles.clearWave` | `brightness`, `pace` (walk and clip speed, x), `visible` (share of the instances shown, 0..1), and since SDK 1.10 `emissive` (with `materials`: the light of what they make shine, such as a lamp behind a window that is lit at night) |
| `model` (glow, reveal) | The same component: particles that glow and move, and creatures that arrive with the run. Shed points trail by the path velocity and curl noise (stateless in the shader); bass slowly breathes the glow and treble adds sparkle; reduced motion sheds less. | `particles.style` (`surface`, `glow`: luminous moving points for dark worlds, `glowEdges`: own colours plus a glowing overlay for bright ones), `particles.glow` {`color`, `textureMix`, `core`, `edge`, `twinkle`, `sparkle`, `drift`, `flow`, `flowRate`, `shed`, `shedLife`, `shedSpread`, `breathe`, `shimmer`, `overlay`, `size`, `brightness`, and since SDK 1.10 `trail` and `pulse` (section 6.6)}, `reveal` {`from`, `to` (game progress over which it arrives), `unlock`, `hold` (a QUAD or perfect clear calls it in once progress passed `unlock`)} | `brightness` (particles), and since SDK 1.10 `glow` (the light laid over a `glowEdges` body, apart from the body) and `pulse` (with `glow.pulse`: the bands' strength) |
| `glowSchool` | Glowing fish as soft streaks of light (additive, stateless in the shader): a school swimming a loop, or a vortex circling in the view plane around a centre (a climax ring around the board). Can arrive with game progress like `model`'s `reveal`. | `count`, `motion` {`kind` `school`: `center`, `radius`, `speed`, `spread`, `clockwise`; `kind` `vortex`: `center`, `radius` [inner, outer], `squash`, `depth`, `speed`}, `length`, `width`, `color`, `colorB`, `brightness`, `twinkle`, `bloom`, `reveal` {`from`, `to`, `unlock`, `hold`}, `seed`, and since SDK 1.11 `solid` {`src`, `size`, `light`, `organs`}: a scanned fish (`scripts/fish-model.ts`) that takes the place of the streaks for a player who has things drawn as solid models, dark, with two rows of small lights along its belly; without it a school stays streaks in either setting | `brightness` |
| `terrain` | Large procedural terrain built once on the CPU. It provides the stage's ground height; the shader adds wind ripples, glints, slope rock and snow. | `height` {`base`, `seed`, `layers`, `floor`, `clearing` {`center`, `radius`, `falloff`, `depth`}}, `mesh` {`apex`, `near`, `far`, `rows`, `cols`, `spread`}, `colors` {`low`, `high`, `rock`, `snow`, `snowLine`, `sparkle`}, `ripples` {`strength`, `wavelength`, `direction`, `speed`, `fadeDistance`}, `sparkle`, `roughness`, `rockSlope`, `glow` {`color`, `strength`}, `heatHaze`, `lava` {`strength`, `y`, `color`, `hot`, `speed`}, `caustics` {`strength`, `scale`, `speed`, `color`, `style` (`cells`, or `waves` since SDK 1.8: the light a rippling surface really focuses on the ground, bright threads that wander, split and join)}, `clearWave` {`glint`, `sheen`, `color`} (SDK 1.5), `haze` {`color`, `density`, `night`} (SDK 1.8; `night`, since 1.10, is its colour at night: a pale haze that is only darkened leaves the hills grey before a dark sky; `grass` and `model` take the same), `patches` {`color`, `amount`, `scale`} (SDK 1.8: broad irregular patches of another ground colour, such as seagrass and rubble on sand), `shade` [{`at`, `radius`, `strength`}] and `shadeColor` (SDK 1.8: soft pools of shade under what stands on the ground, which the playfield's shadow map does not reach; up to 32), `blockShadow` (SDK 1.10, default true: whether the blocks throw their shadow on the ground; switch it off where the board hangs before a wide landscape and the shadow would be a few dark shapes beside its foot) | `glow`, `ripple`, `sparkle` |
| `scatter` | Instanced Blender props (trees, rocks, crystals, kelp, lanterns, asteroids) over the ground or in a volume, clustered into groves, kept off the playfield, with wind sway. | `src` (default `/content/shared/flora/flora.glb`), `items` (required; each `mesh`, `weight`, `scale`, `tintJitter`, `tint`), `count`, `area` (`band`, `rect`, `ring`, `volume`), `exclude`, `clustering`, `clusterScale`, `materials`, `vertexAO`, `sway` {`amount`, `speed`}, `sink`, `alignToSlope`, `spin`, `seed` | `sway`, `emissive` |
| `swarm` | Procedurally animated flocks and schools. | `kind` (required: `bird`, `eagle`, `fish`, `koi`, `jellyfish`, `ray`, `turtle`, `butterfly`, `whale`), `motion` (required: `orbit` center/radius/speed, `wander` center/size/speed, `cross` from/to/speed/rest), `count`, `flocks`, `spread`, `size`, `color`, `colorB`, `glow`, `tempo`, `seed` | `glow`, `tempo` |
| `jellyfish` | Translucent pulsing jellyfish: lathe bells (fresnel rim, canals, four gonads, glowing margin) that contract and climb on each pulse, frilled oral arms and hair-thin trailing tentacles, all animated on the GPU. Homes are mirrored left and right and kept outside the cone around the board, without overlapping on screen. | `count`, `size`, `area` {`center`, `size`, `clearance`, `viewZ`}, `bell`, `rim`, `glow`, `gonad`, `pulseRate`, `pulse`, `tentacles`, `tentacleLength`, `armLength`, `rise`, `cycle`, `wander`, `brightness`, `glowStrength`, `bloom`, `seed` | `glow`, `brightness` |
| `fishSchool` | Schools of silver 3D fish with countershading, flank flashes and a swimming body wave; each school follows a smooth loop and flows through its turns. With `src` (SDK 1.11) they are a scanned fish in its own colours (`scripts/fish-model.ts`; Coral Shallows' sardines), else a lofted body with a forked tail. | `schools` (required, 1 to 4; each `center` (required), `radius`, `speed`, `share`, `clockwise`, `start`), `count`, `shape`, `length`, `back`, `flank`, `belly`, `deep`, `surface`, `light`, `flash`, `flashColor`, `shimmer`, `bank`, `beat`, `bloom`, `seed` | `flash`, `tempo` |
| `fireflies` | Fireflies drifting slowly low among the trees, flashing in real species patterns: patrollers give one J-shaped flash every five to seven seconds, synchronous fireflies flash in bursts of short pulses that roll across the swarm as a loose wave, a few rest on the ferns. Placed by view angle and distance outside the clear zone; sized for distance (a two-pixel floor, far ones dim like point sources) with depth of field for near ones. Flash reduction softens the flashes; one sprite draw call. | `count`, `area` {`azimuth`, `elevation`, `distance`, `eye`, `clearance`}, `lantern`, `color`, `core`, `brightness`, `synchrony`, `burstPeriod`, `burstFlashes`, `burstGap`, `flashPeriod`, `activity`, `perched`, `wander`, `speed`, `aperture`, `focus`, `halo`, `mist`, `bloom`, `seed` | `activity`, `brightness` |
| `dragonflies` | Red darter dragonflies: a lofted body (touching compound eyes, thorax with sutures, ten-segment abdomen, folded legs) and four transparent wings with analytic venation, pterostigma, amber base and a thin-film sheen, lit to match the photograph. Each keeps a beat outside the clear cone: hover, turn, dart on a minimum-jerk path, hover again; some hovers become glides on still wings. Wingbeats are drawn as blurred copies over the stroke. Two draw calls. | `count`, `area` {`center`, `size`, `clearance`, `viewZ`, `edge`}, `beat`, `length`, `abdomen`, `thorax`, `eye`, `venation`, `stigma`, `amber`, `iridescence`, `sky`, `ground`, `sun` {`direction`, `color`, `intensity`}, `ambient`, `slot`, `dart`, `glide`, `wingbeat`, `blur`, `bloom`, `seed` | none |
| `meteors` | Rare, randomly timed meteors (a Poisson process, a little more often in intense sections, never on the beat): thin fast streaks with a bright head and a wake that fades within a fraction of a second, moving away from their radiant. Bright ones can be green (fast) or orange (slow); occasional showers come from one radiant; rare fireballs fragment and leave a faint green train that drifts for a few seconds (none with flash reduction). Paths stay either side of the board's clear zone, in view, and above a photo's skyline; scenery hides them through the depth buffer. | `interval`, `intensityBoost`, `fireballs`, `showers` {`enabled`, `every`, `duration`, `rate`}, `distance`, `azimuth`, `elevation`, `view` {`azimuth`, `elevation`}, `skyline` ([azimuth, elevation] points), `margin`, `avoid` [{`direction`, `radius`}], `length`, `speed`, `colors` {`green`, `orange`}, `brightness`, `bloom`, `seed` | `rate`, `brightness` |
| `birdFlock` | Birds in the sky, placed by azimuth, elevation and distance from the viewer and kept out of the clear zone around the board; one instanced draw call. `murmuration`: a starling flock simulated as boids on the CPU (`src/rendering/environments/flocking/boids.ts`, 30 Hz fixed step): each bird follows its 7 nearest neighbours, the flock wheels over a soft roost, a peregrine stoops on it now and then and escape waves sweep across it, and spontaneous turns spread from its edge; birds bank from their lateral acceleration and beat their wings by speed and climb, gliding when calm. `soaring`: raptors (broad wings, seven fingered primaries, fanned tail) circling in drifting thermals, banking with the turn, flapping in rare bouts, lit by the photo's sun with backlit flight feathers. | `kind` (required: `murmuration`, `soaring`), `eye`, `clear`, `visibility`, `hazeColor`, `seed`. Murmuration: `roost` (required: `at` {`azimuth`, `elevation`, `distance`}, `size`), `count`, `speed`, `minSpeed`, `maxSpeed`, `neighbours`, `separation`, `weights` {`separation`, `alignment`, `cohesion`, `cruise`, `level`, `roost`, `bounds`, `avoid`, `flee`, `evade`, `wander`}, `maxAccel`, `wingspan`, `color`, `flapRate`, `glide`, `falcon` {`every`, `speed`, `radius`, `above`, `wingspan`}, `minPixels`. Soaring: `birds` (required, 1 to 8; each `at` (required), `radius`, `speed`, `climb`, `drift`, `clockwise`, `start`, `wingspan`), `plumage`, `coverts`, `nape`, `flight`, `under`, `underFlight`, `sun` {`azimuth`, `elevation`}, `sunColor`, `sunIntensity`, `sky`, `ground`, `ambient`, `translucency`, `flapEvery` | murmuration: `tempo`, `agitation` |
| `aurora` | Aurora curtains with travelling folds and fine vertical rays. | `ribbons`, `distance`, `base`, `height`, `width`, `low`, `high`, `alt` {`low`, `high`, `share`}, `intensity`, `speed`, `seed` | `intensity`, `speed` |
| `galaxy` | Distant particle spiral galaxy with differential rotation. | `count`, `position`, `tilt`, `radius`, `arms`, `twist`, `thickness`, `core`, `arm`, `dust`, `brightness`, `spin`, `size`, `seed` | `brightness`, `spin` |
| `city` | Instanced night-city skyline on a street grid with procedural windows, neon strips, rooftop beacons and abstract holographic billboards. | `count`, `near`, `far`, `spread`, `grid`, `street`, `height`, `width`, `skyline`, `ground`, `exclude`, `facade`, `windows`, `neon`, `windowDensity`, `windowBrightness`, `floorHeight`, `windowWidth`, `neonShare`, `billboards`, `seed` | `windows`, `neon` |
| `traffic` | Night traffic: headlight and tail-light pairs in platoons, each lane slowing and speeding up as a whole with brake lights; lamps are directional (headlights towards you, tail lights going away). Three kinds of road, combinable: every street of a `city` layer's grid (with street lights on both kerbs), an elevated `expressway` along the waterfront (deck, piers, median lamps), and `roads` seen across water in a panorama: arcs at a constant distance and elevation, so the lamps sit on the photo's far bank, with an optional exposure `trail`. Optional glossy reflection streaks in the wet street. Lamps inside the clear cone around the board fade out. | `city` (copy the skyline layer's `count`, `near`, `far`, `spread`, `grid`, `street`, `height`, `width`, `skyline`, `ground`, `exclude`, `seed`; omit for none), `roads` (each `radius`, `from`, `to` (azimuths), `elevation`, `lanes`, `laneWidth`, `speed`, `gap`, `brightness`, `trail`), `range`, `viewer`, `eyeY`, `clearance`, `laneOffset`, `platoon`, `spacing`, `gap`, `speed`, `stopAndGo`, `headlight`, `halogen`, `tail`, `brightness`, `size`, `streetlights` {`spacing`, `height`, `sodium`, `led`, `sodiumShare`, `brightness`}, `expressway` {`center`, `halfLength`, `height`, `lanes`, `laneWidth`, `speed`, `gap`, `pierSpacing`, `lampSpacing`, `color`}, `reflections` {`strength`, `spread`}, `wetY`, `bloom`, `seed` | `brightness`, `lamps` |
| `aircraft` | Distant airliners crossing the night sky on routes kept outside the clear cone: red and green wingtip navigation lights and a white tail light (each seen only from its side), a red beacon about once a second, double-flash wingtip strobes (softened with flash reduction), and a landing light on approach. 3D towers hide them; with `skyline` (a panorama's skyline elevation per azimuth, measured from its detail crop) they also pass behind the photo's buildings. Keep routes nearer than the sky's `occlude` distance. | `routes` (1 to 6; each `from` and `to` as [azimuth°, elevation°, distance] from the viewer, `duration`, `period`, `landing`, `offset`), `skyline` {`uRange`, `offset`, `elevations`}, `viewer`, `jitter`, `wingspan`, `length`, `red`, `green`, `white`, `brightness`, `fog`, `bloom`, `seed` | `brightness` |
| `matte` | An invisible depth-only ring around the viewer that ends 3D geometry (a water plane) at a clean line in front of a panorama, covering gaps in the sky's `occlude` mask. Shown only while its world is mostly on screen. | `center`, `radius`, `y` | |

Terrain height layers (`terrain.params.height.layers[]`, `src/rendering/environments/terrain/heightfield.ts`) all take `amplitude`, `offset` and an optional distance `band` {`near`, `ramp`, `far`}:

| `type` | Extra parameters |
|---|---|
| `dunes` | `wavelength`, `direction`, `crest`, `warp`, `variation` |
| `ridged` | `scale`, `octaves`, `sharpness` |
| `fbm` | `scale`, `octaves` |
| `cone` | `center` (required), `radius`, `crater`, `roughness` |
| `terraces` | `scale`, `steps`, `threshold` |

The `particles` and `terrain` components also expose `presence` (and `terrain` exposes `music`). Their own code sets these values every frame, so do not bind them.

## 6. Step 3: reactivity

A binding drives one reactive uniform from an audio feature or a game signal (`bindingSchema` in `src/stages/schema.ts`):

| Field | Default | Meaning |
|---|---|---|
| `layer` | `*` | Which layers: a layer id, `type:<componentType>`, or `*` for every layer that exposes `target`. |
| `target` | (required) | A name from the component's reactive targets. |
| `feature` | (required) | `subBass`, `bass`, `lowMid`, `mid`, `highMid`, `treble`, `overallEnergy`, `waveformRms`, `spectralFlux`, `spectralCentroid`, `transientIntensity`, `beatPulse`, `barPulse`, `beatPhase`, `barPhase`, `sectionIntensity`, `anticipation`, `game.danger`, `game.clearPulse`, `game.combo`, `game.level`, `game.progress`, since SDK 1.5 `game.heat`, `game.clearWave`, `game.backToBack`, `game.stackHeight` (section 6.1), since SDK 1.9 `game.daylight` and `game.night` (the run's light, section 6.1), and since SDK 1.7 the music drives `music.body`, `music.swell`, `music.motion`, `music.detail`, `music.shimmer`, `music.flux`, `music.energy`, `music.intensity`, `music.tension`, `music.release`, `music.calm`, `music.accent`, `music.beat`, `music.downbeat` and `music.phrase` (section 6.5) |
| `amount` | 0.5 | Strength. |
| `mode` | `mul` | `mul`: base × (1 + amount × envelope). `add`: base + amount × envelope. |
| `curve` | `smooth` | `linear`, `smooth`, `pow2`, `sqrt` (applied to the feature value clamped to 0..1). |
| `attackMs`, `releaseMs` | 40, 260 | Envelope time constants, frame-rate independent. |
| `category` | `environment` | `particles`, `environment` or `lighting`: which user response slider scales the binding. |
| `min`, `max` | (none) | Clamp the driven value. |
| `when` | (none) | Since SDK 1.5: `{ "section": ["drop", …] }`. The binding follows its feature only while the music is in one of these sections (kinds or the composition's own section names); otherwise its input is 0 and the envelope releases (section 6.2). |

Bindings come from three places (`StageEnvironment.wireBindings`):

1. A layer's own `bind` list. The binding's `layer` is replaced by the layer's id, or by `type:<type>` when the layer has no id. A layer without an id therefore binds every layer of the same type in the stage, so give layers ids.
2. `reactivity.profiles`: shared profiles from `content/shared/reactivity/<name>.json`, given by name or as `{ "name", "layers", "amount" }`. `layers` limits the profile to those layer ids, and `amount` (0 to 4, default 1) scales every binding in it.
3. `reactivity.bindings`: extra bindings with their own `layer` selector.

Several bindings on one uniform combine: `mul` factors multiply, `add` terms sum, and then `min`/`max` apply. Audio features are scaled by the player's reactivity settings (strength, preset, bass, treble and beat sensitivity, category response). `game.*` signals are not scaled.

The first Folded Sky used a layer `bind` (its seeds' `speed` from `overallEnergy`) and one scoped profile:

```json
"reactivity": { "profiles": [{ "name": "flux-turbulence", "layers": ["seeds"] }], "bindings": [] }
```

Shared profiles:

| Profile | Description (from the file) |
|---|---|
| `bass-breath` | Water amplitude, sky glow and planet atmosphere rise and settle with the bass. |
| `beat-lights` | Water glow, rings and beams flash on the beat grid. |
| `flux-turbulence` | Particles turn more turbulent when the spectrum changes. |
| `mid-architecture` | Low mids heat lava and thicken clouds; mids warm emissive gltfScene materials. |
| `section-swell` | Beams, rings and aurora grow through builds and drops; sky glow and particle turbulence wind up with anticipation; particles brighten in drops. |
| `clear-gust` | A clear sends a gust through the world that settles over seconds (`game.clearWave`): particle turbulence, scatter sway, water amplitude, cloud opacity. |
| `clear-glow` | A clear's light lingers for seconds: sky glow, aurora, terrain glow, particle and model brightness follow `game.clearWave`. |
| `combo-heat` | The run heats up (`game.heat`): more meteors, livelier aurora, particles and stars, terrain glow, creatures a little quicker, firefly activity. |
| `danger-tension` | A stack near the top (`game.danger`): glows dim, particles churn, clouds thicken, seas rise, creatures slow. |
| `transient-strike` | gltfScene emissive and beams flare on transients. |
| `treble-sparkle` | Particle brightness and sky stars glint with the treble. |

A profile file is `{ "description": "…", "bindings": [ … ] }` with at least one binding. For example, `flux-turbulence.json`:

```json
{
  "description": "Spectral change stirs the air: particles turn more turbulent when the music moves.",
  "bindings": [
    { "layer": "type:particles", "target": "turbulence", "feature": "spectralFlux", "amount": 0.6, "category": "particles" }
  ]
}
```

### 6.1 Liveliness: the clear wave and long-lived signals (SDK 1.5)

A world should answer the game physically: each clear is felt out in the world, scaled by its size, for seconds rather than a flash. Beat timing may decide when something starts; it never strobes global light.

**The world clear wave.** After every line clear a front leaves the board and rolls outward through the world: a sharp leading edge with a soft tail, moving at a constant speed in log distance (so on screen it sweeps evenly from the board to the horizon). Its size comes from the clear: a single is a third of a QUAD and fades about halfway out; a QUAD (more with spins, back-to-back, combos or a perfect clear) is thicker, brighter and reaches the horizon. Up to four fronts overlap. The math is `frontValue` in `src/rendering/environments/worldSignals.ts`; shaders read it through `clearFront()` (`src/rendering/shaders/clearFront.ts`).

- The manifest's `clearWave` sets how it travels in this world: `near` (default 6), `far` (default 900; put it at the farthest scenery the front should reach, such as far dunes or the sky), `travel` (seconds, default 3.2) and `strength` (0 turns it off).
- Built-in components opt in with their own `clearWave` parameters (all 0, off, by default):

| Component | `clearWave` | What it does |
|---|---|---|
| `terrain` | `glint`, `sheen`, `color` | Point glints (a few pixels across at every distance) sparkle in a band as the front passes; a soft sheen lifts crests and ripple faces. Light only. |
| `water` | `glitter`, `swell`, `surf`, `color` | Wave facets glitter where the front crosses; a low swell (world units) travels with it; breaking surf (with `surf` set) brightens as it reaches it, outside the board's cone. |
| `particles` | `brightness`, `stir` | Particles flare, and are pushed outward from the board and whirled (`stir` world units), settling in the front's tail. |
| `scatter` | `sway` | A gust: props bend away from the board (share of their height) and swing back. |
| `sky` | `glow`, `stars`, `color` | When a big clear's front reaches the horizon, the sky low over it lifts and the stars brighten. |
| `clouds` | `glow`, `color` | Haze lights up as the front passes through it. |
| `aurora` | `surge` | The front runs along the curtains as a surge of the lower edge and rays. |
| `conifers`, `ridges` | `sheen`, `color` | Snow and rims catch the passing front. |
| `model` | `particles.clearWave` | Surface and glow particles shimmer as the front passes the creature. |

- In a stage module, `clearFront(position)` returns the front for light uses, `clearFrontMotion(position)` for movement, and `clearFrontRaw(position)` unscaled (0 to 1.5). In a fragment shader the position defaults to `positionWorld`; in a vertex `positionNode`, pass the position the vertex is built from. Moving Sands' far dune sea (`farDunes.ts`) is an example.
- Accessibility: the light channel is scaled by the gameplay-effects strength and the screen-effects setting, halved with flash reduction, and reduced with calm (0.7) or no (0.4) world events. The motion channel is scaled by the gameplay-effects strength, a quarter under reduced motion, halved with calm world events and 0 with none. Keep the light on surfaces, not in bloom: the built-ins send little of it to the bloom target.

**Long-lived game signals.** Besides the short `game.clearPulse` (gone in under half a second), bindings can follow:

| Feature | Meaning |
|---|---|
| `game.clearWave` | 0..1, set by each clear's size (a single about a third, a QUAD 1), held briefly and released over about three seconds. |
| `game.heat` | 0..1, rises with consecutive clears, combos, back-to-back and spins (saturating), holds three seconds after each clear, then cools with a nine-second time constant: gone in roughly 15 to 20 seconds. A new game starts cool. |
| `game.backToBack` | 0 without a back-to-back chain, a quarter on the first, 1 after four in a row. |
| `game.stackHeight` | 0 (empty) .. 1 (the top of the visible field), smoothed. |

The same values are shader uniforms (`frameUniforms.heat`, `clearWave`, `comboLevel`, `stackHeight`, and `pieceX`, the active piece across the board from -1 to 1). `game.*` features are presentation of the game: they come from the events the renderer shows, never from inside the engine, so gameplay stays deterministic.

**The run's light (SDK 1.9).** Every run begins at night and earns its daylight (`environmentUniforms.daylight`; the host grades every layer's materials by it, so most worlds do nothing). A world that wants more than the grade binds the same light: `game.daylight` is 0 at night and 1 by day, `game.night` is its opposite, and in the menus it is day. Both are the eased light, without the moment's lift of the player's kick.

- What belongs to the dark starts from nothing and is added: `{ "target": "stars", "feature": "game.night", "mode": "add", "amount": 5 }` on a `sky` whose `stars` is 0 (give the sky a `dusk` palette and bind `dusk` the same way with `amount` 1: it is then the night the sky starts in).
- What belongs to the day is taken away at night: `{ "target": "disc", "feature": "game.night", "mode": "mul", "amount": -1, "min": 0 }`. With `disc.sunrise` and the same binding on `rise`, the sun also comes up from below the horizon.
- What should be there only at night but has a base value (fireflies' `activity`) is taken away by day: the same with `feature` `game.daylight`.
- A world that paints its own night, a moonlit sky or water that mirrors it, has to undo the host's grade for those materials. `DAYLIGHT` (SDK 1.10) holds its numbers: additive light keeps `lightShare`, a lit surface keeps between `floor` (bright) and `darkShare` (dark, with `darkScale` between the two) and is tinted by `tint`, and what is brighter than `lamp` counts as a lamp and shines on. Read them from there and mix them with `environmentUniforms.daylight`; a copied number would be wrong the day the night is tuned.
- A `mul` binding with `amount` -1 cancels exactly only while nothing else scales the target's responses: give such a target the class `none` in `living.json` (`"classes": { "sky.disc": "none" }`), or the Background intensity levels leave a share of a sun in the night, or push it below zero (hence `min` 0).
- The night grade still falls on everything that is not additive or brighter than white: a night sky's own colours come out far darker than written, so write them light and judge them on a frame (`inspect-world.ts --game --board --shot --progress 0`).

**Piece motion.** `onGameEvent` also receives `move` (with `dx`), `rotate` (`kick`), `spawn` (`piece`) and `hold` (`piece`), and `hardDrop` and `lock` now carry a `column`: the piece's centre across the board, 0 (left wall) .. 10 (right wall); in board space its x is `column - 5`. Components must ignore event kinds they do not know.

### 6.2 Section states

Songs have structure (`intro`, `verse`, `build`, `drop`, `break`, `bridge`, `outro`), published as `AudioFeatures.sectionKind` (and the composition's own name in `section`).

- `sectionStates` multiplies (and adds to) a layer's reactive targets while the music is in a section, crossfading over `fade` seconds (default 3):

```json
"sectionStates": {
  "fade": 5,
  "states": [
    { "section": ["drop"], "layer": "aurora-main", "target": "intensity", "scale": 1.3, "anticipate": 0.6 },
    { "section": ["break"], "layer": "aurora-main", "target": "intensity", "scale": 0.75 }
  ]
}
```

- `anticipate` (0..1) starts a state early: before an upcoming section of that kind, its weight follows the music's `anticipation` (a ramp over the last four bars) times this value, so the scene winds up into a drop.
- A binding's `when: { "section": [...] }` gates it the same way.
- A component may implement `onSection(info)`: `{ kind, name, intensity, previous, time }`, called when the section changes (and once for the section the world opens in, with `previous` null).
- The validator rejects states and events that name a layer id the stage does not have.

### 6.3 Event call-ins

`events` lists moments that call a layer to act:

```json
"events": [
  { "layer": "dolphins", "on": "clear>=4", "quantize": "bar", "cooldown": 12, "action": "pass" },
  { "layer": "meteors", "on": "combo>=3", "quantize": "beat", "cooldown": 12, "action": "burst", "params": { "count": 2 } }
]
```

| Field | Meaning |
|---|---|
| `layer` | A layer id, `type:<componentType>` or `*`. |
| `on` | `clear>=N` (lines; a perfect clear counts as 4), `combo>=N`, `b2b`, `perfect`, `spin`, `levelUp`, `danger` (the stack enters the danger zone), `section:<kind or name>` (the music enters it), `progress>=x`, `heat>=x` (crossing upwards), and since SDK 1.7 `music:<cue>` (`accent`, `downbeat`, `phrase`, `build`, `drop`, `break`, `peak`, `calm`, `section`) and `ambient` (a timer; see `every`). |
| `quantize` | `bar` (default), `beat`, `phrase` (`phraseBars`, default 4) or `none`: the call waits for the next such moment in the music (without beats it goes after at most that long). |
| `cooldown` | Seconds before the entry may fire again (default 8). |
| `chance` | Probability that a trigger fires (default 1). |
| `action` | `pass`, `clip`, `burst`, `show`, `hide`, `reveal`, and since SDK 1.7 `pulse` and `wave` (below). |
| `params` | Passed to the component (`CallInfo.params`). |
| `every` | Since SDK 1.7, for `ambient`: `[min, max]` seconds between calls. Each interval is random in that range, shorter when the music is busy, and divided by the Background intensity event frequency. |
| `group`, `weight` | Since SDK 1.7: entries in a group take turns. When their trigger fires, or their shared ambient timer comes round, one entry is picked by `weight`, never the one picked last time. |
| `vary` | Since SDK 1.7: random variation of the call's strength, ±share (0..1). |
| `when` | Since SDK 1.7: `{ section, minIntensity, maxIntensity, calm }`. The call happens only in those sections, within that music intensity range, or (with `calm: true`) only while the music is calm. |

Two actions are carried out by the environment itself, for any layer. They never reach a layer's `onCall`: for something of the layer's own take another one (`show`, `pass`, `burst`). A world whose events nobody can answer says so in the console when it is built, and `src/stages/worlds.test.ts` fails:

- **`pulse`** takes `params` `{ target, amount, mode, attack, hold, release }`. The layer's reactive `target` swells by `amount` times the call's strength (`mode` `mul` by default, or `add`): it rises over `attack` seconds, holds for `hold` and settles over `release`. The swell is scaled by the target's Background intensity class.
- **`wave`** takes `params` `{ strength }` (default 0.5). A front of light and motion rolls out from the board through the world, exactly like a clear's front, so every `clearWave` hookup answers it. It never heats the run and never takes a young clear front's slot.

World events (accessibility): calm halves the chance and doubles the cooldown; off stops call-ins.

A component opts in with `onCall(call)`, where `call` is `{ action, params, trigger, strength, time }` (`strength` is the clear's size, 1 for other triggers). Built-ins that answer:

| Component | Actions |
|---|---|
| `model` | `clip`: plays `params.clip` once over the walk or idle clip (`instances`: indices, `"random"` or all shown; `speed`, `fade`, `stagger`, and since SDK 1.10 `halt`: a walker slows to a stand for it and then goes on). `pass`: sends the next instance marked `pass` close past the camera (below). `show` / `hide`: fades instances in or out (`instances`, `seconds`, `hold`: then back to the bindable share). `reveal`: calls `reveal` creatures in for `params.hold` seconds whatever the progress. `burst`: dissolving models break apart; others flare their particles. |
| `glowSchool` | `reveal` (as for `model`). |
| `meteors` | `burst` or `show`: `params.count` meteors (1..6) a moment apart; `params.shower` starts a shower. |
| `birdFlock` (murmuration) | `burst` or `show`: startles the flock, sending `params.turns` waves of turns through it (default 2, plus one per strength above 1; at most 4, one under reduced motion), and calls the falcon's stoop now unless `params.falcon` is `false` (only if the layer has a falcon). |

`model` also has bindable `pace` (walking and clip speed; legs still follow the ground) and `visible` (the share of its regular instances shown, fading in and out in order).

**Near-field passes.** An instance with `"pass": true` stays out of sight until a `pass` call. Then it travels a path on one side of the board, never inside the board's screen rectangle widened by `pass.margin` (NDC), from `distance[1]` units from the camera in to `distance[0]` (`direction` `in`; `out` reverses it; `alternate` alternates), over `duration` seconds at NDC height `height`, on `side` `left`, `right` or `alternate`. It assembles from its particles at the far end and is gone as it leaves the frame. `ground` keeps it on the terrain, `y` at a fixed world height (a swimmer at the water line), and `arc` with `leaps` lifts it into leaps along the way, nose following the arc. Call params may override any of these and pick an `instance`. Paths are computed from the desktop camera (`ctx.view`); in VR they use the same path.

`reveal.hold` (a QUAD or perfect clear calling revealed creatures in once progress passed `unlock`) and `dissolve.onBigClears` remain as built-in shorthands for an `on: "clear>=4"` call-in with `reveal` or `burst`.

### 6.4 Showcase worlds

- **Moving Sands**: a cool glitter and sheen front sweeps the near dunes and on over the far dune sea (`clearWave.far` 1700); blowing sand gusts with each front (`clearWave.stir`, `clear-gust`), denser in drops, thinner in breaks; the stars and Milky Way grow with the run's progress; the airglow lingers after clears; meteors with heat and one after a QUAD; the caravan's glow shimmers as fronts pass.
- **Luminous Tide**: wave facets glitter and the bioluminescent surf brightens as fronts run out to sea, with a low travelling swell; plankton flare and stir; the horizon, stars and moon grow with progress; a QUAD or a combo of four sends a glowing dolphin leaping past close by, clear of the board.
- **Northern Lights**: the front runs over the tundra (glints, sheen), catches the snow and rims of the spruce and the ranges, and surges along the aurora curtains; the aurora also rises with heat and lingers after clears, and swells in drops (winding up ahead of them); meteors come with combos (rate and a call-in).

### 6.5 Living worlds: living.json (SDK 1.7)

A world's `living.json`, beside its `stage.json`, says how the world lives with the music and over time.

- It is validated with the manifest: every layer id it names must exist, and a broken file makes the world unavailable.
- See `src/stages/living.ts`, LIVING_ENVIRONMENT_ARCHITECTURE.md and MUSIC_REACTIVE_ENVIRONMENTS.md.

```json
{
  "schemaVersion": 1,
  "description": "Bass breathes through the ice and the aurora; the treble glints in the snow.",
  "classes": { "lake.glow": "light", "spirits": "creatures" },
  "music": [
    { "layer": "aurora", "target": "intensity", "drive": "swell", "amount": 0.35, "role": "large" },
    { "layer": "snow", "target": "brightness", "drive": "detail", "amount": 0.4, "role": "fine" },
    { "layer": "snow", "target": "turbulence", "drive": "tension", "amount": 0.8, "role": "section" }
  ],
  "events": [
    { "layer": "aurora", "on": "music:drop", "action": "pulse", "quantize": "bar", "cooldown": 30, "params": { "target": "intensity", "amount": 0.8, "attack": 1.5, "hold": 6, "release": 8 } },
    { "layer": "owl", "on": "ambient", "every": [45, 90], "group": "visitors", "action": "pass", "params": { "path": "lateral" } }
  ]
}
```

| Field | Meaning |
|---|---|
| `music` | The world's music reaction profile. Each entry binds a layer `target` to a `drive` of the Environment Music Director. Optional fields: `amount`, `mode` (`mul`, `add`), `curve`, extra smoothing (`attackMs`, `releaseMs`; the drive already has its own envelope), `min`, `max`, `when`, and a `role` (`large`, `mid`, `fine`, `beat`, `section`: the scale of thing it moves, for documentation and the dashboard). |
| `classes` | The Background intensity class of a whole layer (`"layer": "atmosphere"`) or of one target (`"layer.target": "none"`). Classes are `motion`, `light`, `particles`, `atmosphere`, `creatures`, `events` and `none`. Defaults come from the component type and the target name (`src/rendering/environments/living/intensity.ts`). |
| `events` | Event call-ins, with every field of section 6.3 (ambient timers, music cues, groups). They run alongside the manifest's `events`. |
| `phraseBars` | Bars per phrase for the `phrase` drive and cue (default: the manifest's `phraseBars`). |

**The drives.** All are 0..1, normalised to the song, and each has its own speed (`MusicDrive` in `src/rendering/environments/living/musicDirector.ts`):

| Drive | Follows | Speed | Typical use |
|---|---|---|---|
| `body` | sub-bass and bass | 250 ms attack, 1.4 s release | large masses: cloud bulk, structures, lava, swell |
| `swell` | bass and loudness | seconds | the slow breathing of the whole world |
| `motion` | low mids and mids | 120 ms / 600 ms | medium things: lanterns, trees, machines, water |
| `detail` | high mids and treble | 30 ms / 250 ms, slew-limited | fine detail: sparkle, small lights, dust |
| `shimmer` | treble above its recent level | fast, rate-limited | glints, sparkle bursts |
| `flux` | spectral change | fast | turbulence |
| `energy` | loudness relative to the song | about 1 s | general activity |
| `intensity` | the section's intensity, energy and onset density | about 3 s | density, creature activity, set pieces |
| `tension` | builds and the bars before a drop | rises over seconds, falls at the drop | wind-up: churn, gathering clouds |
| `release` | the aftermath of a drop or peak | decays over about 6 s | lingering light after a drop |
| `calm` | quiet passages, breaks, intros (0 without music) | about 2 s | quiet-time details (fireflies, birds); thinning things in quiet passages |
| `accent` | governed onsets (about 15–40 a minute in dense music) | quick decay | small flares, never global light |
| `beat` | selected beats only (downbeats, accented or busy beats) | quick decay | lantern pulses, small rhythmic accents |
| `downbeat` | the first beat of each bar | 0.4 s decay | slow rhythmic accents |
| `phrase` | position in the phrase, 0..1 | linear | slow sweeps over a phrase |

**Background intensity.** Every classified reactive target, bound or not, is scaled by its class's knob: both its base value and every response on it (bindings, section states, pulses). Balanced (every knob at 1) is the world as authored. The levels never reach the board.

**Rules.**

- Use the drives for music in a world, not `frameUniforms.bass` or `beatPulse`. The board reads those uniforms, so their meaning stays as it is.
- Never pulse global light on the beat.
- Keep `beat` and `accent` on small things.
- Put the large shape of the song (`intensity`, `swell`, `tension`, `release`) on large things.

### 6.6 Animals in dots (SDK 1.10)

**Dots are the player's choice, solid models the default** (since SDK 1.11: Settings → Graphics → World → "Animals and objects"). Write an animal for dots as this section says and it has both looks: the layer's places, walks, clips, call-ins and bindings are the same, and section 6.7 says how its solid look is set. Look at both: `view-world.ts` shows the solid models, `--dots` the dots.

`render: "particles"` draws a model as dots on its real surface. Two looks, by the light of the world:

- **A dark world: points of light.** `style: "glow"`, `blend: "additive"`. Moving Sands' camels and Blackwater's hammerheads.
- **A bright world: dabs of paint.** `style: "glowEdges"`, `blend: "normal"`: dots in the animal's own colours, with points of light laid over them. Every run begins at night, so bind the light to it: `{ "feature": "game.daylight", "mode": "mul", "target": "glow", "amount": -0.95, "min": 0 }` lets a herd shine at night and stand in its own colours by day. Savanna Dawn is the example.

| Parameter (`particles.…`) | What it does |
|---|---|
| `occlude`: `true` or {`fill`, `color`} | The body hides its own far side and what is behind it, so that a dotted animal reads as solid; `fill` lays its silhouette under the dots in `color`. A bright landscape needs 0.85 or more, or the horizon shows through. Painted dots then take the layer's `haze` and `ground` as well. Leaves, feathers and hair that the model's texture cuts out of cards are cut out of the body too, so palms and ferns can be drawn like the animals beside them (Valley of Giants). |
| `crisp` 0..1 | Painted dots: 0 a soft puff, 1 a crisp disc. A dot two or three pixels wide is lost as a puff. |
| `even` | The same spacing on every body size: `count` is the largest instance's, and a calf gets its share of it. |
| `thin` {`parts`, `share`} | Fewer dots on some parts, by mesh or material name. Hair is many cards one on the other, so a tail's tuft or a mane has several times the surface it shows, and its dots run together into a patch of light. |
| `pattern` {`from`, `to`, `dark`} | Dots only where the model's own coat is light: Savanna Dawn's zebras are drawn by their white stripes, and their black ones are the dark body of `occlude`. Spread evenly, white and black dots cover one another and a striped animal turns into a speckled one. Keep the dots narrower than the stripes (`size` is the radius) and read the coat finely (`texels` 1024). |
| `texels` | Pixels at which the texture is read for the dots' colours (256). Raise it for a fine pattern: a zebra's stripes are gone at 256. |
| `glow.trail` {`share`, `seconds`, `spread`, `rise`, `threads`, `speed`, `color`, `size`, `brightness`} | Light left hanging where the body has just been. The points that swing the most (wing tips, tail, hooves) shed dots that stay, drift and fade: wings draw ribbons, hooves raise dust. `speed` is the range over which a point begins to leave some. |
| `glow.pulse` {`strength`, `count`, `speed`, `stroke`, `width`, `color`} | Bands of light from the head to the tail, by the clock (`speed`) or with each cycle of the animal's clip (`stroke` bands per cycle, a beat of its wings). |

- **How many dots.** A dot should be two to three pixels wide where the animal stands and about its own width from the next: at a height of 1080 pixels, a zebra 55 units away wants about 12,000 dots of 0.075, an elephant at 110 about 9,000 of 0.24. More, smaller dots show the pattern; fewer, larger ones show the dots.
- **`jitter: 0`** for a model whose skeleton is scaled (many exports are): it multiplies the distance and lifts the dots off the body.
- **Movement.** A herd lives by its stops: `Eating` for a multiple of the clip's length, a different clip for each animal, `stroll`, and companions of one round given the same cycle so they can never drift into each other. `src/stages/walkers.test.ts` checks Savanna Dawn's herds for minutes: nobody walks through anybody, nobody comes near the well, and there is always somebody walking.

### 6.7 The same animals as solid models (SDK 1.11)

A `model` layer whose `render` is `"particles"` or `"surface"` is drawn as the model itself while the player has things drawn as solid models, which is the default. It then stands on a soft shadow, and its `solid` block says what differs from the layer's own values:

```json
"solid": {
  "exposure": 1.35,
  "light": { "fill": { "color": "#ffe0c0", "strength": 0.25 }, "rim": { "color": "#7fe6d8", "strength": 0.9, "width": 0.45 }, "day": 0.35, "night": 2.2 }
}
```

| Parameter (`solid.…`) | What it does |
|---|---|
| `exposure`, `tint`, `materials`, `haze`, `ground`, `caustics`, `castShadow` | As for a solid layer, in place of the layer's own. |
| `light` | Light that no lamp of the scene gives the body. `fill` comes from all around, a little more from above; `rim` is the bright edge of a body with the light behind it, `width` how far it reaches in. `day` and `night` say how much of both there is then: the host's night leaves a dark animal invisible in a dark valley, and a rim at night is what draws its outline. The rim also follows the layer's `glow` and answers the clear wave. |
| `shadow` {`strength`, `size`} | The dark patch on the ground under each that stands on it (0.5 and 1 unless given; 0 for none). It thins out as an animal leaps. |
| `turn` | What walks on the ground and would scatter where its way ends turns round there and walks home beside its way out, or closes the way if it all but comes back by itself; a herd goes in file by one clock, so that nobody walks through anybody however long the run is (`herdRounds`). On by default. Switch it off where the way ends out of sight: Moving Sands' camels. |
| `keep` | Drawn in dots all the same: something made of light by nature, such as a figure of stars. |

- **Bindings hold in both looks.** What a binding calls `brightness`, `glow` or `pulse` exists on the solid body too. `exposure` is all of the light on it: a world with a time of day of its own binds it (Last Frontier).
- **Judge the light in the game's camera, at night and by day.** Most models are too bright for a night scene at first and look pasted on; start with a low `exposure`, a cool rim and a warm fill.
- **An animal that comes and goes fades** as one body, never as a cloud.
- **What is dots by nature stays dots** in either look: stars, snow, mist, dust, spray, sparks, fireflies.
- **A component of your own** reads `ctx.quality.objects` and draws what is an object as the real model when it is `'solid'` (section 9). When the player changes the setting the world is built again, so reading it once in `create` is enough.

## 7. Step 4: music

`music` lists the stage's tracks. The track named by `defaultTrack` (or the first one) is the world's main track: it plays in the menus, for a world the player looks at in the chooser, in the sound test and in Voyage. In free play with each world's own music, a world's tracks take turns: the first game in the world plays the main track, and each later game plays the next track in this list, wrapping around.

```json
"music": {
  "bpm": 136,
  "beatsPerBar": 4,
  "tracks": [{ "id": "folded-sky-paper-wind", "title": "Paper Wind", "kind": "composition", "src": "music/main.ts" }],
  "defaultTrack": "folded-sky-paper-wind"
}
```

A track has `id`, `title`, `kind` (`composition` or `file`), `src`, optional `meta` (file tracks) and `artist`. Keep `music.bpm` equal to the default track's tempo. It is the fallback tempo when the composition cannot be loaded. Give any other track whose tempo differs its own `bpm`, which the Music Room and world selection show. `content.test.ts` checks that each composition's `id` and `bpm` match its entry.

### Composition tracks

A composition module default-exports `composition({ … })` (`src/audio/sequencer/composition.ts`). The synthesizer in `src/audio/synth/instruments.ts` plays it live; nothing is pre-rendered. Abridged from `content/stages/folded-sky/music/main.ts`:

```ts
import { arp, bassline, beat, composition, hold, melody, once } from '@game/sdk';

export default composition({
  id: 'folded-sky-paper-wind',
  title: 'Paper Wind',
  bpm: 136,
  beatsPerBar: 4,
  key: 'E',
  scale: 'yoScale',
  swing: 0.12,
  space: { decay: 3.2, wet: 0.3, damping: 0.5 },
  stinger: 'koto',
  instruments: {
    pad: { kind: 'pad', wave: 'triangle', voices: 3, detune: 8, cutoff: 1800, attack: 1.4, release: 3, gain: 0.26, reverb: 0.6 },
    koto: { kind: 'epiano', ratio: 3, index: 1.8, decay: 0.9, gain: 0.28, reverb: 0.4, delay: 0.3, pan: -0.2 },
    bass: { kind: 'bass', wave: 'sawtooth', cutoff: 700, envAmount: 2, decay: 0.2, gain: 0.32, duck: 0.35 },
    kick: { kind: 'kick', tone: 125, decay: 0.28, gain: 0.6 },
    hat: { kind: 'hat', gain: 0.18, layer: 0.3 },
    // …
  },
  sections: [
    {
      name: 'cranes',
      kind: 'verse',
      bars: 16,
      intensity: 0.45,
      chords: ['i', 'iv', 'iii', 'v', 'i', 'iv', 'ii', 'v'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4, every: 2 }),
        bass: bassline('x..x....x.x.....', { octave: 1 }),
        kick: beat('x.........x.....'),
        hat: beat('x.x.x.x.x.x.x.x.', { vel: 0.5 }),
      },
    },
    // intro, build, drop and break sections …
  ],
  loopFrom: 1,
});
```

| Field | Meaning |
|---|---|
| `key`, `scale` | Root note (`C` … `B`, with `#` or `b`) and one of `major`, `minor`, `dorian`, `phrygian`, `lydian`, `mixolydian`, `harmonicMinor`, `phrygianDominant`, `pentatonicMinor`, `pentatonicMajor`, `inScale`, `yoScale`. |
| `beatsPerBar` | Beats per bar; a bar has four steps per beat. 3 and 5 give 3/4 and 5/4. For 6/8, use 6 with the eighth note as the beat (count `bpm` in eighths), so the beat clock pulses on every eighth. |
| `swing` | 0 to 0.5; delays every off-beat sixteenth. |
| `shuffle` | Optional eighth-note swing in steps: delays every off-beat eighth. 0.67 is a triplet shuffle; add `swing` 0.33 so the other sixteenths follow the triplet grid. |
| `space` | Reverb `{ decay, wet, damping }` (default 3.2, 0.32, 0.5). |
| `stinger` | Instrument for gameplay flourishes (clears, level-ups) and for the play-along notes (moves, turns, drops), on the track's grid. Without it the first `bell`, `pluck`, `mallet`, `epiano` or `guitar` instrument is used. |
| `instruments` | Named instruments. `kind` is one of `pad`, `strings`, `choir`, `pluck`, `lead`, `bass`, `sub`, `bell`, `epiano`, `mallet`, `organ`, `guitar`, `flute`, `brass` (the last four since SDK 1.8), `kick`, `snare`, `clap`, `hat`, `openhat`, `ride`, `shaker`, `tom`, `perc`, `crash`, `riser`, `impact`. Common options are `gain`, `pan`, `reverb` and `delay` sends, `layer` and `duck`. Synth options (`wave`, `cutoff`, `resonance`, `attack`, `decay`, `sustain`, `release`, `detune`, `voices`, `ratio`, `index`, `envAmount`, `drive`, `tone`) are interpreted per kind. `glide` (seconds, lead instruments) slides each note of a phrase from the previous pitch; notes that start together or more than 2 s apart don't glide. |
| `layer` | Intensity threshold 0..1. Once per bar, an instrument opens when `min(1, sectionIntensity × 0.65 + gameIntensity × 0.5)` reaches its threshold. A small hysteresis stops it flickering. 0 means always on. |
| `duck` | Sidechain amount: the instrument dips on every kick. |
| `sections` | `name`, `kind` (`intro`, `verse`, `build`, `drop`, `break`, `bridge`, `outro`), `bars`, `intensity` (the composed baseline), `chords` (Roman numerals, one per bar, cycled), `parts` (instrument name to a generator or an array of generators), and `up` when the parts are raised: how many half tones the section stands above the key (SDK 1.17), so that the flourish of a QUAD and the play-along notes go up with it. |
| `loopFrom` | Section index the music returns to after the last section. |

Chords are diatonic Roman numerals with optional suffixes `7`, `9`, `sus2`, `sus4`, `add9`. Case is ignored, because chord quality comes from the scale.

| Generator | Writes |
|---|---|
| `hold({ octave, voicing, vel, every })` | The bar's chord held for the bar, or for `every` bars (pads, strings). `voicing`: `close`, `open`, `spread`. |
| `arp({ rate, octave, span, order, gate, vel, accent, startBar, ramp })` | Arpeggio of the bar's chord. `order`: `up`, `down`, `updown`, `random`, `pendulum`; `rate` is in sixteenths. |
| `bassline(pattern, { octave, fifths, octaves, gate, vel })` | Chord roots on a rhythm, with a chance of fifths and octave jumps. |
| `beat(pattern, { vel, prob, fillLastBar, ramp })` | Drum pattern repeated over the section; `prob` thins unaccented hits deterministically. |
| `melody(phrase, { octave, vel, gate, bars, ramp })` | Scale degrees with durations in sixteenths: `"1:4 3:2 5:2 -:4 6':4"`. `'` raises an octave, `,` lowers one, `-` is a rest, `\|` is ignored. The phrase repeats to fill the section. |
| `stab(pattern, { octave, voicing, gate, vel })` | Chord stabs on a rhythm. |
| `riff(pattern, degrees, { octave, gate, vel, ramp })` | A figure that follows the chords (SDK 1.8): each hit plays the next of `degrees`, counted from the bar's chord root (1 the root, 5 its fifth, 8 the octave, 0 the step below). The degrees cycle. |
| `euclid(hits, steps, { rotate, vel, accent, ramp })` | A Euclidean rhythm (SDK 1.8): `hits` spread as evenly as they go over `steps` sixteenths (3 over 8 is the tresillo), turned by `rotate`; the first hit of each cycle is accented. |
| `strum(pattern, { octave, voicing, gate, vel, spread })` | Strummed chords (SDK 1.8): `d` a down-stroke rolling up the strings, `u` an up-stroke rolling back, capitals accented; `spread` is the roll in sixteenths. |
| `once({ step, dur, vel, note })` | One event at the section start (risers, impacts, crashes). |

`ramp: [from, to]` scales the velocity of `arp`, `beat` and `melody` linearly across the section, for crescendos in builds and fades in outros. Patterns use one character per sixteenth: `x` hit, `X` accent, `o` ghost, `.` rest. Spaces and `|` are ignored. Expansion is deterministic: each part has a random generator seeded from the track id, section name and instrument.

### File tracks

For recorded or produced music, use `kind: "file"` with an audio file and a `track.json`. Both must be inside the stage's `music/` folder: JSON is only bundled from `music/` folders.

```json
{ "id": "my-track", "title": "My Track", "kind": "file", "src": "music/my-track.ogg", "meta": "music/my-track.track.json" }
```

`track.json` follows `FileTrackMeta` (`src/audio/music-director/tracks.ts`): `title`, `bpm`, optional `beatsPerBar`, `offset` (seconds to the first downbeat), `loop` `{ startBar, endBar }`, `sections` `[{ name, kind, startBar, intensity }]` and `stems` `[{ src, layer, gain, name }]`. Stems play sample-locked with the main file. Each fades in around its `layer` threshold as the game's music intensity rises (over about ±0.08 around the threshold). A missing stem file is skipped with a warning. `npm run audio:encode` produces both files from WAV masters; see `assets/audio/README.md` and `AUDIO_ASSETS.md`. No stage ships a file track today.

## 8. Step 5: ambience and block sounds

```json
"ambience": { "preset": "garden", "level": 0.8 },
"sfx": { "preset": "paper", "material": "paper" }
```

| Field | Values |
|---|---|
| `ambience.preset` | `ocean`, `foundry`, `space`, `forest`, `wind`, `rain`, `underwater`, `city`, `cathedral`, `arctic`, `horizon`, `desert`, `ice`, `garden`, `cosmos`, `alpine`, `abyss`, `wilderness`, `volcanic`, `aurora`, `neon`, `veil`, `web`, `storm` (`src/audio/sound-effects/Ambience.ts`). Each preset is filtered noise layers with slow LFOs, plus occasional synthesised events. An unknown name plays silence. |
| `sfx.preset` | The tonal family for gameplay sounds: `glass`, `metal`, `crystal`, `organic`, `neon`, `paper`, `stone`, `ice`, `oasis`, `koto`, `gossamer`, `void` (`SFX_PRESETS` in `SfxBank.ts`). Unknown names fail `npm run content:validate`. |
| `sfx.material` | The block impact sound: a built-in `MaterialAudioProfile` name (`glass`, `pearl`, `metal`, `sandstone`, `ice`, `wood`, `cosmic`, `mineral`, `water`, `organic`, `obsidian`, `aurora`, `neon`, `paper`) or an inline profile. Unknown names fail `npm run content:validate`; an invalid inline profile falls back to `glass` at runtime. |
| `sfx.overrides` | A map from sound id (`SFX_IDS` in `SfxBank.ts`, e.g. `lock`, `hardDrop`, `clear4`) to a stage audio file. The file replaces the generated sound for that id (no variations). Validation checks that the files exist; unknown ids are skipped with a console warning. |

An inline profile overrides any of the synthesis layers (`materialAudioSchema` in `src/audio/sound-effects/materialAudio.ts`): `gain`, `transient`, `body` (modal `modes` as ratio, decay, gain), `resonance` (`band`, `cavity`, `comb`), `scatter` (`sand`, `dust`, `pebbles`, `shards`, `chimes`, `bubbles`, `crackle`, `leaves`, `sparks`), `tail` (`hiss`, `air`, `rumble`, `shimmer`), `reverb` and `sub`. Two optional partial overrides add more: `signature` is layered on four-line clears, and `response` is the environment's answer to a hard drop. The built-in `paper` profile written inline:

```json
"sfx": {
  "preset": "paper",
  "material": {
    "transient": { "level": 0.35, "freq": 2600, "ms": 5 },
    "body": { "level": 0.5, "baseHz": 200, "modes": [{ "ratio": 1, "decay": 0.08, "gain": 1 }, { "ratio": 2.4, "decay": 0.05, "gain": 0.4 }], "drop": 0.02, "noise": 0.4, "noiseCutoff": 3500, "noiseDecay": 0.06 },
    "scatter": { "kind": "leaves", "level": 0.2, "count": 6, "lo": 2500, "hi": 7000, "spread": 0.2 },
    "sub": { "level": 0.25, "from": 110, "to": 60, "decay": 0.12 }
  }
}
```

## 9. Step 6: custom components, effects and transitions (`stage.ts`)

A stage module default-exports `defineStage({ sdkVersion, register(sdk) })`. `register` receives the global registries: `sdk.components`, `sdk.lineClearEffects` and `sdk.transitions`. The module is loaded once, the first time the stage is prepared, and is never unloaded. The first Folded Sky registered all three kinds in one file (abridged; today it has a file for each layer):

```ts
import { BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedBufferAttribute, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, cos, float, instancedBufferAttribute, sin, vec3, vec4 } from 'three/tsl';
import { defineStage, floatUniform, makeRecipeEffect, seeded, z, zColor, zVec3, type ComponentFactory, type TransitionEffect } from '@game/sdk';

const craneSchema = z.object({
  count: z.number().int().min(1).max(600).default(80),
  center: zVec3.default([0, 30, -160]),
  radius: zVec3.default([180, 30, 80]),
  size: z.tuple([z.number(), z.number()]).default([3, 5]),
  colors: z.array(zColor).min(1).default(['#f4efe6', '#e85a4a', '#4a7ad8', '#f2c14e']),
  speed: z.number().default(0.05),
  seed: z.number().default(3),
});

const paperCranes: ComponentFactory<z.infer<typeof craneSchema>> = {
  type: 'paperCranes',
  version: 1,
  description: 'A flock of folded-paper cranes drifting on slow orbits, wings beating.',
  schema: craneSchema,
  create(ctx, p) {
    const u = { presence: floatUniform(1), speed: floatUniform(1) };
    // … instanced geometry; the TSL position node animates every crane on the GPU …
    const material = new MeshStandardNodeMaterial();
    const mesh = new Mesh(geometry, material);
    return {
      object: mesh,
      reactive: { speed: u.speed },          // bindable as "target": "speed"
      setPresence(v) { u.presence.value = v; },
      dispose() { geometry.dispose(); material.dispose(); },
    };
  },
};

const foldIntoCranes = makeRecipeEffect('foldIntoCranes', { shape: 'petal', perCell: 6, motion: 'rise', /* … */ }, 'Rows fold into paper scraps that rise like cranes.');

const paperFold: TransitionEffect = {
  id: 'paperFold',
  description: 'Sheets of coloured paper tumble in from above.',
  play(ctx) {
    const n = ctx.bursts.budget(500 * ctx.intensityScale * (ctx.reducedMotion ? 0.35 : 1));
    // … ctx.bursts.emit({ x, y, z, vx, vy, vz, r, g, b, size, life, delay, drag, swirl, shape: 'petal' }, ctx.time) …
  },
};

export default defineStage({
  sdkVersion: '1.1.0',
  register(sdk) {
    sdk.components.register(paperCranes as unknown as ComponentFactory);
    sdk.lineClearEffects.register(foldIntoCranes);
    sdk.transitions.register(paperFold);
  },
});
```

The manifest then uses these names like built-ins: `"type": "paperCranes"`, `"effects": { "lineClear": { "effect": "foldIntoCranes" }, "transition": { "effect": "paperFold" } }`.

Things to know:

- **Components.** `create(ctx, params)` may be async. `ctx` provides `scene`, `quality` (detail, particle density, reflections, reduced motion, and since SDK 1.11 `objects`: `'solid'` or `'dots'`, section 6.7), `uniforms` (`frameUniforms`), `assets` (`url`, `loadGLTF`/`release`, `json`), `bursts`, `palette`, `ground`, `sounds` and, since SDK 1.5, `view` (`boardRect(margin)` in NDC, `toWorld(ndcX, ndcY, distance, out)`, `cameraPosition(out)`), and since SDK 1.10 `layer(id)`, the object another layer drew (a shoal that parts before the shark of the `hunter` layer). Look it up when you need it, not in `create`: layers are built in order, and one that is left out at a low detail level is never there (`null`). The returned component has `object` and `dispose()`. Optional members are `reactive`, `update(frame)`, `onBeat(beat)`, `onGameEvent(event)` (clear, levelUp, hardDrop, lock, danger, gameOver, and since 1.5 move, rotate, spawn, hold), `onSection(info)` and `onCall(call)` (since 1.5, section 6) and `setPresence(0..1)` for crossfades. Scale costs with `ctx.quality`, never gameplay.
- **Releasing what you load.** Every `ctx.assets.loadGLTF` must be matched by `ctx.assets.release` in `dispose()`, and anything the component creates (cloned geometries, materials, textures, render targets, PMREM nodes made with `pmremTexture`) must be disposed there too. `e2e/stage-memory.spec.ts` loads every world five times and fails if GPU geometries or textures grow.
- **World sounds.** `ctx.sounds.emit(id, x, y, z, gain?)` plays a one-shot at a world position, panned for the listener (HRTF when Spatial audio is on).
  - **Ids.** `footstep` is a footfall made from the world's block material. Since SDK 1.4 there are also:
    - `skitter`: a small spider's dash. Emit one per dash, not one per leg.
    - `crawl`: one step of a large spider. Emit one each time a set of legs lands, about every half gait cycle.
    - `silk`: a thread stretching or creaking.
    - `webHum`: a web vibrating, played in the music's key.

    And since SDK 1.17:
    - `firework`: a shell bursting a long way off, a soft low boom that the hills give back.
    - `crackle`: the glitter of a golden shell, a hundred tiny pops that thin out.
  - **Gain.** The gain is the loudness; distance attenuation comes on top. For `skitter`, `crawl` and `firework` it is also the weight: 0.2 sounds like a lighter, smaller animal or shell and 1 the heaviest.
  - **Rate limits.** Each sound has its own limit per second: footstep 6, skitter 3, crawl 4, silk 2, webHum 2, firework 7 and crackle 2. All of them share a limit of 10 per second, and at most 12 sound at once. Requests over a limit are dropped, so emit only what should be heard, and keep skitters occasional.
  - **SDK version.** A stage that uses the 1.4 sounds sets `requires.sdk` to `^1.4.0`, one with fireworks to `^1.17.0`.
  - See "Creature sounds" in `AUDIO_ASSETS.md`.
- **World drones.** `ctx.sounds.drone?.(id, level, hz, brightness, pan)` keeps a sustained world voice (a hum or drone, on the ambience bus) sounding while you call it every frame or so; it fades out by itself soon after the calls stop. The Warden's Spire uses it for the Warden's hum. It is optional on `WorldSounds`, so call it with `?.`.
- **World flames.** `ctx.sounds.roar?.(id, level, brightness, pan)` (SDK 1.16) is the same for a flame: broad noise, torn by its own turbulence, that opens and closes with `level` within a tenth of a second and falls silent when the calls stop. `brightness` is how near and open it sounds, `pan` where it is. At most four sound at once, so give the four ids to voices and hand those to the loudest flames, as `Roars` in Dawn Patrol does. It plays on the ambience bus.
- **Registry keys are global.** A later registration with the same key replaces the earlier one for every stage, so a module that registers `sky` would replace the built-in sky for every stage loaded after it. Use names of your own.
- **Validation cannot run the module.** For a stage with a `module`, the validator accepts any layer type, and the content test accepts any line-clear effect name and skips parameter checks for module-provided layers. If the module does not actually register a type, the layer is skipped with a warning when the stage builds.
- **Materials.** There is no material registry. Block surfaces come from `blocks.material` (a `BLOCK_PRESETS` name) plus `blocks.overrides`. Blender scenery is recoloured with `materials` rules in `gltfScene` and `scatter`. A custom component builds its own TSL node materials, as `paperCranes` does with `MeshStandardNodeMaterial`. Use `noBloom(material)` to keep a material out of the emissive bloom target, and `additiveFog(color)` for additive materials.
- **Noise in a shader.** `mx_noise_float` hashes the eight corners of a lattice cell on every call, some four hundred operations. That is nothing for a few vertices and too much for a sky, for water that mirrors it or for a fog that fills the screen. There use `bakedNoise(vec3(…))` (SDK 1.10): the same noise to within a few thousandths, read with one look into a volume of 4 MB that all worlds share. It takes a three-dimensional point (give a flat one a constant third number) and begins again every 16 units of it, which the eye finds only in a plain picture of a single octave. `noiseAt(x, y, z)` is the same noise in plain numbers, for the CPU and for tests. Monsoon Terraces uses nothing else.
- **What covers the screen first.** A solid sky dome is drawn after the solid land (give it the higher `renderOrder`), so that it is worked out only where it is seen; one that fades between worlds as a transparent layer has to come first and should stay cheap.
- **Line-clear effects** implement `trigger(ctx, clear, params)`. `makeRecipeEffect(id, partialRecipe, description)` builds one from the recipe system below.
- **Transitions** implement `play(ctx, params)`. They run once when a world crossfades in (only for crossfades longer than 0.6 s) and use fire-and-forget burst particles. Respect `ctx.intensityScale`, `ctx.reducedMotion` and `ctx.bursts.budget()`. An unknown transition name fails `npm run content:validate` (unless the stage has a module, which may register it).

### Weather worlds, and a ship on real waves (Dark Storm)

`content/stages/dark-storm/` is the worked example of a weather world: a storm at sea, great waves, and the Flying Dutchman who sails beside the viewer. Everything is drawn and timed by its own module, and its sound goes through the SDK 1.6 weather and storm sounds.

1. **Pure numbers first**, each with a test: `place.ts` says where ship, wind and rainbow are, `hours.ts` what the light does from midnight to the morning after, `waves.ts` which waves run, `sailing.ts` how the ship goes over them, `director.ts` when and where lightning strikes.
2. **`air.ts`** is the gale that all layers share: the hour, the wind and its gusts, the waves, the strikes and what they light, the ship and her fires. Whichever layer updates first in a frame moves it on (`tick`).
3. **`scripts/build-storm.ts`** makes the ship out of one model: her timber and her sails light, how much of the sky and of the sun reaches every corner of her (`scripts/light.ts`), her ropes as lines. It also computes the net of foam.
4. **Seven layers draw it:** `sea.ts`, `ship.ts`, `sky.ts` (with `clouds.ts`), `lightning.ts` (with `bolt.ts`), `fire.ts`, `spray.ts`, `rain.ts`.

The sea and what sails on it:

- **One set of waves for the water and for what floats on it.** `greatWaves` takes them from the spectrum of a storm, and each moves as gravity moves a wave of its length. The shader moves the water with them; `Sailing` asks the same sums how high the sea is under a dozen places of her keel, and lets her follow as three hundred tons of oak do: late, and past the mark. When her bow goes into a wave, `spray.ts` is told.
- **Small waves are pictures.** To add up more than a hundred small waves in every point of the screen is far too dear. They run in two patches that fit their own neighbours (`patchWaves`), each worked out once a frame into a picture of 256 points a side (`patchPicture`). The ripples are laid over the water twice, turned and smaller the second time, so that nobody sees them repeat.
- **Foam remembers.** Where crests are pushed together the water breaks. The shader also asks where that was 0.7, 1.7 and 3.1 seconds ago (`EARLIER`): what broke then still lies on the water, thinner. Its look is a computed tile (`scripts/sea-foam.ts`) whose values are spread evenly, so that one threshold decides how much of the water is white.
- **Calm under the board.** Close to the eye the waves are lower and the water lies deeper (`CALM` in `waves.ts`): no crest ever stands before the playfield.
- **Ropes are lines.** A rope four centimetres thick, eighty metres away, is thinner than a point of the screen; as a mesh it breaks into crawling dots. `scripts/ship-ropes.ts` finds the line through the middle of every rope of the model; the game draws ribbons that are never thinner than a point, but as faint as the rope is thin.
- **A ghost one can see through** is drawn twice (`dressed` in `ship.ts`): first into the depth alone, then blended. So the storm shows through her, and never her own inside. By day she is solid.
- **Look at a model's lettering.** This one bore the name of a real slave ship on her stern. The builder paints the board over (`withoutName`).

The clouds:

- **Two bodies, one picture.** A number says how deep a place lies in the cloud: the roof of the storm overhead, or the wall it becomes when it has drawn away. A ray marches through them into one picture of the whole sky, 24 times a second, and sky and water both read it.
- **Shade by the size of the form.** A large bulge has a bright and a dark side, a small one on it only a little relief. Small and dark at once looks like a stain.

The lightning:

- **One clock, one source of truth.** `director.ts` (pure TypeScript, seeded, unit-tested) runs the storm: four states (calm, active, intense, distant) with weighted transitions biased by the music's section intensity and the game's progress, levels that ease over seconds, Poisson strikes with clusters and lulls at four intensity levels, return strokes, QUAD accents and cloud flickers. A flash governor caps flash onsets at three in any second, and at one smooth flash every 2.5 s with Reduce flashing; World events calm and reduced motion halve the lightning and keep it at least a kilometre away, off keeps only small distant flashes.
- **Sound from the same event.** When a strike starts, the same data (position, distance, energy, strokes, seed) drives the bolt, the light and the sound: a nearby strike's crack goes out with the flash (`ctx.sounds.storm({ kind: 'crack', delay: leader })`), and its thunder `thunderDelay(distance)` seconds later (the apparent distance at 343 m/s, compressed to at most 15 s). The audio system schedules both on the audio clock (`AudioBufferSourceNode.start(when)`), never with JS timers.
- **World-only light.** There is no lamp in the scene, so the board is never lit by the storm. A strike is a place and a strength; every material asks for itself what the flashes, the fires on the masts and the lantern do to it (`flashOn` and `lampsOn` in `air.ts`).
- **Following the music and the game.** `onSection` hands each section's kind to `director.followSection(kind)`: a build asks for the active storm, a drop for the intense core, a break for calm or distant, an outro for distant (`SECTION_STATES`); intros, verses and bridges leave the storm to its own course. The current state still runs at least `SECTION_HOLD` (16 s), the change comes a moment after the section starts (never on the beat), and every level then eases as usual. Call-ins (`action: "burst"` with `params.level` 1 to 3) go through `director.accent(level)`: one strike soon, at most one every 8 s, clamped by the comfort settings and the flash governor. A QUAD at night calls the lightning down on the ship herself, and the cold fire runs over all her masts, yards and ropes; by day, under the rainbow, it calls none. Two or three lines are a flicker in the clouds, and every clear sends a gust over the sea and a wave over her bow.
- **Review handle.** The lightning mesh carries `userData.storm` (`director`, `active`, `force(level, azimuth, distance)`, and `find()` for the strike that finds the ship). `scripts/thumbnails.ts` takes the menu picture with it; game code never uses it.

### Dots (SDK 1.10)

Most worlds draw what lives in them in points of light or colour. Three tools do it, from the most finished to the most open:

1. **An animal or an object that exists as a model** is the `model` layer with `render: "particles"` (section 6.6). Its dots sit on the real surface and follow the skeleton.
2. **A drifting volume** (dust, plankton, snow) is the `particles` layer; its `flow` lets the grains drift together.
3. **Anything else a world draws in points** (a constellation, a disc of falling gas, a cave seen by its echo) is `dotCloud(options)` in the world's own component. One draw call; every dot has a home (`positions`), a size, a colour, a random number and up to eight free values (`extra`, `extraB`), and TSL hooks say where it is now, how bright, how large and how it is drawn out (`position`, `light`, `scale`, `opacity`, `stretch`). A hundred thousand dots move with no work on the CPU. It takes care of what is easy to get wrong: a dot never shrinks below `minPixels` (it would flicker) and gives off only the light its true size would; it fades with the fog and just in front of the lens; it follows the crossfade.

```ts
const cloud = dotCloud({
  positions, sizes: 0.12, extra: phases, blend: 'additive', minPixels: 1.4,
  position: (dot) => dot.home.add(currents(dot.home.div(9), time).mul(1.5)),
  light: (dot) => dot.color.mul(brightness),
});
return { object: cloud.object, reactive: cloud.reactive, setPresence: (v) => cloud.setPresence(v), dispose: () => cloud.dispose() };
```

- `currents(p, time)` is a field of eddies without sources or sinks: dots carried by it never clump. `currentsAt(p, time)` is the same field on the CPU, for a creature that rides it.
- `sampleModelDots(root, count, seed)` takes dots off a loaded model in the pose it is in, for a cloud that the world animates itself (a swarm whose thousands of butterflies are one scanned insect). It never replaces the model with something drawn in code.
- `pixelSize(distance)` is how much of the world one pixel covers there.
- Write a movement that a test should check once, for both sides: Blackwater's `water.ts` states its formulas over an algebra that runs in the shader and on the CPU, and its test follows the lanterns on the CPU to see that none comes near the well.

### Copies of real models (SDK 1.11)

A forest, a row of telegraph poles, a field of ferns, the crystals of a cave: one real model that stands in many places. `modelKinds` takes a loaded model apart into kinds, `modelCopies` puts copies of them where you say, with one draw call for each material.

```ts
const gltf = await ctx.assets.loadGLTF('/content/shared/creatures/fern-scan.glb');
// Four plants stand in this file: each connected piece goes to the foot it is nearest to.
const kinds = modelKinds(gltf.scene, { feet: [[0, 0], [0.014, -0.031], [0.037, 0.002], [-0.006, 0.017]], unit: 'width' });
const field = modelCopies(kinds.map((kind, k) => ({ kind, places: places[k] })), {
  cutout: 0.42, fuller: [45, 190],
  position: (c) => c.home.add(wind(c.foot, time).mul(c.rise.pow(2))),
  light: (c) => c.albedo.mul(moonlight(c.normal)),
});
return { object: field.object, setPresence: (v) => field.setPresence(v), dispose: () => { field.dispose(); disposeKinds(kinds); ctx.assets.release('/content/shared/creatures/fern-scan.glb'); } };
```

- **A kind is one unit high** and stands with its foot at the origin, unless `unit` (`'width'`, `'metre'`) or `origin` (`'centre'`, `'keep'`) says otherwise; a place's `scale` is then its size in the world. `include` (a regular expression) takes only some meshes.
- **Every copy has** `scale`, `yaw`, `up` (it leans with a slope), `chance` (0..1, its own number) and four free numbers in `data`. The hooks see where a corner is (`home`, `foot`, `rise` from the foot up, `out` from the middle), its colour and its normal. `light` replaces the scene's lamps altogether; `paint` changes the colour under them.
- **Leaves**: `cutout` is the alpha that counts as leaf, and `fuller` the distances between which more and more of it does: a picture of needles drawn small is mostly holes, and a wood thins out with distance without it.
- **What moves** (poles beside a train, birds, bubbles): give the set `room` and place its copies through `stands` (`set`, `move`, `show`).
- **Trees**: `await treeKinds(ctx, ['fir-tall', 'spruce'])` and `wood(trees, places, { from, near, mid })` take care of the three distances. The far ones are pictures of the same trees, with the shape of their crowns to catch the light (`scripts/bake_tree_cards.py`).
- **Fish**: `scripts/fish-model.ts` turns a scan of half a million triangles into three light bodies; `fishBody` and `shoalOf` make a shoal of it, `poseFish` puts each on its way and lets it swim.
- **A material that works out its own night**, because its light is its own and not the scene's, sets `material.userData.ownNight = true`; the host then leaves its colour alone (section 6.1), and it mixes night and day by `environmentUniforms.daylight`.
- **A surface you can walk through a camera's eye** (a cave, a tunnel, a carriage) is best made once, off line, with its shade worked into it: `scripts/build-cave.ts`, `scripts/build_carriage.py` and `scripts/build_trackside.py` are examples. What it is made of (rock, wood, brass) comes from real scans.

### Real land and a still lake (SDK 1.12)

A mountain range nobody has modelled, as it stands on earth, and no photograph of it: `scripts/build-relief.ts` follows every line of sight from one place over the heights of the U.S. Geological Survey (public domain, no key) and writes down what the ground is like where it meets it. The level paints it and lights it as the run goes: the first sun on the summits, the shadow that climbs down a face, a cloud that hides a peak.

```sh
node scripts/build-relief.ts my-level --look     # a quick shaded view, into test-results/relief/
node scripts/build-relief.ts my-level            # the pictures, into the level's textures/ (about half a minute)
```

What it builds stands in the level's `relief.json`:

| Field | Meaning |
|---|---|
| `lat`, `lon`, `maps` | the middle of the maps, and the maps themselves: nested squares, `half` kilometres to every side, a point every `res` metres (8 km at 6 m, 26 km at 26 m, 90 km at 90 m is a good start) |
| `eye`, `bearing` | the viewer: kilometres east and north of that middle, metres `up` from the ground or the lake; the direction of the board in degrees from north |
| `water` | height of the lake (metres above the sea), if there is one. Near the viewer the land comes up out of it as a shore, so that the place holds when one looks round |
| `picture` | size; `front` degrees to each side get `share` of its width; the rises (height over distance) it goes `from` and `to`. Leave air over the summits |
| `lens` | how much wider the view is than the eye's own: at 1.25 everything stands there a fifth smaller, as through a wider lens. Use it when a range is higher than the picture |
| `sun`, `moon` | degrees to the right of the board from which they shine. Light from the side makes a mountain; light from behind the viewer flattens it |
| `near`, `far`, `trees` | where the land begins and ends (metres), and how many single trees to stand on it: `from`, `to`, tree `line`, `size` |

In the level's code:

```ts
const relief = await loadRelief(ctx, facts);                          // facts: textures/relief.json
const dome = reliefDome(relief, (point, dir) => {
  const cover = landCover(point, { rock, rockDark, scree, snow, wood, woodDark, meadow, snowline, woodline, snowSoft: 330, woodSoft: 300 });
  const lit = landLit(point, cover, { toward: sun, degrees: sunUp, color: sunlight }, { toward: moon, degrees: moonUp, color: moonlight }, skylight);
  return asShown(haze(lit, point));
}, { eye: [0, 1.5, 31] });
```

- **A point knows** its `normal`, how `far` and how `high` it is, where it is (`at`), how open it lies, whether it is `wet`, and how high the land stands before the sun and the moon there: `landLit` compares that with how high they stand now, which is all a moving shadow needs.
- **Colours by the hour**: `hourColors(table, at)` holds the light of a whole run as one table, a row a colour and a column an hour. Night, blue hour, first sun, gold, morning: five columns are enough.
- **One night, not two**: whatever you light by the hour yourself, the copies of `modelCopies` too, needs `material.userData.ownNight = true`. Forgotten, it looks right by day and turns into dark cut-outs before a misty slope at every other hour.
- **`asShown`** is the last thing in the shader. The host's grade makes colours darker and richer than they are written; `asShown` takes that back, so that a table of colours is what is seen. `fromShown` undoes it for what comes out of a mirror.
- **The land is a picture on a dome**: it is right from where the viewer stands and a few steps around. What is nearer than two hundred metres (a shore, trees, animals) is real geometry in front of it, on a ground of your own (`ctx.ground.provide`).
- **Trees**: the places in `relief-trees.json` with `treeKinds` make a forest of single trees on the slopes; they keep the direction they are seen in, whatever distance they are drawn at (`woods.ts` of Alpine Horizon).
- **`stillLake(ctx, { y, stirred, below, over, clear })`** mirrors all of it. `stirred` is the slope of the ripples at a place (0.003 glass, 0.03 a breeze), `below` its own colour, `clear` the share of the ground that shows through near a shore. `lake.rings.send(x, z, strength)` sends a ring out: a landing does it in Alpine Horizon, and `clearFrontMotion` draws a breeze over it on a clear.
- **A frozen lake**: `stillLake` with `frozen: true`. `stirred` is then how rough the ice is (0.006 is polished), `below(point)` what one sees looking down into it (Frozen Kingdom reads its cracks four times, each a little deeper along the bent line of sight, which makes sheets that hang into the dark), `over(colour, point)` the snow that lies on it. Rings make no sense there: a landing sends light through the cracks instead, with `LakeRings` alone.
- **Stars**: `dotCloud({ ...starField(7000, { pole: { azimuth, up } }), … })`. `pole` turns the Milky Way's band, `ahead` says how many of the stars stand where the player looks.
- **Light behind ice, leaves or cloth**: add the light's colour times what comes through (`nearLight` with `thin` in Frozen Kingdom's `air.ts`): more of it the straighter one looks towards the light, and only where the thing is thin.
- **Order of drawing**: land dome -10, far trees -9, lake -8, what stands before it from -7 up.

### A room and its own fires

A place that is lit by what burns in it, with soft shadows from every flame, for the price of reading a few numbers: the light is worked out once, off line, and the level only says how strong each fire burns just now. Ember Foundry is the example, and its tools take any scanned room.

1. **`place.ts`** says in the room's own metres where the viewer, the machines, the lights and the door are. Both the builder and the shaders read it, so it must not import `@game/sdk`.
2. **`scripts/build-forge.ts`** cuts the scans down to what is seen from there (`hall`, then one step a machine), takes the daylight of the photographs out of their colours, and keeps what a machine loses of its shape as a picture of its surface.
3. **`light`** follows rays from every corner to every lamp, and once more to the walls that throw light back (`scripts/light.ts`, about half a minute in several threads). `GROUPS` in `place.ts` names the lights that burn on their own: up to eight, stored as two times four bytes at every corner.
4. **The level** multiplies each group by its colour of the moment (`air.ts`: `glow`, one colour a group) and adds what a fire close by does to the relief of a surface. A clear that lets the fires flare from near to far, or iron that lights up under the hammer, are then a few numbers a frame.
5. **`models`** writes one file for the level, and a small picture of how far the light gets that comes in by the door: the shaft of sun or moon in the smoke, with the shadow of the hammer in it.

- **Keep glowing things below white.** The tone curve pales what is brighter than about 1: iron and flames are drawn at a peak of 1.0 to 1.2 in a deep orange (linear 1, 0.26, 0.02), and the bloom makes them bright.
- **What stands closest to the viewer** is where a scan goes soft: `close.webp` lays the grain of a photographed surface over its own colour there. A torn post gets a new, straight heart (`heart` in `scripts/forge-shape.ts`).
- **A part that moves** (the ram) is a mesh of its own in the file, lifted by `positionNode`; its corners are packed, so `raised` works out what a metre is in their numbers.
- **What strikes on the beat** is worked out from the place in the bar, not from a clock of its own: `strokes.ts` knows how long ago the last blow was and when the next one comes, for any tempo and bar.

### A scanned place in real land, and lava that runs

For a place that somebody has photographed from the air: its shape and its colours come from the scan, the country round it from public heights, and the light it throws on that country is worked out once. Ember Core is the example: the first night of the volcano at Geldingadalir in Iceland.

1. **Heights from outside the United States.** `scripts/geotiff.ts` opens a map of many gigabytes on a public server and fetches only the window you need: `await (await HeightMap.open(onServer(url))).window(east, north, half)`, in the metres of the map's own projection. ArcticDEM has nearly all land north of 60° N, all of Iceland, Greenland and Alaska, at 2 m, under CC BY 4.0; many countries publish finer or older maps of their own. Look the licence up in the record of the map itself, and copy the words of thanks it asks for.
2. **`place.ts`** says in the place's own metres where the viewer stands and which way they look. The builder and the shaders both read it, so it must not import `@game/sdk`. `node scripts/build-eruption.ts look <name>:<x>,<z>,<up>:<bearing>` draws a quick picture from anywhere: choose the view before anything is built.
3. **`maps`** lays the scan out from above, as pictures the ground is painted with: how hot (`heat.webp`), the ground without the glow (`ground.webp`), which way things flow and when they get there (`flow.png`), slopes and the shadow of the sun (`shape.webp`), the light of the lava (`light.webp`).
4. **`land`** makes the country one mesh, as the eye sees it: as fine as a few points of the screen everywhere, 11 km to every side in 178,000 triangles (`fanOf`). It holds from where the viewer stands and some metres around.

- **Read the state, not the colour.** `heatOf` turns the colour of a photograph into how hot the rock is (0 black .. 1 white-hot), and the level decides what that looks like now (`fire` in `air.ts`): red comes first, then green, blue only where it is white-hot. A heat that is a tenth higher shines half as bright again, so the music needs very little of it.
- **What flows** needs two things: which way, and when. `arrival` lets a front run out from the vents through everything that is hot; `wayOf` is the direction it runs there. The threads of the photograph drift along it in two phases that fade into one another, and a surge of fresh lava is one comparison with the time a front needs (`surgeAt`): it comes down all channels at once and reaches the viewer last.
- **Light from thousands of places** becomes a few hundred lamps (`gathered`), which every corner of the land adds up with the hills between (`lightAt`), in three groups that can flare on their own.
- **Far land is drawn nearer.** The camera ends after 2.3 km and its stars stand at 1600 m: `drawnAt` puts what lies beyond 850 m closer on the line of sight, where it looks the same, and the shader takes that back for the haze (`trulyAt`).
- **A fountain** is a `dotCloud` whose drops know their flight from the clock alone. How high the fountain stood when a drop was thrown is remembered for some seconds (`NOTES` in `air.ts`), so a change climbs with the drops and nothing jumps. By night they add their light to what is behind them; by day they hide it (`CustomBlending`, the alpha goes from 0 to 1), and one that has gone cold is a ragged dark clot.

### A wood in mist, and a giant in it

Hundreds of real trees with all their twigs, and mist between them that shines round every light in it: for the price of a photograph. The Veil is the example: a wood that drowned long ago, by moonlight, and what looks like one more bare tree before the moon is the antlers of a stag that is taller than the oaks.

1. **`place.ts`** has everything in metres from the place on the water under the viewer's eye: the trees near by, the way of the giant, the lights, the moon. The builder, the shaders and the tests read it.
2. **`scripts/build-veil.ts`** makes two things of every downloaded tree. `trees`: a model with a tenth to a third of its triangles, for the six that stand near the viewer. `cards`: a picture of the whole tree out of its full model, for the wood behind (`scripts/tree-cards.ts`). A point of that picture says how much of it the tree covers, so that a twig thinner than a point stays a fine line instead of falling into pieces, and a second picture says which way the wood faces there, so that moon, sun and lanterns light the picture as they light the model.
3. **Slices** (`SLICES` in `wood.ts`): the wood behind is cut into rings by distance, one draw call each, drawn from the back to the front without `depthWrite`, and between two of them hangs a curtain of drifting mist (`mist.ts`). That is what gives the wood its depth. A curtain fades out where it meets the water, or one sees its edge.
4. **Mist** is worked out in every material and not laid over the picture: `throughHaze` says how much of a place is left, and the colour of the mist (`mistColour`) depends on the way one looks, brighter towards the moon. A second, thin layer lies low over the water and is thicker in some places than in others.

- **Lights in the mist cost nothing.** How much light a lamp throws into even mist along a line of sight has an exact answer, two arctangents (`lampGlow` in `air.ts`): no marching, no noise, and the halo is right from anywhere, in the mirror too.
- **A cold and a warm light together give grey** if you add them. Mix instead, by way of a third colour: the mist goes from its blue through a violet or a rose (`between` in `hours.ts`) to the gold of the sun.
- **Open air behind the board.** Nothing bright stands within twelve degrees of straight ahead, and `sideOf` darkens what does.
- **A giant is slow.** Something that is n times as large as the animal moves as much slower as the root of n: a stag eleven times his size walks at three tenths of the speed of his clip (`PACE` in `giant.ts`), and it is this that makes him large, more than his height does. His steps are as far apart as the clip says, his hoofs send rings, and he starts and stops within seconds.
- **What he does** is a class of plain numbers without three.js (`giant.ts`), so that a test can live an hour with him in a moment. `stag.ts` only draws it. Whoever turns a bone after the mixer has moved it must put it back before the next `mixer.update`: the mixer writes only what has changed, and the turn would add up from frame to frame.
- **A fine dark coat before a bright mist**: a rim of light on the side of the moon, and no more. A body that is as bright as the mist before which it stands looks like a ghost.

### Another planet, as it has been photographed

The floor of a canyon on Mars, from a night under shining clouds to a blue sunrise and the day, with a rover and its little helicopter. Nobody has ever stood there, and still nothing in it is made up: the walls come out of heights that were measured from orbit, the ground out of photographs the rover took, the machines out of NASA's own models. Morning on Mars is the example.

1. **`place.ts`** says where the viewer stands on Mars, where the sun comes up, and where rover, helicopter and cliff are, in metres from the ground under the viewer's feet. A metre is 5.5 units of the game, and the eye is 2.1 m up, as high as the cameras on the rover's mast. Builder, shaders and tests read it. Nothing in it imports the SDK, so `scripts/build-mars.ts` can.
2. **`scripts/build-mars.ts`** makes everything else out of the downloads. Its header lists the commands; `look` and `try` are quick views, the others write into the level. Run `land` again when the viewer or a light moves, `ground` when a piece of the foreground does (it looks after `light` and `stand` too), `rover` or `copter` when something about a machine changes.

The canyon (`canyon.ts`) is a `reliefDome`, like the mountains in "Real land and a still lake". What is new about it:

- **Heights from any map on the web.** `scripts/geotiff.ts` reads a window out of a cloud-optimised GeoTIFF of any size without fetching the rest. Of Mars there is a coarse map of the whole planet, a height every 200 m, and narrow strips with one every 20 m. `scripts/mars-shape.ts` lays the strips over the coarse map: `laidOver` brings them to its height without a step, `bridged` closes the holes they have wherever a wall hid the ground from the camera. A hole filled from the coarse map looks like a box stuck to the slope.
- **A small planet curves away sooner.** What lies far off sinks behind the horizon as it does there (`bentAway` in the builder, `ROUNDER` in `canyon.ts`).
- **Read the licence of every map.** The coarse one is published by the U.S. Geological Survey, but half of its heights are the European Space Agency's and CC BY-SA, so the pictures made from it are too.

The ground (`ground.ts`) is **a picture painted for one eye**. A scan is sharp where the camera stood and soft everywhere else, it has a hole behind every stone and one where the rover itself stood, and each scan has the light of its own day. `scripts/mars-ground.ts` deals with all of that at once:

- It lays five scans side by side on one gentle ground, looks at them from the place of the viewer's eye, and writes down for every direction what is seen there: the colour, the way it faces, and how high stands what is before the sun. The picture covers 120 degrees with 5120 points, more than a screen has there, and as many of them for what lies forty metres away as for what lies at the viewer's feet. The mesh that carries it has 150,000 triangles; it was simplified by how far a change moves in the picture, not by how far it moves in metres.
- What no camera has seen is painted again from the layers of the rock beside it (`scripts/mars-mend.ts`). It finds such places by itself: they have no fine detail, or colours that rock does not have. For a smear that only an eye finds there is a list of boxes in `SITES` (`smears`).
- Light moves over it as over a relief: the shader compares how high the sun stands with how high stands what is before it. So the shadow of the cliff draws back over the sand as the morning goes on.
- As with every such picture, it is right from the viewer's place and a few steps around, and from nowhere else.

The machines (`craft.ts`, `rover.ts`, `helicopter.ts`):

- **`scripts/mars-craft.ts`** turns a model of hundreds of parts into one mesh for every part that moves and one picture for all of them, and writes into every corner how much of the sky and of the lit ground it sees, how much it is metal, and how rough. That is all the shader needs to show metal, paint and dust in the light of any hour. The logos of NASA and JPL are protected by law: `paint` covers them.
- **A real shadow, and no lamp in the scene.** A lamp in the scene would light the blocks as well. `castOf` in `air.ts` makes a `DirectionalLight` that is never added to anything and asks `shadow(light)` in the shader how much of it arrives. What throws the shadow is a copy of each machine on a layer of its own (`CASTERS`) that no camera sees. It works on both backends.
- **A machine moves like a machine.** `Joint` speeds up, and slows down before it is there; the head never jumps to what it looks at. `Flight` is a class of plain numbers, so a test can fly for minutes in a moment and look whether the helicopter always comes home.
- **Test what the player sees, not only what the thing does.** All tests of the flight were right, and still the best one, the flight of a QUAD, went out at the top of the picture. A screenshot showed it. Now a test holds that every flight stays inside a 16:9 picture, beside the board and clear of the held piece, over the crest of the cliff, and never in the rock.

The light of another sky (`hours.ts`, `sky.ts`):

- **Look the facts up first.** They are stranger and better than what one would invent. Dust does with light the opposite of what air does: by day the sky of Mars is the colour of butterscotch, and round the rising sun it is blue. Long before sunrise high clouds of ice shine there like mother-of-pearl. The morning star is the earth, with the moon close beside it. The rotors of a helicopter may glow blue in the dusk, because dust charges them: that has been worked out, not yet seen, and here it is what lets one follow it at night.
- **The same goes for the music.** A day on Mars is longer than ours by one part in thirty-six, so two clocks that play the same notes, one a little slower, meet again after thirty-seven days: that is the first track. Its two moons race round it at a rate of four to one: that is the second, a canon.

### Fires over black water

Rome on a night of festival, seen from a boat on the Tiber: two banks with temples and houses, a fire on every post of the quays, an aqueduct behind them, a galley that rows to the music, and in the morning a sun that climbs down the columns. Eternal City is the example for a town that is lit by its own fires, for water that draws every lamp out into a streak, and for the sky of another century.

1. **`place.ts`** says where everything stands, in metres: the viewer's eye is over 0,0 and 4.08 m above the river, and a metre is 3 units of the game. It has how each part of the city is turned and set down, every fire, the moon and the sun, the aqueduct, the galley and the trees. Builder, shaders and tests read it, so it imports nothing from the SDK.
2. **`scripts/build-city.ts`** makes everything else out of the downloads. Its header lists the steps; those that work out light need Blender. Run `cut light` again when a bank or a fire moves, and `arches`, `galley`, `trees`, `shore` or `stars` when their own part of `place.ts` does.

The city (`city.ts`):

- **One model, two banks.** A model of a whole district is made to be looked at from one side. `scripts/city-shape.ts` cuts it along straight lines (`cutAt`), `laid` turns each part and sets it down where it looks best from the river, `seenBy` leaves out every face that cannot be seen from there, and `roomsFor` packs what is left of its picture anew: near walls keep all their points, far ones get fewer.
- **Take the old light out before you put a new one in.** Many models have light painted on them: a sun from the front left, a blue sky, the shadow under every awning. Another sun would throw a second shadow beside the painted one, and at night such a model looks like a photograph of noon that was made dark. `bare` works out the same light on the same model and divides the picture by it. Where the painted sun stood is found by trying, until both shadows lie on each other.
- **Light from many fires, each kind by itself.** Six kinds of light lie in two pictures: moon, sky and the torches on the quay in one, stalls and temple, altars and the round temple in the other. The shader multiplies each with how strongly its fires burn just now. So they flicker, flare up and are put out one kind after the other, and all the stone around follows, for the price of two reads. Lamps in the scene would cost more, and would light the blocks as well.
- **A wave of fire that runs along the quay** needs no light of its own either. A torch reaches only a few metres, so the shader asks how far along the quay a stone lies and gives it the light of the torch that stands there (`alongQuay`, `waveAt`).

The river (`river.ts`, `waves.ts`) is a `stillLake`, and what is new is what it does with small lights:

- **Do not mirror small lights: work them out.** A flame a few points wide in a mirrored picture, read through moving waves, comes back as single glaring points. So the flames are left out of the mirror (`cast: { never }`), and `glitter` asks for every lamp and every point of the water: how would the water have to lean here to throw this lamp into the eye, and how often does it lean like that? Streaks come of it by themselves, long and narrow on calm water, broad in the wind, each pointing at the viewer.
- **Waves finer than a point of the picture are roughness.** `wavesAt` fades every wave out where it would be only a few points long, and `roughAt` makes the water rougher by just as much. A streak then grows out of the near glitter into the far shine without a seam, and nothing sparkles like grain.
- **Average what a point takes in** (`soft`, SDK 1.15). On the side of a wave one point of the picture mirrors a strip of the city that is dozens of points long. Read at a few places, that strip turns into speckle, and the speckle crawls. `stillLake` works out how long and how wide the strip is, from the slope of the ripples and from how fast the mirrored place changes from one point to the next, and lets the graphics card average along it (an anisotropic reading of the mirror's smaller copies). The water becomes silky, and it costs nothing one could measure.

The galley (`galley.ts`, `rowing.ts`):

- **Plain numbers first.** `Voyage` is where she is and how her oars stand, without a line of three.js. She gathers way and loses it slowly, leaves behind one bank and comes back from behind the other, and is never moved where one could see it. A test rows her round in a moment.
- **Drawn to the beat, not thrown.** The drum of the music may pull her stroke forward or back by a little each time (`drum`). After a few bars the blades go in on the beat, and nobody has seen a jump.
- **Ropes as lines** (`ropesOf` in `scripts/ship-ropes.ts`): never thinner than a point of the picture, but as faint as they are thin.

What stands further off:

- **Real hills again** (`shore.ts`): the Janiculum out of a map of the heights of Italy, as one sees it from the field of Mars. The trees and houses on it are small pictures of the level's own models, with a second picture of which way each of their points faces, so that the morning sun lights them from the side it comes from.
- **Light in a crown** (`trees.ts`, `scripts/crown-light.ts`): the leaves are poured into a grid, and for each the builder works out in four numbers how much light gets through to it from any side. A cypress beside a fire is bright on that side and dark inside, without a shadow map.
- **The sky has a date** (`sky.ts`, `scripts/night-sky.ts`): 31 May 204, two hours before midnight, looking south. The earth's axis has gone round a fourteenth of its circle since, so the stars of the Bright Star Catalogue and NASA's map of the Milky Way are turned to where they stood then. A Milky Way made of noise had looked like fog. The real one, with its dark lanes over the aqueduct, was right at once.

Music for a place like this: **take what is really there, and say what is not.** Of the music of ancient Rome nothing has come down that one could play. From the Greek world of the same age there is one whole song, cut into a gravestone, and the first section of the default track plays it note for note, one lyre alone. Chords, second voices and drums are the level's own, and the comment over it says so. The other two tracks take an old form instead of an old tune: the metre in which Horace wrote the hymn for these games, and the thread that the three Fates spin, measure and cut (`songs.ts`).

### Sand, and time that runs backwards

A colossus in a dune, a pyramid stripped of its casing, and a night in which every line takes time back, until a white pyramid with a golden tip stands in the morning sun. Ozymandias is the example for things that are far larger than the level, for sand, for stars that wheel, and for a world that shows what it once was.

1. **`place.ts`** says where everything stands, in metres: the sand under the viewer's feet is 0,0, the eye is 2 m above it, and a metre is 7 units of the game. Builder, shaders and tests read it, so it imports nothing from the SDK.
2. **`scripts/build-giza.ts`** makes the rest out of the downloads, a step for each thing (`pyramid`, `king`, `sphinx`, `sand`, `stars`). Run a step again when the numbers of its thing change in `place.ts`.

What is very large and far away (`pyramid.ts`):

- **Draw it nearer than it is, on the line from the eye.** The camera sees about 2,300 units, which is 330 m here, and the second pyramid stands 1,200 m away. `drawnAt` lets every distance beyond 90 m grow slower and slower and never reach 262 m. What lies on one line from the eye stays on it, so the picture is the same; light, haze and the first sun are worked out with the true place (`seenFrom`). This holds while the camera only sways: nobody can walk round a thing that is drawn like that.
- **Lay a wall flat before you clean its picture.** The photographs of the scan had caught blue sky along every edge, and the sun of that day on one side. `scripts/giza-shape.ts` lays each wall flat into a picture of its own. There the sky is easy to find (stone is never that blue), to cut out with a rim round it and to fill from the stone beside it, and light that is even over many metres can be divided out.
- **What is gone needs no model.** The white casing is a flat triangle to every wall. The shader says to which course and which stone a point belongs, sets a stone when the work has come up to it, each a little later than its neighbour, and draws the seams by how much of a point of the picture they fill, so that they neither flicker nor end somewhere.

The sand (`dunes.ts`, `sand.ts`, `plume.ts`):

- **The dune is a function, and a test can ask it.** A crest through nine points, a long back towards the wind, and in the lee a cone of sand under every point of the edge, of which the highest counts. That is how sand slides, and it cannot have a step. The first version asked for the nearest point of the crest instead, and where that jumped from one bend to the next there was a ledge. The test that looks for slopes steeper than sand can lie found it.
- **What lies there by day, and what the wind has heaped on it.** The net holds both heights and both slopes in every corner, and the shader adds them by how much of the night's sand is left. So the dune sinks away during a run and king and sphinx come free, and nothing is built anew.
- **Put corners on an edge.** A net shows teeth where a sharp crest runs across its squares. `sandNet` moves the nearest corners right onto the crest, folds every square so that its fold stands up, and asks the function itself for the slopes beside it.
- **Ripples as slopes, not as a normal map.** Saved as a coloured WebP a normal map loses half its strength, because colour is kept more coarsely than brightness. The builder writes two grey pictures: the slope along the wind and the one across it. They lie on the sand in two sizes, bent a little by a slow noise. Where sand has slid down there are none.
- **Keep the moon lower than sand lies steep.** Light that just grazes the lee shows every step of the shadow map. With the moon at 26 degrees and the lee at 31 the lee is simply dark, and that is the picture of a dune.
- **The sand has to know what stands in it.** The king's model has its middle more than two metres behind the spot where it is put down, so the first shade at his foot lay in front of him, and he seemed to hover. `KING_BODY` says which oval of him really stands in the sand; round it the sand is darker, and piled up a little.

Time (`hours.ts`, `air.ts`, `sky.ts`):

- **The hour of the run turns everything back**: the sky, the sand that is left, the height of the casing, the gold on the king. A clear pushes the sky ahead of its hour, and never the other way.
- **Stars by their place in the sky.** The catalogue is written as hour and height over the equator, and the shader turns it for the place and the time (`risen`). When the sky turns fast every star is drawn out along its way round the pole: trails, as in a photograph of some hours. The Milky Way is read from a map in the same coordinates, so that both turn together. The scene's fog would take most of the light from stars that far away: give `dotCloud` a `haze` of density 0.
- **The past shines through** (`remember`). After a clear a course of light runs up both pyramids, and as high as the clear was large the casing stands there for a moment, in the sun of its own day. The casing's own shader mixes it in, so there is no second casing to draw.
- **Light has a side even without sun and moon.** In the hour before sunrise neither reaches the sand, and under an even sky all of it goes flat. In truth nearly all light comes from the bright half of the sky then: `EASTERN` makes that half brighter and the other darker, and stone and ripples have their shape back.

What moves:

- **Falling sand is a ribbon whose places are seconds** (`falling.ts`). What is so far down the ribbon left the edge so many seconds ago, so the shader only has to ask how much ran over the edge back then. Where it runs over, the level looks up in the model itself: places where the stone turns from lying to standing (`spoutsOf`). A landing opens those on the side where the piece came down, and the sand runs down the king and tears into threads as it falls. Not a single grain is kept anywhere.
- **Visitors come and go where nobody sees it** (`visits.ts`). A test asks for the first and the last step of every way whether it lies outside the widest picture, behind the dune or behind the king. A jackal had popped up at the left edge of a wide screen, and a falcon at the right one.

Music for a place whose music is lost: nobody wrote any down in the Egypt of the pharaohs. What is known are the instruments, so the tunes are the level's own, and the comments say so. One thing is real. When the two trumpets of Tutankhamun were blown again in 1933, each had one note that came well, and those two notes are all that the trumpets play here (`call` in `songs.ts`, and a test).

### Lanterns over a sea of mist

Balloons before sunrise, over a valley full of mist. Dawn Patrol is the example for things that carry their own light, for many copies of one model that all live, for mist as a landscape, and for a sound that belongs to a light. The place is real: the west bank of the Rio Grande by Albuquerque at the end of October, looking at the Sandia Mountains, where the balloons that take off first have been called the Dawn Patrol since 1978.

The balloons (`balloons.ts`, `fleet.ts`, `liveries.ts`, `scripts/build-balloon.ts`):

- **Measure a model, then lay a finer one over it.** The envelope of the download has fourteen rows of panels, and so close to the viewer one would count its corners. The builder reads its outline off the model, along the seams and between them, and lays a smooth surface with the same shape over it, in three levels of detail. Basket, burner and wires stay the model's own.
- **Work out light that never changes once.** The flame always burns in the same place inside the same envelope. How much of its light reaches a corner straight, and how much comes from the walls opposite, is stored in the model; the shader only has to multiply it with how strong the burner is now.
- **A livery is a formula with a few numbers** (`colorAt`): stripes, spirals, zigzags and diamonds come out of one shader and one draw call. A test asks for every one of them whether it closes round the envelope.
- **Keep the fleet out of the drawing.** Where each balloon flies, when its burner fires and what a clear does to it is plain numbers, so a test can let it fly for minutes. One did, and found that of thirty balloons for the distance only four had been given a place: the gap they had to keep was too wide for any more.

The mist (`relief.ts`, `mist.ts`, `nodes.ts`):

- **One small tile, three sizes.** A tile of soft billows that repeats without a seam lies over the valley three times, large, middling and fine, each drifting at its own pace, and the eye never finds the repetition. The shader raises the sheet by it and lights its slopes.
- **What stands in the mist asks the same function.** Balloon, tree and mountain call `mistTop` and `inMist` for the height of the mist where they stand, so they sink into the very billow that the viewer sees there.
- **A burner is a lamp for the mist below it** (`lampLight`): the nearest ones that burn are handed to the shaders, at most ten. That pool of light on the mist does more for the night than the balloon itself.

The valley (`mountains.ts`, `bosque.ts`):

- **Real land needs a lens now and then.** Seen with the naked eye the mountains are a low line. `lens` in `relief.json` takes a narrower view into the same width of picture, as a photographer's long lens does, and the range stands up behind the balloons as it does in the photographs people know.
- **Light on what the sun does not reach yet.** With the sun behind them the mountains were a flat shape. The western sky, behind the viewer, lights what is turned to it, and ribs and gullies are back.
- **A city by night is its streets.** The lights are cells of the picture, so they keep their size however flat the ground lies, and they are thick along lines half a mile apart in the true compass directions.
- **A wood whose feet nobody sees can be pictures.** The cottonwoods look out of the mist with their crowns only. `scripts/build-bosque.ts` draws five trees of a million triangles each onto one sheet with the way every leaf faces (`scripts/tree-cards.ts`, `scripts/plant-sheet.ts`), and the shader lights that.

What one hears:

- **A flame has a sound** (`ctx.sounds.roar`, SDK 1.16). Call it every frame with the flame's own strength, and it follows the light. Only four sound at a time: `Roars` gives a voice to the loudest and leaves it there until that flame is out, or a sound would jump from one side to the other.
- **A song can bring its level along.** All London sang "Up in a Balloon" in 1868; the notes were read off a printed edition, and a test spells out its first bars. `sung` in `songs.ts` lets a melody leave the scale (`2#`) where the song does. The third track plays the trick of the winds there: low they blow to the south, higher up to the north, and a balloon can come home. Its tune goes out low and comes back high, note for note backwards, and a test makes sure that both ways fit together.

### A real city, and fireworks that light it

Rio de Janeiro from beside the summit of Corcovado, between the last midnight of the year and its first sunrise. Open Arms is the example for a whole city out of its own maps, for a statue in floodlight, for fireworks whose light falls on everything round them, and for a level with a clock of its own. The viewer hangs in the air ninety metres before the statue of Christ, to its left, and looks past it over the lagoon and Ipanema out to sea.

The city (`city.ts`, `lamps.ts`; `scripts/build-rio.ts`, `scripts/rio-data.ts`, `scripts/rio-shape.ts`):

- **Ask the city itself.** Rio gives its maps away (data.rio, CC BY 4.0): every house with the height of its foot and of its roof, every street, the ground as a laser has measured it, a picture from straight above. Each of them has a page of its own that names its licence, so read them one by one. `scripts/lerc.ts` unpacks the tiles in which such servers send their heights, and `.cache/rio/` keeps what was fetched.
- **Draw it once, from the eye of the player.** 117,765 houses are too many for a browser, but nobody ever sees more than one view of them. The builder follows the line of sight of every point of the picture through the maps to the first thing it meets, and writes down what that thing is like, never how bright it is: its colour, which way it faces, how much of the sky it sees, how high the sun has to stand to reach it, how much light of the street lamps falls on it, which windows are lit, and how far away it is. Out of these numbers the shader lights the city at any hour, and the sun climbs down the mountains by itself. It works because the camera stays where it is and only sways.
- **A photograph brings the sun of its own day along.** The picture from above has shadows in its streets. Since the houses' heights are known, one can find the sun that throws just these shadows (here from the north, fifty degrees up), and the builder divides its light out before it takes the colours. A roof gets its mean colour with some of its detail, a tree a green of its own.
- **What is smaller than a point of the picture is drawn as itself.** The 3,043 street lamps in sight are points of light at their true places, never smaller than a point of the screen, and tremble the more the farther away they are. Cars drive on ten avenues, and one sees their headlights or their tail lights, by the way they go.
- **Many lamps in the water beforehand, a few fires live.** The streaks that the street lamps draw over the lagoon are worked out with the picture, and the shader only breaks them with its ripples. Of the fireworks the eight brightest get a streak of their own, worked out while they burn.
- **Light can run through the streets.** After a landing a ring of light runs out through the city. Every point knows how long the way to it is by street (`waysFrom`), so the light turns corners and climbs up the valleys, where a plain circle would cross the houses like a ripple.

The summit (`summit.ts`, `wood.ts`; `scripts/build-corcovado.ts`, `scripts/corcovado-shape.ts`):

- **A model made for a 3D printer is a heap of loose faces.** The builder joins them, decides which edges are sharp and which are round (`creased`), draws the same surface with fewer of them, and then cuts long ones smaller again (`finer`): light that is kept in the corners of a model needs corners.
- **Give every kind of light a channel of its own.** The floodlamps before, beside and behind the statue, the lamps of the terrace and four heights of the sun lie in the corners of one model. The shader says how strong each is now. So the lamps behind the statue can swell with the music, and the floodlight can take on a colour while clears follow each other (`Feast`).
- **Look at a wood the way the player does.** From up there one looks down on the trees. Their pictures are drawn from fifteen degrees above, seven of them for 795 trees in one draw call. A lemon tree full of fruit was a yellow blot beside the board, so the builder leaves its fruit and blossoms out (`without`).

The fireworks (`fireworks.ts`, `shells.ts`, `effects.ts`):

- **A shell is a few numbers.** Where and when it bursts, how far its stars fly, how fast the air stops them and how they sink: from that the shader works out where every star is at any moment. Nothing has to be moved from frame to frame, twenty shells can be up at once in two draw calls, and a test can ask for any moment of any show.
- **They light the world, not only the sky.** Houses, statue, terrace and trees all ask the same function (`burstLight`) what the brightest bursts throw on them; the water mirrors them, and the smoke takes their colour. That is what puts them over *this* city.
- **A burst swells.** It takes a fifth of a second to come up (`glowAt`), and the light on the city goes by the same curve, so nothing flashes, however many go off.
- **They leave the board alone.** No shell bursts within thirteen degrees of the middle, and small ones never right behind the statue, where they would look like a thing it wears. A test sends up more than fifteen hundred and looks where each of them bursts.
- **By day they are smoke.** Stars would be pale against a blue sky, so after sunrise every star draws a thread of coloured smoke, and only the player's lines still fire.
- **They are heard at once, though that is wrong.** Across two kilometres of air a burst is heard some seven seconds after it is seen, and nobody would know which clear it belonged to. Everything else about the sound is far away: soft, low and given back by the hills (`firework` and `crackle`, SDK 1.17).

A night that lasts (`hours.ts`): the light of the game is complete at 60 % of a run, or after thirty lines or five minutes in a game without an end. A level whose night is the best of it can count on by itself. `NightClock` goes by the progress of the run, by eighty lines or by a quarter of an hour, whichever is furthest on, and most of that belongs to the night. It knows that a new run has begun when the light of the game falls back.

What one hears (`songs.ts`): `sung`, `held`, `strummed` and `footed` take notes and chords by their names (`F#5:6`, `Bbm/Db:16`) instead of steps of a scale. Two of the three pieces are old ones that leave their scale at every corner, and a tune can be typed off its score this way and read against it again. Copy the file for the next one.

### A whole view worked out in a renderer, and lit live

The Great Wall at Wulonggou, in the mountains of Hebei, on a night in October. Ten Thousand Li is the example for a view as rich as a photograph that still has hours, torches, fires, wind and mist: a real renderer works out the light on it once, one source at a time, and the level mixes the results live. The viewer hangs in the air beside a watchtower and looks along the Wall to where it climbs the next mountain.

The place (`scripts/build-watch.ts`, `watch-land.ts`, `watch-scan.ts`, `watch-shape.ts`):

- **Find out where it is, then ask everybody else.** Two drone scans of the Wall can be had under CC BY, without a word about the exact spot. Their hills, laid over the map of heights, tell where it is (`EARTH` in `place.ts`). From there on nothing had to be invented: the mountains come from Copernicus' map of heights, the line of the Wall and its towers from OpenStreetMap, the stars from a catalogue, and the sun comes up where it does there in October.
- **Take out of a scan what it is good for.** Stones are, bushes are not: a drone sees them as lumps. The builder keeps tower and walls, finds the ground under the lumps (`bareGround`) and plants real models on it, oaks, willows, pines and grass, most of them on shaded sides and in hollows (`woodAt`). Between two points of the map of heights, thirty metres apart, it carves gullies of its own (`carved`).
- **Go on where the scan ends.** Pieces of the scanned Wall are laid along the line of the open map (`Track`), up to the summit four and a half kilometres away, with a tower wherever the map has one.

The light (`scripts/bake_watch.py`, `wall.ts`):

- **One light at a time.** Blender draws the same view nine times, each time with a single light: the open sky, the glow before sunrise, the moon, three heights of the sun, the signal fires, the torches, the lamps in the windows. The level adds them up, each as strong and of such a colour as the hour has it. So one set of pictures is midnight and dawn and morning and everything between them, with soft shadows and light that goes from stone to stone, for a handful of texture reads.
- **Divide by the colour of things.** What is kept is not the picture but how much light arrives at every point; what stands there is a picture of its own. Only so can the lights be mixed, and a red leaf is still red in the moonlight.
- **Keep roots, and keep them apart.** Light is stored as its square root, because the eye wants the finest steps in the dark. Three lights share one picture and have nothing to do with each other, so it is saved without the tricks codecs play with colours (`nearLossless` WebP): they would mix the moon into the sky.
- **Keep the distance of every point as well** (thirteen bits of its logarithm). Haze and mist need it, and gusts and signals that run *along* the Wall; a leaf, a flame or a cloud of smoke knows by it whether it is before the tower or behind it (`shows`); and when the camera sways, the tower moves before the mountains (`shifted`). That search has a map of its own, in which a crown full of holes is one solid thing (`solid` in `watch-shape.ts`): with the true distances, a leaf beside the sky beside a leaf, it tore a tree to stripes.
- **What is leaf moves in the wind.** A channel says how much of a point is leaves or grass. Only there the place at which the pictures are read wanders, by a few centimetres of the real thing, so less and less of the picture the farther away it is. Walls stay still.
- **Look at the scan's own colours.** The camera's white balance had left a violet cast on pale stone, which nobody noticed in moonlight and everybody would in the morning. `plainStone` gives such a point the green it lacks and leaves strong colours alone.
- **Draw it rough first.** `--rough` takes a minute and a half for everything, a quarter as wide and with fewer rays, and the level was built and lit with those pictures. The full size takes some forty minutes on the graphics card. When something small changes afterwards, `mend` draws only that piece of the picture again and puts it in.
- **A flame needs something to burn in.** Torches that were only light and flame hung in the air over a ruined parapet. Now each of the near ones burns in an iron basket, a real model, that is lit by its own fire.

The mist (`valleyMist` in `nodes.ts`): **from a ridge, a sea of mist is seen from the side.** As a flat surface with a pattern on it, it was a lake. Now it is drawn as what one sees: rank behind rank of billows, each bright at its crest and in its own shade below, and a thin haze that climbs the slopes behind the last of them. Seventeen ranks at the high setting, eight at the low one. Three things gave the lake away again: the edges of hills that lie *under* the mist, which cut off the ranks behind them (`sunk`: what lies under it does not count), the outline of a tower that stands in it before a slope (the mist takes both for one distance), and the level line on the far shore (there the haze is as bright as the billows, thins out over some tens of metres and creeps up the folds in tongues).

The signals (`signals.ts`, `beacons.ts`):

- **A real rule can be the rule of a game.** An order of the year 1466 laid down what a watchtower had to show: one fire and one gun for up to a hundred or so of the enemy, two for five hundred, three for more than a thousand, four for more than five thousand, five for more than ten thousand. Here the lines are counted that way: a fire and a gun for each of them, five for an empty field. Then the next tower answers, and the next, to the horizon.
- **Let a thing run evenly through the picture, not over the ground.** The farther away the towers are, the closer together they stand in the picture. At a steady speed all the near ones would answer at once, and then the light would crawl over the last ridge. So it takes the same time for each step of the logarithm of the distance (`answersAfter`).
- **The fire lights its tower.** Flames alone look pasted on. The light of the fires was worked out with all of them burning, and the shader shows as much of it on each tower as that tower's fires give just now (`signalLight`).
- **By night a flame is light, by day it is a thing.** In the dark it is simply added to the picture. Added to a blue sky it turns pink, so by day it covers what is behind it where it is thick, and the smoke does the telling.
- **What is brighter than white keeps its colour.** Stone beside a fire gets more light than a screen can show, and the tone curve would bleach it. `wall.ts` holds such a point back as a whole, red, green and blue by the same share. The light itself has a limit before it meets the stone (`upTo`): held back only afterwards, a wall beside a torch was one flat orange, without joints or grain.

What one hears (`songs.ts`): `rolled` is a string of a pipa struck again and again with five fingers, `swept` a hand that runs over a zither, `broken` a chord taken string by string; the rest is as in Open Arms. How an instrument is played tells which one it is, more than its sound does.

### A castle by moonlight

The keep of Tsuruga Castle in Aizu, over the cherry trees of its garden, from a quarter past four on a night of full moon to the morning after it. Crane Castle is the second level made the way of Ten Thousand Li above, and the first with a person in it: a guard who stands by his fire.

The place (`scripts/build-crane.ts`, with `scripts/baked-view.ts` and `scripts/bake_view.py`, which hold everything that is the same for every painted view: use these two for the next one):

- **Choose the place for the eye before anything is painted.** What one sees is a composition: a dark roof at the left as a frame, the keep at the right as the subject, sky between them for the moon, and something small and lit close by. Dozens of tiny pictures of the scan from other places and heights cost nothing (`scene` and a rough `paint`); the full size takes a quarter of an hour on the graphics card.
- **Let the calendar set the stage.** Blossom, a full moon low over the gallery and a sun that comes up an hour later: on the night of 12 to 13 April 2025 there was all of it. `MOON_PATH` says where the moon stood over Aizu, hour by hour, and Spica stands beside it because it did.
- **Two pictures, one before the other.** When the view sways, a roof ten metres away moves a hand's breadth against the castle, and something must be behind it. So the garden is painted whole, without the roof, and roof, wall and guard once more by themselves, with their own edges. Each keeps its distances, and moves by them (`shifted`).
- **A place may be larger than life.** Near things lay between the eye and the blocks. `SCALE = 2` sets the whole place up twice as large round the eye: the picture stays the same to the last point, but now everything in it stands behind the board, and it sways half as much.
- **Mend the picture, not the model.** A scan has a crack here and a stain there. `SEAMS` in the builder names them as lines on the finished picture, and `mended` fills them up from what is beside them, in the colours, in every light and in the distances alike.

Ninja ran over the roof at first, one for every cleared line; the owner had them taken out on 2026-12-31. How a single scan of a standing man became a crowd that runs and leaps is in commit `ce8dfad` (`scripts/build-shinobi.ts`, `raid.ts`). What answers a line now is the light in the lanterns (`air.ts`).

A flame that belongs somewhere (`fire.ts`): the basket's iron bars are in the painted picture, with their distance, so the flame can burn *behind* the front ones (`shows`), and the guard, the grass and the blossom are lit by exactly as much as it burns (`watch.ts`: one number for flame, light and sparks). A landing makes it leap up within a tenth of a second and sink back over one.

### A lake that mirrors what is painted, and a sky that folds

Crater Lake in Oregon from half a kilometre over the water, from a quarter to six on 28 October 2023, when the full moon went down behind its western rim, to half past nine. Folded Sky is the example for a wide, real country without a single model of our own in it: `scripts/build-crater.ts` puts it together from the surveys of the United States and of Oregon, and Blender works out the light on it as for the three levels above.

The place (`scripts/build-crater.ts`, `scripts/crater-shape.ts`):

- **Surveys know the trees.** A map of the heights of the ground and one of what stands on it, both a point to each metre: where a point of the second is higher than all round it, a tree has its top (`tops`). 116,977 of them stand where they stand there, as tall as they are, and that is why the slopes look like photographs.
- **A photograph from above has a sun in it.** It lay on the slopes that face south-east, and at dawn it must not. `litBy` finds out how much brighter those are than the others, all squares together, and `evened` divides it out.
- **Fetch only what shows.** 55 squares of 500 m out of the whole crater can be seen from the eye; `squares` walks along every line of sight to find them.

The lake (`shore.ts`):

- **Where the picture shows no land under the horizon, there is water.** Land and lake are one sheet and one shader: no edge between two things can ever show, and the shoreline is the real one.
- **What a lake mirrors is a view of its own.** It is drawn from the eye's image, as deep under the water as the eye is over it: one sees the undersides of slopes there that the eye itself never sees. In that picture a flat lake shows exactly what lies in the direction of the mirrored look; a wave moves the look, but the less the nearer the shore is to the wave (`free`).
- **Half a kilometre up one sees no waves, one sees wind.** Patches of it (`ruffled`) mix the image from top to bottom and throw back a sky from higher up; between them the lake is a mirror. What is smaller than a point of the screen is left out by how much water lies in that point (`pixel`), or it would flicker.
- **The way of the moon on the water** is worked out from how steep a wave must be to throw the moon at the eye, so it lies where it should, gets longer as the moon sinks and wider where the wind blows; tiny waves that flash in it make it glitter.
- **A landing is a breath of wind** that falls on the water at the board's foot and runs out over the lake as a few swells: one sees it by what they do to the image.

The sky (`folds.ts`):

- **One pattern, two states.** The sheet of cloud lies in pleats that run together at the horizon; how far along a pleat one is, is one number (`phase`). As the wind left them they sweep in long curves and are soft; folded by a QUAD the curves draw straight, a zigzag comes in and every pleat gets two hard sides. Because only that number changes, the sky folds before one's eyes instead of being cross-faded.
- **Shade must be shade.** The dark sides of the paper were as blue as the sky at first and looked like holes. They are the paper's own colour, only darker.
- **The lake calls the same function** (`foldedSky`), so whatever the sky does happens in the water as well, without a line of code.

The cranes (`flights.ts`, `cranes.ts`): a scan of a folded crane whose wings turn about the edge of its body, stiff as paper. A way is worked out from the time alone, and a test flies two hundred of them past the board: none may ever come before it or behind it, as the eye sees it. They sweep out to the side and come back, because from behind a crane is only a pair of wings.

### A world without air, and a sun that only looks over the edge

The crater Amundsen near the Moon's south pole, from two kilometres over its floor, for nine days from noon on 25 June 2025. The Earth was full there that day, and the sun stood behind the viewer under the horizon; it goes round once a month and never climbs, so it finds one peak after the other. Earthlight is the example for land whose light is worked out live from real heights, for thousands of flying grains, and for a level with nothing in it but a place.

The place (`scripts/build-moon.ts`, `scripts/moon-ground.ts`, `place.ts`):

- **Keep how far the sun has to rise, not whether it shines.** For every point of the picture and for fifteen hours the builder looks along the ground towards the sun and keeps by how many degrees it stands over or under what hides it. Between two hours those degrees can be mixed, and an edge of shadow *travels* over the land; two pictures of light and shade would only fade into each other. The same number says how near an edge is, and that is where the gold lies. Fifteen hours are five pictures, three to each.
- **A map of heights has mistakes that no slope shows.** For moments the altimeter was wrong by a hundred metres, and against the light every one of them was a white wall on a ridge. `shaved` cuts down whatever is narrower than a hundred metres and stands higher than its surroundings allow; `calmed` takes out the dashes of the tracks.
- **What the map cannot know has been counted.** Craters narrower than about seventy metres are dug by the script, as many of each size as there are on such ground (`crowd`), always the same ones in the same place (`lot`). Without them the near ground was as smooth as a dune.
- **One frame for everything in the sky.** `skyWay` brings a star's place in the catalogue onto the horizon of that crater; sun, Earth and Milky Way go through the same sums, and a test holds them against numbers of JPL. It is also why the Earth stands on its head.
- **Say what is not true.** The Earth is three times as large as it would be, the sun climbs a little higher at the end, dust falls eight times as fast, and there is no air to make the shadow's edge golden. ENVIRONMENTAL_ASSET_REVIEW.md lists it.

What moves (`falls.ts`, `state.ts`, `dust.ts`):

- **No air, no cloud.** Every grain flies its own parabola to the end, and nothing billows. A fountain of dust is a thin wall that grows wider and falls back in one curve; that curve alone says that this is the Moon.
- **Dust tells where the light is.** For every place where it lies the builder knows how high the shadow reaches over it at each hour. A grain in the shader compares its height with that: blue below, golden above, and it needs no shadow map.
- **Far away is only smaller.** The camera sees two kilometres deep, the stones fall seven kilometres away. `CLOSER` draws places and grains at seven hundredths of their distance and size, which looks the same from the eye.
- **A stone never falls behind the board.** Its places are written down by hand, seventeen degrees and more to the side, and handed out in turn, so that no two come down in one place at once.

The music (`songs.ts`) is made of the place too: a voice that comes back after the time light needs to the Earth, a ball that bounces under little weight, a ring of bells as long as a month. A rule one can hear carries a piece further than another melody would, and it can be tested (`music.test.ts`).

### Bombs, and rain that makes a mirror

A city that has no name, seen from 24 metres up in a gutted tower, on the day of the bombs. Broken Skyline is the example for three things: clouds and flames that were simulated, a large light that moves while it shines on painted things, and streets that become wet while one plays.

The place (`scripts/build-skyline.ts`, `scripts/bake_skyline.py`, `place.ts`) is a painted view as in "A whole view worked out in a renderer" above; `paintedView` of the SDK now holds what every such level copied. What is new:

- **Draw a light that rises from several heights.** A ball of fire climbs twelve degrees in ten seconds, and the shadows of a whole street turn with it. `BOMBS.heights` are three places on that way, on either side of the board; `heightsOf` says how much of each there is at the moment. Shadows then seem to travel, though nothing moves but three numbers. They are kept at half the size: a lamp as wide as a hill throws no sharp shadow.
- **Count the light of a bomb where it falls, and nearly nowhere else.** At first a bomb lit the sky, the haze and the clouds as strongly as the walls, and all of the picture turned yellow. A hundredth of its light goes to the sky (`air.ts`, `add`), half of it to the clouds, and the ruins stay dark against it.
- **What burns has a colour, not a brightness.** In the formula for hot gas blue rises fastest, so a flame that got brighter turned blue. `heat` lets the colour end at white and only the brightness go on.
- **A red sun replaces the sky, it is not added to it.** Red light on a bright haze is a pale pink coin. The disc is mixed in instead (`sky.ts`).

The simulated things (`scripts/fluid.ts`, `flipbook` of the SDK):

- `node scripts/fluid.ts great|other|column|flames` solves the motion of hot gas on the graphics card, in the browser, and lights every picture of it as it goes: how it glows from inside, what comes from a light at the side, from the sky and from the ground, how much one sees through it, and where each point goes until the next picture. That last one is the secret: 48 pictures make a film of a minute and a half, because `flipbook` carries every point along its own way instead of fading.
- Sheets of small, quick runs come first: what a cloud becomes depends on how hot, how large and how restless it starts, and none of it can be told beforehand.
- **Smoke that leans looks like a beam of light.** Columns have to be dense, black and nearly upright, with their own folds; and smoke must not be cut out by what is hazy itself (`NEAR` in `fires.ts`).

The rain (`hours.ts`, `weather.ts`, `city.ts`):

- **This day is told in minutes, not in parts of a run.** `DoomClock` counts seconds: two minutes of fire and sun, then drops, then everything is wet, and the sun goes down in it. A player who is quick through a short run sees it hurry, never jump. `view-world.ts` still shows any part of it (`hours --hours 0.24,0.4,0.66`).
- **Wet ground is drawn a second time, as a mirror only** (`mirrored` in the builder's job): what the street and the water in the craters send back of each light. The level adds as much of it as there is water, lets wind and drops stir the place it reads, and darkens the stone beneath.
- **Say where the water gathers.** Streets dip a hand's breadth here and there; in which order they fill is one map, made from the real heights of the painted ground, and craters have a surface of their own in them. The first map was made from the distance *along the line of sight* while the picture keeps the distance *straight ahead*: no puddle near the viewer, all of them behind the board.
- **Water under a grey sky is black** unless it mirrors the clouds. `cloudsOver` is a rough drawing of them, enough for something that trembles.

Two decks of cloud are real clouds as well, drawn by Blender with each light by itself. They drift with the wind, and since light and shadow would drift with them, they take it up again in two turns that fade into each other (`deckTowards`).

What keeps it bearable: a bomb swells for more than a second and there is no flash in it, lightning never strikes more than three times in a second, and with "Reduce motion" or limited flashes both become one slow swell (`skyline.test.ts` holds all of it). No cloud stands behind the board, and small ones never behind the roof at the right, where nobody would see them.

### Water that knows the stones, and animals with ways of their own

A stream has found the gate of a Maya city, runs over the carved wall below it and falls into a pool; the viewer hangs low over the water, from the evening of 20 December 2012, when the calendar of the Maya came round to 13.0.0.0.0, to the next afternoon. The Lost Kingdom is painted by Blender like the two before it (`scripts/build-kingdom.ts`, on `scripts/baked-view.ts` and `scripts/bake_view.py`). New in it are the water, the light in the mist, and the animals.

The place:

- **Real things may meet, if one says so.** The arch of Labná, the frieze of Xunantunich, the painted temple Rosalila, stela A and altar Q of Copán never stood together. `place.ts` says so, and so do the licences.
- **A scan brings the light of its own day, or of its museum.** Rosalila was photographed under the lamps of a hall. `evened` in the builder divides that light out before the new one falls on it.
- **Look for what is there.** From the viewer the gate stands in the east-south-east, and on that morning Venus rose there, and the sun an hour and a half later. So the run waits in both moments (`WAY` in `hours.ts`), and a test holds that they stand in the opening.
- **Mist has the colour of where one looks.** One colour of mist makes a morning brown. Towards the sun it is full of light, away from it it keeps the cool of the shade (`mistIn` in `nodes.ts`).

The pool (`waves.ts`, `pool.ts`):

- **The picture of the place has no water in it.** `far` shows the bed of the pool, dry. The water lies over it as a surface of its own: the look is bent where it goes in (`refract`), meets the real bed at its real depth, and loses red on the way (`ABSORBS`). What the pool mirrors is a third picture, drawn from the eye's own reflection under the water, so that the gate stands on its head as it should and not as a copy of what one sees.
- **The waves are worked out, not drawn.** Every point of a small picture is four centimetres of water that knows how high it stands and how fast it rises, and is pulled by its neighbours. Two such pictures take turns. A map of the pool tells them where stones are (the step `pool` looks down on the scans), and rings run off them. A step must not be longer than a wave needs from one cell to the next, or the pool blows up: `LONGEST_STEP`, and a test.
- **Everything is felt in the same water**: the fall, a piece that lands (under its own column), four lines at once, a kingfisher that dives. They are all one list of touches (`swell.ts`). A touch begins as a ring that already runs outwards: a crest between two hollows, and with it the speed that belongs to it. A push in the middle spent itself on the spot: a mess under the board, and nothing to be seen two metres on.
- **The sun is gathered by the same waves**: where the surface is hollow it spreads the light, where it bulges it draws it into lines. Cells are too coarse for the finest lines; those are noise on top. The real waves gather it twice as strongly as they would outdoors: otherwise a ring is lost among all the other lines by day.
- **Judge it at its real speed.** Waves go on by at most three small steps in one drawn picture, so an ordinary strip shows them in slow motion: `view-world.ts … lock --smooth` draws every sixtieth of a second.
- **A steep wave must not break the picture.** However hard something strikes, the lean that bends the look has a soft limit. Without it a QUAD turned the water under the board into noise.

The fall (`fall.ts`, the step `fall`):

- **Let drops find the way once, and send all water after them.** The builder lets 640 drops fall over the triangles of the scans: they strike, spring off, glide, come together in the joints and fall again. Their ways are one small picture. Strips, drops and spray look up where they are in it, in the vertex shader; there is no water in a place where water could not be.
- **A scan is a skin.** Water ran down behind the carved wall, inside it. A lid along its upper edge keeps it out (`lidded`).

The animals (`fliers.ts`, `flock.ts`, `flips.ts`, `ways.ts`, `jaguar.ts`):

- **An animal that flies past needs no skeleton.** Its clip is cut into some moments, and the places of all its points go into a picture (`flips.ts`); the vertex shader reads two moments and mixes them. Fifteen bats cost as much as one.
- **A way is a row of places, each with its second** (`flight.ts`). Where the animal looks and how far it leans is worked out of the way itself: a bird is turned by its wings alone, so it leans as far as the turn asks for.
- **Tests fly every way in small steps** (`kingdom.test.ts`): nobody is ever between the viewer and the board, all come out of the dark behind the gate or from outside the picture and leave it again, they pass through the opening and not through its stones, and go no faster than such animals do.
- **Fly them where one looks.** At twenty metres a quetzal was a speck; at twelve, close behind the board, its train of feathers is the picture of a QUAD.
- **What stays in view must have something to do.** The jaguar stands and breathes, stretches, washes a paw: one long clip with two needles, one of which takes over from the other (`rest.ts`). Its neck is turned after the clip has been set, towards the board when lines go, to the gate at a QUAD, and after whatever flies (`air.watched`). Its shadow is no picture either: a dark plane on the painted stone knows nineteen rods along the animal's bones and works out how much of the sky and of the sun they hide.
- **They belong there.** Quetzals over the temple of a king whose name means Great Sun, Green Quetzal Macaw; a jaguar on the altar beside which the bones of big cats were found; the belted kingfisher, which spends its winters in Central America.

### A wood against the light, and what lives in it

An old oak wood in the mist, with a stag and his hinds in a glade. What makes it one is that everything stands *against* the light: the moon, and after it the sun, comes through the crowns behind the glade, so trunks and animals are dark, the mist is bright, and an edge of light runs round whatever lives there. Enchanted Wilderness is the example.

1. **`place.ts`** has everything in metres from the place on the ground under the viewer's eye: the light, the glade, the rounds the animals go, every trunk, the stump, the fallen trunk. Builder, shaders and tests read it. Nothing in it imports the SDK, so `scripts/build-wilderness.ts` can.
2. **`canopy.ts`** is the roof of leaves as a map (512 points a side). A ray of the moon is known by the spot on the ground it would fall on, and the map says how open the leaves over that ray are. `over(p, …, high)` opens them for something that stands `high` metres over the ground, along the whole way the light goes past it. So the stag is lit from hoof to antler wherever the light stands, and the shafts lean over as it moves.
3. **`air.ts`** is the one air of all layers. `lightAt(g, place)` is the whole of the direct light: the hour, the leaves, and the shadows of thirty trunks (a second small map, drawn again when the light has gone a quarter of a degree). Ground, bark, ferns, fur and mist all ask this one function, so a beam in the mist ends exactly on the leaves it lights.
4. **The mist is worked out properly**, along every line of sight: how much light the air before a place scatters towards the eye, how much of the mushrooms' glow, and how much of the place is left. That is far too dear for every point of the screen, but mist is soft: it goes into a table of 208 by 100 directions and 32 distances, thirty times a second, and whatever is drawn looks up the air in front of itself (`inMist`).
5. **`scripts/build-wilderness.ts`** makes models and pictures out of fifteen scans; its header says what comes out of which.

What stands there:

- **A trunk out of a scan, as high as you need it** (`scripts/trunk-shape.ts`). A scan of a tree ends where the photographer's arm did. Laid flat like the label of a bottle, it is a picture of its bark, which way the bark faces, and how far it stands out. From that, trunks are made in four finenesses, twelve metres high.
- **Leaves let the light through** (`thin` of `woodLit`). A fern between you and the sun is not dark but the brightest green in the picture. It is this, more than any colour, that makes leaves look alive.
- **The wood behind** is 150 pictures of four whole oaks (`scripts/tree-cards.ts`, as in The Veil), drawn from the back to the front and lit as the models are. Their second picture also says how much of a point is leaf, because leaves shine through and wood does not.

What lives there:

- **Fur** (`fur.ts`). A coat is the skin of the animal eleven times over itself (four at the low setting): each layer lies a little further out, and in each only the hairs are left that reach so far. `Coat` says by the place on the body how long the hair is and which way it is combed, so a stag has his mane. Seen against the light the outer layers catch it, and that soft bright edge is what a real deer has at the rim of a wood. Work the way outwards out of the whole animal (`layered` joins the corners that its picture splits), or the coat parts along every seam.
- **They live by themselves** (`beasts.ts`). Each grazes, looks up, stands and goes on a few steps, one at a time, and keeps its distance on the round. It is a class of plain numbers, so a test can live an hour with the herd in a moment and look whether anybody ever walks through anybody else. A clear is something they *hear*: heads go up and ears turn, unless they are used to it by now; a hard drop only now and then.
- **Mind the antlers.** They reach nearly two metres ahead of a stag that grazes. The test of the distances counts with them, and it found what no picture had shown: he once put them through the hind that lies in the glade.
- **Test the light too.** Another test asks `canopy.ts` and the trunks whether everybody who can be seen when a run begins is lit, at every hour. It found that the stag stood in the shadow of a tree for most of the night.

What answers the game:

- **Mushrooms that glow** (`foxfire.ts`): real ones do, the moonlight mushroom of Japan, *Omphalotus japonicus*. The builder seats them on the bark it finds in the models, where the viewer sees it, large ones in the middle, none through another. **Run `node scripts/build-wilderness.ts fungi` again whenever `place.ts` moves the stump or the fallen trunk.** They light what is round them (`foxAt`), the mist as well.
- **Threads in the ground** (`threads.ts`). A mushroom is only the fruit of a web that runs through the whole floor. From under the board fine threads run to every place where mushrooms grow; a landing sends light along them from its own column, and the mushrooms flare when it arrives. Hold such lines thin and dim near the board, and never let one close to a ring (`ASIDE`): it looks like a sign and not like something that has grown.
- **Dim the ground and the mist behind the board over the same angles.** They were dimmed over different ones at first, and a dark band stood along the horizon.

### A web in the dew, through a lens held close

A place no larger than a hand, as a lens sees it that is held close: one thing is sharp, and whatever stands before or behind it is spread into soft shapes and discs of light. The Web is the example: a wasp spider sits beside the board in a web that fills the view, among thistles and grasses. Dew grows on every thread through the night, until the sun shines through all of it.

1. **`place.ts`** says what stands where, in units of the game's world (a centimetre of the meadow is 1.8 of them, `CM`), and what the lens does: it is sharp at `LENS.focus` from the eye, and what is `away` is spread over `spread(away)`. The web has a plane of its own: `worldOf` and `webOf` go there and back, `behind` is the place of the web one sees behind a place of the board.
2. **`scripts/build-web.ts`** makes three things out of seven scans. `spider`: the animal, with joints in her legs. `thistle`: the one plant that stands in focus, with a third of its triangles. `meadow`: all plants as pictures (`scripts/tree-cards.ts`, as in the wood of The Veil) that are out of focus already, at three strengths: a little behind the web, further off, far away.
3. **`orb.ts`** builds the web as its spider does: a frame, 38 radii, one sticky thread in 35 turns, and where the dew hangs on them. Pure numbers, so that a test can check them and a foot can look for a thread. `silk.ts` draws all threads in one call and all drops in another.
4. **`dew.ts`** draws a drop: sharp it is a small lens itself, out of focus an even disc.

- **Blur beforehand, not in every frame.** Blurring the finished picture costs every one of its points and smears what is sharp over its own edge. But a plant that stands still is always blurred alike: the builder spreads each of its points over the disc of the lens, weighed with how much of it the plant covers, and the further off it is, the smaller its picture may be.
- **Thinner than a point of the screen** is drawn one point wide and so much fainter (`half` and `cover` in `silk.ts`, `wide` and `thin` in `dew.ts`). A thread never breaks into pieces and a small drop does not flicker.
- **Silk is dark but for one place.** A glass thread shines only where it lies across the way from the light to the eye (`glint` in `silk.ts`). That alone draws the arcs of light in a web, and lets them wander when it swings.
- **A drop is a lens** (`dropOf` in `air.ts`): it bends the line of sight as water does and asks the level's own sky what is there. So the whole meadow stands upside down in every drop, with the moon or the sun as a spark, at every hour, without a picture.
- **One movement, two places.** `swing.ts` says how the web swings, in numbers for the spider's feet; `swung` in `air.ts` says the same in the shader for threads and drops. Change both. Whatever touches the web (`pluck`) sends a wave out along its threads, six of them at once at most; she feels a landing when its wave comes to her.
- **Joints for a scan** (`scripts/spider-rig.ts`): the tips of the legs are what lies furthest from the head *along the skin*; rings of equal distance from a tip give the middle line of its leg; the joints are where that line is best broken into straight pieces. No hand work, and a test reads the finished model.
- **Colours into the corners.** The pictures of such scans are cut into tens of thousands of scraps, and a simplified model shows a seam at each of them. A scan has a corner for every point one sees of it, so `build-web.ts` writes the colours into the corners (`_TINT`) and the model needs no picture at all.
- **Eight feet on threads** (`gait.ts`): they go four and four, each looks for a thread near the place where it should stand (`foothold`), and steps ahead of a turn. She turns slowly, one radian a second: faster, and a hind leg goes through her abdomen. A test measures that gap. Look at a walk from close by before you believe it: `view-world.ts the-web close --at … --target … --fov 17 --stack 9`.
- **A light behind the score** has to be calmed, or the numbers cannot be read (`CALM` in `air.ts`): straight ahead everything keeps about half its light, and to the left it only gets the rest back between 9 and 29 degrees. That way must be wide: over eleven degrees one saw its edge.

### Built-in line-clear recipes

`effects.lineClear.effect` names a recipe from `src/rendering/fx/lineClearEffects.ts`. `effects.lineClear.params` overrides any recipe field: `shape`, `perCell`, `speed`, `motion`, `spread`, `gravity`, `drag`, `life`, `size`, `color` (`piece`, `accent`, `white`, `mix`, `highlight`), `brightness`, `swirl`, `streak`, `wave`, `secondary`. Particle shapes are `soft`, `spark`, `shard`, `petal`, `bubble`, `square`, `ring` and `star`. An effect of your own has to be right in every well, not only in one of ten squares: `ctx.cols` and the places `ctx.cellToWorld` gives (section 3, SDK 1.19). `src/rendering/fx/worldClears.test.ts` tries it in all of them.

| Recipe | Shape and motion | Notes |
|---|---|---|
| `prismBurst` | shard, radial | The base recipe (default effect). |
| `tideSpray` | soft, sweep | Secondary rising bubbles. |
| `igniteQuench` | spark, up | Secondary slow rising smoke in the accent colour. |
| `supernova` | star, implode | Pulls in, then bursts. |
| `petalShatter` | petal, radial | Strong swirl. |
| `glitchSlice` | square, sweep | Short-lived, no gravity. |
| `bubbleAscent` | bubble, rise | No row streak. |
| `crumbleDust` | soft, down | Secondary falling shards. |
| `frostShatter` | shard, radial | Secondary rising stars. |
| `bloomSeeds` | petal, up | Secondary floating seeds. |
| `fadeToLight` | soft, rise | White, gentle. |
| `frostWave` | shard, radial | Board-wide wave on multi-line clears; secondary stars. |
| `sandSpiral` | soft, spiral | Board-wide wave; secondary sand blown out into the world. |

### Built-in transitions

From `src/rendering/fx/transitions.ts`. Every transition except `warp` accepts `params.colors` (an array of `#rrggbb`) to replace its default colours, which mix fixed colours with the stage palette.

| Transition | Description |
|---|---|
| `warp` | Light streaks rush past toward the viewer (default; adds an accent shockwave). |
| `sand` | Golden sand and dust sweep in on the wind. |
| `frost` | Ice crystals grow around the playfield, then snow drifts across. |
| `stars` | Stars expand into view from the depths. |
| `petals` | Blossom petals drift in on a breeze. |
| `leaves` | Leaves and glowing spores swirl past. |
| `bubbles` | Bubbles rise and rippling light reveals the deep. |
| `aurora` | Ribbons of aurora light flow across the sky. |
| `embers` | Embers and ash rise from below. |
| `digital` | Neon pixels and rain streak across the city. |
| `mist` | Soft mist rolls through and clears. |

## 10. Step 7: unlocking and the Voyage campaign

**Nothing is locked.** Since 2026-12-22 every world and every Voyage area is open from the first launch, at the owner's request: the unlock gate (`src/stages/progression.ts`), its hints and the "unlock all" setting are gone. A manifest's `unlock` rule (`always`, `voyageLeg`, `stageCompleted`, `score`) is still accepted by the schema, so existing manifests stay valid, but nothing reads it; new worlds can leave it out. Voyage still records which legs and areas have been completed and each area's best score.

The Voyage is `content/campaigns/voyage.json`: four areas of three legs. Each leg is `{ "stage", "lines", "level" }` at Standard difficulty, and `difficulties.relaxed` / `standard` / `intense` scale lines (`linesScale`) and shift the speed level (`levelOffset`). A stage id is also its leg id and may appear only once. Every leg must name an available stage. If one does not, `getCampaign` returns no campaign, and the Voyage screen shows "The Voyage campaign could not be loaded: …" with the errors instead of the areas. Folded Sky is not part of the campaign. To add a world to Voyage, add a leg:

```json
{ "stage": "folded-sky", "lines": 14, "level": 7 }
```

## 11. Step 8: licence metadata

Record the origin of every file in the stage folder in `assets.json`. The first Folded Sky's:

```json
{
  "files": [
    { "path": "stage.ts", "license": "Original work for this project", "author": "This project", "source": "authored", "purpose": "SDK module: paper cranes, fold-into-cranes clear, paper-fold transition" },
    { "path": "music/main.ts", "license": "Original work for this project", "author": "This project", "source": "authored", "purpose": "Paper Wind composition" },
    { "path": "previews/thumb.jpg", "license": "Original work for this project", "author": "This project", "source": "generated by npm run content:thumbnails", "purpose": "world artwork" }
  ]
}
```

No code reads `assets.json`. The enforced inventory is `ASSET_LICENSES.md`: `src/stages/assetLicenses.test.ts` fails when a `.glb`, `.png`, `.webp`, `.jpg`, `.ogg`, `.opus`, `.wav` or `.mp3` file under `content/` is not listed there by its repo-relative path. Add a row for each new file.

## 12. Step 9: thumbnail and screenshots

```
npm run content:thumbnails -- --stages folded-sky
npm run content:shots -- --stages folded-sky
```

Both scripts drive Google Chrome (Playwright, `channel: 'chrome'`, WebGPU and the real GPU) against the test build on `http://localhost:4174`. If nothing answers on that port, they start `vite preview --mode test` themselves. If `dist-test/index.html` does not exist they run `npm run build:test` first. An existing `dist-test` is reused as it is, so run `npm run build:test` after changing content.

- `content:thumbnails` (`scripts/thumbnails.ts`) photographs each stage without UI and writes `previews/thumb.jpg` (960×540, the card) and `previews/backdrop.jpg` (2560×1080, the picture behind the menus and the loading screen), both of the same second. If `thumbnail` is not already `previews/thumb.jpg`, it sets it and rewrites `stage.json` with two-space indentation. Without `--stages a,b` it renders every stage.
  - **The pictures must look like the game.** A world is taken as it is 60 % into a run, when the night the run began with has just gone, after 30 seconds of its own time. **Take them again whenever a world's look changes:** they are all a player sees of it until its game starts, and no test notices that they are out of date. `--out <dir>` puts the pictures into a folder and leaves the world alone, to compare them with the ones it has.
  - Some worlds need another moment: a herd in the frame, dusk, a bolt of lightning, or `progress: 0` for a world that keeps a dark space behind the board during a run and closes it in the menus. The script's `MOMENTS` table gives it to them (`progress`, `settle`, and an `event` set off just before the picture: a layer called in as `living.json` would, `{ layer, action, params, before }`, or a call to the world's test handle). To look for one, `--stages <id> --moments 20,30,40 --out <dir>` photographs those seconds into a folder and leaves the world alone.
  - The script runs the world without sound (music calls creatures in), moves its clock itself and seeds its chance, so a second of a world looks the same every time and nobody waits for it in real time.
- `content:shots` (`scripts/stage-shots.ts`) writes acceptance captures to `docs/acceptance/<id>/`: `world-<W>x<H>.jpg` and `world-<W>x<H>-b.jpg` four seconds later (no UI), then `play-<W>x<H>.jpg` and `play-<W>x<H>-b.jpg` from a Zen (Still) game driven by the built-in AI. Options: `--out <dir>`, `--settle <s>` (default 5), `--sizes 2560x1080,1920x1080` (default `2560x1080`) and `--world-only`.

`node scripts/transition-shots.ts --from <stage> --to <stage>` captures a themed entrance mid-crossfade.

## 13. Step 10: validation

```
npm run content:validate
```

This runs `vitest run src/stages/content.test.ts`. `npm run build` runs it first through `prebuild`. The test checks that:

- at least one stage is discovered, and every stage validates with no errors;
- every line-clear effect is built in, or the stage has a module;
- every layer that uses a built-in component has params that parse against that component's schema;
- every shared reactivity profile matches the profile schema;
- the Voyage campaign is valid and every leg names an available stage;
- with `GAME_RELEASE=1`, no stage is marked `placeholder`.

The full suite (`npm test`) also runs `src/stages/assetLicenses.test.ts`.

`npm run content:validate` also rejects unknown transition, ambience preset, SFX preset and sound material names for shipped stages. What it does not check: `creatureHerd` `model` and `rig` paths (only a layer's `params.src` is checked); layers provided by stage modules; and file-track stems. Check these in game, and watch the console for `[stage <id>]` and `[audio]` warnings.

### When a stage is unavailable

`validateManifest` (`src/stages/validate.ts`) and `discoverStages` mark a stage unavailable, with one message per problem, when:

| Condition | Message (abridged) |
|---|---|
| the manifest fails the schema | `<path>: <zod message>` |
| `id` differs from the folder name | `id "…" must match its folder name "…"` |
| `requires.sdk` does not match `SDK_VERSION` | `needs Content SDK …, this build provides 1.2.0` |
| `module` file missing | `module "…" not found` |
| unknown layer type and no `module` | `unknown environment component "…" (no stage module registers it)` |
| a layer's `params.src` file missing | `layer "…": asset "…" not found` |
| a track's `src` or `meta` missing | `music track "…": "…" not found` |
| unknown reactivity profile, or a profile scope naming a missing layer id | `reactivity profile "…" not found …`, `… no layer with id "…"` |
| an event call-in or section state naming a missing layer id, or an unknown trigger | `event "…": no layer with id "…"`, `section state "…": no layer with id "…"`, `events.0.on: unknown trigger …` |
| `defaultTrack` is not one of the tracks | `defaultTrack "…" is not one of the tracks` |
| an `sfx.overrides` file missing | `sfx override "…": "…" not found` |
| two stages share an id | `duplicate stage id "…"` |
| pack stage without a valid `pack.json`, or the pack's `engine` range does not match engine `1.0.0` | `content pack has no pack.json`, `pack requires engine …` |

A missing thumbnail and `placeholder: true` only produce warnings.

Unavailable stages stand at the end of world selection, greyed out, with the reason, and can't be chosen; the Music Room leaves them out. Settings → Developer → Content lists every discovered stage with its folder, its errors and warnings, and a summary such as "13 stages found, 12 available, 1 unavailable". The console also logs `[stages] "<id>" unavailable: <errors>`. If an unavailable stage is a Voyage leg, the whole campaign is rejected too (section 10).

A stage can also pass validation and still fail to load: its module may target an incompatible SDK or throw. In that case `StageManager.show` returns false, logs `[stages] failed to load "<id>"` and keeps `lastError`, and the game does not crash.

## 14. Content packs

Stages can also ship as a pack: `content/packs/<pack>/pack.json` (`{ "id", "name", "version", "engine" }`, where `engine` is a semver range, default `*`) with stages in `content/packs/<pack>/stages/<id>/`. Pack stages follow the same rules. In addition, an invalid or missing `pack.json`, or an `engine` range that `1.0.0` does not satisfy, makes every stage in the pack unavailable. No pack ships today.

## 15. Checklist for a new world

1. Create `content/stages/<id>/stage.json` with the required fields; `id` equals the folder name.
2. Build the environment from built-in layers; add `terrain` first if anything stands on the ground.
3. Add bindings, or reference shared profiles scoped to your layer ids.
4. Write `music/main.ts` with the composition DSL and list it in `music.tracks`.
5. Choose `ambience`, `sfx.preset` and `sfx.material`.
6. If you need something new, write `stage.ts`, set `module`, and set `requires.sdk` to the SDK version the module needs.
7. Choose `effects.lineClear` and `effects.transition`; optionally add a Voyage leg.
8. Write `assets.json` and add every binary file to `ASSET_LICENSES.md`.
9. Run `npm run content:validate`, then `npm run build:test` and `npm run content:thumbnails -- --stages <id>`.
10. Review `npm run content:shots -- --stages <id>` on a tall stack as well as an empty board.
