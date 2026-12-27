import { describe, expect, it } from 'vitest';
import { emptyStats } from '../game/core/types';
import { getMode, type ModeId } from '../game/modes/modes';
import { emptyProgress, progressSchema, type HighScoreEntry, type Progress } from '../storage/repositories';
import { weekOf } from './days';
import { goalsOf } from './goals';
import { xpFor } from './levels';
import { catchUp, recordGame, type FinishedGame } from './record';
import type { Tally } from './tally';

const AT = new Date(2027, 0, 13, 12);

function game(modeId: ModeId, tally: Tally, more: Partial<FinishedGame> = {}): FinishedGame {
  const mode = modeId === 'daily' || modeId === 'random' || modeId === 'custom' ? { id: modeId, name: modeId, difficulty: 3 as const } : getMode(modeId);
  return { mode, variantId: 'x', key: modeId, stageId: 'moving-sands', outcome: 'gameOver', tally: { games: 1, ...tally }, beaten: false, at: AT, ...more };
}

const sumOf = (p: Progress): number => p.xp;

describe('a finished game', () => {
  it('is worth its lines, its feats and its goal', () => {
    const p = emptyProgress();
    p.modes.marathon = { sum: { games: 3 }, best: { pieces: 90 }, fastest: {}, last: null };
    const gains = recordGame(p, game('marathon', { pieces: 40, lines: 12, quads: 1, tSpins: 2, perfectClears: 0, score: 5000, wins: 1, timeMs: 60_000 }, { outcome: 'complete', beaten: true }));
    expect(gains.parts).toEqual([
      { text: '12 lines', xp: 120 },
      { text: '1 QUAD', xp: 20 },
      { text: '2 T-spins', xp: 40 },
      { text: 'Goal reached', xp: Math.min(120, 50 + 50 * getMode('marathon').difficulty) },
      { text: 'New personal best', xp: 100 },
    ]);
    const all = [...gains.parts, ...gains.goals].reduce((n, g) => n + g.xp, 0);
    expect(gains.xp).toBeGreaterThan(all);
    expect(gains.achievements).toEqual(['quad', 'tspin', 'marathon']);
    expect(gains.from).toBe(0);
    expect(p.xp).toBe(gains.xp);
    expect(p.modes.marathon.fastest.x).toBe(60_000);
    expect(p.stages['moving-sands']).toMatchObject({ plays: 1, bestScore: 5000, bestLines: 12 });
    expect(p.modesPlayed.marathon).toBe(1);
    expect(p.bestByMode.marathon).toBe(5000);
  });

  it('is an achievement only once', () => {
    const p = emptyProgress();
    expect(recordGame(p, game('jelly', { pieces: 200, lines: 80 })).achievements).toContain('jelly');
    expect(recordGame(p, game('jelly', { pieces: 200, lines: 90 })).achievements).not.toContain('jelly');
    expect(p.achievements.jelly).toBe(AT.toISOString());
  });

  it('opens what its level or its achievement brings, and says so once', () => {
    const p = emptyProgress();
    p.xp = xpFor(3) - 50;
    expect(recordGame(p, game('sprint', { pieces: 60, lines: 20 })).extras).toEqual(['blocks.knit']);
    expect(recordGame(p, game('sprint', { pieces: 30, lines: 2 })).extras).toEqual([]);
    expect(recordGame(p, game('zen', { pieces: 300, timeMs: 3_600_000 })).extras).toContain('blocks.lava');
  });

  it('is a first game when something was played', () => {
    const p = emptyProgress();
    const first = (g: FinishedGame): boolean => recordGame(p, g).parts.some((part) => part.text.startsWith('First game'));
    expect(first(game('jelly', { pieces: 3 }))).toBe(false);
    expect(first(game('jelly', { pieces: 30 }))).toBe(true);
    expect(first(game('jelly', { pieces: 30 }))).toBe(false);
    for (const made of ['daily', 'random', 'custom'] as const) expect(first(game(made, { pieces: 30 })), made).toBe(false);
  });

  it('of Practice is counted for itself alone', () => {
    const p = emptyProgress();
    const gains = recordGame(p, game('practice', { pieces: 900, lines: 300, quads: 40, score: 99_999 }));
    expect(gains).toMatchObject({ xp: 0, parts: [], goals: [], achievements: [] });
    expect(sumOf(p)).toBe(0);
    expect(p.all).toEqual({ sum: {}, best: {} });
    expect(p.goals.counts).toEqual({});
    expect(p.modes.practice?.sum.lines).toBe(300);
  });

  it('of a day counts once, and its goal once more', () => {
    const p = emptyProgress();
    const day = (outcome: FinishedGame['outcome'], variantId = '2027-01-13') => recordGame(p, game('daily', { pieces: 60, wins: outcome === 'complete' ? 1 : 0 }, { outcome, variantId })).parts.map((g) => g.text);
    expect(day('quit')).toEqual([]);
    expect(p.days).toEqual({});
    expect(day('gameOver')).toEqual(['Challenge of the day']);
    expect(day('gameOver')).toEqual([]);
    expect(day('complete')).toEqual(['Its goal, for the first time']);
    expect(day('gameOver')).toEqual([]);
    expect(p.days['2027-01-13']).toEqual({ won: true });
    const week = weekOf('2027-01-13');
    for (const d of week.slice(0, 6)) day('gameOver', d);
    expect(day('gameOver', week[6])).toEqual(['Challenge of the day', 'A full week of them']);
  });

  it('brings the goals of the day nearer, and each is reached once', () => {
    const p = emptyProgress();
    const [clear, , other] = goalsOf('2027-01-13');
    const full: Tally = { pieces: 30, lines: 200, quads: 10, tSpins: 10, combo: 9, level: 12, wins: 3, power: 9, bombs: 20, surprises: 9, flips: 9, score: 50_000 };
    const gains = recordGame(p, game('ultra', full));
    expect(gains.goals.map((g) => g.text)).toContain(clear?.text);
    expect(p.goals.day).toBe('2027-01-13');
    expect(p.goals.counts[clear!.id]).toBe(clear!.goal);
    expect(recordGame(p, game('ultra', full)).goals).toEqual([]);
    expect(p.all.sum.goals).toBe(gains.goals.length);
    // The next day begins anew.
    recordGame(p, game('ultra', { pieces: 1 }, { at: new Date(2027, 0, 14, 0, 0, 1) }));
    expect(p.goals.day).toBe('2027-01-14');
    expect(p.goals.counts[other!.id] ?? 0).toBe(0);
  });
});

