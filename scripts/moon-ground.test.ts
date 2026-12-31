import { describe, expect, it } from 'vitest';
import { Ground, calmed, cratersIn, dug, heightOn, lot, shaved, type Level } from './moon-ground.ts';

const flat = (wide: number, res: number, height: (x: number, y: number) => number = () => 0): Level => {
  const h = new Float32Array(wide * wide);
  for (let j = 0; j < wide; j++) for (let i = 0; i < wide; i++) h[j * wide + i] = height(i * res, -j * res);
  return { res, west: 0, north: 0, wide, high: wide, h };
};

describe('the heights of the Moon', () => {
  it('are read between their points', () => {
    const l = flat(9, 10, (x, y) => x * 0.5 - y * 0.25);
    expect(heightOn(l, 35, -42)).toBeCloseTo(17.5 + 10.5, 4);
  });

  it('are cleaned of what the instrument got wrong, and only of that', () => {
    const l = flat(60, 5, (x) => x * 0.2);
    // A needle of a hundred metres, and a hill as wide as a hill.
    l.h[30 * 60 + 30]! += 100;
    expect(shaved(l, 60, 9)).toBe(1);
    expect(l.h[30 * 60 + 30]!).toBeLessThan(30 * 5 * 0.2 + 16);
    const hill = flat(80, 5, (x, y) => 60 * Math.exp(-((x - 200) ** 2 + (y + 200) ** 2) / 20_000));
    const top = hill.h[40 * 80 + 40]!;
    shaved(hill, 60, 9);
    expect(hill.h[40 * 80 + 40]).toBeCloseTo(top, 0);
    const dash = flat(40, 20);
    dash.h[20 * 40 + 20] = -80;
    expect(calmed(dash)).toBe(1);
    expect(dash.h[20 * 40 + 20]).toBe(0);
  });

  it('tell how high the sunlight goes over a place', () => {
    // A wall two kilometres away, three hundred metres high.
    const g = new Ground([flat(400, 10, (x) => (x > 3000 && x < 3100 ? 300 : 0))]);
    const [x, y] = [1000, -2000];
    // The sun stands to the east, one degree high: its light over the wall comes down to some 265 metres here.
    const t = Math.tan(Math.PI / 180);
    const over = g.over(x, y, 0, 1, 0, t, 60);
    expect(over).toBeGreaterThan(300 - 2000 * t - 12);
    expect(over).toBeLessThan(300 - 2000 * t + 12);
    // To the west there is nothing.
    expect(g.over(x, y, 0, -1, 0, t, 60)).toBe(0);
  });

  it('get craters where the maps are too coarse for them, the same every time', () => {
    expect(lot(3, 4, 5)).toBe(lot(3, 4, 5));
    expect(lot(3, 4, 5)).not.toBe(lot(4, 3, 5));
    const [a, b] = [flat(200, 2.5), flat(200, 2.5)];
    const bright = dug(a, 5, 90, () => 1);
    dug(b, 5, 90, () => 1);
    expect(a.h).toEqual(b.h);
    expect(Math.min(...a.h)).toBeLessThan(-0.5);
    expect(Math.max(...bright)).toBeLessThanOrEqual(1);
    expect(cratersIn).toBeTypeOf('function');
  });
});
