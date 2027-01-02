# Real asset pipeline

How real-world imagery and scanned models get into the game's worlds. The rule from the visual brief is "real model first, particle enhancement second": anything that should read as a real place, rock, tree or creature comes from photography or photogrammetry. Procedural geometry is kept only for things that are procedural by nature (water, aurora, particles, the board).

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

Manifest example (Tradewind Cove):

```json
"panorama": {
  "src": "textures/spiaggia_di_mondello_band.webp", "elevation": [-10, 40], "offset": 0.125, "exposure": 1.0, "fade": 8,
  "detail": { "src": "textures/spiaggia_di_mondello_detail.webp", "uRange": [0.00165, 0.3183] }
}
```

Panorama options:

- **`offset`:** turns the panorama, as the fraction of a full turn that faces the board.
- **`occlude`:** the photo's land pixels write depth at that distance, so 3D sky effects (the aurora) pass behind real mountains.
- **`dusk`** (a sky option): darkens the photo and fades in stars as a bindable value rises. Stars are masked to the photo's sky.
- **Detail on low settings:** the detail texture costs about 170 MB of video memory, and low detail settings skip it.

In use (Alpine Horizon, Frozen Kingdom, Ancient Garden, Enchanted Wilderness and The Lost Kingdom had one until December 2026; the first two are real land now, see CONTENT_GUIDE.md, "Real land and a still lake", and the others are made of scanned things; The Veil gave up its own in the same month for a wood of real trees in mist that is worked out live):

| World | Panorama | Visible elevations | Detail |
|---|---|---|---|
| Dead Acre | Kloppenheim 04 (Greg Zaal), night-graded | -32..40, the whole surroundings | 16k |
| Tradewind Cove | Spiaggia di Mondello (Andreas Mischok) | -10..40, a 3D lagoon and sand islands in front | 20k |
| The Warden's Spire | Toposcope Sunset (Dario Barresi), graded to a storm dusk with `scripts/panorama_grade.py` | -10..24, a 3D volcanic land and citadel in front; the photo gives the far plain, ranges and the glow under the storm | 16k |
| Future Nights | Shanghai Bund (Greg Zaal) | -5.9..40, a 3D river in front: `occlude` 1500 and a `matte` ring end the water at the far bank and hide the photo's promenade | 16k |
| Ashen Vigil | Aarfontein Pan (Dario Barresi) | -32..40, the whole surroundings, through the stage's own `ashenSky` (the built-in `occlude` classifier reads the warm horizon glow as land, so the stage measures the skyline column by column instead) | 16k |
| Red Horizon | Freight Station (Sergej Majboroda), smoke-and-fire graded by `scripts/red_horizon_assets.py` | -32..40, the whole surroundings, through the stage's own `redHorizonSky`: the grade stores a land mask in the alpha channel (silhouettes much darker than the sky above them, eroded a pixel), which writes depth at 240 m | 16k |
| The Last Frontier | Goegap Road (Greg Zaal, James Ray Cock), dry-season grade (`scripts/panorama_dry_grade.py`) | -6..40, a 3D desert floor in front that melts into the photo at 0.8-1.9 km | 16k |
| Monarch Grove | Forest Slope (Andreas Mischok) | -34..44, the whole surroundings; its near trunks are measured from the picture and stand in the world's depth (`wood.ts`, `grove.ts`), so the butterflies sit on them and fly behind them, and the photograph itself brightens where light passes | 16k |

Two more worlds of 2026-12-24 are built on real things without a panorama. The woods of Painted Springs are renders of two scanned firs (Poly Haven, CC0), in their own colour and in white under three lights, so the world can light them by the hour (`assets/blender/scripts/tree_cards.py`, `scripts/painted_springs_textures.py`). The mountains of Ink and Water are the cliffs of the Na Pali coast of Kauai, read from the U.S. Geological Survey's elevation data and painted with a brush (`scripts/ink_and_water_mountains.py`).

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

Sketchfab hosts realistic rigged animals under CC BY, but downloads need a free account. With the owner's personal API token (Sketchfab, Settings, Password & API), `scripts/fetch-sketchfab.ts` downloads through Sketchfab's official download API:

```sh
node scripts/fetch-sketchfab.ts <uid> <name>
```

The script reads the token from `SKETCHFAB_TOKEN`: the environment variable, or a line `SKETCHFAB_TOKEN=...` in the project's `.env.local`, which git ignores. It is set up on the owner's PC in both places; on another PC, write that file again by hand. **Never print the token, and never write it into a tracked file, a commit message or a document.** Who has it can download in the owner's name: if it ever leaks, make a new one on the same Sketchfab page, and the old one stops working.

