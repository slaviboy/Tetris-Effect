# Handoff: Ink and Water

`content/stages/ink-and-water/`, order 28, blocks cinnabar red (`#e8402a`), track "One Breath of Ink". **Finished**: 89 tests, types and lint pass, no errors or warnings in the viewer on WebGPU and WebGL 2. `stage.json` is the source; no generator is needed.

## What the player sees

- **Night:** a rubbing from black stone. Pale level dots form a massif with a bright waterfall, blue ranges stand in moonlit mist, a round moon lays its road on the lake, silver ink unfolds in the water.
- **Through the run:** a ragged wet front soaks inwards from the edges. Pale marks go out, ink runs in, then the paper lightens. New ridges are painted at progress 0.2, 0.4, 0.6 and 0.8.
- **Day:** black ink on warm paper. A dark valley stays behind the board: a test holds it under 3.5 % of white within ±19° in every state.
- **Lock:** a drop falls on that side of the lake, rings spread, and the ink unfolds into lobes and smaller rings.
- **Clear:** a wet brush passes over the mountains; the marks swell and darken, then dry.
- **QUAD:** six cranes rise across the moon, leave over the top and come down on the other side. A dry stroke of mist wipes the ridges and leaves a new peak (four of them, in turn).
- **By itself:** drifting mist, falling water, a drop every 7 to 13 s, far cranes every 55 to 100 s.

## Files

Components `inkPaper`, `inkMountains`, `inkWater`, `inkPlumes`, `inkCranes`, and `inkFigures` (registered, not in the manifest yet: it is for the models). Shared modules `sheet` (light, front, valley), `folds` (the mountains' shapes), `fall` (waterfall), `vortex` and `drops` (the ink in the water), `flight` and `crane` (the QUAD), `body` and `way` (figures). About 139,800 dots at High and 9 draw calls of its own: mountains 58,000, stars 620, reflection 11,500, waterfall 5,200, lake 14,000, blooms 30,000, cranes 20,480. The quick viewer showed 1.5 ms a frame.

Changed since by the lead: `blocks.overrides.hueDrift` is 8 instead of the 34 of `litGlass`. After clears the blocks wandered to magenta and orange, and the cinnabar should stay the only strong colour of the picture.

## What is left

1. **Look at the cranes from the front**: their necks break into specks when seen head-on (`cranes.ts`; `node scripts/view-world.ts ink-and-water quad --size 1920x810 --frames 6 --columns 2`).
2. **By day** the near bank on the right is very black, and the upper edge of the dark valley looks a little smoky. `inkMountains` `ink`, the `tone` and `wash` of each fold; `inkPaper` `sheet.valley` (`inner`, `outer`, `depth`).
3. **Never checked:** performance on the owner's display, VR, the call-ins that the music makes (the viewer has no sound), and the far cranes' wider spacing (tested, not looked at).
4. **The night's numbers are copied.** The engine dims every world material at night and has no way out, so `asSeen` and `asPaint` in `sheet.ts` undo it with numbers taken from `src/rendering/environments/daylight.ts`. See "Shared work" in the [README](README.md).

## Turning it

- Brighter night: mountains `glow`, `bodyLight`, `mistLight`; paper `moon.light`, `mistLight`.
- Stronger day: mountains `ink`; each fold's `tone` and `wash`. Denser: mountains `count` (the marks change size to suit), each fold's `density`.
- Calmer: paper `sheet.mist.amount` and `drift`; lake `shown`; `every` in `living.json`. Slower: blooms `life` and `pace`; cranes `flight` and `stroke`.
- The front: `sheet.turning` (`from`, `to`, `lobes`, `width`, `follow`).

## Places for models (`slots.json`)

Koi, a boat with a lantern, an old pine, a pavilion, bamboo, a dragon: 19,800 dots and one draw call each. They use the world's own `inkFigures`, not the `model` layer, because a figure has to change from rubbing to painting where the wet front passes it. It was tried once with other models as stand-ins: bodies bend along their ways and the lantern is reflected; the wide baobab came out as splatter, so `turn`, `count` and `dot` have to be set for each real model.

## Text to paste

ASSET_LICENSES.md:

| `content/stages/ink-and-water/` (`stage.ts` and its modules, `stage.json`, `living.json`, `slots.json`) | Authored; the crane's dots are sampled from `content/shared/creatures/whooping-crane.glb`, listed separately | Original work for Prismfall |
|---|---|---|

Its line for a table of worlds: *Ink and Water. A landscape painted while you play, all in level ink dots. New in it: it turns from a night rubbing into a day painting along a travelling wet front; drops unfold as vortex rings; a QUAD paints a new peak.*

How it answers the music: `body` lights the moon and the marks; `swell` the mist, the size of the marks and the blooms; `motion` drives the drifting marks, the waterfall, the strokes of the lake and the flow of the blooms; `detail` and `shimmer` the glitter; `tension` loosens the marks before a drop; `calm` brings mist; `release` the glow of the lake; `accent` ripples; `energy` the cranes; `intensity` the mountains. A phrase lets a drop fall; a drop sends the brush, a wave and three drops; a break brings mist.
