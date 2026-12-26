import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { behindLayer } from './behind';
import { sporesAway } from './effects';
import { fernsLayer } from './ferns';
import { fliesLayer } from './flies';
import { foxfireLayer } from './foxfire';
import { groundLayer } from './ground';
import { herdLayer } from './herd';
import { leavesLayer } from './leaves';
import { stumpLayer } from './stump';
import { trunksLayer } from './trunks';

/**
 * Enchanted Wilderness: an old oak wood in the mist. Everything stands against the light, which comes
 * through the crowns behind a glade: there live a stag and his hinds. Every layer shares one air
 * (`air.ts`): the hour, the leaves and trunks the light comes past, the mist one sees it in, the
 * mushrooms that shine at night, the wind.
 */
export default defineStage({
  sdkVersion: '1.14.0',
  register(sdk) {
    for (const layer of [groundLayer, behindLayer, trunksLayer, fernsLayer, stumpLayer, foxfireLayer, herdLayer, leavesLayer, fliesLayer]) sdk.components.register(layer as unknown as ComponentFactory);
    sdk.lineClearEffects.register(sporesAway);
  },
});
