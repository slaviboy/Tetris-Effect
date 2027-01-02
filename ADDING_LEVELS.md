# Adding a level

How a level of this game is made, from an idea to a pushed commit. Written for an AI (or a person) who has never seen this repository. Follow it from top to bottom and you end with a level that plays, looks like the others, passes every test and may be shipped.

**One word for three things:** the owner says *level*, the documents say *world*, the code says *stage*. They are the same: a folder in `content/stages/`.

| If you want to | Go to |
|---|---|
| see a new level on the screen in two minutes | [2](#2-the-short-way-a-level-in-two-minutes) |
| know what the owner likes and what they threw out | [3](#3-what-a-good-level-is) |
| download a 3D model, or find the API key | [6](#6-the-api-key), [7](#7-3d-models) |
| know which files to touch when the level is done | [13](#13-integration-what-happens-by-itself-and-what-you-do) |
| find out why something does not work | [15](#15-when-something-goes-wrong) |

This guide is the way through; [CONTENT_GUIDE.md](CONTENT_GUIDE.md) is the reference (every field, every built-in layer, every parameter). [CLAUDE.md](CLAUDE.md) holds the rules of the whole repository: read it first, it wins where the two differ.

## 1. How a level fits into the game

A level is content, not engine. It never touches the menus, the scoring or the board, and nothing has to be registered: Vite finds every `content/stages/*/stage.json` when it builds, checks it, and the level is in the menus, sorted by `order`.

```
content/stages/<id>/
  stage.json        what the level is: colours, blocks, layers, music, effects        required
  stage.ts          registers the level's own layers                                  if it has any
  <layer>.ts        one file a layer, with its parameters and their meaning
  living.json       how the level answers its music, and what happens on its own
  music/main.ts     its track: a score in code, played live by the game's synthesiser
                    (every file in music/ is a track; its test lies beside the folder: music.test.ts)
  *.test.ts         tests of what is special to it
  previews/         thumb.jpg and backdrop.jpg, photographed from the game
  assets.json       where every file comes from
content/shared/creatures/*.glb   the 3D models, shared by all levels
```

- **Layers** are drawn in the order of `environment.layers`. A layer is a built-in one (`sky`, `terrain`, `water`, `grass`, `particles`, `model`, `godRays`, `aurora` …: [CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 5) or one of your own.
- **Your own code imports only `@game/sdk` and `three`.** ESLint refuses anything from `src/`. If the SDK lacks something, it can grow (a minor version, a row in CONTENT_GUIDE.md's table), but no level needs that to be good.
- **The game drives a layer** through a few hooks: `update(frame)`, `onGameEvent` (a landing, a clear), `onCall` (something the level calls in), and *reactive targets* the music and the run turn up and down.
- **Materials are TSL** (three.js' shader language), so one source runs on WebGPU and on WebGL 2.

## 2. The short way: a level in two minutes

```sh
npm install                                     # once
node scripts/new-world.ts paper-moon "Paper Moon" --theme space --color "#37d6a0" --second "#ff9a5a"
node scripts/view-world.ts paper-moon night dawn day
node scripts/check-world.ts paper-moon
```

`new-world.ts` copies [content/template/](content/template) under your names, in your colours, and writes the rows in [ASSET_LICENSES.md](ASSET_LICENSES.md). What you get is a real level: a sky that dawns, a sea of dots, rings under a landing, a great wave for a QUAD, a track, reactions to the music, tests. `view-world.ts` photographs it in ten seconds with the game's own renderer; the pictures are in `test-results/views/`. To play it: `npm run dev`, http://localhost:5173, *Play*, *World*, and it stands at the end of all worlds and under its theme. The themes are the tabs of the chooser: `space`, `heights`, `ice`, `woods`, `open`, `cities`, `deserts`, `shore`, `underwater`, `fire`.

Then replace it piece by piece, and look after every piece. Read [content/template/field.ts](content/template/field.ts) before you write a layer: it shows once how everything asked of a layer is done.

## 3. What a good level is

These are the owner's own wishes, gathered over 49 levels. They decide whether a level stays.

- **One strong subject and air around it.** A place that can be named at a glance. *A finished level is not filled up with objects:* Star Atlas got four well-made models added and the owner had them taken out again ("better before these new objects"). Ask what the picture lacks before you add anything.
- **What is an object is a solid 3D model, in every level.** Animals, trees, buildings, trains, boats, rocks: real models in the level's own light, with a shadow under them. That is what everybody sees unless they switch it to dots (*Settings*, *Graphics*, "Animals and objects"), so a level has to look good both ways, and solid first.
- **Dots are for what nature makes out of points:** stars, snow, mist, dust, spray, sparks, fireflies; thousands of them that move together like one living thing.
- **The land is real as well.** A photograph around the board is not a place: levels that were little more than one are being rebuilt for that reason. Build ground, water and sky in 3D, with textures and shapes of real stone, snow and wood. **A real mountain range, canyon or coast** comes out of the survey's heights with one command and is lit by your level (`scripts/build-relief.ts`; CONTENT_GUIDE.md, section 9, "Real land and a still lake"); [alpine-horizon](content/stages/alpine-horizon) is the example to read, and [frozen-kingdom](content/stages/frozen-kingdom) the one for ice, winter and scans that stand far away.
- **Moving Sands is the owner's favourite level.** Look at its caravan for how a thing should move. Never change that level, and leave it as it is when you change shared code.
- **Real models, never home-made ones.** No creature, plant, rock, building or prop made out of code, not even a silhouette, and never the low-poly kit (`content/shared/flora/flora.glb`) or the layers that draw home-made things (`scatter`, `swarm`, `conifers`, `kelp`, `jellyfish`, `fishSchool` without a scan in `src`, `dragonflies`, `city`). A train of home-made boxes was the owner's worst disappointment: search Sketchfab before you build, always. Yours to write is what nature makes by a process: sky, light, stars, water, weather, terrain, snow, sand, smoke, grass, ink, swarms.
- **Animals walk like living things** (they stop, look, graze, go on, nobody in step), never through each other, and never come near the board.
- **Night first.** Every run begins in the dark and earns its daylight. The night is a picture of its own, full of things that shine, never a dimmed day; the day must be worth earning.
- **The board is untouchable.** Nothing on it, over it or around its blocks: no beams, rings, flares, halos or flashes. What stands behind it is always darker than the blocks.
- **It must run fast** on the owner's machine (2560×1080 at 144 Hz) while other programs use it too.
- **Original.** No level, look, sound or tune of the original Tetris Effect (the commercial game this one is named after) or any other game. A theme such as "balloons" or "the Moon" is free; its realisation there is not. If your level begins to resemble one, turn away from it.
- **Every number that decides how it looks is a parameter** in a schema, with a comment that says what it is and in which unit, so that anyone can tune the level without reading shaders.

Ask the owner before you build something large that they did not ask for, and one question at a time. They like short answers, pictures and links to try things.

## 4. From an idea to a picture

This is how the levels here came about. The order matters: each step is cheap to change while the next one does not exist yet.

1. **One sentence.** What is this place, and why is it dark in the beginning? "The dark hour before sunrise over a sea of mist: a balloon shows itself only while its burner fires." If the sentence has no reason for the night or for a QUAD, look for another one.
2. **Look at the real thing.** How large is it, how does it move, what light is on it, what is its physics? Write the numbers down. The levels are convincing where they obey something real: the swell of deep water, the ring of a 22° halo, an animal's stride.
3. **Two pictures in words**, one of the night and one of the day: what stands near, in the middle, far away; where the light comes from; which two or three hues there are. Then the block's one colour: one that no other level has beside it in the list, and that stands out against both pictures.
4. **What moves, and what answers.** Fill in this table before you write code:

   | Moment | Size of the answer |
   |---|---|
   | a landing, a hard drop | small and near: a ripple, a puff, a few dots stirred below the board or beside it |
   | a clear of 1 to 3 lines | the front that rolls out from the board through everything (`clearFront`), and one event of the level's own, growing with the lines |
   | a QUAD (4 lines) or a perfect clear | the set piece: 6 to 12 seconds, unmistakable, beside the board, never a flash. A second one inside it extends or varies it |
   | combo, back-to-back (`game.heat`) | things grow busier |
   | the stack near the top (`game.danger`) | the level tightens a little, without alarm |
   | the music's build, drop and quiet | what winds up, what opens, what belongs to the silence |
   | a fifth, two fifths … of the run | something arrives that was not there before |
5. **Rough picture first.** Sky, ground and the one subject as plain shapes in the right place, size and light. Photograph night, dawn and day. If that is not a place yet, detail will not make it one.
6. **Then the loop, five to ten times:** photograph, look at it as a stranger would, write down the three to six worst things, fix them all, photograph again. Judge at full size, and judge movement from a strip of frames, never from the code.

## 5. The stage you are dressing

| | |
|---|---|
| Board | 10 × 20 cells of one unit around the origin: x −5 … 5, y −10 … 10, z 0 |
| Camera | about (0, 1.5, 31), looking towards −z; vertical field of view 42° |
| Picture | 2560×1080: ±42° across, ±21° up and down. At 16:9 only ±34° across: check both |
| Hold and Next | about 14° to the left and right, 15° up; score, level and lines in a column under Hold, down to about 4° over the horizon |
| Calm space | keep the cone of about 20° around the view quiet: nothing bright, busy, large or fast in it. The level lives left and right of it (from 18° on), below, and far behind it, dimmed |
| Places | what stands `d` units away at `a` degrees: x = d·sin a, z = 31 − d·cos a |
| Distances | near 30 to 60, middle 60 to 140, far 140 to 400, horizon beyond; the camera sees 2300 units |
| Size | one unit is one block. Living things: about 3 units to the metre near the board; landscapes may be compressed |
| Pixels | at 2560×1080 one pixel at distance `d` is `d`/1410 units |

The lens stretches what stands far from the middle (1.16 times at 30°). Land and creatures hide it; a sun or a moon becomes an egg: draw a disc that much narrower (`moonPlane` in Night Train's [sky.ts](content/stages/night-train/sky.ts)).

**Dots that read as a thing and not as noise:** 1.5 to 4 pixels wide, one to three of their widths apart where it should look solid, thinning to its edges; many small ones and a few large; clustered along what the thing *is* (contours, streams, fibres, crests), never strewn evenly. Additive dots add up: brightness 0.3 to 0.6 in a dense cloud, 0.8 to 1.2 for a body, 2 to 4 for single sparks. Neighbours move nearly together: a large slow movement, a middle one and a very fine one. Nothing repeats visibly within 20 seconds.

## 6. The API key

Sketchfab gives its models only to people with an account. The owner's key stands for theirs.

- **What needs it:** only the download in `scripts/fetch-sketchfab.ts`. Searching, reading a model's page, looking at it and recording it need no key.
- **Where it is:** on the owner's PC in two places, and the script finds it in either: the Windows user variable `SKETCHFAB_TOKEN`, and the line `SKETCHFAB_TOKEN=…` in `.env.local` in the project folder. Git ignores that file.
- **Is it there?** This says so without showing it:

  ```sh
  node --env-file-if-exists=.env.local -e "console.log(process.env.SKETCHFAB_TOKEN ? 'the key is there' : 'no key')"
  ```

- **On another PC, or when it is lost:** sketchfab.com, *Settings*, *Password & API*, copy the API token, and write the line into `.env.local` by hand. The owner does that; do not ask for the key in a chat.
- **Without a key:** the owner downloads the glTF archive on the model's page, and `--zip <file>` takes it from there.

**Rules without exception.** Never print the key, never write it into a file that git tracks, a commit, a document, a memory or a message, never pass it on a command line. The script sends it to `api.sketchfab.com` and nowhere else. Who has it can download in the owner's name: if it ever leaks, the owner makes a new one on the same page and the old one stops working. This document says where the key is and will never say what it is.

## 7. 3D models

### 7.1 Find one, and read where it comes from

```sh
node scripts/models.ts search "hot air balloon" "balloon basket"     # free licences only, without known copies
node scripts/models.ts about <uid> <uid>                             # its page, and what else its author uploaded
```

Only **CC0, CC BY and CC BY-SA** can be used (never NonCommercial or NoDerivatives, and nothing tagged `noai`). A free licence does not make a model clean: people put CC BY on models they took out of games, films and shops, and the game may not use those.

- **Good signs:** the page says how it was made; the author has other work of the same hand; the names inside are one person at a desk (`Bone.001`, `pCylinder4`, `lambert1`).
- **Bad signs:** the name of a game, a film or a shop; an uploader with hundreds of models in every style; no word on where it comes from; parts numbered as a studio numbers them; exactly the face count of a known model. `about` points out the words, but you have to read the page yourself.
- When in doubt, leave it. Several good-looking models were thrown away here for this alone.

**Authors who have proved good:** ffishAsia-and-floraZia (CC0: hundreds of scans of real fishes, insects, spiders, flowers and grasses; a cube of colours lies beside each of them, and the animals have no skeleton), PlantCatalog (CC BY: trees and bushes after botanical models, each in many ages), WildMesh 3D (CC BY: animals with many clips), Poly Haven (CC0). `models.ts search` finds more; read each page all the same.

Look for: realistic, under about 500,000 faces, textures that hold up at the size you need, and for an animal a skeleton with a walk and something to do when it stands. A clean model without a skeleton beats a rigged one of unclear origin (7.4).

Other clean sources, with a script each: **Poly Haven** (CC0: `fetch-polyhaven.ts`, `fetch-polyhaven-textures.ts`, `fetch-panorama.ts`), **NASA** and **USGS** (public domain; `space_assets.py`, `ink_and_water_mountains.py`; NASA has 3D models of its spacecraft at science.nasa.gov/3d-resources, whose logos must be painted out, and USGS has the heights of other planets too, where every map has a licence of its own). Every download goes into `assets/external/<source>/<name>/` with a `source.json` (address, author, licence, date, MD5); git keeps the `source.json`, not the archive.

### 7.2 Download it

```sh
node scripts/fetch-sketchfab.ts <uid> <name>
```

`<name>` is yours: small letters, digits, hyphens. This saves the archive and its `source.json` in `assets/external/sketchfab/<name>/`, packs the model with its skeleton and clips, simplifies it to at most 60,000 triangles, makes WebP textures of 1024 pixels, and writes `content/shared/creatures/<name>.glb`. It refuses a licence that cannot be used. Cutting the same model again asks Sketchfab nothing.

A download is a stranger's file: open it with these scripts only, and Blender files only with `blender -b -Y --factory-startup` (no scripts of theirs run).

### 7.3 Look at it, and cut it to what you need

```sh
node scripts/models.ts look <name>                                   # the raw download
node scripts/models.ts look content/shared/creatures/<name>.glb      # what the game will load
node scripts/models.ts look <name> --clip Walk --frames 8 --views side
```

It prints the real size, the clips, the names inside, and saves a sheet of pictures in `test-results/models/`. Look for: which way it faces, whether its feet are at 0, parts that do not belong, clips that jump.

| The model | Options of `fetch-sketchfab.ts` |
|---|---|
| is too heavy, or too coarse | `--max-triangles 30000`, `--max-texture 2048` |
| brings a hundred clips | `--clips Walk,Idle,Eat` |
| lies askew before a clip plays | `--rest-pose <clip>`, `--drop-tracks <node>` |
| is a scan with half a meadow around it | `--keep x0,y0,z0,x1,y1,z1`, `--drop …`, `--pale 0.08`, `--pieces 1`, `--nearest`, then `--stand` |
| is a scan of a thing that lies on its own ground | `--lift 0.3` takes away everything lower than that over the ground and lays the ground level; then `--pieces`, `--stand`, and bury the cut edge a little |
| needs more than flags can do (a house cut out of its hillside with its yard, a figure that has to sit down, two models in one file) | a small builder of its own beside `scripts/build-christmas.ts` and `scripts/build-cherry.ts`: `scripts/scan.ts` reads the download and writes the model, your script says in plain, tested numbers what stays |
| is a room, or stands in one that is lit by its own fires and lamps | `scripts/build-forge.ts` and `scripts/light.ts`: they keep what is seen from the viewer's place and work the light of every lamp into the corners ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 9, "A room and its own fires") |
| is a whole place out of doors, photographed from the air | `scripts/build-eruption.ts` and `scripts/geotiff.ts`: they lay it into the real country round it, whose heights they fetch from a public map ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 9, "A scanned place in real land, and lava that runs") |
| is a wood of bare trees, all fine twigs | `scripts/build-veil.ts` and `scripts/tree-cards.ts`: the near ones as light models, all others as pictures that keep the finest twig and take the light of the level ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 9, "A wood in mist, and a giant in it") |
| is a tree in leaf, or a trunk whose scan ends at the height of a man | `scripts/build-wilderness.ts` with `scripts/trunk-shape.ts`: bark laid flat, trunks as high as you want them out of it, whole trees as pictures that know which of their points are leaf ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 9, "A wood against the light") |
| is an animal whose coat looks like plastic | `fur.ts` of Enchanted Wilderness: its skin several times over itself, with hair in it (the same section) |
| is the ground under the player's feet: a scan that is sharp in one place and soft in another, with holes behind the stones | `scripts/mars-ground.ts` and `scripts/mars-mend.ts`: several scans side by side, painted into one picture for the player's eye, what no camera saw painted again ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 9, "Another planet, as it has been photographed") |
| is a machine of hundreds of parts, some of which turn | `scripts/mars-craft.ts`: one mesh for every part that moves, one picture for all of them, and in every corner how metal it is and how much of the sky it sees (the same section) |
| has the light of its own day painted on, with shadows | `bare` in `scripts/bake_city.py`: the same light worked out on the same model, and the picture divided by it ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 9, "Fires over black water") |
| is a whole town, of which one wants two streets | `scripts/city-shape.ts`: cut into parts, turned, without what cannot be seen, its picture packed anew (the same section) |
| is a ship, a street or a room with many lamps | the light of each kind of lamp in a channel of its own, worked out once; water draws the lamps out by itself (`river.ts` of Eternal City, the same section) |
| is far larger than the level, or stands far away | `drawnAt` in `place.ts` of Ozymandias: drawn nearer on the line from the eye, and lit where it truly stands ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 9, "Sand, and time that runs backwards") |
| is a building photographed from the ground, with blue sky along its edges and the sun of that day on one side | `pyramid` in `scripts/build-giza.ts` with `scripts/giza-shape.ts`: every wall laid flat, the sky cut out and filled from the stone beside it, the light evened (the same section) |
| is a statue that has to stand in sand, earth or snow | say in numbers which oval of it touches the ground, and let the ground darken and rise round it (`KING_BODY` and `dunes.ts` of Ozymandias, the same section) |
| carries its own light, and there are many of it | `balloons.ts` and `fleet.ts` of Dawn Patrol: the light worked out once into the model, every copy with its own burner, all of them numbers that a test can fly ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 9, "Lanterns over a sea of mist") |
| was made for a 3D printer: an STL file of loose faces, without colour | `scripts/corcovado-shape.ts` (`readStl`, `creased`, `finer`): joined, sharp and round where it should be, with corners enough to keep the light of its lamps in them ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 9, "A real city, and fireworks that light it") |
| is not a model but a whole city, and the city has maps to give away | `scripts/build-rio.ts` with `scripts/rio-shape.ts`: what is seen of it from the player's eye, as pictures of numbers that the level lights live (the same section) |
| is a whole landscape: a scan of a place, thousands of trees, and light that no game can work out live | `scripts/build-crane.ts` with `scripts/bake_crane.py`, on top of `scripts/baked-view.ts` and `scripts/bake_view.py`, which hold what every such view needs: Blender draws the view from the player's eye once for every light, and the level mixes them by the hour ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 9, "A whole view worked out in a renderer, and lit live" and "A castle by moonlight") |
| is a person or an animal that was scanned standing still, and has to move | `scripts/build-shinobi.ts` with `scripts/shinobi-rig.ts`, in commit `ce8dfad` (they made Crane Castle's ninja, which the owner had taken out again): bones where the scan has its joints, and movements out of free recordings of real people |
| flies past, alone or in a flock | `flips.ts`, `flock.ts`, `flight.ts` and `ways.ts` of The Lost Kingdom: its clip in a picture, its way as places with seconds, its lean out of the way, and tests that fly it ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 9, "Water that knows the stones, and animals with ways of their own") |
| is land under a sun that moves, or dust in thousands of grains | `scripts/build-moon.ts`, `land.ts` and `dust.ts` of Earthlight: shadows that travel instead of fading, and grains that know where the light begins ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 9, "A world without air, and a sun that only looks over the edge") |
| is smoke, fire or a cloud that has to look real | `scripts/fluid.ts` simulates it, `flipbook` of the SDK shows it: `clouds.ts` and `fires.ts` of Broken Skyline ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 9, "Bombs, and rain that makes a mirror") |
| is a place that becomes wet while one plays, or a large light that moves over painted things | `city.ts` and `hours.ts` of Broken Skyline with `mirrored` in the builder's job (the same section) |
| stays in view the whole time | `rest.ts` and `jaguar.ts` of The Lost Kingdom: calm, and now and then something to do; a head that looks where something happens; a shadow on a painted ground (the same section) |
| is a whole tree in leaf, a million triangles, and stands more than fifty metres away | `scripts/build-bosque.ts`: pictures of it with the way every leaf faces, which a shader can light (the same section) |
| is an animal scanned in one piece, without a skeleton | `scripts/spider-rig.ts` finds the joints of legs by itself; `scripts/build-web.ts` hangs the skin on them ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 9, "A web in the dew, through a lens held close") |
| shows a net of fine seams once it is made lighter: its picture is cut into thousands of scraps | the same script writes the colours of the picture into the corners of the model, which then needs no picture |
| has ropes, wires or rails thinner than a point of the screen from where the player sees them | as a mesh they break into crawling dots: `scripts/ship-ropes.ts` finds the line through the middle of each, and the level draws ribbons that are never thinner than a point ([CONTENT_GUIDE.md](CONTENT_GUIDE.md), section 9, "Weather worlds, and a ship on real waves") |
| bears a name or other lettering | read it and look it up. The ship of Dark Storm bore the name of a real slave ship: the builder paints the board over (`withoutName` in `scripts/build-storm.ts`). The logos of NASA and JPL on the rover are protected by law and are painted out as well (`paint` in `scripts/mars-craft.ts`) |
| has a sign, a flag or a colour that does not fit | `--without <material>`, `--paint <material>=#rrggbb` (a name with `*` means meshes) |
| has a window that should be lit | `--pane <box>` |
| shows white corners on its fur or leaves (the mask is missing) | `--cards <material>` |
| shines like a mirror where it should not | `--rough "<material>=0.95"` |
| is a building of a million tiles, only ever seen small | `--far 40000` |
| holds two things you need | `--as <second name>` with other boxes |

