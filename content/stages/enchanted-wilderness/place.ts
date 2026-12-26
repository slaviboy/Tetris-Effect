/**
 * Where everything in the wood stands, in metres from the place on the ground under the viewer's eye:
 * `x` to the right, `ahead` away from the viewer, heights over the level ground. The board stands on
 * the moss in the middle; at the right a glade opens, where the deer live, at the left stands an old
 * stump with an owl on it.
 */

/** Units of the game's world a metre. */
export const SCALE = 8.5;
/** The viewer's eye (the camera of the game, two degrees over level). */
export const EYE = { x: 0, y: 1.08, z: 31 } as const;
/** How high over the ground one looks from (metres), and the ground's level in the world: just under the board. */
export const OVER = 1.4;
export const FLOOR = EYE.y - OVER * SCALE;
/** How far away the board stands (metres). */
export const BOARD = EYE.z / SCALE;

export interface Spot {
  readonly x: number;
  readonly ahead: number;
}

const DEG = 180 / Math.PI;
/** A place so many degrees to the right of straight ahead and so many metres away. */
export const seen = (at: number, away: number): Spot => ({ x: Math.sin(at / DEG) * away, ahead: Math.cos(at / DEG) * away });
/** Degrees a place lies to the right of straight ahead. */
export const atOf = (p: Spot): number => Math.atan2(p.x, p.ahead) * DEG;
/** Metres to the world's own units. */
export const worldOf = (x: number, ahead: number, high = 0): readonly [number, number, number] => [EYE.x + x * SCALE, FLOOR + high * SCALE, EYE.z - ahead * SCALE];

const step = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- the light

/** Where the moon stands, and later the sun: behind the glade at the right, so that its light comes towards the viewer through the wood (degrees to the right, and up). */
export const LIGHT = { at: 44, up: 34 } as const;

// ---------------------------------------------------------------- the glade and its paths

/** The round the deer go in the glade: a closed way. They graze and stand on it, and one after the other goes on. */
export const ROUND = { x: 5.6, ahead: 12.4, wide: 1.7, deep: 2.7 } as const;
/** The bear's round, further back at the left, in the mist. */
export const BACK = { x: -4.1, ahead: 18.4, wide: 2.3, deep: 1.7 } as const;
export type Loop = { readonly x: number; readonly ahead: number; readonly wide: number; readonly deep: number };

const STEPS = 360;
/** A round as a table of the metres walked at every step of its angle. */
function walked(l: Loop): readonly number[] {
  const out = [0];
  for (let i = 1; i <= STEPS; i++) {
    const [a, b] = [turnAt(l, (i - 1) / STEPS), turnAt(l, i / STEPS)];
    out.push(out[i - 1]! + Math.hypot(b.x - a.x, b.ahead - a.ahead));
  }
  return out;
}
/** 0: at its right end; from there it comes nearer, passes the middle and goes on to the left. */
function turnAt(l: Loop, share: number): Spot {
  const a = share * 2 * Math.PI;
  return { x: l.x + l.wide * Math.cos(a), ahead: l.ahead - l.deep * Math.sin(a) };
}
const TABLES = new WeakMap<Loop, readonly number[]>();
const tableOf = (l: Loop): readonly number[] => {
  let t = TABLES.get(l);
  if (!t) TABLES.set(l, (t = walked(l)));
  return t;
};
/** How long a round is (metres). */
export const longOf = (l: Loop): number => tableOf(l)[STEPS]!;

/** Where one is after so many metres of a round, and which way one goes there (a unit of `x` and `ahead`). */
export function roundAt(l: Loop, metres: number): Spot & { readonly dx: number; readonly dAhead: number } {
  const table = tableOf(l);
  const long = table[STEPS]!;
  const m = ((metres % long) + long) % long;
  let [low, high] = [0, STEPS];
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (table[mid]! <= m) low = mid;
    else high = mid;
  }
  const share = (low + (m - table[low]!) / (table[high]! - table[low]!)) / STEPS;
  const a = share * 2 * Math.PI;
  const [dx, dAhead] = [-l.wide * Math.sin(a), -l.deep * Math.cos(a)];
  const n = Math.hypot(dx, dAhead);
  return { ...turnAt(l, share), dx: dx / n, dAhead: dAhead / n };
}

/** How far a place is from a round (metres). */
export function offRound(l: Loop, p: Spot): number {
  let least = Infinity;
  for (let i = 0; i < 90; i++) {
    const q = turnAt(l, i / 90);
    least = Math.min(least, Math.hypot(q.x - p.x, q.ahead - p.ahead));
  }
  return least;
}

