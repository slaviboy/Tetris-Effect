# Handoff: Valley of Giants

`content/stages/valley-of-giants/`, order 38, blocks chartreuse (`#c4dc58`), track "Ferns and Thunder" (74 BPM, E flat dorian). **Finished as code** (24 December 2026, second pass): every state has been looked at on both backends, at 21:9 and 16:9, at Low and with reduced motion; its own tests, `slots.json` and `assets.json` are written. Left for the test phase: the real game with its track and its sounds, GPU time, thumbnail, models.

`stage.json` is the source; there is no generator. What is the same for every world is in [making-a-world.md](making-a-world.md).

## The idea it was written from

> The comet's last morning. A wide river plain at the end of the Cretaceous: a meadow of waist-high ferns and horsetails, a slow river winding away, ground mist, a far chain of volcanoes with one thin plume. The giants are here, and the player feels them before seeing them. In the sky hangs the comet, beautiful and harmless, a little larger every time you look.

Everything of it is built but the giants' bodies: those are models, and wait in `slots.json`.

## What the player sees

- **Night:** the Milky Way over a smoking volcano on the left, stars mirrored in the river as short strokes, pale mist over blue-green dotted ferns, fireflies. The comet, on the right, is a small smudge with a stub of a tail.
- **Through the run:** the comet grows without a step to a third of the sky. Violet, rose and gold come up behind the volcanoes. Stars and fireflies go out, the mist thins, dew glitters. The herds come in one after the other.
- **Day and menus:** a gold and violet morning over a green meadow, the comet plain in the bright sky and in the river. Where the board stands in a game, low young ferns grow in the shade.
- **The giants, none of them seen yet:** 14 animals in four herds walk real paths at real gaits. Each foot throws a crown of dew, parts the ferns near the player and puts rings into the river. The mist opens as wide as their bodies. One of them at a time is heard, the nearest that walks.
- **Lock:** one heavy step on that side: a crown of drops, a soft ring of light that runs out through the ferns, a tremble of the view by a hair.
- **Clear:** light goes out through the ferns from the board and stays in them for a moment, sea-green at night and pale gold by day; mist lifts, spores rise, more fireflies light up. A single line is half as bright as a QUAD and reaches less far. Three lines also bring a shooting star.
- **QUAD or perfect clear** (about 10 s): the comet swells, five pieces fall far away on both sides, their trails are blown apart. At about 4 s the sky lights up red and orange behind the volcanoes, which stand black before it, and lies in the river. A second later a wave comes in through the ground and reaches the player at 8 to 9 s. The giants stand still meanwhile.
- **By itself:** a giant close past every 50 to 100 s and on combos from 4; a shooting star every 28 to 70 s; the comet's blue tail breaks off now and then; rings on the river; gusts in the ferns; the plume.

## What is in the folder

| Layer, in this order | Component and files | Dots at High | Draw calls |
|---|---|---|---|
| `land` | `giantsLand`: `land.ts`, `valley.ts` | (125,668 triangles of land, 3,960 of river) | 2 |
| `sky` | `giantsSky`: `sky.ts` | 14,500 | 2 |
| `plume` | `giantsPlume`: `plume.ts` | 3,900 | 1 |
| `comet` | `giantsComet`: `comet.ts`, `cometPhysics.ts` | 34,600 | 2 |
| `fragments` | `giantsFragments`: `fragments.ts`, `breakup.ts` | 5,700 | 1 |
| `herds` | `giantsHerds`: `herds.ts`, `gait.ts` | 9,900 | 1 |
| `ferns` | `giantsFerns`: `ferns.ts` | 65,600 | 1 |
| `mist` | `giantsMist`: `mist.ts` | 18,000 | 1 |
| `spores` | `giantsSpores`: `spores.ts` | 7,600 | 1 |
| `fireflies`, `pollen` | the engine's | 400 and 1,500 | 2 |

`shared.ts` holds what the layers share within one built world: the colours of the sky, the haze, the last heavy steps, the rings, where the giants are, the wave through the ground, the light of a clear (`frontLight`) and of a step (`tremor`), and the corrections for the night (`throughTheNight`, `keepDark`).

