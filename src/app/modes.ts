import { makeMode } from '../game/modes/made';
import { newCode, type Difficulty } from '../game/modes/deal';
import { cleanVariantId, getMode, isMade, variantLabel, type ModeDefinition, type ModeId } from '../game/modes/modes';
import { PLAIN_RECIPE } from '../game/modes/recipe';
import type { Settings } from '../settings/schema';
import { getSettings, updateSection } from '../settings/store';
import { isDay, today } from '../progress/days';
import { dailyMode, randomMode } from './challenges';
import { chooseOwn, chosenOwn, findOwn, ownDefinition, ownIdOf, ownVariant } from './ownModes';

/** What stands in for a mode of the player's own that is there no more, where old runs still name it. */
const GONE = makeMode('custom', '', PLAIN_RECIPE, { name: 'A mode of your own', tagline: 'It has been deleted', description: 'It has been deleted.' });

/** The random challenge of someone who never asked for one. */
const FIRST_CODE = '7JMKT';

/** The mode of a game: one of the list, or one that was made on the spot and is named by its variant id. */
export function modeOf(modeId: ModeId, variantId: string, settings: Pick<Settings, 'creator'> = getSettings()): ModeDefinition {
  switch (modeId) {
    case 'custom': {
      const own = findOwn(settings, variantId);
      return own ? ownDefinition(own) : GONE;
    }
    case 'daily':
      return dailyMode(isDay(variantId) ? variantId : today());
    case 'random':
      return randomMode(variantId || FIRST_CODE);
    default:
      return getMode(modeId);
  }
}

/** What a mode is set to now: the variant its next game is played in. */
export function variantNow(settings: Pick<Settings, 'creator' | 'setup'>, modeId: ModeId): string {
  const chosen = settings.setup.variants[modeId];
  switch (modeId) {
    case 'custom': {
      const own = chosenOwn(settings);
      return own ? ownVariant(own) : '';
    }
    case 'daily':
      return chosen && isDay(chosen) && chosen <= today() ? chosen : today();
    case 'random':
      return chosen || FIRST_CODE;
    default:
      return cleanVariantId(getMode(modeId), chosen);
  }
}

/** Whether a run was played by rules its mode has no more: one of the player's own that they changed, or Triangles on its first day. */
export function isEarlier(mode: ModeDefinition, variantId: string): boolean {
  return isMade(mode.id) ? variantId !== mode.defaultVariant : mode.variants.every((v) => v.id !== variantId.split(/[@+]/)[0]);
}

/** What the rules of a run are called: its variant, or that they were others. */
export function rulesLabel(mode: ModeDefinition, variantId: string): string {
  return isEarlier(mode, variantId) ? 'Earlier rules' : variantLabel(mode, variantId);
}

/** A mode as it is set now. */
export function modeNow(settings: Pick<Settings, 'creator' | 'setup'>, modeId: ModeId): ModeDefinition {
  return modeOf(modeId, variantNow(settings, modeId), settings);
}

/** Makes a mode the one that is chosen for play; for one made on the spot that is this very one. */
export function chooseMode(mode: ModeDefinition): void {
  if (mode.id === 'custom') chooseOwn(ownIdOf(mode.defaultVariant));
  else if (isMade(mode.id)) updateSection('setup', { variants: { ...getSettings().setup.variants, [mode.id]: mode.defaultVariant } });
  updateSection('setup', { lastMode: mode.id });
}

/** Deals another random challenge, as hard as the player likes them, and makes it the one that is chosen. */
export function dealAnother(): void {
  chooseMode(randomMode(newCode(Number(getSettings().setup.dealHard) as Difficulty | 0)));
}
