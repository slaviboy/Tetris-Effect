import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useHud } from '../../app/stores';
import { panelOf, type ModStatus } from '../../game/mods/modifier';
import type { BoardRect } from '../../rendering/view';
import { useSettings } from '../../settings/store';
import { ModPanel } from './ModHud';
import { SoundCues } from './SoundCues';
import { PracticeStats, Stat, useStats, type HudStat } from './stats';

/** The line of numbers at the top, between the two buttons. Where a long score leaves too little room for them all, it is written smaller. */
function Numbers(props: { line: readonly HudStat[]; scale: number }): ReactNode {
  const { line, scale } = props;
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el?.childElementCount) return;
    // All in it, the gaps too, is as large as this says.
    const size = Number(el.style.getPropertyValue('--hud-scale')) || scale;
    const wide = [...el.children].reduce((sum, stat) => sum + stat.getBoundingClientRect().width, (el.childElementCount - 1) * parseFloat(getComputedStyle(el).columnGap));
    el.style.setProperty('--hud-scale', String(Math.min(scale, (size * el.clientWidth) / wide)));
  });
  return (
    <div className="hud-numbers" ref={ref}>
      {line.map((s) => (
        <Stat key={s.id} stat={s} />
      ))}
    </div>
  );
}

/**
 * The display of a screen that is higher than it is wide: a line of numbers at the top, under it
 * what the mode has to say, and then the held piece and the next ones over the corners of the well.
 */
export function TallHud(props: { rect: BoardRect; mods: ModStatus | null; calm: boolean }): ReactNode {
  const { rect: r, mods, calm } = props;
  const hud = useHud((s) => s);
  const ui = useSettings((s) => s.interface);
  const { showHold, showNext } = useSettings((s) => s.gameplay);
  const soundCues = useSettings((s) => s.accessibility.visualAudioCues);
  const stats = useStats();
  // There is no room for the best score on a phone, and no need: the results tell.
  const roomy = window.innerWidth >= 600;
  const line = stats.filter((s) => s.id !== 'combo' && s.id !== 'backToBack' && (roomy || s.id !== 'best'));
  const chain = stats.filter((s) => s.id === 'combo' || s.id === 'backToBack');
  const half = Math.max(r.w / 2, r.unit * 5);
  const middle = r.x + r.w / 2;
  return (
    <div style={{ opacity: ui.hudOpacity }}>
      <Numbers line={line} scale={hud.layout.scale} />
      {mods && panelOf(mods) > 0 ? (
        <div className="hud-strip">
          <ModPanel status={mods} />
        </div>
      ) : null}
      <div className={`hud-row ${ui.mirrored ? 'is-mirrored' : ''}`} style={{ left: middle - half, width: half * 2, top: r.y - r.row }}>
        <span className="hud-label">{showHold ? 'Hold' : ''}</span>
        <div className={`hud-middle ${hud.nextShown > 1 ? 'is-short' : ''}`}>
          {hud.voyage ? (
            <span data-testid="hud-voyage">
              Leg {hud.voyage.leg} of {hud.voyage.legs}: {hud.voyage.stage}
            </span>
          ) : null}
          {chain.map((s) => (
            <span key={s.id}>
              {s.label} {s.value}
            </span>
          ))}
          {hud.modeId === 'practice' && ui.showPracticeStats ? <PracticeStats /> : null}
          {soundCues ? <SoundCues style={{ position: 'static' }} align="start" reducedMotion={calm} /> : null}
        </div>
        <span className="hud-label">{showNext ? 'Next' : ''}</span>
      </div>
    </div>
  );
}
