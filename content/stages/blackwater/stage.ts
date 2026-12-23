import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { baitBall } from './baitBall';
import { lanterns } from './lanterns';

export default defineStage({
  sdkVersion: '1.10.0',
  register(sdk) {
    sdk.components.register(lanterns as unknown as ComponentFactory);
    sdk.components.register(baitBall as unknown as ComponentFactory);
  },
});
