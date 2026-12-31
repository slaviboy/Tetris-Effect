import { defineStage, type ComponentFactory } from '@game/sdk';
import { dustLayer } from './dust';
import { glassBeads, moonDust } from './effects';
import { heavenLayer } from './heaven';
import { landLayer } from './land';
import { daysLayer } from './state';

/**
 * Earthlight: two kilometres over the floor of Amundsen, a crater near the south pole of the Moon, for nine days from
 * 25 June 2025 on. The Earth stands full over the northern rim and lights it blue; then the sun comes round behind the
 * viewer. The land is the real one, out of NASA's maps of heights (`scripts/build-moon.ts`).
 */
export default defineStage({
  sdkVersion: '1.17.0',
  register(sdk) {
    for (const layer of [daysLayer, heavenLayer, landLayer, dustLayer]) sdk.components.register(layer as unknown as ComponentFactory);
    sdk.lineClearEffects.register(glassBeads);
    sdk.transitions.register(moonDust);
  },
});
