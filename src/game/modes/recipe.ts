import { ABILITY_IDS, ABILITY_SLOTS, type AbilityId } from '../mods/abilities';
import { ABILITY_INFO, MOD_CATALOG, type ModInfo } from '../mods/catalog';
import { ROOM, type ModId, type ModSpec } from '../mods/config';
import { PIECE_TYPES, type PieceType } from '../pieces/pieces';
import { TWENTY_G, type GoalRule, type GravityRule, type RuleConfig } from '../rules/rules';
import { MASTER_LOCK_CURVE } from './classicModes';

/**
 * A mode written down as choices: what happens in it, how big the well is, how fast it goes and when
 * it ends. The modes players make for themselves are recipes, and so are the challenge of the day and
 * a random one. Plain data; `recipeRules` turns it into the rules the engine plays by.
 */
export interface Recipe {
  /** Modifiers of the catalogue, each with one of its strengths, in the catalogue's order. */
  readonly mods: readonly RecipeMod[];
  /** So many of them act at a time and take turns; 0: all of them, all the time. */
  readonly atOnce: number;
  /** Whose left is left when the well is turned over or mirrored. */
  readonly controls: 'screen' | 'board';
  readonly goal: RecipeGoal;
  /** The numbers of the goals; only those of the chosen one count. */
  readonly lines: number;
  readonly minutes: number;
  readonly seconds: number;
  /** A full well is emptied, and the game goes on. */
  readonly safe: boolean;
  readonly width: number;
  readonly height: number;
  readonly level: number;
  readonly rise: 'never' | 'slow' | 'normal' | 'fast';
  /** Pieces fall as the level says, not by themselves, or are down at once. */
  readonly fall: 'level' | 'still' | 'instant';
  /** How long a piece on the ground can still be moved. */
  readonly settle: 'short' | 'normal' | 'long';
  readonly hold: boolean;
  /** Which pieces come, and whether each comes once in a round of all of them. */
  readonly pieces: readonly PieceType[];
  readonly order: 'fair' | 'chance';
  readonly abilities: readonly AbilityId[];
}

export interface RecipeMod {
  readonly id: ModId;
  /** Which of its strengths in the catalogue. */
  readonly strength: number;
}

export type RecipeGoal = 'none' | 'lines' | 'time' | 'clock';

export const RECIPE_LIMITS = {
  width: { min: 4, max: 16, step: 1 },
  height: { min: 8, max: 28, step: 1 },
  level: { min: 1, max: 20, step: 1 },
  lines: { min: 10, max: 300, step: 10 },
  minutes: { min: 1, max: 20, step: 1 },
  seconds: { min: 30, max: 300, step: 15 },
} as const;

/** The plain rules: what a new mode begins with. */
export const PLAIN_RECIPE: Recipe = {
  mods: [],
  atOnce: 0,
  controls: 'screen',
  goal: 'lines',
  lines: 100,
  minutes: 3,
  seconds: 90,
  safe: false,
  width: 10,
  height: 20,
  level: 1,
  rise: 'normal',
  fall: 'level',
  settle: 'normal',
  hold: true,
  pieces: PIECE_TYPES,
  order: 'fair',
  abilities: [],
};

const infoOf = (id: ModId): ModInfo | undefined => MOD_CATALOG.find((m) => m.id === id);

/** Modifiers that are the point of a game or part of its clock: they never take turns with others. */
const ALWAYS: ReadonlySet<ModId> = new Set(['infection', 'targets', 'mystery', 'speedUp', 'clockBlocks']);

/** The modifiers of a recipe that can take turns. */
export function takingTurns(recipe: Pick<Recipe, 'mods'>): readonly RecipeMod[] {
  return recipe.mods.filter((m) => !ALWAYS.has(m.id));
}

export const hasMod = (recipe: Pick<Recipe, 'mods'>, id: ModId): boolean => recipe.mods.some((m) => m.id === id);

/** The well turns over or is mirrored, so that the keys may turn along. */
export function turnsKeys(recipe: Pick<Recipe, 'mods'>): boolean {
  return (['upsideDown', 'mirror', 'gravityFlip', 'rotating', 'mystery'] as const).some((id) => hasMod(recipe, id));
}

