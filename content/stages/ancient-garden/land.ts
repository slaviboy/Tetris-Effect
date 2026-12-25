import { noiseAt } from '@prismfall/sdk';
import grid from './cherry-ground.json';
import { EYE, POND, SCALE, TREE, toTree, type Spot } from './place';

/** The land round the pond, in metres over the water (below 0 is its bed). The knoll the cherry stands on is the scan's own. */

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Height of the ground round the tree over the tree's foot, at a place in the tree's own space (metres). */
export function knollAt(x: number, z: number): number {
  const { x0, z0, step, nx, nz, high } = grid;
  const u = Math.min(nx - 1.001, Math.max(0, (x - x0) / step));
  const v = Math.min(nz - 1.001, Math.max(0, (z - z0) / step));
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [a, b] = [smooth(0, 1, u - i), smooth(0, 1, v - j)];
  const h = (di: number, dj: number): number => high[(j + dj) * nx + i + di]!;
  return mix(mix(h(0, 0), h(1, 0), a), mix(h(0, 1), h(1, 1), a), b) / 100;
}

/** Metres ahead the pond ends at, and how the shore winds. */
export const shoreAt = (x: number): number => 37 + 7 * smooth(-3, -20, x) + 3.4 * noiseAt(x / 17, 2.3, 0.5) + 0.8 * noiseAt(x / 4.3, 7.1, 0.5);

/** The point of land in front, at the left, with a lantern on it. */
export const POINT = { x: -20.5, ahead: 17.2, wide: 14.5, deep: 4.2 } as const;

/** A bank: `d` metres inside the shore (below 0: out in the water). */
const bank = (d: number, high: number): number => (d > 0 ? high * (1 - Math.exp(-d / 0.8)) : -1.1 * (1 - Math.exp(d / 1.7)));

export function groundAt(p: Spot): number {
  const { x, ahead } = p;
  const far = ahead - shoreAt(x);
  // Behind the shore the ground rises to low wooded hills.
  const hills = smooth(80, 230, ahead) * (13 + 26 * Math.max(0, noiseAt(x / 95, 4.4, ahead / 150) + 0.35));
  let high = bank(far, 0.55) + Math.max(0, far) * 0.028 + hills;
  const t = toTree(p);
  const inside = smooth(1, 0.7, Math.hypot(t.x / 19, t.z / 17));
  if (inside > 0) high = mix(high, knollAt(t.x, t.z) + TREE.foot, inside);
  const e = 1 - Math.hypot((x - POINT.x) / POINT.wide, (ahead - POINT.ahead) / POINT.deep) + 0.13 * noiseAt(x / 2.6, 9.7, ahead / 2.6);
  high = Math.max(high, bank(e * POINT.deep, 0.62));
  // Never quite even: tussocks, roots, what the rain has washed out.
  return high + (high > 0 ? 0.05 : 0.02) * (noiseAt(x / 0.9, 1.7, ahead / 0.9) + noiseAt(x / 2.7, 5.1, ahead / 2.7));
}

/** The same for the game's world: its height at a place of the world. */
export const worldGround = (x: number, z: number): number => POND + groundAt({ x: (x - EYE.x) / SCALE, ahead: (EYE.z - z) / SCALE }) * SCALE;
