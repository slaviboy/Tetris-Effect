import { Vector3 } from 'three/webgpu';
import { Way, drift, type Spot } from './flight';
import { GATE, JAGUAR } from './place';

/**
 * The ways the animals fly, as plain numbers: places in metres of the site, moments in seconds after they were called. They come
 * from where nobody sees them (the rooms behind the gate, the big trunk on the right) and go where nobody sees them (over the upper
 * edge of the picture, into the wood).
 */

/** How the wings go: so many beats in a second for a while, then held out; `held` is the moment of the clip at which they are wide. Gives the moment of the clip. */
export function beats(t: number, o: { readonly many: number; readonly each: number; readonly glide: number; readonly held: number }): number {
  const flaps = o.many / o.each;
  const round = flaps + o.glide;
  const at = t - Math.floor(t / round) * round;
  if (at >= flaps) return o.held;
  // It does not start with a jerk, nor stop with one.
  const s = at / flaps;
  return o.held + o.many * (s - (0.55 * Math.sin(2 * Math.PI * s)) / (2 * Math.PI));
}

/** The middle of the gate's opening, and a place in the dark behind it. */
const THROUGH = [GATE.x, GATE.floor + 2.1, GATE.z] as const;
const BEHIND = [GATE.x + 0.9, GATE.floor + 1.7, GATE.z + 3.6] as const;

/** A quetzal out of the gate: over the fall towards the viewer, close by behind the board, over the jaguar and away before the painted temple. `k`: which of the two. */
export function quetzalWay(k: number): Way {
  const late = 0.7 * k;
  const [aside, over] = [k ? 0.7 : 0, k ? 0.8 : 0];
  const spots: Spot[] = [
    [0, ...BEHIND],
    [0.4, THROUGH[0], THROUGH[1], THROUGH[2]],
    [1.15, 14 + aside * 0.4, 7 + over * 0.3, 27.4],
    [2, 9.2 + aside, 5.2 + over * 0.7, 19],
    [2.8, 4.9 + aside, 4.4 + over, 13.6],
    [3.7, 0.2 + aside, 4.5 + over, 12.1],
    [4.7, -4.6 + aside, 5.1 + over, 12.3],
    [5.6, -7.9 + aside, 7.1 + over, 14.4],
    [6.4, -10.2 + aside, 10.4 + over, 17],
    [7.1, -12 + aside, 14.6 + over, 19.5],
  ];
  return new Way(spots.map(([t, x, y, z]): Spot => [t + late, x, y, z]));
}

/** A bat out of the rooms behind the gate, one of a stream of them. `lot`: four numbers of chance, 0..1. */
export function batWay(lot: readonly [number, number, number, number]): Way {
  const [a, b, c, d] = lot;
  const late = 2.2 * d;
  const [x, y, z] = [2 * a - 1, 2 * b - 1, 2 * c - 1];
  // Three of five pass behind the board and out on the left, the others close by on its right; none before it.
  const left = c < 0.6;
  const spots: Spot[] = left
    ? [
        [0, BEHIND[0], BEHIND[1] + 0.5 * y, BEHIND[2]],
        [0.55, THROUGH[0] + 0.7 * x, THROUGH[1] + 1.1 * y, THROUGH[2]],
        [1.3, 13 + 1.4 * x, 7 + 1.1 * y, 26.6],
        [2.05, 7.6 + 1.6 * x, 5 + 1.4 * y, 19.4],
        [2.8, 2.4 + 1.6 * x, 4.4 + 1.5 * y, 14.4 + 1.2 * z],
        [3.5, -2.4 + 1.6 * x, 4.7 + 1.6 * y, 13 + 1 * z],
        [4.2, -6.2 + 1.6 * x, 6.2 + 1.8 * y, 11.9 + 1 * z],
        [4.9, -9.2 + 1.6 * x, 9.4 + 1.6 * y, 10 + 1.4 * z],
        [5.5, -12 + 1.5 * x, 13 + 1.5 * y, 9.6],
      ]
    : [
        [0, BEHIND[0], BEHIND[1] + 0.5 * y, BEHIND[2]],
        [0.55, THROUGH[0] + 0.7 * x, THROUGH[1] + 1.1 * y, THROUGH[2]],
        [1.3, 13.6 + 1.4 * x, 7.2 + 1.2 * y, 26.4],
        [2.05, 9.6 + 1.3 * x, 5.4 + 1.3 * y, 18.6],
        [2.7, 6.4 + 0.9 * x, 4.6 + 1.2 * y, 12.6],
        [3.3, 4.7 + 0.6 * x, 5.1 + 1.1 * y, 8.4],
        [3.9, 4.6 + 0.6 * x, 7.4 + 1 * y, 5.6],
      ];
  return new Way(spots.map(([t, px, py, pz]): Spot => [t + late, px, py, pz]));
}