/** The narrowest well there is room in, and the steps its width goes in: giants need an even number of columns. */
export function widthLimits(recipe: Pick<Recipe, 'mods'>): { readonly min: number; readonly max: number; readonly step: number } {
  const giant = hasMod(recipe, 'size');
  const twins = hasMod(recipe, 'doubleTrouble');
  const { max } = RECIPE_LIMITS.width;
  return { min: giant && twins ? max : giant ? ROOM.giant.width : twins ? ROOM.twins.width : RECIPE_LIMITS.width.min, max, step: giant ? 2 : 1 };
}

/** The lowest well there is room in. */
export function heightLimits(recipe: Pick<Recipe, 'mods'>): { readonly min: number; readonly max: number; readonly step: number } {
  return { ...RECIPE_LIMITS.height, min: hasMod(recipe, 'size') ? ROOM.giant.height : RECIPE_LIMITS.height.min };
}

const within = (v: number, { min, max, step }: { readonly min: number; readonly max: number; readonly step: number }): number =>
  Math.min(max, Math.max(min, min + Math.round((v - min) / step) * step));

/** A recipe in which everything fits together, from any that has the right shape (an older save, a change in the creator). */
export function cleanRecipe(r: Recipe): Recipe {
  const mods: RecipeMod[] = [];
  for (const info of MOD_CATALOG) {
    const wanted = r.mods.find((m) => m.id === info.id);
    if (!wanted || mods.some((m) => info.not?.includes(m.id) || infoOf(m.id)?.not?.includes(info.id))) continue;
    mods.push({ id: info.id, strength: Math.min(info.strengths.length - 1, Math.max(0, Math.round(wanted.strength))) });
  }
  const own = { mods };
  const turns = takingTurns(own).length;
  const pieces = PIECE_TYPES.filter((t) => r.pieces.includes(t));
  return {
    ...r,
    mods,
    atOnce: r.atOnce > 0 && r.atOnce < turns ? Math.round(r.atOnce) : 0,
    // Blocks that give time back need a clock that runs out.
    goal: hasMod(own, 'clockBlocks') ? 'clock' : r.goal,
    lines: within(r.lines, RECIPE_LIMITS.lines),
    minutes: within(r.minutes, RECIPE_LIMITS.minutes),
    seconds: within(r.seconds, RECIPE_LIMITS.seconds),
    width: within(r.width, widthLimits(own)),
    height: within(r.height, heightLimits(own)),
    level: within(r.level, RECIPE_LIMITS.level),
    // Two pieces at once are steered with the Hold key.
    hold: r.hold || hasMod(own, 'doubleTrouble'),
    pieces: pieces.length > 0 ? pieces : PIECE_TYPES,
    abilities: ABILITY_IDS.filter((a) => r.abilities.includes(a)).slice(0, ABILITY_SLOTS),
  };
}

/** The next step of a modifier: from out over each of its strengths and out again. */
export function stepMod(mods: Recipe['mods'], id: ModId): Recipe['mods'] {
  const now = mods.find((m) => m.id === id);
  if (!now) return [...mods, { id, strength: 0 }];
  const more = now.strength + 1 < (infoOf(id)?.strengths.length ?? 1);
  return more ? mods.map((m) => (m === now ? { id, strength: m.strength + 1 } : m)) : mods.filter((m) => m !== now);
}

export function specOf(mod: RecipeMod): ModSpec {
  const info = infoOf(mod.id);
  return info?.strengths[mod.strength]?.spec ?? info?.strengths[info.standard]?.spec ?? ({ id: mod.id } as ModSpec);
}

/** Pieces from one level to the next; how many lines that is depends on the well and on the pieces. */
const PIECES_PER_LEVEL = { slow: 50, normal: 25, fast: 12.5 } as const;
const SETTLE_MS = { short: 250, normal: 500, long: 1300 } as const;
const NEVER = 1_000_000;

function goalOf(r: Recipe): GoalRule {
  if (r.goal === 'lines') return { kind: 'lines', lines: r.lines };
  if (r.goal === 'time') return { kind: 'time', ms: r.minutes * 60_000 };
  return { kind: 'none' };
}

function gravityOf(r: Recipe): GravityRule {
  if (r.fall === 'still') return { kind: 'fixed', gravity: 0 };
  return r.fall === 'instant' ? { kind: 'fixed', gravity: TWENTY_G } : { kind: 'guideline' };
}

