import { describe, expect, it } from 'vitest';
import { emptyStats } from '../../game/core/types';
import { registerBuiltinComponents } from '../../rendering/environments/builtins';
import { registerBuiltinEffects } from '../../rendering/fx/lineClearEffects';
import { resetStageCache } from '../../stages/registry';
import type { HighScoreEntry } from '../../storage/repositories';
import { classicTables, lastTable } from './scores';

// The areas of the Voyage are there when the worlds on their way are.
registerBuiltinComponents();
registerBuiltinEffects();
resetStageCache();

let id = 0;
const run = (key: string, score: number, date = '2026-12-20T10:00:00.000Z'): HighScoreEntry => ({ id: String(++id), key, score, timeMs: 60_000, lines: 40, level: 3, stageId: 'luminous-tide', date, seed: 1, stats: emptyStats(), replayId: null });

describe('the score tables of the classic menus', () => {
  const empty = classicTables([]);

  it('are there from the start for Voyage, Marathon, Sprint and Ultra, each once and with a name', () => {
    expect([...new Set(empty.map((t) => t.mode.id))]).toEqual(['voyage', 'marathon', 'sprint', 'ultra']);
    expect(new Set(empty.map((t) => t.key)).size).toBe(empty.length);
    expect(new Set(empty.map((t) => t.label)).size).toBe(empty.length);
    expect(empty.every((t) => t.table.runs.length === 0)).toBe(true);
    expect(lastTable(empty)).toBe(0);
  });

  it('a mode gets one behind them with its first run, and the runs of the others go where they belong', () => {
    const tables = classicTables([run('sprint:20', 5, '2026-12-21T10:00:00.000Z'), run('jelly:soft', 10, '2026-12-22T10:00:00.000Z'), run('jelly:soft', 30)]);
    expect(tables.slice(0, empty.length).map((t) => t.key)).toEqual(empty.map((t) => t.key));
    expect(tables.find((t) => t.key === 'sprint:20')?.table.runs).toHaveLength(1);
    const own = tables.slice(empty.length);
    expect(own.map((t) => t.key)).toEqual(['jelly:soft']);
    expect(own[0]?.label).toMatch(/^Jelly: ./);
    expect(own[0]?.table.runs.map((r) => r.score)).toEqual([30, 10]);
    // The page opens at the table that was played in last.
    expect(lastTable(tables)).toBe(empty.length);
  });

  it('the challenges of all days stand in one', () => {
    const tables = classicTables([run('daily:2026-12-20', 10), run('daily:2026-12-21', 30)]).slice(empty.length);
    expect(tables.map((t) => t.label)).toEqual(['Daily challenge: The best run of every day']);
    expect(tables[0]?.table.runs).toHaveLength(2);
  });
});
