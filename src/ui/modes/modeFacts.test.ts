import { describe, expect, it } from 'vitest';
import { emptyStats } from '../../game/core/types';
import { ownVariant } from '../../app/ownModes';
import { getMode, minutesOf, MODES } from '../../game/modes/modes';
import { PLAIN_RECIPE } from '../../game/modes/recipe';
import { defaultSettings, type OwnMode } from '../../settings/schema';
import { replaceSettings } from '../../settings/store';
import type { HighScoreEntry } from '../../storage/repositories';
import { bestOfEach, minutesText, resultText, runText, scoredModes } from './modeFacts';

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
  it('tells of a run in which drops went through blocks, and nothing of it otherwise', () => {
    const run = { lines: 40, level: 5, stats: emptyStats() };
    expect(runText(run)).toBe('40 lines, level 5');
    expect(runText({ ...run, stats: { ...run.stats, through: 12 } })).toBe('40 lines, level 5, 12 through blocks');
    // Runs from before there was this have no such number.
    const { through: _, ...before } = emptyStats();
    expect(runText({ ...run, stats: before as typeof run.stats })).toBe('40 lines, level 5');
  });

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
    const scored = scoredModes([
      run('jelly:runny', 1, 1, '2026-12-21T10:00:00.000Z'),
      run('jelly:soft+power.on', 1, 1, '2026-12-22T10:00:00.000Z'),
      run('jelly:soft', 10, 1, '2026-12-01T10:00:00.000Z'),
      run('jelly:soft', 40, 1, '2026-12-01T10:00:00.000Z'),
      run('sprint:40', 1, 5000),
    ]);
    expect(scored.map((m) => m.key)).toEqual(['sprint', 'jelly']);
    expect(scored[1]?.tables.map((t) => t.variantId)).toEqual(['soft', 'soft+power.on', 'runny']);
    expect(scored[1]?.tables[0]?.runs.map((r) => r.score)).toEqual([40, 10]);
  });

  it('lists the best run of every day, the last day first, and of every code as they were played', () => {
    const scored = scoredModes([
      run('daily:2026-12-26', 50),
      run('daily:2026-12-27', 10),
      run('daily:2026-12-27', 30),
      // Caught up with later: it stands with its day all the same.
      run('daily:2026-12-24', 70, 1, '2026-12-27T20:00:00.000Z'),
      run('random:K7QDM', 5, 1, '2026-12-20T10:00:00.000Z'),
      run('random:7JF9Q', 6, 1, '2026-12-22T10:00:00.000Z'),
    ]);
    expect(scored.map((m) => [m.key, m.mode.name, m.tables.length])).toEqual([['daily', 'Daily challenge', 1], ['random', 'Random challenge', 1]]);
    expect(scored[0]?.tables[0]?.runs.map((r) => r.score)).toEqual([30, 50, 70]);
    expect(scored[1]?.tables[0]?.runs.map((r) => r.score)).toEqual([6, 5]);
  });

  it('gives each mode of the player’s own a place, with the table of its present rules first', () => {
    const mode = (id: string, name: string): OwnMode => ({ id, name, created: 0, recipe: PLAIN_RECIPE as OwnMode['recipe'], stageId: '', blocks: 'stage', pieceColors: false });
    const [a, b] = [mode('a1', 'Pudding'), mode('b2', 'Attic')];
    replaceSettings({ ...defaultSettings(), creator: { levels: [], modes: [a, b] } });
    const scored = scoredModes([
      run('custom:a1~old', 90, 1, '2026-12-24T10:00:00.000Z'),
      run(`custom:${ownVariant(a)}`, 10, 1, '2026-12-01T10:00:00.000Z'),
      run(`custom:${ownVariant(a)}`, 20, 1, '2026-12-02T10:00:00.000Z'),
      run(`custom:${ownVariant(b)}`, 5),
      run('marathon:standard', 1),
    ]);
    expect(scored.map((m) => [m.key, m.mode.name])).toEqual([['marathon', 'Marathon'], ['custom:b2', 'Attic'], ['custom:a1', 'Pudding']]);
    expect(scored[2]?.tables.map((t) => t.variantId)).toEqual([ownVariant(a), 'a1~old']);
    expect(scored[2]?.tables[0]?.runs.map((r) => r.score)).toEqual([20, 10]);
    replaceSettings(defaultSettings());
  });
});
