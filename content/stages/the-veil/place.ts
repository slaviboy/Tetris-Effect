/**
 * Where everything in the drowned wood is, in metres from the place on the water under the viewer's
 * eye: `x` to the right, `ahead` away from the viewer, heights over the water.
 */

/** Units of the game's world a metre. */
export const SCALE = 4.2;
/** The viewer's eye (the camera of the game, a degree over level). */
export const EYE = { x: 0, y: 0.54, z: 31 } as const;
/** How high over the water one looks from (metres), and the water's level in the world. */
export const OVER = 2.6;
export const WATER = EYE.y - OVER * SCALE;

export interface Spot {
  readonly x: number;
  readonly ahead: number;
}

/** Metres to the world's own units. */
export const worldOf = (x: number, ahead: number, high = 0): readonly [number, number, number] => [EYE.x + x * SCALE, WATER + high * SCALE, EYE.z - ahead * SCALE];

/** Where the full moon stands over the wood, and the first sun after it (degrees to the right of straight ahead, and up). The disc is `wide` degrees from its middle to its edge. */
export const MOON = { at: 22.6, up: 12.6, wide: 1.5 } as const;

// ---------------------------------------------------------------- the giant's round

/** How many times larger than a stag he is. The top of his antlers is then 27 metres over the water. */
export const GIANT = 11.2;
/**
 * The way he goes: a long round through the wood, before the moon on the right, behind the board to
 * the left, and back further off. It is walked against the clock (seen from above).
 */
export const ROUND = { x: 0, ahead: 106, wide: 50, deep: 27 } as const;

const STEPS = 720;
/** The round as a table: metres walked at every step of its angle. */
const WALKED: readonly number[] = (() => {
  const out = [0];
  for (let i = 1; i <= STEPS; i++) {
    const [a, b] = [turnAt((i - 1) / STEPS), turnAt(i / STEPS)];
    out.push(out[i - 1]! + Math.hypot(b.x - a.x, b.ahead - a.ahead));
  }
  return out;
})();
/** How long the round is (metres). */
export const LONG = WALKED[STEPS]!;

/** The place at a share (0..1) of the round's angle. 0: at its right end; from there it comes nearer, passes the middle and goes on to the left. */
function turnAt(share: number): Spot {
  const a = share * 2 * Math.PI;
  return { x: ROUND.x + ROUND.wide * Math.cos(a), ahead: ROUND.ahead - ROUND.deep * Math.sin(a) };
}

/** Where he is after so many metres of his round, and which way he goes there (a unit of `x` and `ahead`). */
export function roundAt(metres: number): Spot & { readonly dx: number; readonly dAhead: number } {
  const m = ((metres % LONG) + LONG) % LONG;
  let [low, high] = [0, STEPS];
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (WALKED[mid]! <= m) low = mid;
    else high = mid;
  }
  const share = (low + (m - WALKED[low]!) / (WALKED[high]! - WALKED[low]!)) / STEPS;
  const a = share * 2 * Math.PI;
  const [dx, dAhead] = [-ROUND.wide * Math.sin(a), -ROUND.deep * Math.cos(a)];
  const long = Math.hypot(dx, dAhead);
  return { ...turnAt(share), dx: dx / long, dAhead: dAhead / long };
}

/** Metres of his round at which he stands still for a while: before the moon, where every run begins, and at the left, on his way back. */
export const RESTS = [0.0625, 0.53].map((share) => share * LONG);

// ---------------------------------------------------------------- the trees

export type Kind = 'poplar' | 'slim' | 'oak-old' | 'oak' | 'oak-young' | 'snag';

/** A tree that stands close enough to be a model. `yaw` turns it, `size` is times its own height; `deep`: how far its foot is under water. */
export interface NearTree extends Spot {
  readonly kind: Exclude<Kind, 'slim'>;
  readonly yaw: number;
  readonly size: number;
  readonly deep: number;
}
export const NEAR: readonly NearTree[] = [
  // The old poplar that frames the picture at the left, and the oak at the right.
  { kind: 'poplar', x: -17.6, ahead: 27, yaw: 0.4, size: 1, deep: 0.25 },
  { kind: 'oak-old', x: 33, ahead: 40, yaw: 2.2, size: 1, deep: 0.5 },
  // What is left of another one, with its roots, close by at the right.
  { kind: 'snag', x: 12.6, ahead: 19.6, yaw: -0.5, size: 0.86, deep: 0.3 },
  { kind: 'oak', x: -25.5, ahead: 45, yaw: 1.2, size: 1.05, deep: 0.4 },
  { kind: 'oak-young', x: 23.4, ahead: 57, yaw: 0.3, size: 1.05, deep: 0.3 },
  { kind: 'oak-young', x: -13.2, ahead: 53, yaw: 2.6, size: 0.9, deep: 0.3 },
];

/** How near to his round a tree may stand (metres): his antlers are fifteen across. */
export const FREE = 10;
/** How far a place is from the giant's round (metres; roughly, it is an ellipse). */
export function offRound(p: Spot): number {
  let least = Infinity;
  for (let i = 0; i < 72; i++) {
    const q = turnAt(i / 72);
    least = Math.min(least, Math.hypot(q.x - p.x, q.ahead - p.ahead));
  }
  return least;
}

// ---------------------------------------------------------------- the lights

/** The lights that wander over the water between the trees and shine on what is round them: where they stay, and how far they stray (metres). */
export interface Lantern extends Spot {
  readonly high: number;
  readonly stray: number;
  readonly power: number;
}
export const LANTERNS: readonly Lantern[] = [
  { x: -12.4, ahead: 24.5, high: 1.7, stray: 1.7, power: 1 },
  { x: 15.6, ahead: 24, high: 1.4, stray: 1.5, power: 0.8 },
  { x: -21, ahead: 41, high: 2.1, stray: 3, power: 1.4 },
  { x: 27.6, ahead: 43, high: 1.9, stray: 3, power: 1.4 },
];
