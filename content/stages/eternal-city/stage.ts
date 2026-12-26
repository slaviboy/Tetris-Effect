import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { aqueductLayer } from './aqueduct';
import { cityLayer } from './city';
import { rosesAway } from './effects';
import { firesLayer } from './fires';
import { galleyLayer } from './galley';
import { riverLayer } from './river';
import { shoreLayer } from './shore';
import { skyLayer } from './sky';
import { smokeLayer } from './smoke';
import { treesLayer } from './trees';

/** Eternal City: ancient Rome by the Tiber on a night of festival, until the sun climbs down the columns of its temples. */
export default defineStage({
  sdkVersion: '1.15.0',
  register(sdk) {
    for (const layer of [skyLayer, riverLayer, shoreLayer, aqueductLayer, galleyLayer, cityLayer, treesLayer, firesLayer, smokeLayer]) sdk.components.register(layer as unknown as ComponentFactory);
    sdk.lineClearEffects.register(rosesAway);
  },
});
