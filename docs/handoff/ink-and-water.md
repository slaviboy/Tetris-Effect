# Handoff: Ink and Water

`content/stages/ink-and-water/`, order 28, blocks cinnabar (`#e8402a`), track "One Breath of Ink" (56 BPM). **Finished as code** (24 December 2026, second pass: the mountains are no longer level dots of ink but paintings of real cliffs, and the picture has colours): every state has been looked at on both backends, at 21:9 and 16:9, at Low, with reduced motion, in the menus and with stand-in models in all six places; tests, `slots.json` and `assets.json` are written. Left for the test phase: the real game with its track, GPU time, thumbnail, the six models.

`stage.json` is the source; only the mountains' picture has a generator. What is the same for every world is in [making-a-world.md](making-a-world.md).

## The idea it was written from

> A landscape painted on silk while you play. It begins at night, silver on indigo; a wet front turns it into ink on gold, then the mineral colours are laid, and at the end the moon's disc is a red sun. The dots are what a painter sets last (moss along the crests), what moves (water in the flutes, ink in the lake), and the cranes.

## What the player sees

- **Night:** two great fluted cliffs in silver strokes on indigo, a far coast behind the board, a silver moon with its road on the lake, a fall on each side, pale smoke unfolding in black water, a little gold dust.
- **Through the run** a wet front soaks inwards from the edges through a blue-green wash: silver goes out, ink and gold silk come up. An islet is painted at 0.3 on the left and at 0.6 on the right. From about 0.3 to 0.8 the colours are laid: azurite heights, malachite slopes, ochre feet; cinnabar soaks up into the moon's disc.
- **Day:** a blue-green landscape on gold leaf. Behind the board a deep pool of the night stays, and the lake is deep along the lower edge. In the menus, where there is no board, the pool goes and the four towers stand.
- **Lock:** a drop falls into the lake on that side, rings spread, the ink rolls up into a ring, bulges into lobes and breaks up. **Clear:** a wet brush runs out over the mountains, and behind it water pours down every flute. **QUAD:** six cranes rise past the moon, leave over the top and come down on the other side; a dry stroke of mist is drawn after them and leaves a new tower (four, in turn).
- **By itself:** the two falls, mist in level banks with a clear edge, moss moved by the air, a drop every 7 to 13 s, four far cranes every 55 to 100 s.

## What is in the folder

| Layer, in this order | Component and file | At High | Draw calls |
|---|---|---|---|
| `paper` | `inkPaper`, `paper.ts`: silk, moon and sun, lake | | 1 |
| `mountains` | `inkMountains`, `mountains.ts`: nine painted cards in four lots of distance, each lot black first and then its light | 20,000 moss, 620 stars, 26,000 drops | 4 to 8, and 2 |
| `lake` | `inkWater`, `water.ts` | 14,000 | 1 |
| `blooms` | `inkPlumes`, `plumes.ts` | 30,000 | 1 |
| `cranes` | `inkCranes`, `cranes.ts` | 36,800 | 1, when there are any |
| (the models) | `inkFigures`, `figures.ts`: registered, not in the manifest | | 1 each |

About 127,400 dots. Shared: `sheet.ts` (the turning, the pool of night, mist, strokes, clocks), `cards.ts` (where each card stands, its likeness in the lake, the land for what is put on it), `moss.ts` and `runs.ts` (what lives on the cards), `vortex.ts` and `drops.ts` (ink in water), `flight.ts` and `crane.ts` (the QUAD), `body.ts` and `way.ts` (figures).

**Tests** (146 with the engine's own checks): `twins` works the shaders' expressions out on the CPU, textures and all, and compares them with the plain functions; it also measures what the player sees (dark behind the blocks in every state, how much mist hides). `stage` builds the world, plays a run with five QUADs and lets go of it. `cards`, `dots`, `sheet`, `flight`, `vortex`, `figures`; `music` is the composer's.

## Numbers that depend on each other

- **A card stands in the lake by itself:** it is let down until its shoreline is the water's at its distance. Change `distance`, `scale` or `az` freely; the likeness follows. `from` says where it comes out of the empty silk towards the board.
- **Lots** (`LOTS` in `mountains.ts`: 500, 250, 140): cards in one lot must not cover each other, because the light of what lies behind must be there before the black of what stands before it. `cards.test.ts` holds it.
- **The falls** are named by the number of a run (`runs.falls`). The numbers change when the script paints a card anew.
- The pool of night (`sheet.valley`: 12 to 24 degrees, depth 2.1) is what the blocks are read against; two tests measure it.
- `clearWave` (near 20, travel 2.4) moves the moss and the lake; the wet brush has its own way (`BRUSH` in `sheet.ts`).

## What was tried and did not work

- Mountains as level dots, whatever their number: from the player's seat they stayed noise. Real cliffs, painted once, are read at a glance.
- One black pass under all cards: soft edges left black holes in what stood behind. Hence the lots.
- Mist that thins out softly: brown over black rock. It has a clear edge, and low down it takes the rock away instead of covering it.
- A line of black ink pushed along by the front: the silk looked burnt. The gold comes up through the pool's own blue-green.
- Cranes in ink outlines: noise. They are thick white with black feathers.

## Painting the mountains again

`python -I scripts/ink_and_water_mountains.py fetch assets/external/usgs/na-pali`, then `land`, `paint <work> <card> …`, `pack` (its head explains them). The heights are the USGS's measurements of the Na Pali coast (public domain); every tile's address is in `assets/external/usgs/na-pali/source.json`.

## The places for models

`slots.json`: `koi` (five, two ways), `boat` (in the moon's road, with a lantern), `pine` (on the left islet), `pavilion` (on the ridge under the moon), `bamboo` (both edges), `dragon` (perfect clear, progress 0.9, a combo of 7). They use `inkFigures`, not the `model` layer, because a figure has to turn from silver to colour where the wet front passes it. Set `turn`, `count` and `dot` for each real model. The world stands without them.
