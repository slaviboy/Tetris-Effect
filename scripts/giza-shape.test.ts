import { describe, expect, it } from 'vitest';
import { gilded, isSky, onWall, softened, wallOf, within } from './giza-shape.ts';

describe('a wall of the pyramid laid out flat', () => {
  const wall = wallOf(0, -1, 51.34, 54.2);
  const steep = (51.34 * Math.PI) / 180;

  it('has its foot at the bottom and its tip at the top, as long as the slope is', () => {
    const high = 54.2 * Math.tan(steep);
    const foot = onWall(wall, 0, 0, -54.2);
    foot.forEach((v) => expect(v).toBeCloseTo(0, 9));
    const [right, up, out] = onWall(wall, 0, high, 0);
    expect(right).toBeCloseTo(0, 9);
    expect(up).toBeCloseTo(Math.hypot(54.2, high), 9);
    expect(out).toBeCloseTo(0, 9);
  });

  it('knows right from left for who stands before it, and what stands out of it', () => {
    // Who looks at the wall that faces -z from outside has -x at the right hand.
    expect(onWall(wall, -10, 0, -54.2)[0]).toBeCloseTo(10, 9);
    const [, , out] = onWall(wall, 0, 0, -56.2);
    expect(out).toBeCloseTo(2 * Math.sin(steep), 9);
  });
});

describe('the pictures of the scans', () => {
  it('tell sky from stone', () => {
    expect(isSky(150, 180, 220)).toBe(true);
    expect(isSky(196, 160, 118)).toBe(false);
    // A dark shadow is no sky, however blue.
    expect(isSky(30, 40, 60)).toBe(false);
  });

  it('are evened out over what is known, and only there', () => {
    const [wide, high] = [9, 7];
    const v = new Float32Array(wide * high * 2);
    const known = new Uint8Array(wide * high);
    for (let y = 0; y < high; y++)
      for (let x = 0; x < wide; x++) {
        const o = y * wide + x;
        known[o] = x < 5 ? 1 : 0;
        v.set([x, 3], o * 2);
      }
    const out = softened(v, 2, known, wide, high, 1);
    expect(out[(3 * wide + 2) * 2]).toBeCloseTo(2, 5);
    expect(out[(3 * wide + 2) * 2 + 1]).toBeCloseTo(3, 5);
    // At the edge of what is known only that counts.
    expect(out[(3 * wide + 5) * 2]).toBeCloseTo(4, 5);
    expect(out[(3 * wide + 8) * 2]).toBeNaN();
  });
});

describe("the king's gold", () => {
  it('lies inside its outlines', () => {
    const square = [[0, 0], [2, 0], [2, 2], [0, 2]] as const;
    expect(within(square, 1, 1)).toBeCloseTo(1, 9);
    expect(within(square, 1.75, 1)).toBeCloseTo(0.25, 9);
    expect(within(square, 3, 1)).toBeCloseTo(-1, 9);
  });

  it('is on his headcloth, his beard and his belt, and nowhere on his face', () => {
    expect(gilded(0, 7, -0.2)).toBe(1);
    expect(gilded(0, 4.6, -0.4)).toBe(1);
    expect(gilded(0.05, 9.3, -0.4)).toBe(1);
    expect(gilded(0, 7.9, -0.2)).toBe(0);
    expect(gilded(0.2, 5.6, -0.4)).toBe(0);
    // The belt goes round him in front: what lies as high at his back is stone.
    expect(gilded(0, 4.6, -2.2)).toBe(0);
  });
});
