/**
 * The top of the mist: one tile of soft billows that repeats without a seam. The shaders lay it over
 * the valley three times, large, middling and fine, each drifting at its own pace, so that nothing
 * that repeats is ever seen. A texel holds the height (about −1..1), its slope across and along the
 * tile (height per tile), and the fine streaks the wind combs into it (0..1).
 */

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Gradient noise on a lattice that comes round after `cells`. */
function lattice(cellsX: number, cellsY: number, seed: number): (x: number, y: number) => number {
  const slopes = new Float32Array(cellsX * cellsY * 2);
  let s = (seed * 2654435761) >>> 0 || 1;
  for (let i = 0; i < cellsX * cellsY; i++) {
    s = (Math.imul(s ^ (s >>> 15), s | 1) + 0x6d2b79f5) >>> 0;
    const a = (s / 4294967296) * Math.PI * 2;
    slopes[i * 2] = Math.cos(a);
    slopes[i * 2 + 1] = Math.sin(a);
  }
  return (u, v) => {
    const x = u * cellsX;
    const y = v * cellsY;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const x0 = ((i % cellsX) + cellsX) % cellsX;
    const y0 = ((j % cellsY) + cellsY) % cellsY;
    const x1 = (x0 + 1) % cellsX;
    const y1 = (y0 + 1) % cellsY;
    const at = (cx: number, cy: number, dx: number, dy: number): number => {
      const k = (cy * cellsX + cx) * 2;
      return slopes[k]! * dx + slopes[k + 1]! * dy;
    };
    const wx = fade(fx);
    return 1.5 * mix(mix(at(x0, y0, fx, fy), at(x1, y0, fx - 1, fy), wx), mix(at(x0, y1, fx, fy - 1), at(x1, y1, fx - 1, fy - 1), wx), fade(fy));
  };
}

export interface Relief {
  readonly n: number;
  /** Four numbers a texel: height, slope across, slope along, streaks. */
  readonly data: Float32Array;
}

/** Builds the tile, giving the page a breath every few rows. */
export async function buildRelief(seed: number, n: number, breathe: () => Promise<void>): Promise<Relief> {
  const bend = [lattice(3, 3, seed + 1), lattice(3, 3, seed + 2)] as const;
  // Few lumps across the tile, more along it: mist lies in long rolls across the wind.
  const octaves = [
    { noise: lattice(4, 7, seed + 11), share: 1, puffs: 0.35 },
    { noise: lattice(9, 15, seed + 12), share: 0.46, puffs: 0.6 },
    { noise: lattice(19, 31, seed + 13), share: 0.2, puffs: 0.7 },
    { noise: lattice(41, 63, seed + 14), share: 0.085, puffs: 0.6 },
  ];
  const combed = [lattice(7, 44, seed + 21), lattice(15, 97, seed + 22)] as const;
  const height = new Float32Array(n * n);
  const streaks = new Float32Array(n * n);
  let sum = 0;
  for (let y = 0; y < n; y++) {
    if (y % 24 === 23) await breathe();
    for (let x = 0; x < n; x++) {
      const u = x / n;
      const v = y / n;
      const bu = u + 0.05 * bend[0](u, v);
      const bv = v + 0.05 * bend[1](u, v);
      let h = 0;
      for (const o of octaves) {
        const k = o.noise(bu, bv);
        // Round tops with creases between them, as mist has where it is pushed together.
        h += o.share * mix(k, Math.abs(k) * 1.9 - 0.52, o.puffs);
      }
      height[y * n + x] = h;
      sum += h;
      const c = combed[0](bu, bv) * 0.65 + combed[1](bu, bv) * 0.45;
      streaks[y * n + x] = Math.min(1, Math.max(0, 0.5 + c * 0.75));
    }
  }
  const mean = sum / (n * n);
  let most = 0;
  for (let i = 0; i < height.length; i++) most = Math.max(most, Math.abs((height[i]! -= mean)));
  const data = new Float32Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const at = (i: number, j: number): number => height[(((j % n) + n) % n) * n + (((i % n) + n) % n)]! / most;
      const o = (y * n + x) * 4;
      data[o] = at(x, y);
      data[o + 1] = ((at(x + 1, y) - at(x - 1, y)) / 2) * n;
      data[o + 2] = ((at(x, y + 1) - at(x, y - 1)) / 2) * n;
      data[o + 3] = streaks[y * n + x]!;
    }
  }
  return { n, data };
}

/** Reads the tile in plain numbers, as the graphics card does (for the CPU and the tests). */
export function reader(tile: Relief): (u: number, v: number, channel?: 0 | 1 | 2 | 3) => number {
  const { n, data } = tile;
  return (u, v, channel = 0) => {
    const x = u * n - 0.5;
    const y = v * n - 0.5;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const at = (a: number, b: number): number => data[((((b % n) + n) % n) * n + (((a % n) + n) % n)) * 4 + channel]!;
    return mix(mix(at(i, j), at(i + 1, j), x - i), mix(at(i, j + 1), at(i + 1, j + 1), x - i), y - j);
  };
}
