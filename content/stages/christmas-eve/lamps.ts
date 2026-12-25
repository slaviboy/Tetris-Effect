import { seeded } from '@prismfall/sdk';

/** The lamps of the Christmas tree in plain numbers: where they hang on its twigs, and how much of each comes to a needle. */

export interface TreeLamps {
  readonly count: number;
  /** x, y, z in the tree's own space (its foot in the origin, its height 1). */
  readonly at: Float32Array;
  /** Which colour each has: 0 gold, 1 red, 2 green, 3 blue. */
  readonly group: Uint8Array;
}

/** Shares of the four colours. */
const SHARES = [0.64, 0.2, 0.08, 0.08] as const;
const [UPS, ROUND] = [40, 28];

/** Hangs up to `count` lamps on the outermost twigs of a tree whose corners are given, none nearer to another than `apart`. */
export function lampsOf(corners: Float32Array, count: number, apart = 0.0265, seed = 24): TreeLamps {
  const n = corners.length / 3;
  const rnd = seeded(seed);
  // How far the tree reaches out, by height and direction.
  const reach = new Float32Array(UPS * ROUND);
  const cell = (x: number, y: number, z: number): number => {
    const up = Math.min(UPS - 1, Math.max(0, Math.floor(y * UPS)));
    const turn = Math.floor(((Math.atan2(z, x) / (2 * Math.PI) + 1) % 1) * ROUND) % ROUND;
    return up * ROUND + turn;
  };
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [corners[i * 3]!, corners[i * 3 + 1]!, corners[i * 3 + 2]!];
    const k = cell(x, y, z);
    reach[k] = Math.max(reach[k]!, Math.hypot(x, z));
  }
  const at: number[] = [];
  const group: number[] = [];
  const near = new Map<string, number[]>();
  const key = (a: number, b: number, c: number): string => `${a},${b},${c}`;
  for (let tries = 0; tries < count * 60 && group.length < count; tries++) {
    const i = Math.min(n - 1, Math.floor(rnd() * n));
    const [x, y, z] = [corners[i * 3]!, corners[i * 3 + 1]!, corners[i * 3 + 2]!];
    if (y < 0.035 || y > 0.985) continue;
    if (Math.hypot(x, z) < 0.8 * reach[cell(x, y, z)]!) continue;
    const [a, b, c] = [Math.floor(x / apart), Math.floor(y / apart), Math.floor(z / apart)];
    let free = true;
    for (let da = -1; da <= 1 && free; da++)
      for (let db = -1; db <= 1 && free; db++)
        for (let dc = -1; dc <= 1 && free; dc++) for (const k of near.get(key(a + da, b + db, c + dc)) ?? []) if (Math.hypot(at[k * 3]! - x, at[k * 3 + 1]! - y, at[k * 3 + 2]! - z) < apart) free = false;
    if (!free) continue;
    let pick = rnd();
    let g = 0;
    while (g < 3 && pick >= SHARES[g]!) pick -= SHARES[g++]!;
    const list = near.get(key(a, b, c));
    if (list) list.push(group.length);
    else near.set(key(a, b, c), [group.length]);
    // A little outside the twig, so that the needles do not hide it.
    const out = 1 + 0.006 / Math.max(0.02, Math.hypot(x, z));
    at.push(x * out, y, z * out);
    group.push(g);
  }
  return { count: group.length, at: Float32Array.from(at), group: Uint8Array.from(group) };
}

/** How bright each corner is by the lamps near it: four numbers a corner (one for each colour), as roots in bytes. `size`: how far a lamp lights (share of the tree's height). */
export function lampLightOn(corners: Float32Array, lamps: TreeLamps, size = 0.0135): Uint8Array {
  const n = corners.length / 3;
  const out = new Uint8Array(n * 4);
  const far = size * 5;
  const near = new Map<number, number[]>();
  const key = (a: number, b: number, c: number): number => (a + 64) * 65536 + (b + 64) * 256 + (c + 64);
  for (let i = 0; i < lamps.count; i++) {
    const k = key(Math.floor(lamps.at[i * 3]! / far), Math.floor(lamps.at[i * 3 + 1]! / far), Math.floor(lamps.at[i * 3 + 2]! / far));
    const list = near.get(k);
    if (list) list.push(i);
    else near.set(k, [i]);
  }
  const edge = 1 / (1 + (far / size) ** 2);
  const sum = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [corners[i * 3]!, corners[i * 3 + 1]!, corners[i * 3 + 2]!];
    const [a, b, c] = [Math.floor(x / far), Math.floor(y / far), Math.floor(z / far)];
    sum.fill(0);
    for (let da = -1; da <= 1; da++)
      for (let db = -1; db <= 1; db++)
        for (let dc = -1; dc <= 1; dc++) {
          const list = near.get(key(a + da, b + db, c + dc));
          if (!list) continue;
          for (const k of list) {
            const d2 = (lamps.at[k * 3]! - x) ** 2 + (lamps.at[k * 3 + 1]! - y) ** 2 + (lamps.at[k * 3 + 2]! - z) ** 2;
            sum[lamps.group[k]!]! += Math.max(0, 1 / (1 + d2 / (size * size)) - edge);
          }
        }
    for (let g = 0; g < 4; g++) out[i * 4 + g] = Math.round(255 * Math.sqrt(Math.min(1, sum[g]! / 1.6)));
  }
  return out;
}