If a model is right in shape but wrong in the way it is built, write a small script that builds what you need *from it*, and commit the script: [scripts/build-spire-tower.ts](scripts/build-spire-tower.ts), [scripts/build-red-horizon-robot.ts](scripts/build-red-horizon-robot.ts).

### 7.4 An animal without a walk

[scripts/bake-clips.ts](scripts/bake-clips.ts) gives a model the walk and the rests its author left out, and [scripts/skeleton.ts](scripts/skeleton.ts) gives a sculpt its bones first. Add a plan for your animal to the table in `bake-clips.ts` (where the joints are, how long a stride is, which foot follows which), run `node scripts/bake-clips.ts <name>`, and judge the result from a strip, beside films of the real animal.

### 7.5 Put it into the level

The built-in `model` layer does nearly everything. An animal that grazes and walks on:

```json
{
  "id": "herd",
  "type": "model",
  "params": {
    "src": "/content/shared/creatures/zebra.glb",
    "instances": [
      { "position": [-38, 0, -20], "yaw": 90, "scale": 3, "snapToGround": true,
        "walk": { "to": [-70, 0, -60], "via": [[-60, 0, -25]], "closed": true, "smooth": true, "speed": 2.4, "phase": 0.1, "stroll": 0.3,
                  "stops": [{ "at": 0.3, "for": 9, "clip": "Eating" }] } }
    ],
    "animation": { "clip": "Walk" },
    "render": "particles",
    "particles": { "count": 12000, "size": 0.075, "style": "glowEdges", "blend": "normal", "occlude": { "fill": 0.9, "color": "#1a1410" }, "crisp": 0.8, "jitter": 0 },
    "solid": { "exposure": 1.2, "light": { "fill": { "color": "#ffe0c0", "strength": 0.25 }, "rim": { "color": "#8fd0ff", "strength": 0.8, "width": 0.4 }, "day": 0.4, "night": 2 } }
  }
}
```

