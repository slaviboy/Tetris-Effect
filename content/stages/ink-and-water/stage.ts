import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { inkCranes } from './cranes';
import { inkFigures } from './figures';
import { inkMountains } from './mountains';
import { inkPaper } from './paper';
import { inkPlumes } from './plumes';
import { inkWater } from './water';

/**
 * Ink and Water: a landscape painted while you play, in level dots of ink. It begins the run as a
 * rubbing, pale marks on black stone, and a wet front turns it from the outer edges inwards into a
 * painting, dark ink on warm paper; behind the board a deep wash stays, so the blocks always stand
 * on the dark. Mountains in the old Mi manner stand in a lake into which drops of ink fall and
 * unfold. Everything goes through the public SDK; sheet.ts holds what the layers share.
 * `inkFigures` is not in the manifest yet: it paints the models still to come (slots.json) in the
 * same ink.
 */
export default defineStage({
  sdkVersion: '1.10.0',
  register(sdk) {
    sdk.components.register(inkPaper as unknown as ComponentFactory);
    sdk.components.register(inkMountains as unknown as ComponentFactory);
    sdk.components.register(inkWater as unknown as ComponentFactory);
    sdk.components.register(inkPlumes as unknown as ComponentFactory);
    sdk.components.register(inkCranes as unknown as ComponentFactory);
    sdk.components.register(inkFigures as unknown as ComponentFactory);
  },
});
