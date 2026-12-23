import { defineStage } from '@prismfall/sdk';
import { dust } from './dust';
import { display } from './glints';
import { ice } from './ice';
import { puffs } from './puffs';
import { sky } from './sky';
import { smoke } from './smoke';
import { spindrift } from './spindrift';
import { whale } from './whale';

/**
 * Sundog Coast: a halo display over the pack ice, drawn by the ice crystals that make it. The optics
 * are in optics.ts (and, for the shaders, opticsNodes.ts); the sky layer holds the light, the colours
 * of the hour and the arcs that all other layers share (shared.ts), so it comes first in the
 * manifest, and the ice, which is the ground, second.
 */
export default defineStage({
  sdkVersion: '1.10.0',
  register(sdk) {
    sdk.components.register(sky);
    sdk.components.register(ice);
    sdk.components.register(display);
    sdk.components.register(dust);
    sdk.components.register(smoke);
    sdk.components.register(spindrift);
    sdk.components.register(puffs);
    sdk.components.register(whale);
  },
});
