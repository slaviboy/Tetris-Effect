import { beforeEach, describe, expect, it } from 'vitest';
import { addOwn } from '../../app/ownModes';
import { ACHIEVEMENTS } from '../../progress/achievements';
import { defaultSettings } from '../../settings/schema';
import { getSettings, replaceSettings } from '../../settings/store';
import { emptyProgress, type Progress } from '../../storage/repositories';
import { latest, nearest, playedModes, shareOf, wayOf } from './progressFacts';

const of = (id: string) => ACHIEVEMENTS.find((a) => a.id === id)!;
let p: Progress;
beforeEach(() => {
  replaceSettings(defaultSettings());
  p = emptyProgress();
});

describe('how far an achievement is', () => {
  it('is said in numbers, in minutes, or not at all', () => {
    expect(wayOf(of('lines.1000'), 340)).toBe('340 of 1,000');
    expect(wayOf(of('lines.100'), 340)).toBe('100 of 100');
    expect(wayOf(of('zen'), 150_000)).toBe('2 of 60 min');
    expect(wayOf(of('quad'), 0)).toBe('');
  });

  it('is all of it once it is earned, whatever the number says now', () => {
    p.all.sum.lines = 50;
    expect(shareOf(of('lines.100'), p)).toBe(0.5);
    p.achievements['lines.100'] = '2027-01-01T10:00:00Z';
    expect(shareOf(of('lines.100'), p)).toBe(1);
  });
});

describe('what to go for next', () => {
  it('is what the player has come closest to', () => {
    p.all.sum.lines = 90;
    p.all.best.combo = 4;
    p.achievements.quad = 'earlier';
    expect(nearest(p, 2).map((a) => a.id)).toEqual(['lines.100', 'combo.8']);
  });

  it('is there for a beginner as well, beginning with what is easy', () => {
    const first = nearest(p, 4);
    expect(first).toHaveLength(4);
    expect(first.every((a) => a.xp === 100)).toBe(true);
  });
});

describe('what was done last', () => {
  it('comes first', () => {
    p.achievements = { quad: '2027-01-01T10:00:00Z', jelly: '2027-01-03T10:00:00Z', tspin: '2027-01-02T10:00:00Z', gone: '2027-01-09T10:00:00Z' };
    expect(latest(p, 2).map((a) => a.id)).toEqual(['jelly', 'tspin']);
  });
});

describe('the table of the modes', () => {
  const counts = (games: number, timeMs: number) => ({ sum: { games, timeMs }, best: {}, fastest: {}, last: null });

  it('has every mode that was played, the one with the most time first', () => {
    p.modes = { marathon: counts(3, 5000), jelly: counts(1, 90_000), zen: counts(0, 0), daily: counts(2, 7000), practice: counts(1, 100) };
    expect(playedModes(p, getSettings()).map((r) => r.mode.id)).toEqual(['jelly', 'daily', 'marathon', 'practice']);
  });

  it('calls modes of the player’s own by their names, and leaves out what is there no more', () => {
    const own = addOwn({ name: 'Tuesday night' });
    p.modes = { [`custom:${own.id}`]: counts(4, 100), 'custom:deleted': counts(9, 900), 'a mode of the future': counts(1, 1) };
    expect(playedModes(p, getSettings()).map((r) => r.mode.name)).toEqual(['Tuesday night']);
  });
});
