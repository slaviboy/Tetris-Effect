import { codeRecipe, codeSeed, dailyRecipe, dailySeed } from '../game/modes/deal';
import { makeMode } from '../game/modes/made';
import type { ModeDefinition } from '../game/modes/modes';
import { goalWords, recipeName, type Recipe } from '../game/modes/recipe';
import { MOD_CATALOG } from '../game/mods/catalog';
import { hashString, Rng } from '../game/random/rng';
import { dayWords } from '../progress/days';
import { availableStages } from '../stages/registry';

/**
 * The challenge of the day and random ones, as modes. The text of a challenge says everything about
 * it: the day ("2026-12-27") or the code ("K7QDM") is the variant id, and the rules, the pieces and
 * the world all follow from it.
 */

/** The world a challenge is played in. A world that is added one day only takes over the few that draw it. */
function worldOf(text: string): string | undefined {
  let best: string | undefined;
  let most = -1;
  for (const { id } of availableStages()) {
    const drawn = new Rng(hashString(`${text} in ${id}`)).nextUint32();
    if (drawn > most) [best, most] = [id, drawn];
  }
  return best;
}

function dealt(id: 'daily' | 'random', text: string, recipe: Recipe, seed: number, words: { readonly name: string; readonly label: string }): ModeDefinition {
  const stage = worldOf(`${id} ${text}`);
  const tips = recipe.mods.flatMap(({ id: mod }) => {
    const info = MOD_CATALOG.find((m) => m.id === mod);
    return info ? [`${info.name}: ${info.text}`] : [];
  });
  return makeMode(id, text, recipe, { ...words, tagline: `${recipeName(recipe)}, ${goalWords(recipe).toLowerCase()}`, tips }, stage ? { stage } : {}, seed);
}

const made = new Map<string, ModeDefinition>();

function once(key: string, make: () => ModeDefinition): ModeDefinition {
  const mode = made.get(key) ?? make();
  made.set(key, mode);
  return mode;
}

export function dailyMode(day: string): ModeDefinition {
  return once(day, () => dealt('daily', day, dailyRecipe(day), dailySeed(day), { name: 'Daily challenge', label: dayWords(day) }));
}

export function randomMode(code: string): ModeDefinition {
  return once(code, () => dealt('random', code, codeRecipe(code), codeSeed(code), { name: 'Random challenge', label: `Code ${code}` }));
}
