import { seeded } from '@prismfall/sdk';
import { clamp01, num, type Real } from './maths';

/**
 * The relief everything in the country is made from: one square of ground that repeats without a
 * seam, computed once when the world is built. Shaders read it as a texture and the CPU reads the
 * same numbers in the same way (linear between texels), so a lamp stands exactly where the dots of
 * the hill under it are drawn.
 *
 * Four fields share it: soft hills, mountain ridges cut by erosion, a net of cracks, and a second
 * set of soft shapes for snow drifts and cloud.
 */

/** World units along one side of the tile. */
export const TILE = 1024;

export interface LandTile {
  /** Texels along one side. */
  readonly n: number;
  /** Four numbers a texel: hills −1..1, ridges 0..1, distance to the nearest crack 0..1, drifts −1..1. */
  readonly data: Float32Array;
}

export interface TileSample {
  readonly hills: Real;
  readonly ridge: Real;
  readonly crack: Real;
  readonly drift: Real;
}
/** Reads the tile at a place along the line and away from it. */
export type TileReader = (s: Real, a: Real) => TileSample;

/** Gradient noise that repeats after a whole number of cells, with its slope. */
export class RepeatingNoise {
  private readonly perm = new Uint8Array(512);
  private readonly gx = new Float32Array(256);
  private readonly gy = new Float32Array(256);
  /** The last sample: its value (about −1..1) and its slope along each axis, per cell. */
  value = 0;
  dx = 0;
  dy = 0;

  constructor(seed: number) {
    const rnd = seeded(seed);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [p[i], p[j]] = [p[j]!, p[i]!];
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255]!;
    for (let i = 0; i < 256; i++) {
      const a = rnd() * Math.PI * 2;
      this.gx[i] = Math.cos(a);
      this.gy[i] = Math.sin(a);
    }
  }

  /** Samples at (x, y) cells; the pattern repeats every `period` cells (at most 256) both ways. */
  at(x: number, y: number, period: number): this {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const x0 = ((xi % period) + period) % period;
    const y0 = ((yi % period) + period) % period;
    const x1 = (x0 + 1) % period;
    const y1 = (y0 + 1) % period;
    const h00 = this.perm[x0 + this.perm[y0]!]!;
    const h10 = this.perm[x1 + this.perm[y0]!]!;
    const h01 = this.perm[x0 + this.perm[y1]!]!;
    const h11 = this.perm[x1 + this.perm[y1]!]!;
    const { gx, gy } = this;
    const a = gx[h00]! * fx + gy[h00]! * fy;
    const b = gx[h10]! * (fx - 1) + gy[h10]! * fy;
    const c = gx[h01]! * fx + gy[h01]! * (fy - 1);
    const d = gx[h11]! * (fx - 1) + gy[h11]! * (fy - 1);
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const du = 30 * fx * fx * (fx * (fx - 2) + 1);
    const dv = 30 * fy * fy * (fy * (fy - 2) + 1);
    const k = a - b - c + d;
    this.value = (a + u * (b - a) + v * (c - a) + u * v * k) * 1.4;
    this.dx = (gx[h00]! + u * (gx[h10]! - gx[h00]!) + v * (gx[h01]! - gx[h00]!) + u * v * (gx[h00]! - gx[h10]! - gx[h01]! + gx[h11]!) + du * (b - a + v * k)) * 1.4;
    this.dy = (gy[h00]! + u * (gy[h10]! - gy[h00]!) + v * (gy[h01]! - gy[h00]!) + u * v * (gy[h00]! - gy[h10]! - gy[h01]! + gy[h11]!) + dv * (c - a + u * k)) * 1.4;
    return this;
  }

  /** Several sizes of the same noise added up, each half as large. */
  fbm(x: number, y: number, period: number, octaves: number, gain = 0.5): number {
    let sum = 0;
    let amp = 1;
    let norm = 0;
    let f = 1;
    for (let o = 0; o < octaves; o++) {
      sum += this.at(x * f + o * 0.37, y * f + o * 0.61, period * f).value * amp;
      norm += amp;
      amp *= gain;
      f *= 2;
    }
    return sum / norm;
  }

  /**
   * Ridges as water and ice leave them: each finer set of ridges is shifted along the slope of the
   * coarser ones and dies out in the valleys, so spurs run down from the crests and the valley
   * floors stay smooth.
   */
  eroded(x: number, y: number, period: number, octaves: number, warp = 0.16, gain = 0.52): number {
    let sum = 0;
    let amp = 1;
    let f = 1;
    let sx = 0;
    let sy = 0;
    for (let o = 0; o < octaves; o++) {
      const n = this.at((x + warp * sx) * f, (y + warp * sy) * f, period * f);
      sum += amp * (1 - Math.abs(n.value));
      sx += amp * n.dx * -n.value;
      sy += amp * n.dy * -n.value;
      f *= 2;
      amp *= gain * clamp01(sum * 0.62);
    }
    return sum;
  }
}