- **One layer, two looks.** Written like this (`"render": "particles"`), it is the solid model for whoever has things drawn solid, which is the default, and dots for the others. `solid` sets the first look: how bright, and the light on it that no lamp gives, above all the rim that draws its outline at night. `particles` sets the second. CONTENT_GUIDE.md, sections 6.6 and 6.7.
- **The dots, in a dark level:** `"style": "glow"`, `"blend": "additive"`, points of light. **Bright level:** `"glowEdges"` with `occlude` and `crisp`, dabs of paint on a body that hides what is behind it, its light bound to `game.daylight`. All parameters: CONTENT_GUIDE.md, section 6.6.
- **Never dots:** `"render": "solid"`, with the level's `haze` and a soft foot in the `ground`. Good for a boat, a tree, a rock.
- **Where a way ends in view**, the dots scatter and the solid animal turns round and walks home beside its way out; a herd goes in file. Leave it room for that on the side away from the player.
- **Ground:** a `terrain` layer (or your own layer that calls `ctx.ground.provide(height)`) has to come before anything that stands on it.
- **Feet must not slide.** Pick `walk.speed` so that the clip runs near its own pace: `node scripts/inspect-world.ts --stage <id> --strides` prints it. A clip that walks on the spot needs `"stride": "feet"`.
- **One model many times** (a wood, poles along a line, a field of ferns, a shoal): `modelKinds` and `modelCopies`, `treeKinds` and `wood`, `fishBody`. CONTENT_GUIDE.md, section 9, "Copies of real models".
- **Your own drawing of a model:** `ctx.assets.loadGLTF(path)` in a layer of yours (and `ctx.assets.release(path)` in `dispose`), or `sampleModelDots` for dots off its surface. Read `ctx.quality.objects`: `'solid'` wants the thing itself, `'dots'` may draw it in points.
- **What a flock needs:** `node scripts/still-model.ts <name> --triangles 4000,420` makes light, still copies of an animal with a skeleton, for a swarm whose wings a shader moves; `node scripts/fish-model.ts <name>` turns the scan of a fish into three light bodies with its real skin (a scan falls apart when it is simplified).
- **A place the camera moves through or stands in** (a cave, a tunnel, a carriage) is built once by a script, with its soft shade worked in, out of real stone or wood: [scripts/build-cave.ts](scripts/build-cave.ts), [scripts/build_carriage.py](scripts/build_carriage.py). It looks far better than anything made while the level loads, and costs nothing at run time.

