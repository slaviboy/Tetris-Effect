import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { fireLayer } from './fire';
import { hallLayer } from './hall';
import { machinesLayer } from './machines';
import { outsideLayer } from './outside';
import { sparksLayer } from './sparks';
import { steamLayer } from './steam';

/** Ember Foundry: a Swedish forge by night, with a steam hammer that strikes on the beat. */
export default defineStage({
  sdkVersion: '1.13.0',
  register(sdk) {
    for (const layer of [hallLayer, machinesLayer, outsideLayer, fireLayer, sparksLayer, steamLayer]) sdk.components.register(layer as unknown as ComponentFactory);
  },
});
