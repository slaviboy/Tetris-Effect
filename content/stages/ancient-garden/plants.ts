import { noiseAt, seeded, type CopyPlace } from '@prismfall/sdk';
import { POINT, groundAt, shoreAt } from './land';
import { LANTERNS, SCALE, fromTree, toTree, worldOf, type Spot } from './place';

/** What lies and grows on the banks of the pond: stones, grass and ferns. Sizes in metres; `kind` picks one of the scans. */
export interface Planted extends CopyPlace {
  readonly kind: number;
  readonly spot: Spot;
  readonly size: number;
}

/** The six tufts of the grass pack, three low and three tall ones: where each stands in the file. */
export const TUFTS: readonly (readonly [number, number])[] = [[2, 0], [2.69, 0], [3.4, 0], [1.99, -1], [2.72, -1], [3.4, -1]];

/** Walks from a dry place towards the water and stops where the ground is so high over it. */
function edge(from: Spot, to: Spot, high: number): Spot | null {
  let [a, b] = [0, 1];
  const at = (t: number): Spot => ({ x: from.x + (to.x - from.x) * t, ahead: from.ahead + (to.ahead - from.ahead) * t });
  if (groundAt(at(0)) < high || groundAt(at(1)) > high) return null;
  for (let i = 0; i < 18; i++) {
    const m = (a + b) / 2;
    if (groundAt(at(m)) > high) a = m;
    else b = m;
  }
  return at((a + b) / 2);
}

/** A place on the edge of the cherry's knoll (`side` metres to the right of the trunk), of the point in front (`side` as an angle), or of the far shore. */
export function shoreOf(where: 'knoll' | 'point' | 'far', side: number, high = 0.06): Spot | null {
  if (where === 'knoll') return edge(fromTree(side, 2), fromTree(side * 1.06, 16), high);
  if (where === 'point') return edge({ x: POINT.x + Math.cos(side) * POINT.wide * 0.4, ahead: POINT.ahead - Math.sin(side) * POINT.deep * 0.4 }, { x: POINT.x + Math.cos(side) * POINT.wide * 1.3, ahead: POINT.ahead - Math.sin(side) * POINT.deep * 1.3 }, high);
  return edge({ x: side, ahead: shoreAt(side) + 6 }, { x: side, ahead: shoreAt(side) - 4 }, high);
}

const clear = (p: Spot, metres: number): boolean => LANTERNS.every((l) => Math.hypot(l.x - p.x, l.ahead - p.ahead) > metres);

/** Stones where the banks meet the water, a few together and then none. */
export function stones(): Planted[] {
  const rnd = seeded(83);
  const out: Planted[] = [];
  const lay = (p: Spot | null, size: number): void => {
    if (!p || !clear(p, 0.9 + size / 2)) return;
    if (out.some((s) => Math.hypot(s.spot.x - p.x, s.spot.ahead - p.ahead) < (s.size + size) * 0.42)) return;
    const h = groundAt(p);
    const [x, y, z] = worldOf(p.x, p.ahead, h - size * 0.09);
    out.push({ x, y, z, scale: size * SCALE, yaw: rnd() * 6.28, kind: Math.floor(rnd() * 6), chance: rnd(), up: [(rnd() - 0.5) * 0.3, 1, (rnd() - 0.5) * 0.3], spot: p, size });
  };
  const near = (p: Spot | null, far: number): Spot | null => (p ? { x: p.x + (rnd() - 0.5) * far, ahead: p.ahead + (rnd() - 0.5) * far } : null);
  // A large one, and smaller ones round it.
  const group = (where: 'knoll' | 'point' | 'far', side: number, large: number, small: number, wide: number): void => {
    lay(shoreOf(where, side, 0.12), large * 1.25);
    for (let i = 0; i < small; i++) lay(near(shoreOf(where, side + (rnd() - 0.5) * wide, 0.12), 0.5), large * (0.3 + rnd() * 0.42));
  };
  for (const [side, large, small] of [[-13.2, 0.9, 2], [-8.4, 1.5, 5], [-2.4, 0.8, 2], [1.6, 1.3, 4], [7.2, 1.7, 5], [11.4, 0.9, 3]] as const) group('knoll', side, large, small, 3.4);
  for (const [side, large, small] of [[0.12, 0.8, 3], [0.62, 0.55, 2], [1.32, 1.15, 4], [1.9, 0.7, 3], [-0.5, 0.9, 3], [-1.1, 0.6, 2]] as const) group('point', side, large, small, 0.5);
  for (const [side, large, small] of [[-31, 1.6, 3], [-22, 1.1, 2], [-13.5, 1.9, 4], [-4, 1.3, 3], [1.5, 0.9, 2]] as const) group('far', side, large, small, 4);
  return out;
}

