import { describe, expect, it } from 'vitest';
import { levelAt, levelSize, xpFor } from './levels';

describe('levels of a player', () => {
  it('begin at one and take a little more every time, up to a size that stays', () => {
    expect(levelAt(0)).toEqual({ level: 1, into: 0, size: 500 });
    expect(levelAt(499)).toMatchObject({ level: 1, into: 499 });
    expect(levelAt(500)).toEqual({ level: 2, into: 0, size: 600 });
    expect(levelSize(26)).toBe(3000);
    expect(levelSize(500)).toBe(3000);
  });

  it('are found again from any number of points', () => {
    for (let xp = 0; xp < 400_000; xp += 137) {
      const { level, into, size } = levelAt(xp);
      expect(xpFor(level) + into, String(xp)).toBe(xp);
      expect(into).toBeLessThan(size);
      expect(size).toBe(levelSize(level));
    }
  });

  it('take nonsense for nothing', () => {
    expect(levelAt(-50).level).toBe(1);
    expect(levelAt(12.7)).toMatchObject({ level: 1, into: 12 });
  });
});
