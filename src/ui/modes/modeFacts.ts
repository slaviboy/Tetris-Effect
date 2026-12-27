import { MODES, rankingOf, type ModeDefinition, type ModeId } from '../../game/modes/modes';
import { compareEntries, type HighScoreEntry } from '../../storage/repositories';
import { formatScore, formatTime } from '../format';

/** What a difficulty of 1 to 5 is called. */
export const DIFFICULTY = ['Easy', 'Light', 'Medium', 'Hard', 'Expert'] as const;

/** How long a game takes: "2–6 min", "3 min", "As long as you like". */
export function minutesText(minutes: readonly [number, number] | null): string {
  if (!minutes) return 'As long as you like';
  const [from, to] = minutes.map((m) => Math.max(1, Math.round(m))) as [number, number];
  return from === to ? `${from} min` : `${from}–${to} min`;
}

/** The result a run is remembered by: its time or its score. */
export function resultText(mode: Pick<ModeDefinition, 'metric'>, run: Pick<HighScoreEntry, 'timeMs' | 'score'>): string {
  return mode.metric === 'time' ? formatTime(run.timeMs) : formatScore(run.score);
}

/** The best run of every score table, by the key of the table ("jelly:soft+length.short"). */
export function bestOfEach(entries: readonly HighScoreEntry[]): ReadonlyMap<string, HighScoreEntry> {
  const best = new Map<string, HighScoreEntry>();
  for (const e of entries) {
    const mode = MODES.find((m) => m.id === e.key.slice(0, e.key.indexOf(':')));
    const before = best.get(e.key);
    if (mode && (!before || compareEntries(rankingOf(mode))(e, before) < 0)) best.set(e.key, e);
  }
  return best;
}

export interface ScoreTable {
  readonly variantId: string;
  /** The best first. */
  readonly runs: readonly HighScoreEntry[];
}

/** The score tables that have runs in them, by mode: the plain settings of a mode first, then those that were played last. */
export function tablesOf(entries: readonly HighScoreEntry[]): ReadonlyMap<ModeId, readonly ScoreTable[]> {
  const byKey = new Map<string, HighScoreEntry[]>();
  for (const e of entries) byKey.set(e.key, [...(byKey.get(e.key) ?? []), e]);
  const tables = new Map<ModeId, ScoreTable[]>();
  const latest = (t: ScoreTable): string => t.runs.reduce((d, r) => (r.date > d ? r.date : d), '');
  for (const mode of MODES) {
    const own = [...byKey]
      .filter(([key]) => key.startsWith(`${mode.id}:`))
      .map(([key, runs]) => ({ variantId: key.slice(mode.id.length + 1), runs: runs.sort(compareEntries(rankingOf(mode))) }))
      .sort((a, b) => Number(b.variantId === mode.defaultVariant) - Number(a.variantId === mode.defaultVariant) || latest(b).localeCompare(latest(a)));
    if (own.length > 0) tables.set(mode.id, own);
  }
  return tables;
}
