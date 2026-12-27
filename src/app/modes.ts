import { makeMode } from '../game/modes/made';
import { cleanVariantId, getMode, isMade, variantLabel, type ModeDefinition, type ModeId } from '../game/modes/modes';
import { PLAIN_RECIPE } from '../game/modes/recipe';
import type { Settings } from '../settings/schema';
import { getSettings, updateSection } from '../settings/store';
import { chooseOwn, chosenOwn, findOwn, ownDefinition, ownIdOf, ownVariant } from './ownModes';

/** What stands in for a mode of the player's own that is there no more, where old runs still name it. */
const GONE = makeMode('custom', '', PLAIN_RECIPE, { name: 'A mode of your own', tagline: 'It has been deleted', description: 'It has been deleted.' });

/** The mode of a game: one of the list, or one that was made on the spot and is named by its variant id. */
export function modeOf(modeId: ModeId, variantId: string, settings: Pick<Settings, 'creator'> = getSettings()): ModeDefinition {
  if (modeId !== 'custom') return getMode(modeId);
  const own = findOwn(settings, variantId);
  return own ? ownDefinition(own) : GONE;
}

/** What a mode is set to now: the variant its next game is played in. */
export function variantNow(settings: Pick<Settings, 'creator' | 'setup'>, modeId: ModeId): string {
  if (modeId !== 'custom') return cleanVariantId(getMode(modeId), settings.setup.variants[modeId]);
  const own = chosenOwn(settings);
  return own ? ownVariant(own) : '';
}

/** What the rules of a run are called: its variant; for a mode of the player's own that has other rules by now, that they were others. */
export function rulesLabel(mode: ModeDefinition, variantId: string): string {
  return isMade(mode.id) && variantId !== mode.defaultVariant ? 'Earlier rules' : variantLabel(mode, variantId);
}

/** A mode as it is set now. */
export function modeNow(settings: Pick<Settings, 'creator' | 'setup'>, modeId: ModeId): ModeDefinition {
  return modeOf(modeId, variantNow(settings, modeId), settings);
}

/** Makes a mode the one that is chosen for play. */
export function chooseMode(mode: ModeDefinition): void {
  if (mode.id === 'custom') chooseOwn(ownIdOf(mode.defaultVariant));
  updateSection('setup', { lastMode: mode.id });
}
