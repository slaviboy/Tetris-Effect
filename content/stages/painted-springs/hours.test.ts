import { describe, expect, it } from 'vitest';
import { asSeenAt, atHour, graded, hourWeights, linearHours, NIGHT, restOf, zHours } from './hours';
import { springsSchema } from './shared';
import { light, type Rgb } from './thermal';

const days = Array.from({ length: 101 }, (_, i) => i / 100);
const brightest = (c: Rgb): number => Math.max(...c);

describe('the hours of a run', () => {
  it('share the light between night, dawn and day, all of it and no more', () => {
    for (const day of days) {
      const w = hourWeights(day);
      for (const v of w) expect(v).toBeGreaterThanOrEqual(0);
      expect(w[0] + w[1] + w[2]).toBeCloseTo(1, 9);
    }
    expect(hourWeights(0)).toEqual([1, 0, 0]);
    expect(hourWeights(1)).toEqual([0, 0, 1]);
    // The dawn is an hour of its own, not a blend of the other two.
    expect(hourWeights(0.5)[1]).toBeGreaterThan(0.95);
  });

  it('pass into each other without a jump', () => {
    const c = linearHours(springsSchema.parse({}).haze);
    const before = { r: 0, g: 0, b: 0 };
    const now = { r: 0, g: 0, b: 0 };
    atHour(c, 0, before);
    expect([before.r, before.g, before.b]).toEqual([...c.night]);
    for (let day = 0.002; day <= 1; day += 0.002) {
      atHour(c, day, now);
      expect(Math.max(Math.abs(now.r - before.r), Math.abs(now.g - before.g), Math.abs(now.b - before.b))).toBeLessThan(0.01);
      Object.assign(before, now);
    }
  });

  it('take a colour for each, and defaults for what is not given', () => {
    const c = zHours('#101020', '#505070', '#f0f0ff').parse({ day: '#ffffff' });
    expect(c).toEqual({ night: '#101020', dawn: '#505070', day: '#ffffff' });
  });
});

describe('the middle of the picture', () => {
  const run = (rest: number, seconds: number, s: Parameters<typeof restOf>[2]): number => {
    for (let t = 0; t < seconds; t += 1 / 60) rest = restOf(rest, 1 / 60, s);
    return rest;
  };
  const menus = { daylight: 1, progress: 0, stackHeight: 0 };

  it('is as bright as the rest where nobody plays', () => {
    expect(run(0, 1, menus)).toBeLessThan(0.4);
    expect(run(0, 4, menus)).toBe(1);
  });

  it('is quiet again within a second when a run begins, and stays so to its end', () => {
    expect(run(1, 0.8, { ...menus, daylight: 0.95 })).toBe(0);
    // Late in a run it is day as in the menus, but a way has been made and blocks lie there.
    expect(run(0, 60, { daylight: 1, progress: 0.9, stackHeight: 0 })).toBe(0);
    expect(run(0, 60, { daylight: 1, progress: 0, stackHeight: 0.2 })).toBe(0);
  });
});

describe('colours as they should be seen', () => {
  // What stands in the picture at night: the sky, the sinter in moonlight, warm water, violet mist.
  const seen: Rgb[] = [light('#0a1030'), light('#232f5f'), light('#40304a'), [0.12, 0.05, 0.03], [0.09, 0.09, 0.13], [0.004, 0.006, 0.014]];

  it('are what the engine’s night makes of the colours the materials are given', () => {
    for (const c of seen)
      for (const day of [0, 0.2, 0.5, 0.8, 1]) {
        const shown = graded(asSeenAt(c, day), day);
        shown.forEach((v, i) => expect(Math.abs(v - c[i]!), `${c.map((x) => x.toFixed(3)).join(' ')} at ${day}`).toBeLessThan(0.006 + c[i]! * 0.06));
      }
  });

  it('need no help by day', () => {
    for (const c of seen) asSeenAt(c, 1).forEach((v, i) => expect(v).toBeCloseTo(c[i]!, 6));
  });

  it('keep their hue when they ask for more than a night can show, and never become a lamp', () => {
    for (const c of [[0.9, 0.5, 0.1], [0.5, 0.8, 1], [1, 0.95, 0.8]] as Rgb[]) {
      const given = asSeenAt(c, 0);
      expect(brightest(given)).toBeLessThanOrEqual(NIGHT.lamp + 1e-9);
      const shown = graded(given, 0);
      expect(brightest(shown)).toBeLessThan(brightest(c));
      const scale = brightest(shown) / brightest(c);
      shown.forEach((v, i) => expect(v / scale / c[i]!).toBeCloseTo(1, 1));
    }
  });
});
