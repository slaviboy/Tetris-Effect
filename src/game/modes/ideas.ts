import { codeRecipe, newCode } from './deal';
import { makeMode } from './made';
import { cleanRecipe, PLAIN_RECIPE, type Recipe } from './recipe';
import type { ModeDefinition } from './types';

export interface Idea {
  readonly name: string;
  readonly recipe: Recipe;
  /** The same as a mode, to look at. */
  readonly mode: ModeDefinition;
}

const from = (name: string, recipe: Recipe): Idea => ({ name, recipe, mode: makeMode('custom', name, recipe, { name }) });

const idea = (name: string, mods: Recipe['mods'], rest: Partial<Recipe> = {}): Idea => from(name, cleanRecipe({ ...PLAIN_RECIPE, ...rest, mods }));

/** Mixtures to begin a mode of one's own with. */
export const IDEAS: readonly [Idea, ...Idea[]] = [
  idea('Jelly + Upside down', [{ id: 'jelly', strength: 0 }, { id: 'upsideDown', strength: 0 }], { lines: 60 }),
  idea('Mirror + Gravity flip', [{ id: 'mirror', strength: 1 }, { id: 'gravityFlip', strength: 1 }], { lines: 60 }),
  idea('Bombs + Survival', [{ id: 'bombs', strength: 1 }, { id: 'garbage', strength: 1 }, { id: 'speedUp', strength: 1 }], { goal: 'none' }),
  idea('Invisible + Master', [{ id: 'invisible', strength: 1 }], { goal: 'none', fall: 'instant' }),
  idea('Giant + Countdown', [{ id: 'size', strength: 0 }, { id: 'clockBlocks', strength: 0 }], { width: 14, height: 24 }),
];

/** One that nobody thought of. */
export const surprise = (): Idea => from('Surprise me', codeRecipe(newCode()));
