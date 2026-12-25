# Handoff: Sundog Coast

`content/stages/sundog-coast/`, order 16, blocks glacier blue (`#4fb4ff`), track "Three Suns" (142 BPM, three beats to the bar). **Finished, with its models in** (24 December 2026).

`stage.json` was written by hand and is the source; there is no generator. A layer without parameters there takes the defaults in the `schema` at the top of its module. What is the same for every world is in [ADDING_LEVELS.md](../../ADDING_LEVELS.md).

## The idea it was written from

> Antarctica at forty below, dead calm, the air full of diamond dust. Every dot of this world is one ice plate that flashes only when its angle to the light is right; together they draw, by real optics, the great halo display. The light stands low behind the board, the ring frames it just outside its corners, and the sundogs stand in open air left and right: the player sits in the eye of the display.

The whale is built from the project's own humpback; the other animals, the icebergs and the glaciers are models (below).

## What the player sees

- **Night:** blue pack ice cracked into floes. Two black leads run to the horizon under the two moondogs, with sea smoke over them and the moonlight coming through it. A ring of fine glints stands round the board and closes over the ice and in the water. Stars, the Magellanic Clouds, a low green aurora at the edges.
- **Through the run:** the light climbs from 3.2° to 4.6° and turns blue, violet, rose and pale gold (full day at progress 0.6). More of the display arrives and stays: the parhelic circle at progress 0.2, the circumzenithal arc at 0.4, the lateral arcs at 0.6, the 46° ring at 0.8.
- **Day and menus:** pink and gold light on the snow, blue shadows, an orange band over a bank of frost smoke, bright sundogs, colours in the single glints. While nobody plays, the middle of the picture is as light as the rest and the sun itself is seen.
- **Landing:** a small blue light runs out through the ice from under the piece, and powder snow puffs up beside the board on its side; both weaker for a piece that is only set down.
- **Clear:** blue light runs out through the cracks of the ice to the horizon, under the snow and along the water's edges, and stays there for a moment; crystals flash together as it passes, dust rises behind it and hangs 6 to 11 s, smoke and spindrift take its light. A single line is more than half as bright as a QUAD and reaches less far. The first steps of the display light up as well.
- **QUAD:** in 9.8 s, one after another: sundogs, parhelic circle, ring, pillar, tangent arcs, lateral arcs, 46° ring, circumzenithal arc. They stand 5 s and fade; the leads mirror them. After 4.5 s the whale comes.
- **Life:** a column of eleven Adelie penguins walks a long round on the right-hand ice, halts, looks about and goes on; seals lie at the edges of the water and lift their heads; six emperor chicks come for a walk in the second half of the run, snow petrels circle through the sundogs from the first quarter on. At night they are points of moonlight on dark bodies, by day they have their own colours. Icebergs and two ice shelves stand in the smoke behind them.
- **By itself:** clouds of crystals drift through the display, smoke rises in puffs, a strong gust every 26 to 55 s, the sundogs flare every 48 to 95 s, and every 75 to 150 s a humpback comes up in one lead and the next time in the other: it blows, the breath freezes and falls glittering, its back slides over, its flukes lift clear and slip under.
- **Heat and danger:** the crystals tumble quicker and brighter and the wind rises; in danger the snow drives harder and the glow round the light sinks.

## What is in the folder

| Layer, in this order | Component and files | Dots at High | Draw calls |
|---|---|---|---|
| `sky` | `sundogSky`: `sky.ts`, `light.ts` | 4,820, at night only | 2 (1 by day) |
| `ice` | `sundogIce`: `ice.ts`, `iceField.ts` | (a mesh of 90,100 points) | 2 (black for the depth, then its light) |
| `display` | `sundogDisplay`: `glints.ts`, `crystals.ts`, `director.ts` | 63,000 | 1 |
| `dust` | `sundogDust`: `dust.ts` | 26,500 | 1 |
| `sea-smoke` | `sundogSmoke`: `smoke.ts` | 24,000 | 1 |
| `spindrift` | `sundogSpindrift`: `spindrift.ts` | 26,000 | 1 |
| `powder` | `sundogPuffs`: `puffs.ts` | 2,700 | 1 |
| `whale` | `sundogWhale`: `whale.ts` | 12,900, only while it is there | 3 (black body, its light, dots) |
| `glacier`, `icebergs`, `table-bergs`, `ice-towers`, `ice-domes` | the engine's `model`, solid with glints | 36,000 | |
| `adelies`, `seals`, `chicks`, `petrels` | the engine's `model`, in dots | 69,500 | |

