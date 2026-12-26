import { defineStage, type ComponentFactory } from '@game/sdk';
import { airLayer } from './air';
import { castleLayer } from './castle';
import { petalCut } from './effects';
import { fireLayer } from './fire';
import { petalLayer } from './petals';
import { shinobiLayer } from './shinobi';
import { skyLayer } from './sky';

/**
 * Crane Castle: the keep of Aizu-Wakamatsu over its cherry garden, from a quarter past four on a night of full moon to the
 * spring morning after it. The castle is the real one, out of a scan (`scripts/build-crane.ts`); a samurai keeps watch
 * beside his fire while ninja, one for every line, get in over the roofs.
 */
export default defineStage({
  sdkVersion: '1.17.0',
  register(sdk) {
    for (const layer of [airLayer, skyLayer, castleLayer, shinobiLayer, fireLayer, petalLayer]) sdk.components.register(layer as unknown as ComponentFactory);
    sdk.lineClearEffects.register(petalCut);
  },
});
