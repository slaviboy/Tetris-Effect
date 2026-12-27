import { useEffect, useState, type ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { goBack, navigate } from '../../app/stores';
import { getMode, MODES, variantLabel, type ModeDefinition } from '../../game/modes/modes';
import { getCampaign, getStage } from '../../stages/registry';
import type { HighScoreEntry } from '../../storage/repositories';
import { SegmentRow } from '../components/controls';
import { formatDate } from '../format';
import { useConfirmBackLabels, useTabLabels } from '../hints';
import { Emblem } from '../modes/Emblem';
import { resultText, tablesOf, type ScoreTable } from '../modes/modeFacts';
import { hoverFocus } from '../navigation/hoverFocus';
import { useNavScope } from '../navigation/useNavScope';
import { REST_MS, toneOf, useRested } from './cards';
import { KeyCap } from './MenuScreen';
import { usePicture } from './WorldBackdrop';

/** What a score table is called: how its games were set up, and for a Voyage where it set out. */
function tableLabel(mode: ModeDefinition, variantId: string): string {
  const [, areaId] = variantId.split('@');
  const area = areaId ? getCampaign('voyage').campaign?.areas.find((a) => a.id === areaId) : undefined;
  return `${area ? `${area.name}, ` : ''}${variantLabel(mode, variantId)}`;
}

function Runs(props: { mode: ModeDefinition; table: ScoreTable }): ReactNode {
  return (
    <ol className="score-table" data-testid="highscores-list">
      {props.table.runs.map((run, i) => (
        <li key={run.id}>
          <span className="rank">{i + 1}</span>
          <span className="primary">{resultText(props.mode, run)}</span>
          <span className="secondary">
            {run.lines} lines, level {run.level}
          </span>
          <span className="secondary">
            {getStage(run.stageId)?.manifest?.name}, {formatDate(run.date)}
          </span>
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
  const tables = all ? tablesOf(all) : null;
  const modes = tables ? MODES.filter((m) => tables.has(m.id)) : [];
  const [focus, setFocus] = useState<{ mode: string; table: string }>({ mode: '', table: '' });
  const mode = modes.find((m) => m.id === focus.mode) ?? modes[0];
  const own = (mode && tables?.get(mode.id)) ?? [];
  const table = own.find((t) => t.variantId === focus.table) ?? own[0];
  const best = table?.runs[0];
  const { back } = useConfirmBackLabels();
  const keys = useTabLabels();
  const leave = (): void => goBack();
  const turn = (by: number): void => {
    const next = mode && modes[(modes.indexOf(mode) + by + modes.length) % modes.length];
    if (next) ref.current?.querySelector<HTMLElement>(`[data-testid="scores-${next.id}"]`)?.focus();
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
          const first = tables?.get(m.id)?.[0]?.runs[0];
          return (
            <button
              key={m.id}
              type="button"
              className={`scores-mode${m === mode ? ' is-current' : ''}`}
              data-focusable
              data-nav-current={m === mode ? '' : undefined}
              data-testid={`scores-${m.id}`}
              onFocus={() => setFocus({ mode: m.id, table: '' })}
              onMouseEnter={hoverFocus}
              onClick={() => setFocus({ mode: m.id, table: '' })}
            >
              <Emblem mode={m.id} />
              <span className="scores-mode-name">{m.name}</span>
              <span className="scores-mode-best">{first ? resultText(m, first) : ''}</span>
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
      {mode && table ? (
        <section className="scores-table" aria-label={mode.name}>
          <h2 className="cards-name">{getMode(mode.id).name}</h2>
          {own.length > 1 ? (
            <SegmentRow label="Set-up" value={table.variantId} options={own.map((t) => ({ value: t.variantId, label: tableLabel(mode, t.variantId) }))} onChange={(id) => setFocus({ mode: mode.id, table: id })} testId="highscores-table" />
          ) : (
            <p className="cards-text">{tableLabel(mode, table.variantId)}</p>
          )}
          <Runs mode={mode} table={table} />
        </section>
      ) : null}
      <div className="cards-actions scores-actions">
        <button type="button" className="cards-button" data-focusable data-testid="highscores-back" onMouseEnter={hoverFocus} onClick={leave}>
          <KeyCap label={back} />
          Back
        </button>
      </div>
    </div>
  );
}
