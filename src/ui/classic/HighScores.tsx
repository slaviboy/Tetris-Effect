import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { modeOf } from '../../app/modes';
import { goBack } from '../../app/stores';
import { recipeName } from '../../game/modes/recipe';
import type { HighScoreEntry } from '../../storage/repositories';
import { Button, ChoiceRow } from '../components/controls';
import { formatDate } from '../format';
import { useConfirmBackLabels, useTabLabels } from '../hints';
import { ControlHints, MenuScreen } from '../menus/MenuScreen';
import { resultText, variantOfRun } from '../modes/modeFacts';
import { classicTables, lastTable, type NamedTable } from './scores';

function Runs(props: { of: NamedTable }): ReactNode {
  const { mode, table } = props.of;
  // Days and codes stand under each other, each with its own challenge.
  const dealt = mode.id === 'daily' || mode.id === 'random';
  return (
    <ol className={`score-table${dealt ? ' is-dealt' : ''}`} data-testid="highscores-list">
      {table.runs.map((run, i) => (
        <li key={run.id}>
          <span className="rank">{dealt ? modeOf(mode.id, variantOfRun(run)).variants[0]?.label : i + 1}</span>
          <span className="primary">{resultText(mode, run)}</span>
          <span className="secondary">
            {run.lines} lines, level {run.level}
          </span>
          <span className="secondary">{dealt ? recipeName(modeOf(mode.id, variantOfRun(run)).recipe ?? { mods: [] }) : formatDate(run.date)}</span>
          {run.replayId ? <Button onClick={() => void shell.watchReplay(run.replayId as string, run.stageId)}>Replay</Button> : <span />}
        </li>
      ))}
    </ol>
  );
}

/** The high scores of the classic menus: one table at a time, and one row to go from table to table. */
export function ClassicHighScores(): ReactNode {
  const [all, setAll] = useState<readonly HighScoreEntry[] | null>(null);
  useEffect(() => {
    let here = true;
    void shell.highScores.all().then((list) => here && setAll(list));
    return () => {
      here = false;
    };
  }, []);
  const tables = useMemo(() => classicTables(all ?? []), [all]);
  const [chosen, setChosen] = useState<number | null>(null);
  const at = chosen ?? lastTable(tables);
  const current = tables[at];
  const { confirm, back } = useConfirmBackLabels();
  const { prev, next } = useTabLabels();
  return (
    <MenuScreen
      title="High scores"
      onBack={() => goBack()}
      onTab={(by) => setChosen((at + by + tables.length) % tables.length)}
      wide
      className="classic"
      testId="highscores-screen"
      footer={
        <ControlHints
          hints={[
            { keys: confirm, label: 'Select' },
            { keys: back, label: 'Back' },
            { keys: `${prev} / ${next}`, label: 'Change table' },
          ]}
        />
      }
    >
      <ChoiceRow label="Table" value={at} options={tables.map((t, i) => ({ value: i, label: t.label }))} onChange={setChosen} testId="highscores-table" />
      {all === null || !current ? (
        <p className="menu-note">Loading…</p>
      ) : current.table.runs.length === 0 ? (
        <p className="menu-note">No runs recorded yet. Play {current.mode.name} to set the first one.</p>
      ) : (
        <Runs of={current} />
      )}
    </MenuScreen>
  );
}
