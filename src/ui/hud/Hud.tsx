import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { useHud, useModHud } from '../../app/stores';
import { getMode } from '../../game/modes/modes';
import { reducedMotion, useSettings } from '../../settings/store';
import { SoundCues } from './SoundCues';
import { formatScore, formatTime } from '../format';
import { useTicker } from '../components/controls';
import { EndingWords, ModPanel, PowerBar, WarningSign } from './ModHud';

function Stat(props: { label: string; children: ReactNode; testId?: string; big?: boolean }): ReactNode {
  return (
    <div className={`hud-stat ${props.big ? 'big' : ''}`}>
      <span className="hud-label">{props.label}</span>
      <span className="hud-value" data-testid={props.testId}>
        {props.children}
      </span>
    </div>
  );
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

function PracticeStats(): ReactNode {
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

export function Hud(): ReactNode {
  const hud = useHud((s) => s);
  const ui = useSettings((s) => s.interface);
  const showHold = useSettings((s) => s.gameplay.showHold);
  const showNext = useSettings((s) => s.gameplay.showNext);
  const soundCues = useSettings((s) => s.accessibility.visualAudioCues);
  const calm = useSettings(reducedMotion);
  const mods = useModHud((s) => s);
  if (!hud.visible || !hud.boardRect) return null;
  const r = hud.boardRect;
  const scale = ui.hudScale;
  const leftStyle: CSSProperties = { top: r.y, right: `calc(100vw - ${r.x}px + ${24 * scale}px)`, opacity: ui.hudOpacity };
  const rightStyle: CSSProperties = { top: r.y, left: r.x + r.w + 24 * scale, opacity: ui.hudOpacity };
  const leftSide = ui.mirrored ? rightStyle : leftStyle;
  const rightSide = ui.mirrored ? leftStyle : rightStyle;
  const timeMetric = hud.modeId !== null && getMode(hud.modeId).metric === 'time';
  const runsOut = hud.timeLimitMs !== null || mods?.clock != null;
  // A cell of the well on the screen; the panel of a mode begins under the last of the next pieces,
  // or beside them where there are many.
  const cell = r.h / 20;
  const beside = hud.nextShown > 3 && window.innerWidth - (r.x + r.w) > cell * 5 + 190 * scale;
  const panelStyle: CSSProperties = {
    ...rightSide,
    top: beside || hud.nextShown === 0 ? r.y : r.y + cell * (3.7 + (hud.nextShown - 1) * 2.75),
    ...(beside ? (ui.mirrored ? { right: `calc(100vw - ${r.x - cell * 5}px)` } : { left: r.x + r.w + cell * 5 }) : {}),
  };
  return (
    <div className="hud" style={{ '--hud-scale': scale } as CSSProperties} data-testid="hud">
      <div className={`hud-column ${ui.mirrored ? 'start' : 'end'}`} style={leftSide}>
        {showHold ? <span className="hud-label pod-label">Hold</span> : null}
        <div className="hud-stats">
          {hud.voyage ? (
            <span className="hud-voyage" data-testid="hud-voyage">
              Leg {hud.voyage.leg} of {hud.voyage.legs}: {hud.voyage.stage}
            </span>
          ) : null}
          {ui.showScore ? (
            <Stat label="Score" testId="hud-score" big>
              {formatScore(hud.score)}
            </Stat>
          ) : null}
          {hud.best !== null && ui.showScore ? <Stat label="Best">{timeMetric ? formatTime(hud.best) : formatScore(hud.best)}</Stat> : null}
          {ui.showLevel ? <Stat label="Level" testId="hud-level">{hud.level}</Stat> : null}
          {ui.showLines ? (
            <Stat label="Lines" testId="hud-lines">
              {hud.linesGoal !== null ? `${hud.lines} / ${hud.linesGoal}` : hud.lines}
            </Stat>
          ) : null}
          {hud.piecesGoal !== null ? <Stat label="Pieces left" testId="hud-pieces">{Math.max(0, hud.piecesGoal - hud.pieces)}</Stat> : null}
          {ui.showTime && hud.modeId !== 'zen' ? (
            <Stat label={runsOut ? 'Remaining' : 'Time'}>
              <Timer runsOut={runsOut} />
            </Stat>
          ) : null}
          {ui.showCombo && hud.combo >= 1 && !mods?.chain ? <Stat label="Combo">{hud.combo}</Stat> : null}
          {ui.showCombo && hud.backToBack >= 1 ? <Stat label="Back-to-back">{hud.backToBack}</Stat> : null}
        </div>
      </div>
      <div className={`hud-column ${ui.mirrored ? 'end' : 'start'}`} style={rightSide}>
        {showNext ? <span className="hud-label pod-label">Next</span> : null}
        {hud.modeId === 'practice' && ui.showPracticeStats ? <PracticeStats /> : null}
      </div>
      {mods ? (
        <div className={`hud-column ${ui.mirrored ? 'end' : 'start'}`} style={panelStyle}>
          <ModPanel status={mods} />
        </div>
      ) : null}
      {mods?.energy ? (
        <div className={`hud-power ${ui.mirrored ? 'start' : 'end'}`} style={{ ...leftSide, top: undefined, bottom: `calc(100vh - ${r.y + r.h}px)` }}>
          <PowerBar energy={mods.energy} />
        </div>
      ) : null}
      {mods && !hud.ending ? <WarningSign status={mods} rect={r} /> : null}
      {ui.showCallouts ? (
        <div className="hud-callouts" style={{ left: r.x + r.w / 2, top: r.y + r.h * 0.22 }}>
          {hud.callouts.map((c) => (
            <div key={c.id} className={`callout tone-${c.tone}`} style={{ '--intensity': c.intensity, '--fit': Math.min(1, 12 / c.title.length) } as CSSProperties}>
              <span className="callout-title">{c.title}</span>
              {c.detail ? <span className="callout-detail">{c.detail}</span> : null}
            </div>
          ))}
        </div>
      ) : null}
      {hud.intro || hud.countdown !== null ? (
        <div className="hud-intro" style={{ left: r.x + r.w / 2, top: r.y + r.h * 0.42 }} data-testid="hud-intro">
          {hud.countdown !== null ? hud.countdown : hud.intro === 'ready' ? 'Ready' : 'Go'}
        </div>
      ) : null}
      {soundCues ? (
        // In the stats column, below the numbers: always on screen at any aspect ratio.
        // With power-ups there they make room for them.
        <SoundCues style={{ ...leftSide, top: r.y + r.h * (mods?.energy ? 0.44 : 0.55) }} align={ui.mirrored ? 'start' : 'end'} reducedMotion={calm} />
      ) : null}
      <EndingWords rect={r} />
      {hud.danger ? <div className="hud-danger" style={{ left: r.x - 6, top: r.y - 6, width: r.w + 12, height: r.h + 12 }} aria-hidden /> : null}
      <button type="button" className="hud-pause" onClick={() => shell.togglePause()} aria-label="Pause" data-testid="hud-pause">
        <span />
        <span />
      </button>
    </div>
  );
}
