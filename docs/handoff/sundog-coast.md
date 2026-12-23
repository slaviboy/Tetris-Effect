# Handoff: Sundog Coast

`content/stages/sundog-coast/`, order 16, blocks glacier blue (`#4fb4ff`), track "Three Suns" (142 BPM, three beats to the bar). **Complete and valid, but stopped in its last round of tuning.** On 23 December 2026 at 23:49 all three parts of the check passed (141 tests, types, lint); the last pictures came without an error or a warning (WebGPU). Four things stand between this and finished: a small clear answers too weakly, the whale is too plain by day, several states have never been looked at, and the manifest does not hold the parameters yet.

`stage.json` was written by hand and is the source; there is no generator. What is the same for every world is in [making-a-world.md](making-a-world.md).

## The direction it was given

Antarctica at forty below, dead calm, the air full of diamond dust. **Every dot of this world is one ice plate that flashes only when its angle to the light is right; together they draw, by real optics, the great halo display:** the 22° halo, sundogs left and right of the light, the parhelic circle through them, tangent arcs, a light pillar, and in the best moments the 46° halo and the circumzenithal arc.

- **Geometry.** The light stands low behind the board (2 to 6° up), its disc softened and dimmed by haze so that the playfield stays dark. The 22° halo frames the board just outside its corners and the sundogs stand in open air left and right: the player sits in the eye of the display.
- **Optics** in plain TypeScript, mirrored in TSL from the same constants. A crystal is as bright as the display at its place, times the narrow peaks of its own tumbling: fine and dense near the arcs, a few larger glints near the viewer, sparse sparkle elsewhere.
- **Night:** a moon halo and moondogs in cold blue-white, stars, perhaps a very low, dim aurora. **Through the run** moonlight gives way to sunlight at the same low place: blue, violet, pink, pale gold. **Day:** a low pink-gold sun on the pack ice with blue shadows, the sundogs warm and coloured.
- **Ground:** flat sea ice with sastrugi and pressure ridges; dark leads whose black water mirrors the display; sea smoke that rises from them in dots and leans with the wind; spindrift that streams low over the ice in long shared ribbons. Icebergs, glaciers and animals are models and come later: never build them.
- **Answers.** Lock: a puff of powder snow on that side. Clear: the front lifts diamond dust from the ice, *a rolling wave of glints that hangs and sinks*. QUAD: the full display unfolds over ten seconds, arc after arc; if it helps, a humpback breathes in a lead, a blow of steam in dots. Never a flash.

All of it is built except the models. The wave of a clear is built but cannot be read as one (step 1).

## What the player sees

- **Night.** Blue pack ice cracked into floes. Two black leads run from the near ice to the horizon under the two moondogs, with sea smoke over them and the moonlight coming through it. A ring of fine glints stands round the board and closes over the ice and in the water. Stars with the two Magellanic Clouds, a low green aurora at the edges.
- **Through the run.** The light climbs from 3.2° to 4.6° and turns blue, violet, rose and pale gold (full day at progress 0.6); stars and aurora go. More of the display arrives and stays: the parhelic circle at progress 0.2, the circumzenithal arc at 0.4 (above the flat picture, see "Decisions"), the lateral arcs at 0.6, the 46° ring at 0.8.
- **Day.** Pink and gold light on the snow, blue shadows, an orange band over a bank of frost smoke, bright sundogs on the parhelic circle, colours in the single glints.
- **Lock.** Powder snow leaps up beside the board, on the side of the piece, more of it after a long hard drop.
- **Clear.** The front runs out over the ice: the snow brightens a little, dust rises and hangs 6 to 11 s, smoke and spindrift are pushed up. The first steps of the display light up as well: one line the sundogs, two also the parhelic circle, three also the ring and the pillar.
- **QUAD.** In 9.8 s, one after another: sundogs, parhelic circle, ring, pillar, tangent arcs, lateral arcs, 46° ring, circumzenithal arc. They stand 5 s and fade in 5 to 8 s; the leads mirror them. After 4.5 s the whale comes. A second QUAD inside keeps the display standing and makes it richer.
- **By itself.** Crystals drift through the display in clouds, so it dims and brightens; smoke rises in puffs; a strong gust every 26 to 55 s; the sundogs flare every 48 to 95 s. Every 75 to 150 s a humpback comes up, in the left lead and the next time in the right one: it blows, the breath freezes and falls glittering, its back slides over, its flukes lift clear, streaming, and slip under.
- **Heat and danger.** With `game.heat` the crystals tumble quicker and brighter and the wind rises. In danger the snow drives harder and the glow round the light sinks.

