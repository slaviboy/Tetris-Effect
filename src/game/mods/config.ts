import type { AbilityId } from './abilities';

/**
 * Modifiers change the rules of a game. Each is a small module in `modifiers/` with numbers of its
 * own; a mode is a list of them. Everything here is plain data, so it can be stored in replays,
 * in the settings and in daily challenges.
 */
export interface ModParams {
  /** Soft blocks: a piece that lands sags up to `sag` rows into the gaps under it; `runny` lets the whole stack do so after a clear. */
  jelly: { sag: number; runny: boolean };
  /** The well stands on its head; with `everyLines` it turns over again and again. */
  upsideDown: { everyLines: number };
  /** The well is seen in a mirror; with `everyMs` it flips back and forth, up to `spreadMs` later than that. */
  mirror: { everyMs: number; spreadMs: number; warnMs: number };
  /** The stack falls to the other side: every `everyMs`, or every `everyPieces` pieces. */
  gravityFlip: { everyMs: number; everyPieces: number; warnMs: number };
  /** Every few pieces another modifier for `ms`. */
  mystery: { everyPieces: number; ms: number };
  /** Every so many pieces one carries a bomb. */
  bombs: { everyPieces: number };
  /** Infected blocks spread until their rows are cleared; `limit` of them at once end the game. */
  infection: { waves: number; limit: number; everyMs: number; fastestMs: number };
  /** Places in the well that glow until their row is cleared; `rounds` of them (0: without end). */
  targets: { rounds: number; parMs: number };
  /** An endless well four cells wide between high walls: `grace` pieces may clear nothing before the chain breaks. */
  comboWell: { lives: number; grace: number; height: number };
  /** A clock that runs out. */
  clock: { startMs: number; maxMs: number; perLineMs: number };
  /** Every so many pieces one carries a clock: clearing its row gives time back. */
  clockBlocks: { everyPieces: number; gainMs: number };
  /** Rows push up from below, faster and faster. A clear holds as many of them back. */
  garbage: { everyMs: number; fastestMs: number; stepMs: number };
  /** The level rises with time instead of lines. */
  speedUp: { everyMs: number };
  /** Every piece comes in this size. */
  size: { size: 'giant' | 'tiny' };
  /** Blocks fade away this long after they landed; every clear shows them for a moment. */
  invisible: { afterMs: number };
  /** Only what is within `radius` cells of the falling piece can be seen. */
  darkness: { radius: number };
  /** The ground shakes and rows of the stack slip sideways. */
  quake: { everyMs: number; warnMs: number; rows: number };
  /** A piece that lands slides on the way it last went, up to `cells`. */
  slippery: { cells: number };
  /** A piece clings to blocks beside it for up to `clingMs`; what hangs together falls together after a clear. */
  sticky: { clingMs: number };
  /** Pieces drift down and hover before they lock. */
  floating: { fall: number; lock: number };
  /** Now and then everything falls `factor` times as fast, and counts double. */
  speedBurst: { everyMs: number; warnMs: number; ms: number; factor: number };
  /** The whole well turns, once around in `turnMs`. */
  rotating: { turnMs: number };
  /** `chance` percent of the pieces turn by themselves or become another piece on the way down. */
  randomizer: { chance: number; warnMs: number };
  /** Every so many pieces the queue runs the other way. */
  reverseQueue: { everyPieces: number };
  /** Two pieces fall at once; Hold switches between them. */
  doubleTrouble: { delayMs: number };
  /** Rows beside a cleared one go as well when `filled` of ten cells are full, up to `most` of them. */
  chainReaction: { filled: number; most: number };
  /** Blocks crack and fall out of the stack. */
  unstable: { everyMs: number; warnMs: number; blocks: number };
  /** Puzzles: empty the well with the pieces given. With `lives`, so many may go wrong. */
  perfectClear: { gainMs: number; lives: number };
  /** Things to do, one after another. */
  objectives: { set: ObjectiveSet; lives: number };
  hideNext: Record<never, never>;
  noHold: Record<never, never>;
  noGhost: Record<never, never>;
  /** Everything falls `percent` as fast (100 = as it is). */
  rush: { percent: number };
  /** Everything counts `percent` as much. */
  bonus: { percent: number };
}

export type ObjectiveSet = 'attack' | 'ladder' | 'colors' | 'shapes';

export type ModId = keyof ModParams;
export type ModSpec = { [K in ModId]: { readonly id: K } & Readonly<Partial<ModParams[K]>> }[ModId];

