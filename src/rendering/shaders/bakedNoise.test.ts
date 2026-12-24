import { describe, expect, it } from 'vitest';
import { NOISE_PERIOD, NOISE_SIZE, noiseAt, noiseValues } from './bakedNoise';

const values = noiseValues();
/** The volume as the graphics card reads it: between texel centres, round every edge. */
function read(x: number, y: number, z: number): number {
  const at = [x, y, z].map((v) => (v / NOISE_PERIOD) * NOISE_SIZE - 0.5);
  const base = at.map(Math.floor) as [number, number, number];
  const part = at.map((v, i) => v - (base[i] as number)) as [number, number, number];
  const wrap = (i: number): number => ((i % NOISE_SIZE) + NOISE_SIZE) % NOISE_SIZE;
  let sum = 0;
  for (let c = 0; c < 8; c++) {
    const o = [c & 1, (c >> 1) & 1, c >> 2] as const;
    const share = o.reduce<number>((k, on, i) => k * (on ? (part[i] as number) : 1 - (part[i] as number)), 1);
    sum += share * (values[(wrap(base[2] + o[2]) * NOISE_SIZE + wrap(base[1] + o[1])) * NOISE_SIZE + wrap(base[0] + o[0])] as number);
  }
  return sum;
}
/** Points spread evenly but without a pattern, within `reach` of the origin. */
const spread = (n: number, reach: number): [number, number, number][] => Array.from({ length: n }, (_, i) => [0.754877666, 0.569840291, 0.430159709].map((step) => (((i + 1) * step) % 1) * 2 * reach - reach) as [number, number, number]);

describe('baked noise', () => {
  it('is a gradient noise: nothing on the lattice, both signs between, never beyond 1', () => {
    for (const [x, y, z] of [[0, 0, 0], [3, -7, 12], [-15, 15, -1]] as const) expect(noiseAt(x, y, z)).toBeCloseTo(0, 12);
    const seen = spread(20000, 15).map((p) => noiseAt(...p));
    expect(Math.max(...seen)).toBeGreaterThan(0.6);
    expect(Math.min(...seen)).toBeLessThan(-0.6);
    expect(Math.max(...seen.map(Math.abs))).toBeLessThan(1.05);
    expect(Math.abs(seen.reduce((a, b) => a + b, 0) / seen.length)).toBeLessThan(0.01);
  });

  it('reads as the noise itself does, near the origin where the worlds use it', () => {
    let worst = 0;
    let sum = 0;
    const points = spread(20000, 6.9);
    for (const p of points) {
      const off = Math.abs(read(...p) - noiseAt(...p));
      worst = Math.max(worst, off);
      sum += off;
    }
    expect(worst).toBeLessThan(0.025);
    expect(sum / points.length).toBeLessThan(0.004);
  });

  it('closes on itself after its period without a seam', () => {
    for (const [x, y, z] of spread(300, 40)) {
      expect(read(x + NOISE_PERIOD, y, z)).toBeCloseTo(read(x, y, z), 5);
      expect(read(x, y, z - NOISE_PERIOD)).toBeCloseTo(read(x, y, z), 5);
    }
    // Across the edge of the volume, and where the lattice closes, it goes no faster than anywhere else.
    const step = (at: number): number => Math.max(...spread(400, 8).map(([, y, z]) => Math.abs(read(at + 0.02, y, z) - read(at - 0.02, y, z))));
    for (const at of [0, NOISE_PERIOD / 2, NOISE_PERIOD, 3.3]) expect(step(at)).toBeLessThan(0.1);
  });
});
