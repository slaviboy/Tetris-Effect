import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { comet } from './comet';
import { ferns } from './ferns';
import { fragments } from './fragments';
import { herds } from './herds';
import { land } from './land';
import { mist } from './mist';
import { plume } from './plume';
import { sky } from './sky';
import { spores } from './spores';

/**
 * Valley of Giants. What its parts share (the valley's shape, the sky's colours, the last heavy
 * steps, the giants on their paths) is in shared.ts; the pure rules are in valley.ts (the place),
 * cometPhysics.ts, gait.ts and breakup.ts. In the manifest `giantsLand` comes first, `giantsHerds`
 * before the ferns and the mist, and the ferns before the spores that rest on them.
 */
export default defineStage({
  sdkVersion: '1.10.0',
  register(sdk) {
    for (const component of [land, sky, comet, fragments, plume, herds, ferns, mist, spores]) sdk.components.register(component as unknown as ComponentFactory);
  },
});