describe('what was played before there were levels', () => {
  const run = (key: string, more: Partial<HighScoreEntry>): HighScoreEntry => ({ id: key, key, score: 0, timeMs: 1, lines: 0, level: 1, stageId: 'x', date: '2026-01-01', seed: 1, stats: emptyStats(), replayId: null, ...more });
  const lifetime = { ...emptyStats(), games: 60, playTimeMs: 9_000_000, lines: 2400, pieces: 6000, quads: 120, tSpins: 3, tSpinMinis: 1, perfectClears: 0, maxCombo: 9, maxBackToBack: 2 };

  it('is worth what it would have been', () => {
    const p = progressSchema.parse({ version: 1, modesPlayed: { marathon: 40, sprint: 20 }, bestByMode: { marathon: 200_000, sprint: 9000 }, stages: { a: { plays: 4 } } });
    expect(p.seeded).toBe(false);
    catchUp(p, lifetime, [run('marathon:150', { lines: 150, score: 200_000, timeMs: 700_000 }), run('sprint:40', { lines: 40, timeMs: 95_000 }), run('ultra:120', { lines: 50 })], AT);
    expect(p.seeded).toBe(true);
    expect(p.all.sum).toMatchObject({ games: 60, lines: 2400, quads: 120, tSpins: 4 });
    expect(p.all.best).toMatchObject({ combo: 9, lines: 150 });
    expect(p.modes.marathon).toMatchObject({ sum: { games: 40, wins: 1, lines: 150 }, best: { score: 200_000, lines: 150 } });
    expect(Object.keys(p.achievements).sort()).toEqual(['combo.8', 'lines.100', 'lines.1000', 'marathon', 'quad', 'quads.100', 'sprint', 'tspin']);
    expect(p.xp).toBeGreaterThan(24_000 + 2_400);
    // Nothing of it comes again with the next game, not even the first game of a mode.
    const gains = recordGame(p, game('marathon', { pieces: 20, lines: 2 }));
    expect(gains.parts).toEqual([{ text: '2 lines', xp: 20 }]);
    expect(gains.achievements).toEqual([]);
  });

  it('is nothing for a new player', () => {
    const p = progressSchema.parse({});
    catchUp(p, { ...emptyStats(), games: 0, playTimeMs: 0 }, [], AT);
    expect(p).toEqual(emptyProgress());
  });
});
