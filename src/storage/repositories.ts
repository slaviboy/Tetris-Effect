import { z } from 'zod';
import type { SessionStats } from '../game/core/types';
import { emptyStats } from '../game/core/types';
import type { Ranking } from '../game/modes/modes';
import type { ReplayData } from '../game/simulation/replay';
import { deserializeReplay, serializeReplay } from '../game/simulation/replay';
import { migrateSettings, type Settings } from '../settings/schema';
import type { SaveBackend } from './backend';

// ----------------------------------------------------------------------------- settings

export class SettingsRepository {
  constructor(private readonly backend: SaveBackend) {}

  async load(): Promise<{ settings: Settings; recovered: boolean }> {
    const raw = await this.backend.getKV<unknown>('settings');
    const { settings, valid } = migrateSettings(raw);
    if (!valid && raw !== undefined) {
      // Keep the unreadable data for manual recovery, then continue with defaults.
      await this.backend.putKV(`settings-corrupt-${Date.now()}`, raw);
    }
    return { settings, recovered: !valid && raw !== undefined };
  }

  async save(settings: Settings): Promise<void> {
    await this.backend.putKV('settings', settings);
  }
}

// ----------------------------------------------------------------------------- progress

const stageProgressSchema = z.object({
  unlocked: z.boolean().catch(false).default(false),
  completed: z.boolean().catch(false).default(false),
  plays: z.number().catch(0).default(0),
  bestScore: z.number().catch(0).default(0),
  bestLines: z.number().catch(0).default(0),
  lastPlayed: z.string().nullable().catch(null).default(null),
});

/** What became of the challenge of a day: played to an end, and whether its goal was reached. */
const daySchema = z.object({ won: z.boolean().catch(false).default(false) });

const numbersSchema = z.record(z.string(), z.number()).catch({}).default({});

/** What was counted over many games: the sums, and of everything the most in one game (src/progress/tally.ts). */
const countsSchema = z.object({ sum: numbersSchema, best: numbersSchema });

const modeCountsSchema = countsSchema.extend({
  /** The shortest game that was won, in milliseconds, by variant. */
  fastest: numbersSchema,
  last: z.string().nullable().catch(null).default(null),
});

const goalsSchema = z.object({ day: z.string().catch('').default(''), counts: numbersSchema });

export const progressSchema = z.object({
  version: z.number().catch(1).default(1),
  /** Keyed by stage id. Unknown ids (removed stages) are kept but ignored. */
  stages: z.record(z.string(), stageProgressSchema).catch({}).default({}),
  voyage: z
    .object({
      completedLegs: z.array(z.string()).catch([]).default([]),
      completedAreas: z.array(z.string()).catch([]).default([]),
      bestScores: z.record(z.string(), z.number()).catch({}).default({}),
    })
    .prefault({}),
  modesPlayed: z.record(z.string(), z.number()).catch({}).default({}),
  /** Best score per mode (score-based unlock requirements). */
  bestByMode: z.record(z.string(), z.number()).catch({}).default({}),
  /** The daily challenges that were played, by their day ("2026-12-27"). */
  days: z.record(z.string(), daySchema).catch({}).default({}),
  /** Points for the player's level (src/progress/levels.ts). */
  xp: z.number().min(0).catch(0).default(0),
  /** What was counted over all games but those of Practice, and over the games of each mode. */
  all: countsSchema.catch(() => countsSchema.parse({})).prefault({}),
  modes: z.record(z.string(), modeCountsSchema.catch(() => modeCountsSchema.parse({}))).catch({}).default({}),
  /** Achievements and when they were earned. */
  achievements: z.record(z.string(), z.string()).catch({}).default({}),
  /** The goals of a day and how far each of them is; the next day begins anew. */
  goals: goalsSchema.catch(() => goalsSchema.parse({})).prefault({}),
  /** Whether what was played before there were points and achievements has been taken into account. */
  seeded: z.boolean().catch(false).default(false),
});

export type Progress = z.infer<typeof progressSchema>;
export type StageProgress = z.infer<typeof stageProgressSchema>;
export type ModeCounts = z.infer<typeof modeCountsSchema>;

