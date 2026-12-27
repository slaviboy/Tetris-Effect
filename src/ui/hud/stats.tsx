import { useEffect, useRef, type ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { useHud, useModHud } from '../../app/stores';
import { useSettings } from '../../settings/store';
import { formatScore, formatTime } from '../format';
import { useTicker } from '../components/controls';

/** A number of the game with its name. */
export interface HudStat {
  readonly id: 'score' | 'best' | 'level' | 'lines' | 'pieces' | 'time' | 'combo' | 'backToBack';
  readonly label: string;
  readonly value: ReactNode;
  readonly testId?: string;
}

/** The time that has gone by, or that is left: then its last ten seconds glow, and gains fly in. */
function Timer(props: { runsOut: boolean }): ReactNode {
  const ref = useRef<HTMLSpanElement>(null);
  const gain = useHud((s) => s.timeGain);
  const { runsOut } = props;
  useEffect(() => {
    const show = (): void => {
      const el = ref.current;
      if (!el) return;
      const t = shell.clockMs;
      el.textContent = formatTime(t);
      el.classList.toggle('is-short', runsOut && t <= 10_000);
    };
    show();
    const id = setInterval(show, 50);
    return () => clearInterval(id);
  }, [runsOut]);
  return (
    <>
      <span ref={ref} data-testid="hud-time" />
      {gain && gain.ms >= 500 ? (
        <span className="time-gain" key={gain.id}>
          +{Math.round(gain.ms / 1000)} s
        </span>
      ) : null}
    </>
  );
}

/** The numbers of this game the player wants to see, the most important one first. */
export function useStats(): readonly HudStat[] {
  const hud = useHud((s) => s);
  const mods = useModHud((s) => s);
  const ui = useSettings((s) => s.interface);
  const runsOut = hud.timeLimitMs !== null || mods?.clock != null;
  const stats: (HudStat | false)[] = [
    ui.showScore && { id: 'score', label: 'Score', value: formatScore(hud.score), testId: 'hud-score' },
    ui.showScore && hud.best !== null && { id: 'best', label: 'Best', value: hud.byTime ? formatTime(hud.best) : formatScore(hud.best) },
    ui.showLevel && { id: 'level', label: 'Level', value: hud.level, testId: 'hud-level' },
    ui.showLines && { id: 'lines', label: 'Lines', value: hud.linesGoal !== null ? `${hud.lines} / ${hud.linesGoal}` : hud.lines, testId: 'hud-lines' },
    hud.piecesGoal !== null && { id: 'pieces', label: 'Pieces left', value: Math.max(0, hud.piecesGoal - hud.pieces), testId: 'hud-pieces' },
    ui.showTime && hud.modeId !== 'zen' && { id: 'time', label: runsOut ? 'Remaining' : 'Time', value: <Timer runsOut={runsOut} /> },
    ui.showCombo && hud.combo >= 1 && !mods?.chain && { id: 'combo', label: 'Combo', value: hud.combo },
    ui.showCombo && hud.backToBack >= 1 && { id: 'backToBack', label: 'Back-to-back', value: hud.backToBack },
  ];
  return stats.filter((s) => s !== false);
}

export function Stat(props: { stat: HudStat }): ReactNode {
  const { id, label, value, testId } = props.stat;
  return (
    <div className={`hud-stat is-${id} ${id === 'score' ? 'big' : ''}`}>
      <span className="hud-label">{label}</span>
      <span className="hud-value" data-testid={testId}>
        {value}
      </span>
    </div>
  );
}

/** How fast and how economically someone practises. */
export function PracticeStats(): ReactNode {
  const ref = useTicker(() => {
    const e = shell.session?.engine;
    if (!e) return '';
    const secs = Math.max(0.001, e.tick / 1000);
    const pps = e.stats.pieces / secs;
    const kpp = e.stats.pieces > 0 ? e.stats.inputs / e.stats.pieces : 0;
    return `${pps.toFixed(2)} pieces/s, ${kpp.toFixed(2)} inputs/piece`;
  }, 250);
  return <span ref={ref} className="hud-practice" />;
}