**Tests** (147 with the engine's own checks): `valley`, `cometPhysics`, `breakup`, `gait` are the plain numbers; `twins` works the shader's own expressions out on the CPU and compares them with the TypeScript; `meadow` what grows and drifts where; `stage` the world built and played, what is heard, what the manifest asks for; `slots` the places for models against the herds; `music` is the composer's.

## Numbers that depend on each other

- **The comet's place** (26.5, 10.5, 66) stands in the layer `comet` and in `fragments.comet` (tested). The river's bend is laid so that the comet is mirrored in it, and near ferns keep off that bank.
- **A herd** has its path, pace, halts and seed in `stage.json` and again in the layer of the same id in `slots.json` (tested). After a change run `node --no-warnings docs/handoff/valley-of-giants/valley-tool.ts herds --write`.
- At most 15 animals (`MAX_WALKERS` is 16 with the one that comes past), five in a herd (`ASKED`).
- `herds.voices` (1): the engine plays at most 6 steps a second, and the whole plain treads 27 times. With one voice it is 2 to 3, and every landing is heard.
- `STROLL` in `gait.ts` repeats `strollTime` of the engine's `modelMotion.ts`, and `planOf` in `herds.ts` draws moods as `model.ts` does.
- `clearWave` in the manifest (`near` 10, `travel` 3.2) puts the front at the first ferns after 0.6 s.
- `BEFORE` in `land.ts` (0.05): how much of the light after a QUAD is in the air before the mountains. More, and they glow themselves.
- `keepDark` corrects the `"neutral"` tone curve of the manifest's `grade`.
- Order of the layers: `land` first, `herds` before `ferns` and `mist`, `ferns` before `spores` (tested).

## What was tried and did not work

- The `grass` layer: a million triangles, and another world beside dotted ferns. The engine's `terrain`: no bed for a river.
- Large faint dots in the whole dust tail looked like discs at its edge. A breath of few large dots looked like a dandelion; now it is fine, and fainter while no head is there for it.
- A clear in one colour for day and night: yellow turned olive-brown at night, green disappeared by day.
- One wide orange light after a QUAD, in front of the volcanoes as well: they turned into flat orange shapes.
- Duckbills closer together than 0.08 of their path walked into each other. The horned herd comes within 0.1 units of touching now and then: look at it when the models are in.

## Places for models

`slots.json`, seven places, all picked in REAL_ASSET_PIPELINE.md and CC BY, none downloaded or opened yet: clip names are placeholders and scales are for a model one unit tall. Together 106,500 dots. Tried with elephants, giraffes, a lion, eagles and trees in their stead: they stand and walk where they should, by day and at night.

| Layer | Model | uid |
|---|---|---|
| `titans` (3) | "Animated Argentinosaurus (Free)", AneesAnimates | `e5f130a58bb04eb18520bc25f9f01576` |
| `horned` (5) | "Triceratops", martinmor: a sculpt that only stands; `bake-clips.ts` gives it a skeleton and a walk. (The first pick, by kenchoo, was rebuilt from a game: do not use it) | `cc4445c4efe1409fbdafc8dd539c6e1b` |
| `hunter` | "Tyrannosaurus rex – Animated", animalanimator | `3f39bdd3b5ee4e9494700c6addf51c23` |
| `armoured` (2) | "Animated Sauropelta (Free)", AneesAnimates | `c6373f12f3954facb8d5fe48055c9161` |
| `flyers` (3) | "Male Pteranodon - Natural Locomotion Rig", animalanimator | `cfc9ae11a807447dbcaece3753ded59f` |
| `plants` (10) | "Tropical Plants Pack M02P", mozzarellaARC | `2f093afb792742438f0f7ba7eaab90f0` |
| `fern-scans` (8) | "fern grass 02", POLYSCAN3D | `93d1f6a261e24b8394d0ea41cf985ef9` |

To put a herd in: import it (`node scripts/fetch-sketchfab.ts <uid> <name> --zip <archive>`, the name from the layer's `src`); put the layer into `stage.json` with its events and take its id out of `herds.unseen`; set the clip names, the scale and the stride (`inspect-world.ts --strides`: a clip rate near 1). Keep one instance for each animal in the same order, and leave `glow.trail` out: it changes what is drawn from the seed, and feet and footfalls would part. The hunter is no herd: give the `herds` layer the parameter `follow` as its `lookFor` says, and take out that layer's own two `pass` events. The plants get their light at night from a binding (`brightness` by `game.night`): tune it with the real leaves.

## For the documents

*Valley of Giants. The last morning before the comet: a plain of dotted ferns where giants are felt before they are seen. New in it: a comet placed grain by grain by its physics, which grows through the run; footfalls of real gaits that move dew, ferns, mist and river; a QUAD breaks pieces off the comet, the sky lights up behind the volcanoes, and seconds later a wave comes in through the ground.*

How it answers the music: `body` breathes in the comet's head and the glow of the mist; `swell` in its dust tail and the veil over the plain; `motion` drives the wind in the ferns, the kinks of the blue tail and the drift of the pollen; `flux` stirs the mist; `detail` lights the blue tail, spores, pollen and the glints on the river; `shimmer` the stars' twinkle and the dew; `accent` the dew of the footfalls; `intensity` moves the plume; `tension` raises the wind through a build; `calm` brings fireflies and the Milky Way. A drop breaks the comet's blue tail off and sends a wave through the mist; a peak lights the comet's head, a new section the mist.

## Turning it

- **Brighter night:** `mist.night.light`, `ferns.night.tip`, `land.light.night.strength`, `sky.stars.brightness`, `sky.milkyWay.brightness`, the fireflies' `brightness`.
- **Stronger day:** `land.light.rose` and `gold`, `sky.gold`, `sky.dawn.strength`, `ferns.gold.tip`, `comet.day`.
- **Calmer:** `ferns.sway.wind`, `ferns.gusts`, `mist.drift`, `mist.billow`, `every` in `living.json`.
- **Giants felt more:** `herds.dew.brightness`, `herds.step`, `mist.parted`, `ferns.tremor`; heard more: `herds.voices`, each herd's `sound`.
- **Clear:** `ferns.clearWave`, `land.clearWave`, `PASSING` in `shared.ts`.
