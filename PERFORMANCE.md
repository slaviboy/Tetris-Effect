# Performance

All numbers here are measured with `npm run perf`, never estimated.

## How the benchmark works

`npm run perf` plays Zen with the built-in AI in Google Chrome, using the machine's real GPU. It covers every combination of resolution, quality preset, graphics backend and stage, then saves a JSON report to `perf-results/`.

| Setting | Detail |
|---|---|
| Frame rate | Runs uncapped (`--disable-gpu-vsync --disable-frame-rate-limit`), so fps shows headroom rather than the display limit. |
| GPU time | WebGPU timestamp queries over all passes in a frame. Shown as n/a on WebGL 2. |
| CPU time | Timing per subsystem: scene update and render encoding. |
| 4K measurement | A 1920×1080 viewport at device pixel ratio 2, which renders 3840×2160 pixels. |

**What "Ultra" means in the older tables.** Until 2026-12-24 a change of the quality settings did not reach the world on screen (it came back from the cache as it was), and the benchmark measures High first. So in every section measured before that day the Ultra cells show a world **built at High** under Ultra's resolution (1.25 times), shadows and post-processing. At its real Ultra a world has about twice the dots, grass and copies (1.4 for the detail times 1.5 for the particle density). The fault is fixed, and `scripts/perf.ts` now waits until the world asked for is alone on screen, built for the preset asked for, before it settles and measures. The matrix in [BACKGROUND_PERFORMANCE_REPORT.md](BACKGROUND_PERFORMANCE_REPORT.md) was taken at one preset a run and is not affected.

**Test system:** AMD Radeon RX 9070 XT (RDNA 4), Ryzen 7 5800X3D, 32 GB RAM, Windows 10, Chrome 156, three r187.

**All 23 worlds after the living-environment work (2026-11-04):** see [BACKGROUND_PERFORMANCE_REPORT.md](BACKGROUND_PERFORMANCE_REPORT.md).
- It has a back-to-back before-and-after comparison (equal within noise) and a settled per-world matrix (`--settle 8000`).
- The tables below were measured with the old fixed 2.5 s settle. For a world measured right after a heavy one, that can include part of the previous world's crossfade.

## Baseline — Milestone 3 (board only, before stage environments)

Measured 2026-11-02 with `npm run perf -- --quick --seconds 6`.

| Backend | Resolution | Preset | FPS (uncapped) | p95 frame | GPU time |
|---|---|---|---|---|---|
| WebGPU | 2560×1080 | High | 907 | 1.60 ms | 0.20 ms |
| WebGPU | 2560×1080 | Ultra | 517 | 2.50 ms | 0.29 ms |
| WebGPU | 3840×2160 | High | 380 | 2.90 ms | 1.05 ms |
| WebGPU | 3840×2160 | Ultra | 306 | 3.70 ms | 0.87 ms |
| WebGL 2 | 2560×1080 | High | 551 | 2.40 ms | n/a |
| WebGL 2 | 2560×1080 | Ultra | 448 | 2.80 ms | n/a |
| WebGL 2 | 3840×2160 | High | 302 | 3.70 ms | n/a |
| WebGL 2 | 3840×2160 | Ultra | 255 | 4.30 ms | n/a |

**Reading the numbers:** the board and post-processing chain together cost well under 2 ms of frame time even at 4K Ultra. That leaves a large budget for the stage environments added in Milestone 4. Later sections record per-stage results.

## All worlds — Milestone 10

Measured 2026-11-03 with `npm run perf -- --quick --seconds 5 --stages <all 13 worlds>`, the AI playing Zen, uncapped frame rate. Raw data: `perf-results/perf-2026-11-03T03-40-13-990Z.json` (not committed; regenerate with the same command).

Each cell is **fps (p95 frame time in ms)**; WebGPU cells add **· GPU time in ms** from timestamp queries.

### WebGPU

| World | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|
| alpine-horizon | 529 (2.1) · 1.2 | 338 (3.6) · 2.1 | 191 (5.5) · 3.6 | 138 (7.7) · 4.4 |
| ancient-garden | 523 (2.5) · 1.1 | 360 (3.4) · 1.4 | 204 (5.3) · 3.3 | 147 (7.1) · 3.9 |
| celestial-drift | 434 (2.6) · 1.6 | 280 (5.3) · 2.7 | 134 (7.9) · 5.9 | 108 (9.7) · 6.6 |
| ember-core | 362 (3.9) · 2.1 | 241 (6.0) · 3.4 | 140 (7.4) · 5.6 | 93 (11.4) · 9.7 |
| ember-foundry | 491 (2.2) · 0.8 | 380 (3.5) · 1.1 | 244 (4.3) · 2.5 | 165 (6.6) · 3.3 |
| enchanted-wilderness | 491 (2.4) · 1.3 | 288 (7.8) · 2.2 | 180 (5.8) · 3.9 | 136 (7.9) · 4.4 |
| folded-sky | 669 (2.4) · 0.8 | 360 (7.3) · 1.2 | 249 (4.3) · 2.4 | 160 (6.7) · 3.5 |
| frozen-kingdom | 482 (2.3) · 1.3 | 301 (4.0) · 2.3 | 177 (5.9) · 4.0 | 127 (8.2) · 6.9 |
| future-nights | 580 (2.0) · 1.1 | 341 (3.5) · 2.1 | 203 (5.7) · 3.4 | 137 (7.8) · 4.3 |
| luminous-tide | 498 (3.9) · 1.1 | 333 (3.8) · 1.6 | 185 (5.7) · 3.8 | 132 (7.9) · 6.6 |
| moving-sands | 610 (1.9) · 0.9 | 377 (3.6) · 1.2 | 244 (4.4) · 2.5 | 162 (6.5) · 3.4 |
| northern-lights | 361 (3.1) · 2.1 | 238 (4.7) · 3.3 | 140 (7.4) · 5.5 | 93 (11.2) · 9.6 |
| the-abyss | 273 (4.0) · 2.9 | 192 (5.9) · 3.8 | 110 (9.4) · 7.3 | 73 (14.4) · 11.1 |

### WebGL 2

| World | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|
| alpine-horizon | 314 (5.1) | 266 (4.6) | 164 (9.1) | 134 (8.6) |
| ancient-garden | 323 (4.0) | 267 (5.4) | 170 (7.1) | 143 (9.0) |
| celestial-drift | 272 (5.0) | 222 (5.7) | 131 (10.3) | 101 (12.3) |
| ember-core | 252 (6.3) | 210 (5.7) | 126 (10.3) | 93 (12.7) |
| ember-foundry | 325 (3.7) | 256 (5.6) | 175 (7.4) | 144 (8.1) |
| enchanted-wilderness | 295 (4.3) | 251 (4.7) | 152 (8.7) | 128 (9.5) |
| folded-sky | 377 (4.3) | 299 (5.3) | 191 (7.5) | 153 (8.5) |
| frozen-kingdom | 286 (5.0) | 241 (5.7) | 151 (8.7) | 124 (8.9) |
| future-nights | 340 (4.8) | 264 (5.8) | 169 (8.0) | 135 (10.1) |
| luminous-tide | 322 (4.9) | 257 (5.5) | 162 (7.6) | 123 (9.3) |
| moving-sands | 339 (4.7) | 283 (4.4) | 188 (6.6) | 153 (9.0) |
| northern-lights | 251 (5.2) | 199 (7.1) | 124 (9.0) | 91 (12.2) |
| the-abyss | 205 (6.6) | 175 (7.7) | 103 (12.2) | 74 (15.2) |

**Reading the numbers:**

