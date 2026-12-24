import { defineStage, type ComponentFactory } from '@prismfall/sdk';
import { inkCranes } from './cranes';
import { inkFigures } from './figures';
import { inkMountains } from './mountains';
import { inkPaper } from './paper';
import { inkPlumes } from './plumes';
import { inkWater } from './water';

/**
 * Ink and Water: a landscape painted on silk while you play. It begins the run at night, in silver
 * on indigo, and a wet front turns it from the outer edges inwards into ink on gold silk; then the
 * mineral colours are laid, azurite, malachite and ochre, and the moon's disc becomes a cinnabar sun.
 * Behind the board a pool of the night stays, so the blocks always stand on the dark. The mountains
 * are painted from real cliffs and stand in a lake into which drops of ink fall and unfold; moss
 * along their crests, the water that runs down them and the cranes are dots. Everything goes through
 * the public SDK; sheet.ts holds what the layers share. `inkFigures` is not in the manifest yet: it
 * paints the models still to come (slots.json) in the same ink.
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
