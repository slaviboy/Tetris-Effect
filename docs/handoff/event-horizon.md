# Handoff: Event Horizon

`content/stages/event-horizon/`, order 32, blocks violet-indigo (`#7f62ff`), track "Slower Near the Edge" (130 BPM, F phrygian). **Finished as code** (24 December 2026, second pass): every state has been looked at on both backends, at 21:9 and 16:9, at Low and with reduced motion; its own tests, `slots.json` and `assets.json` are written. Left for the test phase: the real game with its track, GPU time, thumbnail, models.

`stage.json` is the source; there is no generator. Its numbers are the defaults of the components, so most layers have empty parameters there. What is the same for every world is in [ADDING_LEVELS.md](../../ADDING_LEVELS.md).

## The idea it was written from

> A black hole stands behind the board, drawn by nothing but dots that fall around it. Its shadow is a calm disc of true black behind the playfield: the one world where the empty middle is the subject. Around it turns an accretion disc of a hundred thousand grains, each on its own Keplerian orbit, bent by gravity so that the far side rises over the shadow and the underside shows below. At night the hole starves; the run feeds it; by day it is magnificent, and the middle is still black.

Everything of it is built but the probe, the astronaut, the wrecked station and the cracked asteroid: those are models, and wait in `slots.json`.

**Built differently, on purpose:**

| Asked | Built | Why |
|---|---|---|
| shadow 22° to 26° in radius | 18.9° (`hole.radius` 7.5) | The disc begins at 1.33 times the shadow. With a shadow of 26° that is 33° from the middle, and a 16:9 picture ends at 34° |
| hole lifted a few degrees | lowered by 8.4° | We look at the disc from above. Standing low, its bent far side runs along the top of the board and its near side just under it |
| outer edge at 12 to 15 radii | 9 | 9 is already 51° from the middle; the picture ends at 42° |
| QUAD by Barker's equation | orbits integrated once into a small table | Barker is Newton's parabola. The real orbit sweeps further round, which is what lets the star come down the left, pass under the board and climb the right |

## What the player sees

- **Night:** a ring of ember-red and gold threads round a black middle, brighter on the left, where the gas comes towards us, dim red on the right. Blue-white stars and a far spiral galaxy, which slide aside round the hole as they drift. Golden dust winds in from the corners. A rock or two, each a black shape with one lit edge that looks at the hole.
- **Through the run:** gas arrives from outside, the dark lane closes, the threads fill to a disc and pass from ember through violet to blue-white. The stars fade to a third. Two larger rocks drift in at daylight 0.35 and 0.6, a comet comes at progress 0.4.
- **Day** (and the menus): blue-white on the left, orange on the right, a narrow violet band where they meet, arching over the board and closing under it.
- **Lock:** a clump of gas lets go on the side of the landing, stretches, turns to pale strokes and is lost in the disc after about five seconds. Eight at a time; in very fast play a landing strengthens the last clump instead of taking an old one away.
- **Clear:** a wave of light runs from the edge of the picture inwards in 2.2 s, faster and faster; the inner edge swells when it arrives. Stars and dust brighten, and the ring of bent stars widens for a moment.
- **QUAD or perfect clear:** a star falls in over the upper left, is drawn into 18 threads as it passes under the board (5.2 s) and opens like a fan. Half leaves over the right in a wide arc; half goes round over the board and down the left and joins the disc between 9.8 and 13.4 s, which glows and heats from second 7.
- **By itself:** the disc turns (40 s a turn at its inner edge), knots wind up and are renewed, two spiral arms run through; a clump, or now and then a weak wave, every 16 to 34 s; a comet every 55 to 110 s and on combos from 4.

## What is in the folder

| Layer, in this order | Type and file | Dots at High | Draw calls |
|---|---|---|---|
| `sky` | `horizonSky`, `sky.ts` | 23,700 | 1 |
| `disc` | `horizonDisc`, `disc.ts`, `gas.ts`, `grains.ts`, `clumps.ts` | 96,000, ring 8,000, clumps 2,080 | 2, 3 while there is a clump |
| `star` | `horizonStar`, `star.ts`, `tide.ts` | 13,000 | 1 during a QUAD |
| `comet` | the same, small, called by events | 1,600 | 1 while it passes |
| `rocks` | `horizonRocks`, `rocks.ts` | 7,500, and two bodies of 3,000 triangles | 3 |
| `dust` | `horizonDust`, `dust.ts` | 8,000 | 1 |

