import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from '../../progress/achievements';
import { addDays } from '../../progress/days';
import { goalsOf } from '../../progress/goals';
import { EMBLEMS, isTone } from '../modes/emblems';
import { signOf, signOfGoal } from './signs';

describe('signs of achievements and goals', () => {
  it('are laid out in even rows of blocks that have a colour', () => {
    for (const a of ACHIEVEMENTS) {
      const { rows } = signOf(a);
      expect(new Set(rows.map((r) => r.length)).size, a.id).toBe(1);
      for (const letter of rows.join('')) expect(letter === '.' || isTone(letter), `${a.id} "${letter}"`).toBe(true);
    }
  });

  it('are those of the mode where there is one', () => {
    for (const a of ACHIEVEMENTS) if (a.group === 'modes') expect(signOf(a), a.id).toBe(EMBLEMS[a.mode!]);
  });

  it('are not left to chance: whatever has no mode has a sign of its own', () => {
    for (const a of ACHIEVEMENTS) if (!a.mode && a.id !== 'bombs.100') expect(signOf(a), a.id).not.toBe(EMBLEMS.custom);
  });

  it('go with every goal of a day', () => {
    for (let i = 0; i < 40; i++) for (const goal of goalsOf(addDays('2027-01-01', i))) expect(signOfGoal(goal).rows.length, goal.id).toBeGreaterThan(2);
  });
});
