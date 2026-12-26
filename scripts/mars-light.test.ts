import { describe, expect, it } from 'vitest';
import { noLonePatches, stands, steppedOut } from './mars-light.ts';

describe('what stands before a light', () => {
  /** A thin wall three metres high, ten metres ahead. */
  const wall = (_x: number, z: number): number => (z < -10 && z > -10.15 ? 3 : 0);

  it('is as high as it looks from the place, however thin it is', () => {
    for (const z of [0, -2, -5.03, -7.77]) expect(Math.abs(stands(wall, [0, 0, z], 0, 0.1, 40, 0.1) - (Math.atan(3 / (10 + z)) * 180) / Math.PI)).toBeLessThan(1.2);
  });

  it('is nothing on the other side of it, and nothing beyond the distance asked for', () => {
    expect(stands(wall, [0, 0, -12], 0, 0.1, 40, 0.1)).toBeLessThan(1);
    expect(stands(wall, [0, 0, 0], 0, 0.1, 8, 0.1)).toBeLessThan(1);
    // To the right of ahead there is no wall that high.
    expect(stands((x) => (x > 4 && x < 4.4 ? 2 : 0), [0, 0, 0], Math.PI / 2, 0.1, 20, 0.1)).toBeCloseTo((Math.atan(2 / 4) * 180) / Math.PI, 0);
  });
});

describe('lone patches of light in the shade', () => {
  it('are filled with the shade round them, but not what touches the sky, and no large one', () => {
    const [W, H] = [30, 20];
    const far = new Float32Array(W * H).fill(1);
    for (let i = 0; i < W; i++) far[i] = NaN;
    const data = new Uint8Array(W * H * 2).fill(200);
    const light = (x0: number, y0: number, x1: number, y1: number): void => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data[(y * W + x) * 2 + 1] = 40;
    };
    light(4, 5, 7, 8); // alone in the shade
    light(10, 1, 20, 3); // the crest, against the sky
    light(12, 8, 26, 18); // a large one
    expect(noLonePatches(data, 2, 1, [W, H], far, 100, 50)).toBe(1);
    const at = (x: number, y: number): number => data[(y * W + x) * 2 + 1]!;
    expect([at(5, 6), at(4, 5), at(12, 2), at(20, 12), at(9, 9)]).toEqual([200, 200, 40, 40, 200]);
    expect(data.filter((_, o) => o % 2 === 0).every((v) => v === 200)).toBe(true);
  });
});

describe('a place on the face of a wall', () => {
  /** A cliff four metres high whose face stands at z = -6 and looks to the viewer. */
  const cliff = (_x: number, z: number): number => (z < -6 ? 4 : 0);

  it('goes out of it before it looks round', () => {
    const [x, y, z] = steppedOut(cliff, [1, 2, -6.3], [0, 0.1, 1], 0.05);
    expect([x, y]).toEqual([1, 2]);
    expect(z).toBeGreaterThanOrEqual(-6.001);
    expect(z).toBeLessThan(-5.9);
    // From there it has the sky before it, and the wall at its back.
    expect(stands(cliff, [x, y, z], Math.PI, 0.05, 20, 0.05)).toBeLessThan(1);
    expect(stands(cliff, [x, y, z], 0, 0.05, 20, 0.05)).toBeGreaterThan(80);
  });

  it('stays where it is on level ground, and deep inside a rock', () => {
    expect(steppedOut(cliff, [1, 4, -9], [0, 1, 0], 0.05)).toEqual([1, 4, -9]);
    expect(steppedOut(cliff, [1, 2, -9], [0, 0, 1], 0.05)).toEqual([1, 2, -9]);
  });
});