/** The rules of a recipe. It has to be a clean one. */
export function recipeRules(r: Recipe): Partial<RuleConfig> {
  const list: ModSpec[] = r.mods.map(specOf);
  if (r.goal === 'clock') list.unshift({ id: 'clock', startMs: r.seconds * 1000, maxMs: Math.max(90, r.seconds * 1.5) * 1000, perLineMs: 1000 });
  const blocks = hasMod(r, 'size') && r.atOnce === 0 ? 16 : 4;
  const all = r.pieces.length === PIECE_TYPES.length;
  return {
    boardWidth: r.width,
    visibleRows: r.height,
    spawnRow: r.height,
    startLevel: r.level,
    linesPerLevel: r.rise === 'never' ? NEVER : Math.max(1, Math.round((PIECES_PER_LEVEL[r.rise] * blocks) / r.width)),
    gravity: gravityOf(r),
    lockDelayMs: SETTLE_MS[r.settle],
    // Pieces that are down at once get less and less time, as in Master.
    lockDelayCurve: r.fall === 'instant' && r.settle === 'normal' ? MASTER_LOCK_CURVE : [],
    lineClearDelayMs: r.fall === 'instant' ? 0 : 220,
    holdEnabled: r.hold,
    randomizer: all ? { kind: r.order === 'fair' ? 'bag7' : 'random' } : { kind: 'drill', pieces: r.pieces },
    topOut: r.safe ? 'clearBoard' : 'gameOver',
    goal: goalOf(r),
    mods: { list, controls: r.controls, abilities: r.abilities, atOnce: r.atOnce },
  };
}

/**
 * A short sign for the rules of a recipe: the same rules, the same sign. Score tables go by it, so
 * that runs under other rules never stand in one table. What is as in the plain rules is left out,
 * so a choice that is added to recipes one day changes none of the signs there are.
 */
export function recipeSign(r: Recipe): string {
  const said: Record<string, unknown> = { goal: r.goal };
  if (r.goal === 'lines') said.n = r.lines;
  else if (r.goal === 'time') said.n = r.minutes;
  else if (r.goal === 'clock') said.n = r.seconds;
  if (r.mods.length > 0) said.mods = r.mods.map((m) => [m.id, m.strength]);
  if (turnsKeys(r) && r.controls !== PLAIN_RECIPE.controls) said.controls = r.controls;
  for (const key of ['atOnce', 'safe', 'width', 'height', 'level', 'rise', 'fall', 'settle', 'hold', 'order'] as const) if (r[key] !== PLAIN_RECIPE[key]) said[key] = r[key];
  if (r.pieces.length < PIECE_TYPES.length) said.pieces = r.pieces;
  if (r.abilities.length > 0) said.abilities = r.abilities;
  let hash = 0x811c9dc5;
  for (const ch of JSON.stringify(said)) hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return hash.toString(36);
}

// ------------------------------------------------------------------ in words

const joined = (words: readonly string[], last = ' and '): string => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')}${last}${words[words.length - 1]}`);

/** What a mode is called until its maker gives it a name: "Jelly + Mirror". */
export function recipeName(r: Pick<Recipe, 'mods'>): string {
  const names = r.mods.map((m) => infoOf(m.id)?.name ?? m.id);
  if (names.length === 0) return 'My mode';
  return names.length > 3 ? `${names.slice(0, 2).join(' + ')} + ${names.length - 2} more` : names.join(' + ');
}

/** Modifiers that bring an end of their own at one of their strengths. */
const OWN_ENDS: Partial<Record<ModId, readonly [strength: number, words: string]>> = { infection: [1, 'Ten waves'], targets: [1, 'Twelve rounds'] };

/** How the game ends, in a few words. */
export function goalWords(r: Recipe): string {
  const own = r.mods.map((m) => (OWN_ENDS[m.id]?.[0] === m.strength ? OWN_ENDS[m.id]?.[1] : undefined)).find((words) => words);
  if (own && r.goal === 'none') return own;
  switch (r.goal) {
    case 'lines':
      return `${r.lines} lines`;
    case 'time':
      return r.minutes === 1 ? 'One minute' : `${r.minutes} minutes`;
    case 'clock':
      return `${r.seconds} seconds and what you win back`;
    default:
      return r.safe ? 'No end and no game over' : 'Endless';
  }
}

