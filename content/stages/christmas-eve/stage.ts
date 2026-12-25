import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { cottageLayer } from './cottage';
import { rangeLayer } from './range';
import { skyLayer } from './sky';
import { snowfallLayer } from './snowfall';
import { snowfieldLayer } from './snowfield';
import { teamLayer } from './team';
import { treeLayer } from './tree';
import { woodsLayer } from './woods';

/** Christmas Eve: a snowed-in cottage under the Gates of the Arctic, a spruce full of lamps, and the sleigh that comes tonight. */
export default defineStage({
  sdkVersion: '1.13.0',
  register(sdk) {
    for (const layer of [skyLayer, rangeLayer, snowfieldLayer, woodsLayer, cottageLayer, treeLayer, teamLayer, snowfallLayer]) sdk.components.register(layer as unknown as ComponentFactory);
  },
});