## What is in the folder

| Layer | Type and file | Dots at High | Draw calls |
|---|---|---|---|
| `sky` | `sundogSky`, `sky.ts` | 4,200 stars and 620 in the Magellanic Clouds, night only | 2 (1 by day) |
| `ice` | `sundogIce`, `ice.ts` | a mesh of 90,100 points | 2 (black for the depth, then its light) |
| `display` | `sundogDisplay`, `glints.ts` | 63,000 | 1 |
| `dust` | `sundogDust`, `dust.ts` | 22,500 on the snow, 4,000 in the near air | 1 |
| `sea-smoke` | `sundogSmoke`, `smoke.ts` | 24,000 | 1 |
| `spindrift` | `sundogSpindrift`, `spindrift.ts` | 26,000 | 1 |
| `powder` | `sundogPuffs`, `puffs.ts` | 2,700 | 1 |
| `whale` | `sundogWhale`, `whale.ts` | 9,000 skin, 2,600 breath, 500 drips, 800 ripples, only while it is there | 2 |

Together 159,920 dots and 11 draw calls at night with the whale. The viewer counted 39 draw calls and 895,511 triangles for the whole scene with the board, and 1.3 to 1.5 ms a frame.

Shared modules:

- `optics.ts`: angles, arcs, colours, one crystal's ray (`trace`), the lens, the quiet middle (`openness`). `opticsNodes.ts`: the same for the shaders.
- `crystals.ts`: grows the crystals of the display by trying orientations and keeping those that send light to the viewer.
- `director.ts`: which arcs stand at which point of a run (`steadyOf`), and how a clear unfolds them (`UNFOLDING`).
- `light.ts`: the colours of the hours (`PALETTE`, five keys over daylight).
- `motion.ts`: how smoke, snow, lifted dust, puffs and the whale move, in plain numbers.
- `iceField.ts`: leads, ridges, sastrugi, wind, height of the ice.
- `shared.ts`: the light, the arcs and the ice as all layers of one built world share them, with the shader functions they have in common.
- `stage.ts`: registers the eight components.

Tests: `optics`, `placement` (crystals, dust, smoke, spindrift, stars, whale), `director`, `light`, `motion`, `iceField`, `stage` (builds all layers: budgets, QUAD, whale, reduced motion, the manifest) and `slots`. `music.test.ts` and `music/` belong to the finished track: leave them as they are.

## State

- **Done:** optics and display, light through the run, ice and water, smoke, spindrift, the QUAD, the whale's movement, `living.json`, `slots.json`, `assets.json`, tests.
- **Half done:** the clear's wave; the whale by day; the edges of the ridges; parameters (documented and with defaults in each module's `schema`, but `"params": {}` in the manifest); looking at it in all states.
- **Not started:** thumbnail and backdrop (`previews/thumb.jpg` is named in the manifest and does not exist yet), build time measured, performance, VR, the models. The track has not been measured or heard either ([music.md](music.md)).
- **Failing checks:** none.

## Next steps, in order

Pictures land in `test-results/views/`. `lock`, `clear` and `quad` are filmed at progress 0.45, which is nearly day; add `--progress 0` for the night.

1. **Make a clear roll.** In a strip of a double, the snow under the front was only about 10 of 255 brighter for half a second, and the lifted dust read as a busier floe, not as a wave. Try in this order:
   - `ice.ts`, `front` 0.5 → about 1.4.
   - `dust.ts`: let every crystal shine while the front passes it. Only about one in seven is bright at any moment. Give `flash(x, up)` a third argument, `clearFront(d.home)` times a new parameter `lift.crest` (start at 6), added to the width beside `up * lift.tumble`, and pass it in `light` and in `scale` (both call `flash`).
   - Lower and slower, so that it stands as a crest instead of spreading over the picture: `lift.height` [1.6, 12] → about [1, 6], `LIFT_RISE` in `motion.ts` 0.7 → 1.1.

   See it with `node scripts/check-world.ts sundog-coast look clear --size 1920x810 --frames 8 --columns 2 --step 0.3`: a line of glints must leave the board on both sides in frames 2 to 6. Then `look quad`: brighter, but no flash.
