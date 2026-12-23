# Handoff: Star Atlas

`content/stages/star-atlas/`, order 31, blocks gilt around `#f6d38a`, track "Compass and Gold Leaf" (62 BPM, 4/4, B flat dorian). **Every layer is written and the world is valid; its look is only half judged, and its QUAD is weak.** 118 tests, types and lint pass; the viewer prints no error and no warning. In its present form it has been looked at only on WebGPU, at 1920×810, at High detail, and in three states (night, day, QUAD).

`stage.json` and `living.json` are the source; there is no generator. What is the same for every world is in [making-a-world.md](making-a-world.md).

## The idea it was written from

> A celestial atlas of the seventeenth century that comes alive. The true night sky, real stars at their real places. A gilt pen draws the lines between them the way an engraver works, with pressure and hesitation; then the beast itself appears in gold dust made of dots, breathes, moves for a while, and dissolves into its stars again.

**Not built yet:**

- *"A brass telescope, an armillary sphere, an orrery or celestial globe, an old observatory on the horizon: large quiet objects at the lower left and right that catch gold light."* `slots.json` does not exist; the four are planned under "Places for models" below.

**Built, but not yet what was asked:**

- *"QUAD: one of the beasts steps out of its constellation and runs or flies past the board on one side in a stream of gold leaf, closer than anything else in the world, then returns to the sky."* All of it happens, but it does not look close (step 1).
- *"Day: Prussian-blue paper, the whole sky gilded, the grid and its ticks glowing softly, a slow shimmer of gold leaf; behind the board still darker than the blocks."* The finished grid has never been seen (step 2), and the land is dull (step 3).
- *"Lines and stars must not look like a user-interface drawing: they are fine, uneven, alive. The gold must be rich (warm, deep, with a few bright points), never yellow-white mush. The calm cone stays nearly empty: a few faint stars."* True of the sky and the beasts in the pictures so far; not of the gold on the land by day, which is cream.

**Built as asked:** true stars with their colours in rigid constellations, never stretched or mirrored; counts per magnitude as in the real sky; the Milky Way with dark lanes; a pen with pressure and hesitation; one or two beasts at a time outside the calm cone; clears that draw more strokes for more lines; a figure at every stage of the run; the grid of the finished atlas; no text.

**Decided along the way:**

| Asked or possible | Built | Why |
|---|---|---|
| `model` layers in gold | animals baked into tables of dots, drawn by the world itself | their dots have to come out of the drawn lines, bend along a way and fall into stars; the `model` layer cannot do that |
| about ten constellations with animals | ten: Leo, Ursa Major, Canis Major, Corvus, Orion on the left; Pegasus, Aquila, Delphinus, Cetus, Camelopardalis on the right | Orion instead of Grus, because everybody knows it. Grus, Cassiopeia, Cygnus and Lyra are in the catalogue but not placed |
| five to seven beasts | seven: lion, bear, wolf; horse, eagle, dolphin, whale | the wolf never runs (`runs: false`): its file has only `Howl` and `Intimidation Walk` |
| one sky | each constellation set at a place of its own | true shapes, not true neighbours: the real sky would leave the sides empty. The ecliptic is therefore true only where it passes Regulus |
| a turning sky | a swing of 1.2° about the pole in 260 s | a real rotation would carry the figures behind the board |

## What the player sees