- At the owner's display (2560×1080, 144 Hz) every world stays far above the refresh rate on both backends. The heaviest world, The Abyss on Ultra, runs at 192 fps on WebGPU with a 5.9 ms p95 frame time; on WebGL 2 at 175 fps.
- At 4K (3840×2160) every world stays above 60 fps on Ultra. The heaviest are The Abyss (73 fps WebGPU, 74 fps WebGL 2), Northern Lights and Ember Core (93 fps). Most worlds run above 120 fps at 4K Ultra, so 4K at 120 Hz is reachable on High or with dynamic resolution, not guaranteed on Ultra.
- GPU time dominates at 4K (up to 11.2 ms on Ultra in The Abyss). Per-layer GPU costs were not profiled; the heaviest worlds are the ones with the most full-screen environment layers and particles.
- WebGL 2 is slower at low resolution (more CPU-side draw overhead) and roughly on par at 4K, where the GPU is the limit on both.
- 2560×1440 was not part of this quick matrix; it sits between the two measured resolutions. Run `npm run perf` without `--quick` for low/medium presets and 1440p.
- VR performance in a headset has not been measured (no headset was available); see VR_TESTING.md.

## The three new worlds — 2026-12-22

Measured with `node scripts/perf.ts --quick --stages golden-steppe,coral-shallows,mirror-flats --settle 8000` (5 s a cell, the AI playing Zen, uncapped), while the machine was otherwise in light use. Raw data: `perf-results/perf-2026-12-22T16-16-29-073Z.json` (not committed).

Each cell is **fps (p95 frame time in ms)**; WebGPU cells add **· GPU time in ms**.

| World | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| golden-steppe, grass as first built | WebGPU | 167 (7.3) · 4.8 | 153 (7.2) · 5.2 | 82 (14.5) · 9.9 | 68 (16.6) · 12.6 |
| golden-steppe, grass as first built | WebGL 2 | 70 (18.5) | 75 (16.6) | 54 (25.8) | 61 (19.7) |
| golden-steppe, grass lit per vertex and planted nearest first | WebGPU | 284 (4.5) · 2.5 | 250 (4.7) · 3.1 | 118 (9.1) · 6.5 | 110 (9.6) · 7.9 |
| golden-steppe, grass lit per vertex and planted nearest first | WebGL 2 | 132 (8.3) | 114 (10.5) | 76 (15.2) | 93 (11.7) |
| mirror-flats | WebGPU | 443 (2.6) · 1.4 | 308 (4.0) · 2.4 | 169 (7.8) · 3.8 | 105 (13.3) · 7.3 |
| mirror-flats | WebGL 2 | 164 (9.5) | 130 (12.4) | 126 (10.9) | 104 (15.6) |
| coral-shallows, before its reef | WebGPU | not kept | 333 (5.4) · 1.8 | not kept | 159 (7.0) · 5.3 |
| coral-shallows, before its reef | WebGL 2 | not kept | 163 (8.0) | not kept | 101 (16.9) |
| coral-shallows, with its reef | WebGPU | 221 (5.6) · 3.5 | 211 (5.3) · 3.9 | 108 (9.7) · 7.4 | 93 (11.2) · 9.8 |
| coral-shallows, with its reef | WebGL 2 | 116 (14.3) | 91 (16.0) | 76 (16.4) | 79 (14.0) |

- **Coral Shallows' first High cells are not kept.** It was measured straight after Golden Steppe, and its first cell at each resolution still counted the outgoing world (118 draw calls against 66 once it was alone), eight seconds of settling notwithstanding.
- **The High cells of Mirror Flats are really Coral Shallows** (found on 2026-12-24, by their 61 draw calls against the 81 to 84 of its Ultra cells): a game started right after a change of preset ran in the world before it. Its right numbers are in the table of the 26 older worlds below.
- **The reef costs Coral Shallows about a third of its frame rate.** Measured alone later the same day (`--stages coral-shallows`, raw data `perf-results/perf-2026-12-22T16-34-52-521Z.json`): twelve coral mounds and fifteen sea fans from the downloaded models, about 1.4 million triangles in all (two of the mound models would not simplify below 312,000 and 179,000 triangles), three schools of fish, and the water's light and haze on each.
- **Golden Steppe was the heaviest world as first built**, and the `grass` layer was why: 200,000 blades at High (280,000 at Ultra), twelve vertices each, drawn unsorted and shaded pixel by pixel (three noise lookups and the clear front in every fragment), about half the cost being fill. It fell below 60 fps at 4K High on WebGL 2. The grass was then changed to be lit once per vertex, to take each blade's dryness from the planting and to be planted nearest first, so far blades fail the depth test before they are shaded: measured alone the same day (`--stages golden-steppe`, raw data `perf-results/perf-2026-12-22T16-50-48-910Z.json`), 1.4 to 1.9 times the frame rate, with the same picture.

## Blackwater — 2026-12-22

Measured with `node scripts/perf.ts --quick --stages blackwater --settle 8000` and again with `--settle 14000 --progress 1` (the option was added for this: it holds the world as far into a run as given, so everything that arrives with the run is there). 5 s a cell, the AI playing Zen, uncapped. **The machine was not idle**: other programs' test runs were using it at the same time, so read these as a lower bound; the GPU times are the steadier figures. Raw data: `perf-results/perf-2026-12-22T21-28-45-623Z.json` and `perf-2026-12-22T21-32-01-662Z.json` (not committed).

Each cell is **fps (p95 frame time in ms)**; WebGPU cells add **· GPU time in ms**.

| State of the run | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| the start (night; the hammerheads and most of the lantern ring not yet arrived) | WebGPU | 385 (3.2) · 0.6 | 396 (3.2) · 0.8 | 165 (9.2) · 2.2 | 220 (6.3) · 2.1 |
| the start | WebGL 2 | 258 (5.2) | 239 (6.7) | 121 (11.3) | 123 (10.2) |
| everything arrived (`--progress 1`) | WebGPU | 280 (5.0) · 0.8 | 297 (4.4) · 1.0 | 225 (5.9) · 2.5 | 260 (5.4) · 2.4 |
| everything arrived | WebGL 2 | 159 (11.1) | 128 (11.2) | 122 (10.4) | 101 (15.7) |

- **It is a light world for the GPU**: 0.6 to 2.5 ms, because nearly everything in it is additive points on black (132,580 of them in its manifest, the manta that passes on a QUAD included, before the quality preset scales the counts) and there is no terrain, water or shadow. The frame time is the CPU's (88 to 96 draw calls with everything arrived, each animated model posing its skeleton), which is also why the cells are noisy under load: a High cell came out slower than its Ultra neighbour more than once.
- The lowest cell is 101 fps (WebGL 2, 4K Ultra, everything arrived).

## Savanna Dawn — 2026-12-23

Measured with `node scripts/perf.ts --quick --stages savanna-dawn --settle 14000 --progress 1` (the daylight up: cloud, eagles and the sun are there; 5 s a cell, the AI playing Zen, uncapped). **The machine was not idle**: other programs' agents and test runs were using it, so read these as a lower bound; the GPU times are the steadier figures. Raw data: `perf-results/perf-2026-12-23T02-13-34-423Z.json`, and `perf-2026-12-23T02-15-23-145Z.json` for the repeated WebGL 2 row (not committed).

Each cell is **fps (p95 frame time in ms)**; WebGPU cells add **· GPU time in ms**.

| Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|
| WebGPU | 162 (9.6) · 2.8 | 207 (7.0) · 3.1 | 103 (12.4) · 7.0 | 113 (10.6) · 6.8 |
| WebGL 2 | 123 (9.4) | 117 (9.8) | 46 (29.4) | 67 (21.4) |
| WebGL 2, the 4K cells again, each preset twice (6 s a cell) | | | 50 (28.1), 67 (16.7) | 58 (22.9), 58 (18.6) |

