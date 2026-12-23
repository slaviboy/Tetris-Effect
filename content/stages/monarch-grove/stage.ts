import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { monarchSwarm } from './swarm';
import { groveLitter, groveMist } from './undergrowth';

/**
 * Monarch Grove: a cold fir forest where the monarchs pass the winter. The insects are the world's
 * dots, and until real firs stand under them the trees are only what the insects cover. Everything
 * here goes through the public SDK.
 *
 * - `anatomy.ts`: one butterfly as a few dots, taken off the project's scanned model;
 * - `grove.ts`: the trunks and boughs as functions, and the homes on them;
 * - `motion.ts`: rest, waking, take-off, flight and landing as one path for each insect;
 * - `light.ts`: sun, shade and moonlight on a wing;
 * - `director.ts`: which trees are awake, what a landing, a clear and a QUAD set off;
 * - `swarm.ts`: the component that draws them;
 * - `undergrowth.ts`: needles and moss on the floor, in dots, and the mist over it.
 */
export default defineStage({
  sdkVersion: '1.10.0',
  register(sdk) {
    for (const c of [monarchSwarm, groveLitter, groveMist]) sdk.components.register(c as unknown as ComponentFactory);
  },
});
