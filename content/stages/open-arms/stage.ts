import { defineStage, type ComponentFactory } from '@game/sdk';
import { airLayer } from './air';
import { cityLayer } from './city';
import { goldenRain } from './effects';
import { fireworksLayer } from './fireworks';
import { lampLayer } from './lamps';
import { skyLayer } from './sky';
import { summitLayer } from './summit';
import { woodLayer } from './wood';

/**
 * Open Arms: Rio de Janeiro from the summit of Corcovado, between the last midnight of the year and its first
 * morning. The city is the real one, every house and every street lamp of it, worked out of its own open maps
 * (`scripts/build-rio.ts`); the statue of Christ stands before it with its arms open.
 */
export default defineStage({
  sdkVersion: '1.17.0',
  register(sdk) {
    for (const layer of [airLayer, skyLayer, cityLayer, lampLayer, summitLayer, woodLayer, fireworksLayer]) sdk.components.register(layer as unknown as ComponentFactory);
    sdk.lineClearEffects.register(goldenRain);
  },
});
