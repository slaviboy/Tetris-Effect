import { emptyStats } from '../game/core/types';
import type { ModeDefinition } from '../game/modes/modes';
import type { HighScoreEntry, LifetimeStats, ModeCounts, Progress } from '../storage/repositories';
import { dueAchievements } from './achievements';
import { dayOf, fullWeeks } from './days';
import { EXTRAS, isOpen } from './extras';
import { goalsOf } from './goals';
import { addTally, PLAYED, type Tally } from './tally';

/** What a game is worth, in points for the player's level. */
const XP = { line: 10, special: 20, clean: 100, best: 100, first: 150, day: 100, dayWon: 150, week: 300, goal: 100 } as const;

export interface FinishedGame {
  readonly mode: Pick<ModeDefinition, 'id' | 'name' | 'difficulty'>;
  readonly variantId: string;
  /** What its games are counted under: the mode, and each mode of the player's own for itself. */
  readonly key: string;
  readonly stageId: string;
  readonly outcome: 'complete' | 'gameOver' | 'quit';
  readonly tally: Tally;
  /** It is the best run now, and there was another one before. */
  readonly beaten: boolean;
  readonly at: Date;
}

/** Something that brought points. */
export interface Gain {
  readonly text: string;
  readonly xp: number;
}

export interface Gains {
  /** All points before the game; those of the game are the sum of its parts. */
  readonly from: number;
  readonly xp: number;
  /** What was done in the game itself. */
  readonly parts: readonly Gain[];
  /** Goals of the day that were reached with it, in words. */
  readonly goals: readonly Gain[];
  /** Achievements that were earned with it, by id. */
  readonly achievements: readonly string[];
  /** Extras that opened with it, by id. */
  readonly extras: readonly string[];
}