/** Distance to the nearest edge between the cells of a jittered grid (0 on an edge), repeating every `period` cells. */
function cellEdge(points: Float32Array, period: number, x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let first = 9;
  let second = 9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = xi + i;
      const cy = yi + j;
      const at = ((((cy % period) + period) % period) * period + (((cx % period) + period) % period)) * 2;
      const d = Math.hypot(cx + points[at]! - x, cy + points[at + 1]! - y);
      if (d < first) {
        second = first;
        first = d;
      } else if (d < second) second = d;
    }
  }
  return second - first;
}

/** Scales a channel so that its lowest value becomes `lo` and its highest `hi`. */
function stretchChannel(data: Float32Array, channel: number, lo: number, hi: number): void {
  let min = Infinity;
  let max = -Infinity;
  for (let i = channel; i < data.length; i += 4) {
    min = Math.min(min, data[i]!);
    max = Math.max(max, data[i]!);
  }
  const k = (hi - lo) / Math.max(1e-6, max - min);
  for (let i = channel; i < data.length; i += 4) data[i] = lo + (data[i]! - min) * k;
}

/** Smooths a channel over its neighbours (weights 1 4 6 4 1 both ways, `times` over); it goes on repeating without a seam. */
function soften(data: Float32Array, n: number, channel: number, times: number): void {
  const line = new Float32Array(n);
  for (let t = 0; t < times; t++) {
    for (const [along, across] of [[4, n * 4], [n * 4, 4]] as const) {
      for (let j = 0; j < n; j++) {
        const start = j * across + channel;
        for (let i = 0; i < n; i++) line[i] = data[start + i * along]!;
        for (let i = 0; i < n; i++) {
          const near = line[(i + 1) % n]! + line[(i + n - 1) % n]!;
          const far = line[(i + 2) % n]! + line[(i + n - 2) % n]!;
          data[start + i * along] = (line[i]! * 6 + near * 4 + far) / 16;
        }
      }
    }
  }
}

/** Computes the tile, letting the browser breathe between slices (`rest`). */
export async function buildLandTile(seed: number, n = 512, rest: () => Promise<void> = () => Promise.resolve()): Promise<LandTile> {
  const data = new Float32Array(n * n * 4);
  const hills = new RepeatingNoise(seed * 31 + 7);
  const ridges = new RepeatingNoise(seed * 57 + 11);
  const drifts = new RepeatingNoise(seed * 83 + 5);
  const CELLS = 20;
  const rnd = seeded(seed * 101 + 3);
  const points = new Float32Array(CELLS * CELLS * 2);
  for (let i = 0; i < points.length; i++) points[i] = 0.08 + rnd() * 0.84;
  for (let j = 0; j < n; j++) {
    const v = j / n;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const o = (j * n + i) * 4;
      data[o] = hills.fbm(u * 8, v * 8, 8, 4, 0.45);
      // The finest spurs are about twenty units apart: the ground's own mesh can still follow them far away.
      data[o + 1] = ridges.eroded(u * 6, v * 6, 6, 4, 0.16, 0.56);
      // The cracks wander: their net is bent by the hills' own noise.
      const bend = data[o]! * 0.5;
      data[o + 2] = cellEdge(points, CELLS, u * CELLS + bend, v * CELLS - bend);
      data[o + 3] = drifts.fbm(u * 10, v * 10, 10, 5, 0.52);
    }
    if (j % 48 === 47) await rest();
  }
  // Snow lies rounded on a crest. (And a knife's edge would show as saw teeth in the ground's far, wide mesh.)
  soften(data, n, 1, Math.max(1, Math.round((3 * n) / 512)));
  stretchChannel(data, 0, -1, 1);
  stretchChannel(data, 1, 0, 1);
  stretchChannel(data, 2, 0, 1);
  stretchChannel(data, 3, -1, 1);
  return { n, data };
}

/** Reads the tile on the CPU as the shaders do: linear between the four texels around, repeating. */
export function tileReader(tile: LandTile): TileReader {
  const { n, data } = tile;
  const read = (x: number, y: number, c: number): number => data[(y * n + x) * 4 + c]!;
  return (s, a) => {
    const u = (s.div(TILE).fract() as unknown as { value: number }).value * n - 0.5;
    const v = (a.div(TILE).fract() as unknown as { value: number }).value * n - 0.5;
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fu = u - i;
    const fv = v - j;
    const i0 = (i + n) % n;
    const j0 = (j + n) % n;
    const i1 = (i0 + 1) % n;
    const j1 = (j0 + 1) % n;
    const at = (c: number): Real => {
      const top = read(i0, j0, c) * (1 - fu) + read(i1, j0, c) * fu;
      const low = read(i0, j1, c) * (1 - fu) + read(i1, j1, c) * fu;
      return num(top * (1 - fv) + low * fv);
    };
    return { hills: at(0), ridge: at(1), crack: at(2), drift: at(3) };
  };
}
