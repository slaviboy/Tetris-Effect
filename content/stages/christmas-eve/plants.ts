import { noiseAt, seeded } from '@prismfall/sdk';
import { flightOf } from './flight';
import { fromHouse, groundAt, smooth } from './land';
import { FACTS, TREE, farOf, placed, sideAt, type Spot } from './place';

/** Where the trees of the woods stand on the level's own snow, and what shadow they throw in the moonlight: plain numbers. */

export interface Planted extends Spot {
  readonly tall: number;
  /** Which of the kinds: 0 tall, 1 full, 2 bent, 3 small. */
  readonly kind: number;
  readonly chance: number;
}

/** Beyond this many metres the relief's own trees go on. */
const OUT = 455;

/** Metres of clear air over the snow the sleigh needs, on its low way home. */
const lowWay = (): readonly (readonly [number, number, number])[] => {
  const flight = flightOf();
  const at: [number, number, number] = [0, 0, 0];
  const out: [number, number, number][] = [];
  for (let m = 0; m < flight.long; m += 4) {
    flight.placeAt(m, at);
    if (at[1] - groundAt({ x: at[0], z: at[2] }) < 17) out.push([at[0], at[1], at[2]]);
  }
  return out;
};

/** How thick the wood is at a place, 0..1. */
export function woodAt(p: Spot): number {
  const [far, side] = [farOf(p), sideAt(p)];
  // Along the river, which runs away through the middle, it is open.
  const middle = side < 3 ? smooth(4, 15, 3 - side) : smooth(4, 13, side - 3);
  const begins = side < 0 ? 128 : 104;
  const back = smooth(begins, begins + 45, far) * (0.12 + 0.88 * Math.max(middle, smooth(300, 420, far) * 0.5));
  const clumps = 0.5 + 0.9 * noiseAt(p.x / 47, 2.7, p.z / 47) + 0.4 * noiseAt(p.x / 17, 5.1, p.z / 17);
  return Math.min(1, Math.max(0, back * clumps * 1.5));
}

/** The trees, those nearest to the viewer first. */
export function treesOf(count: number): Planted[] {
  const rnd = seeded(41);
  const way = lowWay();
  const out: Planted[] = [];
  const cells = new Map<string, Planted[]>();
  const free = (p: Spot, apart: number): boolean => {
    const [a, b] = [Math.floor(p.x / 6), Math.floor(p.z / 6)];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of cells.get(`${a + i},${b + j}`) ?? []) if (Math.hypot(t.x - p.x, t.z - p.z) < apart) return false;
    return true;
  };
  const add = (p: Spot, tall: number, kind: number, apart: number): void => {
    const ground = groundAt(p);
    if (fromHouse(p.x, ground + 1, p.z) < 9 || Math.hypot(p.x - TREE.x, p.z - TREE.z) < 24 || !free(p, apart)) return;
    if (way.some(([x, y, z]) => Math.hypot(x - p.x, z - p.z) < 9 && y < ground + tall + 3)) return;
    const t = { ...p, tall, kind, chance: 0.02 + rnd() * 0.96 };
    out.push(t);
    const key = `${Math.floor(p.x / 6)},${Math.floor(p.z / 6)}`;
    const list = cells.get(key);
    if (list) list.push(t);
    else cells.set(key, [t]);
  };
  const pick = (): number => {
    const k = rnd();
    return k < 0.55 ? 0 : k < 0.8 ? 1 : k < 0.92 ? 2 : 3;
  };
  // A few old ones that stand alone on the slope, at the edges of the picture.
  for (const [side, far, tall, kind] of [
    [-43, 74, 13.5, 0],
    [-46.5, 82, 11, 1],
    [-39.2, 96, 12, 0],
    [-48, 62, 9, 2],
    [40.5, 88, 13, 0],
    [44, 78, 11.5, 1],
    [46.5, 91, 13, 0],
    [37.6, 104, 10, 2],
    [12.8, 108, 11.5, 0],
    [15.4, 116, 9.5, 1],
  ] as const)
    add(placed(side, far), tall, kind, 2);
  for (let tries = 0; tries < count * 30 && out.length < count; tries++) {
    const p = placed((rnd() * 2 - 1) * 64, Math.sqrt(100 ** 2 + rnd() * (OUT ** 2 - 100 ** 2)));
    if (rnd() > woodAt(p)) continue;
    const kind = pick();
    add(p, (kind === 3 ? 4.5 : 8) + rnd() * (kind === 3 ? 2.5 : 5.5), kind, 2.6);
  }
  return out.sort((a, b) => farOf(a) - farOf(b));
}

const RAD = Math.PI / 180;
/** The way moon shadows fall on level snow, and how long they are for a metre of height. */
const FALL = { x: -Math.sin(FACTS.moon * RAD), z: Math.cos(FACTS.moon * RAD) } as const;
const LONG = 3.5;

/** A quick way to ask for the shadow of many trees: share of the moonlight they leave, and of the sky. */
export function shadesOf(trees: readonly Planted[]): (p: Spot) => readonly [number, number] {
  const size = 26;
  const cells = new Map<number, Planted[]>();
  const key = (x: number, z: number): number => (Math.floor(x / size) + 512) * 1024 + Math.floor(z / size) + 512;
  for (const t of trees) {
    // Every cell its shadow crosses, with a neighbour's width to each side.
    const seen = new Set<number>();
    for (let s = -4; s <= t.tall * LONG + 4; s += size / 3) for (const w of [-4, 0, 4]) seen.add(key(t.x + FALL.x * s - FALL.z * w, t.z + FALL.z * s + FALL.x * w));
    for (const k of seen) {
      const list = cells.get(k);
      if (list) list.push(t);
      else cells.set(k, [t]);
    }
  }
  return (p) => {
    let [moon, sky] = [1, 1];
    for (const t of cells.get(key(p.x, p.z)) ?? []) {
      const [dx, dz] = [p.x - t.x, p.z - t.z];
      const along = dx * FALL.x + dz * FALL.z;
      const across = Math.abs(dx * -FALL.z + dz * FALL.x);
      const long = t.tall * LONG;
      const share = along / long;
      if (share > -0.05 && share < 1.05) {
        const wide = 0.19 * t.tall * Math.max(0, 1 - share) + 0.12;
        const soft = 0.25 + share * 0.7;
        moon *= 1 - 0.88 * smooth(wide + soft, wide - soft, across) * smooth(-0.05, 0.02, share) * smooth(1.05, 0.8, share);
      }
      sky *= 1 - 0.5 * smooth(0.27 * t.tall, 0.05 * t.tall, Math.hypot(dx, dz));
    }
    return [moon, sky];
  };
}