/** Where a hind lies in the glade, clear of the stag's antlers when he grazes, and which way she looks (radians about the upright; 0 towards the viewer, positive to the right). */
export const BED = { x: 2.45, ahead: 9.2, yaw: 0.85 } as const;

// ---------------------------------------------------------------- the trunks

export type Bark = 'oak' | 'moss';
/** A trunk close enough to be a model: `size` times as thick as its scan (63 and 47 cm), turned by `yaw`. `lean`: metres its top is off its foot, to the right and away. */
export interface Trunk extends Spot {
  readonly bark: Bark;
  readonly size: number;
  readonly yaw: number;
  readonly lean?: readonly [x: number, ahead: number];
}
const trunk = (bark: Bark, at: number, away: number, size: number, yaw: number, lean?: readonly [number, number]): Trunk => ({ bark, ...seen(at, away), size, yaw, ...(lean ? { lean } : {}) });

export const TRUNKS: readonly Trunk[] = [
  // The two that frame the picture.
  trunk('oak', -39.5, 6.6, 1.7, 0.4, [-0.3, 0.2]),
  trunk('oak', 38.6, 6.1, 1.45, 2.3, [0.35, 0.3]),
  // The dark thicket behind the board, and one on each side of it, behind what is written there.
  trunk('oak', -4.3, 8.6, 1.25, 1.1),
  trunk('moss', 4.8, 10.4, 1.35, 0.3, [0.2, 0]),
  trunk('oak', 0.4, 14.6, 1.1, 2.9),
  trunk('oak', 8.4, 15.2, 1.05, 4.2, [0.3, 0.2]),
  trunk('moss', -7.6, 12.6, 1.2, 1.9),
  trunk('oak', 12.9, 8.3, 0.85, 5.1, [-0.25, 0.1]),
  trunk('moss', -21, 10.2, 1.25, 2.4, [-0.2, 0.2]),
  // Round the glade; none where its shadow would fall on the stag as he stands when a run begins.
  trunk('moss', 38.4, 15.4, 1.2, 0.9, [0.4, 0]),
  trunk('oak', 28.4, 20.2, 0.95, 3.3),
  trunk('moss', 19.2, 22.4, 1.15, 5.4, [0.2, 0.1]),
  trunk('oak', 24, 26.4, 1, 0.2),
  trunk('oak', 15.2, 18.4, 0.9, 1.4),
  trunk('oak', 40, 22.5, 1.1, 2.2),
  trunk('moss', 40.5, 12.4, 1.1, 4.4),
  // At the left, where the bear goes.
  trunk('oak', -25.4, 14.6, 1, 3.7, [0.15, 0]),
  trunk('oak', -30.4, 12, 1.15, 0.7, [-0.3, 0]),
  trunk('moss', -26.6, 18.2, 1.1, 2.1),
  trunk('oak', -34.6, 18.8, 0.95, 5.9),
  trunk('oak', -9.6, 26.5, 1, 1.2),
  trunk('moss', -17.4, 26.8, 1.05, 3.1),
  trunk('oak', -24.4, 27, 1, 4.6),
];
/** Trunks one does not see: they stand further round at the right and cut the light that comes in there. */
export const UNSEEN: readonly Trunk[] = [
  trunk('oak', 50, 9.5, 1.1, 0),
  trunk('oak', 47, 15.5, 1, 1),
  trunk('moss', 53, 14, 1.2, 2),
  trunk('oak', 45.5, 20.5, 1.1, 3),
  trunk('oak', 58, 11.5, 1, 4),
  trunk('moss', 51, 20, 1, 5),
  trunk('oak', 60, 17, 1.1, 0.5),
  trunk('oak', 49.5, 25.5, 1, 1.5),
  trunk('oak', 41, 28, 1, 2.5),
];
/** Half as thick as the two scans are (metres), and how high they go before the crown begins. */
export const HALF: Readonly<Record<Bark, number>> = { oak: 0.315, moss: 0.235 };
export const CROWN = 12;

/** The old stump with the trunk that has grown out beside it: its scan's size `size` times, seen from the side where the stump stands before the trunk. */
export const STUMP = { ...seen(-26.4, 5.1), size: 1.35, yaw: Math.PI + 0.46 } as const;
/** The owl's branch grows out of the stump: where, in the stump's own metres (as one sees it: right, up, towards the viewer), and how large she is. */
export const OWL = { right: 0.2, high: 1.1, out: 0.16, size: 1.25, yaw: -0.05 } as const;
/** The trunk that has fallen behind the stump and lies as far as behind the board: a place of its middle line out of the picture, and where its thin end lies (`high`: metres over the ground). `roll` turns it about itself. */
export const FALLEN = { from: { x: -7.4, ahead: 6.4, high: 0.34 }, to: { x: -0.2, ahead: 5.75, high: 0.24 }, size: 1.3, roll: 0, long: 11 } as const;

