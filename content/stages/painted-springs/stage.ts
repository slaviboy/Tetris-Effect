import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { springsCascade } from './cascade';
import { springsGeysers } from './geysers';
import { springsGround } from './ground';
import { springsHeat } from './heat';
import { springsPools } from './pools';
import { springsSky } from './sky';
import { springsSteam } from './steam';
import { springsWoods } from './woods';

/**
 * Painted Springs: a geyser basin whose colours are temperatures. By night it is seen by its heat,
 * and as the run goes on the true colours come in from the cold rims to the boiling middles.
 *
 * basin.ts is the lie of the land, thermal.ts what a temperature looks like, eruption.ts the
 * geysers' water, bow.ts the rainbow in it and hours.ts the light: plain functions with tests.
 * nodes.ts mirrors them for the shaders, shared.ts is the state the layers have in common, and each
 * remaining file is one layer.
 */
export default defineStage({
  sdkVersion: '1.10.0',
  register(sdk) {
    for (const c of [springsGround, springsSky, springsWoods, springsPools, springsCascade, springsHeat, springsSteam, springsGeysers]) sdk.components.register(c as unknown as ComponentFactory);
  },
});
