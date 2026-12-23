# Handoff: Monarch Grove

`content/stages/monarch-grove/`, order 46, blocks tangerine (`#ff8a1e`), track "The Trees Are Breathing". **Complete as code, not yet finished to the eye.** 148 tests, types and lint pass (`node scripts/check-world.ts monarch-grove`, 23 December 2026, after the last change to the world), so there is no failing check, and the viewer prints no error or warning on WebGPU. It has never been opened on WebGL 2, with reduced motion, at low detail, at 16:9 or with sound.

`stage.json` and `slots.json` are the source from now on: they were generated once, and the generators are gone. What is common to all worlds is in [making-a-world.md](making-a-world.md), the track in [music.md](music.md). `music/` and `music.test.ts` belong to the composer and are final.

**Start with** the floor (step 1 below), then the strips of step 3.

## The direction it was written from

The lead's words, a little shortened; the table below says what of it stands.

> A cold mountain forest at three thousand metres where millions of monarch butterflies pass the winter. They hang so thickly that trunks and boughs disappear under them. At night the clusters breathe: wings open and close in slow waves that run through thousands of insects. When the sun touches a tree, it wakes: the whole tree goes from grey to orange, trembles and lifts into the air.
>
> **The butterflies are the dots.** Each butterfly is a small group of dots (about 12 to 40) taken from the surface of the project's real `fluttering-butterfly.glb`, with the two wings hinged on the body axis and moved in the vertex shader. Resting butterflies hang with wings folded and open them now and then in travelling waves; flying ones flap in bursts and glide, wobble, rise and sink, and are carried by shared air, each with its own small deviation. They are the light of this world: at night a faint warm glow along the wing edges, by day saturated orange with the sun shining through the wings.
>
> **The trees they cover.** The firs are models and come at the end; for now a tree is only what the butterflies cover: columns around trunks and long drooping boughs, layered like real oyamel firs, seen as living, breathing curtains left and right of the board, four to eight trees from near to far, plus sprays that hang into the picture from above at the outer edges. Place the clusters by functions that describe trunk and boughs, so that `slots.json` can put real firs exactly underneath. Do not draw bark, needles or branches in code. The forest floor is terrain with needles and moss tones, carpeted in places with resting butterflies; behind lie blue ridges in haze.
>
> **Night.** Cold moonlight, mist between the trees, clusters breathing in slow waves, a few restless wings, stars through the gaps. **Through the run** light comes down from the crowns: tree after tree is touched by the sun (`godRays` at the sides), wakes from the top downwards, and its butterflies take to the air in growing numbers. **Day:** warm light, thousands in flight at all depths, streams between the trees, drinking butterflies on the wet floor. Behind the board only far, small and dim ones; the blocks are orange too, so keep the playfield's background cool, dark and blue-green.
>
> **Answers.** Lock: the nearest cluster on that side shivers, and a few let go and settle again. Clear: the front passes through the trees: where it goes, wings open all at once and a share of them lifts off, circles and comes back to the same place (their homes never change). QUAD: a river of butterflies pours from the depth on both sides past the board, around the camera and up into the crowns, for ten seconds; the trees behind are half empty and fill again as they return. Never a flash; fast close butterflies stay outside the calm cone.
>
> **Motion is everything here.** Rest, waking, take-off, flight and landing must be one continuous path for each insect, without popping, with lags that make waves.
>
> **Slots.** Oyamel or similar fir trees and bare trunks (the most important ones), a detailed monarch for a few close individuals, ferns and mossy logs.

| Part | State |
|---|---|
| Insects in dots, hinged wings, one path from rest to flight and back | done |
| Trees as functions, 12 trees and 2 sprays, homes on them | done |
| Breath at night, waking tree by tree, day, drinkers, streams | done |
| Lock, clears, QUAD, own events, music | done; the strips of lock and clear not seen since the last change to the flight attitude |
| Forest floor | half: it reads as water (step 1) |
| By day, resting insects that read as monarchs and not as leaves | half (step 5) |
| Shafts of sun | half: two fixed groups that brighten with the daylight, hardly visible (step 7). They do not follow the sun from tree to tree |
| Something new in the second half of a run; a perfect clear; danger | not started (step 8) |
| WebGL 2, reduced motion, low detail, 16:9, menu, the music's drop, sound, frame times, thumbnail | never looked at |
| Models | places written, none tried (step 10) |

## What the player sees now