```sh
node scripts/view-world.ts <id> close --layer herd --centre          # travels beside it: judge the gait here
node scripts/view-world.ts <id> night day --dots                     # the same in dots
node scripts/view-world.ts <id> night dawn day                       # judge its light here, beside what stands around it
```

### 7.6 Record it

```sh
node scripts/models.ts record <level> <name> --purpose "the balloons" --changed "its cloth laid anew"
```

This writes three things from the `source.json`: the row in `ASSET_LICENSES.md` (a test fails without it), the entry in the level's `assets.json`, and the credit in the game's *Credits* screen, which CC BY asks for (`src/ui/menus/screens.tsx`, the one line outside `content/` that a level brings along). For an older level without an `assets.json` it adds to the credit that is there. It refuses to write a credit that would lose a name. Commit the `source.json` as well.

## 8. Writing a layer

[content/template/field.ts](content/template/field.ts) is the pattern. The bones of it:

```ts
export const fieldLayer: ComponentFactory<FieldParams> = {
  type: 'paperMoonField',        // known to the whole game: begin it with the level's name
  version: 1,
  description: 'What it draws, in one sentence.',
  schema: fieldSchema,           // zod: every number with its meaning, its unit and a default
  create(ctx, p) {               // may be async; ctx gives quality, assets, ground, sounds, view
    return {
      object,                    // what three.js draws
      reactive: { brightness },  // uniforms the music and the run may turn: name them by what they do
      update(frame) {},          // clocks only; frame.game, frame.music, frame.dt
      onGameEvent(event) {},     // lock, hardDrop (column 0..10), clear (lines), levelUp, danger …
      onCall(call) {},           // what living.json or the manifest calls in
      setPresence(v) {},         // 0..1 while levels fade into each other
      dispose() {},              // everything you made
    };
  },
};
```

