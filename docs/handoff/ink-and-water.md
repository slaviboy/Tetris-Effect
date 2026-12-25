# Handoff: Ink and Water

`content/stages/ink-and-water/`, order 28, blocks cinnabar (`#e8402a`), track "One Breath of Ink" (56 BPM). **Finished, with its models in** (24 December 2026): the mountains are paintings of real cliffs, and six figures stand and swim in the picture, painted as it is. Every state has been looked at on both backends and at Low, a clear and a QUAD as well.

`stage.json` is the source; only the mountains' picture has a generator. What is the same for every world is in [ADDING_LEVELS.md](../../ADDING_LEVELS.md).

## The idea it was written from

> A landscape painted on silk while you play. It begins at night, silver on indigo; a wet front turns it into ink on gold, then the mineral colours are laid, and at the end the moon's disc is a red sun. The dots are what a painter sets last (moss along the crests), what moves (water in the flutes, ink in the lake), and the cranes.

## What the player sees

- **Night:** two great fluted cliffs in silver strokes on indigo, a far coast behind the board, a silver moon with its road on the lake, a fall on each side, pale smoke unfolding in black water, a little gold dust.
- **Through the run** a wet front soaks inwards from the edges through a blue-green wash: silver goes out, ink and gold silk come up. An islet is painted at 0.3 on the left and at 0.6 on the right. From about 0.3 to 0.8 the colours are laid: azurite heights, malachite slopes, ochre feet; cinnabar soaks up into the moon's disc.
- **Day:** a blue-green landscape on gold leaf. Behind the board a deep pool of the night stays, and the lake is deep along the lower edge. In the menus, where there is no board, the pool goes and the four towers stand.
- **Lock:** a drop falls into the lake on that side, rings spread, the ink rolls up into a ring, bulges into lobes and breaks up. **Clear:** a wet brush runs out over the mountains, and behind it water pours down every flute. **QUAD:** six cranes rise past the moon, leave over the top and come down on the other side; a dry stroke of mist is drawn after them and leaves a new tower (four, in turn).
- **Life:** five koi, white and cinnabar, swim under the surface and faster while the strings are plucked. A boat with a lit lantern rocks in the moon's road, an old pine stands on the left islet, bamboo leans in from both edges, and a pagoda is painted on the right ridge at 0.34. The dragon comes when the music drops, for a perfect clear, a combo of 7 and at 0.9: a body of 74 units that winds through the mist.
- **By itself:** the two falls, mist in level banks with a clear edge, moss moved by the air, a drop every 7 to 13 s, four far cranes every 55 to 100 s.

## What is in the folder

| Layer, in this order | Component and file | At High | Draw calls |
|---|---|---|---|
| `paper` | `inkPaper`, `paper.ts`: silk, moon and sun, lake | | 1 |
| `mountains` | `inkMountains`, `mountains.ts`: nine painted cards in four lots of distance, each lot black first and then its light | 20,000 moss, 620 stars, 26,000 drops | 4 to 8, and 2 |
| `lake` | `inkWater`, `water.ts` | 14,000 | 1 |
| `blooms` | `inkPlumes`, `plumes.ts` | 30,000 | 1 |
| `cranes` | `inkCranes`, `cranes.ts` | 36,800 | 1, when there are any |
| `koi`, `dragon` | `inkFigures`, `figures.ts`: in dots | 8,000 and 16,000 | 1 each, the dragon only when it is there |
| `boat`, `pine`, `pavilion`, `bamboo` | `inkFigures` with `brush.ts`: the model's surface laid on | 240 (the lantern) | 7, 4, 6 and 4 |

About 151,600 dots. Shared: `sheet.ts` (the turning, the pool of night, mist, strokes, clocks), `cards.ts` (where each card stands, its likeness in the lake, the land for what is put on it), `moss.ts` and `runs.ts` (what lives on the cards), `vortex.ts` and `drops.ts` (ink in water), `flight.ts` and `crane.ts` (the QUAD), `body.ts`, `brush.ts` and `way.ts` (figures).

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

## The models in it