- **Night:** two curtains of folded wings, grey-blue in the moonlight, with a warm gold light along the wing edges that runs up trunks and boughs in slow waves, one every 7.83 s. Teal mist between the trees, a dark floor, a few stars, a black calm middle. 1.6 % of the insects are restless.
- **Through the run** tree after tree wakes, each in 12 s from crown to foot: grey turns to orange, the insects tremble and open, 42 % lift off, circle twice in 8 s and settle. The order, with the progress at which each begins (the light eases about 5 s behind): `left-back` 0.08, `left-deep` 0.11, `right-mid` 0.14, `right-deep` 0.15, `left-far` 0.17, `right-far` 0.20, `left-haze` 0.24, `left-near` 0.26, `right-haze` 0.28, `left-mid` 0.30, `right-near` 0.34, `right-back` 0.37, `left-spray` 0.41, `right-spray` 0.45. After that nothing new arrives; only the share in the air grows.
- **Day:** saturated orange trees, about a quarter to a third of the insects in the air on rounds about their homes, slow streams low between the trunks and up the near boughs, drinkers on six wet patches, thin warm mist, blue-green depth with ridges behind the board.
- **Lock:** one of up to five clusters on the side of the landing, in turn, shivers and opens within 7 units; 16 % of it let go and are back in about 3.3 s.
- **Clear of one, two, three lines:** the front reaches the last tree in 2.5 s. Where it is, the wings open at once, and 12, 20 or 28 % lift off, fly one round (3.8 to 4.4 s) and come back to the same place.
- **QUAD:** a river on each side comes out of the depth low over the ground, takes half of the near and middle insects along as its head goes by, passes the board, rounds the camera and returns over the crowns. It fills both lower sides from about 3 to 6 s after the piece has landed; about half of those insects are away from 5 to 8 s, 5 % at 12 s, nobody at 14.5 s. All wings open as the front passes. A second QUAD during the first sends the other half; a third counts as three lines.
- **By itself:** a gust or a small lift-off every 26 to 55 s, thicker mist every 40 to 80 s. A combo of three or more lifts one line's worth, a new level two, the music's drop three.
- **Comfort:** answers follow `frameUniforms.waveMotion`, openings and glints `flashLimit`. Reduced motion leaves 60 % of the breath, 30 % of those that fly by day, and a third of the drift in the air and of the trembling (`restraint` in `swarm.ts`); the host turns the answers down as well.

## Files

| File | What it is |
|---|---|
| `stage.ts` | registers the three components |
| `anatomy.ts` | one butterfly as 6 to 40 dots off the scanned model: finds the hinge, lays the wings flat, picks orange cells, black margin, white spots and body; `plainWings` stands in when the model cannot be read |
| `grove.ts` | the trees as functions: `TREES`, `PUDDLES` (wet patches), `trunkRadius`, `boughsOf`, `boughAt`, `garland`; `plant` puts the homes on them |
| `motion.ts` | how an insect moves and holds itself: `route` (where), `pose` (attitude), `openness`, `trembling`, `wingAngle`; the closed paths `RIVER` and `STREAM`. The same lines run on plain numbers (`Num`, the tests) and on shader nodes |
| `light.ts` | sun, shade, moonlight and the glow of the edges on a wing |
| `director.ts` | what the grove is up to: which trees are awake, the share in flight, the slots of clears, landings and rivers, the phase of the breath |
| `swarm.ts` | the component `monarchSwarm`: its parameters (all documented in the schema; `stage.json` sets only `haze`, the rest are defaults), buffers, material, events |
| `undergrowth.ts` | `groveLitter` (needles and moss in dots) and `groveMist` (veils of mist) |
| `stage.json`, `living.json`, `slots.json`, `assets.json` | manifest, music, places for models, list of files |
| `*.test.ts` | one beside each module; `stage.test.ts` holds the JSON files and the code together |

The layers in their order, with what the world itself draws at High:

| Layer | Component | Dots | Draw calls |
|---|---|---|---|
| `sky`, `ridges`, `floor` | engine: `sky` with `dusk` and `stars` bound to `game.night`, three `ridges`, `terrain` with 12 pools of `shade` | | |
| `litter` | `groveLitter` | 9,500 | 1 |
| `mist` | `groveMist` | 32 veils | 1 |
| `rays-left`, `rays-right` | engine: `godRays`, 30 shafts each, by day only | | |
| `monarchs` | `monarchSwarm` | 150,268 | 4 |
| `motes` | engine: `particles`, 900 | | |

The insects by quality (dots of one insect: far 6, middle 11, near 18, fine 40):