2. **Give the whale a body by day** (`whale.ts`). Its raised flukes are a flat black cut-out with a lit rim, because the skin only mirrors and takes light from above. The skin's dots do not use the model's colours: `sampleModelDots(…, undefined, null)` reads no texture. Drop the `null`, copy `taken.colors` into `colors` for the skin, and add them to `skinLight`, times `lit + shade` and a new parameter (start at 0.5). Humpbacks are often white under the flukes; look at the texture first. Also try the fill, `shade * 0.08` in `black.colorNode` → 0.2. More `skin` dots only if `dust` `count` gives them up.

   To film it, set the whale's ambient event in `living.json` to `"every": [2, 3], "cooldown": 5` (the test "lets the whale be a rare guest" then fails on purpose), run `look close --at 0,1.06,30.4 --target -29,-6,-22 --fov 24 --progress 0.95 --settle 1.5 --step 0.85 --size 1400x790`, the same with `--progress 0`, and **put back `[75, 150]` and `45`**. The second visit is in the right lead (`--target 45,-6,-52`, `--settle 14`) and has never been looked at.
3. **Soften the ridges** (`ice.ts`, "A pressure ridge is a heap of blocks"). Their lit tops have jagged, stepped edges by day, because every block tilts the light at once at its border. Work out `gap` first and multiply the tilt by `smoothstep(0, 0.22, gap)`. See it in `look day --size 1920x810`, left of the board under the horizon.
4. **Look at what was never looked at.** `look lock`, `look lock clear quad --progress 0`, `look dawn menu drop drift`, `look night day --size 1280x720`, `look night quad --webgl2` (both backends must look the same), `look night quad --reduced`, `look night --detail low`. No error or warning may remain.
5. **Keep the blocks in the world's colour.** After clears they wander to violet and teal: `litGlass` turns the hue by up to 34°. Ink and Water uses `"overrides": { "hueDrift": 8 }` in `blocks`; the same here would keep them glacier blue.
6. **Measure the build** (limit: 1.2 s on the CPU, 200 ms a slice). Never measured; the viewer needed 5.2 to 7.4 s for everything with shaders and the whale's file, on a busy machine. The two heavy parts are `growCrystals` and `buildIce`. First thing to save: `made()` works out the ridge and the carving again that `height()` has just worked out.
7. **Write the parameters out**, after the tuning. Until then the defaults in the `schema` at the top of each module are the values; afterwards `stage.json` is. Put this into the folder as `write-params.test.ts`, run it once with `npx vitest run content/stages/sundog-coast/write-params.test.ts`, delete it, and fold the short arrays back onto one line. (Not tried yet.)

   ```ts
   import { it } from 'vitest';
   import { dust } from './dust';
   import { display } from './glints';
   import { ice } from './ice';
   import { puffs } from './puffs';
   import { sky } from './sky';
   import { smoke } from './smoke';
   import { spindrift } from './spindrift';
   import stage from './stage.json';
   import { whale } from './whale';

   it('writes every parameter into the manifest', () => {
     const schemas = new Map<string, { parse(v: unknown): unknown }>([sky, ice, display, dust, smoke, spindrift, puffs, whale].map((c) => [c.type, c.schema]));
     const layers = stage.environment.layers.map((l) => ({ ...l, params: schemas.get(l.type)?.parse(l.params) ?? l.params }));
     const out = { ...stage, environment: { ...stage.environment, layers } };
     process.getBuiltinModule('node:fs').writeFileSync('content/stages/sundog-coast/stage.json', `${JSON.stringify(out, null, 2)}\n`);
   });
   ```

   `placement.test.ts` and `slots.test.ts` test the defaults (`zWorld.parse({})`, `new IceField()`). Let them read the manifest from then on, or they will not notice a lead that was moved there.
8. **Thumbnail and backdrop**, then the licence rows and the models, as the README of this folder orders them.

## Decisions, and what did not work