export const MOD_DEFAULTS: { readonly [K in ModId]: Readonly<ModParams[K]> } = {
  jelly: { sag: 3, runny: false },
  upsideDown: { everyLines: 0 },
  mirror: { everyMs: 14_000, spreadMs: 10_000, warnMs: 2500 },
  gravityFlip: { everyMs: 20_000, everyPieces: 0, warnMs: 5000 },
  mystery: { everyPieces: 8, ms: 14_000 },
  bombs: { everyPieces: 4 },
  infection: { waves: 10, limit: 24, everyMs: 32_000, fastestMs: 16_000 },
  targets: { rounds: 12, parMs: 45_000 },
  comboWell: { lives: 3, grace: 1, height: 13 },
  clock: { startMs: 90_000, maxMs: 180_000, perLineMs: 0 },
  clockBlocks: { everyPieces: 5, gainMs: 6000 },
  garbage: { everyMs: 11_000, fastestMs: 3200, stepMs: 260 },
  speedUp: { everyMs: 25_000 },
  size: { size: 'giant' },
  invisible: { afterMs: 1800 },
  darkness: { radius: 3.8 },
  quake: { everyMs: 15_000, warnMs: 2200, rows: 3 },
  slippery: { cells: 3 },
  sticky: { clingMs: 700 },
  floating: { fall: 32, lock: 360 },
  speedBurst: { everyMs: 22_000, warnMs: 3000, ms: 7000, factor: 9 },
  rotating: { turnMs: 90_000 },
  randomizer: { chance: 55, warnMs: 600 },
  reverseQueue: { everyPieces: 7 },
  doubleTrouble: { delayMs: 350 },
  chainReaction: { filled: 8, most: 4 },
  unstable: { everyMs: 9000, warnMs: 2600, blocks: 3 },
  perfectClear: { gainMs: 12_000, lives: 0 },
  objectives: { set: 'attack', lives: 0 },
  hideNext: {},
  noHold: {},
  noGhost: {},
  rush: { percent: 900 },
  bonus: { percent: 300 },
};

export const MOD_IDS = Object.keys(MOD_DEFAULTS) as readonly ModId[];

/** The numbers of one modifier, with the ones the spec leaves out filled in. */
export function paramsOf<K extends ModId>(id: K, spec: ModSpec): ModParams[K] {
  return { ...MOD_DEFAULTS[id], ...(spec as unknown as Partial<ModParams[K]>) } as ModParams[K];
}

export interface ModsConfig {
  readonly list: readonly ModSpec[];
  /**
   * Whose left is left when the well is turned over or mirrored: the player's (`screen`), or the
   * well's (`board`), which makes the keys turn along.
   */
  readonly controls?: 'screen' | 'board';
  /** Power-ups that go along into the game; absent or empty: none, and no energy. */
  readonly abilities?: readonly AbilityId[];
  /** This many of the modifiers act at a time, taking turns; absent or 0: all of them, all the time. */
  readonly atOnce?: number;
}

/** What makes a block special. Four bits: the picture of a block has no more room for it. */
export const MARK = {
  none: 0,
  /** Bombs, by the shape of their explosion. */
  bombCross: 1,
  bombRound: 2,
  bombSquare: 3,
  /** The bomb a player throws. */
  bombBig: 4,
  infected: 5,
  clock: 6,
  cracked: 7,
} as const;
export type MarkId = (typeof MARK)[keyof typeof MARK];

export type BombKind = 'cross' | 'round' | 'square' | 'big';

export const BOMB_KINDS: Readonly<Record<number, BombKind>> = { 1: 'cross', 2: 'round', 3: 'square', 4: 'big' };

/** The smallest well there is room in for giant pieces (one lies eight columns wide), and for two pieces at once. */
export const ROOM = { giant: { width: 8, height: 14 }, twins: { width: 8 } } as const;

/** Puts several sets of modifiers together. A modifier named again keeps its place and takes the newer numbers. */
export function mergeMods(...configs: readonly (ModsConfig | undefined)[]): ModsConfig | undefined {
  const present = configs.filter((c): c is ModsConfig => c !== undefined);
  if (present.length === 0) return undefined;
  const list: ModSpec[] = [];
  let rest: Omit<ModsConfig, 'list'> = {};
  for (const config of present) {
    for (const spec of config.list) {
      const at = list.findIndex((s) => s.id === spec.id);
      if (at >= 0) list[at] = { ...list[at], ...spec } as ModSpec;
      else list.push(spec);
    }
    const { list: _list, ...others } = config;
    rest = { ...rest, ...others };
  }
  return { ...rest, list };
}
