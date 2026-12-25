import { Noise2, seeded } from '@prismfall/sdk';
import { EYE, LAKE } from './place';

/**
 * The near land: a point that comes in from the right, stony at the water and a meadow on top, and a
 * wooded tongue further out at the left. Between them the lake is open, and under the board there is
 * nothing but water. A unit is a metre.
 */

type Spot = readonly [number, number];

/** The water's edge of both, as corners (x, z); what lies out of the picture is only there to close them. */
export const POINT: readonly Spot[] = [[460, -18], [160, -20], [124, -35], [93, -48], [73, -59], [62, -73], [64, -90], [84, -104], [124, -116], [190, -128], [460, -150]];
export const TONGUE: readonly Spot[] = [[-460, -44], [-280, -60], [-200, -78], [-152, -97], [-124, -113], [-114, -128], [-126, -143], [-166, -156], [-240, -172], [-460, -196]];

const ragged = new Noise2(31);
const rolling = new Noise2(77);

/** How far inside a closed line of corners a place is, in metres (outside it is below 0). */
export function inside(x: number, z: number, corners: readonly Spot[]): number {
  let near = Infinity;
  let within = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const [ax, az] = corners[j]!;
    const [bx, bz] = corners[i]!;
    const [dx, dz] = [bx - ax, bz - az];
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    near = Math.min(near, Math.hypot(x - ax - dx * t, z - az - dz * t));
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) within = !within;
  }
  return within ? near : -near;
}

/** Metres from the water's edge: above 0 on land. The edge is ragged, with small bays. */
export function ashore(x: number, z: number): number {
  const s = Math.max(inside(x, z, POINT), inside(x, z, TONGUE));
  return s + ragged.fbm(x / 26, z / 26, 2) * 5 + ragged.fbm(x / 7, z / 7, 2) * 1.2;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Height of the ground over the lake's surface, metres: a shelf under water, a stony bank, and a meadow that rises a little. */
export function overLake(x: number, z: number): number {
  const s = ashore(x, z);
  if (s < 0) return Math.max(-7, s * 0.14 - s * s * 0.012) - 0.25;
  const bank = 2.9 * smooth(0.3, 7, s) - 0.25;
  return bank + Math.min(s, 90) * 0.03 + smooth(6, 30, s) * rolling.fbm(x / 34, z / 34, 3) * 1.8;
}

/** The ground in the level's own height. */
export const groundAt = (x: number, z: number): number => LAKE + overLake(x, z);

/** Pieces of the scanned bank along the water: where the middle of its water line is, which way the water is, and how large it is drawn. */
export interface Bank {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
}

/** Metres a piece of the scan is long, how much of it the next one covers, how deep it stands in the water, and where along it the water ends then. */
export const BANK = { long: 23, over: 0.22, lift: -1, water: -4.2 } as const;

/** Lays pieces of the scan along a stretch of the edge, the corners `from` to `to` of a line. */
export function banksAlong(corners: readonly Spot[], from: number, to: number, scale: number, seed: number): Bank[] {
  const rnd = seeded(seed);
  const way = corners.slice(from, to + 1);
  const lengths = way.slice(1).map((q, i) => Math.hypot(q[0] - way[i]![0], q[1] - way[i]![1]));
  const total = lengths.reduce((a, b) => a + b, 0);
  const step = BANK.long * scale * (1 - BANK.over);
  const out: Bank[] = [];
  for (let at = step * 0.4; at < total; at += step) {
    let [i, left] = [0, at];
    while (i < lengths.length - 1 && left > lengths[i]!) left -= lengths[i++]!;
    const [a, b] = [way[i]!, way[i + 1]!];
    const t = left / lengths[i]!;
    const [x, z] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    // Which side is water: a step to it is outside the line.
    const [nx, nz] = [-(b[1] - a[1]) / lengths[i]!, (b[0] - a[0]) / lengths[i]!];
    const out1 = inside(x + nx * 3, z + nz * 3, corners) < 0 ? 1 : -1;
    // The edge is ragged: the piece goes where the water really ends.
    let shift = 0;
    for (let k = 0; k < 4; k++) shift += ashore(x + nx * out1 * shift, z + nz * out1 * shift);
    const s = scale * (0.94 + 0.14 * rnd());
    const go = shift - BANK.water * s;
    out.push({ x: x + nx * out1 * go, z: z + nz * out1 * go, yaw: Math.atan2(nx * out1, nz * out1) + (rnd() - 0.5) * 0.3, scale: s });
  }
  return out;
}

export interface Tree {
  readonly x: number;
  readonly z: number;
  /** Metres. */
  readonly tall: number;
  readonly yaw: number;
}

/** The spruces, one by one: a few tall ones at the edge of the picture and a young one at the water, and a small wood on the tongue. */
const STAND: readonly (readonly [number, number, number])[] = [
  [108, -74, 25], [117, -66, 21], [101, -88, 17], [122, -84, 27], [92, -80, 9], [131, -72, 23], [113, -98, 22], [140, -92, 26], [128, -104, 19], [152, -80, 24], [160, -104, 27], [87, -93, 13],
  [-146, -118, 21], [-154, -127, 25], [-139, -129, 17], [-164, -113, 23], [-169, -132, 27], [-134, -121, 9], [-180, -122, 22], [-186, -140, 26], [-158, -141, 19], [-196, -112, 24], [-207, -132, 25], [-222, -120, 21], [-176, -104, 12], [-236, -142, 26], [-214, -152, 23], [-250, -118, 24],
];
export function spruces(): Tree[] {
  const rnd = seeded(12);
  return STAND.map(([x, z, tall]) => ({ x, z, tall, yaw: rnd() * Math.PI * 2 }));
}

/** The round the does walk (`stage.json`): out along the bank to the tip of the point, and back between the trees. What they graze stays short. */
export const PASTURE: readonly Spot[] = [[118, -51], [104, -56], [93, -61], [84, -68], [78, -77], [77, -85], [82, -88], [86, -84], [87, -76], [95, -69], [106, -65], [118, -58]];

export interface Tuft {
  readonly x: number;
  readonly z: number;
  readonly size: number;
  readonly yaw: number;
  readonly chance: number;
}

/** Grass on the point: short where the does graze, tall everywhere else. Nearest first. */
export function tufts(count: number): Tuft[] {
  const rnd = seeded(5);
  const out: Tuft[] = [];
  for (let k = 0; k < count * 40 && out.length < count; k++) {
    const [x, z] = [58 + rnd() * 110, -118 + rnd() * 98];
    const s = ashore(x, z);
    if (s < 5) continue;
    const wild = smooth(2.5, 6, -inside(x, z, PASTURE)) * smooth(6, 10, s);
    if (rnd() > 0.16 + 0.55 * wild + 0.6 * wild * Math.max(-0.4, rolling.fbm(x / 13, z / 13, 2))) continue;
    out.push({ x, z, size: (0.55 + 0.55 * rnd() ** 1.6) * (0.55 + 0.45 * wild), yaw: rnd() * Math.PI * 2, chance: rnd() });
  }
  return out.sort((a, b) => Math.hypot(a.x - EYE.x, a.z - EYE.z) - Math.hypot(b.x - EYE.x, b.z - EYE.z));
}