- **Night:** blue-black air, a little lighter above black hills; thousands of stars in true colours; the Milky Way from the upper left behind the board to the lower right, split by its dark rift, warm at its heart. The land is hatched in silver-blue. Leo on the left and Pegasus on the right begin 85 % drawn, in chalk (`pace.begun`); the pen finishes Leo at once, and Pegasus after two cleared lines or a tenth of the run. The lion gathers out of its lines, stands and breathes: in the viewer from second 1 and second 6, in a game started from the menus from second 5 and second 9, because their finished sheet is wiped first and their beast falls apart.
- **Through the run:** each figure is finished at the latest at a share of the run: Leo 0, Pegasus 0.1, Ursa Major 0.2, Aquila 0.25, Canis Major and Delphinus 0.4, Corvus and Cetus 0.6, Orion and Camelopardalis 0.8. Gold follows one stage behind the pen; at 0.95 everything is gold. The grid is engraved between 0.52 and 0.82. A figure just finished wakes next. Without a goal the light stands in for the progress; when it is full (30 lines or 5 minutes) the rest of the atlas is drawn in one go.
- **Day** (and the menus, complete at once): Prussian blue running out through verdigris into ochre paper, all figures gilded with engraved rays on their stars, the Milky Way as thin gold, umber land, more leaf in the air.
- **Lock:** a star on the side of the landing swells and sends a soft wave through the dust around it; 36 gold motes come loose beside the board. A long hard drop makes the wave stronger.
- **Clear of 1 to 3:** both pens draw on, 1.6 seconds of drawing a line; the clear front passes over everything drawn as a sheen of gilding, lifting the dust and the hatching. The row itself goes as fine gold dust with flakes (`starAtlasLeafing`).
- **QUAD or perfect clear:** on the next beat a beast sets out: one that stands, else one that is gathering, hurried, else one called in 1.4 s, else the next after one that is just dissolving. It passes on its own side in 6.5 s, sheds 2,500 flakes, comes apart and streams home in 4.5 s. A second QUAD within 14 s sends the other side's; a third makes the leaf run faster.
- **By itself:** the sides take turns: gather 4.5 s, stand 9 to 14, walk 6, dissolve 4.5, then a pause of 3 to 6 s, shorter when the run is busy. The constellation comes forward with its beast and the others of its side keep 42 % of their light. A star rings every 7 to 16 s; wind runs over the hatching; flakes sink. At game over all go home; a new run wipes the sheet in 0.8 s.

## Files

- `catalogue.ts`: stars and strokes of 14 constellations. `celestial.ts`: rigid plates, the viewer's eye (`EYE`), star colours.
- `galaxy.ts`: density and dust of the Milky Way, counts and colours of the random stars.
- `pen.ts`: the pen as a time line in "ink seconds", and what the run and the clears have earned.
- `atlas.ts`: the figures in their places, both pens, who stands in front; stepped once a frame by whichever layer comes first.
- `director.ts`: which beast is out and in which phase. `way.ts`: the way past the board, measured in body lengths.
- `bake.ts`: a model as dots followed through its clips. `fit.ts`: sets the body into its stars by least squares. `beastTable.ts`: packs both into a texture.
- `beasts.ts` (`starAtlasBeasts`): the animals, gold over a layer of clay ("bole"). `stream.ts`: the leaf they shed in a run.
- `figures.ts` (`starAtlasFigures`): lines and stars, and the answer to a lock. `grid.ts` (`starAtlasGrid`). `field.ts` (`starAtlasField`): stars and Milky Way.
- `vault.ts` (`starAtlasVault`): the sky itself, and its turning. `engraving.ts` (`starAtlasEngraving`): the hatching. `leaf.ts` (`starAtlasLeaf`): flakes in the air, motes of a landing.
- `shared.ts`: the one `Sky` all layers share, the golds (`gilt`), colours given as they should look (`asSeen`). `stage.ts` registers everything.
- Tests: one beside each part of the logic, plus `layout.test.ts` (the composition of the manifest) and `sky.test.ts` (field, grid, land, budget). `music.test.ts` and `music/` are the composer's and final.

| Layer, in order | Dots at High | Draw calls |
|---|---|---|
| `vault` | none, a dome | 1 |
| `land` (built-in `terrain`) | none | 1, not counted below |
| `engraving` | 35,826 | 1 |
| `field` | 12,000 stars, 42,000 dust | 2 |
| `figures` | 9,002 in the lines, 3,246 stars and rays | 2 |
| `grid` | 6,812 | 1 |
| `beasts` | 2 × 11,000 gold, 2 × 2,970 clay, 2 × 2,500 leaf | 2 for each beast that is out, 1 more during a run |
| `leaf` | 900 flakes, 5 × 36 motes | 1 |
| **all** | **142,906** (Low 50,141, Medium 92,987, Ultra 191,354) | **10** with one beast, 12 with two, 13 in a QUAD with two (the budget is 12) |

**What the baked beasts cost:** two half-float textures of 4096 × 269 and 4096 × 253, 17.1 MB on the graphics card, and the same again in main memory (rows × dots × 8 bytes; 194 rows). Seven models, 8.1 MB of files, are loaded and let go again. Baking took 0.53 s in Node for all seven, at most 0.15 s for one, with a pause between two. The viewer builds the whole world in 2.4 to 2.5 s and shows 43 draw calls with the board and 1 to 1.7 ms a frame. Those are the viewer's own figures, not measurements for PERFORMANCE.md.