/** Grass: thick at the water's edge and round the stones, a tuft here and there in the moss, none where one walks to the lanterns. */
export function grasses(count: number): Planted[] {
  const rnd = seeded(61);
  const out: Planted[] = [];
  const rocks = stones();
  for (let tries = 0; tries < count * 30 && out.length < count; tries++) {
    const pick = rnd();
    let p: Spot | null;
    if (pick < 0.42) p = shoreOf('point', rnd() * 6.28, 0.02 + rnd() ** 2.4 * 0.3);
    else if (pick < 0.68) p = shoreOf('knoll', -15 + rnd() * 29, 0.02 + rnd() ** 2.4 * 0.5);
    else if (pick < 0.82) p = shoreOf('far', -40 + rnd() * 44, 0.02 + rnd() ** 2 * 0.4);
    else {
      const rock = rocks[Math.floor(rnd() * rocks.length)]!;
      const a = rnd() * 6.28;
      const off = rock.size * (0.5 + rnd() * 0.35);
      p = { x: rock.spot.x + Math.cos(a) * off, ahead: rock.spot.ahead + Math.sin(a) * off };
    }
    if (!p || !clear(p, 0.75)) continue;
    const h = groundAt(p);
    if (h < 0.015) continue;
    // In clumps with open moss between them, high in the middle of each.
    const thick = noiseAt(p.x / 1.7, 3.7, p.ahead / 1.7) - 0.14;
    if (thick < rnd() * 0.16) continue;
    const kind = rnd() < 0.3 ? Math.floor(rnd() * 3) : 3 + Math.floor(rnd() * 3);
    const size = (0.24 + 0.34 * Math.min(1, thick * 2.4) + 0.16 * rnd()) * (kind < 3 ? 0.62 : 1);
    const [x, y, z] = worldOf(p.x, p.ahead, h - 0.02);
    out.push({ x, y, z, scale: size * SCALE, yaw: rnd() * 6.28, kind, chance: rnd(), spot: p, size });
  }
  return out;
}

/** Ferns beside the larger stones, and under the cherry at its trunk. */
export function ferns(count: number): Planted[] {
  const rnd = seeded(19);
  const out: Planted[] = [];
  const large = stones().filter((s) => s.size > 0.75);
  for (let tries = 0; tries < count * 20 && out.length < count; tries++) {
    const rock = large[Math.floor(rnd() * large.length)]!;
    const a = rnd() * 6.28;
    const p = rnd() < 0.78 ? { x: rock.spot.x + Math.cos(a) * rock.size * 0.75, ahead: rock.spot.ahead + Math.sin(a) * rock.size * 0.75 } : fromTree(Math.cos(a) * (2.6 + rnd() * 1.6) - 0.6, Math.sin(a) * (2.4 + rnd() * 1.4));
    const h = groundAt(p);
    if (h < 0.12 || !clear(p, 1.1) || out.some((o) => Math.hypot(o.spot.x - p.x, o.spot.ahead - p.ahead) < 0.55)) continue;
    const size = 0.42 + rnd() * 0.42;
    const [x, y, z] = worldOf(p.x, p.ahead, h - 0.03);
    out.push({ x, y, z, scale: size * SCALE, yaw: rnd() * 6.28, kind: 0, chance: rnd(), spot: p, size });
  }
  return out;
}

/** How much of the light things standing on it keep from a place on the ground (0..1). */
export function shadeAt(p: Spot, rocks: readonly Planted[]): number {
  let left = 1;
  const under = (x: number, ahead: number, r: number, most: number): void => {
    const d = Math.hypot(p.x - x, p.ahead - ahead) / r;
    if (d < 2) left *= 1 - most * Math.exp(-(d ** 2.2) * 1.1);
  };
  for (const s of rocks) under(s.spot.x, s.spot.ahead, s.size * 0.72, 0.72);
  for (const l of LANTERNS) under(l.x, l.ahead, 0.72, 0.62);
  const t = toTree(p);
  const d = Math.hypot((t.x + 0.3) / 2.5, t.z / 2.2);
  left *= 1 - 0.6 * Math.exp(-(d ** 2.4));
  return 1 - left;
}