**What several layers share** (the hour of the day, the wind, the ground) is made once by the first layer and kept in a `WeakMap` under an object of the `ctx`, counted and released: `airOf` / `releaseAir` in Night Train's and Monsoon Terraces' shared files show it. Then no layer computes it twice, and all of them agree.

**Light and colour**
- The host grades every material at night: lit surfaces keep 13 to 55 % of their light, tinted towards moonlight, additive ones 72 %, and what is brighter than about 2.2 to 4.5 shines on (`DAYLIGHT` in the SDK has the numbers). You need to do nothing, but judge the night on a picture.
- `environmentUniforms.daylight` is 0 at night and 1 by day in a shader; `game.daylight` and `game.night` are the same for bindings. In the menus it is day and no run: nothing essential may depend on one.
- **Colours come out darker and more saturated than written** in the built-in layers and through `linear()` and `colorUniform()` (about the 2.2 power): write them pale. `new Color(hex)` is not affected. Know which one you used.
- **Never add a light to the scene**: it would light the blocks. Light your own materials in their shaders.
- The manifest's `fog`, `grade` and `lighting` colour the blocks as well. Take them from the starter or a finished dark level, and give your layers a haze of their own.
- Additive materials: `fog = false`, and fade them with the distance yourself (`dotCloud` does).

