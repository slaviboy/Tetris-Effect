import { defineStage, type ComponentFactory } from '@game/sdk';
import { airLayer } from './air';
import { boltLayer } from './bolts';
import { cityLayer } from './city';
import { cloudLayer } from './clouds';
import { burnAway } from './effects';
import { fireLayer, smokeLayer } from './fires';
import { skyLayer, stormLayer } from './sky';
import { ashLayer, rainLayer } from './weather';

/**
 * Broken Skyline: a bombed city without a name, seen from high up in a gutted tower. Beyond its broken towers bombs go off
 * that were simulated as fluids (`scripts/fluid.ts`); the ruins are scans of real ones, and every light on them was worked
 * out by itself (`scripts/build-skyline.ts`). After some minutes black rain begins, everything gets wet, the red sun goes
 * down in it, and a night with lightning follows.
 */
export default defineStage({
  sdkVersion: '1.20.0',
  register(sdk) {
    for (const layer of [airLayer, skyLayer, cloudLayer, stormLayer, boltLayer, cityLayer, smokeLayer, fireLayer, ashLayer, rainLayer]) sdk.components.register(layer as unknown as ComponentFactory);
    sdk.lineClearEffects.register(burnAway);
  },
});
