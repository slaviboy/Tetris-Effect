import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { fieldLayer } from './field';

/** New Level: one sentence on what this level is. */
export default defineStage({
  sdkVersion: '1.10.0',
  register(sdk) {
    // Types are known to the whole game by name: begin yours with the level's.
    for (const layer of [fieldLayer]) sdk.components.register(layer as unknown as ComponentFactory);
  },
});
