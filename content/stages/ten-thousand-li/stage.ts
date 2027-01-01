import { defineStage, type ComponentFactory } from '@game/sdk';
import { airLayer } from './air';
import { beaconLayer } from './beacons';
import { risingSparks } from './effects';
import { leafLayer } from './leaves';
import { skyLayer } from './sky';
import { wallLayer } from './wall';

/**
 * Ten Thousand Li: the Great Wall of China at Wulonggou, from one o'clock on an October night to the clear morning
 * after it. The Wall is the real one, out of two scans made by a drone, and so are the mountains
 * (`scripts/build-watch.ts`); its towers pass on what the player does, with fire at night and smoke by day.
 */
export default defineStage({
  sdkVersion: '1.19.0',
  register(sdk) {
    for (const layer of [airLayer, skyLayer, wallLayer, beaconLayer, leafLayer]) sdk.components.register(layer as unknown as ComponentFactory);
    sdk.lineClearEffects.register(risingSparks);
  },
});