/** A beginning from nothing, whatever was played before. */
export function emptyProgress(): Progress {
  return progressSchema.parse({ seeded: true });
}

export class ProgressRepository {
  constructor(private readonly backend: SaveBackend) {}

  async load(): Promise<Progress> {
    const raw = await this.backend.getKV<unknown>('progress');
    const parsed = progressSchema.safeParse(raw ?? {});
    return parsed.success ? parsed.data : progressSchema.parse({});
  }

  async save(progress: Progress): Promise<void> {
    await this.backend.putKV('progress', progress);
  }
}

// ----------------------------------------------------------------------------- high scores

export interface HighScoreEntry {
  readonly id: string;
  /** `${modeId}:${variantId}` */
  readonly key: string;
  readonly score: number;
  readonly timeMs: number;
  readonly lines: number;
  readonly level: number;
  readonly stageId: string;
  readonly date: string;
  readonly seed: number;
  readonly stats: SessionStats;
  readonly replayId: string | null;
}

export const HIGH_SCORE_LIMIT = 10;
/** Of a challenge that is played once or twice the best three are enough: there is a new one every day. */
export const CHALLENGE_SCORE_LIMIT = 3;

export function tableLimit(key: string): number {
  return key.startsWith('daily:') || key.startsWith('random:') ? CHALLENGE_SCORE_LIMIT : HIGH_SCORE_LIMIT;
}

export function compareEntries(ranking: Ranking) {
  return (a: HighScoreEntry, b: HighScoreEntry): number => {
    if (ranking === 'fastest') return a.timeMs - b.timeMs || b.score - a.score;
    if (ranking === 'longest') return b.timeMs - a.timeMs || b.score - a.score;
    return b.score - a.score || a.timeMs - b.timeMs;
  };
}

export class HighScoreRepository {
  constructor(private readonly backend: SaveBackend) {}

  async top(key: string, ranking: Ranking, limit = HIGH_SCORE_LIMIT): Promise<HighScoreEntry[]> {
    const all = await this.backend.getAll<HighScoreEntry>('highscores');
    return all.filter((e) => e.key === key).sort(compareEntries(ranking)).slice(0, limit);
  }

  /** Inserts the entry; returns its 1-based rank, or null if it didn't make the table, and the runs it drove out. */
  async add(entry: HighScoreEntry, ranking: Ranking): Promise<{ readonly rank: number | null; readonly gone: readonly HighScoreEntry[] }> {
    const limit = tableLimit(entry.key);
    const all = (await this.backend.getAll<HighScoreEntry>('highscores')).filter((e) => e.key === entry.key);
    const ranked = [...all, entry].sort(compareEntries(ranking));
    const rank = ranked.findIndex((e) => e.id === entry.id) + 1;
    if (rank > limit) return { rank: null, gone: [] };
    await this.backend.put('highscores', entry);
    const gone = ranked.slice(limit);
    for (const e of gone) await this.backend.delete('highscores', e.id);
    return { rank, gone };
  }

  async all(): Promise<HighScoreEntry[]> {
    return this.backend.getAll<HighScoreEntry>('highscores');
  }

  /** Deletes the tables whose key is asked for; returns the runs that stood in them. */
  async remove(asked: (key: string) => boolean): Promise<HighScoreEntry[]> {
    const gone = (await this.all()).filter((e) => asked(e.key));
    for (const e of gone) await this.backend.delete('highscores', e.id);
    return gone;
  }
}

// ----------------------------------------------------------------------------- replays

interface StoredReplay {
  readonly id: string;
  readonly date: string;
  readonly modeId: string;
  readonly variantId: string;
  readonly pinned: boolean;
  readonly data: string;
}

export const REPLAY_LIMIT = 40;

export class ReplayRepository {
  constructor(private readonly backend: SaveBackend) {}