- **At the owner's display it is above the refresh rate on WebGPU** (162 and 207 fps at 2560×1080) and at about 120 fps on WebGL 2.
- **WebGL 2 at 4K is the weak cell: 46 to 67 fps over six measurements**, around 60 and not reliably above it on a machine that was busy. It is the slowest 4K figure of the worlds added since 2026-12-22; it has not been measured on an idle machine.
- **The world is 133 to 141 draw calls**, most of them its solid models: 16 acacias and a baobab (39 draws), and 25 animals that each pose a skeleton every frame (five elephants, three giraffes, twelve zebras, a lion of nine meshes, a rhinoceros, three eagles; four more zebras wait out of sight for a QUAD), about 900,000 triangles before the grass.
- **Where the GPU time goes** (4K High on WebGPU, measured by leaving one thing out at a time against the dev server, single 4 s cells): the grass about 2.2 ms, all the models about 1.2 ms, the cloud 0.5 ms, the terrain's shade pools and patches 0.6 ms.
- **The sky's noise was the largest single cost and was taken out.** As first built the sky carried a drifting cloud noise (its `nebula`, seven octaves) and a Milky Way for the night (nine octaves, computed in daylight too): 1.7 ms and 1.8 ms at 4K, of a 10.5 ms frame (54 fps at 4K Ultra on WebGPU, 48 at 4K High on WebGL 2 in the first matrix, `perf-2026-12-23T01-49-17-572Z.json`). Without them the frame is 7.0 ms; the night sky keeps its stars and the day sky its cloud layer.
- Not measured: the start of a run on its own (night: fireflies instead of cloud and eagles), the Low and Medium presets, 2560×1440.

## The ten worlds of December, Savanna Dawn and Blackwater — 2026-12-24

Measured with `node scripts/perf.ts --quick --stages <four worlds> --settle 5000 --seconds 4 --progress 1` in three runs of four worlds (full light, everything that arrives with the run there; 4 s a cell, the AI playing Zen, uncapped), **with the worlds really built for their preset** (see "How the benchmark works"). The machine was not idle: other programs were using it, so read these as a lower bound; the GPU times are the steadier figures. Raw data: `perf-results/perf-2026-12-24T05-03-40-701Z.json`, `perf-2026-12-24T05-10-28-589Z.json`, `perf-2026-12-24T05-18-07-244Z.json`, `perf-2026-12-24T05-23-57-015Z.json` for Monsoon Terraces and `perf-2026-12-24T06-17-08-526Z.json` for Blackwater as they are now (not committed).

Each cell is **fps (p95 frame time in ms)**; WebGPU cells add **· GPU time in ms**.

| World | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Monsoon Terraces | WebGPU | 321 (4.5) · 2.0 | 302 (5.0) · 2.4 | 150 (8.4) · 4.7 | 145 (8.8) · 5.6 |
| Monsoon Terraces | WebGL 2 | 178 (8.3) | 161 (8.5) | 132 (12.2) | 122 (11.7) |
| Night Train | WebGPU | 594 (2.7) · 0.7 | 620 (2.5) · 0.9 | 224 (5.6) · 2.4 | 312 (4.4) · 2.2 |
| Night Train | WebGL 2 | 273 (5.7) | 264 (5.5) | 172 (6.8) | 184 (6.0) |
| Echo Hollow | WebGPU | 360 (4.9) · 1.3 | 434 (3.8) · 1.3 | 166 (8.2) · 3.9 | 203 (6.6) · 3.7 |
| Echo Hollow | WebGL 2 | 211 (8.4) | 248 (4.6) | 144 (8.1) | 160 (7.6) |
| Star Atlas | WebGPU | 444 (3.7) · 1.2 | 316 (7.3) · 1.8 | 174 (8.3) · 3.3 | 156 (9.1) · 4.7 |
| Star Atlas | WebGL 2 | 216 (5.9) | 190 (8.0) | 147 (8.1) | 158 (7.0) |
| Event Horizon | WebGPU | 400 (3.7) · 1.4 | 484 (3.2) · 1.3 | 139 (10.2) · 4.9 | 171 (8.5) · 4.3 |
| Event Horizon | WebGL 2 | 248 (5.8) | 251 (5.3) | 123 (12.5) | 136 (9.6) |
| Valley of Giants | WebGPU | 363 (4.5) · 1.4 | 367 (4.7) · 1.9 | 188 (5.9) · 3.7 | 166 (8.3) · 4.9 |
| Valley of Giants | WebGL 2 | 211 (5.9) | 188 (6.0) | 142 (10.2) | 132 (11.4) |
| Sundog Coast | WebGPU | 231 (5.0) · 3.3 | 210 (6.7) · 4.0 | 103 (10.7) · 7.8 | 86 (15.1) · 10.4 |
| Sundog Coast | WebGL 2 | 141 (11.4) | 151 (8.3) | 97 (11.7) | 85 (14.3) |
| Monarch Grove | WebGPU | 456 (2.7) · 1.3 | 460 (3.0) · 1.5 | 180 (5.9) · 3.9 | 179 (6.5) · 4.3 |
| Monarch Grove | WebGL 2 | 247 (4.7) | 229 (5.2) | 146 (7.8) | 140 (8.3) |
| Painted Springs | WebGPU | 298 (3.9) · 2.3 | 287 (5.2) · 2.7 | 141 (9.5) · 4.9 | 131 (10.6) · 6.2 |
| Painted Springs | WebGL 2 | 168 (6.7) | 149 (7.7) | 116 (9.6) | 120 (9.4) |
| Ink and Water | WebGPU | 500 (2.3) · 1.2 | 388 (2.9) · 1.9 | 182 (7.2) · 3.5 | 154 (8.3) · 5.3 |
| Ink and Water | WebGL 2 | 228 (5.1) | 193 (5.9) | 138 (8.3) | 151 (7.3) |
| Savanna Dawn | WebGPU | 163 (9.6) · 3.6 | 165 (9.7) · 4.3 | 103 (11.2) · 7.6 | 98 (18.6) · 8.6 |
| Savanna Dawn | WebGL 2 | 264 (12.6) | 81 (15.3) | 76 (14.3) | 73 (15.1) |
| Blackwater | WebGPU | 391 (3.7) · 1.1 | 306 (4.4) · 1.5 | 182 (11.4) · 3.2 | 211 (6.0) · 3.3 |
| Blackwater | WebGL 2 | 229 (5.7) | 184 (6.9) | 126 (10.8) | 118 (10.2) |
| Monsoon Terraces, as first built | WebGPU | 148 (9.6) · 4.6 | 101 (13.4) · 8.2 | 74 (16.0) · 11.3 | 48 (23.4) · 19.3 |
| Monsoon Terraces, as first built | WebGL 2 | 156 (7.0) | 111 (10.8) | 80 (13.3) | 52 (21.2) |