/** The line under the name: how it ends and what else is not as usual. */
export function recipeTagline(r: Recipe): string {
  const size = r.width !== PLAIN_RECIPE.width || r.height !== PLAIN_RECIPE.height ? [`${r.width} by ${r.height}`] : [];
  const pace = r.fall === 'instant' ? ['pieces down at once'] : r.fall === 'still' ? ['nothing falls by itself'] : r.level > 1 ? [`from level ${r.level}`] : [];
  return [goalWords(r), ...size, ...pace].join(', ');
}

/** What the mode is, in sentences. */
export function recipeText(r: Recipe): string {
  const said = r.mods.slice(0, 3).map((m) => infoOf(m.id)?.text ?? '');
  if (r.mods.length > 3) said.push(`And ${joined(r.mods.slice(3).map((m) => (infoOf(m.id)?.name ?? m.id).toLowerCase()))}.`);
  if (r.mods.length === 0) said.push('The plain rules, the way you set them.');
  return [...said, recipeConditions(r)].join(' ').trim();
}

/** What else is not as usual, beside the modifiers, in sentences; empty if nothing is. */
export function recipeConditions(r: Recipe): string {
  const said: string[] = [];
  if (r.atOnce > 0) said.push(r.atOnce === 1 ? 'One at a time, taking turns.' : `${r.atOnce === 2 ? 'Two' : r.atOnce} at a time, taking turns.`);
  if (r.pieces.length < PIECE_TYPES.length) said.push(`Only ${joined(r.pieces)} ${r.pieces.length === 1 ? 'comes' : 'come'}.`);
  if (r.order === 'chance') said.push('Which piece comes is pure chance.');
  if (!r.hold) said.push('There is no Hold.');
  if (r.abilities.length > 0) said.push(`Power-ups: ${joined(r.abilities.map((a) => ABILITY_INFO[a].name.toLowerCase()))}.`);
  if (r.safe && r.goal !== 'none') said.push('A full well is emptied and the game goes on.');
  return said.join(' ');
}

/** What each modifier adds to the difficulty at its middle strength. */
const WEIGHT: Partial<Record<ModId, number>> = {
  upsideDown: 0.8, mirror: 1.1, gravityFlip: 1.2, rotating: 0.9, quake: 1, jelly: -0.6, bombs: 0.2, garbage: 1.4, infection: 1.3,
  targets: 0.5, chainReaction: -0.4, unstable: 0.7, sticky: 0.4, size: 0.7, slippery: 0.7, floating: -0.6, randomizer: 1, reverseQueue: 0.6,
  doubleTrouble: 1.5, invisible: 2.3, darkness: 1.4, hideNext: 0.5, noGhost: 0.7, mystery: 1.5, speedBurst: 1, speedUp: 0.7, clockBlocks: 0,
};

/** How hard a recipe is, from 1 to 5: an estimate for the player, nothing the rules go by. */
export function recipeDifficulty(r: Recipe): 1 | 2 | 3 | 4 | 5 {
  let sum = 1.2;
  let mods = 0;
  for (const m of r.mods) {
    const strengths = infoOf(m.id)?.strengths.length ?? 1;
    // From mild to strong: three quarters to five quarters of the weight.
    mods += (WEIGHT[m.id] ?? 0.5) * (strengths > 1 ? 0.75 + (0.5 * m.strength) / (strengths - 1) : 1);
  }
  const turns = takingTurns(r).length;
  sum += r.atOnce > 0 && turns > 0 ? mods * Math.max(0.5, r.atOnce / turns) : mods;
  if (r.fall === 'instant') sum += 3;
  else if (r.fall === 'still') sum -= 1;
  else sum += (r.level - 1) * 0.16 + (r.rise === 'fast' ? 0.5 : r.rise === 'never' ? -0.3 : 0);
  if (r.settle === 'short') sum += 0.5;
  if (r.settle === 'long') sum -= 0.3;
  if (r.width < 8) sum += (8 - r.width) * 0.35;
  if (r.height < 16) sum += (16 - r.height) * 0.12;
  if (!r.hold) sum += 0.4;
  if (r.goal === 'clock') sum += 0.4;
  if (r.abilities.length > 0) sum -= 0.4;
  if (r.safe) sum = Math.min(sum - 1, 3);
  return Math.min(5, Math.max(1, Math.round(sum))) as 1 | 2 | 3 | 4 | 5;
}
