import { defineStage, type ComponentFactory } from '@game/sdk';
import { airLayer } from './air';
import { craneLayer } from './cranes';
import { foldIntoCranes, paperFold } from './effects';
import { shoreLayer } from './shore';
import { skyLayer } from './sky';

/**
 * Folded Sky: half a kilometre over Crater Lake in Oregon, from the hour before dawn to a clear autumn morning. The
 * land is the real one, out of the survey's heights, photographs and trees (`scripts/build-crater.ts`); the lake
 * mirrors it, and over it lies a sheet of high cloud in folds, which a QUAD folds like paper.
 */
export default defineStage({
  sdkVersion: '1.17.0',
  register(sdk) {
    for (const layer of [airLayer, skyLayer, shoreLayer, craneLayer]) sdk.components.register(layer as unknown as ComponentFactory);
    sdk.lineClearEffects.register(foldIntoCranes);
    sdk.transitions.register(paperFold);
  },
});
