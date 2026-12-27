import { describe, expect, it } from 'vitest';
import { addDays, dayOf, dayWords, fullWeeks, isDay, weekOf } from './days';

describe('days', () => {
  it('are those of the player’s own calendar', () => {
    expect(dayOf(new Date(2026, 11, 27, 0, 0, 1))).toBe('2026-12-27');
    expect(dayOf(new Date(2026, 11, 27, 23, 59, 59))).toBe('2026-12-27');
    expect(dayOf(new Date(2027, 0, 3))).toBe('2027-01-03');
  });

  it('go over months, years and the change of the clocks', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-27', 2)).toBe('2027-03-29');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(weekOf('2026-12-27')).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']);
    expect(weekOf('2026-12-28')[0]).toBe('2026-12-28');
  });

  it('have words, and nonsense is none', () => {
    expect(dayWords('2026-12-27')).toBe('27 December');
    expect(dayWords('2026-12-27', true)).toBe('Sunday 27 December');
    for (const nonsense of ['', 'today', '2026-13-40', '27.12.2026']) expect(isDay(nonsense), nonsense).toBe(false);
  });

  it('make full weeks', () => {
    const week = Object.fromEntries(weekOf('2026-12-27').map((d) => [d, {}]));
    expect(fullWeeks({})).toBe(0);
    expect(fullWeeks(week)).toBe(1);
    // Seven days in a row that are of two weeks are none.
    expect(fullWeeks(Object.fromEntries(Array.from({ length: 7 }, (_, i) => [addDays('2026-12-23', i), {}])))).toBe(0);
    expect(fullWeeks({ ...week, ...Object.fromEntries(weekOf('2027-01-01').map((d) => [d, {}])), nonsense: {} })).toBe(2);
  });
});
