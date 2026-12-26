import { describe, expect, it } from 'vitest';
import { evened, seaFoam } from './sea-foam.ts';

describe('the foam on the sea', () => {
  const foam = seaFoam(192);

  it('is spread evenly, so that a threshold leaves just its share of the water white', () => {
    for (const values of [foam.net, foam.grain]) {
      for (const least of [0.2, 0.5, 0.8]) expect(values.filter((v) => v > least).length / values.length).toBeCloseTo(1 - least, 1);
      for (const v of values) expect(v >= 0 && v <= 1).toBe(true);
    }
    expect([...evened(Float32Array.of(5, 1, 3))].map((v) => Math.round(v * 6))).toEqual([5, 1, 3]);
  });

  it('can be laid beside itself without a seam', () => {
    const { side, net } = foam;
    const step = (ax: number, ay: number, bx: number, by: number): number => Math.abs(net[ay * side + ax]! - net[by * side + bx]!);
    let [inside, over] = [0, 0];
    for (let i = 0; i < side; i++) {
      over += step(side - 1, i, 0, i) + step(i, side - 1, i, 0);
      inside += step(side / 2, i, side / 2 + 1, i) + step(i, side / 2, i, side / 2 + 1);
    }
    expect(over).toBeLessThan(inside * 1.35);
  });

  it('is a net: what lies beside white is mostly white', () => {
    const { side, net } = foam;
    let [white, together] = [0, 0];
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      if (net[y * side + x]! < 0.8) continue;
      white++;
      if (net[y * side + ((x + 1) % side)]! > 0.7) together++;
    }
    expect(together / white).toBeGreaterThan(0.6);
    expect(seaFoam(48).net).toEqual(seaFoam(48).net);
    expect(seaFoam(48, 4).net).not.toEqual(seaFoam(48).net);
  });
});
