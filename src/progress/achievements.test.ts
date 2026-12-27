import { describe, expect, it } from 'vitest';
import { MODES } from '../game/modes/modes';
import { emptyProgress } from '../storage/repositories';
import { ACHIEVEMENT_GROUPS, ACHIEVEMENTS, dueAchievements, MODES_TO_SEE, modesSeen } from './achievements';
import { addDays, weekOf } from './days';
import { countsOf } from './record';

const of = (id: string) => ACHIEVEMENTS.find((a) => a.id === id)!;

describe('achievements', () => {
  it('have an id, a name and words of their own', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    expect(new Set(ACHIEVEMENTS.map((a) => a.name)).size).toBe(ACHIEVEMENTS.length);
    for (const a of ACHIEVEMENTS) {
      expect(a.text.endsWith('.'), a.id).toBe(true);
      expect(a.xp, a.id).toBeGreaterThan(0);
      expect(a.goal, a.id).toBeGreaterThan(0);
    }
    for (const { id } of ACHIEVEMENT_GROUPS) expect(ACHIEVEMENTS.some((a) => a.group === id), id).toBe(true);
  });

  it('are there for every mode but Practice', () => {
    for (const mode of MODES) if (mode.id !== 'practice') expect(ACHIEVEMENTS.some((a) => a.mode === mode.id), mode.id).toBe(true);
    expect(MODES.filter((m) => m.id !== 'voyage').length).toBe(MODES_TO_SEE);
  });

  it('are all to be earned by someone who begins', () => {
    const p = emptyProgress();
    expect(dueAchievements(p)).toEqual([]);
    for (const a of ACHIEVEMENTS) expect(a.value(p), a.id).toBe(0);
  });

  it('read what is saved', () => {
    const p = emptyProgress();
    p.all.sum.lines = 120;
    p.all.best.backToBack = 5;
    countsOf(p, 'sprint').fastest['40'] = 100_000;
    countsOf(p, 'sprint').fastest['20'] = 30_000;
    countsOf(p, 'custom:m1').sum.wins = 1;
    expect(dueAchievements(p).map((a) => a.id).sort()).toEqual(['b2b.6', 'lines.100', 'own', 'sprint']);
    p.achievements['lines.100'] = 'earlier';
    expect(dueAchievements(p).map((a) => a.id)).not.toContain('lines.100');
  });

  it('count modes that are in the list, not those that are made', () => {
    const p = emptyProgress();
    for (const key of ['marathon', 'jelly', 'voyage', 'daily', 'random', 'custom:m1']) countsOf(p, key).sum.games = 2;
    countsOf(p, 'zen');
    expect(modesSeen(p)).toBe(2);
  });

  it('know full weeks and Sundays', () => {
    const p = emptyProgress();
    for (const day of weekOf('2026-12-27')) p.days[day] = { won: false };
    expect(of('week').value(p)).toBe(1);
    expect(of('sunday').value(p)).toBe(0);
    p.days[addDays('2026-12-27', -1)] = { won: true };
    expect(of('sunday').value(p)).toBe(0);
    p.days['2026-12-27'] = { won: true };
    expect(of('sunday').value(p)).toBe(1);
  });
});
