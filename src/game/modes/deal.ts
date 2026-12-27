import { ABILITY_IDS } from '../mods/abilities';
import { MOD_CATALOG } from '../mods/catalog';
import type { ModId } from '../mods/config';
import { hashString, Rng } from '../random/rng';
import { cleanRecipe, PLAIN_RECIPE, recipeDifficulty, type Recipe } from './recipe';

/**
 * Challenges nobody wrote: a text (a day, a code) is dealt a recipe, and the pieces that come with
 * it. The same text always gives the same challenge, on every machine and in years to come. So
 * nothing in here may change once it is played: score tables and shared codes go by the text alone
 * (`deal.test.ts` holds it to that). New modifiers get a new deal beside this one.
 */

export type Difficulty = 1 | 2 | 3 | 4 | 5;

/** What can come up, with how often it does against the others. */
const POOL: readonly (readonly [ModId, number])[] = [
  ['upsideDown', 3], ['mirror', 3], ['gravityFlip', 3], ['rotating', 2], ['quake', 3],
  ['jelly', 4], ['bombs', 4], ['garbage', 4], ['infection', 3], ['targets', 3], ['chainReaction', 3], ['unstable', 3], ['sticky', 3],
  ['size', 2], ['slippery', 3], ['floating', 2], ['randomizer', 2], ['reverseQueue', 2], ['doubleTrouble', 2],
  ['invisible', 4], ['darkness', 3], ['hideNext', 1], ['noGhost', 1],
  ['mystery', 3], ['speedBurst', 3], ['speedUp', 2], ['clockBlocks', 3],
];

/** Of each of these only one at a time: together they would be a muddle, or no fun. */
const ONE_OF: readonly (readonly ModId[])[] = [
  // something to aim for
  ['infection', 'targets', 'clockBlocks'],
  // the well turns over
  ['upsideDown', 'gravityFlip', 'rotating'],
  // it cannot be seen well
  ['invisible', 'darkness', 'rotating', 'mystery'],
  // a stack nobody sees has to stand still
  ['invisible', 'jelly'], ['invisible', 'sticky'], ['invisible', 'unstable'], ['invisible', 'quake'], ['invisible', 'gravityFlip'], ['invisible', 'garbage'], ['invisible', 'infection'], ['invisible', 'chainReaction'], ['invisible', 'size'],
  // how blocks hang together
  ['jelly', 'sticky', 'size'],
  // they all need room
  ['size', 'doubleTrouble', 'slippery', 'garbage'],
  // slow or fast
  ['floating', 'speedBurst'], ['floating', 'speedUp'], ['floating', 'clockBlocks'],
  // whose piece is it
  ['mystery', 'randomizer', 'doubleTrouble'],
];

/** What only adds to something else, and is no challenge by itself. */
const ASIDE: readonly ModId[] = ['hideNext', 'noGhost', 'speedUp', 'floating', 'reverseQueue'];

const together = (a: ModId, b: ModId): boolean => !ONE_OF.some((set) => set.includes(a) && set.includes(b));

/** Wells other than the usual one. */
const WELLS = [[8, 20], [9, 20], [12, 20], [12, 24], [10, 16], [7, 20]] as const;
/** The level a challenge begins with, from and to, by how hard it is to be. */
const LEVELS = [[1, 1], [1, 3], [2, 5], [3, 7], [5, 9]] as const;
/** So many deals are looked at to find one that is as hard as it should be. */
const DEALS = 40;

function pickMod(rng: Rng, taken: readonly ModId[]): ModId | null {
  const left = POOL.filter(([id]) => taken.every((t) => t !== id && together(t, id)));
  let at = rng.nextInt(left.reduce((sum, [, weight]) => sum + weight, 0));
  for (const [id, weight] of left) {
    if (at < weight) return id;
    at -= weight;
  }
  return null;
}