159,880 dots at High. `optics.ts` is how light bends (Beloborodov's approximation, the second image, Doppler and gravity shift, the lens equation); `view.ts` the `hole` block that every layer carries, and where it puts things in the picture.

**Tests** (108): `optics`, `gas`, `tide` are the physics; `twins` works the shader's own expressions out on the CPU and compares them with the TypeScript; `horizon` is what the layers must agree on; `picture` what stands where (the black middle, clumps, dust, rocks, sky); `stage` the world built together, its settings and slots; `music` is the composer's.

## Numbers that depend on each other

- **`hole`** is the same in all six layers. `offset`, `radius` and `tilt` place the disc against the board: as tangents from the view axis, the inner edge runs at 0.319 over the hole and at -0.330 under it, and the board reaches from 0.333 to -0.325. Change one and the disc slides behind the board.
- `period` (40) is the same in `disc`, `star` and `comet`; `colors` the same in `disc` and `star`.
- `disc.feast.delay` (7) lies between the star's nearest point (5.2 s, from `clock`, `near` and `appears`) and the arrival of its gas (`joins`, 4.6 s later).
- `disc.wave.from` (6.4 radii) is the edge of a wide picture. Further out, the first second of a clear is not seen.
- `sky.ring` (2.95) must stay above the shadow (2.6), or stars stand inside it.
- Four rocks go round together in 400 s; their `at` keeps one of them in the picture at any time.
- Inner edge: `tension` (-0.08) and `game.danger` (-0.07) together draw it from 3 to 2.55 radii. More would bring its near side up behind the board.
- The light on the left goes ember, violet, blue (`throughNode` in `gas.ts`): half ember and half blue would be grey.

## What was tried and did not work

- Soft round grains for the glow of the gas look like out-of-focus lights. Drawn 16 units long along the orbit they look like gas.
- A comet of thick soft strokes looked like a glass tube. Now it is a small round head with a thin dusty tail.
- Evenly scattered dust of 2 pixels cannot be seen. It needs streams, larger motes and more light.
- Rocks in dots alone were unreadable patches; scans with a flat or open side were orange cards; lit from a point near them they were flat as well. Now: closed scans, black bodies that add light, lit from behind and from the hole's side wherever they stand.
- `occlude: true` on a model layer does not hide the disc here, because the disc is drawn before it. The slots have `fill: 1`.

## Places for models

`slots.json`: probe (left, on a long loop), astronaut (right, very small, from daylight 0.22), pieces of a station (both sides, from 0.5; one more flies past on long combos), a cracked asteroid (upper left, from 0.72). Tried with another model in their stead: all four read as solid things before the disc. The scales are for a model one unit tall. `change` says what to give up for their dots. When one goes in, add to `music` in `living.json` what the rocks have: `brightness` by `swell`, 0.16. Their light stays gold and does not turn blue with the day.

## For the documents

*Event Horizon. A black hole behind the board, seen only by the dots that fall around it and the light it bends. New in it: every grain of the disc runs on its own orbit and is seen where gravity puts its image; the hole starves at night and is fed by the run; a QUAD tears a star apart on real orbits.*

How it answers the music: `swell` fills and lifts the disc and lights the rocks; `body` runs along the spiral arms and lights the dust; `motion` stirs the gas and the dust; `detail` is the glints round the photon ring and the sparkle of the dust; `shimmer` the twinkling of the stars; `intensity` the disc's brightness and thickness; `tension` draws the inner edge in before a drop; `release` keeps the gas hotter after it; `calm` dims the disc and brings out the stars. A phrase sends light round the ring, a drop a weak wave and a wave through the stars, a break lets the stars glint.

## Turning it

- **Brighter night:** disc `lightNight`, `feed.ember` (how much gas is left), sky `starLight` and `bandLight`, dust `lightNight`. Less difference between left and right: disc `beaming`.
- **Stronger day:** disc `light`; `heatDay` (higher is bluer and whiter); `glowLight` for the soft gas between the threads.
- **Calmer:** disc `knots`, `arms`, `turbulence`, `wave.light`; the amounts in `living.json`.
- **Slower:** `period` in all three layers, dust `fall`, rocks `turn`; the QUAD: star `clock`.
- **Violet:** `colors[4]`; at which heat it stands: `HEAT_STOPS` in `gas.ts`.
- **Darker middle:** `hole.calm` and `hole.calmFloor`, in all six layers.
