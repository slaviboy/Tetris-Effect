import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { fountainsLayer } from './fountains';
import { landLayer } from './land';
import { skyLayer } from './sky';
import { smokeLayer } from './smoke';

/** Ember Core: the first night of a new volcano in Iceland, seen from the hillside across its lava. */
export default defineStage({
  sdkVersion: '1.13.0',
  register(sdk) {
    for (const layer of [skyLayer, landLayer, fountainsLayer, smokeLayer]) sdk.components.register(layer as unknown as ComponentFactory);
  },
});
