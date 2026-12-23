import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { monsoonFireflies } from './fireflies';
import { monsoonGlints } from './glints';
import { monsoonLand } from './land';
import { monsoonLanterns } from './lanterns';
import { monsoonMist } from './mist';
import { monsoonRain } from './rain';
import { monsoonRice } from './rice';
import { monsoonSky } from './sky';
import { monsoonSpill } from './spill';
import { monsoonWeather } from './weather';

/** Monsoon Terraces: its own sky, land, weather and everything that lives by them. See the head of each module. */
export default defineStage({
  sdkVersion: '1.10.0',
  register(sdk) {
    for (const c of [monsoonSky, monsoonLand, monsoonWeather, monsoonRice, monsoonMist, monsoonGlints, monsoonSpill, monsoonRain, monsoonLanterns, monsoonFireflies]) sdk.components.register(c as unknown as ComponentFactory);
  },
});
