import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { lakeLayer } from './lake';
import { rangeLayer } from './range';
import { shoreLayer } from './shore';
import { skyLayer } from './sky';
import { woodsLayer } from './woods';

/** Alpine Horizon: the night, the dawn and the morning over a real range, the Tetons as one sees them from the shore of Jenny Lake. */
export default defineStage({
  sdkVersion: '1.12.0',
  register(sdk) {
    for (const layer of [skyLayer, rangeLayer, woodsLayer, shoreLayer, lakeLayer]) sdk.components.register(layer as unknown as ComponentFactory);
  },
});
