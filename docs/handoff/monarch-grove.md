# Handoff: Monarch Grove

`content/stages/monarch-grove/`, order 46, blocks tangerine (`#ff9a24`), track "The Trees Are Breathing" (184 BPM, six beats a bar). **Finished as code** (24 December 2026, second pass, which changed its look from the ground up): every state has been looked at on both backends, at 21:9 and 16:9, at Low and with reduced motion; tests, `slots.json` and `assets.json` are written. Left for the test phase: the real game with its track, GPU time, thumbnail, the one model.

`stage.json` is the source; there is no generator. What is the same for every world is in [ADDING_LEVELS.md](../../ADDING_LEVELS.md).

## The idea it was written from

> A cold mountain forest at three thousand metres where millions of monarch butterflies pass the winter. They hang so thickly that trunks and boughs disappear under them. At night the clusters breathe: wings open and close in slow waves that run through thousands of insects. When the sun touches a tree, it wakes: the whole tree goes from grey to orange, trembles and lifts into the air.

## What the player sees

- **The wood is a photograph:** Poly Haven's "Forest Slope" (CC0, Andreas Mischok), as sky and ground. The insects hang on the photograph's own firs and in garlands under boughs between them.
- **Night:** the wood in cold moonlight, mist between the trunks, and two curtains of folded wings with a warm light along their edges that opens and closes in slow waves, one every 7.83 s (four bars of the track).
- **Through the run** the sun comes down tree after tree, from the crown to the foot. The photograph around it lights up with it, its insects turn orange, tremble, and 42 % of them lift off, circle twice and settle. At 72 % of the run the great flight of a QUAD comes once by itself.
- **Day:** orange garlands, a quarter to a third of the insects in the air, streams between the trunks, drinkers on the wet floor, shafts of sun on both sides, blue-green depth behind the board.
- **Lock:** the nearest cluster on that side shivers and opens; 16 % of it let go and are back in three seconds.
- **Clear:** gold light runs out over the moss from the board and up into the crowns and stays for a second behind its front; where it comes, wings open and a share of them lifts off, flies a round and comes home.
- **QUAD or perfect clear:** a river of butterflies on each side comes out of the depth, passes the board, rounds the camera and returns over the crowns, for about 14 s.
- **By itself:** a gust or a small lift-off now and then, thicker mist, motes in the light.

## What is in the folder

| Layer, in this order | Component and files | At High | Draw calls |
|---|---|---|---|
| `sky` | engine: panorama (`forest_slope_band.webp`) with a sharp crop in front (`forest_slope_detail.webp`) | | |
| `rays-left`, `rays-right` | engine: `godRays`, by day only | | |
| `mist` | `groveMist`: `mist.ts` | veils in two banks | 1 |
| `monarchs` | `monarchSwarm`: `swarm.ts` with `anatomy.ts`, `grove.ts`, `motion.ts`, `light.ts`, `director.ts`, `wood.ts` | 18,455 insects, 153,256 vertices | 4, and 2 for the wood |
| `motes` | engine: `particles` | | |

Insects by quality: 6,411 at Low, 18,455 at High, 26,821 at Ultra. An insect is two panes on one hinge with the pattern of the project's scanned monarch, set in fine dots in the shader.

**Tests** (171 with the engine's own checks): `anatomy`, `grove`, `motion`, `light`, `director`, `mist` are the plain numbers; `wood` works the shader's own expressions out on the CPU and compares them with the TypeScript; `swarm` counts, buffers and a run played through; `stage` the world built, what the manifest asks for, the photograph against the grove; `slots` the place for the model; `music` is the composer's.

## Numbers that depend on each other

- **The photograph's turn** `PHOTO_AT` 0.5415 (`grove.ts`) is the panorama's `offset` in `stage.json` (tested). `PHOTO` lists its near trunks by azimuth, foot and width, read off the picture: turn or change the photograph, and all of them move.
- **The photograph's sun** [21.3, 42] degrees is `light.sunAt`, the `sun` of both `rays` layers and the `light` of the slot (tested).
- `habits.breathPeriod` 7.83 s is four bars of the track: 4 × 6 × 60 / 184. The director pulls the phase to `frame.music.phrase`.
- `against` in `wood.ts` is the inverse of the host's night grade for the skin over the photograph; `NIGHT` in `light.ts` that for the wings.
- `CLEAR_REST` 3 s and `LOCK_LASTS` 3.4 s (`director.ts`) are the times after which every insect is home again. Shorter, and they snap back.
- Colours of wings: stay below 0.78 (`BRIGHTEST`), or the tone curve bleaches orange to salmon.
- The two pictures are mended: the photograph's stitching seam in the sunlight is faded (a note is in `assets/external/polyhaven/forest_slope/source.json`). A fresh download has it again, to the lower right of the board.

## What was tried and did not work

- A forest of dots alone (needles and moss in dots, trees only what the insects cover): the floor read as water, the clusters as autumn leaves. The photograph solved all of it at once.
- Insects of 6 to 40 dots each: from the game's camera they were confetti. Two panes with the pattern in dots read as monarchs.
- A clear as a narrow band of light, weighted by its strength: one line could not be seen. Now the light stays behind the front and small clears are lifted (`BEHIND.lift`).
- Mist in blue: bands. Grey-green and faint.

## The place for a model

`slots.json`, one: `monarchs-close`, a few detailed monarchs close beside the board, in dots. Look for a rigged monarch with a flapping clip, CC0 or CC BY. The world stands without it.
