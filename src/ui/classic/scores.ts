import { getMode, highScoreKey, type ModeDefinition } from '../../game/modes/modes';
import { getCampaign } from '../../stages/registry';
import type { HighScoreEntry } from '../../storage/repositories';
import { lastPlayed, scoredModes, tableLabel, type ScoreTable } from '../modes/modeFacts';

export interface NamedTable {
  readonly key: string;
  readonly label: string;
  readonly mode: ModeDefinition;
  readonly table: ScoreTable;
}

/** The tables that are there before anything was played in them: a Voyage's one for each area it can set out from, and each difficulty. */
function standing(): readonly { readonly mode: ModeDefinition; readonly variantId: string }[] {
  const voyage = getMode('voyage');
  const areas = getCampaign('voyage').campaign?.areas ?? [];
  return [
    ...areas.flatMap((a) => voyage.variants.map((v) => ({ mode: voyage, variantId: `${v.id}@${a.id}` }))),
    ...(['marathon', 'sprint', 'ultra'] as const).flatMap((id) => getMode(id).variants.map((v) => ({ mode: getMode(id), variantId: v.id }))),
  ];
}

/** The score tables of the classic menus in one row: those that have always been there, and behind them every other one with a run in it. */
export function classicTables(entries: readonly HighScoreEntry[]): readonly NamedTable[] {
  const named = (mode: ModeDefinition, table: ScoreTable): NamedTable => ({ key: highScoreKey(mode.id, table.variantId), label: `${mode.name}: ${tableLabel(mode, table)}`, mode, table });
  const played = scoredModes(entries).flatMap((m) => m.tables.map((t) => named(m.mode, t)));
  const first = standing().map(({ mode, variantId }) => named(mode, { variantId, runs: [] }));
  const known = new Set(first.map((t) => t.key));
  return [...first.map((t) => played.find((p) => p.key === t.key) ?? t), ...played.filter((t) => !known.has(t.key))];
}

/** Which of them was played in last; the first one if none was. */
export function lastTable(tables: readonly NamedTable[]): number {
  let at = 0;
  let when = '';
  tables.forEach(({ table }, i) => {
    const played = lastPlayed(table);
    if (played > when) [at, when] = [i, played];
  });
  return at;
}