- **The crystals draw the display, not a function.** The first version lit the arcs as smooth lines and looked like a painted rainbow. The smooth light is now only a blurred glow under the glints (`sky` `soft.light` 0.3, `soft.blur` 2.8). For more brightness raise the glints, not `soft.light`.
- **A borrowed lens.** At true scale the 46° ring lies outside the picture, so angles beyond 24° close up until it stands at `outerRing` 33.5. The top of the 22° ring, the upper tangent arc and the circumzenithal arc stand above the flat picture (it ends 19° up): only a headset or a camera that looks up shows them.
- **The display never stands complete by itself** (`steadyOf`: about half to 85 % of each arc), or a QUAD would have nothing to add.
- **Sastrugi** as geometry all the way out gave saw teeth. They pass from the mesh into the shading between 42 and 88 units (`CARVED_TO`). There they looked like corduroy at first; now they lie in fields with plains between.
- **Ridges** as plain heaps looked like tents: hence slabs in the mesh and blocks in the shading. Cracks stop at them.
- **Glints all over the water** looked like litter: they show only where an arc stands in the mirror. **Spindrift over the leads** looked like foam: it falls into the water (`waterOn`, `wet`).
- **Sea smoke in fine dots only** was noise: a quarter of a plume's dots are large and soft.
- **One torn edge for all leads** jumped where a crack meets a lead: each lead has its own.
- **The whale's own clip has no breath in it**, so the `model` layer could not be used. `breathAt` and `bodyAt` (`motion.ts`) bend the shared humpback along an arc from four numbers a frame.

## Numbers that hang together

- **Dots: 159,920 of 160,000**, tested. Whatever is added must be taken away elsewhere.
- **Written twice:** the formulas of `optics.ts` in `opticsNodes.ts`, and those of `motion.ts` in the shaders of smoke, spindrift, dust, puffs and whale, there with some of their numbers. `whale.ts` also has seconds of its own that follow `BREATH` in `motion.ts` (water off the flukes 5 to 8.8 s, ripples until 12.5 s).
- **Order of the layers:** `sky` first (it brings the shared settings), `ice` second (it is the ground).
- **`outerRing` 33.5** must stay inside ±34.3°, the edge of a 16:9 picture. **`calm`** decides what every layer leaves free round the board.
- **`LEADS`** (`iceField.ts`): the two long ones lie under the sundogs; moved away, the water mirrors nothing. The whale's `places` and all of `slots.json` are set against them.
- **`wind.spread` 11°** (`sky`) turns sastrugi, spindrift and smoke together. **`shadowSun` 4.4** follows the height of the light.
- **`clearWave`** (far 900, travel 3.4 s) times the light on the snow and the lift of the dust.
- **`nightUndone()`** in `shared.ts` carries the host's 0.72 for sky and ice; the dots leave the night to the host.
- **Music.** A bar is 1.27 s. Intro, builds and break are 8 bars (10.1 s), about what the display takes to unfold (9.8 s); the drops are 32 bars (40.6 s). `sectionStates` names `drop`, `break` and `intro`. Tempo and metre stand in the manifest and in the track and must stay equal.

## Pictures looked at

| Shot | State of the code | What it shows, what is weak |
|---|---|---|
| `day`, 1920×810 | present | Reads at once: ring, sundogs, mirrored light, blue shadows. Flukes a flat cut-out, ridge tops jagged, soft smoke dots low in the near lead look like snow out of focus. |
| `clear`, 1920×810, 8 frames of 0.6 s | present | No wave to be seen. |
| `night`, 1400×790 | before the last change to ice, ridges and smoke | Clear and deep; the smoke is the best of it. Far sastrugi were still striped. |
| `close` on the left lead by night, 12 frames of 0.85 s | the same | Breath, back and flukes read well, with a lit outline. |
| `quad`, 2560×1080, 12 frames of 0.75 s | two rounds of changes ago | The strongest answer: arc after arc, the outer ring in the water. Blocks violet and teal. The whale in it came from a test setting: the QUAD's own visit has not been seen. |
| `drift`, 1920×810 | an earlier version | Half of it shows a QUAD's display fading; judge the motion again. |
| `dawn`, `menu` | first version | Out of date. |

**Never checked:** the lock's puff, the drop, WebGL 2, reduced motion, low detail, the call-ins the music makes (the viewer has no sound), performance, VR.

## Turning it

