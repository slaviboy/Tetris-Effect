import { defineStage, makeRecipeEffect, type ComponentFactory } from '@prismfall/sdk';
import { starAtlasBeasts } from './beasts';
import { starAtlasEngraving } from './engraving';
import { starAtlasField } from './field';
import { starAtlasFigures } from './figures';
import { starAtlasGrid } from './grid';
import { starAtlasLeaf } from './leaf';
import { starAtlasVault } from './vault';

/**
 * Star Atlas: a celestial atlas of the seventeenth century that comes alive.
 *
 * catalogue.ts   the main stars of the constellations at their real places, and their lines
 * celestial.ts   the geometry of the sky: rigid plates, the viewer's eye, star colours
 * galaxy.ts      the Milky Way as a density, the counts and colours of the random stars
 * pen.ts         the gilt pen as time and distance: pressure, hesitation, what the run has earned
 * atlas.ts       the constellations in their places, the two pens, who stands in front
 * director.ts    the choreography of the beasts; pass.ts how one of them passes the board at a QUAD
 * bake.ts, fit.ts, beastTable.ts   an animal model as dots, set into its stars, packed for the shader
 *
 * The layers: vault (the sky itself), field (stars and Milky Way), grid, figures (lines and stars),
 * beasts (with stream.ts, their gold leaf), engraving (the land) and leaf (flakes in the air).
 */

/** A cleared row comes apart as an old gilding does: fine gold dust that hangs and turns, and a few flakes of leaf among it. */
const leafing = makeRecipeEffect(
  'starAtlasLeafing',
  {
    shape: 'soft',
    perCell: 13,
    motion: 'rise',
    speed: [0.8, 3.4],
    gravity: -0.9,
    drag: 1.5,
    swirl: 2.1,
    life: [1.2, 2.3],
    size: [0.05, 0.14],
    color: 'mix',
    brightness: 1.5,
    streak: false,
    secondary: { share: 0.35, shape: 'shard', motion: 'radial', speed: [1, 4], gravity: -1.6, drag: 1.7, swirl: 2.4, life: [1.6, 2.8], size: [0.07, 0.17], color: 'highlight', brightness: 1.8 },
  },
  'Fine gold dust that hangs and turns, with flakes of gold leaf in it.',
);

export default defineStage({
  sdkVersion: '1.10.0',
  register(sdk) {
    sdk.lineClearEffects.register(leafing);
    for (const c of [starAtlasVault, starAtlasField, starAtlasFigures, starAtlasGrid, starAtlasBeasts, starAtlasEngraving, starAtlasLeaf]) sdk.components.register(c as unknown as ComponentFactory);
  },
});
