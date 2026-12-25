import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { cherryLayer } from './cherry';
import { bankLayer } from './garden';
import { petalLayer } from './petals';
import { pondLayer } from './pond';
import { skyLayer } from './sky';
import { woodsLayer } from './woods';

/** Ancient Garden: the thousand-year-old cherry of Miharu over a pond, from the light of stone lanterns to a clear spring morning. */
export default defineStage({
  sdkVersion: '1.13.0',
  register(sdk) {
    for (const layer of [skyLayer, woodsLayer, bankLayer, cherryLayer, pondLayer, petalLayer]) sdk.components.register(layer as unknown as ComponentFactory);
  },
});
