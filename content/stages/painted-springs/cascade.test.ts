import { describe, expect, it } from 'vitest';
import { basinSchema, bearing, createBasin, EYE } from './basin';
import { seedSpill, springsCascade } from './cascade';

const basin = createBasin(basinSchema.parse({}));
const { mound } = basin;
const p = springsCascade.schema.parse({});
const n = 8000;
const s = seedSpill(basin, p, n);
const each = Array.from({ length: s.count }, (_, i) => ({
  x: s.positions[i * 3]!, y: s.positions[i * 3 + 1]!, z: s.positions[i * 3 + 2]!,
  out: [s.extra[i * 4]!, s.extra[i * 4 + 1]!] as const,
  back: s.extra[i * 4 + 2]!, fall: s.extra[i * 4 + 3]!, heat: s.extraB[i * 4 + 1]!, rate: s.extraB[i * 4 + 3]!,
}));

describe('the water on the steps', () => {
  it('finds a place for every dot', () => {
    expect(s.count).toBe(n);
    for (const a of [s.positions, s.sizes, s.extra, s.extraB]) expect(a.every(Number.isFinite)).toBe(true);
  });

  it('runs to a lip, over it, and falls to the next step', () => {
    for (const d of each) {
      const { r, angle } = mound.polar(d.x, d.z);
      const k = mound.steps.findIndex(([y]) => Math.abs(y + mound.lipHeight + 0.06 - d.y) < 1e-3);
      expect(k).toBeGreaterThanOrEqual(0);
      expect(r).toBeCloseTo(mound.lip(k, angle), 2);
      // It lands on the next step, and has come from its own.
      const below = mound.steps[k + 1]?.[0] ?? mound.foot;
      expect(d.y - 0.06 - d.fall).toBeCloseTo(below, 3);
      expect(d.fall).toBeGreaterThan(0.5);
      expect(d.back).toBeGreaterThan(0);
      const start = mound.polar(d.x - d.out[0] * d.back, d.z - d.out[1] * d.back);
      expect(mound.level(start.r, start.angle)).toBeGreaterThan(below);
      expect(Math.hypot(d.out[0], d.out[1])).toBeCloseTo(1, 4);
    }
  });

  it('is cooler with every fall', () => {
    const byHeight = new Map<number, number[]>();
    for (const d of each) byHeight.set(d.y, [...(byHeight.get(d.y) ?? []), d.heat]);
    const means = [...byHeight.entries()].sort((a, b) => b[0] - a[0]).map(([, h]) => h.reduce((a, b) => a + b, 0) / h.length);
    expect(means.length).toBeGreaterThan(10);
    for (let i = 1; i < means.length; i++) expect(means[i]).toBeLessThan(means[i - 1]!);
  });

  it('keeps mostly to the streams that stain the stone', () => {
    const wet = each.filter((d) => {
      const { r, angle } = mound.polar(d.x, d.z);
      return mound.wet(r, angle) > 0.25;
    }).length;
    const anywhere = Array.from({ length: 400 }, (_, i) => mound.wet(80, ((i / 400) * 200 - 100) * (Math.PI / 180))).filter((w) => w > 0.25).length / 400;
    expect(wet / n).toBeGreaterThan(p.gathered * 0.85);
    expect(anywhere).toBeLessThan(0.6);
  });

  it('is fine, unhurried, and off to the right of the board', () => {
    for (const [i, d] of each.entries()) {
      const pixels = (s.sizes[i]! / Math.hypot(d.x - EYE.x, d.y - EYE.y, d.z - EYE.z)) * 1410;
      expect(pixels).toBeGreaterThan(1.3);
      expect(pixels).toBeLessThan(3.1);
      expect(1 / d.rate).toBeGreaterThan(2);
      expect(bearing(d.x, d.z).azimuth).toBeGreaterThan(7.9);
    }
    // The most of it well clear of the board.
    expect(each.filter((d) => bearing(d.x, d.z).azimuth > 18).length / n).toBeGreaterThan(0.7);
  });
});