function dealOnce(rng: Rng, wanted: Difficulty, lead: ModId | null): Recipe {
  const pick = <T>(list: readonly T[]): T => list[rng.nextInt(list.length)] as T;
  const oneIn = (n: number): boolean => rng.nextInt(n) === 0;
  const between = ([from, to]: readonly [number, number]): number => from + rng.nextInt(to - from + 1);

  const ids: ModId[] = lead ? [lead] : [];
  const count = wanted === 1 ? pick([1, 2, 2]) : wanted === 5 ? pick([2, 3, 3]) : pick([2, 2, 3]);
  // A clock that gives time back would run for ever if it did not get faster all the while.
  const clock = (): void => void (ids.includes('clockBlocks') && !ids.includes('speedUp') && ids.push('speedUp'));
  clock();
  while (ids.length < count) {
    const id = pickMod(rng, ids);
    if (!id) break;
    ids.push(id);
    clock();
  }
  const mods = ids.map((id) => {
    // A goal of its own: ten waves, twelve rounds.
    if (id === 'infection' || id === 'targets') return { id, strength: 1 };
    const strengths = MOD_CATALOG.find((m) => m.id === id)?.strengths.length ?? 1;
    return { id, strength: rng.nextInt(wanted <= 2 ? Math.min(2, strengths) : strengths) };
  });

  const has = (id: ModId): boolean => ids.includes(id);
  const giant = has('size');
  const [width, height] = giant ? pick([[12, 22], [14, 24]] as const) : has('doubleTrouble') ? pick([[10, 20], [12, 20]] as const) : oneIn(4) ? pick(WELLS) : [10, 20];
  const goal = has('infection') || has('targets') ? 'none' : has('clockBlocks') ? 'clock' : pick(['lines', 'lines', 'lines', 'time', 'time'] as const);
  return cleanRecipe({
    ...PLAIN_RECIPE,
    mods,
    goal,
    lines: giant ? pick([20, 30]) : pick([30, 40, 40, 50, 60]),
    minutes: pick([3, 3, 4, 5]),
    seconds: pick([75, 90, 120]),
    width,
    height,
    level: between(LEVELS[wanted - 1] as readonly [number, number]),
    rise: goal === 'clock' ? 'never' : 'normal',
    // Not for a day: that one is for everybody.
    fall: wanted === 5 && lead === null && oneIn(4) ? 'instant' : 'level',
    hold: !oneIn(8),
    order: oneIn(8) ? 'chance' : 'fair',
    abilities: oneIn(3) ? [pick(ABILITY_IDS), pick(ABILITY_IDS)] : [],
  });
}

/** The recipe a text is dealt, about `lead` if there is one: of several the first that is as hard as it should be, or the nearest to it. */
export function dealRecipe(text: string, wanted: Difficulty, lead: ModId | null = null): Recipe {
  const rng = new Rng(hashString(text));
  let best = dealOnce(rng, wanted, lead);
  let off = Math.abs(recipeDifficulty(best) - wanted);
  for (let i = 1; i < DEALS && off > 0; i++) {
    const next = dealOnce(rng, wanted, lead);
    const nextOff = Math.abs(recipeDifficulty(next) - wanted);
    if (nextOff < off) [best, off] = [next, nextOff];
  }
  return best;
}

/** The pieces of a challenge: everyone who plays it gets the same ones. */
export const dealSeed = (text: string): number => hashString(`pieces of ${text}`);

// ------------------------------------------------------------------ the challenge of a day

/** The week climbs from light on Monday to expert on Sunday. By the day of the week, Sunday first as calendars count. */
const WEEK: readonly Difficulty[] = [5, 2, 2, 3, 3, 3, 4];

/** What a day is about goes round like a shuffled deck: everything has had its day before anything comes again. */
function leadOf(dayNumber: number): ModId {
  const deck = POOL.map(([id]) => id).filter((id) => !ASIDE.includes(id));
  const rng = new Rng(hashString(`deck ${Math.floor(dayNumber / deck.length)}`));
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    [deck[i], deck[j]] = [deck[j] as ModId, deck[i] as ModId];
  }
  return deck[dayNumber % deck.length] as ModId;
}

/** What a day, "2026-12-27", is dealt. */
export function dailyRecipe(day: string): Recipe {
  const [year = 2026, month = 1, date = 1] = day.split('-').map(Number);
  const at = Date.UTC(year, month - 1, date);
  return dealRecipe(`daily ${day}`, WEEK[new Date(at).getUTCDay()] ?? 3, leadOf(Math.floor(at / 86_400_000)));
}

export const dailySeed = (day: string): number => dealSeed(`daily ${day}`);

// ------------------------------------------------------------------ a challenge by its code

/** No vowels, so that no code is a word, and nothing that looks like something else. */
const LETTERS = '23456789BCDFGHJKLMNPQRSTVWXZ';
const CODE_LENGTH = 5;

/** The code in what somebody typed: capitals, without what cannot be in one; empty when it is not a whole one. */
export function readCode(text: string): string {
  const letters = [...text.toUpperCase()].filter((ch) => LETTERS.includes(ch)).join('');
  return letters.length === CODE_LENGTH ? letters : '';
}

export function codeRecipe(code: string): Recipe {
  return dealRecipe(`code ${code}`, ((hashString(`how hard is ${code}`) % 5) + 1) as Difficulty);
}

export const codeSeed = (code: string): number => dealSeed(`code ${code}`);

/** A new code, of a challenge that is as hard as asked for (0: anything). `random` gives numbers from 0 up to 1. */
export function newCode(wanted: Difficulty | 0 = 0, random: () => number = Math.random): string {
  for (let i = 0; ; i++) {
    const code = Array.from({ length: CODE_LENGTH }, () => LETTERS[Math.floor(random() * LETTERS.length)] ?? LETTERS[0]).join('');
    if (wanted === 0 || i > 500 || recipeDifficulty(codeRecipe(code)) === wanted) return code;
  }
}
