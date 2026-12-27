import type { CSSProperties, ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { useApp, useHud } from '../../app/stores';
import { colorNameOf, paletteFor } from '../../config/palette';
import { ABILITY_INFO, modName, modText } from '../../game/mods/catalog';
import type { AbilitySlot, ModGauge, ModStatus } from '../../game/mods/modifier';
import { gaugeText, objectiveText, progressText, seconds, warningText } from '../../game/mods/words';
import type { PieceType } from '../../game/pieces/pieces';
import { shapeCells } from '../../game/pieces/shapes';
import { controlLabel } from '../../input/mappings/bindings';
import { useSettings } from '../../settings/store';
import { AbilityIcon } from '../components/AbilityIcon';
import { Glyph } from '../components/Glyph';

/** Blocks of a piece, small, in its color. */
export function MiniPiece(props: { type: PieceType; color: string }): ReactNode {
  const cells = shapeCells(props.type, 0);
  const minX = Math.min(...cells.map((c) => c.x));
  const minY = Math.min(...cells.map((c) => c.y));
  const w = Math.max(...cells.map((c) => c.x)) - minX + 1;
  const h = Math.max(...cells.map((c) => c.y)) - minY + 1;
  return (
    <svg className="mini-piece" viewBox={`0 0 ${w} ${h}`} style={{ aspectRatio: `${w} / ${h}` }} aria-hidden>
      {cells.map((c) => (
        <rect key={`${c.x},${c.y}`} x={c.x - minX + 0.05} y={h - 1 - (c.y - minY) + 0.05} width="0.9" height="0.9" rx="0.16" fill={props.color} />
      ))}
    </svg>
  );
}

/** A thin bar that is full at 1. */
function Bar(props: { value: number; tone?: string }): ReactNode {
  return (
    <span className={`mod-bar ${props.tone ?? ''}`} aria-hidden>
      <span style={{ transform: `scaleX(${Math.max(0, Math.min(1, props.value))})` }} />
    </span>
  );
}

function Task(props: { task: NonNullable<ModStatus['objective']> }): ReactNode {
  const { task } = props;
  const contrast = useSettings((s) => s.accessibility.highContrast);
  const o = task.objective;
  const short = task.piecesLeft >= 0 && task.piecesLeft <= 5;
  return (
    <div className="mod-task" data-testid="mod-task" key={task.index}>
      <span className="hud-label">{task.of > 0 ? `Task ${task.index + 1} of ${task.of}` : `Task ${task.index + 1}`}</span>
      <span className="mod-task-text">
        {o.piece ? <MiniPiece type={o.piece} color={paletteFor(contrast)[o.piece]} /> : null}
        {objectiveText(o, (p) => colorNameOf(p, contrast))}
      </span>
      {o.kind === 'low' ? null : <Bar value={task.progress / o.target} tone="is-goal" />}
      <span className="mod-line">
        {progressText(task)}
        {task.piecesLeft >= 0 ? <span className={short ? 'is-short' : ''}>{task.piecesLeft === 1 ? 'last piece' : `${task.piecesLeft} pieces left`}</span> : null}
      </span>
    </div>
  );
}

function Gauge(props: { gauge: ModGauge; pendingRows: number }): ReactNode {
  const g = props.gauge;
  const { label, value } = gaugeText(g);
  const rows = g.id === 'garbage' ? props.pendingRows : 0;
  return (
    <div className={`mod-gauge ${g.warn ? 'is-warn' : ''}`} data-testid={`mod-gauge-${g.id}`}>
      <span className="hud-label">{label}</span>
      <span className="mod-value">{rows > 0 ? `${rows} coming` : value}</span>
      {g.max > 0 ? <Bar value={g.value / g.max} /> : null}
    </div>
  );
}

/** The chain of a combo mode: a number that grows, and grows hotter. */
function Chain(props: { chain: NonNullable<ModStatus['chain']> }): ReactNode {
  const { count, grace } = props.chain;
  const heat = count >= 20 ? 'is-3' : count >= 10 ? 'is-2' : count >= 5 ? 'is-1' : '';
  return (
    <div className={`mod-chain ${heat}`} data-testid="mod-chain">
      <span className="hud-label">Combo</span>
      <span className="mod-chain-count" key={count} style={{ '--heat': Math.min(1, count / 25) } as CSSProperties}>
        {count}
      </span>
      <span className="mod-line">
        {count > 1 ? `Worth ×${count}` : 'Clear with every piece'}
        <span className={grace === 0 ? 'is-short' : ''}>{grace === 0 ? 'No miss allowed' : grace === 1 ? '1 miss allowed' : `${grace} misses allowed`}</span>
      </span>
    </div>
  );
}

/** What the modifiers are up to, under the next pieces. */
export function ModPanel(props: { status: ModStatus }): ReactNode {
  const s = props.status;
  return (
    <div className="mod-panel" data-testid="mod-panel">
      {s.objective ? <Task task={s.objective} /> : null}
      {s.chain ? <Chain chain={s.chain} /> : null}
      {s.acting.map((a) => (
        <div key={a.spec.id} className="mod-acting" data-testid="mod-acting">
          <span className="mod-acting-name">{modName(a.spec)}</span>
          <span className="mod-acting-text">{modText(a.spec)}</span>
          {a.ms > 0 ? <Bar value={a.left / a.ms} tone="is-acting" /> : null}
        </div>
      ))}
      {s.gauges
        .filter((g) => g.id !== 'mirror')
        .map((g) => (
          <Gauge key={`${g.id}-${g.unit}`} gauge={g} pendingRows={s.pendingRows} />
        ))}
      {s.lives ? (
        <div className="mod-lives" data-testid="mod-lives" role="img" aria-label={`${s.lives.left} of ${s.lives.of} chances left`}>
          <span className="hud-label">Chances</span>
          <span className="mod-lives-row">
            {Array.from({ length: s.lives.of }, (_, i) => (
              <span key={i} className={i < (s.lives?.left ?? 0) ? 'is-left' : ''} />
            ))}
          </span>
        </div>
      ) : null}
    </div>
  );
}

function PowerSlot(props: { slot: AbilitySlot; index: number; energy: number; hint: string }): ReactNode {
  const { slot, index, energy, hint } = props;
  const { name, short, text } = ABILITY_INFO[slot.id];
  const state = slot.acting > 0 ? 'is-acting' : slot.ready ? 'is-ready' : slot.cooldown > 0 ? 'is-cooling' : 'is-short';
  // A ring round the edge: the time it still acts, else the time until it is ready.
  const ring = slot.acting > 0 ? slot.acting / slot.actingMs : slot.cooldown > 0 ? 1 - slot.cooldown / slot.cooldownMs : Math.min(1, energy / slot.cost);
  return (
    <button
      type="button"
      className={`power-slot ${state}`}
      style={{ '--ring': ring } as CSSProperties}
      onPointerDown={(e) => {
        // The game reacts to the press, as with a key, and keeps the keyboard.
        e.preventDefault();
        shell.useAbility(index);
      }}
      onClick={(e) => {
        // Screen readers and the like click without pressing.
        if (e.detail === 0) shell.useAbility(index);
      }}
      tabIndex={-1}
      aria-label={`${name}: ${text}`}
      title={`${name}: ${text}`}
      data-testid={`power-${slot.id}`}
    >
      <AbilityIcon id={slot.id} />
      <span className="power-name">{slot.acting > 0 ? seconds(slot.acting) : slot.cooldown > 0 ? seconds(slot.cooldown) : short}</span>
      {hint ? (
        <span className="power-key">
          <Glyph label={hint} />
        </span>
      ) : null}
    </button>
  );
}

/** Energy, and the three power-ups that live on it. */
export function PowerBar(props: { energy: NonNullable<ModStatus['energy']> }): ReactNode {
  const { value, max, slots } = props.energy;
  const device = useApp((s) => s.device);
  const family = useApp((s) => s.padFamily);
  const keyboard = useSettings((s) => s.keyboard);
  const gamepad = useSettings((s) => s.gamepad);
  const hintOf = (i: number): string => {
    const action = (['ability1', 'ability2', 'ability3'] as const)[i];
    const control = action ? (device === 'gamepad' ? gamepad : keyboard)[action][0] : undefined;
    return control ? controlLabel(control, family) : '';
  };
  return (
    <div className="power-bar" data-testid="power-bar">
      <div className="power-slots">
        {slots.map((slot, i) => (
          <PowerSlot key={slot.id} slot={slot} index={i} energy={value} hint={hintOf(i)} />
        ))}
      </div>
      <div className="power-energy" role="meter" aria-label="Energy" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
        <span className="power-energy-fill" style={{ transform: `scaleX(${value / max})` }} />
        {slots.map((slot) => (slot.cost < max ? <i key={slot.id} style={{ left: `${(slot.cost / max) * 100}%` }} /> : null))}
      </div>
    </div>
  );
}

/** Something happens to the well in a moment: a sign on its rim, with the time it leaves. */
export function WarningSign(props: { status: ModStatus; rect: { x: number; y: number; w: number; h: number } }): ReactNode {
  const { rect: r } = props;
  const g = props.status.gauges.find((x) => x.warn && x.warnMs !== undefined && x.value > 0);
  if (!g || g.warnMs === undefined) return null;
  return (
    // The sign hangs where the stack is, not where pieces come in.
    <div className={`mod-sign ${props.status.turned ? 'at-top' : ''}`} style={{ left: r.x - 6, top: r.y - 6, width: r.w + 12, height: r.h + 12 }} role="status" data-testid="mod-sign">
      <span className="mod-sign-label">
        {warningText(g.id)}
        <b>{Math.ceil(g.value / 1000)}</b>
      </span>
      <span className="mod-sign-bar" style={{ transform: `scaleX(${Math.min(1, g.value / g.warnMs)})` }} />
    </div>
  );
}

/** The last words of a game, over the well. */
export function EndingWords(props: { rect: { x: number; y: number; w: number; h: number } }): ReactNode {
  const ending = useHud((s) => s.ending);
  const { rect: r } = props;
  if (!ending) return null;
  return (
    <div className={`hud-ending tone-${ending.tone}`} style={{ left: r.x + r.w / 2, top: r.y + r.h * 0.4, width: r.w * 1.5, fontSize: r.w * 0.05 }} role="status" data-testid="hud-ending">
      <span className="hud-ending-title">{ending.title}</span>
      {ending.detail ? <span className="hud-ending-detail">{ending.detail}</span> : null}
    </div>
  );
}
