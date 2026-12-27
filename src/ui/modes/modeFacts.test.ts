import { describe, expect, it } from 'vitest';
import { emptyStats } from '../../game/core/types';
import { getMode, minutesOf, MODES } from '../../game/modes/modes';
import type { HighScoreEntry } from '../../storage/repositories';
import { bestOfEach, minutesText, resultText, tablesOf } from './modeFacts';

let id = 0;
const run = (key: string, score: number, timeMs = 60_000, date = '2026-12-20T10:00:00.000Z'): HighScoreEntry => ({
  id: String(++id),
  key,
  score,
  timeMs,
  lines: 40,
  level: 3,
  stageId: 'luminous-tide',
  date,
  seed: 1,
  stats: emptyStats(),
  replayId: null,
});

describe('what the menus tell about a mode', () => {
  it('says how long a game takes in whole minutes', () => {
    expect(minutesText(null)).toBe('As long as you like');
    expect(minutesText([3, 3])).toBe('3 min');
    expect(minutesText([1.5, 3.3])).toBe('2–3 min');
    expect(minutesText([0.3, 0.7])).toBe('1 min');
  });

  it('has something sensible to say for every mode', () => {
    for (const mode of MODES) expect(minutesText(minutesOf(mode, mode.defaultVariant)), mode.id).toMatch(/^(\d+(–\d+)? min|As long as you like)$/);
  });

  it('remembers a race by its time and the others by their score', () => {
    expect(resultText(getMode('sprint'), run('sprint:40', 1, 83_456))).toBe('1:23.45');
    expect(resultText(getMode('jelly'), run('jelly:soft', 12_345))).toBe('12,345');
  });

  it('finds the best run of every table the way its mode is ranked', () => {
    const best = bestOfEach([run('sprint:40', 1, 90_000), run('sprint:40', 1, 70_000), run('survival:rising', 1, 90_000), run('survival:rising', 1, 70_000), run('jelly:soft', 10), run('jelly:soft', 30), run('jelly:runny', 20), run('gone:x', 5)]);
    expect(best.get('sprint:40')?.timeMs).toBe(70_000);
    expect(best.get('survival:rising')?.timeMs).toBe(90_000);
    expect(best.get('jelly:soft')?.score).toBe(30);
    expect(best.get('jelly:runny')?.score).toBe(20);
    expect(best.has('gone:x')).toBe(false);
  });

  it('puts the plain settings of a mode first and then the tables played last', () => {
    const tables = tablesOf([
      run('jelly:runny', 1, 1, '2026-12-21T10:00:00.000Z'),
      run('jelly:soft+power.on', 1, 1, '2026-12-22T10:00:00.000Z'),
      run('jelly:soft', 10, 1, '2026-12-01T10:00:00.000Z'),
      run('jelly:soft', 40, 1, '2026-12-01T10:00:00.000Z'),
      run('sprint:40', 1, 5000),
    ]);
    expect([...tables.keys()]).toEqual(['sprint', 'jelly']);
    expect(tables.get('jelly')?.map((t) => t.variantId)).toEqual(['soft', 'soft+power.on', 'runny']);
    expect(tables.get('jelly')?.[0]?.runs.map((r) => r.score)).toEqual([40, 10]);
  });
});
