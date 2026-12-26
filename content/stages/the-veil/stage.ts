import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { veilDissolve } from './effects';
import { lightsLayer } from './lights';
import { mistLayer } from './mist';
import { skyLayer } from './sky';
import { stagLayer } from './stag';
import { waterLayer } from './water';
import { woodLayer } from './wood';

/**
 * The Veil: a drowned wood under a full moon. Old oaks and poplars stand dead in black water, slice
 * behind slice in the mist, and among them wades a stag as tall as they are. Every layer shares one
 * air (`air.ts`): the hour, the mist and how far it has cleared, the lights, the rings of his steps.
 */
export default defineStage({
  sdkVersion: '1.14.0',
  register(sdk) {
    for (const layer of [waterLayer, woodLayer, mistLayer, stagLayer, lightsLayer, skyLayer]) sdk.components.register(layer as unknown as ComponentFactory);
    sdk.lineClearEffects.register(veilDissolve);
  },
});
