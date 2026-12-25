import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { expressLayer } from './express';
import { forestLayer } from './forest';
import { housesLayer } from './houses';
import { journeyLayer } from './journeyLayer';
import { landLayer } from './land';
import { lighthouseLayer } from './lighthouse';
import { lightsLayer } from './lights';
import { sceneryLayer } from './scenery';
import { skyLayer } from './sky';
import { snowLayer } from './snow';
import { tracksideLayer } from './trackside';
import { tunnelLayer } from './tunnel';

/**
 * Night Train: a country under snow, seen from the window of a sleeper train. All of it moves on one
 * clock (journey.ts) through one landscape (country.ts); every layer here draws its own part of
 * that, either as solid things or, when the player asks for them, in points of light.
 */
export default defineStage({
  sdkVersion: '1.11.0',
  register(sdk) {
    for (const layer of [journeyLayer, skyLayer, landLayer, lightsLayer, housesLayer, forestLayer, tracksideLayer, snowLayer, expressLayer, lighthouseLayer, tunnelLayer, sceneryLayer]) {
      sdk.components.register(layer as unknown as ComponentFactory);
    }
  },
});
