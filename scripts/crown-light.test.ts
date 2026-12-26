import { describe, expect, it } from 'vitest';
import { openness, openTo, waysRound, type Leafage } from './crown-light.ts';

/** A ball of leaves, evenly filled. */
function ball(radius: number, step: number, area: number): Leafage {
  const at: number[] = [];
  for (let x = -radius; x <= radius; x += step) for (let y = -radius; y <= radius; y += step) for (let z = -radius; z <= radius; z += step) if (Math.hypot(x, y, z) <= radius) at.push(x, y, z);
  return { at: Float32Array.from(at), area: new Float32Array(at.length / 3).fill(area) };
}

describe('how freely the leaves of a crown lie', () => {
  it('looks evenly to all sides', () => {
    const ways = waysRound(40);
    for (const w of ways) expect(Math.hypot(...w)).toBeCloseTo(1, 6);
    for (let c = 0; c < 3; c++) expect(Math.abs(ways.reduce((s, w) => s + w[c]!, 0) / 40)).toBeLessThan(0.02);
  });

  it('is light outside, and most of all on the side that looks out; dark within', () => {
    const crown = ball(1, 0.1, 0.02);
    const o = openness(crown, Float32Array.of(0, 0, 0, 0.95, 0, 0, 0, 0.95, 0), 0.1);
    expect(o[0]).toBeLessThan(0.2);
    expect(o[4]).toBeGreaterThan(0.35);
    expect(openTo(o, 1, [1, 0, 0])).toBeGreaterThan(0.85);
    expect(openTo(o, 1, [-1, 0, 0])).toBeLessThan(0.12);
    expect(openTo(o, 2, [0, 1, 0])).toBeGreaterThan(0.85);
    // The middle has no side it looks out to.
    expect(Math.hypot(o[1]!, o[2]!, o[3]!)).toBeLessThan(0.05);
  });

  it('lets more light through a thin crown', () => {
    const middle = Float32Array.of(0, 0, 0);
    const [thin, dense] = [openness(ball(1, 0.1, 0.004), middle, 0.1), openness(ball(1, 0.1, 0.02), middle, 0.1)];
    expect(thin[0]).toBeGreaterThan(dense[0]! * 1.5);
  });

  it('leaves what stands by itself in the open', () => {
    const o = openness({ at: Float32Array.of(5, 5, 5), area: Float32Array.of(0.1) }, Float32Array.of(0, 0, 0), 0.2);
    expect(o[0]).toBeCloseTo(1, 5);
  });
});
