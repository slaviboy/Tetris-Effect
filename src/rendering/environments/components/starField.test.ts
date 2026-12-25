import { describe, expect, it } from 'vitest';
import { starField } from './starField';

const RAD = Math.PI / 180;
const directions = (positions: Float32Array): [number, number, number][] => Array.from({ length: positions.length / 3 }, (_, i) => [...positions.subarray(i * 3, i * 3 + 3)] as [number, number, number]);

describe('starField', () => {
  const sky = starField(4000, { seed: 5, pole: { azimuth: 128, up: 32 }, ahead: { degrees: 50, share: 0.8 }, far: 1000 });
  const all = directions(sky.positions);

  it('puts every star over the horizon and equally far away', () => {
    for (const [x, y, z] of all) {
      expect(Math.hypot(x, y, z)).toBeCloseTo(1000, 1);
      expect(y).toBeGreaterThan(0);
    }
  });

  it('has most of them where the player looks', () => {
    const inFront = all.filter(([x, , z]) => Math.abs(Math.atan2(x, -z)) < 50 * RAD).length;
    expect(inFront / all.length).toBeGreaterThan(0.75);
  });

  it('is thicker along the Milky Way', () => {
    const pole = [Math.sin(128 * RAD) * Math.cos(32 * RAD), Math.sin(32 * RAD), -Math.cos(128 * RAD) * Math.cos(32 * RAD)] as const;
    // Out of evenly strewn stars a tenth would lie within a tenth of the band's plane.
    const near = all.filter(([x, y, z]) => Math.abs((x * pole[0] + y * pole[1] + z * pole[2]) / 1000) < 0.1).length;
    expect(near / all.length).toBeGreaterThan(0.15);
  });

  it('has a few bright stars and many faint ones, and is the same every time', () => {
    const light = Array.from({ length: 4000 }, (_, i) => Math.max(...sky.colors.subarray(i * 3, i * 3 + 3)));
    expect(light.filter((l) => l > 1).length).toBeGreaterThan(50);
    expect(light.filter((l) => l > 1).length).toBeLessThan(1000);
    expect(light.filter((l) => l < 0.4).length).toBeGreaterThan(2000);
    expect(starField(4000, { seed: 5, pole: { azimuth: 128, up: 32 }, ahead: { degrees: 50, share: 0.8 }, far: 1000 }).positions).toEqual(sky.positions);
  });
});
