import { describe, expect, it } from 'vitest';
import { momentsOf, ROW } from './filling';

describe('the row that fills up', () => {
  it('goes from where it was to where it is', () => {
    const moments = momentsOf(100, 150);
    expect(moments.map((m) => m.phase)).toEqual(['still', 'filling', 'still']);
    expect(moments.map((m) => m.fill)).toEqual([2, 5, 5]);
    expect(moments.every((m) => m.level === 1)).toBe(true);
  });

  it('is cleared when it is full, and begins again with what is left', () => {
    const moments = momentsOf(450, 170);
    expect(moments.map((m) => m.phase)).toEqual(['still', 'filling', 'full', 'breaking', 'still', 'filling', 'still']);
    expect(moments.map((m) => m.level)).toEqual([1, 1, 1, 2, 2, 2, 2]);
    expect(moments.at(-1)?.fill).toBeCloseTo((120 / 600) * ROW);
    // A row that is just full leaves nothing to fill.
    expect(momentsOf(450, 50).map((m) => m.phase)).toEqual(['still', 'filling', 'full', 'breaking', 'still', 'still']);
  });

  it('does not count every level of a long way', () => {
    const moments = momentsOf(0, 30_000);
    expect(moments.filter((m) => m.phase === 'full').length).toBe(3);
    expect(moments.at(-1)?.level).toBe(21);
    expect(moments.reduce((ms, m) => ms + m.ms, 0)).toBeLessThan(7000);
  });

  it('stands still for a game that brought nothing', () => {
    expect(momentsOf(300, 0).map((m) => m.fill)).toEqual([6, 6]);
  });
});
