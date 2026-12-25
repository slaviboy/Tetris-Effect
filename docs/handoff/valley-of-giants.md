# Handoff: Valley of Giants

`content/stages/valley-of-giants/`, order 38, blocks chartreuse (`#c4dc58`), track "Ferns and Thunder" (74 BPM, E flat dorian). **Finished, with its models in** (24 December 2026).

`stage.json` is the source; there is no generator. What is the same for every world is in [ADDING_LEVELS.md](../../ADDING_LEVELS.md).

## The idea it was written from

> The comet's last morning. A wide river plain at the end of the Cretaceous: a meadow of waist-high ferns and horsetails, a slow river winding away, ground mist, a far chain of volcanoes with one thin plume. The giants are here, and the player feels them before seeing them. In the sky hangs the comet, beautiful and harmless, a little larger every time you look.

## What the player sees

- **Night:** the Milky Way over a smoking volcano on the left, stars mirrored in the river as short strokes, pale mist over blue-green dotted ferns, fireflies. The comet, on the right, is a small smudge with a stub of a tail.
- **Through the run:** the comet grows without a step to a third of the sky. Violet, rose and gold come up behind the volcanoes. Stars and fireflies go out, the mist thins, dew glitters. The herds come in one after the other.
- **Day and menus:** a gold and violet morning over a green meadow, the comet plain in the bright sky and in the river. Where the board stands in a game, low young ferns grow in the shade.
- **The giants:** three Argentinosaurus on the far plain from the first second, drawn in points of light at night and in their own colours by day; a pair of Sauropelta near the player, five Triceratops on the left and four Maiasaura on the far bank come in through the run. All 14 walk real paths at real gaits, halt and graze. Each foot throws a crown of dew where it really comes down, parts the ferns near the player and puts rings into the river; their breath hangs before their mouths. The mist stirs around them. One of them at a time is heard, the nearest that walks. Three Pteranodon glide over the volcano by day.
- **Great plants** beside the meadow of dotted ferns: palms, broad-leaved plants, tree ferns and scanned ferns, in dots that glow at night.
- **Lock:** one heavy step on that side: a crown of drops, a soft ring of light that runs out through the ferns, a tremble of the view by a hair.
- **Clear:** light goes out through the ferns from the board and stays in them for a moment, sea-green at night and pale gold by day; mist lifts, spores rise, more fireflies light up. A single line is half as bright as a QUAD and reaches less far. Three lines also bring a shooting star.
- **QUAD or perfect clear** (about 10 s): the comet swells, five pieces fall far away on both sides, their trails are blown apart. At about 4 s the sky lights up red and orange behind the volcanoes, which stand black before it, and lies in the river. A second later a wave comes in through the ground and reaches the player at 8 to 9 s. The giants halt and look up at it.
- **By itself:** a Tyrannosaurus comes out of the plain on the left and walks past the player, between the herds and the board, every 60 to 110 s and on combos from 4; a shooting star every 28 to 70 s; the comet's blue tail breaks off now and then; rings on the river; gusts in the ferns; the plume.

## What is in the folder

| Layer, in this order | Component and files | Dots at High | Draw calls |
|---|---|---|---|
| `land` | `giantsLand`: `land.ts`, `valley.ts` | (125,668 triangles of land, 3,960 of river) | 2 |
| `sky` | `giantsSky`: `sky.ts` | 14,500 | 2 |
| `plume` | `giantsPlume`: `plume.ts` | 3,900 | 1 |
| `comet` | `giantsComet`: `comet.ts`, `cometPhysics.ts` | 34,600 | 2 |
| `fragments` | `giantsFragments`: `fragments.ts`, `breakup.ts` | 5,700 | 1 |
| `herds` | `giantsHerds`: `herds.ts`, `gait.ts` | 9,900 | 1 |
| `titans`, `horned`, `duckbills`, `armoured`, `hunter`, `flyers` | the engine's `model`, in dots | 215,000 | see PERFORMANCE.md |
| `palms`, `broad-leaves`, `tree-ferns`, `fern-scans` | the same | 97,000 | |
| `ferns` | `giantsFerns`: `ferns.ts` | 65,600 | 1 |
| `mist` | `giantsMist`: `mist.ts` | 18,000 | 1 |
| `spores` | `giantsSpores`: `spores.ts` | 7,600 | 1 |
| `fireflies`, `pollen` | the engine's | 400 and 1,500 | 2 |

`shared.ts` holds what the layers share within one built world: the colours of the sky, the haze, the last heavy steps, the rings, where the giants are, the wave through the ground, the light of a clear (`frontLight`) and of a step (`tremor`), and the corrections for the night (`throughTheNight`, `keepDark`).

