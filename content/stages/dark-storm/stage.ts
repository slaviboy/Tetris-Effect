import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { stormFront, stormSurge } from './effects';
import { fireLayer } from './fire';
import { lightningLayer } from './lightning';
import { rainLayer } from './rain';
import { seaLayer } from './sea';
import { shipLayer } from './ship';
import { skyLayer } from './sky';
import { sprayLayer } from './spray';

/**
 * Dark Storm: the Flying Dutchman off the Cape of Storms. By night a ghost of a ship, seen in the light
 * of the lightning and of the cold fire on her mastheads; in the morning a real one, under a rainbow.
 * Every layer shares one gale (`air.ts`): the hour, the waves, the wind, the strikes, the ship.
 */
export default defineStage({
  sdkVersion: '1.14.0',
  register(sdk) {
    for (const layer of [seaLayer, skyLayer, shipLayer, fireLayer, sprayLayer, rainLayer, lightningLayer]) sdk.components.register(layer as unknown as ComponentFactory);
    sdk.lineClearEffects.register(stormSurge);
    sdk.transitions.register(stormFront);
  },
});
