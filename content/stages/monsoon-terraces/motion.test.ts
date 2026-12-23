import { describe, expect, it } from 'vitest';
import { fireflySchema, flashAt } from './fireflies';
import { lanternSchema, riseAt } from './lanterns';
import { lifeOf } from './mist';
import { rainSchema, thrown } from './rain';
import { spillSchema, WAY, wayOf } from './spill';

/** The small motions of this world as plain functions: the shaders work out the same from the clock. */
const steps = Array.from({ length: 201 }, (_, i) => i / 200);

describe('small motions', () => {
  it('let mist come from nothing and go into nothing', () => {
    expect(lifeOf(0)).toBeCloseTo(0, 9);
    expect(lifeOf(1)).toBeCloseTo(0, 9);
    expect(lifeOf(0.5)).toBeCloseTo(1, 9);
    for (let i = 1; i < steps.length; i++) expect(Math.abs(lifeOf(steps[i]!) - lifeOf(steps[i - 1]!))).toBeLessThan(0.05);
    // It is there for most of its way.
    expect(steps.filter((t) => lifeOf(t) > 0.5).length / steps.length).toBeGreaterThan(0.75);
  });

  it('lift a lantern gently and set it down again', () => {
    const { up, down } = lanternSchema.parse({}).rising;
    expect(riseAt(up, down, -1)).toBe(0);
    expect(riseAt(up, down, 0)).toBe(0);
    let most = 0;
    for (let t = 0; t < up + down + 3; t += 1 / 60) {
      const h = riseAt(up, down, t);
      expect(Math.abs(riseAt(up, down, t + 1 / 60) - h) * 60).toBeLessThan(0.5);
      most = Math.max(most, h);
    }
    expect(most).toBeGreaterThan(0.98);
    expect(riseAt(up, down, up * 1.15 + down + 0.01)).toBe(0);
    // Down takes longer than up.
    expect(down).toBeGreaterThan(up);
  });

  it('throw droplets up and let them fall back within half a second', () => {
    const p = rainSchema.parse({});
    for (const u of [p.splash.up, p.landing.up]) {
      const over = (2 * u) / p.gravity;
      expect(thrown(u, p.gravity, over / 2)).toBeCloseTo((u * u) / (2 * p.gravity), 9);
      expect(thrown(u, p.gravity, over)).toBeCloseTo(0, 9);
      expect(thrown(u, p.gravity, over + 0.01)).toBeLessThan(0);
    }
    expect((2 * p.splash.up) / p.gravity).toBeLessThan(0.6);
    // The drop of a landing throws its crown as high as the rice is tall, twice over, and not much more.
    expect((p.landing.up * p.landing.up) / (2 * p.gravity)).toBeGreaterThan(1);
    expect((p.landing.up * p.landing.up) / (2 * p.gravity)).toBeLessThan(2);
  });

  it('light a firefly quickly, dim it slowly and leave it dark for the rest', () => {
    const { lit } = fireflySchema.parse({});
    const dark = steps.filter((t) => flashAt(t, lit) < 0.02).length / steps.length;
    expect(dark).toBeCloseTo(1 - lit, 1);
    const peak = steps.reduce((a, t) => (flashAt(t, lit) > flashAt(a, lit) ? t : a), 0);
    expect(flashAt(peak, lit)).toBeGreaterThan(0.95);
    expect(peak).toBeLessThan(lit / 2);
    expect(flashAt(0, lit)).toBe(0);
    expect(flashAt(1, lit)).toBe(0);
  });

  it('carry a drop over the bank, down in a curve, and up again from the water', () => {
    const [reach, high] = [0.5, 1];
    expect(wayOf(-WAY.over, reach, high).out).toBeLessThan(0);
    expect(wayOf(-WAY.over, reach, high).down).toBe(0);
    expect(wayOf(0, reach, high)).toEqual({ out: 0, down: 0 });
    expect(wayOf(1, reach, high).down).toBeCloseTo(high, 9);
    expect(wayOf(1, reach, high).out).toBeCloseTo(reach, 9);
    // Never a jump from one part of its way to the next, and always on outward.
    for (let u = -WAY.over; u < 1 + WAY.splash; u += 0.01) {
      const [a, b] = [wayOf(u, reach, high), wayOf(u + 0.01, reach, high)];
      expect(b.out).toBeGreaterThanOrEqual(a.out);
      expect(Math.abs(b.down - a.down)).toBeLessThan(0.03);
    }
    // What splashes comes up a little and is back in the water at the end.
    expect(wayOf(1 + WAY.splash / 2, reach, high).down).toBeLessThan(high);
    expect(wayOf(1 + WAY.splash / 2, reach, high).down).toBeGreaterThan(high * 0.8);
    expect(wayOf(1 + WAY.splash, reach, high).down).toBeCloseTo(high, 9);
    expect(spillSchema.parse({}).leaves[0]).toBeGreaterThan(0);
  });
});
