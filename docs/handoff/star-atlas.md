# Handoff: Star Atlas

`content/stages/star-atlas/`, order 31, blocks gilt (`#f6d38a`, accent `#e6aa4c`), track "Compass and Gold Leaf" (62 BPM, 4/4, B flat dorian). **Finished as code** (24 December 2026, second pass): every state has been looked at on both backends, at 21:9 and 16:9, at Low and with reduced motion; its own tests, `slots.json` and `assets.json` are written. Left for the test phase: the real game with its track, GPU time, thumbnail, models.

`stage.json` and `living.json` are the source; there is no generator. What is the same for every world is in [making-a-world.md](making-a-world.md).

## The idea it was written from

> A celestial atlas of the seventeenth century that comes alive. The true night sky, real stars at their real places. A gilt pen draws the lines between them the way an engraver works, with pressure and hesitation; then the beast itself appears in gold dust made of dots, breathes, moves for a while, and dissolves into its stars again.

Everything of it is built but the brass telescope, the armillary sphere, the globe and the observatory: those are models, and wait in `slots.json`.

**Decided along the way:** the animals are baked into tables of dots and drawn by the world itself, because their dots have to come out of the drawn lines and fall back into stars. Each constellation stands at a place of its own (true shapes, not true neighbours). The sky swings by 1.2 degrees instead of turning. The wolf never runs: its file has only `Howl` and `Intimidation Walk`.

## What the player sees

- **Night:** blue-black air over black hills; stars in true colours; the Milky Way behind the board with its dark rift. The land is hatched in silver. Leo and Pegasus begin 85 % drawn, in chalk; the lion gathers out of its lines, stands and breathes.
- **Dawn:** the day comes over the land from the horizon: the far hills are drawn in gold while the near ones still lie in silver. Every star, every grain turns in its own time (`gildedAt`), because chalk half turned to gold is white.
- **Through the run:** each figure is finished at the latest at a share of the run: Leo 0, Pegasus 0.1, Ursa Major 0.2, Aquila 0.25, Canis Major and Delphinus 0.4, Corvus and Cetus 0.6, Orion and Camelopardalis 0.8. Gold follows one stage behind the pen. The grid is engraved between 0.52 and 0.82.
- **Day** (and the menus): Prussian blue running out through verdigris into ochre, all figures gilded with engraved rays, dark hills with lines of real gold.
- **Lock:** a star on the side of the landing swells and sends a soft wave through the dust around it; a few gold motes come loose beside the board.
- **Clear:** both pens draw on. A wave of gold light runs outward from the foot of the board: over the lines of the land to the horizon, and over the sky, where one constellation after another lights up (beside the board after 0.6 s, at the edge of the picture after 1.6 s). A single line is as easy to see as a QUAD.
- **QUAD or perfect clear:** a beast springs out of its stars and gallops beside the board, large and in profile, as if a camera kept up with it: 6.5 s, a stride for every beat of the music, forefeet on the beat, dust at each footfall, gold torn from its mane, its light on the hills. Then it leaps home. Its constellation stays behind, dim, until the gold comes back. A second QUAD sends the other side's beast.
- **By itself:** the sides take turns (gather, stand, walk, dissolve, rest); a star rings every 7 to 16 s; wind runs over the hatching; flakes sink.

## What is in the folder

| Layer, in this order | Type and file | Dots at High | Draw calls |
|---|---|---|---|
| `vault` | `starAtlasVault`, `vault.ts` | none, a dome | 1 |
| `land` | the built-in `terrain` | none | 1 |
| `engraving` | `starAtlasEngraving`, `engraving.ts` | 35,826 | 1 |
| `field` | `starAtlasField`, `field.ts`, `galaxy.ts` | 12,000 stars, 42,000 dust | 2 |
| `figures` | `starAtlasFigures`, `figures.ts`, `pen.ts`, `atlas.ts` | 9,002 in the lines, 3,246 stars and rays | 2 |
| `grid` | `starAtlasGrid`, `grid.ts` | 6,812 | 1, none in the first half of a run |
| `beasts` | `starAtlasBeasts`, `beasts.ts`, `bake.ts`, `fit.ts`, `beastTable.ts`, `director.ts`, `pass.ts`, `stream.ts` | 2 x 11,000 gold, 2 x 2,970 clay, 5,000 lost gold | 2 a beast, 1 more during a run |
| `leaf` | `starAtlasLeaf`, `leaf.ts` | 900 flakes, 180 motes | 1 |

142,906 dots at High. The seven animals cost 17 MB on the graphics card and half a second of baking, spread over the loading.

`pass.ts` is how a beast passes the board: a place beside it (the same for all: nose 19.6 degrees off the middle, body 4.6 degrees up, 60 units away), and moments that say how it moves about that place, how large it looks and how it is held. `Course` is the curve through them, `Passage` carries it out from wherever the beast stood, `inTime` puts the stride on the beat.

## Numbers that depend on each other

- **`EYE`** in `celestial.ts` is where the camera stands (pitch -3 degrees). Change `camera.pitch` and everything overhead is off; `layout.test.ts` notices.
- **`grade.contrast`** (1.1) is written again as `vault.contrast` and as the default of `asSeen`, which also assumes `toneMapping: "neutral"`.
- **`NIGHTFALL`** (0.42, `atlas.ts`) must stay above what a clear can add to the light. `runShare` turns round the host's own daylight curve.
- **Order of the layers:** `vault` before `grid`; `figures` before `grid` and `beasts`; `land` before `engraving`. Draw order: vault -20, dust -12, stars -10, grid -9, clay -8, lines -6, signs -5, land 0, hatching 2, clay during a run 2.5, gold 3, lost gold 4, flakes 5.
- **`galaxy`** is given to `vault` and `field` separately and must be the same in both.
- **Beasts:** at most 12,000 dots, or the tables outgrow their budget. `grow` says how much more (or less) one grows on its run than the course has it: long ones less, so that they stay in the picture (`layout.test.ts`).
- The hour of the world is `frame.game.daylight` (`Sky.day`), never the host's uniform, which also rises for a moment with every clear.

## Places for models

`slots.json`: telescope (lower left), armillary sphere (lower right), celestial globe (further left), observatory (on the horizon to the right), each a complete `model` layer in gold dots. The places and the light were tried with another model in their stead and are right; the scales are for a model one unit tall. They stand further away than 60 units, so a passing beast goes in front of them.

## For the documents

*Star Atlas. An engraved celestial atlas that draws and gilds itself under the true night sky. New in it: real constellations drawn by a pen that the player's lines move on; animals that gather out of their own drawn lines as gold dust, live for a while and fall back into their stars; a landscape in engraver's hatching.*

## Turning it

- **Brighter night:** `field.dust.light`, `field.stars.light`, `vault.milk.night`, `engraving.night`. **Stronger day:** `vault.day` colours, `figures.line.light`, `beasts.day`, `engraving.day`.
- **Denser bodies:** `beasts.bole` before `beasts.dots`. **The run:** `beasts.pass`, `beasts.timing.run`.
- **Calmer:** `beasts.timing.rest` and `stand`; in `living.json` the ambient `burst` and the amount of `wind`.
- **Stronger or weaker wave:** `gleam` and `onGold` in `shared.ts`; how fast it runs over the sky: `NEAR` and `SPREAD` there.