- It refuses licences other than CC0, CC BY and CC BY-SA.
- It records the author, page, licence and file MD5 in `assets/external/sketchfab/<name>/source.json`.
- It packs the glTF into a GLB with its skeleton and clips, optimises it into `content/shared/creatures/<name>.glb`, and prints the clip names and the ASSET_LICENSES.md row.
- `--zip <archive>` uses a glTF archive downloaded from the model page instead of the API (no token).
- `--max-triangles <n>` (default 60,000) simplifies heavier models with meshoptimizer: first with open borders locked (collapsing along an open UV seam smears the texture), then with them free, and, for scans whose split normals block the simplifier, without normals (welded, then smooth normals rebuilt). `--max-texture <px>` caps the WebP textures (default 1024).
- `--clips a,b,...` keeps only the named clips (rigs that ship a library of a hundred), `--drop-tracks <node>` removes every clip's tracks on a node (a stray root key that turns the model over in one clip), and `--rest-pose <clip>` makes that clip's first frame the nodes' own pose (rigs exported in a stray pose).

The token is sent only to api.sketchfab.com.

**A licence on a page does not make a model clean: read what the page says before importing it.** Uploaders put CC BY on models taken from games, films and shops. The first Triceratops picked for Valley of Giants turned out to be rebuilt from *Jurassic World Evolution*, and was thrown away; its page said so in one line. A second had to the triangle the face count of a broadcaster's own model. The first pagoda for Ink and Water had a silent page, but the other uploads of its author were buildings of an online game, with the game's file names.

- **Look at what else its author uploaded, and at the names inside the file** (`source.json` links the author; bones, meshes, materials and textures keep the names they were made with). A set of parts numbered as a studio numbers them, or a rig with a studio's names, belongs to somebody else; `Bone.001`, `pCylinder4` and `lambert1` are one person at a desk; `tripo_mat_…` is a model generator (allowed, and said in ASSET_LICENSES.md).
- Good signs: the author says how they made it, shows it elsewhere under the same name, and has other work of the same hand.
- Bad signs: the name of a game, a film or a shop in the title, the tags or the text; an uploader with hundreds of models in every style; no word on where it comes from.
- A model rebuilt from somebody else's CC BY model is fine, but both are credited.
- A clean model without a skeleton is better than a rigged one of unclear origin: `scripts/bake-clips.ts` gives a sculpt a skeleton, a walk and something to do when it halts.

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

To bring one in: on its page choose Download 3D Model, format glTF, and save the archive into `assets/external/sketchfab/` under the name Sketchfab gives it; then `node scripts/fetch-sketchfab.ts <uid> <name> --zip <archive>` (or the same without `--zip`: with the token the script downloads the model itself). The heavy ones need `--max-triangles`.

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

