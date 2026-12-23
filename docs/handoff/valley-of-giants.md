# Handoff: Valley of Giants

`content/stages/valley-of-giants/`, order 38, blocks chartreuse (`#c4dc58`), track "Ferns and Thunder" (`music/main.ts`, 74 BPM, E flat dorian, finished: leave `music/` and `music.test.ts` as they are). Stopped on 23 December 2026, when work went back to one agent.

**State:** everything of the direction is built except the models and one small answer (insects at a clear). The world is complete and valid without its models. One fault is known and not repaired: most of the giants' steps will not be heard, and the answer to a landing is one of them (step 1). It was looked at only on WebGPU at High detail, and by full day not since the colours of the ground were changed. `stage.json`, `living.json`, `slots.json` and `assets.json` are the source; no generator is needed.

What is the same for all ten worlds is in [making-a-world.md](making-a-world.md). The direction for this one stands word for word at the end of this file.

## Checks

| Check | Result |
|---|---|
| `node scripts/check-world.ts valley-of-giants` (24 December, 00:07) | tests pass (123), types pass, lint passes |
| Viewer on WebGPU, seven shots | no error, no warning; 43 draw calls with the board; built in 1.1 to 2.0 s; 1 to 2 ms of CPU a frame (the viewer's own figures, not a measurement for PERFORMANCE.md) |

Nothing fails. The one warning to expect comes from `npm run content:validate`: the thumbnail is missing, and a generated card is shown in its place.

[valley-tool.ts](valley-of-giants/valley-tool.ts) prints the numbers behind the tests. It needs only the repository:

```sh
node --no-warnings docs/handoff/valley-of-giants/valley-tool.ts dots            # dots and draw calls of every part, at each quality preset
node --no-warnings docs/handoff/valley-of-giants/valley-tool.ts herds           # paths, footfalls a second, who comes how near to whom, room round the plants
node --no-warnings docs/handoff/valley-of-giants/valley-tool.ts herds --write   # after changing a herd in stage.json (see "Numbers that hang together")
```

## What the player sees

- **Night:** a huge clean sky. The Milky Way leans over a smoking volcano on the left; the stars are mirrored in the river as short strokes. Pale mist lies in banks over a meadow of blue-green dotted ferns with fireflies in it. The comet, on the right, is a small smudge with a stub of a tail.
- **Through the run:** the comet grows without a step: one short tail at 0.2, two tails at 0.5, a third of the sky at 0.8. Violet, then rose, then gold come up behind the volcanoes (the engine's daylight is full at 0.6). Stars and fireflies go out, the mist lifts and thins, dew glitters. The long-necked herd is there from the start, the horned one comes at 0.02 to 0.12, the armoured pair at 0.12 to 0.25, the duckbills at 0.3 to 0.4.
- **Day and menus:** a gold and violet morning over a green meadow, the comet plain in the bright sky and mirrored in the river.
- **The giants, none of them seen:** 14 animals in four herds walk real paths at real gaits. Each foot throws a crown of dew and spores, parts the ferns near the player and puts rings into the river. The mist opens as wide as their bodies and closes behind them in eddies. Their breath hangs over the ferns.
- **Lock:** one heavy step on that side, 22 to 30° off the middle and 37 to 47 units away, at most every 0.3 s: a crown of drops, ferns that swing out and settle, rings near the water, a tremble of the view by a hair (0.13).
- **Clear:** as the engine's front goes out, fern tips lighten and bow, the mist lifts, spores rise up to 6.5 units (highest after 1.5 s) and sink again. Three lines also bring one shooting star. A combo of four calls a giant close past. A back-to-back breaks the comet's blue tail off, and a new one grows.
- **QUAD or perfect clear** (about 10 s): sparks leave the comet's head and its glow swells. From 0.8 s five pieces fall on both sides, each for 1.9 to 2.7 s; their trails break up in the high wind for 5.5 s. At about 4 s a soft light swells on the horizon where they went (1.5 s up, 3.6 s down). A second later a wave leaves the horizon and comes in through the ground; it bows the ferns, rolls the mist and reaches the player at 8 to 9 s with a far rumble and a tremble (0.16). The giants stand still for about 7 s, each stopping after its own delay. One that is just coming past does not stop.
- **By itself:** a giant close past every 50 to 100 s, about 30 s each (on the left it strides on two legs, on the right it goes on four and wades through the river); a shooting star every 28 to 70 s; the comet's blue tail breaks off every 70 to 140 s; rings on the river every 2 to 5 s; gusts in the ferns; the volcano's plume.

## Done, half done, not started

- **Done:** nine components with their tests, manifest, `living.json` (19 reactions, 7 events), `slots.json` (7 places), `assets.json`.
- **Half done:** the sound of the steps (step 1). The insects do not answer a clear (step 4). By day the world was not looked at again after its last changes (step 2).
- **Not started:** the models; the thumbnail (`previews/thumb.jpg` is named in `stage.json` and `assets.json` and not there yet); the rows in the shared documents; performance, VR and the protected playfield test.

## Next steps, in order

1. **Let the steps be heard.** Found while writing this file, by reading and counting, not by ear.
   - *The fault.* `src/audio/worldSounds.ts` plays at most 6 footsteps a second (10 of all world sounds together), first come, first served. The herds ask for 27.0 a second when all are there and 15.5 while only the first two are (`valley-tool.ts herds` gives them herd by herd). So distant walkers use the allowance up, and the step that answers a landing is silent about two times in three at first and four in five later. (That share is reckoned from the numbers above.)
   - *The repair*, in `herds.ts`: in `tread` (inside `const walkers = animals.map(…)`), keep `print(…)` as it is, but call `ctx.sounds.emit` only when at least `heard` seconds have passed since the last walker was heard. Make `heard` a documented parameter, 0.4 to start with. Never hold back `land`, `passers` and `followed`: landings ask for at most 3.3 a second, because of `step.rest`. Better, if there is time: only one animal is heard at a time, the nearest that walks (a long-neck treads 1.8 times a second, a horned one 2.2), so that its four beats can be told; a plain gap picks steps of different animals at random.
   - *The tests.* Some in `stage.test.ts` count these requests as footfalls and need `heard: 0` or another measure: surely "has giants on the plain" (more than 150 in 30 s) and "is followed wherever its animals go" (48 to 76 in 10 s); check "holds its breath meanwhile" and "only stirs the mist" too. Add one: in ten seconds of walking at most about 30 requests, and a landing always asks.
   - *Then listen.* The engine makes a footstep by striking the world's block material lightly, here wood (`footstep` in `src/audio/sound-effects/materialJobs.ts`: at most 0.45 s). That may be a tap and not forty tonnes. If so, try `crawl` in its place (made with "a low thud of weight"), or set the herds' `sound` to 0 and leave the footfall to the drum of the track, which plays one anyway. A deeper step would have to come from the engine.
2. **Look at it by day, and at everything never seen.**
   ```sh
   node scripts/check-world.ts valley-of-giants look dawn day menu drop clear quad --size 2560x1080
   node scripts/check-world.ts valley-of-giants look night quad --webgl2
   node scripts/check-world.ts valley-of-giants look night day --detail low --size 1280x720
   node scripts/check-world.ts valley-of-giants look quad --reduced
   ```
   Good when: no error or warning; the meadow is green and not brown (else `land.keepDark` from 0.85 to 1, then a cooler `land.light.gold.color`); the blocks stand out against what is behind them; the comet is plain by day (`comet.day`, 2.3); both backends look the same. The viewer's `--detail low` still draws 37 % of the dots (58,485), because it leaves the particle density at 1; the game's Low preset draws only 14 % and cannot be seen in the viewer.
3. **Keep the blocks chartreuse.** After clears the stack turns to olive and brown, because `litGlass` lets the hue wander by 34°. Put `"overrides": { "hueDrift": 8 }` into `blocks` in `stage.json`, as in Ink and Water. Compare before and after: `look quad --progress 0.45 --frames 6 --columns 2 --step 0.5 --size 2560x1080`.
4. **Insects at a clear.** The direction wants spores *and insects* to rise in a wave and sink again. Spores and pollen do; the insects are the engine's `fireflies` layer, which knows no clear. Cheapest: bind its `brightness` and `activity` to `game.clearWave` in `reactivity.bindings`, as `mist.glow` is; then they light up but do not rise. To make them rise, draw them in `spores.ts` like the spores (function `risen`) and take their number off another layer.
5. **See a giant come past.** Never seen in a picture. For a moment, change the first entry of `events` in `stage.json` to `"on": "clear>=4", "quantize": "none"`, run `look quad --size 1920x810 --frames 6 --columns 2 --step 4`, and put the entry back. Good when ferns, mist and dew show where it walks on one side of the board, and nothing comes over the middle.
6. **Small things seen in the pictures**, each to be tried by itself:
   - The breath of the herds at night is a small scribble over the horizon: `herds.breath.dots` 110, `breath.life` 4.6, `breath.night.light` 0.5, and `reach` and `size` in each herd's own `breath`. See it with `look close --progress 0 --at 0,1.08,30.98 --target 128,-2,-196 --fov 17 --frames 4 --columns 2 --step 1`.
   - The drops of a landing are faint at night and gone in half a second: `herds.dew.brightness` 1.9, `herds.step.size` 0.15, `herds.step.reach` 3.8. See `look lock --progress 0 --frames 4 --columns 2 --step 0.4`.
   - The far meadow is loose dots when one looks closely. `ferns.far` has 700 plants with one dot for a stem or a leaflet: try fewer plants with more dots.
   - One fern at the lower right looks like a dotted net: another `ferns.seed`, or fewer `ferns.near.dots`.
   - The near ground and the river bank are almost black at night: `land.light.night.strength` 0.32, `land.light.shade` 0.3, `land.colors.bank`.
   - A perfect clear of fewer than four lines sends the pieces down, but the comet's head does not swell with it: `onGameEvent` in `comet.ts` asks only for `e.lines >= 4`; `fragments.ts` and `herds.ts` also ask for `e.perfectClear`.
7. **The night's numbers**, with the shared work of the [README](README.md). `NIGHT` and `throughTheNight` in `shared.ts` undo the engine's night. This is not a copy of its formula but an inverse fitted by hand, and it is less exact than its comment says. Measured at full night, seen against written: sky overhead 1.35, sky half way up 1.28, horizon 0.91, shaded fern 1.25, fern tip 1.04, edge of a frond 0.98, veil 1.00, depth of the river 1.38. The night was judged by eye with these errors in it. So when `DAYLIGHT` is exported, take `floor` and `tint` from it and keep `dark`, `scale` and `lamp`; or make the inverse exact and write those dark colours a quarter to a third lighter, or the night gets darker. (The comment "As written, so the picture shows them" in `sky.ts` is true only within this.)
8. **In the real game:** with its music (what `music:drop`, `music:peak` and `music:section` call in, the steps, the rumble; the viewer has no sound), in VR, `npm run perf`, the protected playfield test, the thumbnail (`npm run content:thumbnails -- --stages valley-of-giants`), the documents.
9. **The models, last.**

## Files

| File | What it is |
|---|---|
| `stage.ts` | registers the nine components |
| `valley.ts` | the place in plain numbers: river, height of the ground, volcanoes, view angles, where the river mirrors a point of the sky |
| `shared.ts` | what the layers of one built world share: colours of the sky, haze, the last steps, the rings, where the giants are, the wave through the ground; and three corrections of colour, `throughTheNight`, `keepDark`, `wholeSky` |
| `land.ts` | `giantsLand`: plain, volcanoes and river; gives the ground to every other layer, so it comes first |
| `sky.ts` | `giantsSky`: dome, clouds, stars and Milky Way with their mirrors; sets the colours everything fades into |
| `plume.ts` | `giantsPlume`: the smoke of the first volcano |
| `cometPhysics.ts`, `comet.ts` | dust grains, waves of the blue tail and growth in plain numbers; `giantsComet` |
| `breakup.ts`, `fragments.ts` | the order of events of a QUAD in plain numbers; `giantsFragments`: pieces, trails, shooting stars, light on the horizon, wave |
| `gait.ts`, `herds.ts` | paths, gaits and the schedule of footfalls; `giantsHerds`: dew, breath, sounds, the answer to a landing, the giant that comes past. A herd follows the `model` layer with its own id when there is one |
| `ferns.ts`, `mist.ts`, `spores.ts` | `giantsFerns` (with horsetails), `giantsMist`, `giantsSpores` (spores, dew, glints on the river) |
| `*.test.ts` | `valley`, `cometPhysics`, `breakup`, `gait`; `meadow` (ferns, mist, spores, stars), `stage` (the whole world, built and played), `slots` (the places for models against the herds) |

Every parameter is documented in its component's schema. Those not named in `stage.json` have the default from there.

## Layers, dots, draw calls

| Layer | Component | Draw calls | At High |
|---|---|---|---|
| `land` | `giantsLand` | 2 | 125,668 triangles of land, 3,960 of river |
| `sky` | `giantsSky` | 2 | dome; 14,509 stars with the Milky Way and their mirrors |
| `plume` | `giantsPlume` | 1 | 3,900 |
| `comet` | `giantsComet` | 2 | 30,600 dust and head, 7,686 blue tail; a fifth of them are its picture in the river |
| `fragments` | `giantsFragments` | 1 | 5,710 |
| `herds` | `giantsHerds` | 1 | 9,924 |
| `ferns` | `giantsFerns` | 1 | 60,917 |
| `mist` | `giantsMist` | 1 | 18,000 |
| `spores` | `giantsSpores` | 1 | 7,600 |
| `fireflies`, `pollen` | the engine's | 2 | 400 and 1,500 |

Its own: **158,846 dots and 12 draw calls, of 160,000 and 12 allowed.** What is added has to be taken away elsewhere. With the presets' own particle densities it comes to 22,703 at Low, 73,150 at Medium and 315,362 at Ultra. The test for Ultra builds with a particle density of 1 (216,604 dots), so what that preset really draws is held by no test and was never measured.

## Numbers that hang together

- **The comet's place** (`azimuth` 26.5, `elevation` 10.5, `tilt` 66) stands in the layer `comet` and again in `fragments.comet`. **No test compares the two;** one line in `stage.test.ts` would do. The river's bend (`land.river`) is laid so that the comet is mirrored in it (`valley.test.ts` holds this), and `layFerns` in `ferns.ts` keeps near ferns off that bank (right side, further than 36 units and 23°).
- **A herd** has its path, pace, halts and seed in `stage.json` and again in the layer of the same id in `slots.json`, so that a model treads where the ground answers. The halts of those who walk behind depend on path, speed and `phase`. Change the herd in `stage.json`, run `valley-tool.ts herds --write` (it works out the halts and copies the rest), then the tests.
- At most 15 animals in the herds (14 now; `MAX_WALKERS` is 16 with the one that comes past) and five in a herd (`ASKED`).
- `STROLL` in `gait.ts` repeats `strollTime` of `src/rendering/environments/components/modelMotion.ts`, and `planOf` in `herds.ts` draws moods as `model.ts` does (`seed * 6151 + 104_729`). If the engine changes either, feet and footfalls part.
- `sky.milkyWay` (`foot` -41, `top` -24) leans over the first volcano (-29°), which is also the one that smokes (`plume.volcano` 0). `sky.dawn.bearing` 24 and `spores.glints.bearing` 27 belong together.
- `keepDark` corrects the `"neutral"` tone curve of the manifest's `grade`. With another curve it is wrong.
- The wave of a QUAD runs from 620 to 26 units (`GROUND_WAVE`); volcanoes stand at 640 to 780, ferns reach out to 345.
- Order of the layers: `land` first, `herds` before `ferns` and `mist`, `ferns` before `spores` (half of the spores sit on fern tips). A test holds it.
- **Music:** `bpm` 74 and `beatsPerBar` 4 stand in `stage.json` and in `music/main.ts` (a test compares the tempo). Form in bars: intro 8, verse 8, verse 8, build 4, drop 16, break 8, build 8, drop 16, outro 4; it loops after the intro in 233.5 s. The drum's stride is seven eighths (2.84 s), a long-neck's 2.2 s. The two are not tied together on purpose: only accents brighten the dew.

## Decisions, and why

- **Its own ground and river.** The engine's `terrain` cannot cut a bed for a river, and feet, ferns, mist and mirrors must agree on one shore. `land` provides `ctx.ground`, so `model` layers stand on it.
- **No `grass` layer.** It added about a million triangles and looked like another world beside dotted ferns.
- **Nothing is drawn of the giants** until there are models (`herds.unseen` names the herds): only what they do to the valley.
- **The pieces on the right start at the comet's head, those on the left above the picture.** From above, the right-hand ones crossed the head; from the head, the left-hand ones would cross the board.
- **The gold is in the sky and the haze, and the light on the land is cool.** The tone curve takes a dark colour's weakest channel, so warm light burnt the green ground to brown.
- **The haze close by has the colour of the whole sky** (`wholeSky`), only the far haze that of the horizon. Otherwise the near meadow went orange at dawn.
- **Halts are spread along the path,** so that a herd rests together and nobody walks into the one in front.

## Tried, and given up

- Large faint dots in the whole dust tail looked like discs at its edge; now they keep to its middle. Strong streaks in it looked like scratches.
- A breath of few large dots looked like a dandelion.
- Duckbills closer together than 0.08 of their path walked into each other. The horned herd comes within 0.1 units of touching now and then (`valley-tool.ts herds`): enough for footfalls, but look at it when the models are in.
- Wanted from the engine and not there: a way out of the night's grade, and the phase of a walker's clip. `model` starts clips at random points, so a model's feet will agree with the footfalls in pace and place, but not in the exact moment.

## Pictures looked at

All on WebGPU, none kept in the repository.

| Shot | What was seen |
|---|---|
| `night`, 2560×1080 | very good; its weak points are in step 6 |
| `lock` at night, `close` towards the long-necks at night | work, but faint (step 6) |
| `quad` at progress 0.45, half a second a frame | green meadow, violet and orange sky, two tails mirrored, pieces with trails on both sides; the stack turns olive (step 3). The light on the horizon and the wave were seen in an earlier strip only |
| `day`, `dawn`, `drift` | older than the green ground, the softer comet and the finer breath: look again (step 2) |

**Never looked at:** `menu`, `drop`, `clear`, WebGL 2, reduced motion, low detail, 16:9, a giant coming past, a herd that follows a model. **Never checked:** any sound, the call-ins of the music, VR, performance, the protected playfield.

## Turning it

- **Brighter night:** `mist.night.light` 0.7, `ferns.night.tip`, `land.light.night.strength` 0.32, `sky.stars.brightness` 1, `sky.milkyWay.brightness` 0.72 and `glow` 0.12, the fireflies' `brightness` 1.5.
- **Stronger day:** `land.light.rose` and `gold`, `sky.gold`, `sky.dawn.strength` 0.55, `ferns.gold.tip`, `comet.day` 2.3.
- **Denser** (and thinner elsewhere): `ferns.middle.count` 265, `ferns.far.count` 700, `mist.count` 18,000, `comet.dust.count` 25,500, `sky.stars.count` 6,800, `sky.milkyWay.count` 7,000.
- **Calmer:** `ferns.sway.wind` 0.17, `ferns.gusts` 0.75, `mist.drift` 0.17, `mist.billow` 2.6, `every` in `living.json`.
- **Slower:** `comet.dust.lifetime` 80, `comet.ions.seconds` 26, `fragments.timing`, each herd's `speed`.
- **Giants felt more:** `herds.dew.brightness` and `close`, `herds.step`, `mist.parted`.

Whatever is changed, keep: the comet's head 26 to 34° to the side and 10 to 17° up, its tails leaving by the outer upper corner; no piece over the board, never a flash; volcanoes and plume far, hazy and quiet; night in indigo, blue-green and bone white, day in violet, rose, gold and fern green.

## Places for models (`slots.json`)

All seven were picked for this world in REAL_ASSET_PIPELINE.md and are CC BY. **None was downloaded or opened:** clip names are placeholders and scales are for a model one unit tall. What to look for and search phrases are in the file. Links: `https://sketchfab.com/3d-models/<uid>`.

| Layer | Model | uid | Dots | Does |
|---|---|---|---|---|
| `titans` | "Animated Argentinosaurus (Free)", AneesAnimates, 80,000 faces | `e5f130a58bb04eb18520bc25f9f01576` | 3 × 10,000 | two grown ones and a calf walk and halt beyond the river |
| `horned` | "Triceratop", kenchoo, 17,000 | `4425e68c2d8648e79159dc00ddeddf77` | 5 × 6,500 | graze round the meadow on the left. Not known whether it has a walk; without one take another model |
| `hunter` | "Tyrannosaurus rex – Animated", animalanimator, 38,000 | `3f39bdd3b5ee4e9494700c6addf51c23` | 16,000 | comes past close by |
| `armoured` | "Animated Sauropelta (Free)", AneesAnimates, 83,000 | `c6373f12f3954facb8d5fe48055c9161` | 2 × 9,000 | nearest of all, hardly moves |
| `flyers` | "Male Pteranodon - Natural Locomotion Rig", animalanimator, 70,000 | `cfc9ae11a807447dbcaece3753ded59f` | 3 × 3,000 | circle before the volcano from a third of the run on |
| `plants` | "Tropical Plants Pack M02P", mozzarellaARC, 47,000 | `2f093afb792742438f0f7ba7eaab90f0` | 10 × 5,000 | single large plants among the ferns |
| `fern-scans` | "fern grass 02", POLYSCAN3D, 2,000 | `93d1f6a261e24b8394d0ea41cf985ef9` | 8 × 3,500 | real leaves at the player's feet |

Together 183,500 dots more (Savanna Dawn has 324,000). The duckbills have no model picked and stay felt only.

To put a herd in:

1. Import: `node scripts/fetch-sketchfab.ts <uid> <name> --zip <archive>`, with the name of the file in the layer's `src`.
2. Put the layer into `stage.json`, its events into `stage.json` or `living.json`, and take the herd's id out of `herds.unseen`. From then on dew, mist and sounds follow the model.
3. Set the clip names, then the scale and the stride: `node scripts/inspect-world.ts --stage valley-of-giants --strides` should show a clip rate near 1.
4. Keep one instance for each animal, in the same order, and leave `glow.trail` out: it changes what is drawn from the seed, and the feet would part from their footfalls.
5. The hunter is no herd: give the `herds` layer the parameter `follow` as its `lookFor` spells it out, and take out that layer's own two `pass` events (one in `stage.json`, one in `living.json`).

## Text to paste

ASSET_LICENSES.md (the row of the music is there already):

```
| `content/stages/valley-of-giants/` (`stage.ts` and its modules, `stage.json`, `living.json`, `slots.json`) | Valley of Giants: manifest and nine components (land and river, sky, plume, comet, falling pieces, the herds' footfalls, ferns, mist, spores), all computed, no outside assets | Original work for Prismfall |
```

Its line for a table of worlds: *Valley of Giants. The last morning before the comet: a plain of dotted ferns where giants are felt before they are seen. New in it: a comet placed grain by grain by its physics, which grows through the run; footfalls of real gaits that move dew, ferns, mist and river; a QUAD breaks pieces off the comet, and seconds later a wave comes in through the ground.*

How it answers the music: `body` breathes in the comet's head and the glow of the mist; `swell` in its dust tail and the veil over the plain; `motion` drives the wind in the ferns, the kinks of the blue tail and the drift of the pollen; `flux` stirs the mist; `detail` lights the blue tail, spores, pollen and the glints on the river; `shimmer` the stars' twinkle and the dew; `accent` the dew of the footfalls; `intensity` moves the plume; `tension` raises the wind through a build; `calm` brings fireflies and the Milky Way. A drop breaks the comet's blue tail off and sends a wave through the mist; a peak lights the comet's head, a new section the mist.

## The direction, word for word

Not built yet: the insects at a clear, and the models that walk the giants' paths.

> **The idea.** The comet's last morning. A wide river plain at the end of the Cretaceous: a meadow of waist-high ferns and horsetails, a slow river winding away, ground mist, a far chain of volcanoes with one thin plume. The giants are here, and the player feels them before seeing them. In the sky hangs the comet, beautiful and harmless, a little larger every time you look.
>
> **Night (start of a run).** A huge clean sky, stars mirrored in the river, faintly glowing mist, glowing insects over the ferns, the comet only a small soft smudge. **Through the run** the comet grows (0.2 a short tail, 0.5 two tails, 0.8 a third of the sky); violet, then rose, then gold rises behind the volcanoes; mist lifts, dew glitters. **Day**: a gold and violet morning with the comet still plain in the bright sky. Calm and grand; no destruction, no firestorm.
>
> **The comet is the showpiece, in dots, built by physics.** A coma; a broad curved dust tail made of grains released at different times with different radiation pressure (syndynes and synchrones: position from release age and beta, closed form in the vertex shader, with faint striae); a narrow straight ion tail, bluer, with kinks and knots drifting outward. The nucleus stands well outside the calm cone (about 26 to 34 degrees to one side, 10 to 17 degrees up), tails sweeping away from the board to the outer upper edge. Its growth is a smooth parameter that follows the run.
>
> **The giants, unseen.** A pure, tested footfall schedule: two or three herds cross the plain on real paths at real gaits (a forty-tonne sauropod walks at about 1.2 to 1.5 m/s in a four-beat walk, the hind foot landing close behind the front one; hadrosaurs are quicker and lighter). Each footfall throws a low ring of dew and spores in dots, parts the ferns' dots around it so that they swing out and settle back, and puts rings into the river near the bank; a line of disturbed mist shows where they walk. A near step may shake the view by a hair (see `shakeWorld` in the content guide; scale with `worldEvents`). When the models arrive they will walk these same paths, so export path and schedule so that `slots.json` and the footfalls agree, and give the component a parameter that says which herds are unseen.
>
> **Answers.** Lock: one heavy step near, on that column's side. Clear: the front goes through the meadow, fern tips lighten, spores and insects rise in a wave and sink again. QUAD: pieces break off the comet; three to six fragments streak down far away on both sides (thin bright heads, trails that break up and drift in the high wind), and seconds later, because shock waves are slow, a soft glow swells on the horizon and a ground wave rolls in through mist and ferns. Never a flash, never over the board.
>
> **Building blocks.** The `terrain` layer (river valley: you may need your own height function through `ctx.ground.provide`), the `grass` layer coloured and shaped as ferns (or fern fronds as dots along arcs), `water` for the river if it suits, `sky`, `particles`, `fireflies`. The meadow should also partly be dots, so that the footfalls and the clear wave can move it. Colours: night indigo, blue-green, bone white; day violet, rose, gold, fern green. The volcanoes and the plume stay far, hazy and quiet.
>
> **Slots.** `REAL_ASSET_PIPELINE.md`, lines 164 to 190, lists seven models already picked for exactly this world (T. rex, Argentinosaurus, Triceratops, Pteranodon, Sauropelta, tropical plants, ferns): use them with their facts in `slots.json`.
>
> **Tests worth having.** The gait (order and spacing of the feet, planted feet do not slide), dust grain positions against the closed form at a few ages, growth monotonic in progress, everything bright outside the calm cone, the order of the QUAD's events, and the usual ones from the brief.
