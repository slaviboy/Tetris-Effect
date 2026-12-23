# Handoff: Event Horizon

`content/stages/event-horizon/`, order 32, blocks violet-indigo (`#7f62ff`), track "Slower Near the Edge" (130 BPM, F phrygian). **Complete and valid, with one layer that does not look right yet: the rocks.** 95 tests, types and lint pass; the viewer prints no error and no warning. It has been looked at only on WebGPU, at 2560×1080, at High detail.

`stage.json` is the source; there is no generator. What is the same for every world is in [making-a-world.md](making-a-world.md).

## The idea it was written from

A black hole stands behind the board, drawn by nothing but dots that fall around it. Its shadow is a calm disc of true black behind the playfield: the one world where the empty middle is the subject. Around it turns an accretion disc of a hundred thousand grains, each on its own Keplerian orbit, bent by gravity so that the far side rises over the shadow and the underside shows below. It must read at a glance as a black hole, immense and slow. At night the hole starves; the run feeds it; by day it is magnificent, and the middle is still black. At most three hues at a time, and violet only as a narrow band, because the blocks are violet. No jets, no beams, nothing over the board, no flash. The music may not drive the orbital speed directly, only through a clock that adds it up; so far only the break does, which slows the disc to 0.6.

**Not built yet, in the words of the direction:**

- *"A space probe or satellite, an astronaut on a tether, station fragments, a cracked asteroid: small and far, drifting left and right, lit by the disc."* They wait in `slots.json` for their models.
- Of the tests it asked for, everything about the physics is there. The usual ones are not: that everything placed stays out of the calm middle at 21:9 and 16:9, that nothing jumps at its wraps, that budgets hold at Ultra, that reduced motion and the flash limit do what they say, that night and day differ as intended (step 3 below).

**Built differently, on purpose:**

| Asked | Built | Why |
|---|---|---|
| shadow 22° to 26° in radius | 18.9° (`hole.radius` 7.5) | The disc begins at 1.33 times the shadow. With a shadow of 26° that is 33° from the middle, and a 16:9 picture ends at 34°. Now it is 24.5°, so the bright inner gas shows on both sides |
| hole lifted a few degrees | lowered by 8.4° | We look at the disc from above. Standing low, its bent far side runs along the top of the board and its near side just under it. Lifted, the arch leaves the picture and the near side crosses the board |
| outer edge at 12 to 15 radii | 9 | 9 is already 51° from the middle; the picture ends at 42° |
| QUAD by Barker's equation | orbits integrated once into a small table | Barker is Newton's parabola. The real orbit sweeps further round, which is what lets the star come down the left, pass under the board and climb the right; and the disc's drag has no formula. Barker and the exact integral are what the tests hold the table to |
| about ten seconds for the QUAD | 13.4 s, the last 3.6 a slow fade | the bound half has to come round over the board and down the left |

## What the player sees

- **Night:** a ring of ember-red and gold threads round a black middle, brighter on the left, where the gas comes towards us, and dim red on the right. Dark lanes between them. Blue-white stars and a far spiral galaxy, which slide aside round the hole as they drift. Golden dust winds in from the corners in thin streams.
- **Through the run:** gas arrives from outside, the dark lane closes, the threads fill to a disc and pass from ember through violet to blue-white. The stars fade to a third. Two larger rocks drift in at daylight 0.35 and 0.6, a comet comes at progress 0.4.
- **Day** (and the menus): blue-white on the left, orange on the right, a narrow violet band where they meet, arching over the board and closing under it.
- **Lock:** a clump of gas lets go on the side of the landing. Left ones fall down the left panel, right ones climb the right one. It stretches, turns to pale strokes and is lost in the disc after about five seconds.
- **Clear:** a wave runs from the outer edge to the inner one in 3.3 s, faster and faster, lighting the gas and lifting it; the inner edge swells when it arrives. The stars and the dust brighten as the clear front reaches them, and the ring of bent stars widens for a moment.
- **QUAD:** a star falls in over the upper left, is drawn into 18 threads as it passes under the board (5.2 s) and opens like a fan. Half leaves over the right in a wide arc; half goes round over the board and down the left and joins the disc between 9.8 and 13.4 s, which glows and heats from second 7. A second QUAD more than 6 s after the first lets the old stream go out and sends another star.
- **By itself:** the disc turns (40 s a turn at its inner edge), knots wind up and are renewed, two spiral arms run through, glints go round the photon ring; a clump, or now and then a weak wave, every 16 to 34 s; a comet every 55 to 110 s and on combos from 4; rocks on circles of six to nine minutes.

