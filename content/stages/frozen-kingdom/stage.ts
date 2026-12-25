import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { frontLayer } from './front';
import { iceLayer } from './ice';
import { rangeLayer } from './range';
import { skyLayer } from './sky';

/** Frozen Kingdom: a glacier's front across the Great Gorge, over a frozen lake, from the aurora to a clear polar day. */
export default defineStage({
  sdkVersion: '1.13.0',
  register(sdk) {
    for (const layer of [skyLayer, rangeLayer, frontLayer, iceLayer]) sdk.components.register(layer as unknown as ComponentFactory);
  },
});
