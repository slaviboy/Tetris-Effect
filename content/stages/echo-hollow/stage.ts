import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { echoBats } from './bats';
import { echoFigures } from './figures';
import { echoLake } from './lake';
import { echoMist } from './mist';
import { echoCave } from './rock';
import { echoGlowworms } from './worms';

/**
 * Echo Hollow: a cavern in complete darkness, seen only by its echoes. The rock is a distance field
 * (field.ts) surveyed in points from where the player sits (scan.ts); every sound sends a pulse
 * through it (echo.ts) and the points answer in the order the sound reaches them (rock.ts). Water
 * drips on the lake (drips.ts, lake.ts), mist lies over it (mist.ts), glow-worms settle the roof as
 * the run goes on (colony.ts, worms.ts), and bats cross and, after a QUAD, pour out of a gallery
 * (flight.ts, bats.ts). Models that come later take their places in it, lit by the same echoes,
 * through figures.ts.
 */
export default defineStage({
  sdkVersion: '1.10.0',
  register(sdk) {
    for (const layer of [echoCave, echoLake, echoMist, echoGlowworms, echoBats, echoFigures]) sdk.components.register(layer as unknown as ComponentFactory);
  },
});
