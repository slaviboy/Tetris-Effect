import { describe, expect, it } from 'vitest';
import { utm } from './utm.ts';

describe('places in the grid of a map', () => {
  it('knows where the Eiffel Tower stands', () => {
    const { east, north } = utm(48.8583, 2.2945);
    expect(Math.abs(east - 448252)).toBeLessThan(15);
    expect(Math.abs(north - 5411943)).toBeLessThan(15);
  });

  it('counts from the middle of its zone, where its north is true', () => {
    const p = utm(41.9, 9, 32);
    expect(p.east).toBeCloseTo(500_000, 6);
    expect(p.turned).toBeCloseTo(0, 9);
    // A quarter of the way round the earth is ten thousand kilometres.
    expect(utm(90 - 1e-9, 9, 32).north / 0.9996 / 10_001_965.7).toBeCloseTo(1, 6);
  });

  it('turns to the right on the east side of a zone, and to the left on the other', () => {
    expect(utm(41.9, 12.464, 32).turned).toBeCloseTo(2.31, 1);
    expect(utm(41.9, 5.536, 32).turned).toBeCloseTo(-2.31, 1);
  });

  it('carries on into the next zone: Rome lies in the grid of Milan as well', () => {
    const [here, further] = [utm(41.9, 12.464, 32), utm(41.9, 12.4761, 32)];
    // A kilometre further east is a kilometre in the grid.
    expect(Math.hypot(further.east - here.east, further.north - here.north)).toBeGreaterThan(1000);
    expect(Math.hypot(further.east - here.east, further.north - here.north)).toBeLessThan(1008);
  });
});
