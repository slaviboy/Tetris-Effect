import { recipeDifficulty, recipeName, recipeRules, recipeTagline, recipeText, type Recipe } from './recipe';
import type { MadeModeId, ModeDefinition, ModeLook } from './types';

export interface MadeWords {
  readonly name?: string;
  readonly tagline?: string;
  /** What its one variant is called; the tagline, if it has no name of its own. */
  readonly label?: string;
  readonly description?: string;
  readonly tips?: readonly string[];
}

/** Minutes a game without a set length takes, by its difficulty: hard ones are over sooner. */
const MINUTES = [[6, 20], [5, 15], [4, 10], [3, 8], [2, 6]] as const;

function minutes(r: Recipe, difficulty: number): readonly [number, number] | null {
  if (r.goal === 'clock') return [r.seconds / 60, (r.seconds / 60) * 3];
  if (r.safe) return null;
  return MINUTES[difficulty - 1] ?? null;
}

/** A mode out of a recipe, the way the rest of the game knows modes. It has one variant and nothing to set. */
export function makeMode(id: MadeModeId, variantId: string, recipe: Recipe, words: MadeWords = {}, look: ModeLook = {}, seed?: number): ModeDefinition {
  const difficulty = recipeDifficulty(recipe);
  const tagline = words.tagline ?? recipeTagline(recipe);
  return {
    id,
    name: words.name || recipeName(recipe),
    tagline,
    description: words.description ?? recipeText(recipe),
    metric: 'score',
    lowerIsBetter: false,
    variants: [{ id: variantId, label: words.label ?? tagline, description: '', rules: recipeRules(recipe) }],
    defaultVariant: variantId,
    stageSelectable: true,
    showTimer: true,
    baseRules: {},
    category: null,
    difficulty,
    minutes: minutes(recipe, difficulty),
    options: [],
    tips: words.tips ?? [],
    look,
    recipe,
    ...(seed === undefined ? {} : { seed }),
  };
}