/** How far away the middle of the fallen trunk lies, at a place across the picture. */
export const fallenAt = (x: number): number => FALLEN.from.ahead + ((x - FALLEN.from.x) / (FALLEN.to.x - FALLEN.from.x)) * (FALLEN.to.ahead - FALLEN.from.ahead);
type V3 = readonly [number, number, number];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const plus = (a: V3, b: V3, much: number): V3 => [a[0] + b[0] * much, a[1] + b[1] * much, a[2] + b[2] * much];
const unit = (a: V3): V3 => plus([0, 0, 0], a, 1 / Math.hypot(...a));
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The scanned mossy trunk does not grow straight up: where its middle is at the ground, and how far it goes to its right and its front every metre (metres of the scan). */
const LEANS = { right: 0.455, front: -0.268, rightEach: -0.1236, frontEach: 0.043 } as const;

/** How the fallen trunk lies: its foot, and where its own right, up and front point (x to the right, up, towards the viewer; metres). */
export function fallenLies(): { readonly foot: V3; readonly axes: readonly [V3, V3, V3] } {
  const { from, to, size, roll, long } = FALLEN;
  const way = unit([to.x - from.x, to.high - from.high, from.ahead - to.ahead]);
  // Its own right lies level, its front looks up out of the ground before it is rolled.
  const side = unit([-way[2], 0, way[0]]);
  const front = cross(side, way);
  const [c, s] = [Math.cos(roll), Math.sin(roll)];
  const [level, over] = [plus(plus([0, 0, 0], side, c), front, s), plus(plus([0, 0, 0], front, c), side, -s)];
  // What lies along the way is its middle, not the scan's upright.
  const up = unit(plus(plus(way, level, -LEANS.rightEach), over, -LEANS.frontEach));
  const right = unit(plus(level, up, -dot(level, up)));
  const out = cross(right, up);
  const end: V3 = [to.x, to.high + groundAt(to.x, to.ahead), -to.ahead];
  const own = [LEANS.right + LEANS.rightEach * long, long, LEANS.front + LEANS.frontEach * long] as const;
  const foot = plus(plus(plus(end, right, -own[0] * size), up, -own[1] * size), out, -own[2] * size);
  return { foot, axes: [plus([0, 0, 0], right, size), plus([0, 0, 0], up, size), plus([0, 0, 0], out, size)] };
}
/** Toadstools in the moss: `old` ones have turned their caps up. */
export interface Toadstool extends Spot {
  readonly old?: boolean;
  readonly size: number;
  readonly yaw: number;
}
export const TOADSTOOLS: readonly Toadstool[] = [
  { ...seen(19.6, 4.5), size: 1.25, yaw: 0.6 },
  { ...seen(21.9, 4.28), size: 0.85, yaw: 2.4 },
  { ...seen(17.9, 4.95), size: 1.05, yaw: 4, old: true },
];

// ---------------------------------------------------------------- the ground

/** How high the ground lies at a place (metres): moss over old roots, the glade a little higher, so that one sees the deer standing. */
export function groundAt(x: number, ahead: number): number {
  const wave = 0.05 * Math.sin(x * 1.7 + ahead * 0.6) * Math.cos(ahead * 1.3 - x * 0.4) + 0.035 * Math.sin(x * 3.9 - ahead * 2.3 + 1);
  const glade = 0.24 * step(3.6, 0.4, Math.hypot((x - ROUND.x) / 1.25, ahead - ROUND.ahead));
  // Roots lift it round every trunk.
  let roots = 0;
  for (const t of NEAR) roots = Math.max(roots, 0.16 * Math.exp(-((Math.hypot(t.x - x, t.ahead - ahead) / (HALF[t.bark] * t.size * 2.1)) ** 2)));
  const stump = 0.13 * Math.exp(-((Math.hypot(STUMP.x - x, STUMP.ahead - ahead) / 1.05) ** 2));
  // Further off the wood climbs a little.
  const back = 1.5 * step(24, 80, ahead);
  // Before the board it is level: there the light runs out from under the blocks.
  const level = step(0.5, 2.2, Math.hypot(x / 1.6, ahead - BOARD));
  return wave * level + glade + Math.max(roots, stump) + back;
}
const NEAR: readonly Trunk[] = TRUNKS.filter((t) => t.ahead < 20);
