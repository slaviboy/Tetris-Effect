import type { CSSProperties, ReactNode } from 'react';
import { PAD_GAP, padHeight } from '../../app/screenLayout';
import { useApp, useHud, useModHud } from '../../app/stores';
import type { ModStatus } from '../../game/mods/modifier';
import type { BoardRect } from '../../rendering/view';
import { reducedMotion, useSettings } from '../../settings/store';
import { HudButtons } from './HudButtons';
import { EndingWords, ModPanel, PowerBar, WarningSign } from './ModHud';
import { SoundCues } from './SoundCues';
import { PracticeStats, Stat, useStats } from './stats';
import { TallHud } from './TallHud';
import { GestureHint } from './GestureHint';
import { TouchPad } from './TouchPad';

/** How wide the panel of a mode is at full size (app.css has the same). */
const PANEL_WIDTH = 210;
/** Mute and Pause, with some air round them (app.css). */
const CORNER_WIDTH = 126;

/** The display on either side of the well: numbers under the held piece, the mode under the next ones. */
function WideHud(props: { rect: BoardRect; mods: ModStatus | null; calm: boolean }): ReactNode {
  const { rect: r, mods, calm } = props;
  const hud = useHud((s) => s);
  const ui = useSettings((s) => s.interface);
  const { showHold, showNext } = useSettings((s) => s.gameplay);
  const soundCues = useSettings((s) => s.accessibility.visualAudioCues);
  const stats = useStats();
  const { scale, pad, low } = hud.layout;
  const gap = 24 * scale;
  const { unit } = r;
  const leftStyle: CSSProperties = { top: r.y, right: `calc(100% - ${r.x - gap}px)`, opacity: ui.hudOpacity };
  const rightStyle: CSSProperties = { top: r.y, left: r.x + r.w + gap, opacity: ui.hudOpacity };
  const leftSide = ui.mirrored ? rightStyle : leftStyle;
  const rightSide = ui.mirrored ? leftStyle : rightStyle;
  const free = window.innerWidth - (r.x + r.w);
  // The panel of a mode begins under the last of the next pieces, or beside them where there are many.
  const beside = hud.nextShown > 3 && free > unit * 5 + 190 * scale;
  const under = r.h / 2 - unit * 6.3 + (hud.nextShown - 1) * unit * 2.75;
  // Beside them it may come as far as the two buttons in the corner: then it begins under those.
  const cornered = beside && !ui.mirrored && (low || unit * 5 + PANEL_WIDTH * scale > free - CORNER_WIDTH);
  const panelStyle: CSSProperties = {
    ...rightSide,
    top: cornered ? `max(${r.y}px, var(--corner))` : beside || hud.nextShown === 0 ? r.y : r.y + under,
    ...(beside ? (ui.mirrored ? { right: `calc(100% - ${r.x - unit * 5}px)` } : { left: r.x + r.w + unit * 5 }) : {}),
    // The buttons for the thumbs have the corner.
    ...(pad ? { maxWidth: free - gap - pad.width * 2 - PAD_GAP * 3 } : {}),
  };
  // With buttons the power-ups stand over those of the hand that moves the piece; one over the
  // other where a row of them would come under the numbers.
  const stacked = pad !== null && r.x - gap - 150 * scale < 214 * scale + PAD_GAP * 2;
  const powerStyle: CSSProperties = pad
    ? { [ui.mirrored ? 'right' : 'left']: `max(${PAD_GAP * 2}px, var(--safe-${ui.mirrored ? 'right' : 'left'}))`, bottom: `calc(var(--safe-bottom) + ${padHeight(pad.height) + PAD_GAP}px)`, opacity: ui.hudOpacity }
    : { ...leftSide, top: undefined, bottom: `calc(100% - ${r.y + r.h}px)` };
  return (
    <>
      <div className={`hud-column ${ui.mirrored ? 'start' : 'end'}`} style={leftSide}>
        {showHold ? <span className="hud-label pod-label">Hold</span> : null}
        <div className="hud-stats">
          {hud.voyage ? (
            <span className="hud-voyage" data-testid="hud-voyage">
              Leg {hud.voyage.leg} of {hud.voyage.legs}: {hud.voyage.stage}
            </span>
          ) : null}
          {stats.map((s) => (
            <Stat key={s.id} stat={s} />
          ))}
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
        <div className={`hud-power ${stacked ? 'is-stacked' : ''}`} style={powerStyle}>
          <PowerBar energy={mods.energy} />
        </div>
      ) : null}
      {soundCues ? (
        // In the stats column, below the numbers: always on screen at any aspect ratio.
        // With power-ups there they make room for them.
        <SoundCues style={{ ...leftSide, top: r.y + r.h * (mods?.energy && !low ? 0.44 : 0.55) }} align={ui.mirrored ? 'start' : 'end'} reducedMotion={calm} />
      ) : null}
    </>
  );
}

export function Hud(): ReactNode {
  const hud = useHud((s) => s);
  const ui = useSettings((s) => s.interface);
  const calm = useSettings(reducedMotion);
  const touch = useApp((s) => s.device) === 'touch';
  const mods = useModHud((s) => s);
  if (!hud.visible || !hud.boardRect) return null;
  const r = hud.boardRect;
  const { tall, low, scale, pad, insets } = hud.layout;
  return (
    <div
      className={`hud ${tall ? 'is-tall' : low ? 'is-low' : ''} ${touch ? 'is-touch' : ''}`}
      style={{ '--hud-scale': scale, '--unit': `${r.unit}px`, '--well': `${r.w}px` } as CSSProperties}
      data-testid="hud"
    >
      {tall ? <TallHud rect={r} mods={mods} calm={calm} /> : <WideHud rect={r} mods={mods} calm={calm} />}
      {tall && mods?.energy ? (
        <div className="hud-power" style={{ left: '50%', transform: 'translateX(-50%)', top: `calc(100% - ${insets.bottom - 8}px)`, opacity: ui.hudOpacity }}>
          <PowerBar energy={mods.energy} />
        </div>
      ) : null}
      {mods && !hud.ending ? <WarningSign status={mods} rect={r} /> : null}
      {ui.showCallouts ? (
        // Clear of the stack, which hangs from above in a well that stands on its head.
        <div className="hud-callouts" style={{ left: r.x + r.w / 2, top: r.y + r.h * (mods?.turned ? 0.56 : 0.22) }}>
          {hud.callouts.map((c) => (
            <div key={c.id} className={`callout tone-${c.tone}`} style={{ '--intensity': c.intensity, '--fit': Math.min(1, 12 / c.title.length), '--long': c.title.length } as CSSProperties}>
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
      {touch ? <GestureHint rect={r} /> : null}
      <EndingWords rect={r} />
      {hud.danger ? <div className="hud-danger" style={{ left: r.x - 6, top: r.y - 6, width: r.w + 12, height: r.h + 12 }} aria-hidden /> : null}
      {pad ? <TouchPad pad={pad} mirrored={ui.mirrored} turned={mods?.turned ?? false} halfTurns={hud.halfTurns} /> : null}
      <HudButtons />
    </div>
  );
}