## Files

- `optics.ts`: how light bends: Beloborodov's approximation, the second image, Doppler and gravity shift, the lens equation for the stars.
- `gas.ts`: orbits, heat, feeding, arms, knots that wind up in two overlapping generations, the feeding wave.
- `view.ts`: the `hole` block that every layer carries, and where it puts things in the picture.
- `grains.ts`: how the disc's grains are laid in threads, strands and soft glow.
- `disc.ts` (`horizonDisc`): disc, photon ring and clumps, and their answers to play. `clumps.ts`: the clump of a landing.
- `sky.ts` (`horizonSky`): stars, Milky Way, galaxy.
- `tide.ts`: the orbits of the torn star. `star.ts` (`horizonStar`): the star of a QUAD; the same component, small and called by events, is the comet.
- `rocks.ts` (`horizonRocks`): asteroids from the project's rock scans.
- `dust.ts` (`horizonDust`): dust and ice falling past the camera.
- `stage.ts` registers the five components. `living.json`: 16 reactions, 8 events.
- Tests: `optics`, `gas`, `tide`; `twins` (works the shader's own expressions out on the CPU and compares them with the TypeScript); `horizon` (what the layers must agree on). `music.test.ts` and `music/` are the composer's and final.

| Layer | Dots at High | Draw calls |
|---|---|---|
| `sky` | 23,700 | 1 |
| `disc` | 96,000 + ring 8,000 + clumps 2,080 (8 at a time) | 3 |
| `star` | 13,000 | 1 |
| `comet` | 1,600 | 1 |
| `rocks` | 7,500, and two bodies of 3,000 triangles each | 3 |
| `dust` | 8,000 | 1 |
| **all** | **159,880** of about 160,000 | **10** of 12 |

The viewer showed 39 draw calls with the board, 0.9 s of building and 0.8 ms a frame. Those are its own figures, not measurements for PERFORMANCE.md.

## State

- **Done:** disc, photon ring, sky, night and day, clump, feeding wave, QUAD, comet, dust, answers to play and music, `slots.json`.
- **Half done:** the rocks: they work, they do not convince. The clump, the star at rest, the comet and the dust were redrawn last and looked at once since.
- **Not started:** the tests of step 3; every look at another backend, format or quality.
- **Failing checks:** none.

## Next steps

1. **The rocks look pasted on.** Each should be a black shape that hides the disc, with one bright grazing edge and a few glints. Instead those on the right are flat orange cards, and at night the one at the upper left is a flat amber blob; only the two large ones on the left by day look like stone. Two causes:
   - the scans: `moon_rock_01` is a slab, and both have one plane face with 11 % of their surface, which lights up as a whole when it turns to the light;
   - the light: `lightDepth` 0.6 puts it 180 units from the camera and the rocks are at 112 to 150, so it shines from beside them, not from behind.

   Try in `stage.json`, layer `rocks` (my estimates, not tried): `models` to `/content/shared/scans/namaqualand_boulder_02.glb` and `/content/shared/scans/namaqualand_boulder_05.glb` (in the project, CC0, no large plane face; `rocks.ts` ignores their colours), `lightDepth` 1, `surface` 0.12, `wrap` 0. Then `node scripts/check-world.ts event-horizon look night day quad drift --size 2560x1080`. It worked when every rock reads as a dark body with a lit rim in all four. Name the new scans in `assets.json`.

   If it still looks pasted on, take the layer out and give its dots to the dust. It stands in `stage.json` (the layer, one binding, `requires.components`), `living.json` (one reaction), `stage.ts`, `horizon.test.ts` and `assets.json`. The `cracked-asteroid` slot brings an asteroid later anyway.
2. **Look at what nobody has seen:**
   - `look night quad --webgl2`: must be the same picture. First suspect if not: `tideNode` in `tide.ts` reads a float texture in the vertex stage.
   - `look night day --size 1280x720`: the bright inner disc must show on both sides of the board.
   - `look day quad --reduced` and `look night day --detail low`: still a black hole.
   - `look dawn menu drop clear --size 2560x1080`: last seen before the rocks, dust and star were redrawn.
3. **Write the missing tests** in `horizon.test.ts`. To build a layer in a test, copy the stand-in context of `src/stages/worlds.test.ts`.
   - The middle is dark: add up light on the CPU from `layGrains`, `orbit`, `seen`, `shift`, `beaming`, `abundance` and `calmAt`; behind the board and its hold and next boxes it stays far below the side panels, for fed 0, 0.5 and 1, in both formats.
   - Clumps start on the side of the landing inside the picture, end in the disc and stay off the board; the oldest slot is reused.
   - Dust falls faster near the hole; at `CYCLE` every mote has fallen a whole number of times, and strands close on themselves.
   - One rock at least is always in the picture, none nearer than 22° to the view axis, and they arrive without a jump.
   - The strip of sky wraps out of sight. Budgets hold at Ultra. No star while `worldEvents` is 0. Reduced motion swings less.
4. **The models**, when the owner has them (below).

Never checked at all: VR; the call-ins and drives with real music (the viewer has no sound); frame times on the owner's display; a run longer than a few minutes.

## Numbers that depend on each other

- **`hole`** is the same in all six layers (`horizon.test.ts`). `offset`, `radius` and `tilt` place the disc against the board: as tangents from the view axis, the image of the inner edge runs at 0.319 over the hole and at -0.330 under it, and the board reaches from 0.333 to -0.325. Change one and the disc slides behind the board.
- `period` (40) is the same in `disc`, `star` and `comet`; `colors` the same in `disc` and `star`.
- `disc.feast.delay` (7) lies between the star's nearest point (5.2 s, from `clock`, `near` and `appears`) and the arrival of its gas (`joins`, 4.6 s later).
- `sky.ring` (2.95) must stay above the shadow (2.6), or stars stand inside it.
- The rocks' `at`, `reach` and `turn` were fitted together. `node docs/handoff/event-horizon/rocks.mjs` prints when each is in the picture; no count may reach 0. In 16:9 the three largest are hardly ever seen.
- Inner edge: `tension` (-0.08) and `game.danger` (-0.07) together draw it from 3 to 2.55 radii. There its near side already stands a little behind the lowest row of the board (-0.303); more would bring it further up.
- **Music:** `sectionStates` uses the sections `drop`, `break`, `intro` and `outro`, and events wait for bars of 130 BPM. Nothing is timed to the track's length. The description in `living.json` quotes the track's intensities.

## What was tried and did not work

- Soft round grains for the glow of the gas look like out-of-focus lights. Drawn 16 units long along the orbit they look like gas.
- The star was a flat oval while its grains kept their distance along the radius, because it falls in almost along the radius. `beside` in `tide.ts` measures it square to the path.
- A comet of thick soft strokes looked like a glass tube. Now it is a small round head with a thin dusty tail.
- Evenly scattered dust of 2 pixels cannot be seen. It needs streams, larger motes and more light.
- Rocks in dots alone were unreadable patches. As lit meshes the night made them black (it leaves lit surfaces 13 to 55 %). So their bodies add light, are drawn first and leave their depth, which hides the disc behind them. They are switched off below half presence, or they would cut holes into the next world during a transition.
- A clump that starts at 6.3 radii is outside the picture on the right for its first second: `from` is 5.8.

## Pictures looked at last

All from 23 December, WebGPU, High, 2560×1080. They lay in a temporary folder; make new ones.

- With the code as it is: `night` (good; the right half is dim, as the physics has it; flat rocks), `day` (the best picture of the world; two orange cards on the right), `lock` (the clump is clear for a second and a half, then pale strokes in the disc), `quad` (the fan is excellent; the star at rest is slightly egg-shaped, drawn out by the lens; one rock enters from the right as an orange rectangle), `drift` (calm; a clump climbs the right).
- Before the last redrawing: `dawn`, `menu`, `drop`, `clear`, all good apart from the rocks. The change of block colours after a clear is the engine's.

## Turning it

- **Brighter night:** disc `lightNight`, `feed.ember` (how much gas is left), sky `starLight` and `bandLight`, dust `lightNight`. Less difference between left and right: disc `beaming`.
- **Stronger day:** disc `light`; `heatDay` (higher is bluer and whiter); `glowLight` for the soft gas between the threads.
- **Denser:** disc `count`, but the budget is used up: take the dots from `sky.band` or the rocks.
- **Calmer:** disc `knots`, `arms`, `turbulence`, `wave.light`; the amounts in `living.json`.
- **Slower:** `period` in all three layers, dust `fall`, rocks `turn`; the QUAD: star `clock`.
- **Violet:** `colors[4]`; at which heat it stands: `HEAT_STOPS` in `gas.ts`.
- **Darker middle:** `hole.calm` and `hole.calmFloor`, in all six layers.

## Places for models (`slots.json`)

An old space probe (left, on a long loop), an astronaut (right, very small, from daylight 0.22), pieces of a station (both sides, from 0.5; one more flies past on long combos), a cracked asteroid (upper left, from 0.72). All four layers fit the `model` schema with no key dropped, and all stand 25° or more from the view axis. None has been seen, not even with a stand-in. Still to be tuned:

- `scale` is for a model one metre tall. Aim for these lengths at 2560×1080: probe 130 pixels, astronaut 45, station 120, 77 and 108, asteroid 200.
- `yaw`: the probe's dish or nose along +z.
- **Their light does not follow the run.** The probe's text promises gold at night and blue-white by day, but `glow.color` is one fixed colour and the `model` layer cannot bind it. Accept that, or raise `glow.textureMix`, or draw them as `rocks.ts` draws its rocks, whose light changes with the daylight.
- The path of the station's fly-past (`pass`): it must go round the board.
- They have no reaction to the music yet; the rocks' (`brightness` by `swell`, 0.16) would suit them.
- The dots: 7,000 + 5,000 + 4 × 5,000 + 9,000 do not fit into the budget beside the present layers.

## Text to paste

ASSET_LICENSES.md:

| `content/stages/event-horizon/` (`stage.ts` and its modules, `stage.json`, `living.json`, `slots.json`) | Authored; the asteroids are `content/shared/scans/moon_rock_01.glb` and `moon_rock_03.glb`, listed separately | Original work for Prismfall |
|---|---|---|

(Name the boulders instead if step 1 changes the scans.)

Its line for a table of worlds: *Event Horizon. A black hole behind the board, seen only by the dots that fall around it and the light it bends. New in it: every grain of the disc runs on its own orbit and is seen where gravity puts its image; the hole starves at night and is fed by the run; a QUAD tears a star apart on real orbits.*

How it answers the music: `swell` fills and lifts the disc and lights the rocks; `body` runs along the spiral arms and lights the dust; `motion` stirs the gas and the dust; `detail` is the glints round the photon ring and the sparkle of the dust; `shimmer` the twinkling of the stars; `intensity` the disc's brightness and thickness from section to section; `tension` draws the inner edge in before a drop; `release` keeps the gas a little hotter after it; `calm` dims the disc and brings out the stars. A phrase sends light round the ring, a drop a weak feeding wave and a wave through the stars, a break lets the stars glint.
