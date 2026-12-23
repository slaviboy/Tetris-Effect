import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { horizonDisc } from './disc';
import { horizonDust } from './dust';
import { horizonRocks } from './rocks';
import { horizonSky } from './sky';
import { horizonStar } from './star';

/** Event Horizon: a black hole behind the board, drawn by the dots that fall around it. */
export default defineStage({
  sdkVersion: '1.10.0',
  register(sdk) {
    sdk.components.register(horizonDisc as unknown as ComponentFactory);
    sdk.components.register(horizonSky as unknown as ComponentFactory);
    sdk.components.register(horizonStar as unknown as ComponentFactory);
    sdk.components.register(horizonDust as unknown as ComponentFactory);
    sdk.components.register(horizonRocks as unknown as ComponentFactory);
  },
});