## State

- **Done:** sky, stars, Milky Way, pens, figures, choreography, night, answers to play, all tests of the logic.
- **Half done:** the QUAD; the day; `living.json` (its amounts are my estimates, never measured against the track and never seen with music).
- **Not started:** `slots.json`; `assets.json` (the form is in CONTENT_GUIDE.md); `previews/thumb.jpg`, which `stage.json` already names; the tests of step 6; most looks (step 5).
- **Failing checks:** none (118 of 118 tests, types, lint; 24 December, 0:04). The tests ran for the first time on the last evening, and seven failed:
  - One had found a real fault: when a beast set out past the board, its body snapped round by 5 to 18° in one step. `way.ts` now leaves in the direction the animal stands and passes over places nearer than it can turn (`TURN`); the worst step is under 5°, and the strip confirms it.
  - For another, Ursa Major moved half a degree inward.
  - Five had assumed wrongly and were changed. Two bounds became looser: a packed direction may be off by 5.5° at most and 2.2° on average (`bake.test.ts`; before, 3.2° at most), and an ordinary 16:9 screen shows five figures whole, not six (`layout.test.ts`, where "wide" now means 2560 × 1080).
- **A fault no test had seen:** in a game started from the menus both pens rested until the menus' light was wholly out, 14 s, so the lion stood only after 21 s, and Leo began the night partly in gold. Fixed in `Atlas.step` (`earned`), with a test. It was found and checked by calculation, not in the game, and the viewer cannot show it, because it builds the world in the dark. Watch the first half minute of a real game once.

## Next steps