- **At the owner's display (2560×1080 at 144 Hz) all twelve stay above the refresh rate on WebGPU, at Ultra too:** the ten new worlds at 210 fps and more, Savanna Dawn at 163 to 165. On WebGL 2 every cell of the new worlds is above 140 there.
- **At 4K Ultra on WebGPU** the slowest are Sundog Coast (86 fps, 10.4 ms of GPU time: snow, water and a sky full of ice crystals, all worked out per pixel) and Savanna Dawn (98 fps); the other nine new worlds run at 131 to 312.
- **Monsoon Terraces was the one heavy world as first built** (101 fps at 2560×1080 Ultra, 48 at 4K Ultra). Its sky, its forty-five mirrors of that sky and its mist asked `mx_noise_float` more than twenty times a pixel, some four hundred operations each. Read from a small volume instead (`bakedNoise`, SDK 1.10), and with the sky drawn after the land that covers most of it, the same picture takes 2.4 ms of GPU time instead of 8.2 at 2560×1080 Ultra: three times the frame rate. What is left is mostly the mist (1.0 ms of it, measured by taking one layer out at a time) and the land with its water (0.4 ms).
- **Ultra is often as fast as High** in the worlds drawn in points: twice the dots cost little beside the full-screen work, and the noise between cells is larger than the difference.
- **Savanna Dawn is the one that costs the CPU:** 318 draw calls (133 to 141 before its animals were drawn in dots), because each of its 34 dotted animals is a cloud of points, a body under it that hides what is behind it, and a skeleton posed every frame; 4.4 ms of render encoding.
- Not measured: the start of a run (night) on its own, the Low and Medium presets, the ten worlds with their models (they are not there yet; the dotted animals planned for Monsoon Terraces, Painted Springs and Valley of Giants will add draw calls of this kind).

## Wall of Sand — 2026-12-25

Measured with `node scripts/perf.ts --quick --stages wall-of-sand --settle 5000 --seconds 4` at the two moments that cost the most: `--progress 0.6`, the wall of dust towering over the whole width of the picture, and `--progress 0.72`, the board inside the storm. 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-25T17-50-04-389Z.json` and `perf-2026-12-25T17-51-41-485Z.json` (not committed). Cells as above: **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| The wall at its highest | WebGPU | 393 (2.9) · 1.7 | 333 (3.9) · 2.2 | 185 (6.1) · 3.6 | 147 (8.0) · 5.8 |
| The wall at its highest | WebGL 2 | 257 (4.6) | 251 (4.6) | 139 (8.4) | 132 (8.3) |
| Inside the storm | WebGPU | 357 (3.3) · 1.7 | 346 (3.3) · 2.2 | 159 (6.7) · 4.6 | 142 (7.8) · 6.1 |
| Inside the storm | WebGL 2 | 245 (5.0) | 226 (5.9) | 115 (11.8) | 111 (12.2) |

The wall is a body of dust followed step by step in the shader; it stays cheap because the steps are long where the air is clear and end where the dust is thick. 59 to 67 draw calls. Not measured: the Low and Medium presets, the bank of dust a QUAD sends over the plain.

## Alpine Horizon, rebuilt as real land — 2026-12-25

Measured with `node scripts/perf.ts --quick --stages alpine-horizon --settle 5000 --seconds 4` at `--progress 0.36` (first sun: mist, stars going out, the longest shaders) and `--progress 1` (day). 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-25T18-39-23-035Z.json` and `perf-2026-12-25T18-41-00-343Z.json`. Each cell is **fps (p95 frame time in ms) · GPU time in ms**. The rows of this level in the older tables are of the photograph it was before.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| First sun | WebGPU | 445 (3.2) · 1.3 | 380 (4.0) · 1.6 | 214 (5.2) · 2.8 | 224 (6.7) · 3.5 |
| First sun | WebGL 2 | 215 (5.5) | 212 (5.5) | 172 (6.8) | 159 (6.9) |
| Day | WebGPU | 478 (2.4) · 1.3 | 443 (2.6) · 1.6 | 221 (5.0) · 2.8 | 228 (6.5) · 3.4 |
| Day | WebGL 2 | 239 (4.8) | 238 (5.0) | 172 (6.5) | 168 (6.5) |

The mountains cost next to nothing: three small pictures, read a few times a point, however much land is in them. 12,000 trees, their mirrored twins and the near shore make 1.8 million triangles in 87 to 95 draw calls. Not measured: the Low and Medium presets, the light of a QUAD.

## Frozen Kingdom, rebuilt as real land and ice — 2026-12-25

Measured with `node scripts/perf.ts --quick --stages frozen-kingdom --settle 5000 --seconds 4` at `--progress 0` (night: the aurora, the longest shader of the level) and `--progress 1` (day: the sun through the ice). 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-25T19-31-02-214Z.json` and `perf-2026-12-25T19-32-36-663Z.json`. Each cell is **fps (p95 frame time in ms) · GPU time in ms**. The rows of this level in the older tables are of the photograph it was before.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 397 (7.4) · 1.5 | 324 (4.9) · 2.0 | 183 (6.3) · 3.6 | 161 (6.7) · 5.2 |
| Night | WebGL 2 | 233 (5.4) | 214 (6.1) | 143 (7.8) | 147 (7.7) |
| Day | WebGPU | 455 (2.6) · 1.4 | 396 (2.8) · 1.9 | 199 (5.3) · 3.3 | 179 (5.9) · 4.8 |
| Day | WebGL 2 | 235 (5.3) | 244 (4.9) | 148 (9.9) | 154 (7.4) |

About a million triangles in 51 to 61 draw calls: the scans of the ice front and the iceberg, drawn a second time in the lake. The aurora is worked out only while there is one. Not measured: the Low and Medium presets, a QUAD (the light in the ice, the aurora breaking up).

## Ancient Garden, rebuilt round a scanned cherry — 2026-12-25

Measured with `node scripts/perf.ts --quick --stages ancient-garden --settle 5000 --seconds 4` at `--progress 0` (night: the lanterns) and `--progress 1` (day: sun, and its spots under the tree). 4 s a cell, the AI playing Zen, uncapped, other programs building beside it. Raw data: `perf-results/perf-2026-12-25T21-12-35-103Z.json` and `perf-2026-12-25T21-14-29-111Z.json`. Each cell is **fps (p95 frame time in ms) · GPU time in ms**. The rows of this level in the older tables are of the photograph it was before.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 224 (5.8) · 3.2 | 188 (5.9) · 4.2 | 109 (10.0) · 7.1 | 86 (16.9) · 10.3 |
| Night | WebGL 2 | 109 (21.0) | 133 (11.8) | 95 (12.0) | 78 (20.7) |
| Day | WebGPU | 229 (5.0) · 3.2 | 193 (5.5) · 4.3 | 110 (12.0) · 7.2 | 86 (15.6) · 10.6 |
| Day | WebGL 2 | 182 (6.8) | 166 (6.9) | 90 (18.5) | 85 (13.1) |

About 2.0 million triangles in 97 to 107 draw calls, everything drawn a second time in the pond: the tree and its 11,000 strands of blossom are most of it. Not measured: the Low and Medium presets, a QUAD (15,000 more petals for nine seconds).

## Christmas Eve — 2026-12-26

Measured with `node scripts/perf.ts --quick --stages christmas-eve --settle 5000 --seconds 4` at `--progress 0.02` (night: thick snowfall) and `--progress 0.6` (noon of the polar night: a clear sky, every lamp and the star of the tree lit). 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-25T23-07-29-163Z.json` and `perf-2026-12-25T23-09-52-064Z.json`. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Snowfall at night | WebGPU | 386 (3.7) · 1.6 | 340 (3.6) · 2.0 | 183 (6.2) · 3.6 | 155 (7.5) · 5.3 |
| Snowfall at night | WebGL 2 | 251 (5.1) | 262 (4.5) | 146 (7.4) | 132 (8.5) |
| Noon | WebGPU | 420 (2.9) · 1.5 | 356 (3.5) · 2.0 | 187 (5.9) · 3.6 | 151 (9.7) · 5.2 |
| Noon | WebGL 2 | 178 (6.6) | 194 (6.8) | 148 (7.3) | 147 (7.6) |