- **Brighter display:** `display` `brightness` 2.3, `gains` by arc; by the hour `strength` in the palette (0.85 at night, 1.35 by day).
- **Brighter night:** the palette's first key (`lit`, `shade`, `horizon`), `stars.brightness`, `aurora.strength` 0.2. **Darker behind the board:** `calm.dim` 0.38, `sky.disc` 0.3.
- **Denser:** the counts, within the limit; `shares` moves crystals from arc to arc.
- **Calmer:** `veil.depth` 0.62, longer `display` `period`, `spindrift` `brightness` 1.15, `every` in `living.json`.
- **Slower:** `veil.speed`, `display` `sink`, `drift` and `eddies`, `spindrift` `speed` 6.5, `sea-smoke` `speed` and `life`, `whale` `pace`, `setPiece.tempo`.

## Places for models (`slots.json`)

| Layer | Model it waits for | Where | Dots |
|---|---|---|---|
| `adelies` | Walking Adelie Penguin (heydotory) | eleven in file on one round on the right-hand ice, halting together; two waiting inside it | 13 × 1,900 |
| `seals` | "Aniamted Seal" (its own spelling; igor-lir) | six lying at the edges of the leads | 6 × 5,200 |
| `chicks` | Walking Emperor Penguin Chick (heydotory) | six beyond the left lead, from progress 0.4 | 6 × 1,500 |
| `glacier` | Svalbard Ausfonna Glacier Wall, scan (Sircher) | far left and far right | 2 × 7,000 over the solid model |
| `icebergs` | Ice Glacier (gwenchana3) | four in the middle distance | 4 × 3,500 over the solid model |
| `petrels` | none picked: a small, all-white seabird, rigged | three circling over the leads from progress 0.24, one that sweeps past on call | 4 × 900 |
| `ice-towers` | Ice Castles NY, scan (kalois): cut one group out | three in the ridges | 3 × 3,000 |

Links and licences are in `slots.json` and in REAL_ASSET_PIPELINE.md. The six were picked from thumbnails and listed licences; **no file has been opened**. Still to be tuned with the real files:

- `scale` (set for a model one metre tall; for the petrel one metre wide) and `yaw` of the seals and the glacier (set for a model that looks along +z).
- `walk.speed` until the clip runs near its own rate (`inspect-world.ts --strides`), all eleven penguins alike or the file breaks up. The halts have no clip yet: give the stops a `clip`, or turn the head with `flex`.
- `particles` `size` and `count` for dots of 2 to 4 pixels, `glow` by night and by day in the game's own camera, `exposure` of the solid ice.
- The layers were checked once against the `model` layer's schema; no test does that. `slots.test.ts` follows the walkers for hours over this world's ice: never on water, never into one another.
- When a layer moves into `stage.json`: `stage.test.ts` builds only the world's own eight types, so filter `LAYERS` where it builds and where it parses, and extend the list of ids. It also allows eight events that are not clears, and there are eight: the petrels' own makes nine.
- All seven add 105,500 dots to a world that is already at its limit: insert one, measure, then the next.

## Text to paste

ASSET_LICENSES.md (and add "breathes in Sundog Coast" to the row of `humpback-whale.glb`):

| `content/stages/sundog-coast/` (`stage.ts` and its modules, `stage.json`, `living.json`, `slots.json`, `assets.json`) | Authored; the optics follow published physics (refraction in ice, n = 1.306 to 1.317); the whale's dots and body are taken from `content/shared/creatures/humpback-whale.glb`, listed separately | Original work for Prismfall |
|---|---|---|

Its line for a table of worlds: *Sundog Coast. Antarctica at forty below: every dot is an ice crystal that flashes when it turns the right way, and together they draw rings, arcs and false suns round a moon that becomes the sun. New in it: the display is traced through real crystals in the vertex shader, so it stands where physics puts it and climbs with the light; a QUAD unfolds it arc after arc; black leads mirror it; a whale's breath freezes into diamond dust.*

How it answers the music: `body` breathes in the soft light of the arcs and in the frosty air over the ice; `swell` in the glow round the light, the aurora and the shine of the leads; `intensity` raises the sea smoke and brightens the display; `motion` drives the spindrift, the light of the smoke and the tumbling of the crystals; `flux` lights the spindrift, `tension` bends its ribbons wider before a drop, `calm` thins it; `detail` and `release` are the glitter of the display; `shimmer` the glints on the snow and the stars; `accent`, alone of the beats, brightens the glints on the snow. At the music's peak sundogs, circle and ring kindle by themselves; a new section brings a wave of aurora, a build brighter snow on the wind, a drop a clear front at 0.45.