`optics.ts` holds the angles, arcs, colours, one crystal's ray, the lens and the quiet middle; `motion.ts` how everything moves; `opticsNodes.ts` and `motionNodes.ts` are the same for the shaders. `shared.ts` is what the layers share within one built world: the light, the arcs, the ice, the light of a clear (`frontLight`) and of a landing (`strikeNode`), the calm middle (`quietNode`).

**Tests** (165 with the engine's own checks): `optics`, `placement`, `director`, `light`, `motion`, `iceField` are the plain numbers; `twins` works the shaders' own expressions out on the CPU and compares them with the TypeScript; `stage` the world built and played, and what the manifest asks for; `animals` the models against the ice, the water and one another; `music` is the composer's.

Building takes 0.9 s of work in small slices (ice 0.2 s, crystals 0.65 s; the longest slice 36 ms), measured in Node.

## Numbers that depend on each other

- **Dots: 159,920 of 160,000** of its own, tested, and 105,500 on the models. Whatever is added must be taken away elsewhere.
- **`outerRing` 33.5** must stay inside ±34.3°, the edge of a 16:9 picture. **`calm`** decides what every layer leaves free round the board.
- **`LEADS`** (`iceField.ts`): the two long ones lie under the sundogs; moved away, the water mirrors nothing. The whale's `places` and every animal's place are set against them (tested in `animals`).
- **`wind.spread` 11°** (`sky`) turns sastrugi, spindrift and smoke together. **`shadowSun` 4.4** follows the height of the light.
- **`clearWave`** (`near` 10, `travel` 3.2 s) times the light in the ice and the lift of the dust: the ice beside the board is lit within half a second.
- `whale.ts` has seconds of its own that follow `BREATH` in `motion.ts` (water off the flukes 5 to 8.8 s, ripples until 12.5 s).
- Order of the layers: `sky` first (it brings the shared settings), `ice` second (it is the ground).
- Intro, builds and break of the track are 10.1 s, about what the display takes to unfold.

## What was tried and did not work

- The arcs as smooth functions: a painted rainbow. The smooth light is now only a blurred glow under the glints; for more brightness raise the glints, not `soft.light`.
- At true scale the 46° ring lies outside the picture: angles beyond 24° close up (`makeLens`). The top of the ring and the circumzenithal arc stand above the flat picture; only a headset shows them.
- The display never stands complete by itself, or a QUAD would have nothing to add.
- A clear as a narrow band of light on the snow: not seen at all. It has to stay behind its front and lift small clears.
- Sastrugi as geometry all the way out gave saw teeth: they pass into the shading between 42 and 88 units. At Low the mesh keeps 68 % of its share for the same reason.
- Glints all over the water looked like litter, spindrift over the leads like foam, smoke in fine dots only like noise.
- **The column holds together** because all eleven walk the same path at the same pace with the same halts: change `speed`, `ease` or a halt for all of them alike.
- Icebergs that stand on the ice hover: theirs is a body that goes on under water, so they are sunk by a fifth of their height, the far ice shelf by 8 units.
- Solid skin on the whale: the host darkens solid materials at night and this palette already is the night. Hence a black body that hides, and its light drawn over it.

## The models in it

Listed in ASSET_LICENSES.md with their authors. A penguin of 0.72 m stands 2.4 units tall: 3.35 units are a metre.

| Layer | Model | What was done to it |
|---|---|---|
| `adelies` (13) | Walking Adelie Penguin | eleven in one file on a long round, two that wait inside it |
| `seals` (6) | Aniamted Seal (its own spelling) | looks along +x in its file: 270 degrees more `yaw` |
| `chicks` (6) | Walking Emperor Penguin Chick | they come at 0.4 to 0.52 of the run |
| `petrels` (3, and one that passes) | Flying Seagull (CC BY-SA) | painted white, bill and feet dark: `--paint` |
| `glacier` (2) | Svalbard Ausfonna Glacier Wall, scan | its front cut out: `--keep`, `--drop`, `--pale` |
| `icebergs`, `table-bergs` (2 each) | Ice Glacier | the arch, and a flat berg out of the same group |
| `ice-towers` (2), `ice-domes` (1) | Ice Castles NY, scan | two groups cut out of it |

The commands that made the files:

```sh
F="node scripts/fetch-sketchfab.ts"
$F 09178de5f7634a7d904716bd14ac1be0 adelie-penguin
$F 28d9c15e455b4bbca3843ca1a3629b76 seal
$F 8985393a97944658bbf5dbc50856194a emperor-penguin-chick
$F 07dde3ea7d9048588d3c4edfd37ac20d snow-petrel --paint "white=#ffffff,Material.001=#ffffff,Material.005=#eef3fb,black=#e9eff8,black.001=#f4f8ff,black.002=#f4f8ff,yellow=#23262c,Material.002=#23262c,Material.003=#2b2f36,Material.004=#2b2f36"
$F 5e85cea18e0d453d878ce089da4b0a92 glacier-wall --keep "-47.8,-19.2,-2.5,-7,-8.5,7;-11,-19.2,-1,13,-8.5,20.5" --drop "8.2,-20,-2,14,-8,21" --pale 0.1 --pieces 1 --stand --max-triangles 40000 --max-texture 2048
$F 933b3c2ee51c48bb958d06655d1ff8bd iceberg --pieces 1 --stand
$F 933b3c2ee51c48bb958d06655d1ff8bd iceberg --as iceberg-table --keep "1.4,-2,-6.6,9.8,6,3.95" --pieces 2 --stand
$F 293eff95dafc409f8d203374e0ff45be ice-tower --keep "-1,-0.3,3.85,1.5,1.4,6.1" --pieces 2 --stand --max-triangles 24000
$F 293eff95dafc409f8d203374e0ff45be ice-tower --as ice-dome --keep "0.2,-0.42,0.7,3,1.4,3.2" --pieces 1 --stand --max-triangles 24000
```

## For the documents

*Sundog Coast. Antarctica at forty below: every dot is an ice crystal that flashes when it turns the right way, and together they draw rings, arcs and false suns round a moon that becomes the sun. New in it: the display is traced through real crystals in the vertex shader, so it stands where physics puts it and climbs with the light; a QUAD unfolds it arc after arc; a clear sends its light through the cracks of the ice; a whale's breath freezes into diamond dust.*

How it answers the music: `body` breathes in the soft light of the arcs and in the frosty air over the ice; `swell` in the glow round the light, the aurora and the shine of the leads; `intensity` raises the sea smoke and brightens the display; `motion` drives the spindrift, the light of the smoke and the tumbling of the crystals; `flux` lights the spindrift, `tension` bends its ribbons wider before a drop, `calm` thins it; `detail` and `release` are the glitter of the display; `shimmer` the glints on the snow and the stars; `accent`, alone of the beats, brightens the glints on the snow. At the music's peak sundogs, circle and ring kindle by themselves; a new section brings a wave of aurora, a build brighter snow on the wind, a drop a clear front at 0.45.

## Turning it

- **Brighter display:** `display` `brightness` 2.3, `gains` by arc; by the hour `strength` in the palette (0.85 at night, 1.35 by day).
- **Brighter night:** the palette's first key (`lit`, `shade`, `horizon`), `stars.brightness`, `aurora.strength`. **Darker behind the board:** `calm.dim` 0.38, `calm.tint`, `sky.disc` 0.3.
- **Clear and landing:** `glow` of `ice` (light, spread, `snow`, `ridge`, `water`, `landing`, colours), `PASSING` and `STRIKE` in `motion.ts`, `lift` of `dust`.
- **Whale:** `gloss` (`sky`, `arcs`, `light`, `form`, `body`), `blow`. To film it, set its ambient event to `"every": [2, 3], "cooldown": 5` for a moment.
- **Calmer:** `veil.depth`, longer `display` `period`, `spindrift` `brightness`, `every` in `living.json`. **Slower:** `veil.speed`, `display` `sink`, `drift`, `eddies`, `spindrift` `speed`, `sea-smoke` `speed` and `life`, `whale` `pace`, `setPiece.tempo`.