The owner then asked for the models new worlds would need. Three worlds were proposed, with these models, all within the 500,000-face limit and again picked from thumbnails and listed licences. The owner downloaded the seven savanna models on 2026-12-23 and the world was built from them (Savanna Dawn, below); the dinosaur and Antarctic rows were downloaded on 2026-12-24. Their two worlds, Valley of Giants and Sundog Coast, were built on that day with places kept free for them, and have them now.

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
| Valley of dinosaurs | giants in the distance (a mesh from the generator Tripo, as the name of its material says; rig and walk are its author's) | [Animated Argentinosaurus (Free)](https://sketchfab.com/3d-models/e5f130a58bb04eb18520bc25f9f01576) | AneesAnimates | CC BY | 80k | `e5f130a58bb04eb18520bc25f9f01576` |
| Valley of dinosaurs | herd (a sculpt; in place of a first pick that came from a game) | [Triceratops](https://sketchfab.com/3d-models/triceratops-cc4445c4efe1409fbdafc8dd539c6e1b) | martinmor | CC BY | 18k | `cc4445c4efe1409fbdafc8dd539c6e1b` |
| Valley of dinosaurs | duckbills (has a rig, no clips: they are baked) | [Maiasaura With Rig](https://sketchfab.com/3d-models/maiasaura-with-rig-3da9f211ae304bd0afd1d15a290eabbd) | DinoDanDragonMan | CC BY | 18k | `3da9f211ae304bd0afd1d15a290eabbd` |
| Valley of dinosaurs | armoured grazer | [Animated Sauropelta (Free)](https://sketchfab.com/3d-models/c6373f12f3954facb8d5fe48055c9161) | AneesAnimates | CC BY | 83k | `c6373f12f3954facb8d5fe48055c9161` |
| Valley of dinosaurs | plants | [Tropical Plants Pack M02P](https://sketchfab.com/3d-models/2f093afb792742438f0f7ba7eaab90f0) | mozzarellaARC | CC BY | 47k | `2f093afb792742438f0f7ba7eaab90f0` |
| Valley of dinosaurs | ferns (scan) | [fern grass 02](https://sketchfab.com/3d-models/93d1f6a261e24b8394d0ea41cf985ef9) | POLYSCAN3D | CC BY | 2k | `93d1f6a261e24b8394d0ea41cf985ef9` |
| Antarctic ice | colony, walking | [Walking Adelie Penguin](https://sketchfab.com/3d-models/09178de5f7634a7d904716bd14ac1be0) | heydotory | CC BY | 16k | `09178de5f7634a7d904716bd14ac1be0` |
| Antarctic ice | colony, walking | [Walking Emperor Penguin Chick](https://sketchfab.com/3d-models/8985393a97944658bbf5dbc50856194a) | heydotory | CC BY | 15k | `8985393a97944658bbf5dbc50856194a` |
| Antarctic ice | on the floes | [Aniamted Seal](https://sketchfab.com/3d-models/28d9c15e455b4bbca3843ca1a3629b76) | igor-lir | CC BY | 12k | `28d9c15e455b4bbca3843ca1a3629b76` |
| Antarctic ice | icebergs | [Ice Glacier](https://sketchfab.com/3d-models/933b3c2ee51c48bb958d06655d1ff8bd) | gwenchana3 | CC BY | 5k | `933b3c2ee51c48bb958d06655d1ff8bd` |
| Antarctic ice | ice towers (scan) | [Ice Castles NY — Ice Formations](https://sketchfab.com/3d-models/293eff95dafc409f8d203374e0ff45be) | kalois | CC BY | 335k | `293eff95dafc409f8d203374e0ff45be` |
| Antarctic ice | glacier front (scan) | [Svalbard Ausfonna Glacier Wall](https://sketchfab.com/3d-models/5e85cea18e0d453d878ce089da4b0a92) | Sircher | CC BY | 286k | `5e85cea18e0d453d878ce089da4b0a92` |

### Wanted for the ten new worlds (2026-12-24)

All ten worlds of December 2026 run without these models. All are downloaded and are put in one world at a time (Valley of Giants, Sundog Coast, Monsoon Terraces, Ink and Water, Night Train and Echo Hollow are done, Star Atlas stays without models at the owner's wish; where the others stand is in docs/handoff/README.md). A world whose turn has not come has places kept free for them, described in its `slots.json` (what it is, where it stands, what the file has to have, and the finished layer to paste into `stage.json`). Valley of Giants and Sundog Coast take the dinosaur and Antarctic rows of the table above, thirteen models; the 35 here are new, so 48 downloads fill every place but one. **Bold** rows are the ones a world gains most from.

Picked from Sketchfab's public search by picture, licence, face count and description; each one's page is read and its file opened when its world's turn comes, and one that turns out to be doubtful is replaced. Left out on purpose: anything that comes from a game or a film, and models whose author has tagged them `noai`.

| World | For | Model | Author | Licence | Faces | UID |
|---|---|---|---|---|---|---|
| Sundog Coast | snow petrels, flying (3 clips) | [Flying Seagull](https://sketchfab.com/3d-models/07dde3ea7d9048588d3c4edfd37ac20d) | The lighthouse keeper | CC BY-SA | 1k | `07dde3ea7d9048588d3c4edfd37ac20d` |
| Monsoon Terraces | **water buffalo and calf** (a still sculpt its author made with the generator Meshy; its bones, walk and rests come from `scripts/bake-clips.ts`) | [water buffalo](https://sketchfab.com/3d-models/5a4c3796ea7e46ed8df88c60bddde1db) | noguyin | CC BY | 20k | `5a4c3796ea7e46ed8df88c60bddde1db` |
| Monsoon Terraces | **white wading birds** (1 clip) | [Ibis Anim_ Textured](https://sketchfab.com/3d-models/ea7fbc7a164045f6a47031f9677bc596) | ben.mazza | CC BY | 30k | `ea7fbc7a164045f6a47031f9677bc596` |
| Monsoon Terraces | the same birds flying (1 clip) | [stork](https://sketchfab.com/3d-models/224ec84e92424611a1ba9178b663be0b) | chernyi.r | CC BY | 6k | `224ec84e92424611a1ba9178b663be0b` |
| Monsoon Terraces | house on stilts | [Stilt house in DenHung (CanTho - VietNam)](https://sketchfab.com/3d-models/73b917a1b8564feaad1583dfe263c40b) | Wang Sh D | CC BY | 7k | `73b917a1b8564feaad1583dfe263c40b` |
| Monsoon Terraces | palms | [Coconut Palm](https://sketchfab.com/3d-models/26e787f2ff2e4c0fb004c3b0210805a3) | evolveduk | CC BY | 7k | `26e787f2ff2e4c0fb004c3b0210805a3` |
| Monsoon Terraces | bamboo clumps | [Bamboo](https://sketchfab.com/3d-models/b2e6f889630e4ab593376a151836a3e1) | arthur | CC BY | 177k | `b2e6f889630e4ab593376a151836a3e1` |
| Night Train | **steam locomotive** | [BR 01 german steam locomotive](https://sketchfab.com/3d-models/cdf7e415aa75441897c0b5dfb384302f) | Tom Zimmermann | CC BY | 122k | `cdf7e415aa75441897c0b5dfb384302f` |
| Night Train | firs under snow | [Snow Pine Tree and Bush Pack LOWPOLY](https://sketchfab.com/3d-models/7afc4ca23dd84adea90dc0ba8506c500) | sixonetwo | CC BY | 1k | `7afc4ca23dd84adea90dc0ba8506c500` |
| Night Train | village church | [Karelian Orthodox Chapel](https://sketchfab.com/3d-models/0dbc0ad6c0e5447cb817711f2167f76f) | andrea.notarstefano | CC BY | 56k | `0dbc0ad6c0e5447cb817711f2167f76f` |
| Night Train | country station | [Train Station - Nieborowice, Poland](https://sketchfab.com/3d-models/a8c64b5719564007838493cf12960f31) | Balaclava3DStudio | CC BY | 8k | `a8c64b5719564007838493cf12960f31` |
| Night Train | lighthouse | [Phare de Ouistreham LOWPOLY](https://sketchfab.com/3d-models/f4c4bc0bdfe14e35bc08e6221a35802e) | Vlasov Daniil | CC BY | 1k | `f4c4bc0bdfe14e35bc08e6221a35802e` |
| Echo Hollow | **crystal clusters** | [Crystal Cluster (Free)](https://sketchfab.com/3d-models/06d912aa58774a498ac95c90d5a2b614) | chrismartin1337 | CC BY | 40k | `06d912aa58774a498ac95c90d5a2b614` |
| Echo Hollow | boat with a lantern | [Victorian Row Boat](https://sketchfab.com/3d-models/3e9093b6f0ce474da4d8cfea7e01f420) | Ashley Aslett | CC BY | 7k | `3e9093b6f0ce474da4d8cfea7e01f420` |
| Echo Hollow | cave fish (6 clips) | [Rainbow Trout - Redband](https://sketchfab.com/3d-models/442ab10476d0486e8eb689941bc4ad6e) | eb78 | CC BY | 18k | `442ab10476d0486e8eb689941bc4ad6e` |
| Echo Hollow | stalagmites (a mesh from the generator Tripo, as the names in its file say; in place of a first pick of 4k faces that was too plain) | [Stalagmite](https://sketchfab.com/3d-models/stalagmite-d2be479c72384a4fa2abab61bc9a71ce) | korsakovnikita | CC BY | 326k | `d2be479c72384a4fa2abab61bc9a71ce` |
| Echo Hollow | flowstone (museum scan) | [Limonite dripstone](https://sketchfab.com/3d-models/d41f797b9bed4347ae976324a75e532f) | Virtual Museums of Małopolska | CC0 | 240k | `d41f797b9bed4347ae976324a75e532f` |
| Event Horizon | space probe | [Cassini](https://sketchfab.com/3d-models/5914f53edf6040c4b5a03b1e4d446010) | Almaz | CC BY | 24k | `5914f53edf6040c4b5a03b1e4d446010` |
| Event Horizon | **astronaut** (1 clip) | [Animated Floating Astronaut in Space Suit Loop](https://sketchfab.com/3d-models/e2c4b146e58141e4b87917456a9970b1) | LasquetiSpice | CC BY | 58k | `e2c4b146e58141e4b87917456a9970b1` |
| Event Horizon | pieces of a station | [SpaceShips Junk Yard ASSET (part2)](https://sketchfab.com/3d-models/f8fc1c20073448ccb4803335703c9129) | SebastianSosnowski | CC BY | 54k | `f8fc1c20073448ccb4803335703c9129` |
| Event Horizon | split asteroid | [Toutatis asteroid - potential Earth`s impactor](https://sketchfab.com/3d-models/5446cb4764674e49a5e4eda95ed497dc) | SebastianSosnowski | CC BY | 11k | `5446cb4764674e49a5e4eda95ed497dc` |
| Monarch Grove | **monarchs close by** (7 clips) | [Monarch Butterfly (Danaus plexippus) - Animated](https://sketchfab.com/3d-models/9682aebc9f93491b9cf1d0b2f021a87f) | Animal Animator | CC BY | 36k | `9682aebc9f93491b9cf1d0b2f021a87f` |
| Painted Springs | **bison herd** (1 clip; its mesh too is from the generator Tripo) | [Animated Free Bison](https://sketchfab.com/3d-models/be2dcd97db1c4b9c91a7728d9bc89925) | Anees Animates | CC BY | 61k | `be2dcd97db1c4b9c91a7728d9bc89925` |
| Painted Springs | heron (no clips: it will stand) | [Great blue heron Чапля північна](https://sketchfab.com/3d-models/52cffc22bf2441468739ac3ba6d599aa) | Fayer Wildlife 3D | CC BY | 37k | `52cffc22bf2441468739ac3ba6d599aa` |
| Painted Springs | dead pines | [Mid Poly Dead Pine Tree](https://sketchfab.com/3d-models/84b73e8b6efb4ca7b47409c89689927a) | sujirour | CC BY | 6k | `84b73e8b6efb4ca7b47409c89689927a` |
| Ink and Water | **koi** (a white and red one, laid out straight) | [Koi Fish](https://sketchfab.com/3d-models/3e1b80c3653f43349252aab3b4fb1d86) | SDPM Esare | CC BY | 18k | `3e1b80c3653f43349252aab3b4fb1d86` |
| Ink and Water | fishing boat | [Viet Boat](https://sketchfab.com/3d-models/0c84f61608354ea6bf5606b4490aa057) | jojo_kyduyen | CC BY | 4k | `0c84f61608354ea6bf5606b4490aa057` |
| Ink and Water | **old pine** (a bonsai, without its pot) | [Pine bonsai tree](https://sketchfab.com/3d-models/526fa2b9bc344bfdb663d0a16e308b8a) | lannoo.niels | CC BY | 107k | `526fa2b9bc344bfdb663d0a16e308b8a` |
| Ink and Water | pagoda (that of Zentsuji, built in 1884) | [Zentsuji Gojyunotou (Five Storied Pagoda)](https://sketchfab.com/3d-models/a56954aeb62f43d1a323ffb8c373cece) | Akihiko Tarutani | CC BY | 591k | `a56954aeb62f43d1a323ffb8c373cece` |
| Ink and Water | bamboo stems (three of its ten) | [Bamboo](https://sketchfab.com/3d-models/420d5be345904567a51466259c9476a2) | 1-3D.com | CC BY-SA | 57k | `420d5be345904567a51466259c9476a2` |
| Ink and Water | **dragon** (a bare sculpt; its colours are the world's) | [Chinese Dragon](https://sketchfab.com/3d-models/fa05f2a6596041938152a84a956212e0) | youmeowmeow | CC BY | 137k | `fa05f2a6596041938152a84a956212e0` |

The rice planters of Monsoon Terraces have no good free model (a person in a conical hat who bends down to plant); their place stays empty.

Second choices, only if one above disappoints: buffalo [Water Buffalo](https://sketchfab.com/3d-models/52704a4f28eb437694affaed27dec3cb) by kenchoo (CC BY, 30k, `52704a4f28eb437694affaed27dec3cb`); white wading birds [Crane Male 001](https://sketchfab.com/3d-models/a67274660d1e427b89c66ba244d1b658) by pitopuy (CC BY, 35k, `a67274660d1e427b89c66ba244d1b658`); house on stilts [ISAN THAI HOUSE HERNKEAY](https://sketchfab.com/3d-models/fc28f1e1b5ac45e4803cd0f7642da0ab) by suchartstudio (CC BY, 120k, `fc28f1e1b5ac45e4803cd0f7642da0ab`); locomotive [JNR D51](https://sketchfab.com/3d-models/b42756245d814b10b8b859642d5c888d) by Stormer332 (CC BY, 278k, `b42756245d814b10b8b859642d5c888d`); church [Altstädtische Kirche](https://sketchfab.com/3d-models/2f2d2056af104813aac73a4c753d9c2f) by Kisielev Mikhail (CC BY, 74k, `2f2d2056af104813aac73a4c753d9c2f`); lighthouse [Lighthouse](https://sketchfab.com/3d-models/017e775cb72349b99e08cfe93ae7ad29) by dylanheyes (CC BY, 158k, `017e775cb72349b99e08cfe93ae7ad29`); cave fish [Carp Fish](https://sketchfab.com/3d-models/ef0c406d4ca84242a0464abecb7d7037) by huykhoi2407 (CC BY, 7k, `ef0c406d4ca84242a0464abecb7d7037`); armillary sphere [Armillary sphere (1828)](https://sketchfab.com/3d-models/b57c5788aadb426784b30fc9b6d4cd0f) by Virtual Museums of Małopolska (CC BY, 126k, `b57c5788aadb426784b30fc9b6d4cd0f`); astronaut with a tether [drifting Astronaut](https://sketchfab.com/3d-models/739af7000c0242d8b327d7fdf6062aaa) by Lukas Hahn 3D (CC BY, 117k, `739af7000c0242d8b327d7fdf6062aaa`); bison [bison](https://sketchfab.com/3d-models/e0bcfce727c5430daa32ff196b4a6b41) by ap-school (CC BY, 50k, `e0bcfce727c5430daa32ff196b4a6b41`); dead pines [4 Dead Firs Trees pack (high-Poly)](https://sketchfab.com/3d-models/e844586b21d04da9a7bfded2e1b55a10) by Sereib (CC BY, 123k, `e844586b21d04da9a7bfded2e1b55a10`); koi [Koi Fish](https://sketchfab.com/3d-models/8338f778de8145e1b77083a972871b23) by all of life (CC BY, 18k, `8338f778de8145e1b77083a972871b23`); old pine [Japanese Black Pine](https://sketchfab.com/3d-models/f0cb4705f1c446c7bc393fdbfcdf024a) by matt z chan (CC BY, 159k, `f0cb4705f1c446c7bc393fdbfcdf024a`); dragon [Chinese dragon](https://sketchfab.com/3d-models/a5ad5ec06f43461f95bb93e95fe7553b) by MAXDESIGN-3D (CC BY, 51k, `a5ad5ec06f43461f95bb93e95fe7553b`).

Download each as glTF into `assets/external/sketchfab/` under the name Sketchfab gives it; the import is the same as for the earlier ones (`fetch-sketchfab.ts … --zip`), with `--max-triangles` for the heavy ones (flowstone, dragon, bamboo clumps, old pine, locomotive).

### Models made out of downloads (2026-12-25)

Since animals and things are solid by default, some models are needed in a form no download has. Each is made by a script out of the original, so that it can be made again:

| Script | Makes | Used for |
|---|---|---|
| `scripts/models.ts` | nothing by itself: searches, reads where a model comes from, photographs it, writes its licence row and credit | every new model |
| `scripts/fish-model.ts <name>` | three light bodies out of a photogrammetry scan of a fish, whose many loose pieces the usual simplifier tears apart | `sardine.glb`, `lanternfish.glb`: shoals of thousands |
| `scripts/still-model.ts <name> --triangles 4000,420` | light copies without a skeleton of an animated model | `bat-still.glb`: Echo Hollow's bats |
| `scripts/build-cherry.ts` | Ancient Garden's old cherry out of the scan of its hillside: the tree without the ground, light, with the places its blossom hangs from (`tree`; `scripts/cherry-shape.ts` is the geometry), the strands of blossom out of a scanned twig (`blossom`), and the moss (`moss`) | `content/shared/creatures/miharu-cherry.glb`, `content/stages/ancient-garden/textures/`, `cherry-ground.json` |
| `scripts/build-christmas.ts` | Christmas Eve's models: the cottage cut out of the scan of its hillside with a strip of its yard (`cottage`), the spruce without its dead wood (`tree`), Santa Claus sat down in his sleigh, with arms that move (`sleigh`), star and bauble (`trim`), the full moon out of NASA's map (`moon`), the surface of fresh snow (`snow`); `scripts/christmas-shape.ts` is the geometry, `scripts/scan.ts` what it shares with `build-cherry.ts` | `winter-cottage.glb`, `norway-spruce.glb`, `santa-sleigh.glb`, `christmas-trim.glb`, `content/shared/textures/full-moon.webp`, `content/stages/christmas-eve/cottage-ground.json`, `textures/snow-soft.webp` |
| `scripts/build-forge.ts` | Ember Foundry: the inside of a scanned barn (`hall`) and the machines of a Swedish forge (`hammer`, `furnace`, `cart`), a million triangles each made light, what they lose of their shape kept as a picture of their surface; then the light of every fire, of the sky in the door and of the sun worked out into every corner, with its shadows (`light`; `scripts/light.ts` does it, in several threads), one file for the level (`models`) and the grain of ground and timber (`stuff`). `scripts/forge-shape.ts` is the geometry. Two runs at a time are too much for the memory; `--look <folder>` draws what came out | `content/stages/ember-foundry/models/forge.glb`, `textures/` |
| `scripts/build-eruption.ts` | Ember Core: the volcano of Geldingadalir out of the scan of its first morning, laid over the heights of the land before it (ArcticDEM, IslandsDEM; `scripts/geotiff.ts` fetches a window of each). `look` draws a quick view from anywhere, `maps` the pictures of heat, flow, ground, slope and light, `land` the country as one mesh, `stuff` the grain of the ground and the ropes of the crust. `scripts/eruption-shape.ts` is the geometry | `content/stages/ember-core/models/land.glb`, `textures/`, `light.json` |
| `scripts/build-veil.ts` | The Veil's drowned wood out of six dead and leafless trees of a botanical series: those near the viewer as models with a tenth to a third of their triangles (`trees`), all of them as pictures for the wood behind, with how much of every point the tree covers and which way the wood faces there (`cards`; `scripts/tree-cards.ts` draws them) | `content/stages/the-veil/models/trees.glb`, `textures/wood.webp`, `textures/wood-facing.webp`, `wood.json` |
| `scripts/build-web.ts` | The Web: a wasp spider with joints in her legs (`spider`; `scripts/spider-rig.ts` finds them on the scan), the thistle that stands in focus (`thistle`), and eleven pictures of plants, each spread as a lens spreads what it is not focused on, at three distances (`meadow`) | `content/stages/the-web/models/spider.glb`, `models/thistle.glb`, `textures/meadow.webp`, `textures/meadow-facing.webp`, `meadow.json` |
| `scripts/build-storm.ts` | Dark Storm: the Flying Dutchman out of Poly Haven's pinnace (`ship`): timber and sails light, with how much of the sky and of the morning sun reaches each corner, her ropes and rope ladders as lines (`scripts/ship-ropes.ts`), the places where fire sits on masts and yards, the name on her stern painted over; and the net of foam on the sea, which is computed (`foam`; `scripts/sea-foam.ts`) | `content/stages/dark-storm/models/ship.glb`, `textures/ship.webp`, `textures/sails.webp`, `textures/foam.webp`, `rig.json` |
| `scripts/build-wilderness.ts` | Enchanted Wilderness out of fifteen scans: trunks of any height out of two trees whose scans end at three and five metres (`trunks`; `scripts/trunk-shape.ts` lays the bark flat), stump, owl and toadstools light (`things`), six mushrooms (`caps`) and where they grow on the bark (`fungi`), ferns, leaves and an oak branch (`plants`), whole oaks and ferns as pictures for the wood behind (`far`, `tufts`; `scripts/tree-cards.ts`), moss and fallen leaves (`floor`) | `content/stages/enchanted-wilderness/models/`, `textures/`, `fungi.json` |
| `scripts/build-mars.ts` | Morning on Mars: the canyon out of eight maps of heights (`land`; `scripts/geotiff.ts` fetches a window of each, `scripts/mars-shape.ts` lays them over one another), the ground out of five scans, painted into one picture for the viewer's eye (`ground`; `scripts/mars-ground.ts`, `scripts/mars-mend.ts`), what stands before the sun there (`light`; `scripts/mars-light.ts`), NASA's rover and helicopter light and with joints (`rover`, `copter`; `scripts/mars-craft.ts`, `scripts/craft-shape.ts`) and how they stand (`stand`) | `content/stages/morning-on-mars/models/`, `textures/`, `stands.json` |
| `scripts/build-city.ts` | Eternal City: the pictures of a Roman district without the light they were painted with (`bare`), its parts set down on two banks and packed into one picture (`cut`; `scripts/city-shape.ts`), what every kind of fire, the moon and the sky throw on them (`light`), a piece of an aqueduct (`arches`), a galley with one oar and her ropes as lines (`galley`), two trees that know how light gets into their crowns (`trees`; `scripts/city-trees.ts`, `scripts/crown-light.ts`), the far shore out of a map of heights (`shore`; `scripts/utm.ts`) and the sky of a night of the year 204 (`stars`; `scripts/night-sky.ts`). Light is worked out by Blender (`scripts/bake_city.py`) | `content/stages/eternal-city/models/`, `textures/`, `*.json` |
| `scripts/build-giza.ts` | Ozymandias: the two walls of a scanned pyramid that are seen, their photographs laid flat, without sky on their edges and without the sun of that day (`pyramid`; `scripts/giza-shape.ts`), a colossus set upright and a sphinx, only what is seen of them, with how much of the sky every corner sees (`king`, `sphinx`), the slopes of rippled sand out of a photographed surface (`sand`), the Milky Way and the stars by their place in the sky (`stars`; `scripts/night-sky.ts`) | `content/stages/ozymandias/models/`, `textures/`, `stars.json` |
| `scripts/build-balloon.ts` | Dawn Patrol: a finer, smooth envelope laid over a balloonist's own model, basket, burner and wires taken from it, in three levels of detail, with the light of the burner worked out into every corner | `content/shared/creatures/hot-air-balloon.glb` |
| `scripts/build-bosque.ts` | Dawn Patrol: five whole black poplars in their autumn leaves drawn as pictures, with the way every leaf faces (`scripts/tree-cards.ts`, `scripts/plant-sheet.ts`) | `content/stages/dawn-patrol/textures/poplars*.webp` |
| `scripts/build-rio.ts` | Open Arms: Rio de Janeiro as it is seen from beside the summit of Corcovado, out of the city's own open maps and Copernicus' heights (`city`; `scripts/rio-data.ts` fetches and keeps them, `scripts/lerc.ts` unpacks tiles of heights, `scripts/rio-shape.ts` has houses, shadows, trees, lamps and ways through the streets), the stars of that midnight (`stars`; `scripts/night-sky.ts`), a quick view of the result (`look`) | `content/stages/open-arms/textures/city-*.webp`, `ring-*.webp`, `lights.json`, `stars.json` |
| `scripts/build-corcovado.ts` | Open Arms: the statue of Christ with fewer faces, its terrace over the plan of the real one and the rock below, with the light of floodlamps, lamps and four heights of the sun in every corner (`summit`; `scripts/corcovado-shape.ts`, `scripts/light.ts`), the cast-iron lamp and three surfaces of stone (`stuff`), seven trees as pictures seen from a little above (`trees`; `scripts/tree-cards.ts`, `scripts/plant-sheet.ts`) | `content/stages/open-arms/models/`, `textures/`, `summit.json` |
| `scripts/build-watch.ts` | Ten Thousand Li: the Great Wall at Wulonggou as it is seen from the level's eye. `scene` puts together the scans of tower and Wall, the mountains (Copernicus), the line of the Wall (OpenStreetMap) and what grows there; `paint` has Blender work out the light on it, one light at a time (`scripts/bake_watch.py`, on the graphics card); `pack` makes the level's pictures of it and writes down which fires can be seen. `--rough` does all three small and fast; `mend <left,top,right,bottom>` draws only a piece of the finished picture again. `stars` is the sky of that night (`scripts/night-sky.ts`), `leaves` the oak leaves in the wind | `content/stages/ten-thousand-li/textures/`, `fires.json`, `stars.json` |
| `scripts/build-crane.ts` | Crane Castle: Tsuruga Castle as it is seen from the level's eye. `scene` puts together the scan of the castle, the armour of the guard, cherry trees, pines, turf and the hills behind (Copernicus), once whole and once only what stands close by; `paint` has Blender work out the light on it, one light at a time (`scripts/bake_crane.py`, on the graphics card, a quarter of an hour); `pack` mends the cracks of the scan and makes the level's pictures. `--rough` does all three small and fast. `stars` is the sky of that night. What every painted view needs is in `scripts/baked-view.ts` and `scripts/bake_view.py` | `content/stages/crane-castle/textures/`, `stars.json` |
| `scripts/build-crater.ts` | Folded Sky: Crater Lake as it is seen from the level's eye, half a kilometre over the water, and as the lake mirrors it. `maps` fetches heights, photographs and trees of 55 squares; `scene` lays them out, takes the summer sun out of the photographs (`scripts/crater-shape.ts`) and plants every tree; `paint` has Blender work out the light on it, one light at a time (`scripts/bake_crater.py`, about five minutes on the graphics card, 9 GB of memory); `pack` makes the level's pictures. `--rough` does both small and fast. `stars` is the sky of that morning, `crane` the paper crane | `content/stages/folded-sky/textures/`, `stars.json`, `content/shared/creatures/paper-crane.glb` |
| `scripts/build-moon.ts` | Earthlight: the crater Amundsen near the Moon's south pole as it is seen from the level's eye. `maps` fetches heights, the Earth, the Milky Way and the stars; `ground` lays the maps over one another, takes the instrument's mistakes out of them and digs the small craters (`scripts/moon-ground.ts`); `land` draws the ground and works out for every point how far the sun has to rise to reach it, for fifteen hours, on all cores (about three minutes; `--rough` small and fast); `dust` finds places where dust lies and how high the shadow lies over each; `sky` makes the pictures of Milky Way, Earth and stars | `content/stages/earthlight/textures/`, `stars.json`, `dust.json` |
| `scripts/build-skyline.ts` | Broken Skyline: the bombed city as it is seen from the level's eye. `scene` puts together the scans of ruins, rubble, cars and trees on a street with craters (a building closed by its scan is broken open, a doubled one broken off lower); `paint city\|wet\|air` has Blender work out the light on it, one light at a time (`scripts/bake_skyline.py`): the city, what its wet streets mirror, the light in its dusty air; `clouds` draws the two decks of cloud; `pack city\|decks\|sheets` makes the level's pictures. `--rough` does all of it small and fast, `--missing` goes on where a run was broken off. At full size the city needs seven gigabytes of memory | `content/stages/broken-skyline/textures/` |
| `scripts/fluid.ts` | Hot gas: `great`, `other` (mushroom clouds), `column` (black smoke) and `flames`, simulated on the graphics card in the browser (`scripts/fluid-page.ts`) and drawn with the light of each picture worked out by rays; what comes out is numbers in `.cache/fluid/`, which the level's builder packs into sheets for `flipbook`. About a minute and a half for one at full size, seconds with `--rough` | `.cache/fluid/` |
| `scripts/build-kingdom.ts` | The Lost Kingdom as it is seen from the level's eye. `scene` puts together the scans of the temple, the gate, the carved wall, stela, altar and trunks, the rocks and thousands of plants; `paint` has Blender work out the light on them, one light at a time, for the whole place, for what stands close by and for what the pool mirrors (`scripts/bake_kingdom.py`, on the graphics card, a quarter of an hour; it needs 10 to 12 GB of memory at full size), `air` the light that hangs in the mist; `pack` makes the level's pictures of it. `pool` measures the depth of the water and where it is open, `fall` lets drops run down over the stones, `stars` is the sky of that night. `--rough` does it small and fast | `content/stages/lost-kingdom/textures/`, `fall.json`, `stars.json` |
| `scripts/build-cave.ts` | the rock of Echo Hollow as one surface with its soft shadows, out of the world's own `field.ts` | `content/stages/echo-hollow/models/cave.glb` |
| `scripts/build_carriage.py`, `scripts/build_trackside.py` (Blender) | the coach on its bogies, and the poles, lamps and rails in one file, with fewer triangles and shared textures | Night Train |
| `scripts/bake_tree_cards.py` (Blender) | pictures of whole trees, with their normals, for trees far off | `content/shared/textures/tree-cards.webp` |

### Savanna Dawn: built from the owner's seven downloads (2026-12-23)

All seven savanna models in the table above were downloaded by the owner as glTF archives and imported with `node scripts/fetch-sketchfab.ts <uid> <name> --zip <archive>`; every archive's `license.txt` names CC-BY-4.0. Nothing else was added to the world but one model the project already had (the eagle).

The table tells how the world was first built. Since 2026-12-24 every animal in it walks, halts and grazes on a round of its own, and there are six elephants (FEATURES.md, note 25). They are solid models by default, and drawn in dots for who chooses that (the setting "Animals and objects", 2026-12-25).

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

The owner also downloaded four sea models that day, which were not part of this world. "Female Great White Shark - Rigged, 9 Animations" by Animal Animator has been imported since and swims in The Abyss and in Blackwater. Not imported yet: "Jellyfish_001" by n- and "Sculptjanuary 2019, day 1: Giant Squid" by mvick13497 (both CC-BY-4.0 by their `license.txt`), and "Blue jellyfish" by assetfactory, which is under Sketchfab's Standard licence, not a Creative Commons one, so `fetch-sketchfab.ts` will refuse it.
