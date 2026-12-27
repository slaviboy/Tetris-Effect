import { defineStage, type ComponentFactory } from '@game/sdk';
import { airLayer } from './air';
import { canopyFall, jadeAwakening } from './effects';
import { fallLayer } from './fall';
import { fliersLayer } from './fliers';
import { fliesLayer } from './flies';
import { gateLayer } from './gate';
import { jaguarLayer } from './jaguar';
import { poolLayer } from './pool';
import { skyLayer } from './sky';

export default defineStage({
  sdkVersion: '1.17.0',
  register(sdk) {
    for (const layer of [airLayer, skyLayer, gateLayer, poolLayer, fallLayer, fliersLayer, jaguarLayer, fliesLayer]) sdk.components.register(layer as unknown as ComponentFactory);
    sdk.lineClearEffects.register(jadeAwakening);
    sdk.transitions.register(canopyFall);
  },
});