About 0.7 million triangles in 74 to 82 draw calls: the great tree with its needles, the woods and the four deer are most of it; the flakes are single points of light. Not measured: the Low and Medium presets, the sleigh in flight with its trail, the light of a QUAD.

## The Lost Kingdom, rebuilt — 2026-12-27

Measured with `node scripts/perf.ts --quick --stages lost-kingdom --settle 5000 --seconds 4` at `--progress 0.02` (night: the waves, the fall, fireflies, the light in the old rooms) and `--progress 1` (afternoon: the same water with the sun in it, butterflies), on a build with this world alone in it. 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-27T02-45-00-423Z.json` and `perf-2026-12-27T02-46-41-479Z.json`. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 341 (7.1) · 1.3 | 360 (4.1) · 1.8 | 180 (6.5) · 3.4 | 175 (8.4) · 4.4 |
| Night | WebGL 2 | 200 (6.0) | 162 (7.4) | 115 (9.9) | 98 (12.0) |
| Afternoon | WebGPU | 408 (3.3) · 1.3 | 347 (3.9) · 1.9 | 194 (6.1) · 3.3 | 185 (6.1) · 4.4 |
| Afternoon | WebGL 2 | 222 (5.3) | 204 (5.4) | 121 (9.9) | 115 (11.4) |

376,000 to 483,000 triangles in 54 to 69 draw calls. The place, its wood and the picture of it that stands in the pool are three pictures, worked out beforehand one light at a time; what is worked out live are the waves (a picture of 1024 by 608 cells, up to sixty times a second), the strips and drops of the fall, and the animals. Not measured: the Low and Medium presets, all bats at once.

## Broken Skyline — 2027-01-02

Measured with `node scripts/perf.ts --quick --stages broken-skyline --settle 5000 --seconds 4` at `--progress 0.02` (the beginning: fires in the dark, the first bomb), `--progress 0.56` (the black rain while the sun goes down) and `--progress 1` (night, heavy rain, lightning), bombs for every line. 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2027-01-02T16-52-09-460Z.json`, `perf-2027-01-02T16-53-45-141Z.json` and `perf-2027-01-02T16-55-24-634Z.json`. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Beginning | WebGPU | 615 (2.1) · 0.9 | 517 (2.8) · 1.2 | 251 (4.4) · 2.4 | 267 (4.1) · 2.8 |
| Beginning | WebGL 2 | 318 (3.7) | 282 (4.1) | 192 (5.8) | 172 (7.2) |
| Evening rain | WebGPU | 540 (2.3) · 1.0 | 492 (2.6) · 1.3 | 247 (4.4) · 2.4 | 245 (4.5) · 3.2 |
| Evening rain | WebGL 2 | 290 (4.2) | 319 (4.0) | 200 (5.7) | 183 (6.1) |
| Night | WebGPU | 430 (3.9) · 1.1 | 389 (5.2) · 1.4 | 170 (10.8) · 3.0 | 217 (6.5) · 3.4 |
| Night | WebGL 2 | 299 (4.0) | 275 (4.9) | 178 (6.4) | 170 (6.8) |

40 to 51 draw calls. The city is one sheet with up to fourteen pictures, worked out beforehand one light at a time; bombs, smoke and flames are films that were simulated beforehand, and the rain is points of light. Not measured: the Low and Medium presets, and laptops.

## Earthlight — 2026-12-31

Measured with `node scripts/perf.ts --quick --stages earthlight --settle 5000 --seconds 4` at `--progress 0.02` (night: the light of the full Earth, the Milky Way) and `--progress 1` (day: the sun on most of the land), stones and rings for every line and landing. 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-31T04-08-10-590Z.json` and `perf-2026-12-31T04-09-39-823Z.json`. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 659 (1.7) · 0.8 | 598 (2.5) · 0.9 | 289 (3.8) · 1.9 | 326 (3.4) · 2.3 |
| Night | WebGL 2 | 343 (3.3) | 335 (3.3) | 227 (5.1) | 229 (5.0) |
| Day | WebGPU | 665 (1.8) · 0.8 | 669 (1.8) · 0.9 | 292 (3.7) · 1.8 | 328 (3.3) · 2.3 |
| Day | WebGL 2 | 341 (3.4) | 331 (3.7) | 229 (4.9) | 243 (5.2) |

35 to 43 draw calls. The land is two sheets with nine pictures each, all nine read at every point; the rest is points: 18,200 grains of dust that hop, up to 49,200 for the stones, which are drawn only while one falls. Not measured: the Low and Medium presets.

## Folded Sky — 2026-12-31

Measured with `node scripts/perf.ts --quick --stages folded-sky --settle 5000 --seconds 4` at `--progress 0.02` (night: the moon, its way on the water, folds and cranes for every line) and `--progress 1` (morning: the sun, a clearing sky). 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-31T02-44-08-514Z.json` and `perf-2026-12-31T02-45-48-323Z.json`. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 509 (3.9) · 0.8 | 546 (2.5) · 1.1 | 265 (4.0) · 2.1 | 285 (3.9) · 2.7 |
| Night | WebGL 2 | 312 (4.3) | 280 (4.3) | 209 (5.9) | 150 (8.7) |
| Morning | WebGPU | 496 (3.7) · 0.8 | 453 (3.3) · 1.1 | 255 (4.8) · 2.1 | 236 (10.2) · 2.7 |
| Morning | WebGL 2 | 255 (5.1) | 240 (4.9) | 155 (8.3) | 146 (8.9) |

33 to 42 draw calls. Land and lake are four pictures, worked out beforehand one light at a time; what is worked out live is the sheet of folded cloud, once in the sky and once in the lake. The numbers for this level in the tables further down are those of its older pictures. Not measured: the Low and Medium presets.

## Crane Castle — 2026-12-27

Measured with the ninja who ran over the roof then; they were taken out on 2026-12-31, and it has not been measured again since.