  async save(id: string, replay: ReplayData, pinned: boolean): Promise<void> {
    await this.backend.put('replays', {
      id,
      date: replay.recordedAt,
      modeId: replay.modeId,
      variantId: replay.variantId,
      pinned,
      data: serializeReplay(replay),
    } satisfies StoredReplay);
    const all = (await this.backend.getAll<StoredReplay>('replays')).filter((r) => !r.pinned).sort((a, b) => b.date.localeCompare(a.date));
    for (const old of all.slice(REPLAY_LIMIT)) await this.backend.delete('replays', old.id);
  }

  async load(id: string): Promise<ReplayData | null> {
    const row = await this.backend.get<StoredReplay>('replays', id);
    return row ? deserializeReplay(row.data) : null;
  }

  async remove(id: string): Promise<void> {
    await this.backend.delete('replays', id);
  }

  /** Keeps the replay of a run in a score table; without its place there it goes with the other old ones. */
  async pin(id: string, pinned = true): Promise<void> {
    const row = await this.backend.get<StoredReplay>('replays', id);
    if (row) await this.backend.put('replays', { ...row, pinned });
  }
}

// ----------------------------------------------------------------------------- lifetime stats

export interface LifetimeStats extends SessionStats {
  games: number;
  playTimeMs: number;
}

export class StatsRepository {
  constructor(private readonly backend: SaveBackend) {}

  async load(): Promise<LifetimeStats> {
    const raw = await this.backend.getKV<Partial<LifetimeStats>>('lifetimeStats');
    return { ...emptyStats(), games: 0, playTimeMs: 0, ...(raw ?? {}) };
  }

  async add(session: SessionStats, playTimeMs: number): Promise<LifetimeStats> {
    const current = await this.load();
    const next: LifetimeStats = { ...current, games: current.games + 1, playTimeMs: current.playTimeMs + playTimeMs };
    for (const k of Object.keys(session) as (keyof SessionStats)[]) {
      if (k === 'maxCombo' || k === 'maxBackToBack') next[k] = Math.max(current[k], session[k]);
      else next[k] = current[k] + session[k];
    }
    await this.backend.putKV('lifetimeStats', next);
    return next;
  }

  async reset(): Promise<LifetimeStats> {
    await this.backend.putKV('lifetimeStats', {});
    return this.load();
  }
}

// ----------------------------------------------------------------------------- export / import

/** The mark of a save file, and the one that files of before December 2026 carry. */
const SAVE_MARKS = ['tetris-effect', 'prismfall'] as const;

export interface SaveExport {
  readonly app: (typeof SAVE_MARKS)[0];
  readonly exportedAt: string;
  readonly settings: unknown;
  readonly progress: unknown;
  readonly lifetimeStats: unknown;
  readonly highscores: unknown[];
  /** Replays referenced by high scores and recent games (added later; optional on import). */
  readonly replays?: unknown[];
}

export async function exportSave(backend: SaveBackend): Promise<SaveExport> {
  return {
    app: SAVE_MARKS[0],
    exportedAt: new Date().toISOString(),
    settings: await backend.getKV('settings'),
    progress: await backend.getKV('progress'),
    lifetimeStats: await backend.getKV('lifetimeStats'),
    highscores: await backend.getAll('highscores'),
    replays: await backend.getAll('replays'),
  };
}

export async function importSave(backend: SaveBackend, data: unknown): Promise<void> {
  const parsed = z
    .object({ app: z.enum(SAVE_MARKS), settings: z.unknown().optional(), progress: z.unknown().optional(), lifetimeStats: z.unknown().optional(), highscores: z.array(z.object({ id: z.string() }).passthrough()), replays: z.array(z.object({ id: z.string() }).passthrough()).optional() })
    .parse(data);
  if (parsed.settings !== undefined) await backend.putKV('settings', migrateSettings(parsed.settings).settings);
  if (parsed.progress !== undefined) await backend.putKV('progress', progressSchema.parse(parsed.progress));
  if (parsed.lifetimeStats !== undefined) await backend.putKV('lifetimeStats', parsed.lifetimeStats);
  for (const entry of parsed.highscores) await backend.put('highscores', entry as { id: string });
  for (const replay of parsed.replays ?? []) await backend.put('replays', replay as { id: string });
}
