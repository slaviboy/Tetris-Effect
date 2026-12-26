import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { canyonLayer } from './canyon';
import { dustLayer } from './dust';
import { sandAway } from './effects';
import { groundLayer } from './ground';
import { helicopterLayer } from './helicopter';
import { roverLayer } from './rover';
import { skyLayer } from './sky';

/** Morning on Mars: the floor of Ius Chasma, with the rover Perseverance and its helicopter, from a night under clouds of mother-of-pearl to a blue sunrise and the day. */
export default defineStage({
  sdkVersion: '1.14.0',
  register(sdk) {
    for (const layer of [skyLayer, canyonLayer, groundLayer, roverLayer, helicopterLayer, dustLayer]) sdk.components.register(layer as unknown as ComponentFactory);
    sdk.lineClearEffects.register(sandAway);
  },
});
