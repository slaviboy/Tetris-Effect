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

## Dark Storm

Measured 2026-11-04 with `node scripts/perf.ts --port 4195 --dist dist-storm --stages dark-storm --presets high,ultra --resolutions 2560x1080,2560x1440,3840x2160 --seconds 8` (a private test build; `--port`, `--dist` and `--resolutions` were added to the script for parallel work), the AI playing Zen, uncapped frame rate, the storm running on its own (strikes, rain and flashes as they come). Raw data: `perf-results/perf-2026-11-04T00-36-01-973Z.json` (not committed). Each cell is **fps (p95 frame time in ms)**, WebGPU cells add **· GPU time in ms**.

| Backend | 2560×1080 High | 2560×1080 Ultra | 2560×1440 High | 2560×1440 Ultra | 3840×2160 High | 3840×2160 Ultra |
|---|---|---|---|---|---|---|
| WebGPU | 433 (2.6) · 1.5 | 344 (3.3) · 2.1 | 345 (3.3) · 1.8 | 310 (3.5) · 2.6 | 199 (5.5) · 3.6 | 152 (6.9) · 5.8 |
| WebGL 2 | 273 (4.2) | 290 (5.7) | 276 (6.3) | 252 (4.3) | 157 (9.8) | 147 (7.4) |

**Reading the numbers:**

- The first version of the world, before optimisation, measured 102 fps (p95 12.3 ms) at 2560×1080 High and 39 fps (p95 36.8 ms) at 4K Ultra on WebGPU (`perf-results/perf-2026-11-04T00-29-14-241Z.json`). Hiding each layer in turn (world view, WebGPU, 2560×1080 High) showed the ray-marched cloud deck taking about 3.3 of the world's 4.3 ms of GPU time. It now draws after the opaque world with the depth test on (pixels covered by the land, the props or the playfield skip the march), stops marching once the deck is opaque, skips rays below the horizon or too low to need it, and samples the deck's large cells once per ray; the same view then measured 1.5 ms of GPU time in total, the sky about 0.3 ms of it.
- At 4K Ultra the world runs at 152 fps on WebGPU and 147 fps on WebGL 2, in line with the other worlds in the table above.
- The GPU time column comes from WebGPU timestamp queries and was noisy in these runs; the frame times are the reliable measure.