**Speed.** For one level at High: at most about 160,000 dots of your own, 12 draw calls, 0.3 ms of the processor a frame, 1.2 seconds to build (put `await` between slices of 200 ms), 30 MB on the graphics card.
- What fills the screen decides the frame rate, not the dots. Noise in a sky, water or fog is `bakedNoise`, never `mx_noise_float`; a solid sky is drawn after the solid land (`renderOrder`); a hundred large soft dots over each other cost more than a hundred thousand small ones.
- Movement lives in the vertex shader: no loop over dots in `update()`, and no new objects there.
- At most 8 vertex buffers a material, no compute shaders, no storage buffers, only small fixed loops: it has to run on WebGL 2 too.
- Counts go through `scaledCount(n, ctx.quality.detail, ctx.quality.particles)`. Ultra draws twice as much as High.

**Comfort.** `ctx.quality.reducedMotion`: large movements to a third. `frameUniforms.worldEvents` (1, 0.5, 0): sudden things rarer or not at all. `clearFront` and `clearFrontMotion` already follow the player's settings. Clocks add up `frame.dt`, so a speed that changes never makes anything jump.

**The same formula on both sides.** What a shader moves and a test should check, or a creature stands on, is written once from the same constants for the shader and for plain numbers. Mathematics worth testing lives in plain TypeScript files without three.js.

## 9. Its track

A track is a score in code: `composition({ … })` in `music/main.ts`, instruments and sections and patterns, played live. The language is in CONTENT_GUIDE.md, section 7; two that show what it can do are [Monsoon Terraces](content/stages/monsoon-terraces/music/main.ts) and [Night Train](content/stages/night-train/music/main.ts).

- **One idea that belongs to the level**, and that could be explained: two hands that never strike together for a stair of terraces, a canon whose echo comes back late for a cave. Its own tempo, key and metre, different from its neighbours in the list. Nothing that quotes an existing tune.
- **A shape the level can follow:** intro, verse, build, drop, break, a second climb, a way back. The level reads the section kinds and their `intensity`. Two to four minutes before it comes round.
- `id` and `bpm` in the module and in `stage.json` must agree (a test checks it). `music.bpm` is the main track's.
- **You cannot hear it, so measure it.** Half a minute a track, with the test build running (section 14):

  ```sh
  AUDIO_TRACKS=1 TRACKS=paper-moon-main npx playwright test e2e/audio-tracks.spec.ts
  ```

  Bash syntax; the numbers land in `test-results/audio-tracks.json`. In range is about −25 to −16 LUFS (most are near −22), no clipping, the beat found at the written tempo, and a clear difference between the quiet and the loud section. Then say plainly that nobody has listened to it yet.

## 10. Living with the music

`living.json` binds the *drives* of the music to the reactive targets of your layers. Ten to twenty reactions, four to eight events, one sentence of description.

