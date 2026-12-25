import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { landLayer } from './land';
import { palmsLayer } from './palms';
import { sandLayer } from './sand';
import { skyLayer } from './sky';
import { surgeLayer } from './surge';
import { wallLayer } from './wall';
import { weatherLayer } from './weather';
import { wreckLayer } from './wreck';

/** Wall of Sand: the plain before a sandstorm as high as a mountain, the night it waits in, and the hour it comes over the board. */
export default defineStage({
  sdkVersion: '1.11.0',
  register(sdk) {
    for (const layer of [weatherLayer, landLayer, skyLayer, wallLayer, wreckLayer, palmsLayer, surgeLayer, sandLayer]) sdk.components.register(layer as unknown as ComponentFactory);
  },
});