Every figure is painted in the world's own ink (`inkFigures`, not the `model` layer), because it has to turn from silver to colour where the wet front passes it, and has to be lost in the same mist as the rock it stands on. **What lives is drawn in dots; what stands is laid on with a brush** (`"drawn": "brush"`: the model's own surface, first black, then its light, as the mountains are): leaves, roofs and a hull are known by their outline, and in dots the bamboo was a swarm, the pagoda a fir tree and the boat a pale cloud.

| Layer | File | What it is |
|---|---|---|
| `koi` | `koi-kohaku.glb` | five under the surface, two ways round; shell white with cinnabar. The author's koi swims in a turn, so it was laid out straight |
| `boat` | `river-boat.glb` | a long Vietnamese river boat in the moon's road. Its lantern is ours: an egg of 240 dots on a pole (`lamp.lantern`), and its light falls on the hull |
| `pine` | `old-pine.glb` | a bonsai pine without its pot, 10.5 units high, on the left islet; its flat pads of needles over a bent trunk are how such a tree is painted |
| `pavilion` | `pagoda.glb` | the five-storied pagoda of Zentsuji, 18 units high, on the ridge under the sun; painted at 0.34 of the run. Its 1.2 million triangles are fused into 30,000 (`--far`), its wood is cinnabar, its roofs ink, its base white |
| `bamboo` | `leaning-bamboo.glb` | three canes of ten, close to the eye at both edges |
| `dragon` | `long-dragon.glb` | called by the music's drop, a perfect clear, a combo of 7 and the end of a run. A sculpt without a skin: `carve` makes its back ink, its belly, horns, beard and claws white and its crest cinnabar. Laid out straight, its body drawn together to 62 % |

- **`levels`** are the luminances between which a model's colours turn from ink into white; **`red`** is how far what is red on it is painted in the sun's cinnabar. Both are the same for dots (`paintsFor`, `way.ts`) and for the brush (`toneNodes`, `brush.ts`); `figures.test.ts` compares them.
- **The black under a brushed surface steps back by one unit of depth and no more** (`polygonOffset` in `brush.ts`). With a slope factor the light of the rafters behind a rafter came on top of its own, and the pagoda was pink.
- **A canes' or a boat's place** is easiest to find with `node scripts/view-world.ts ink-and-water day night`; how it is lit from close by, with `close --layer boat --centre`.
- **The first pagoda and the first pine were thrown out:** the pagoda's page said nothing, but its author's other uploads were buildings of an online game; the pine came from a collector of other people's models (REAL_ASSET_PIPELINE.md, "Sketchfab models").

How each was imported (all with `node scripts/fetch-sketchfab.ts <uid> <name>`; the uids are in their `source.json`):

- `koi-kohaku`: `--max-texture 1024 --straighten "-0.432,0,0.325;-0.35,0.012,0.44;-0.245,0.024,0.552;-0.13,0.022,0.615;0,0.015,0.645;0.11,0.006,0.64;0.2,0,0.585;0.267,-0.005,0.494;0.33,-0.012,0.36;0.40,-0.02,0.166"`
- `river-boat`: `--max-texture 1024 --stand`
- `old-pine`: `--max-texture 512 --max-triangles 48000 --stand --without "color_969696_texture_19_green_stained_wood_pine_PBR_texture-seamless,color_969696_texture_5_rock_moss_texture-seamless" --paint "color_969696_texture_final_texture=#4a464c,color_969696_texture_BarkDecidious0194_1_download600=#4a464c"` (its trunk has a texture seam at every triangle: only without the texture can it be simplified)
- `pagoda`: `--without "Ground*,*Fuutaku*,Kidan_Gibousy*" --far 40000 --stand --paint "*Wall*=#a8321e,*Kumimono*=#a8321e,*Taruki*=#a8321e,*Sumigi*=#a8321e,*Gibousyu*=#a8321e,*idan*=#cfcac0"`
- `leaning-bamboo`: `--max-texture 512 --stand --nearest "<points up the three canes>|<points up the other seven>"`
- `long-dragon`: `--max-triangles 140000 --straighten "-233,400,2005;-210,429,1200;-148,467,-1200;1,603,-6000;62,657,-8400;174,776,-12000;185,790,-12434" --shorten 1700,0.62`