- Large slow things follow `swell`, `body` and `intensity`; middle ones `motion`; fine glitter `detail` and `shimmer`; `tension` winds up before a drop, `release` lingers after it, `calm` belongs to the quiet. `beat`, `accent` and `downbeat` only on small things. **Never pulse the light of the whole level on the beat**, and never use `beatPulse` or raw audio.
- `events`: `ambient` with `every: [18, 40]` (seconds) for what happens on its own, `music:drop`, `music:build`, `music:calm` … for what the song calls in. In `stage.json`, `events` answer the run: `clear>=4`, `combo>=3`, `progress>=0.4`, `heat>=0.6`.
- `sectionStates` in `stage.json` hold a target up or down through a whole section.
- `classes` say which slider of the settings scales a target. Give what must stay exact (the sun's height) the class `none`.

## 11. Looking at it

```sh
node scripts/view-world.ts <id> night dawn day drop menu             # stills
node scripts/view-world.ts <id> hours --hours 0,0.2,0.4,1 --columns 2  # the run's light, several moments on one sheet
node scripts/view-world.ts <id> night day --mode hexagons            # its blocks with six sides; --mode triangles: with three
node scripts/view-world.ts <id> lock clear quad drift                # strips of twelve frames
node scripts/view-world.ts <id> quad --size 1920x810 --frames 6 --columns 2 --step 1.4
node scripts/view-world.ts <id> call --call herd.clip --params '{"clip":"LookUp"}'
```

Add `--dots` (animals and things in dots), `--webgl2` (the other backend), `--detail low`, `--reduced` (reduced motion), `--size 1280x720` (16:9). `--step` is in seconds. Without a build, without a server, about ten seconds. It prints every error and every warning of the page and how long the level took to build: **a level is not finished while it prints any.** `scripts/inspect-world.ts` is the thorough tool, with the whole game around the level.

Look for, in this order:

1. What is this place? Can a stranger tell at a glance, at night *and* by day?
2. Do the blocks stand out against what is behind them, everywhere, in every state? Is the middle calm? Does anything touch Hold, Next or the score?
3. Is there a near, a middle and a far?
4. Do the things look real, and do dots read as things and not as noise? Does anything look pasted on: too sharp, too bright, standing in the air, without a foot in the ground?
5. Does the strip of the QUAD show an answer nobody could miss, without a flash? Does a landing move something?
6. Does it move as one thing? Does anything jump, race, slide or repeat?
7. Would anything be missed if you took it out? If not, take it out.

## 12. Tests

**These look at your level without any work of yours** (`npm test` and the browser tests): the manifest, its layers, files and names; that every layer builds as the game builds it, survives a whole run and leaves no number that is not one (`src/stages/worlds.test.ts`); that models have the clips it asks for; that a level of one colour keeps it; that every picture, sound and model has its licence row; that the track expands; that the level loads, plays and gives its memory back in a real browser.

**Yours to write**, beside the code, for behaviour and not for constants: that nothing stands in the calm space at 21:9 and 16:9; that schedules, paths and waves have no jump where they begin again; that a QUAD ends at rest and a second one works; that night and day differ as you meant; that reduced motion and the flash limit do what they say; that the counts stay in the budget at Ultra. The starter's [level.test.ts](content/template/level.test.ts) is a beginning.

```sh
node scripts/check-world.ts <id>                                     # everything about one level, 20 seconds
npx vitest run content/stages/<id>                                   # its own tests
WORLD=<id> npx vitest run src/stages/worlds.test.ts                  # built as the game builds it
```

On Windows run Vitest from `D:/…` with a capital D, or every file fails before it starts.

## 13. Integration: what happens by itself, and what you do

By itself: the level's place in every menu, the loading screen, free play, the Music Room, its card, the settings, the crossfade from and to other levels, VR. Nothing is locked; `unlock` is not read.

| # | What | How | Found by a test? |
|---|---|---|---|
| 1 | Name, description, `order`, `theme`, tags, palette, block colours | `stage.json`. `order` decides its neighbours among all worlds: mix hues and moods. `theme` is its tab in the chooser | the manifest, yes; taste, no |
| 2 | Block colours | seven shades of one colour, a few percent of lightness apart, `litGlass`, `soft`. `overrides.hueDrift` is how far the hue wanders after clears: small near pure red, green and blue | `hueDrift.test.ts` |
| 3 | Menu pictures | `npm run build:test`, then `npm run content:thumbnails -- --stages <id>`. They show the level 60 % into a run after 30 seconds; `--moments 20,30,40 --out <dir>` looks for a better one, `MOMENTS` in `scripts/thumbnails.ts` keeps it. Again whenever its look changes | a missing one is a warning; an old one, **no** |
| 4 | Licences and credits | `scripts/models.ts record` for models; every other file by hand in `ASSET_LICENSES.md` and `assets.json` | `assetLicenses.test.ts` |
| 5 | Protected playfield | `node scripts/protectedPlayfield.ts` must say "unchanged" (a new level is not a change and is not listed); then `--update` takes yours in, and it gets a row in [PROTECTED_PLAYFIELD.md](PROTECTED_PLAYFIELD.md) | `protectedPlayfield.test.ts` |
| 6 | Music survey | `node scripts/living-survey.ts --stages <id>`, tune `living.json` against `docs/living/drives.json`, then `node scripts/living-report.ts` (writes [MUSIC_REACTIVE_ENVIRONMENTS.md](MUSIC_REACTIVE_ENVIRONMENTS.md)) | no |
| 7 | The track | its row and the measured figures in [AUDIO_ASSETS.md](AUDIO_ASSETS.md) | partly |
| 8 | Documents that count or name levels | the number in [README.md](README.md) and [FEATURES.md](FEATURES.md); [MANUAL_CHECKS.md](MANUAL_CHECKS.md) for what only a person can judge (its sound, its feel); [PERFORMANCE.md](PERFORMANCE.md) only with measured numbers (`npm run perf`) | no |
| 9 | Voyage, if the owner wants it in the campaign | a leg in `content/campaigns/voyage.json`: `{ "stage": "<id>", "lines": 14, "level": 7 }` | `content.test.ts` |

## 14. The last round: check, commit, push, play

The machine is shared with other programs. **Keep its memory under 90 %**, start one heavy thing at a time, and never stop a process you did not start.

```sh
npm run typecheck
npm run lint
npm test
npm run build:test                                                   # dist-test/, with the test hooks
PW_WORLDS=<id> npm run test:e2e:worlds                               # your level in the real game, in a real browser
npm run test:e2e:light                                               # everything else, four at a time
npm run test:e2e:worlds                                              # every level: 4 GB and more, alone, when shared code changed
```

**The trap:** Playwright, the thumbnails and the other scripts reuse whatever answers on port 4174, and an existing `dist-test/`. Stop that server and build again after every change, or you test yesterday's code. Port 5173 is the dev server, 4173 the finished game.

Then:

1. Stage your files by name and read the list: `git status --short`. No archives, no `.env.local`, nothing of somebody else's.
2. Commit in plain words, with the `Co-Authored-By` line that [CLAUDE.md](CLAUDE.md) gives. Never with a failing test.
3. Check that the repository is still private, then push `main`: `gh repo view slaviboy/Tetris-Effect --json visibility --jq .visibility` must say `PRIVATE`.
4. `npm run build`, and the owner can play it at http://localhost:4173 (`Play.cmd`, or `npm run preview`).
5. Tell the owner, short: what the level is, where to look, which models of whom are in it, what you could not judge yourself (its sound).

**Hard rules, always:** no assets, audio or code of another game; never deploy publicly; no trackers and no calls to other servers from the game; one private remote. They stand in full in [CLAUDE.md](CLAUDE.md).

## 15. When something goes wrong

| What you see | Why | What to do |
|---|---|---|
| The level is listed as "Unavailable (…)" | its manifest or `living.json` does not pass | the reason stands there; `npm run content:validate` says it too |
| A layer is missing, the rest is there | it failed to build: an unknown type, a parameter the schema refuses, a file that is not there | `view-world.ts` prints the reason. The `type` in `stage.json` must be the one in the code |
| Everything of a layer is black, or gone for good | a number that is not one (0/0, a root or a power of something negative) reached a uniform or a pixel | `max(x, 1e-4)` before `div`, `pow`, `sqrt`, `log`, `normalize` |
| It works on WebGPU and not with `--webgl2` | more than 8 vertex buffers, a storage buffer, too long a loop | pack values into `vec4`, `uniformArray` up to about 16 |
| Colours are far darker than written | see section 8, "Light and colour" | write them pale, judge on a picture |
| The night is black | everything in it is a lit surface | give it light of its own: additive, or brighter than 2.2 |
| Black or grey rectangles around soft sprites | the scene's fog on an additive material | `fog = false`, fade with `additiveFog()` |
| Dots flicker far away | they are smaller than a pixel | `dotCloud` holds them at `minPixels` and dims them; do not turn that off |
| An animal slides or races | its clip and its speed do not match | `inspect-world.ts --strides`, `walk.speed`, `"stride": "feet"` |
| A model lies on its side, stands in the air, is a kilometre high | exports differ | `models.ts look`, then `scale`, `yaw`, `--stand`, `recenter` |
| "…is not listed in ASSET_LICENSES.md" | the row is missing | `models.ts record`, or by hand |
| "protected playfield" fails | a new level is not in the snapshot yet; or a file of the board really changed | list the differences first, `--update` only if they are only your level |
| Every Vitest file fails with "reading 'config'" | the working directory is `d:\…` | `cd "D:/Projects/Web/TetrisEffect"` |
| Browser tests show the old level | the server on 4174 or `dist-test/` is old | section 14, "The trap" |
| `Sketchfab answered 401` | the key is missing or no longer valid | section 6 |
| The level takes seconds to appear | too much work in `create()` | bake less, slices with `await`, textures from a script (`scripts/painted_springs_textures.py`) |
| The frame rate falls when the level fills the screen | noise or many soft layers on every pixel | `bakedNoise`, fewer octaves, sky after land, fewer large soft dots |

## 16. Where the rest is written

| Document | What it has |
|---|---|
| [CONTENT_GUIDE.md](CONTENT_GUIDE.md) | the reference: manifest, every built-in layer, reactivity, music, SDK versions |
| [REAL_ASSET_PIPELINE.md](REAL_ASSET_PIPELINE.md), [BLENDER_PIPELINE.md](BLENDER_PIPELINE.md) | where models, panoramas and pictures come from; the Blender scripts |
| [VISUAL_REFERENCE_AUDIT.md](VISUAL_REFERENCE_AUDIT.md), [PROTECTED_PLAYFIELD.md](PROTECTED_PLAYFIELD.md) | how the board must look, and that it stays so |
| [LIVING_ENVIRONMENT_ARCHITECTURE.md](LIVING_ENVIRONMENT_ARCHITECTURE.md), [AUDIO_ASSETS.md](AUDIO_ASSETS.md) | the music's drives; every track and its measurements |
| [PERFORMANCE.md](PERFORMANCE.md), [MANUAL_CHECKS.md](MANUAL_CHECKS.md) | measured numbers; what only a person can check |
| [docs/handoff/](docs/handoff/README.md) | notes on ten levels, each with its ideas, its numbers and what went wrong |

Levels worth reading as code: [Night Train](content/stages/night-train) (a journey: one clock that everything follows), [Monsoon Terraces](content/stages/monsoon-terraces) (weather, mirrors, mist), [Savanna Dawn](content/stages/savanna-dawn/stage.json) (almost only built-in layers, herds in dots), [Valley of Giants](content/stages/valley-of-giants) (heavy walkers, a hunter that must not cross the others), [Echo Hollow](content/stages/echo-hollow) (models that obey the level's own law of light).
