import { floor, fract, step, vec2, vec3 } from 'three/tsl';
import { clock, hash3 } from './nodes';
import { as, type F, type V2, type V3 } from './valley';

/**
 * When and where single drops of rain fall on the water near the viewer. The water of every step is
 * parted into cells, two sizes of them laid over each other. In every cell one drop falls a turn, at
 * a place of its own near the middle; how many of the cells have a drop this turn is how hard it
 * rains. Nothing is kept anywhere: cell, turn and seed say it all, so the mirrors (which draw the
 * rings) and the dots (which draw the drop and its crown) agree without speaking to each other.
 *
 * `ringAt` is the schedule in plain numbers for the tests, `ringNode` the same for the shaders. The
 * two draw their random numbers from the same formula but not with the same precision, so they agree
 * in kind and not drop by drop.
 */

export interface RingRules {
  /** How far apart drops fall (units), how wide a ring grows (units), and how long it lives (seconds). */
  readonly apart: number;
  readonly reach: number;
  readonly life: number;
}

/** The two layers of cells: their size (times `apart`), their seed, and how long a turn lasts (times `life`). */
export const RING_LAYERS = [
  { size: 1, seed: 1.3, pace: 1 },
  { size: 0.72, seed: 7.9, pace: 0.83 },
] as const;
export type RingLayer = (typeof RING_LAYERS)[number];
/** The same for a dot that may belong to either. */
export interface RingLayerNode {
  readonly seed: F | number;
  readonly pace: F | number;
}

export const RING = {
  /** How far from the middle of its cell a drop may fall (share of the cell, from side to side). */
  wander: 0.3,
  /** Share of the cells that have a drop in the hardest rain. */
  share: 0.85,
  /** Neighbouring steps have their cells shifted against each other by this much. */
  shift: [0.37, 0.61],
  /** Turns after which a cell begins again: some twenty minutes. */
  again: 1013,
} as const;

/** The cell of step `level` that a point lies in. */
export function cellOf(rules: RingRules, layer: RingLayer, x: number, z: number, level: number): { ix: number; iz: number } {
  const cell = rules.apart * layer.size;
  return { ix: Math.floor(x / cell + level * RING.shift[0]), iz: Math.floor(z / cell + level * RING.shift[1]) };
}

/** A point of that cell: `u`, `v` 0..1 across it. */
export function inCell(rules: RingRules, layer: RingLayer, ix: number, iz: number, level: number, u: number, v: number): { x: number; z: number } {
  const cell = rules.apart * layer.size;
  return { x: (ix + u - level * RING.shift[0]) * cell, z: (iz + v - level * RING.shift[1]) * cell };
}

const part = (v: number): number => v - Math.floor(v);
const hash = (a: number, b: number, c: number): [number, number, number] => [
  part(Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453),
  part(Math.sin(a * 269.5 + b * 183.3 + c * 246.1) * 43758.5453),
  part(Math.sin(a * 113.5 + b * 271.9 + c * 124.6) * 43758.5453),
];

/** What happens in a cell at `time`: how far its turn has come (0 the drop hits .. 1), whether there is a drop, and where in the cell. */
export function ringAt(rules: RingRules, layer: RingLayer, ix: number, iz: number, time: number, rain: number): { turn: number; falls: boolean; u: number; v: number } {
  const own = hash(ix, iz, layer.seed);
  const turn = time / (rules.life * layer.pace) + own[0] * 29;
  const now = hash(ix, iz, (Math.floor(turn) % RING.again) + layer.seed);
  return { turn: part(turn), falls: now[2] <= rain * RING.share, u: 0.5 + (now[0] - 0.5) * RING.wander, v: 0.5 + (now[1] - 0.5) * RING.wander };
}

/** `ringAt` for the shaders. `ahead` looks that share of a turn into the future: a drop is seen falling before it hits. */
export function ringNode(rules: RingRules, layer: RingLayerNode, id: V2, rain: F, ahead = 0): { turn: F; falls: F; place: V2 } {
  const own = hash3(as<V3>(vec3(id, layer.seed as F)));
  const turn = clock.div(rules.life).div(layer.pace).add(own.x.mul(29)).add(ahead);
  const now = hash3(as<V3>(vec3(id, floor(turn).mod(RING.again).add(layer.seed))));
  return { turn: as<F>(fract(turn)), falls: as<F>(step(now.z, rain.mul(RING.share))), place: as<V2>(now.xy.sub(0.5).mul(RING.wander).add(0.5)) };
}

/** The cell of a point on the water of step `level`, for the shaders, and where in it the point lies. */
export function cellNode(rules: RingRules, layer: RingLayer, at: V2, level: F): { id: V2; inside: V2; size: number } {
  const size = rules.apart * layer.size;
  const q = at.div(size).add(vec2(level.mul(RING.shift[0]), level.mul(RING.shift[1])));
  return { id: as<V2>(floor(q)), inside: as<V2>(fract(q)), size };
}
