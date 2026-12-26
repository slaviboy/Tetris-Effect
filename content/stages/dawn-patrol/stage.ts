import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { airLayer } from './air';
import { balloonLayer } from './balloons';
import { bosqueLayer } from './bosque';
import { dropletLayer } from './droplets';
import { lighterThanAir } from './effects';
import { mistLayer } from './mist';
import { mountainLayer } from './mountains';
import { skyLayer } from './sky';

/**
 * Dawn Patrol: the valley of the Rio Grande by Albuquerque at the end of October, in the dark hour before
 * sunrise. Mist fills it, and golden cottonwoods look out of the mist; behind them lie the lights of the
 * city, and the Sandia Mountains. A balloon is seen when its burner fires, and then it is a lantern as tall
 * as a house; when the sun comes up over the hills there is a whole field of them in the air.
 *
 * The first balloons that take off before sunrise, to show the others how the wind blows, have been called
 * the Dawn Patrol there since 1978.
 */
export default defineStage({
  sdkVersion: '1.16.0',
  register(sdk) {
    for (const layer of [airLayer, skyLayer, mountainLayer, balloonLayer, mistLayer, bosqueLayer, dropletLayer]) sdk.components.register(layer as unknown as ComponentFactory);
    sdk.lineClearEffects.register(lighterThanAir);
  },
});