const many = (n: number, one: string, more = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`;

export function countsOf(p: Progress, key: string): ModeCounts {
  return (p.modes[key] ??= { sum: {}, best: {}, fastest: {}, last: null });
}

/** Writes a finished game into what is known of the player, and says what it brought. */
export function recordGame(p: Progress, game: FinishedGame): Gains {
  const { mode, variantId, key, outcome, tally } = game;
  const { pieces = 0, lines = 0, score = 0 } = tally;
  const now = game.at.toISOString();
  const won = outcome === 'complete';

  const counts = countsOf(p, key);
  const isFirst = pieces >= PLAYED && (counts.best.pieces ?? 0) < PLAYED;
  addTally(counts, tally);
  counts.last = now;
  if (won && tally.timeMs !== undefined) counts.fastest[variantId] = Math.min(counts.fastest[variantId] ?? Infinity, tally.timeMs);

  const stage = p.stages[game.stageId] ?? { unlocked: true, completed: false, plays: 0, bestScore: 0, bestLines: 0, lastPlayed: null };
  p.stages[game.stageId] = { ...stage, plays: stage.plays + 1, bestScore: Math.max(stage.bestScore, score), bestLines: Math.max(stage.bestLines, lines), lastPlayed: now };
  p.modesPlayed[mode.id] = (p.modesPlayed[mode.id] ?? 0) + 1;
  p.bestByMode[mode.id] = Math.max(p.bestByMode[mode.id] ?? 0, score);

  const from = p.xp;
  // In Practice everything can be taken back and tried again: it is worth nothing but the practice.
  if (mode.id === 'practice') return { from, xp: 0, parts: [], goals: [], achievements: [], extras: [] };
  const closed = EXTRAS.filter((e) => !isOpen(e, p));
  addTally(p.all, tally);

  const parts: Gain[] = [];
  const give = (text: string, xp: number): void => {
    if (xp > 0) parts.push({ text, xp });
  };
  give(many(lines, 'line'), lines * XP.line);
  give(many(tally.quads ?? 0, 'QUAD'), (tally.quads ?? 0) * XP.special);
  give(many(tally.tSpins ?? 0, 'T-spin'), (tally.tSpins ?? 0) * XP.special);
  give(many(tally.perfectClears ?? 0, 'perfect clear'), (tally.perfectClears ?? 0) * XP.clean);
  // A goal that took no lines to speak of is worth no more than those lines.
  if (won) give('Goal reached', Math.min(50 + 50 * mode.difficulty, lines * XP.line));
  if (game.beaten) give('New personal best', XP.best);
  // Challenges are new every time, and there is no end of modes one can make.
  if (isFirst && !['daily', 'random', 'custom'].includes(mode.id)) give(`First game of ${mode.name}`, XP.first);
  if (mode.id === 'daily' && outcome !== 'quit') {
    const before = p.days[variantId];
    const weeks = fullWeeks(p.days);
    p.days[variantId] = { won: before?.won === true || won };
    if (!before && pieces >= PLAYED) give('Challenge of the day', XP.day);
    if (won && !before?.won) give('Its goal, for the first time', XP.dayWon);
    if (fullWeeks(p.days) > weeks) give('A full week of them', XP.week);
  }

  const day = dayOf(game.at);
  if (p.goals.day !== day) p.goals = { day, counts: {} };
  const goals: Gain[] = [];
  for (const goal of goalsOf(day)) {
    const before = p.goals.counts[goal.id] ?? 0;
    const got = goal.from(tally, mode.id);
    const after = Math.min(goal.goal, goal.inOneGame ? Math.max(before, got) : before + got);
    if (after > before) p.goals.counts[goal.id] = after;
    if (before >= goal.goal || after < goal.goal) continue;
    goals.push({ text: goal.text, xp: XP.goal });
    p.all.sum.goals = (p.all.sum.goals ?? 0) + 1;
  }

  const earned = dueAchievements(p);
  for (const a of earned) p.achievements[a.id] = now;
  const xp = [...parts, ...goals, ...earned].reduce((sum, g) => sum + g.xp, 0);
  p.xp += xp;
  return { from, xp, parts, goals, achievements: earned.map((a) => a.id), extras: closed.filter((e) => isOpen(e, p)).map((e) => e.id) };
}

/**
 * What was played before there were points and achievements counts as well: this reads it from the
 * lifetime statistics, the runs in the score tables and the record of modes, worlds and Voyage.
 */
export function catchUp(p: Progress, lifetime: LifetimeStats, runs: readonly HighScoreEntry[], at: Date): void {
  p.seeded = true;
  addTally(p.all, {
    games: lifetime.games,
    timeMs: lifetime.playTimeMs,
    pieces: lifetime.pieces,
    lines: lifetime.lines,
    quads: lifetime.quads,
    tSpins: lifetime.tSpins + lifetime.tSpinMinis,
    perfectClears: lifetime.perfectClears,
  });
  // Those were sums of many games: the most in one of them is known from the tables only.
  p.all.best = {};
  addTally(p.all, { combo: lifetime.maxCombo, backToBack: lifetime.maxBackToBack });

  for (const [id, games] of Object.entries(p.modesPlayed)) {
    if (games <= 0) continue;
    const counts = countsOf(p, id);
    counts.sum.games = games;
    counts.best.pieces = PLAYED;
    addTally(counts, { score: p.bestByMode[id] ?? 0 });
  }
  for (const run of runs) {
    const [id = '', variantId = ''] = run.key.split(':');
    if (!p.modesPlayed[id]) continue;
    const counts = countsOf(p, id);
    // Sprint has no table for games that were not finished; a Marathon is one if its lines are there.
    const won = id === 'sprint' || (id === 'marathon' && run.lines >= Number(variantId));
    const stats = { ...emptyStats(), ...run.stats };
    const tally: Tally = {
      wins: won ? 1 : 0,
      timeMs: run.timeMs,
      pieces: stats.pieces,
      lines: run.lines,
      quads: stats.quads,
      tSpins: stats.tSpins + stats.tSpinMinis,
      perfectClears: stats.perfectClears,
      score: run.score,
      level: run.level,
      combo: stats.maxCombo,
      backToBack: stats.maxBackToBack,
    };
    addTally(counts, tally);
    for (const [what, n] of Object.entries(tally)) if (n > 0) p.all.best[what] = Math.max(p.all.best[what] ?? 0, n);
    if (won) counts.fastest[variantId] = Math.min(counts.fastest[variantId] ?? Infinity, run.timeMs);
  }

  const { lines = 0, quads = 0, tSpins = 0, perfectClears = 0 } = p.all.sum;
  p.xp += lines * XP.line + (quads + tSpins) * XP.special + perfectClears * XP.clean + Object.keys(p.modes).length * XP.first;
  for (const a of dueAchievements(p)) {
    p.achievements[a.id] = at.toISOString();
    p.xp += a.xp;
  }
}
