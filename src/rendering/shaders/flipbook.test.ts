import { describe, expect, it } from 'vitest';
import { flipAt, flipCorner } from './flipbook';

describe('a sheet of pictures', () => {
  const once = { columns: 8, rows: 6, frames: 48 } as const;
  const round = { columns: 8, rows: 6, frames: 46, round: true } as const;

  it('goes from one picture to the next without a jump', () => {
    for (const sheet of [once, round]) {
      let before = flipAt(sheet, 0);
      for (let t = 0.01; t < 130; t += 0.01) {
        const [a, b, share] = flipAt(sheet, t);
        // How much of a picture there is changes only as fast as the time.
        const weight = (k: number, [p, q, s]: readonly [number, number, number]): number => (p === k ? 1 - s : 0) + (q === k ? s : 0);
        for (const k of new Set([a, b, before[0], before[1]])) expect(Math.abs(weight(k, [a, b, share]) - weight(k, before))).toBeLessThan(0.021);
        before = [a, b, share];
      }
    }
  });

  it('stays at its last picture, or begins again with the first', () => {
    expect(flipAt(once, 500)).toEqual([47, 47, 0]);
    expect(flipAt(once, -3)).toEqual([0, 1, 0]);
    expect(flipAt(round, 45.5)).toEqual([45, 0, 0.5]);
    expect(flipAt(round, -0.25)).toEqual([45, 0, 0.75]);
  });

  it('finds every picture at a place of its own', () => {
    const corners = new Set(Array.from({ length: 48 }, (_, k) => flipCorner(once, k).join(' ')));
    expect(corners.size).toBe(48);
    expect(flipCorner(once, 9)).toEqual([1 / 8, 1 / 6]);
  });
});
