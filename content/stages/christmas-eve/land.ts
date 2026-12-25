import { noiseAt } from '@prismfall/sdk';
import grid from './cottage-ground.json';
import { MOON } from './hours';
import { COTTAGE, FACTS, FLOOR, PARKED, TREE, farOf, toCottage, type Spot } from './place';
import { yardEdge } from './yard';

/** The snow the level stands on, in the world's units: a slope from the viewer's knoll down to the floor of the valley. Round the cottage it is the scan's own ground. */

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The slope by the distance from the viewer. */
const SLOPE: readonly (readonly [number, number])[] = [[0, -7.4], [24, -8.3], [36, -9.1], [48, -9.9], [66, -11.1], [96, -12.9], [150, -15], [230, -16.2], [340, FLOOR]];
export function slopeAt(far: number): number {
  let i = 0;
  while (i < SLOPE.length - 2 && far > SLOPE[i + 1]![0]) i++;
  const [a, b] = [SLOPE[i]!, SLOPE[i + 1]!];
  return lerp(a[1], b[1], Math.min(1, Math.max(0, (far - a[0]) / (b[0] - a[0]))));
}

/** Height of the scan's ground at a place in the house's own space (metres of the scan). */
export function yardAt(x: number, z: number): number {
  const { x0, z0, step, nx, nz, high } = grid;
  const u = Math.min(nx - 1.001, Math.max(0, (x - x0) / step));
  const v = Math.min(nz - 1.001, Math.max(0, (z - z0) / step));
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const h = (a: number, b: number): number => high[(j + b) * nx + i + a]!;
  return lerp(lerp(h(0, 0), h(1, 0), u - i), lerp(h(0, 1), h(1, 1), u - i), v - j) / 100;
}

/** Height of the snow at a place. */
export function groundAt(p: Spot): number {
  const far = farOf(p);
  const drifts = 0.55 * noiseAt(p.x / 31, 1.3, p.z / 31) + 0.2 * noiseAt(p.x / 11, 4.7, p.z / 11) + 0.05 * noiseAt(p.x / 3.4, 8.1, p.z / 3.4);
  // Where the sleigh comes down and stands the snow is even.
  const [px, pz] = [p.x - PARKED.x - 3, p.z - PARKED.z - 1];
  const even = smooth(20, 6, Math.hypot(px * 0.8, pz * 1.4));
  let high = slopeAt(far) + drifts * smooth(12, 40, far) * (1 - 0.86 * even);
  // The snow lies deeper round the tree, where it falls off its branches.
  high += 0.55 * smooth(9, 2.5, Math.hypot(p.x - TREE.x, p.z - TREE.z));
  const c = toCottage(p);
  const edge = yardEdge(c.x, c.z) * COTTAGE.size;
  if (edge < 16) {
    const yard = COTTAGE.foot + yardAt(c.x, c.z) * COTTAGE.size;
    high = lerp(yard, high, smooth(1.5, 16, edge));
    // Under the scan's own snow it lies a little deeper, at its edge a little higher: one runs into the other.
    high += lerp(-0.34, 0.05, smooth(-2.2, -0.35, edge)) * smooth(3.5, 0.5, edge);
  }
  return high;
}

// ---- What stands in the way of the light, for the snow round it (the moon stands still, so its shadows do too)

const RAD = Math.PI / 180;
const MOON_WAY = { x: Math.sin(FACTS.moon * RAD) * Math.cos(MOON.up * RAD), y: Math.sin(MOON.up * RAD), z: -Math.cos(FACTS.moon * RAD) * Math.cos(MOON.up * RAD) } as const;

/** Metres from a point to the house (its walls and its steep roof), negative inside: roughly, for a soft shadow. */
export function fromHouse(x: number, y: number, z: number): number {
  const c = toCottage({ x, z });
  const up = (y - COTTAGE.foot) / COTTAGE.size;
  const wall = Math.max(Math.abs(c.x + 0.15) - 11.2, Math.abs(c.z - 0.6) - 7.2);
  const roof = (up - (11.3 - Math.abs(c.z - 0.8) * 0.82)) * 0.77;
  return Math.max(wall, roof) * COTTAGE.size;
}
/** The same for the Christmas tree: a cone. */
export function fromTree(x: number, y: number, z: number): number {
  const up = (y - groundAt(TREE)) / TREE.high;
  if (up > 1.05) return 9;
  return Math.hypot(x - TREE.x, z - TREE.z) - 4.7 * Math.max(0, 1 - up) ** 0.85;
}

/** Share of the moonlight that comes down to a place on the snow. */
export function moonlitAt(p: Spot): number {
  const y = groundAt(p) + 0.15;
  let left = 1;
  for (let s = 0.4; s < 90; s = s * 1.12 + 0.25) {
    const [x, h, z] = [p.x + MOON_WAY.x * s, y + MOON_WAY.y * s, p.z + MOON_WAY.z * s];
    const soft = 0.12 + s * 0.02;
    left = Math.min(left, smooth(-soft, soft, fromHouse(x, h, z)), 0.12 + 0.88 * smooth(-0.6 - soft, 0.5 + soft, fromTree(x, h, z)));
    if (left < 0.01) break;
  }
  return left;
}

/** Share of the sky a place on the snow sees past the house and the tree. */
export function openAt(p: Spot): number {
  const y = groundAt(p);
  const house = 1 - 0.55 * Math.exp(-Math.max(0, fromHouse(p.x, y + 1, p.z)) / 3.2);
  const tree = 1 - 0.6 * smooth(6.2, 1.2, Math.hypot(p.x - TREE.x, p.z - TREE.z));
  return house * tree;
}