Measured with `node scripts/perf.ts --quick --stages crane-castle --settle 5000 --seconds 4` at `--progress 0.02` (night: moon, lanterns and fires, the guard's flame, ninja and smoke for every line) and `--progress 1` (morning: the sun, the shadows of clouds, the same ninja), on a build with this world alone in it. 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-26T23-05-33-920Z.json` and `perf-2026-12-26T23-07-09-607Z.json`. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 551 (2.2) · 1.0 | 438 (2.9) · 1.5 | 227 (4.8) · 2.6 | 207 (5.2) · 3.5 |
| Night | WebGL 2 | 264 (5.6) | 230 (5.0) | 139 (8.3) | 145 (7.7) |
| Morning | WebGPU | 589 (2.0) · 1.0 | 491 (2.3) · 1.4 | 242 (4.4) · 2.5 | 221 (4.8) · 3.6 |
| Morning | WebGL 2 | 273 (4.2) | 230 (4.9) | 131 (9.3) | 143 (8.1) |

251,000 to 325,000 triangles in 39 to 53 draw calls. The castle, its garden, the hills, the roof and the guard are two pictures, worked out beforehand one light at a time; what moves in front of them (ninja, smoke, flame, petals) is little. Not measured: the Low and Medium presets, five ninja at once.

## Ten Thousand Li, the Great Wall by night — 2026-12-26

Measured with `node scripts/perf.ts --quick --stages ten-thousand-li --settle 5000 --seconds 4` at `--progress 0.02` (night: moon and torches, the mist, a signal fire for every line) and `--progress 1` (day: the sun, the shadows of clouds, the fires with their smoke), on a build with this world alone in it. 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-26T21-20-14-420Z.json` and `perf-2026-12-26T21-21-59-808Z.json`. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 670 (1.7) · 0.8 | 574 (2.1) · 1.1 | 267 (4.0) · 2.2 | 251 (4.8) · 2.9 |
| Night | WebGL 2 | 252 (4.8) | 273 (4.1) | 171 (6.8) | 150 (7.2) |
| Day | WebGPU | 627 (1.9) · 0.8 | 428 (3.8) · 1.3 | 256 (5.0) · 2.1 | 248 (5.2) · 3.1 |
| Day | WebGL 2 | 252 (5.1) | 183 (12.6) | 152 (7.8) | 123 (9.7) |

183,000 to 202,000 triangles in 34 to 43 draw calls. Wall, mountains and woods are two draw calls: what is seen of them was worked out beforehand, one light at a time. Most of the time on the graphics card goes into the mist, which is drawn rank by rank for every point of the valley. Not measured: the Low and Medium presets, the four fires of a QUAD.

## Open Arms, Rio from its mountain — 2026-12-26

Measured with `node scripts/perf.ts --quick --stages open-arms --settle 5000 --seconds 4` at `--progress 0.02` (night: every lamp of the city, the cars, the statue's floodlight, small fireworks now and then) and `--progress 1` (day: the sun, the player's shells as coloured smoke), on a build with this world alone in it. 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-26T18-02-23-625Z.json` and `perf-2026-12-26T18-04-06-377Z.json`. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 628 (2.5) · 0.7 | 549 (2.8) · 1.1 | 251 (4.5) · 2.1 | 201 (8.0) · 2.8 |
| Night | WebGL 2 | 277 (4.9) | 249 (5.5) | 126 (10.4) | 142 (9.3) |
| Day | WebGPU | 428 (4.0) · 0.7 | 353 (4.6) · 1.1 | 190 (8.2) · 2.0 | 213 (6.2) · 2.4 |
| Day | WebGL 2 | 250 (5.6) | 237 (6.3) | 147 (9.1) | 120 (11.7) |

546,000 to 622,000 triangles in 55 to 66 draw calls. The city is two draw calls, however many houses it has: what is seen of it was worked out beforehand, and so were all shadows. Not measured: the Low and Medium presets, the great show of a QUAD.

## Dawn Patrol, balloons over the mist — 2026-12-26

Measured with `node scripts/perf.ts --quick --stages dawn-patrol --settle 5000 --seconds 4` at `--progress 0.02` (night: the burners, the lights of the city, the light on the mist) and `--progress 1` (day: the sun, every balloon in the air), on a build with this world alone in it. 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-26T14-50-09-127Z.json` and `perf-2026-12-26T14-51-40-812Z.json`. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 423 (6.9) · 1.4 | 355 (3.2) · 2.1 | 183 (5.8) · 3.8 | 177 (6.0) · 4.7 |
| Night | WebGL 2 | 289 (4.3) | 253 (5.6) | 166 (6.9) | 158 (6.9) |
| Day | WebGPU | 481 (2.3) · 1.4 | 405 (2.8) · 1.9 | 187 (5.7) · 3.7 | 173 (6.1) · 4.7 |
| Day | WebGL 2 | 267 (4.4) | 233 (5.5) | 166 (6.5) | 142 (7.6) |

565,000 to 805,000 triangles in 39 to 47 draw calls. All balloons of one level of detail are one draw call, and nothing casts a shadow: the light of the burners on the envelopes was worked out beforehand. Not measured: the Low and Medium presets, a QUAD.

## Ozymandias, sand and pyramids — 2026-12-26

Measured with `node scripts/perf.ts --quick --stages ozymandias --settle 5000 --seconds 4` at `--progress 0.02` (night: the moon and its shadows, 2,748 stars and the Milky Way) and `--progress 1` (day: the sun, the white casing), on a build with two worlds in it. 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-26T13-46-01-570Z.json` and `perf-2026-12-26T13-47-52-999Z.json`. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 426 (2.9) · 1.4 | 423 (3.2) · 1.5 | 209 (5.1) · 3.1 | 217 (9.9) · 3.5 |
| Night | WebGL 2 | 187 (6.3) | 211 (5.6) | 169 (7.2) | 164 (7.7) |
| Day | WebGPU | 386 (3.2) · 1.6 | 474 (2.4) · 1.4 | 200 (5.5) · 3.2 | 231 (4.8) · 3.3 |
| Day | WebGL 2 | 151 (16.6) | 194 (10.6) | 147 (9.7) | 135 (13.2) |

1.16 to 1.22 million triangles in 41 to 62 draw calls. The sand is almost half of it (a net of 496,000 triangles, fine where the viewer looks); the walls of the two pyramids are 180,000 and the colossus 178,000 with his shadow. The light of the sky on him and on the sphinx was worked out beforehand and lies in their corners. Not measured: the Low and Medium presets, a QUAD.

## Eternal City, Rome by the river — 2026-12-26

Measured with `node scripts/perf.ts --quick --stages eternal-city --settle 5000 --seconds 4` at `--progress 0.02` (night: 32 fires and their streaks in the water) and `--progress 1` (day: the sun and its shadows), on a build with two worlds in it. 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-26T12-11-01-611Z.json` and `perf-2026-12-26T12-12-38-135Z.json`. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 447 (2.5) · 1.3 | 417 (2.7) · 1.7 | 191 (5.5) · 3.4 | 198 (5.3) · 4.0 |
| Night | WebGL 2 | 250 (4.5) | 242 (4.9) | 159 (6.8) | 157 (6.9) |
| Day | WebGPU | 425 (2.7) · 1.4 | 378 (3.2) · 1.7 | 189 (5.6) · 3.4 | 201 (5.4) · 4.0 |
| Day | WebGL 2 | 242 (4.8) | 239 (5.0) | 159 (7.0) | 160 (6.9) |

0.63 to 0.82 million triangles in 76 to 96 draw calls. Everything that is mirrored is drawn twice, once upside down for the river; the light of the fires on the stone was worked out beforehand and lies in pictures, so it costs a few readings and no lamps. Not measured: the Low and Medium presets, a QUAD.

## Morning on Mars — 2026-12-26

Measured with `node scripts/perf.ts --quick --stages morning-on-mars --settle 5000 --seconds 4` at `--progress 0.02` (night: the shining clouds, stars, the rover's lamp) and `--progress 1` (day: the sun and its shadows), on a build with this world alone in it. 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-26T09-37-20-214Z.json` and `perf-2026-12-26T09-38-53-088Z.json`. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 580 (2.0) · 1.0 | 490 (2.4) · 1.4 | 221 (4.8) · 2.9 | 241 (4.5) · 3.3 |
| Night | WebGL 2 | 309 (3.7) | 301 (3.8) | 183 (6.4) | 182 (6.0) |
| Day | WebGPU | 555 (2.1) · 1.0 | 486 (2.5) · 1.4 | 216 (5.0) · 2.8 | 245 (4.5) · 3.2 |
| Day | WebGL 2 | 280 (4.2) | 283 (4.3) | 182 (6.1) | 186 (6.0) |

0.65 to 0.78 million triangles in 56 to 66 draw calls: the ground (150,000) and the rover (131,000), which by day is drawn a second time for its shadow. The canyon costs the least of all: it is a picture on a dome. Not measured: the Low and Medium presets, a QUAD.

## Enchanted Wilderness, an old oak wood — 2026-12-26

Measured with `node scripts/perf.ts --quick --stages enchanted-wilderness --settle 5000 --seconds 4` at `--progress 0.02` (night: moonlit mist, the mushrooms at their brightest) and `--progress 1` (day), on a build with two worlds in it. 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-26T07-09-37-046Z.json` and `perf-2026-12-26T07-11-18-180Z.json`. The rows for this world in the older tables are of the world it was before, a photograph with fireflies. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 276 (5.7) · 2.5 | 254 (4.4) · 3.5 | 124 (8.9) · 6.0 | 107 (10.2) · 8.1 |
| Night | WebGL 2 | 180 (7.3) | 178 (7.4) | 107 (10.4) | 107 (10.4) |
| Day | WebGPU | 282 (5.3) · 2.4 | 255 (4.4) · 3.0 | 126 (8.7) · 6.0 | 107 (10.0) · 8.1 |
| Day | WebGL 2 | 138 (8.5) | 172 (8.3) | 109 (10.3) | 101 (11.2) |

About a million triangles in 74 to 83 draw calls. Some 200 thousand of them are the coats of the four animals, whose skin is drawn eleven times over itself, and about as many the trunks; ferns, moss and leaves are the rest. The mist, which would be the dearest thing by far, is worked out for 208 by 100 directions and 32 distances thirty times a second, whatever the size of the screen, and looked up by everything that is drawn. Not measured: the Low and Medium presets, a QUAD.

## Dark Storm, the Flying Dutchman — 2026-12-26

Measured with `node scripts/perf.ts --quick --stages dark-storm --settle 5000 --seconds 4` at `--progress 0.02` (night: rain, the storm at its worst) and `--progress 1` (morning: the storm drawn away, the bow in the rain), on a build with three worlds in it. 4 s a cell, the AI playing Zen, uncapped, other programs running beside it; the lightning strikes when it likes, so a cell may hold a strike or not. Raw data: `perf-results/perf-2026-12-26T05-08-48-671Z.json` and `perf-2026-12-26T05-10-25-939Z.json`. The rows for this world in the older tables are of the world it was before. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 402 (3.1) · 1.3 | 352 (4.0) · 1.5 | 188 (5.9) · 3.3 | 213 (5.1) · 3.4 |
| Night | WebGL 2 | 237 (5.3) | 297 (4.1) | 172 (6.3) | 182 (6.0) |
| Morning | WebGPU | 415 (2.8) · 1.4 | 370 (3.7) · 1.5 | 200 (5.7) · 3.0 | 213 (5.2) · 3.7 |
| Morning | WebGL 2 | 201 (6.4) | 203 (6.2) | 176 (6.8) | 168 (6.6) |

620 to 730 thousand triangles in 37 to 51 draw calls: most of them are the sea's mesh, 67 thousand the ship, who is drawn twice at night, first into the depth alone. What is dear is worked out into small pictures of its own and not for every point of the screen: the smaller waves of the sea into three of 256 points a side, once a frame, and the clouds, through which a ray has to march, into one picture of the whole sky, 24 times a second. The loch that was here before made 379 and 308 frames a second at the owner's screen size, on the same card. Not measured: the Low and Medium presets, a QUAD (the fire runs over the whole ship).

## The Web, a meadow in the dew — 2026-12-26

Measured with `node scripts/perf.ts --quick --stages the-web --settle 5000 --seconds 4` at `--progress 0.02` (night: the moon and little dew) and `--progress 1` (morning: the sun in every drop), on a build with three worlds in it. 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-26T03-41-19-882Z.json` and `perf-2026-12-26T03-42-53-625Z.json`. The rows for this world in the older tables are of the world it was before. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 386 (3.3) · 1.5 | 422 (3.2) · 1.6 | 170 (6.4) · 4.3 | 179 (6.1) · 4.6 |
| Night | WebGL 2 | 264 (4.6) | 249 (5.3) | 152 (7.4) | 167 (6.5) |
| Morning | WebGPU | 432 (2.6) · 1.6 | 428 (2.8) · 1.7 | 168 (6.3) · 4.2 | 178 (5.9) · 4.7 |
| Morning | WebGL 2 | 241 (6.5) | 219 (6.3) | 147 (7.7) | 140 (8.4) |

About 490 thousand triangles in 41 to 49 draw calls: the spider with her eight legs of four pieces and the thistle are half of it. The web itself with all its threads is one call and the dew on it another; the plants out of focus are small pictures that were blurred beforehand. The ruin that was here before made 309 and 301 frames a second at the owner's screen size, on the same card. Not measured: the Low and Medium presets, a QUAD (every drop in the air, 84 more fireflies).

## The Veil, a drowned wood with a giant in it — 2026-12-26

Measured with `node scripts/perf.ts --quick --stages the-veil --settle 5000 --seconds 4` at `--progress 0.02` (night: the moon and the lanterns) and `--progress 1` (morning sun), on a build with three worlds in it. 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-26T02-51-37-831Z.json` and `perf-2026-12-26T02-53-35-056Z.json`. The rows for this world in the older tables are of the world it was before. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 360 (3.2) · 1.6 | 338 (3.2) · 1.9 | 180 (6.1) · 3.5 | 155 (6.9) · 5.2 |
| Night | WebGL 2 | 210 (5.5) | 210 (5.9) | 140 (8.1) | 145 (7.6) |
| Day | WebGPU | 364 (3.6) · 1.8 | 335 (4.2) · 1.9 | 187 (5.8) · 3.5 | 154 (6.9) · 5.4 |
| Day | WebGL 2 | 210 (5.9) | 210 (6.7) | 137 (8.0) | 148 (8.1) |

About 750 thousand triangles in 101 to 113 draw calls: six trees and the stag, drawn a second time in the water. The old world marched through its fog step by step and made 121 and 84 frames a second at the owner's screen size, on the same card; here the mist is worked out in one step in every material, and the wood behind is made of pictures of its trees. Not measured: the Low and Medium presets, a QUAD (260 more lights on their way to the giant).

## Ember Core, the first night of a real volcano — 2026-12-26

Measured with `node scripts/perf.ts --quick --stages ember-core --settle 5000 --seconds 4` at `--progress 0.02` (night: the lava is the only light) and `--progress 1` (morning sun), on a build with this world alone in it. 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-26T02-01-24-442Z.json` and `perf-2026-12-26T02-03-00-098Z.json`. The rows for this world in the older tables below and above are of the world it was before. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 454 (2.6) · 1.4 | 420 (2.8) · 1.7 | 189 (5.6) · 3.7 | 188 (5.8) · 4.5 |
| Night | WebGL 2 | 259 (4.9) | 263 (5.0) | 159 (6.9) | 164 (6.8) |
| Morning | WebGPU | 477 (2.4) · 1.3 | 414 (3.0) · 1.7 | 190 (5.6) · 3.6 | 188 (5.9) · 4.4 |
| Morning | WebGL 2 | 224 (5.1) | 229 (5.3) | 153 (7.5) | 161 (7.1) |

About 406 thousand triangles in 31 to 40 draw calls: the land with the lava on it is one mesh of 178,000, the rest are the drops of the fountains and the smoke. The light the lava throws on the land is worked out beforehand. Not measured: the Low and Medium presets, the curtain of fire of a QUAD.

## Ember Foundry, rebuilt out of a scanned barn and its machines — 2026-12-26

Measured with `node scripts/perf.ts --quick --stages ember-foundry --settle 5000 --seconds 4` at `--progress 0.02` (night: the light of its fires only) and `--progress 1` (morning: the sun lies through the smoke). 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-26T00-55-27-093Z.json` and `perf-2026-12-26T01-13-17-838Z.json`. The rows for this world in the older tables below and above are of the hall it was before. Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| Moment | Backend | 2560×1080 High | 2560×1080 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|
| Night | WebGPU | 338 (3.4) · 1.9 | 296 (3.8) · 2.5 | 158 (6.8) · 4.6 | 117 (10.9) · 7.0 |
| Night | WebGL 2 | 210 (6.5) | 168 (8.1) | 116 (14.7) | 107 (10.4) |
| Morning | WebGPU | 337 (3.5) · 1.9 | 287 (4.0) · 2.6 | 158 (6.7) · 4.6 | 124 (8.7) · 7.0 |
| Morning | WebGL 2 | 234 (5.4) | 192 (6.1) | 122 (9.3) | 116 (9.5) |

About 520 thousand triangles in 47 to 55 draw calls: the barn and its three machines are nearly all of it. The light of the fires on them is worked out beforehand; what costs time is the smoke with the light of the door in it. Not measured: the Low and Medium presets, the four blows of a QUAD.

## The 26 older worlds, built for their preset — 2026-12-24

The first measurement of these worlds at their real Ultra (see "What 'Ultra' means in the older tables" above). `node scripts/perf.ts --stages <the 26 worlds> --backends webgpu --resolutions 2560x1080 --presets high,ultra --settle 5000 --seconds 4 --progress 1`, WebGPU only, at the owner's display size; 4 s a cell, the AI playing Zen, uncapped, other programs running beside it. Raw data: `perf-results/perf-2026-12-24T06-15-07-293Z.json` (not committed).

Each cell is **fps (p95 frame time in ms) · GPU time in ms**.

| World | High | Ultra | Draw calls, High and Ultra |
|---|---|---|---|
| Alpine Horizon | 639 (2.1) · 0.5 | 479 (3.0) · 0.7 | 43, 51 |
| Ancient Garden | 728 (2.1) · 0.5 | 539 (2.6) · 0.7 | 32, 40 |
| Ashen Vigil | 225 (5.2) · 3.4 | 159 (7.7) · 5.3 | 35, 37 |
| Coral Shallows | 212 (6.0) · 3.5 | 210 (5.6) · 3.9 | 94, 99 |
| Dark Storm | 379 (3.7) · 1.6 | 308 (4.6) · 2.3 | 65, 70 |
| Dead Acre | 345 (3.7) · 1.8 | 339 (4.2) · 2.1 | 82, 90 |
| Deep Cosmos | 374 (3.4) · 1.7 | 272 (4.7) · 2.6 | 43, 45 |
| Ember Core | 319 (4.3) · 2.1 | 256 (5.2) · 2.9 | 40, 45 |
| Ember Foundry | 400 (3.5) · 1.0 | 357 (3.8) · 1.4 | 233, 238 |
| Enchanted Wilderness | 625 (2.4) · 0.7 | 522 (2.9) · 1.0 | 42, 50 |
| Folded Sky | 695 (3.6) · 0.4 | 599 (4.4) · 0.3 | 32, 37 |
| Frozen Kingdom | 295 (4.0) · 2.2 | 249 (5.1) · 3.0 | 50, 52 |
| Future Nights | 590 (2.5) · 0.9 | 488 (3.0) · 1.3 | 42, 47 |
| Golden Steppe | 260 (5.2) · 2.5 | 223 (9.0) · 3.4 | 115, 120 |
| Luminous Tide | 276 (4.2) · 2.7 | 199 (6.7) · 4.0 | 34, 42 |
| Mirror Flats | 398 (3.8) · 1.5 | 317 (4.0) · 2.3 | 73, 78 |
| Moving Sands | 420 (2.8) · 1.6 | 322 (3.9) · 2.3 | 73, 75 |
| Northern Lights | 190 (6.1) · 3.9 | 155 (7.1) · 5.4 | 93, 101 |
| Red Horizon | 224 (6.9) · 3.0 | 176 (7.8) · 4.1 | 152, 158 |
| The Abyss | 350 (4.3) · 1.6 | 314 (3.8) · 2.4 | 52, 57 |
| The Last Frontier | 103 (12.4) · 5.9 | 112 (12.2) · 6.0 | 1228, 1230 |
| The Lost Kingdom (as it was then) | 190 (5.6) · 4.2 | 200 (6.0) · 3.9 | 106, 108 |
| The Veil | 121 (8.9) · 6.9 | 84 (13.2) · 9.9 | 166, 174 |
| The Warden's Spire | 195 (6.0) · 3.9 | 167 (6.5) · 5.1 | 78, 83 |
| The Web | 309 (4.7) · 1.8 | 301 (4.9) · 2.5 | 223, 228 |
| Tradewind Cove | 185 (5.8) · 4.4 | 196 (5.8) · 4.4 | 51, 56 |

- **24 of the 26 stay above the display's 144 Hz at Ultra** (155 to 599 fps). Real Ultra costs about 1.4 times the GPU time of High (median).
- **The Veil (84 fps) is held by its ray-marched fog**, 9.9 ms of GPU time at Ultra; at High it makes 121 (it was rebuilt without that fog two days later, see above). **The Last Frontier (112 fps) is held by the CPU**, which encodes 1,230 draw calls; the preset makes no difference to it. Both were so in November ([BACKGROUND_PERFORMANCE_REPORT.md](BACKGROUND_PERFORMANCE_REPORT.md): 126 and 111 at High).
- These worlds look as they did before the work of December: the old and the new build were photographed beside each other on a stepped clock with a seeded `Math.random`, by night and by day, and compared pixel by pixel on both backends. What differs was changed on purpose (the great white of The Abyss, the fireflies' halos of Enchanted Wilderness). Red Horizon was compared on WebGPU only: its machines never stand the same way twice, and its old and new pictures differ no more than two of the old.

## Dark Storm until December 2026: the loch

The world of this name was built anew on 2026-12-26 (see above); what follows is about the one before it. Measured 2026-11-04 with `node scripts/perf.ts --port 4195 --dist dist-storm --stages dark-storm --presets high,ultra --resolutions 2560x1080,2560x1440,3840x2160 --seconds 8` (a private test build; `--port`, `--dist` and `--resolutions` were added to the script for parallel work), the AI playing Zen, uncapped frame rate, the storm running on its own (strikes, rain and flashes as they come). Raw data: `perf-results/perf-2026-11-04T00-36-01-973Z.json` (not committed). Each cell is **fps (p95 frame time in ms)**, WebGPU cells add **· GPU time in ms**.

| Backend | 2560×1080 High | 2560×1080 Ultra | 2560×1440 High | 2560×1440 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|---|
| WebGPU | 433 (2.6) · 1.5 | 344 (3.3) · 2.1 | 345 (3.3) · 1.8 | 310 (3.5) · 2.6 | 199 (5.5) · 3.6 | 152 (6.9) · 5.8 |
| WebGL 2 | 273 (4.2) | 290 (5.7) | 276 (6.3) | 252 (4.3) | 157 (9.8) | 147 (7.4) |

**Reading the numbers:**

- The first version of the world, before optimisation, measured 102 fps (p95 12.3 ms) at 2560×1080 High and 39 fps (p95 36.8 ms) at 4K Ultra on WebGPU (`perf-results/perf-2026-11-04T00-29-14-241Z.json`). Hiding each layer in turn (world view, WebGPU, 2560×1080 High) showed the ray-marched cloud deck taking about 3.3 of the world's 4.3 ms of GPU time. It now draws after the opaque world with the depth test on (pixels covered by the land, the props or the playfield skip the march), stops marching once the deck is opaque, skips rays below the horizon or too low to need it, and samples the deck's large cells once per ray; the same view then measured 1.5 ms of GPU time in total, the sky about 0.3 ms of it.
- At 4K Ultra the world runs at 152 fps on WebGPU and 147 fps on WebGL 2, in line with the other worlds in the table above.
- The GPU time column comes from WebGPU timestamp queries and was noisy in these runs; the frame times are the reliable measure.
