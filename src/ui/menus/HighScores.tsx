import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { goBack, navigate } from '../../app/stores';
import { modeOf, rulesLabel } from '../../app/modes';
import { isMade, type ModeDefinition } from '../../game/modes/modes';
import { recipeName } from '../../game/modes/recipe';
import { getCampaign, getStage } from '../../stages/registry';
import type { HighScoreEntry } from '../../storage/repositories';
import { SegmentRow } from '../components/controls';
import { formatDate } from '../format';
import { useConfirmBackLabels, useTabLabels } from '../hints';
import { Emblem } from '../modes/Emblem';
import { lastPlayed, resultText, scoredModes, variantOfRun, type ScoreTable } from '../modes/modeFacts';
import { hoverFocus } from '../navigation/hoverFocus';
import { useNavScope } from '../navigation/useNavScope';
import { REST_MS, toneOf, useRested } from './cards';
import { KeyCap } from './MenuScreen';
import { usePicture } from './WorldBackdrop';

/** What a score table is called: how its games were set up, and for a Voyage where it set out. */
function tableLabel(mode: ModeDefinition, table: ScoreTable): string {
  const { variantId } = table;
  if (mode.id === 'daily') return 'The best run of every day';
  if (mode.id === 'random') return 'The best run of every code';
  // A mode of the player's own whose rules have changed since: its old tables go by when they were played.
  if (isMade(mode.id) && variantId !== mode.defaultVariant) return `Rules until ${formatDate(lastPlayed(table))}`;
  const [, areaId] = variantId.split('@');
  const area = areaId ? getCampaign('voyage').campaign?.areas.find((a) => a.id === areaId) : undefined;
  return `${area ? `${area.name}, ` : ''}${rulesLabel(mode, variantId)}`;
}

function Runs(props: { mode: ModeDefinition; table: ScoreTable }): ReactNode {
  // Days and codes stand under each other, each with its own challenge.
  const dealt = props.mode.id === 'daily' || props.mode.id === 'random';
  return (
    <ol className={`score-table${dealt ? ' is-dealt' : ''}`} data-testid="highscores-list">
      {props.table.runs.map((run, i) => (
        <li key={run.id}>
          <span className="rank">{dealt ? modeOf(props.mode.id, variantOfRun(run)).variants[0]?.label : i + 1}</span>
          <span className="primary">{resultText(props.mode, run)}</span>
          <span className="secondary">
            {run.lines} lines, level {run.level}
          </span>
          <span className="secondary">{dealt ? recipeName(modeOf(props.mode.id, variantOfRun(run)).recipe ?? { mods: [] }) : `${getStage(run.stageId)?.manifest?.name}, ${formatDate(run.date)}`}</span>
          {run.replayId ? (
            <button type="button" className="btn" data-focusable data-nav-aside onMouseEnter={hoverFocus} onClick={() => void shell.watchReplay(run.replayId as string, run.stageId)}>
              Replay
            </button>
          ) : (
            <span />
          )}
        </li>
      ))}
    </ol>
  );
}

/** The best ten runs of every mode, and within a mode of every way it was set up. */
export function HighScoresScreen(): ReactNode {
  const [all, setAll] = useState<readonly HighScoreEntry[] | null>(null);
  useEffect(() => {
    let here = true;
    void shell.highScores.all().then((list) => here && setAll(list));
    return () => {
      here = false;
    };
  }, []);
  const modes = useMemo(() => (all ? scoredModes(all) : []), [all]);
  const [focus, setFocus] = useState<{ mode: string; table: string }>({ mode: '', table: '' });
  const current = modes.find((m) => m.key === focus.mode) ?? modes[0];
  const mode = current?.mode;
  const own = current?.tables ?? [];
  const table = own.find((t) => t.variantId === focus.table) ?? own[0];
  const best = table?.runs[0];
  const { back } = useConfirmBackLabels();
  const keys = useTabLabels();
  const leave = (): void => goBack();
  const turn = (by: number): void => {
    const next = current && modes[(modes.indexOf(current) + by + modes.length) % modes.length];
    if (next) ref.current?.querySelector<HTMLElement>(`[data-testid="scores-${next.key}"]`)?.focus();
  };
  const ref = useNavScope<HTMLDivElement>({ onBack: leave, onTab: turn });
  const world = getStage(best?.stageId ?? shell.menuStageId());
  usePicture(useRested(world, REST_MS));
  // The list comes a moment after the screen: only then is there something to stand on.
  useEffect(() => {
    if (all) ref.current?.querySelector<HTMLElement>('[data-focusable]')?.focus({ preventScroll: true });
  }, [all, ref]);

  return (
    <div className="cards-screen scores-screen" data-nav-scope ref={ref} data-testid="highscores-screen" style={toneOf(world)}>
      <div className="cards-scrim" aria-hidden />
      <header className="cards-head">
        <h1 className="cards-title">High scores</h1>
        {modes.length > 1 ? (
          <span className="scores-turn">
            <KeyCap label={keys.prev} />
            <KeyCap label={keys.next} /> another mode
          </span>
        ) : null}
      </header>
      <div className="scores-modes">
        {modes.map((m) => {
          const first = m.tables[0]?.runs[0];
          return (
            <button
              key={m.key}
              type="button"
              className={`scores-mode${m === current ? ' is-current' : ''}`}
              data-focusable
              data-nav-current={m === current ? '' : undefined}
              data-testid={`scores-${m.key}`}
              onFocus={() => setFocus({ mode: m.key, table: '' })}
              onMouseEnter={hoverFocus}
              onClick={() => setFocus({ mode: m.key, table: '' })}
            >
              <Emblem mode={m.mode} />
              <span className="scores-mode-name">{m.mode.name}</span>
              <span className="scores-mode-best">{first ? resultText(m.mode, first) : ''}</span>
            </button>
          );
        })}
        {all && modes.length === 0 ? (
          <div className="scores-none">
            <p className="cards-text">No runs yet. The ten best of every mode stand here, each with its replay.</p>
            <button type="button" className="cards-button is-main" data-focusable onMouseEnter={hoverFocus} onClick={() => navigate('modes', true)}>
              Choose a mode
            </button>
          </div>
        ) : null}
      </div>
      {current && mode && table ? (
        <section className="scores-table" aria-label={mode.name}>
          <h2 className="cards-name">{mode.name}</h2>
          {own.length > 1 ? (
            <SegmentRow label="Set-up" value={table.variantId} options={own.map((t) => ({ value: t.variantId, label: tableLabel(mode, t) }))} onChange={(id) => setFocus({ mode: current.key, table: id })} testId="highscores-table" />
          ) : (
            <p className="cards-text">{tableLabel(mode, table)}</p>
          )}
          <Runs mode={mode} table={table} />
        </section>
      ) : null}
      <div className="cards-actions scores-actions">
        <button type="button" className="cards-button" data-focusable data-nav-exit data-testid="highscores-back" onMouseEnter={hoverFocus} onClick={leave}>
          <KeyCap label={back} />
          Back
        </button>
      </div>
    </div>
  );
}