/** The bat that drinks: it comes down over the pool, touches it once, and is gone over the left bank. */
export const DRINKS = { at: 2.6, x: 4.7, z: 12.6 } as const;
export const drinkingWay = (): Way =>
  new Way([
    [0, 19.5, 8.6, 27],
    [0.95, 14, 5.2, 21.6],
    [1.8, 8.6, 1.5, 16],
    [DRINKS.at, DRINKS.x, 0.04, DRINKS.z],
    [3.2, 1.2, 0.7, 11.8],
    [4, -3.2, 2.6, 12.4],
    [4.9, -7, 5.8, 14.6],
    [5.7, -9.6, 10.6, 17],
    [6.2, -11, 14, 18.5],
  ]);

/**
 * The kingfisher: out from behind the big trunk on the right, it stands in the air over the pool, folds its wings and falls head
 * first into the water, comes up again and is off low over the pool to the left.
 */
export const FISHES = { stands: 1.5, falls: 3.1, in: 3.62, out: 4.2, x: 4.5, z: 11.8, high: 2.75, ends: 8.6 } as const;
const [comes, goes] = [
  new Way([
    [0, 13.6, 3.3, 14.6],
    [0.55, 10.3, 3.2, 14],
    [1.05, 7, 2.9, 13],
    [FISHES.stands, FISHES.x + 0.3, FISHES.high, FISHES.z + 0.1],
    [2.3, FISHES.x + 0.05, FISHES.high + 0.08, FISHES.z],
    [FISHES.falls, FISHES.x, FISHES.high, FISHES.z],
  ]),
  new Way([
    [FISHES.out, FISHES.x - 0.3, -0.25, FISHES.z],
    [4.55, FISHES.x - 1, 0.7, FISHES.z + 0.3],
    [5.1, 1, 1.3, 13],
    [5.7, -2.6, 1.5, 15.4],
    [6.4, -5.8, 1.9, 19.6],
    [7.2, -9, 3.6, 26],
    [7.9, -13, 6, 33],
    [FISHES.ends, -18, 8, 41],
  ]),
] as const;
/** Where it is; under the water it is not to be seen. */
export function kingfisherAt(t: number, out = new Vector3()): Vector3 {
  if (t <= FISHES.falls) return comes.at(t, out);
  if (t < FISHES.out) {
    const fallen = Math.min(1, (t - FISHES.falls) / (FISHES.in - FISHES.falls));
    return out.set(FISHES.x - 0.3 * fallen, FISHES.high - (FISHES.high + 0.35) * fallen * fallen, FISHES.z);
  }
  return goes.at(t, out);
}

/** Where the blue butterflies are at home: over the ferns by the altar, over the right bank, along the wall. */
export const MEADOWS = [
  { x: JAGUAR.x + 1.4, y: 2.5, z: 10.6, wide: 1.5, high: 0.8, deep: 1.7 },
  { x: 7.1, y: 2.4, z: 11.4, wide: 1.3, high: 1, deep: 1.6 },
  { x: -7.6, y: 3.4, z: 16.8, wide: 2.4, high: 1.1, deep: 2.6 },
  { x: 8.6, y: 3, z: 20.5, wide: 3, high: 1.4, deep: 2.6 },
  { x: -6, y: 2.9, z: 24, wide: 3.4, high: 1.2, deep: 3 },
] as const;
/** Where one of them is: it wanders about its place, and never flies straight on. */
export function butterflyAt(k: number, t: number, out = new Vector3()): Vector3 {
  const home = MEADOWS[k % MEADOWS.length]!;
  const seed = k * 3.7 + 1.3;
  const slow = t * 0.27;
  const quick = t * 1.15;
  return out.set(
    home.x + home.wide * drift(slow, seed) + 0.24 * drift(quick, seed + 7),
    Math.max(0.5, home.y + home.high * drift(slow * 1.2, seed + 1) + 0.2 * drift(quick * 1.3, seed + 8)),
    home.z + home.deep * drift(slow * 0.9, seed + 2) + 0.24 * drift(quick, seed + 9),
  );
}
