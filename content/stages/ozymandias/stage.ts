import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { goldAway } from './effects';
import { pyramidLayer } from './pyramid';
import { sandLayer } from './sand';
import { skyLayer } from './sky';
import { statuesLayer } from './statues';
import { falconLayer, jackalLayer } from './visitors';

/** Ozymandias: Giza tonight, and with every line time runs back, until the pyramid stands white with a tip of gold in the morning sun. */
export default defineStage({
  sdkVersion: '1.15.0',
  register(sdk) {
    for (const layer of [skyLayer, pyramidLayer, statuesLayer, sandLayer, jackalLayer, falconLayer]) sdk.components.register(layer as unknown as ComponentFactory);
    sdk.lineClearEffects.register(goldAway);
  },
});
