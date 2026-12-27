import type { ReactNode } from 'react';
import { useHud } from '../../app/stores';
import { panelOf, type ModStatus } from '../../game/mods/modifier';
import type { BoardRect } from '../../rendering/view';
import { useSettings } from '../../settings/store';
import { ModPanel } from './ModHud';
import { SoundCues } from './SoundCues';
import { PracticeStats, Stat, useStats } from './stats';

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
      <div className="hud-numbers">
        {line.map((s) => (
          <Stat key={s.id} stat={s} />
        ))}
      </div>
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
