import { codeRecipe, codeSeed, dailyRecipe, dailySeed } from '../game/modes/deal';
import { makeMode } from '../game/modes/made';
import type { ModeDefinition } from '../game/modes/modes';
import { goalWords, recipeName, type Recipe } from '../game/modes/recipe';
import { MOD_CATALOG } from '../game/mods/catalog';
import { hashString, Rng } from '../game/random/rng';
import { availableStages } from '../stages/registry';

/**
 * The challenge of the day and random ones, as modes. The text of a challenge says everything about
 * it: the day ("2026-12-27") or the code ("K7QDM") is the variant id, and the rules, the pieces and
 * the world all follow from it.
 */

// ------------------------------------------------------------------ days

const DAY_MS = 86_400_000;

/** The day of a moment, by the player's own calendar. */
export function dayOf(moment: Date): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${moment.getFullYear()}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}`;
}

export const today = (): string => dayOf(new Date());

const readDay = (day: string): Date => new Date(`${day}T00:00:00Z`);

export const isDay = (text: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(readDay(text).getTime());

export const addDays = (day: string, by: number): string => new Date(readDay(day).getTime() + by * DAY_MS).toISOString().slice(0, 10);

/** "27 December", and with the day of the week "Sunday 27 December". */
export function dayWords(day: string, weekday = false): string {
  return readDay(day).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', ...(weekday ? { weekday: 'long' } : {}) });
}

/** The week of a day, from Monday to Sunday. */
export function weekOf(day: string): readonly string[] {
  const monday = addDays(day, -((readDay(day).getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

// ------------------------------------------------------------------ the modes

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