| | far | middle | near | fine | insects | dots | litter |
|---|---|---|---|---|---|---|---|
| Low | 1,174 | 1,952 | 1,064 | 191 | 4,381 | 55,308 | 3,325 |
| Medium | 1,947 | 3,631 | 1,973 | 343 | 7,894 | 100,857 | 6,175 |
| High | 3,032 | 5,482 | 2,863 | 506 | 11,883 | 150,268 | 9,500 |
| Ultra | 4,166 | 7,580 | 3,823 | 679 | 16,248 | 204,350 | 13,300 |

The quick viewer showed 45 draw calls and about 470,000 triangles for the whole picture, 1.5 ms a frame and 1.8 to 2.2 s to build it. Planting takes about 0.12 s of that (measured in node, without reading the model). Instance data at High: 760 KB.

## What is left, in order

The values are starting points and have not been tried, unless it says so. First take pictures to compare with: `node scripts/check-world.ts monarch-grove look night dawn day --size 2560x1080`. Always judge at that size: at the viewer's own 1280×540 a dot cannot get smaller than 1.2 pixels, and the trees look sparse and coarse.

1. **The floor reads as water.** Three causes:
   - *The needles are all horizontal dashes.* `dotCloud` draws a stroke by its direction across the view alone, so a needle that points away from the eye has no length: 87 % of them lie within 5° of the horizontal on screen, and still 68 % if only the `* 0.4` in `litter()` goes. Add the perspective in the `stretch` hook of `groveLitter` (`undergrowth.ts`; import `cameraViewMatrix`), **and** take out the `* 0.4`. That gives 20 %, which is what needles lying every way look like (worked out for the game's camera, not drawn yet):

     ```ts
     stretch: (dot, at) => {
       const s = cameraViewMatrix.mul(vec4(dot.extra.xyz, 0)).xyz;
       const p = cameraViewMatrix.mul(vec4(at, 1)).xyz;
       return cameraWorldMatrix.mul(vec4(s.xy.sub(p.xy.div(p.z).mul(s.z)), 0, 0)).xyz as unknown as V3;
     },
     ```

     A stroke stands upright at one depth, so the ground would hide the lower half of a needle that points away. Raise each by half its height on screen: in `litter()`, add `Math.abs(Math.sin(way)) * long * 0.5 * (EYE.y - ground(x, zz)) / d` to its `y`, and allow for it in the test "lies on the ground".

     The right place for this is `dotCloud` itself (`src/rendering/particles/dotCloud.ts`, after "Drawn out along a world vector"), but about thirty files in nine worlds mention `stretch`, and each would have to be looked at.
   - *It is too bright and its moss is round confetti.* `sun` 1.5 to 1.0, `length` to [0.25, 0.7], and moss drawn out flat across the view: `along` of `[size * 1.1, 0, 0]` where `litter()` now gives it `size * 0.35`. The test "is mostly needles" tells the two apart by that length: use `d.size <= p.thick[1]` instead, and drop its last line, which wants the moss round.
   - *Its far half is a pale, flat plane that ends in a straight line under the ridges, like a lake shore.* In `stage.json`, layer `floor`, second height layer: `band.near` 170 to 120 and `amplitude` 9 to 14, for low hills in the haze. The far trees are planted at `FLOOR`, so see that their feet neither float nor drown.

   It worked when `look day night` shows a brown and green forest floor at a glance.
2. **The blocks leave their colour.** A resting stack looks red, and after clears it wanders to magenta and yellow (`litGlass` has a `hueDrift` of 34°). Add `"overrides": {"hueDrift": 8}` to `blocks` in `stage.json`, as `ink-and-water/stage.json` has it. If the resting stack is still red, turn the seven colours a few degrees towards yellow. See it in `look quad`.
3. **Look at the motion.** The attitude in flight (`pose` in `motion.ts`) was rebuilt after the strips `lock`, `clear`, `drift` and `close` were last taken; only `quad` was seen since, and small. Numbers say it is right (next to no quick turns by day, 0.3 % of the frames in the river), eyes have not:

   ```sh
   node scripts/check-world.ts monarch-grove look drift --size 1920x810 --frames 6 --columns 2
   node scripts/check-world.ts monarch-grove look lock --size 1920x810 --frames 6 --columns 2 --step 0.5
   node scripts/check-world.ts monarch-grove look clear --size 1920x810 --frames 8 --columns 2 --step 0.8
   node scripts/check-world.ts monarch-grove look quad --size 1920x810 --frames 8 --columns 2 --step 1.8
   node scripts/check-world.ts monarch-grove look close --at -6,1,6 --target -21,-1,-10 --fov 30 --step 0.05 --progress 0.95
   ```

   The steps are longer than the viewer's own on purpose: its strips end 3 s after a clear and 9 s after a QUAD, before the last insects are home. Look for insects that turn from the bark into flight without rolling over, land softly, and show their wings as a pair; for a shiver after a landing that can be found without searching; for a front that opens the wings.
4. **The other backend and the settings:** `look night quad --webgl2`, `look night day --reduced`, `look day --detail low`, `look night day menu drop --size 1280x720`. The vertex shader is long (the whole path is worked out twice for each of a dot's three vertices), and how long WebGL 2 needs to compile it is unknown. If it is too much, take `CLEAR_SLOTS` and `LOCK_SLOTS` in `director.ts` from 4 to 3 first: every slot is in that path.
5. **By day the clusters read as autumn leaves with black specks.** The white spots, which say "monarch", are hidden under the larger orange dots of the same wing. In `swarm.ts`, `buildMaterial`, bring small dots a little nearer to the eye: add to the third component beside `corner.xy.mul(radius)` something like `home.w * 0.5 * (size of a cell dot - paint.w)`. Then try `own * 0.5` for spots in `anatomy.ts` at 0.6, and `wing.margin` 0.27 at 0.2 for fewer black dots. Judge with `look day` and `close`. The detailed monarchs of `slots.json` will help the eye as well.
6. **The four farthest trees** (`left-deep`, `right-deep`, `left-haze`, `right-haze`) stand as thin pale dotted columns beside the board, behind the hold and next pieces. In `buildMaterial`, move `depth` and `clear` above `radius` and multiply the radius by `mix(0.55, 1, smoothstep(0, 0.35, clear))`. Look again when firs stand there: dark trees under them may be all they need.
7. **The shafts of sun:** `intensity` 0.26 to about 0.38 in `rays-left` and `rays-right`. They should be seen beside the trees by day, and not before the board.
8. **What is missing in play:**
   - Perfect clear: in `onGameEvent` (`swarm.ts`), `director.clear(event.perfectClear ? 4 : event.lines, strength())`.
   - An arrival in the second half. The dots are used up, so let those that exist do it: allow 4 lines in `onCall` (it holds them to 3 now) and add to `stage.json` `events` a `burst` with `"lines": 4` on `progress>=0.7`: a river that comes by itself.
   - Danger: `frame.game.danger` could deepen the breath and quicken the beat a little.
9. **In the game, with sound:** the breath should open with the track's four-bar phrase, and the build, the drop and the bridge should each be seen.
10. **Models**, thumbnail (`npm run content:thumbnails -- --stages monarch-grove`; the manifest already names `previews/thumb.jpg`, which does not exist yet), documents, frame times: the shared phases in the [README](README.md).

For "Shared work" there: this world's copy of the night's numbers is `NIGHT` in `light.ts` (also used by `undone` in `undergrowth.ts`), and nothing else. The other 0.72 and 0.13 in its files mean other things.

## What the pictures showed

Taken with the final code, on WebGPU: `night`, `dawn` and `day` at 2560×1080, `quad` as a strip of twelve small frames.

- `night` is very good: the trees are there at once, the gold wave can be seen in them, the middle is calm.
- `dawn` is the best: the left side awake and orange, the right side still brown-grey with a few risen insects before it.
- `day` has strong colour, but the floor is water (1), the clusters are leaves (5), and pale columns stand beside the board (6). The trunks are rows of single insects: they wait for bark.
- `quad` fills both lower sides with large butterflies and then leaves the trees half empty; the return over the crowns is faint, and the strip ends at 9 s, before they are home. Close ones show dark red-brown under sides. The blocks change colour (2).

Older pictures, before the attitude was rebuilt: `lock`, `clear`, `drift`, `close`. In `clear` the trees dissolve into single insects and fill again; the opening of the wings did not stand out at that size.

## Why it is as it is

- **An insect is its home plus displacements** that grow from nothing and shrink to nothing: rounds, waking, clear, landing, stream, river. So nothing can pop, whatever happens at once. Keep to that when adding a flight: one more entry in `flights` in `route`, its slot in the `Director` (never taken again before everyone has landed), a uniform in `buildMaterial`, a line in `write`.
- **One arithmetic for tests and shader.** `motion.ts` and `light.ts` use only the methods of `Val`. A method that is missing has to be added to `Val` and `Num`, and has to exist on three's nodes with the same meaning.
- **Larger than life** (wingspans 1.24 to 1.95 blocks), so that each reads as a butterfly. The scanned model is a monarch already; only its orange is pushed a little to the red (`tint`).
- **Solid dots, not additive ones:** by day they have to hide each other. What glows at night is light added to their colour.
- **Light is worked out as it is to be seen, then divided by what the host's night will take** (`NIGHT`). Otherwise the first sun on a tree would be brown, and every clear, whose kick lifts the night for a second, would light up twelve thousand insects at once. The director reads the daylight without that kick, so no tree wakes from it.
- **Sunlit wings are held below 0.78** (`BRIGHTEST`): above it the tone curve bleaches orange to salmon.
- **42 % of a waking tree lifts off, not all of it:** with nothing under the insects the tree would be gone. With firs there, `habits.wakeShare` can go up.
- **The river is one travelling body** that insects join as its head goes by. Far trees do not join, and coarser insects pass further out along the same line of sight (`deep`), so that a butterfly of eleven dots is never seen from close by.
- **Its own mist,** because the engine's `clouds` neither fade out of the ground nor thin out towards the board.
- **An insect works out itself when a clear reaches it** (`arrive`, from `frameUniforms.waveShape` and `waveOrigin`), because it needs seconds and `clearFront` gives only strength.

Tried and dropped:

- Two does (`doe.glb`) in the clearing: hidden behind the garlands, and patchy.
- The QUAD's insects spread over the whole loop at once: a thin cloud, not a river.
- Blending the three body axes between rest and flight: insects flipped over at up to 10,000° a second. Now only the heading and the pitch are blended.
- Round litter half sunk into the floor: it looked like little domes.
- Mist faded by the middle of each sprite: hard horizontal lines. In a sprite material `positionWorld` is the sprite's middle; the corner comes from `cameraWorldMatrix`.

**Numbers that hang together:**

| Number | Has to fit | Guarded by a test |
|---|---|---|
| `habits.breathPeriod` 7.83 s | four bars of the track: 4 × 6 beats × 60 / 184. The director then pulls the phase to `frame.music.phrase`, at most 30 % faster or slower | no |
| `LIT` 1.25 (`director.ts`) | at least 1.22, where `sunOn` has lit the foot of a tree. `motion.test.ts` writes 1.25 out as a number | no |
| `CLEAR_REST` 3 s (`director.ts`) | the front's time to the farthest tree (2.45 s, from `clearWave` in `stage.json`) + 0.35 s. Shorter, and insects snap home when clears follow each other quickly | no |
| `LOCK_LASTS` 3.4 s (`director.ts`) | 2.8 s of flight + 0.5 s in `route` | no |
| `CLEAR_NEAR`, `CLEAR_FAR` (`motion.ts`) | the calm cone, for flights, homes and slots | yes |
| `GROUND` -12.5 (`motion.ts`) | `height.base` of `floor` | yes |
| haze `#4f656c`, 0.006 | the same in `floor`, `litter`, `monarchs` and every slot | yes |
| `TREES`, `PUDDLES` (`grove.ts`) | the `shade` of `floor`, the `firs` of `slots.json`: `places.mjs` prints both | yes |
| `light.sunAt` [-12, 58] | the vector [-0.11, 0.848, -0.518] in both `rays` layers and in the slot `monarchs-close` | no |
| `NIGHT` (`light.ts`) | `DAYLIGHT.floor` and `tint` of the host | no |
| 159,768 dots | the budget of 160,000: it is full, so more here means less there | yes |
| 14 `TREES` | at most about 16 (uniform arrays) | no |
| 7 vertex buffers | at most 8 | yes |

## Turning it

Everything here is a parameter of the layer `monarchs` unless it says otherwise.

- Brighter day: `light.sunStrength`, `through` (sun through the wings), `shadeStrength`. Brighter night: `light.moonStrength`, `glow.strength`; the `light` bind of `floor` (3 now); `moonStrength` of `mist`. Run `light.mjs` afterwards.
- How strongly a tree changes when it wakes: `light.asleep` (colour kept before the sun comes), `light.dawn`. When each wakes: `dawn` in `TREES`.
- More or fewer in the air: `temper.dayFlight`, `laterFlight`, `nightFlight`. Denser: `density` or `dots` (mind the budget).
- Calmer: the shares in `temper`, `habits.airReach`. Slower: `habits.flap`, `outing`, `riverLap`; `temper.wakeSeconds`.
- The river: `temper.riverShare`, `habits.riverWidth`, `riverSpread`. Its way: the points of `RIVER` in `motion.ts`.
- Mist: the `banks` of `mist`, `clear` (degrees kept free beside the board), `rise`.

## Helper scripts

In [monarch-grove/](monarch-grove/), run from the root of the project with plain node, a few seconds each. They change no file and read the parameters from `stage.json`.

| Script | Use |
|---|---|
| `node docs/handoff/monarch-grove/measure.mjs [counts night day far wake clear lock river rivers away]` | follows sample insects at 60 frames a second and prints speeds, quick turns, how close they come to the calm cone, how many are away after a QUAD. After any change to `habits`, `temper`, `RIVER`, `STREAM` or `motion.ts` |
| `node docs/handoff/monarch-grove/light.mjs ['{"dawn": 0.6}']` | mean light of a sleeping and a waking tree through the run. After a change to `light`, `glow` or `tint` |
| `node docs/handoff/monarch-grove/places.mjs` | after moving a tree or a wet patch: the floor's `shade` and the firs' `instances` to paste, and the slots that are now in the way |

`load.mjs` lets node read the project's TypeScript; the others start with it. ESLint has not been run on these four files (`check-world.ts` covers only the world's folder).

What they print now: by day 27 % of a sample in the air, fastest 23 units a second; waking 28; after a clear 16 to 24; a landing under 10; the river 100 to 107, far away from the eye. A sleeping tree is (0.10, 0.08, 0.08) in linear light at night and a waking one (0.21, 0.09, 0.05); by day (0.10, 0.07, 0.05) and (0.27, 0.11, 0.04).

## Places for models (`slots.json`)

Six layers, most important first, each with what to look for and search phrases. Every one passes the `model` layer's schema; none has been tried with a real or a stand-in model.

| Slot | What | To set with the real model |
|---|---|---|
| `firs` | 12 old firs at the feet and heights of `TREES` | `scale` is the height for a model one metre tall. The insects sit 0.4 to 0.6 units outside the bark, so the trunk's radius may be at most 1.5 % of the height. The model's boughs will not be where the garlands hang: turn each `yaw` first; better, write the fir's own boughs (height, direction, length, rise, droop) as a table that `boughsOf` in `grove.ts` returns |
| `snags` | 8 bare trunks between them, without insects | exposure, tint |
| `monarchs-close` | 6 detailed monarchs on small closed rounds beside the board, a seventh that sweeps past every 45 to 90 s and on back-to-back; in dots, with a body under them | the clip's name (`Fly` is a guess), `scale` (the wingspan), count and size of the dots, tint |
| `ferns` | 24 at the feet of the near and middle trees | scale, exposure |
| `logs` | 4 mossy logs by the wet patches | `scale` is for a log one metre long |
| `young-firs` | 10 between the old ones | scale, exposure |

The file names in `src` are guesses, too. When a slot goes into `stage.json`, its `events` go with it, and its haze stays as it is.

## Text to paste

ASSET_LICENSES.md:

| `content/stages/monarch-grove/` (`stage.ts` and its modules, `stage.json`, `living.json`, `slots.json`, `assets.json`) | Authored; the butterflies' dots are sampled when the world loads from `content/shared/creatures/fluttering-butterfly.glb`, listed separately | Original work for Prismfall |
|---|---|---|

Once it is rendered:

| `content/stages/monarch-grove/previews/thumb.jpg` | Rendered from the game by `scripts/thumbnails.ts` | Original work for Prismfall |
|---|---|---|

Its line for a table of worlds: *Monarch Grove. A cold fir forest at three thousand metres where twelve thousand monarchs sleep on trees that only they make visible. New in it: every insect is a small group of dots with hinged wings, and its rest, waking, flight and landing are one path; the sun wakes tree after tree; a QUAD sends a river of butterflies around the player.*

How it answers the music: the opening waves keep to the track's four-bar breath; `swell` and `tension` deepen them; `body` opens the sunlit ones further and warms the edges of the wings and the sky; `intensity` and `release` send more into the air, `calm` fewer; `motion` is the wind that carries them and the speed of the motes; `shimmer` and `accent` let single wing edges glint; `swell` and `calm` thicken the mist; `detail` and `flux` move the motes. A build holds the breath, a drop lifts three lines' worth and sends a wave through the sky, the bridge warms the glow.
