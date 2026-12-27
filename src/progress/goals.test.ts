import { describe, expect, it } from 'vitest';
import { addDays } from './days';
import { goalsOf } from './goals';

const days = Array.from({ length: 80 }, (_, i) => addDays('2027-01-01', i));

describe('the goals of a day', () => {
  it('are three, and the same whenever one asks', () => {
    for (const day of days) {
      const goals = goalsOf(day);
      expect(new Set(goals.map((g) => g.id)).size, day).toBe(3);
      expect(goalsOf(day).map((g) => g.id)).toEqual(goals.map((g) => g.id));
      for (const g of goals) expect(g.text, day).not.toMatch(/\.$/);
    }
  });

  it('go round, so that no mode comes twice in a month', () => {
    const modes = days.map((day) => goalsOf(day)[1]!.id);
    expect(new Set(modes).size).toBe(39);
    for (const goal of [0, 2]) expect(new Set(days.slice(0, 40).map((day) => goalsOf(day)[goal]!.id)).size).toBe(9);
  });

  it('count a game for what it was', () => {
    const goal = days.map((day) => goalsOf(day)[1]!)[0]!;
    expect(goal.from({ pieces: 12 }, goal.mode!)).toBe(1);
    expect(goal.from({ pieces: 3 }, goal.mode!)).toBe(0);
    expect(goal.from({ pieces: 50 }, 'practice')).toBe(0);
  });
});
