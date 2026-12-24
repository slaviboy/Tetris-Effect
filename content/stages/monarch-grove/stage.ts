import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { groveMist } from './mist';
import { monarchSwarm } from './swarm';

/**
 * Monarch Grove: a fir wood where the monarchs pass the winter. The wood is one photograph (the
 * manifest's sky, CC0); the insects hang on its own firs, and a clear's light runs over it. They are
 * the world's dots, and everything here goes through the public SDK.
 *
 * - `anatomy.ts`: the wings of the project's scanned model, laid flat, and one picture made of them;
 * - `grove.ts`: the photograph's firs as columns with garlands under them, and the homes on both;
 * - `motion.ts`: rest, waking, take-off, flight and landing as one path for each insect;
 * - `light.ts`: sun, shade and moonlight on a wing;
 * - `director.ts`: which trees are awake, what a landing, a clear and a QUAD set off;
 * - `swarm.ts`: the component that draws them;
 * - `wood.ts`: the depth of the photographed firs, and light on the photograph;
 * - `mist.ts`: the mist between the trees.
 */
export default defineStage({
  sdkVersion: '1.10.0',
  register(sdk) {
    for (const c of [monarchSwarm, groveMist]) sdk.components.register(c as unknown as ComponentFactory);
  },
});