**Tests:** `valley`, `cometPhysics`, `breakup`, `gait` are the plain numbers; `twins` works the shader's own expressions out on the CPU and compares them with the TypeScript; `meadow` what grows and drifts where; `stage` the world built and played, what is heard, what the manifest asks for; `animals` the models against the ground they walk and stand on; `music` is the composer's.

## Numbers that depend on each other

- **The comet's place** (26.5, 10.5, 66) stands in the layer `comet` and in `fragments.comet` (tested). The river's bend is laid so that the comet is mirrored in it, and near ferns keep off that bank.
- **A herd** has its path, pace, halts and seed in the layer `herds` and again in the `model` layer of its name (tested). After a change in `herds` run `node --no-warnings docs/handoff/valley-of-giants/valley-tool.ts herds --write`; without `--write` it prints who comes how near to whom and to the plants.
- **The Tyrannosaurus' way** is laid in `hunter`, `pass.way`. No herd's path and no tall plant may come near it (tested in `animals`), as nothing else keeps it out of them; the planning tool prints how much air is left.
- **A pace and its clip:** `speed` against the clip's stride times the animal's scale. `inspect-world.ts --strides` prints the clip rates; they are near 1.
- `glow.trail` stays out of the herds' layers: it draws from the same seed as the moods of the walkers, and feet and footfalls would part.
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
- Followers closer together than about 0.09 of the path of the horned herd walked into each other. As they are now, 2.6 units of air is the least between any two in a quarter of an hour.
- The first pick for the Triceratops was rebuilt from a game, whatever its licence said. In its place stands a sculptor's own, which only stood: `scripts/skeleton.ts` gives it bones, `scripts/bake-clips.ts` its walk and its halts, and the Maiasaura's too.
- The dark body under the dots filled the whole card a leaf is cut out of: black squares. The engine cuts it out now.

## The models in it

All CC BY 4.0, listed in ASSET_LICENSES.md with their authors. Two units are a metre.

| Layer | Model | Clips used |
|---|---|---|
| `titans` (3) | Argentinosaurus | its own walk; `Graze`, `LookUp` baked |
| `horned` (5) | Triceratops | `Walk`, `Graze`, `LookUp` baked on a skeleton of ours |
| `duckbills` (4) | Maiasaura, repainted | `Walk`, `Graze`, `LookUp` baked on its own rig |
| `armoured` (2) | Sauropelta | its own walk; `Graze`, `LookUp` baked |
| `hunter` | Tyrannosaurus | `02_Walk` |
| `flyers` (3) | Pteranodon | `05_Soaring_Glide`, now and then `04_Flapping_Flight` |
| `palms`, `broad-leaves`, `tree-ferns` | Tropical Plants Pack, by the names of its parts | |
| `fern-scans` (8) | a scanned fern | |

To bake a clip again: import the model anew (`fetch-sketchfab.ts … --zip`), then `node scripts/bake-clips.ts <name>`.

## For the documents

*Valley of Giants. The last morning before the comet: herds of giants on a plain of dotted ferns. New in it: a comet placed grain by grain by its physics, which grows through the run; footfalls of real gaits that move dew, ferns, mist and river; a QUAD breaks pieces off the comet, the sky lights up behind the volcanoes, and seconds later a wave comes in through the ground.*

How it answers the music: `body` breathes in the comet's head and the glow of the mist; `swell` in its dust tail and the veil over the plain; `motion` drives the wind in the ferns, the kinks of the blue tail and the drift of the pollen; `flux` stirs the mist; `detail` lights the blue tail, spores, pollen and the glints on the river; `shimmer` the stars' twinkle and the dew; `accent` the dew of the footfalls; `intensity` moves the plume; `tension` raises the wind through a build; `calm` brings fireflies and the Milky Way. A drop breaks the comet's blue tail off and sends a wave through the mist; a peak lights the comet's head, a new section the mist.

## Turning it

- **Brighter night:** `mist.night.light`, `ferns.night.tip`, `land.light.night.strength`, `sky.stars.brightness`, `sky.milkyWay.brightness`, the fireflies' `brightness`.
- **Stronger day:** `land.light.rose` and `gold`, `sky.gold`, `sky.dawn.strength`, `ferns.gold.tip`, `comet.day`.
- **Calmer:** `ferns.sway.wind`, `ferns.gusts`, `mist.drift`, `mist.billow`, `every` in `living.json`.
- **Giants felt more:** `herds.dew.brightness`, `herds.step`, `mist.parted`, `ferns.tremor`; heard more: `herds.voices`, each herd's `sound`.
- **Clear:** `ferns.clearWave`, `land.clearWave`, `PASSING` in `shared.ts`.
