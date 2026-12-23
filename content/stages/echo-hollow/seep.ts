/**
 * Water that seeps out of the roof and runs down the rock. Nothing in a cave is ever quite still:
 * it gathers in threads on the columns and the curtains and goes down them in beads of light, one
 * after another, each with a short tail. The points of the rock lie in level rows, so a light that
 * passes from row to row is all it takes: no point moves and none is added.
 *
 * Pure TypeScript; the shader (`seeping` in rock.ts) computes the same from the same numbers.
 */

/** How the water runs (the `seep` parameters of the echoCave layer). */
export interface SeepShape {
  /** World units from one thread to the next at the closest, the share of them that carry water, and half the width of one as a share of that distance. */
  readonly apart: number;
  readonly share: number;
  readonly half: number;
  /** World units a second a bead runs (each thread has its own pace around this), from one bead to the next, and the length of its tail. */
  readonly speed: number;
  readonly gap: number;
  readonly tail: number;
}

/** Which way across the plan the threads are counted: askew to both axes, so that no wall lies along them. */
export const ACROSS = [0.86, 0.51] as const;
/** How a thread wanders as it follows the folds: share of `apart`, waves per unit of height, and what shifts it from place to place. */
export const WANDER = [
  [0.34, 0.19, 0.05, 0],
  [0.12, 0.53, 0, 0.11],
] as const;
/** Each thread's own way within its lane, so that no two run side by side: share of the lane, waves per unit of height, and how far apart neighbours are in it. Kept so small that it never leaves the lane. */
export const OWN_WAY = [
  [0.22, 0.37, 2.1],
  [0.07, 1.07, 3.3],
] as const;
/** What makes the threads differ: steps of the golden kind, which spread any few that follow each other. */
export const CHANCE = { has: [0.7548776662, 0.31], own: [0.569840291, 0.13] } as const;
/** Each thread runs for a while and dries up again: turns a second, how far apart neighbours are in it, and where in a turn (0..1) the water comes and is full. */
export const SPELL = { rate: 0.11, turn: 2.39996, from: 0.08, full: 0.42 } as const;
/** Between these (how level the rock lies) water no longer runs but stands. */
export const LEVEL = [0.5, 0.85] as const;
/** Share of a bead's way over which its front comes up: one row of points, so that none flashes. */
export const FRONT = 0.035;

const fract = (v: number): number => v - Math.floor(v);
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Which thread a place on the rock belongs to, counted across the cave; the whole number is the thread, the rest where in it the place lies. */
export function threadOf(x: number, y: number, z: number, s: SeepShape): number {
  let u = (x * ACROSS[0] + z * ACROSS[1]) / s.apart;
  for (const [much, wave, byX, byZ] of WANDER) u += much * Math.sin(y * wave + x * byX + z * byZ);
  return u;
}

/** Light of the water at a place on the rock, 0..1. `level`: how much the rock faces up or down there (its normal's y). */
export function seepAt(x: number, y: number, z: number, level: number, time: number, s: SeepShape): number {
  const u = threadOf(x, y, z, s);
  const cell = Math.floor(u);
  if (fract(cell * CHANCE.has[0] + CHANCE.has[1]) > s.share) return 0;
  const own = fract(cell * CHANCE.own[0] + CHANCE.own[1]);
  let middle = 0.5;
  for (const [much, wave, apart] of OWN_WAY) middle += much * Math.sin(y * wave + cell * apart);
  const thread = (0.55 + 0.45 * own) * (1 - smooth(s.half * 0.45, s.half, Math.abs(u - cell - middle)));
  // It falls as time goes on: a bead stays where `run` is a whole number.
  const run = (y + s.speed * (0.7 + 0.6 * own) * time) / s.gap + own * 7;
  const behind = fract(run);
  const bead = smooth(0, FRONT, behind) * Math.exp((-behind * s.gap) / s.tail);
  const spell = smooth(SPELL.from, SPELL.full, 0.5 + 0.5 * Math.sin(time * SPELL.rate + cell * SPELL.turn));
  return thread * bead * spell * (1 - smooth(LEVEL[0], LEVEL[1], Math.abs(level)));
}
