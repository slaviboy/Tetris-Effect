import { modeOf, rulesLabel } from '../../app/modes';
import { ownIdOf } from '../../app/ownModes';
import { isMade, MODES, rankingOf, type ModeDefinition, type ModeId, type Ranking } from '../../game/modes/modes';
import { isDay } from '../../progress/days';
import { getCampaign } from '../../stages/registry';
import { compareEntries, type HighScoreEntry } from '../../storage/repositories';
import { formatDate, formatScore, formatTime } from '../format';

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

/** What stands beside the result of a run. Drops that went through blocks make a game easier, so they are told. */
export function runText(run: Pick<HighScoreEntry, 'lines' | 'level' | 'stats'>): string {
  return `${run.lines} lines, level ${run.level}${run.stats.through > 0 ? `, ${run.stats.through} through blocks` : ''}`;
}

/** How the runs of a table are ranked; null for tables of modes there are no more. Modes made on the spot go by the score. */
function rankingOfTable(key: string): Ranking | null {
  const id = key.slice(0, key.indexOf(':')) as ModeId;
  const mode = MODES.find((m) => m.id === id);
  return mode ? rankingOf(mode) : isMade(id) ? 'score' : null;
}

/** The best run of every score table, by the key of the table ("jelly:soft+length.short"). */
export function bestOfEach(entries: readonly HighScoreEntry[]): ReadonlyMap<string, HighScoreEntry> {
  const best = new Map<string, HighScoreEntry>();
  for (const e of entries) {
    const ranking = rankingOfTable(e.key);
    const before = best.get(e.key);
    if (ranking && (!before || compareEntries(ranking)(e, before) < 0)) best.set(e.key, e);
  }
  return best;
}

export interface ScoreTable {
  readonly variantId: string;
  /** The best first; of challenges that were dealt the best one of each, the last one played first. */
  readonly runs: readonly HighScoreEntry[];
}

/** The variant of a run: what its game was set to. */
export const variantOfRun = (run: Pick<HighScoreEntry, 'key'>): string => run.key.slice(run.key.indexOf(':') + 1);

/** A day or a code is played once or twice: its best run stands in a list with those of the others. */
const isDealt = (id: ModeId): boolean => id === 'daily' || id === 'random';

export interface ScoredMode {
  /** The id of the mode; for one of the player's own with its own id behind it. */
  readonly key: string;
  readonly mode: ModeDefinition;
  readonly tables: readonly ScoreTable[];
}

/** When the last run of a table was played. */
export const lastPlayed = (table: ScoreTable): string => table.runs.reduce((d, r) => (r.date > d ? r.date : d), '');

/**
 * The modes with runs, in the order of the mode screen and with the player's own behind them, each
 * with its score tables: the one it is set to as a rule first, then those that were played last.
 */
export function scoredModes(entries: readonly HighScoreEntry[]): readonly ScoredMode[] {
  const groups = new Map<string, { mode: ModeDefinition; tables: Map<string, HighScoreEntry[]> }>();
  for (const e of entries) {
    const id = e.key.slice(0, e.key.indexOf(':')) as ModeId;
    const variantId = variantOfRun(e);
    if (rankingOfTable(e.key) === null) continue;
    const key = id === 'custom' ? `custom:${ownIdOf(variantId)}` : id;
    let group = groups.get(key);
    if (!group) groups.set(key, (group = { mode: modeOf(id, variantId), tables: new Map() }));
    group.tables.set(variantId, [...(group.tables.get(variantId) ?? []), e]);
  }
  const place = (m: ScoredMode): number => {
    const at = MODES.findIndex((x) => x.id === m.mode.id);
    return at < 0 ? MODES.length : at;
  };
  const latest = (a: HighScoreEntry, b: HighScoreEntry): number => (isDay(variantOfRun(b)) ? variantOfRun(b).localeCompare(variantOfRun(a)) : b.date.localeCompare(a.date));
  return [...groups]
    .map(([key, { mode, tables }]): ScoredMode => ({
      key,
      mode,
      tables: isDealt(mode.id)
        ? [{ variantId: '', runs: [...tables.values()].flatMap((runs) => runs.sort(compareEntries('score')).slice(0, 1)).sort(latest) }]
        : [...tables]
        .map(([variantId, runs]) => ({ variantId, runs: runs.sort(compareEntries(rankingOf(mode))) }))
        .sort((a, b) => Number(b.variantId === mode.defaultVariant) - Number(a.variantId === mode.defaultVariant) || lastPlayed(b).localeCompare(lastPlayed(a))),
    }))
    .sort((a, b) => place(a) - place(b) || a.mode.name.localeCompare(b.mode.name));
}

/** What a score table is called: how its games were set up, and for a Voyage where it set out. */
export function tableLabel(mode: ModeDefinition, table: ScoreTable): string {
  const { variantId } = table;
  if (mode.id === 'daily') return 'The best run of every day';
  if (mode.id === 'random') return 'The best run of every code';
  // A mode of the player's own whose rules have changed since: its old tables go by when they were played.
  if (isMade(mode.id) && variantId !== mode.defaultVariant) return `Rules until ${formatDate(lastPlayed(table))}`;
  const [, areaId] = variantId.split('@');
  const area = areaId ? getCampaign('voyage').campaign?.areas.find((a) => a.id === areaId) : undefined;
  return `${area ? `${area.name}, ` : ''}${rulesLabel(mode, variantId)}`;
}
