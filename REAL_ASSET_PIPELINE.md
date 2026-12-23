# Real asset pipeline

How real-world imagery and scanned models get into Prismfall's worlds. The rule from the visual brief is "real model first, particle enhancement second": anything that should read as a real place, rock, tree or creature comes from photography or photogrammetry. Procedural geometry is kept only for things that are procedural by nature (water, aurora, particles, the board).

Every external asset is CC0 or another licence that allows this use. Each is recorded in [ASSET_LICENSES.md](ASSET_LICENSES.md) (checked by `src/stages/assetLicenses.test.ts`) and described in [assets/ASSET_CATALOG.md](assets/ASSET_CATALOG.md). Original downloads are kept in `assets/external/` as sources of record. The exception is the full-resolution HDRs, which are too large for the repository; their URLs and MD5s are in each `source.json`. Nothing is fetched at runtime.

## Photographic horizons (panoramas)

Source: [Poly Haven](https://polyhaven.com) HDRIs (CC0). Each world that uses one shows a real landscape as its horizon, or as its whole surroundings, through the `panorama` option of the `sky` component.

```sh
node scripts/fetch-panorama.ts <id> <stage> --elevation -32,40 --detail --center 0.62 --azimuth 70 [--keep-hdr]
```

What the script does:

1. **Original download.** It downloads Poly Haven's tonemapped 8k JPG into `assets/external/polyhaven/<id>/`, checks the MD5 and writes `source.json`.
2. **Band.** It crops the elevations the game shows into `content/stages/<stage>/textures/<id>_band.webp`. This covers the full 360 degrees at about 23 px per degree, as the fallback for VR and wide views. It also prints the band's top colour, which the sky gradient above it should continue from.
3. **Detail (`--detail`).**
   - It downloads the full-resolution HDR (20k where offered, else 16k).
   - It crops the directions the camera can see (`--center` ± `--azimuth` degrees), at 45–57 px per degree, under the 8192 px texture limit.
   - It tone-maps the crop with `scripts/panorama_match.py`, which uses numpy (development only). That script fits one curve on luminance quantiles of the full-resolution crop against Poly Haven's tonemapped JPG and applies it to all three channels. A single curve keeps neutral tones neutral, and fitting at full resolution keeps highlights from clipping.
   - The result is `<id>_detail.webp`, and the script prints its `uRange` for the manifest.

Manifest example (Frozen Kingdom):

```json
"panorama": {
  "src": "textures/lago_disola_band.webp", "elevation": [-6, 40], "offset": 0.70, "fade": 8, "occlude": 500,
  "detail": { "src": "textures/lago_disola_detail.webp", "uRange": [0.5056, 0.8944] }
}
```

Panorama options:

- **`offset`:** turns the panorama, as the fraction of a full turn that faces the board.
- **`occlude`:** the photo's land pixels write depth at that distance, so 3D sky effects (the aurora) pass behind real mountains.
- **`dusk`** (a sky option): darkens the photo and fades in stars as a bindable value rises. Stars are masked to the photo's sky.
- **Detail on low settings:** the detail texture costs about 170 MB of video memory, and low detail settings skip it.

In use:

| World | Panorama | Visible elevations | Detail |
|---|---|---|---|
| Frozen Kingdom | Lago d'Isola (Andreas Mischok) | -6..40, a 3D lake in front | 20k |
| Alpine Horizon | Alps Field (Andreas Mischok) | -32..40, the whole surroundings | 20k |
| Ancient Garden | Ninomaru Teien (Greg Zaal) | -32..40, the whole surroundings | 16k |
| Enchanted Wilderness | Misty Pines (Greg Zaal) | -32..40, the whole surroundings | 16k |
| Folded Sky | Montorfano (Andreas Mischok) | -32..40, the whole surroundings | 16k |
| Dead Acre | Kloppenheim 04 (Greg Zaal), night-graded | -32..40, the whole surroundings | 16k |
| Tradewind Cove | Spiaggia di Mondello (Andreas Mischok) | -10..40, a 3D lagoon and sand islands in front | 20k |
| The Warden's Spire | Toposcope Sunset (Dario Barresi), graded to a storm dusk with `scripts/panorama_grade.py` | -10..24, a 3D volcanic land and citadel in front; the photo gives the far plain, ranges and the glow under the storm | 16k |
| Future Nights | Shanghai Bund (Greg Zaal) | -5.9..40, a 3D river in front: `occlude` 1500 and a `matte` ring end the water at the far bank and hide the photo's promenade | 16k |
| The Lost Kingdom | Rainforest Trail (Dimitrios Savva, Jarod Guest) | -12..56, the whole surroundings; 3D ruins, plaza and plants in front, and the same photograph lights the Blender bake | 16k |
| Ashen Vigil | Aarfontein Pan (Dario Barresi) | -32..40, the whole surroundings, through the stage's own `ashenSky` (the built-in `occlude` classifier reads the warm horizon glow as land, so the stage measures the skyline column by column instead) | 16k |
| Red Horizon | Freight Station (Sergej Majboroda), smoke-and-fire graded by `scripts/red_horizon_assets.py` | -32..40, the whole surroundings, through the stage's own `redHorizonSky`: the grade stores a land mask in the alpha channel (silhouettes much darker than the sky above them, eroded a pixel), which writes depth at 240 m | 16k |
| The Veil | Kloofendal 28d Misty (Greg Zaal, Jenelle van Heerden), moonlight-graded | -18..32 declared, under a 3D lowland, marsh and ridges with ray-marched fog | 16k |
| The Last Frontier | Goegap Road (Greg Zaal, James Ray Cock), dry-season grade (`scripts/panorama_dry_grade.py`) | -6..40, a 3D desert floor in front that melts into the photo at 0.8-1.9 km | 16k |

Moving Sands no longer uses a panorama: its sky and far dunes are generated by its stage module (`content/stages/moving-sands/nightSky.ts`, `farDunes.ts`), with Poly Haven scans (`namaqualand_boulder_05`, `namaqualand_rocks_01`) scaled up as the distant kopjes.

## Space imagery

Deep Cosmos is built from real astronomical imagery, prepared offline with `scripts/space_assets.py` (numpy and Pillow, development only):

```sh
python scripts/space_assets.py sky assets/external/eso/eso0932a/eso0932a.tif content/stages/celestial-drift/textures/milky_way.webp --center 22,14 --roll -30
python scripts/space_assets.py planet assets/external/nasa/PIA07782/PIA07782.jpg content/stages/celestial-drift/textures/gas_giant_map.webp
```

- **Sky:** ESO's all-sky Milky Way panorama (CC BY 4.0, ESO/S. Brunier) is only 17 px per degree, which would show stars as soft blobs on screen. The script keeps the photo's diffuse galaxy (glow, dust lanes, star clouds) but replaces the detected point stars with a smoothed background. It then turns the sky so the galactic centre and a tilted band sit where the composition wants them. In game the `sky` component's `panorama` with `kind: "space"` covers the whole sphere and draws crisp procedural stars on top at screen resolution, denser where the photo is bright.
- **Planet:** Cassini's cylindrical Jupiter map (NASA/JPL/Space Science Institute, public domain) becomes the surface of the `planet` component (`map`, graded cooler with `mapSaturation` and `mapTint`). The script fills the map's flat polar filler. The shader adds polar haze, limb darkening, a warm terminator and an atmosphere halo computed from the light path.
- **Rings:** generated, not an image: `ringProfile.ts` builds the radial profile from Saturn's published ring radii (C, B and A rings, the Cassini Division, the Encke and Keeler gaps, the F ring) with ringlet noise. The rings shadow the planet, take the planet's shadow, and glow where sunlight passes through them.

## Photoscanned models

Source: Poly Haven models (CC0), decimated for real time.

```sh
npm run assets:scans                 # every entry in assets/external/scans.json
node scripts/fetch-polyhaven.ts <id> # download one model with its source record
```

The pipeline is `scripts/process-external.ts`, followed by `assets/blender/scripts/import_external.py` run in Blender. It does the following:

- decimates to a triangle target;
- sets the origin at the bottom centre;
- wires the AO, and alpha cut-outs where present;
- caps textures at 1024 px;
- renders a contact sheet;
- writes a GLB, then optimises it with gltf-transform (meshopt, WebP) into `content/shared/scans/`.

Section 12 of [BLENDER_PIPELINE.md](BLENDER_PIPELINE.md) has the details. The first set is two Namaqualand cliffs, two boulders, a loose-rock set, two quiver trees, a dead quiver trunk, a rock face and two moon rocks. They are used as asteroids in Celestial Drift and as boulders and trees in Moving Sands.

Scans are placed with the `model` component. It keeps their PBR materials and offers `exposure`/`tint` (to dim real assets at night), ground snapping, `recenter`, a slow `spin`, skeletal `animation`, and the surface-particle render modes (see [PARTICLE_SURFACE_RENDERING.md](PARTICLE_SURFACE_RENDERING.md)).

## What is not available automatically

Realistic rigged animals (a camel, fish, birds) and photogrammetry of landmarks (the pyramids) are not offered under a free licence with direct download. The good ones are on Sketchfab, which needs an account login, or are paid; CGTrader and RenderHub camels cost about $10–50. The Smithsonian's CC0 3D collection blocks automated access.

When such a file is added to `assets/external/<name>/`, the integration path already exists: the `model` component loads it with its skeleton and animation, and the surface particles follow its real surface and bones. Script-built pyramids were tried and removed because they read as game assets.

### Sketchfab models

Sketchfab hosts realistic rigged animals under CC BY, but downloads need a free account. With the owner's personal API token (Sketchfab, Settings, Password & API) in `SKETCHFAB_TOKEN`, `scripts/fetch-sketchfab.ts` downloads through Sketchfab's official download API:

```sh
SKETCHFAB_TOKEN=... node scripts/fetch-sketchfab.ts <uid> <name>
```

- It refuses licences other than CC0, CC BY and CC BY-SA.
- It records the author, page, licence and file MD5 in `assets/external/sketchfab/<name>/source.json`.
- It packs the glTF into a GLB with its skeleton and clips, optimises it into `content/shared/creatures/<name>.glb`, and prints the clip names and the ASSET_LICENSES.md row.
- `--zip <archive>` uses a glTF archive downloaded from the model page instead of the API (no token).
- `--max-triangles <n>` (default 60,000) simplifies heavier models with meshoptimizer: first with open borders locked (collapsing along an open UV seam smears the texture), then with them free, and, for scans whose split normals block the simplifier, without normals (welded, then smooth normals rebuilt). `--max-texture <px>` caps the WebP textures (default 1024).
- `--clips a,b,...` keeps only the named clips (rigs that ship a library of a hundred), `--drop-tracks <node>` removes every clip's tracks on a node (a stray root key that turns the model over in one clip), and `--rest-pose <clip>` makes that clip's first frame the nodes' own pose (rigs exported in a stray pose).

The token is sent only to api.sketchfab.com and never stored.

The `model` component's `walk` option moves an instance along a path, facing the way it goes, following the ground, and assembling from or dispersing into its particles at the ends. With `render: "particles"` and the model's walk clip, this gives a herd or caravan drawn entirely from particles on the animals' real surfaces.

Chosen candidates (CC BY):
- **Camel:** "Camel" by eb78 (`99af7daa5baf450ea7b809937937e6d5`; clips Idle_01, Idle_02, WalkCycle; 17,880 vertices).
- **Elk:** "Realistic Animated Elk 3D Model" by WildMesh 3D (`787834f9caa2474d9f1814b807c072d7`; 53 clips; 4,003 vertices). Its author notes rigging flaws in this free version.

### Wanted for Coral Shallows: downloads for the owner to make (2026-12-22)

Coral Shallows was built on 2026-12-22 without a reef. A trial reef from the project's own low-poly kit was rejected by the owner, who asked for a list of real models for what was added that day, and only that: the existing worlds' models are not to be replaced. These were picked from Sketchfab's public search by licence, face count and thumbnail. The owner downloaded six of them the same day (the four CMBC reefs, the sea fans and the fish school) and they are in the world; the two scans were not taken and are still open. The owner also set a size limit afterwards: nothing in the millions of faces, up to about 500,000. Nothing here comes from a game or a film.

| For | Model | Author | Licence | Faces | UID |
|---|---|---|---|---|---|
| reef mound | [Rainbow Haven Reef - coral](https://sketchfab.com/3d-models/5b55156920cf4a5dbb8af86a18279d22) | CMBC | CC BY | 632k | `5b55156920cf4a5dbb8af86a18279d22` |
| reef slab | [Aurora Reef - coral](https://sketchfab.com/3d-models/0051900df4da493eb2d6c8646eaefff7) | CMBC | CC BY | 627k | `0051900df4da493eb2d6c8646eaefff7` |
| reef mound | [Lazulight - coral](https://sketchfab.com/3d-models/109f3290b9304b8fa9802ccd73656b34) | CMBC | CC BY | 581k | `109f3290b9304b8fa9802ccd73656b34` |
| reef mound | [Whispering Crown - coral](https://sketchfab.com/3d-models/5cc750a5fb2546c8a1bf97373bee0cb8) | CMBC | CC BY | 959k | `5cc750a5fb2546c8a1bf97373bee0cb8` |
| coral head on sand (scan) | [Underwater Coral Reef Photogrametry 3D Scan](https://sketchfab.com/3d-models/ef94bf857d2a4af5b3691d19d57baaaa) | vividrealitysolutions | CC BY | 3.5M | `ef94bf857d2a4af5b3691d19d57baaaa` |
| coral head (scan) | [Coral, Okinawa - #AgisoftNatureChallenge](https://sketchfab.com/3d-models/e170488423964924b6bf344c00332cf0) | YYouzhen | CC BY | 998k | `e170488423964924b6bf344c00332cf0` |
| sea fans | [Fan Coral Med](https://sketchfab.com/3d-models/f438cf7717284f9ea70b8fbff89dc836) | Valery.Li | CC BY | 105k | `f438cf7717284f9ea70b8fbff89dc836` |
| reef fish, swimming (1 clip; optional) | [Animated Swimming Tropical Fish School Loop](https://sketchfab.com/3d-models/62ccf83b35c744d7b5ffb7be80d4ea99) | LasquetiSpice | CC BY | 8.9k | `62ccf83b35c744d7b5ffb7be80d4ea99` |

To bring one in: on its page choose Download 3D Model, format glTF, and save the archive into `assets/external/sketchfab/` under the name Sketchfab gives it; then `node scripts/fetch-sketchfab.ts <uid> <name> --zip <archive>` (or the same without `--zip` and with `SKETCHFAB_TOKEN` set). The heavy ones need `--max-triangles`.

Mirror Flats and Golden Steppe need none: their creatures are models the project already had, and Golden Steppe's grass is the `grass` layer (a shader-drawn field, not a model).

### Blackwater: built from models already here (2026-12-22)

The world Blackwater (open ocean at midnight, every animal drawn in points of its own light) needed no downloads. Its creatures are four models the owner had already downloaded, two of them unused until now, all rendered as glowing particles (`render: "particles"`, `style: "glow"`):

| In the world | Model | File |
|---|---|---|
| The hammerhead school turning overhead | "Waltz of the sharks" by Eques_inferno (CC BY) | `content/shared/creatures/hammerheads.glb` (its light-beam planes left out with `particles.exclude`) |
| The anglerfish beside the well | "Anglerfish" by Abby_Holzworth1 (CC BY) | `content/shared/creatures/anglerfish.glb` |
| The two mantas, and the one that passes close on a QUAD | "Manta_new" by yaniu03 (CC BY) | `content/shared/creatures/manta.glb` |
| The bait balls | "Animated Swimming Tropical Fish School Loop" by LasquetiSpice (CC BY) | `content/shared/creatures/reef-fish-school.glb` |

Three more would add to it and are optional (picked from thumbnails and listed licences, not downloaded or opened):

| For | Model | Author | Licence | Faces | UID |
|---|---|---|---|---|---|
| a real deep-sea shark, passing | [Animated Frilled Shark](https://sketchfab.com/3d-models/2b7eba3fc9aa4cdc8f62d5c2c20c6419) | AneesAnimates | CC BY | 94k | `2b7eba3fc9aa4cdc8f62d5c2c20c6419` |
| jellyfish in place of the built-in ones | [Animated fried egg jellyfish - NHM Wien](https://sketchfab.com/3d-models/9f47a81921ef4b25af115b91c2b7d539) | mwintersberger | CC BY | 27k | `9f47a81921ef4b25af115b91c2b7d539` |
| a squid in the far dark | [Giant Squid Creature](https://sketchfab.com/3d-models/b8b1738f406749aa8ffd53f7ac84132c) | ethanchew | CC BY | 42k | `b8b1738f406749aa8ffd53f7ac84132c` |

### Wanted for three new worlds (2026-12-22)

The owner then asked for the models new worlds would need. Three worlds were proposed, with these models, all within the 500,000-face limit and again picked from thumbnails and listed licences. The owner downloaded the seven savanna models on 2026-12-23 and the world was built from them (Savanna Dawn, below); the dinosaur and Antarctic rows are still open, not downloaded or opened, and the owner may prefer other themes.

| World | For | Model | Author | Licence | Faces | UID |
|---|---|---|---|---|---|---|
| Savanna at sundown | big animal, walking | [African Elephant Bull - Rigged & Animated](https://sketchfab.com/3d-models/436483857ce84c77bd0f6c76fb3d4d2d) | animalanimator | CC BY | 86k | `436483857ce84c77bd0f6c76fb3d4d2d` |
| Savanna at sundown | big animal, walking | [Reticulated Giraffe - Rigged & Animated](https://sketchfab.com/3d-models/b8a7cf34d2614b8c93e76d5300f9aaaa) | animalanimator | CC BY | 59k | `b8a7cf34d2614b8c93e76d5300f9aaaa` |
| Savanna at sundown | herd | [Zebra - Rigged](https://sketchfab.com/3d-models/5d6ff2749afc438b9989f91ecb242574) | NoaSeller | CC BY | 12k | `5d6ff2749afc438b9989f91ecb242574` |
| Savanna at sundown | one, on a rise | [Black-Maned Male Lion - Rigged & Animated](https://sketchfab.com/3d-models/2c724cd1629641389f58eaffce7e8a37) | animalanimator | CC BY | 323k | `2c724cd1629641389f58eaffce7e8a37` |
| Savanna at sundown | walking loop | [Animated Rhinoceros Walking Animal Loop](https://sketchfab.com/3d-models/32abc12d4fe44bd0b116b294194d9615) | LasquetiSpice | CC BY | 32k | `32abc12d4fe44bd0b116b294194d9615` |
| Savanna at sundown | trees | [Acacia tree](https://sketchfab.com/3d-models/bb14c2bb679b4d0bb1c578a27e2ddabf) | evolveduk | CC BY | 8k | `bb14c2bb679b4d0bb1c578a27e2ddabf` |
| Savanna at sundown | landmark tree | [Realistic HD African continental baobab (1/20)](https://sketchfab.com/3d-models/d42e970e89ce43f9b06cfef4d466eb7f) | PlantCatalog | CC BY | 40k | `d42e970e89ce43f9b06cfef4d466eb7f` |
| Valley of dinosaurs | passing predator | [Tyrannosaurus rex – Animated](https://sketchfab.com/3d-models/3f39bdd3b5ee4e9494700c6addf51c23) | animalanimator | CC BY | 38k | `3f39bdd3b5ee4e9494700c6addf51c23` |
| Valley of dinosaurs | flyers | [Male Pteranodon - Natural Locomotion Rig](https://sketchfab.com/3d-models/cfc9ae11a807447dbcaece3753ded59f) | animalanimator | CC BY | 70k | `cfc9ae11a807447dbcaece3753ded59f` |
| Valley of dinosaurs | giants in the distance | [Animated Argentinosaurus (Free)](https://sketchfab.com/3d-models/e5f130a58bb04eb18520bc25f9f01576) | AneesAnimates | CC BY | 80k | `e5f130a58bb04eb18520bc25f9f01576` |
| Valley of dinosaurs | herd | [Triceratop](https://sketchfab.com/3d-models/4425e68c2d8648e79159dc00ddeddf77) | kenchoo | CC BY | 17k | `4425e68c2d8648e79159dc00ddeddf77` |
| Valley of dinosaurs | armoured grazer | [Animated Sauropelta (Free)](https://sketchfab.com/3d-models/c6373f12f3954facb8d5fe48055c9161) | AneesAnimates | CC BY | 83k | `c6373f12f3954facb8d5fe48055c9161` |
| Valley of dinosaurs | plants | [Tropical Plants Pack M02P](https://sketchfab.com/3d-models/2f093afb792742438f0f7ba7eaab90f0) | mozzarellaARC | CC BY | 47k | `2f093afb792742438f0f7ba7eaab90f0` |
| Valley of dinosaurs | ferns (scan) | [fern grass 02](https://sketchfab.com/3d-models/93d1f6a261e24b8394d0ea41cf985ef9) | POLYSCAN3D | CC BY | 2k | `93d1f6a261e24b8394d0ea41cf985ef9` |
| Antarctic ice | colony, walking | [Walking Adelie Penguin](https://sketchfab.com/3d-models/09178de5f7634a7d904716bd14ac1be0) | heydotory | CC BY | 16k | `09178de5f7634a7d904716bd14ac1be0` |
| Antarctic ice | colony, walking | [Walking Emperor Penguin Chick](https://sketchfab.com/3d-models/8985393a97944658bbf5dbc50856194a) | heydotory | CC BY | 15k | `8985393a97944658bbf5dbc50856194a` |
| Antarctic ice | on the floes | [Aniamted Seal](https://sketchfab.com/3d-models/28d9c15e455b4bbca3843ca1a3629b76) | igor-lir | CC BY | 12k | `28d9c15e455b4bbca3843ca1a3629b76` |
| Antarctic ice | icebergs | [Ice Glacier](https://sketchfab.com/3d-models/933b3c2ee51c48bb958d06655d1ff8bd) | gwenchana3 | CC BY | 5k | `933b3c2ee51c48bb958d06655d1ff8bd` |
| Antarctic ice | ice towers (scan) | [Ice Castles NY — Ice Formations](https://sketchfab.com/3d-models/293eff95dafc409f8d203374e0ff45be) | kalois | CC BY | 335k | `293eff95dafc409f8d203374e0ff45be` |
| Antarctic ice | glacier front (scan) | [Svalbard Ausfonna Glacier Wall](https://sketchfab.com/3d-models/5e85cea18e0d453d878ce089da4b0a92) | Sircher | CC BY | 286k | `5e85cea18e0d453d878ce089da4b0a92` |

### Savanna Dawn: built from the owner's seven downloads (2026-12-23)

All seven savanna models in the table above were downloaded by the owner as glTF archives and imported with `node scripts/fetch-sketchfab.ts <uid> <name> --zip <archive>`; every archive's `license.txt` names CC-BY-4.0. Nothing else was added to the world but one model the project already had (the eagle).

| In the world | Model | File | Triangles | Clips used |
|---|---|---|---|---|
| A family of five, walking one round of the plain in file | "African Elephant Bull - Rigged & Animated" by Animal Animator | `content/shared/creatures/elephant.glb` | 85,704 → 59,996 | `02_Walk` |
| One browsing at the near acacia, two wandering round another tree | "Reticulated Giraffe - Rigged & Animated" by Animal Animator | `content/shared/creatures/giraffe.glb` | 58,915 | `04_Eat_Browsing`, `02_Walk`, `01_Idle_Ruminating` |
| A herd grazing on both sides of the well, three keeping watch, four that gallop past on a QUAD | "Zebra - Rigged" by Noa Seller | `content/shared/creatures/zebra.glb` | 12,306 | `Eating`, `Idlle`, `Idle02`, `Gallop` |
| One lion on a rise, who roars on a QUAD | "Black-Maned Male Lion - Rigged & Animated" by Animal Animator | `content/shared/creatures/lion.glb` | 323,332 → 60,003 | `Idle_Breathe`, `Roar` |
| One rhinoceros walking a round right of the well | "Animated Rhinoceros Walking Animal Loop" by LasquetiSpice | `content/shared/creatures/rhino.glb` | 32,418 | `Animation` |
| Sixteen thorn trees, near and far | "Acacia tree" by evolveduk | `content/shared/creatures/acacia.glb` | 8,123 | none |
| The landmark tree left of the well | "Realistic HD African continental baobab (1/20)" by PlantCatalog | `content/shared/creatures/baobab.glb` | 40,163 | none |
| Three eagles turning on the first warm air | "animated EAGLE" by Asim3d (already in the project; Golden Steppe flies it too) | `content/shared/creatures/bald-eagle.glb` | 3,858 | `motion4` |

What was learnt placing them:

- **The models' own sizes mean nothing**: at scale 1 the elephant is 1.9 units high and the zebra 2.2. Each was measured in the engine (`Box3` of its first pose) and scaled to its real height at three world units to the metre: elephant 3.4 to 5.8 (calf to bull), giraffe 5.6 and 6.3, zebra 2.15 to 2.4, rhinoceros 4.7, lion 3.3, acacia 2.5 to 4.3, baobab 9.
- **None of the walk clips carries root motion**, so every walker takes its stride from its feet (`animation.stride: "feet"`); `inspect-world.ts --strides` gives clip rates of 0.88 to 1.23 for the grown animals and 1.52 for the calf, which has to keep up.
- **The zebra's `Gallop` is a short on-the-spot cycle**: a pass of 150 units in six seconds had its legs racing, so the bolting zebras cover 108 to 132 units in 6.6 to 7.8 seconds.
- **The eye is 4.5 m above the plain** (`terrain` base -12.5), lower than in Golden Steppe: what is taller than that (a giraffe's head, a tree's crown) or stands on the first swell (the elephants' far lane) shows against the sky, and the rest against the haze.
- The leaf cards of the acacia and the lion's mane are alpha-tested textures drawn with the `model` layer's dithered fade: at a distance the acacia's crown thins into dots. It was left so: the tree's feathery crown reads as it should from the game's camera.

The owner also downloaded four sea models that day, which were not part of this world and have not been imported: "Jellyfish_001" by n-, "Sculptjanuary 2019, day 1: Giant Squid" by mvick13497 and "Female Great White Shark - Rigged, 9 Animations" by Animal Animator (all CC-BY-4.0 by their `license.txt`), and "Blue jellyfish" by assetfactory, which is under Sketchfab's Standard licence, not a Creative Commons one, so `fetch-sketchfab.ts` will refuse it.