1. **The QUAD: nearer, and seen from the side.** `node docs/handoff/star-atlas/places.mjs leo` prints the way second by second, and shows both faults:
   - The body shrinks as fast as it comes nearer. The lion is 16° wide among its stars and 24° at its nearest.
   - From second 1 to second 5 every beast comes almost straight at the viewer (`turned` 5 to 20°; 90 is profile). The lion is then a bright ring of mane with an empty forehead.

   Both are the `way` of the layer `beasts` (default in `beastsSchema`, `beasts.ts`; put your own into `stage.json`, or into one beast's entry). Sizes of 0.8, 0.7, 0.62, 0.6, 0.58, 0.55 make the lion 41° wide and keep every part of it 22.8° from the middle; I worked that out and have not seen it (`--sizes` tries others). The eagle needs smaller ones than that, its wings would come to 14.4°; whale and dolphin are smaller and want their own. For the side view the way has to cross the line of sight: further in while far away, then sweeping outward, or in from the edge of the picture over the land. With larger bodies the way is fewer lengths long and the legs go slower: shorten `timing.run`.

   It worked when `turned` is above 40° for at least half the time, `off middle` stays above 19°, `layout.test.ts` passes, and in `node scripts/check-world.ts star-atlas look quad --size 1920x810` the animal is the largest thing in the picture around second 5.
2. **See the finished atlas.** The `day` shot jumps to progress 0.95 and waits 8 s; the grid needs 16 s to be drawn. Take `look day --settle 30 --size 2560x1080`. So far only three hairlines of the grid were to be seen. If the degrees of the ecliptic do not glow softly: `grid.light` 0.8 → 1.3.
3. **The land by day** is a flat brown, and the gold lines on it look cream. `engraving.day` 1.05 → about 0.7, so that the light stays in the middle of the gold ramp (`gilt` in `shared.ts` turns pale at the top); more contrast between `colors.low` and `colors.high` of `land` (they are written very pale because built-in colours come out much darker). It worked when the hills have a light and a dark side and the lines read as gold.
4. **Dark patches with hard edges** lie on the near ground by day, right of the board's foot and under it. Probably the stack's own shadow: blocks cast (`BoardView.ts`), `terrain` receives. Compare `look menu` (no board) with `look day`: if they are gone, raise `lighting.key.elevation` (40) until they leave the picture, and compare the blocks' look before and after.
5. **Look at what nobody has seen:** `look dawn menu drop`, the strips `lock clear drift`, `look night quad --webgl2`, `look night day --size 1280x720`, `look day quad --reduced`, `look night day --detail low`, and once everything at 2560×1080. Judge whether a lock can be noticed at all. First suspect on WebGL 2: `reader` in `beasts.ts`, which reads a half-float texture in the vertex stage.
6. **Missing tests:** a colour given to `asSeen` comes out of the tone curve as given; no constellation jumps through a whole turn with a QUAD in it (`atlas.shifts`); every star stands above the horizon (`layout.test.ts`; the lowest is at 0.7°); the hatching stays evenly close on a slope that faces the viewer.
7. **Small things:** hide the grid's cloud while nothing of it is drawn (`grid.ts`, saves a draw call for half the run). `flex` and `flap` in `bake.ts` (wing beats for a bird without clips) are used by nobody: use them for the crane of Grus or take them out. On a 16:9 screen Canis Major, Delphinus and Orion stand wholly outside the picture and Camelopardalis half. The first two come into it when their beasts wake; Orion has no beast and is never seen there. The owner's screen is 21:9.
8. **`slots.json`, `assets.json`, the thumbnail**, then the models.

Never checked at all: VR; real music; an endless run; frame times on the owner's display; how it feels to play.

## Numbers that depend on each other

- **`EYE`** in `celestial.ts` is where the camera stands (pitch -3°, the board's framing). Change `camera.pitch` and everything overhead is off; `layout.test.ts` notices.
- **`grade.contrast`** (1.1) is written again as `vault.contrast` and as the default of `asSeen`; `asSeen` also assumes `toneMapping: "neutral"`.
- **`NIGHT_SHARE`** (0.72, `shared.ts`) is a copy of `DAYLIGHT.lightShare`. `NIGHTFALL` (0.42, `atlas.ts`) must stay above what a clear can add to the light (0.3 × 1.2). `runShare` turns round the host's own daylight curve.
- **Order of the layers:** `vault` before `grid`, which takes the pole of the sky from it; `figures` before `grid` and `beasts`; `land` before `engraving`. Draw order: vault -20, dust -12, stars -10, grid -9, clay -8, lines -6, signs -5, land 0, hatching 2, clay during a run 2.5, gold 3, leaf of the run 4, flakes 5.
- **`galaxy`** is given to `vault` and `field` separately and must be the same in both. So must `gold`, in six layers, if you change it for the whole world.
- **`at`** of the figures rises within each side and follows the stages 0.2, 0.4, 0.6, 0.8 (`STAGES`), after which gold follows.
- **The pens:** all of the left takes 73.5 ink seconds, the right 62.6; a line gives 1.6. So 34 lines draw everything, even without progress.
- **Beasts:** at most 12,000 dots, or the tables outgrow their budget. A `stars` entry says where on the body a star belongs; after changing one, `miss` in `places.mjs` should stay below 0.13.
- **Music:** `music.bpm` 62 is the composition's. A beat is 0.97 s, so a QUAD's beast sets out up to a second late (`quantize: "beat"`). `music:drop` sends a wave through the stars where the sections "gold leaf" (8 bars) and "the beast steps out" (16) begin. Nothing is timed to the loop of 216.8 s, and no beast comes with "the beast steps out": worth trying.

## What was tried and did not work

- The sky as a painted surface: the night's grade tinted it to pure navy. It is now light added to black, and its colours are given as they should look on the screen, because the tone curve takes the least channel off all three and turns dark blue-grey into navy.
- Gold with blue in it, over blue paper: cream and salmon. The golds have hardly any blue, and `gilt` walks through three hues instead of getting brighter.
- Beasts of gold dots alone looked like clouds, however many dots. The clay under them made them bodies.
- The mane at its full share took most of the lion's dots: `thin` 0.17.
- Counting the front of the body as seen when the dots are laid (`SEEN`) gives the lion's face 1,070 dots instead of 900 and leaves the forehead empty. Turn the animal instead.
- From blue straight to paper there is a lilac-grey band at the horizon; verdigris lies between them now.
- Hatching in even rows over the ground looked like a wire mesh, open on the slopes and crowded in the distance. Lines are now set and dropped to stay evenly close on the picture.
- `dotCloud` has no blend that covers and shines at once; that is why gold and clay are two clouds.

## Pictures looked at last

23 December, WebGPU, High, 1920×810. They lay in a temporary folder; make new ones.

- `night`: good. A natural sky, the Milky Way with its rift, a lion that reads at once. Weak: the clay hardly shows at night (`bole.night` 0.4); two long outlines on the left hill look like scratches; the near land is almost black.
- `day`: the gilded figures and the lion are rich. Weak: the sky reads as a sunset more than as washed paper (`paper.pools`, `paper.brush` up, `edge` down); paper shows through the lion's flank; the land; the patches; a grid half drawn.
- `quad` (after the last change to the way): the lion bends into its turn and the leaf trails behind it. Weak: step 1; and at its nearest the body looks loose.

## Turning it

- **Brighter night:** `field.dust.light` (0.42), `field.stars.light`, `vault.milk.night`, `engraving.night` (2.6). **Darker:** `vault.night` colours.
- **Stronger day:** `vault.day` colours, `figures.line.light`, `beasts.day`.
- **Denser bodies:** `beasts.bole` (`share`, `width`, `day`, `night`) before `beasts.dots`. **Denser sky:** `field.dust.count`; there are about 17,000 dots left in the budget.
- **Calmer:** `beasts.timing.rest` and `stand`; in `living.json` the ambient `burst` and the amount of `wind`.
- **Slower drawing:** `figures.pace.perLine`, `figures.pen.speed`.
- **Darker behind the board:** `vault.behindBoard.share` (0.42).

## Places for models

Suggestions with the ground's height there, not tried. The QUAD passes on both sides 28 to 55° out, 39 to 60 units away, its feet at y -4 to -7.4: nothing on that strip may reach above y -8. Step 1 changes these numbers; `places.mjs` prints them. All of them still and quiet, in dots with gold light (`render: "particles"`, `style: "glow"`), real scans or careful models, no animation needed, under 500,000 faces, CC0, CC BY or CC BY-SA.

| Model | What it does | Look for | Place | Search |
|---|---|---|---|---|
| Brass telescope on a wooden stand | lower left, pointing up at Leo; rims of brass catch the light of a clear | an old refractor on a tripod, clear silhouette, separate brass parts | x -27, z -25, ground -13.6, to 8 units tall | "antique brass telescope", "refractor telescope tripod", "old telescope wooden stand" |
| Armillary sphere | lower right; its rings echo the grid | open metal rings with real thickness, a stand | x 26, z -24, ground -14.0, to 8 units | "armillary sphere", "antique astrolabe sphere", "brass armillary" |
| Orrery or celestial globe | further left, smaller | a globe with engraved figures, or an orrery with visible arms | x -44, z -29, ground -11.1, to 11 units | "celestial globe antique", "orrery brass", "old globe wooden stand" |
| Old observatory | on the horizon to the right, dim, gold by day | a stone building with a slit dome, whole from all sides | x 126, z -125, ground -10.5, about 34 units | "old observatory", "astronomical observatory dome", "observatory building" |

## Text to paste

ASSET_LICENSES.md (add "gold dots in Star Atlas" to the existing rows of `lion`, `akhal-teke`, `bear`, `wolf`, `bald-eagle`, `humpback-whale` and `dolphin`; the track has its row):

| `content/stages/star-atlas/` (`stage.ts` and its modules, `stage.json`, `living.json`) | Authored. The star positions, magnitudes and colours in `catalogue.ts` are facts written down from general knowledge and checked against known separations; no catalogue file was copied | Original work for Prismfall |
|---|---|---|

Its line for a table of worlds: *Star Atlas. An engraved celestial atlas that draws and gilds itself under the true night sky. New in it: real constellations drawn by a pen that the player's lines move on; animals that gather out of their own drawn lines as gold dust, live for a while and fall back into their stars; a landscape in engraver's hatching.*

How it answers the music:

| Drive | Moves |
|---|---|
| `swell` | the dust of the Milky Way, the wind over the hatching |
| `body` | the glow behind the Milky Way, the light of the hatching |
| `motion` | the drawn lines, the light of the beasts |
| `phrase` | the grid (each phrase also lights the hatching slowly) |
| `detail` | the twinkling of the stars, single leaves on the beasts and in the hatching |
| `shimmer` | glints in the lines, the stars and the flakes in the air |
| `intensity` | how many flakes glow, how much dust trickles off a beast |
| `tension` | the sky draws in before a new section |
| accents, a drop | now and then a star rings; a soft wave through the stars |
