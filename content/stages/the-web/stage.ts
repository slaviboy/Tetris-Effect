import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { silkUnravel, webArrival } from './effects';
import { meadowLayer } from './meadow';
import { thistleLayer } from './plants';
import { silkLayer } from './silk';
import { skyLayer } from './sky';
import { spiderLayer } from './spider';

/**
 * The Web: a corner of a meadow as an insect sees it. An orb web fills the view, hung with the dew
 * of the night, and in its middle sits the one who built it. Every layer shares one air (`air.ts`):
 * the hour and its light, the dew, what touches the web, and what the lens is not focused on.
 */
export default defineStage({
  sdkVersion: '1.14.0',
  register(sdk) {
    for (const layer of [skyLayer, meadowLayer, thistleLayer, spiderLayer, silkLayer]) sdk.components.register(layer as unknown as ComponentFactory);
    sdk.lineClearEffects.register(silkUnravel);
    sdk.transitions.register(webArrival);
  },
});
