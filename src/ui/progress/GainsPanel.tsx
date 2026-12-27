import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { extrasOf, itemOf } from '../../app/extras';
import { useHud } from '../../app/stores';
import { ACHIEVEMENTS, type Achievement } from '../../progress/achievements';
import type { Extra } from '../../progress/extras';
import { levelAt } from '../../progress/levels';
import type { Gains } from '../../progress/record';
import { reducedMotion, useSettings } from '../../settings/store';
import type { StageInfo } from '../../stages/registry';
import { formatScore } from '../format';
import { toneOf } from '../menus/cards';
import { Sign } from '../modes/Emblem';
import { ExtraPicture } from './ExtraPicture';
import { blocksOf, momentsOf, type Moment } from './filling';
import { LevelRow } from './LevelRow';
import { signOf } from './signs';

/** So many achievements are told in full; more of them stand side by side, with their names. */
const IN_FULL = 2;

/** What has been told already: who comes back from a replay finds it as it was. */
const told = new WeakSet<Gains>();

/** Goes through the moments of the row, one after the other; at once at the last one if nothing is to move. */
function useMoments(from: number, xp: number, still: boolean): { readonly moment: Moment; readonly done: boolean } {
  const [moments] = useState(() => momentsOf(from, xp));
  const last = moments.length - 1;
  const [at, setAt] = useState(still ? last : 0);
  const moment = moments[at] as Moment;
  useEffect(() => {
    if (at >= last) return;
    if (moment.phase === 'breaking') shell.audio.play('levelUp');
    const timer = setTimeout(() => setAt(at + 1), moment.ms);
    return () => clearTimeout(timer);
  }, [at, last, moment]);
  return { moment, done: at >= last };
}

function Earned(props: { achievements: readonly Achievement[]; /** They come after so many lines. */ after: number }): ReactNode {
  const { achievements } = props;
  const inFull = achievements.length <= IN_FULL;
  return (
    <ul className={`gains-earned${inFull ? '' : ' is-many'}`} aria-label="Achievements" data-testid="gains-achievements">
      {achievements.map((a, i) => (
        <li key={a.id} style={{ '--n': props.after + i } as CSSProperties}>
          <Sign sign={signOf(a)} />
          <span className="gains-name">{a.name}</span>
          {inFull ? (
            <>
              <b>+{formatScore(a.xp)}</b>
              <span className="gains-text">{a.text}</span>
            </>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function Opened(props: { extras: readonly Extra[]; after: number }): ReactNode {
  return (
    <ul className="gains-earned gains-extras" aria-label="Extras" data-testid="gains-extras">
      {props.extras.map((e, i) => (
        <li key={e.id} style={{ '--n': props.after + i } as CSSProperties}>
          <ExtraPicture kind={e.kind} item={e.item} />
          <span className="gains-name">{itemOf(e).name}</span>
          <span className="gains-text">{e.kind === 'blocks' ? 'New blocks' : 'New colours for the menus'}: put them on under Progress.</span>
        </li>
      ))}
    </ul>
  );
}

/** What a game brought: the points and what they are for, goals of the day, achievements, extras, and the row of the level that fills with them. */
export function GainsPanel(props: { gains: Gains; world: StageInfo | undefined }): ReactNode {
  const { from, xp, parts, goals, achievements } = props.gains;
  const calm = useSettings(reducedMotion);
  const [again] = useState(() => told.has(props.gains));
  const { moment, done } = useMoments(from, xp, calm || again);
  const earned = ACHIEVEMENTS.filter((a) => achievements.includes(a.id));
  const extras = extrasOf(props.gains.extras);
  const hasEarned = earned.length + extras.length > 0;
  const lines = [
    ...parts.map((g) => ({ ...g, goal: false })),
    ...goals.map((g) => ({ ...g, goal: true })),
    ...(earned.length > IN_FULL ? [{ text: `${earned.length} achievements`, xp: earned.reduce((sum, a) => sum + a.xp, 0), goal: true }] : []),
  ];
  useEffect(() => {
    if (!done || told.has(props.gains)) return;
    told.add(props.gains);
    if (hasEarned) shell.audio.play('unlock');
  }, [done, hasEarned, props.gains]);
  const before = levelAt(from);
  const after = levelAt(from + xp);
  // Beside the well, under the piece that would have been next.
  const edge = useHud((h) => (h.boardRect ? Math.round(h.boardRect.x + h.boardRect.w) : null));
  const top = useHud((h) => (h.boardRect ? Math.round(h.boardRect.y + (h.boardRect.h / 20) * 3.7) : null));
  return (
    <section className={`gains${again ? ' is-told' : ''}`} data-testid="gains" aria-label="What it brought" style={{ ...toneOf(props.world), ...(edge === null ? {} : { '--board-edge': `${edge}px`, '--board-top': `${top}px` }) } as CSSProperties}>
      <div className="gains-all">
        <h2 className="gains-level">
          <span key={moment.level} className={moment.level > before.level ? 'is-new' : ''} data-testid="gains-level">
            Level {moment.level}
          </span>
          <b data-testid="gains-xp">+{formatScore(xp)}</b>
        </h2>
        <LevelRow xp={from + xp} moment={moment} before={moment.level > before.level ? 0 : blocksOf(before)} />
        <p className="gains-left">{formatScore(after.size - after.into)} points to level {after.level + 1}</p>
        <ul className="gains-parts">
          {lines.map((g, i) => (
            <li key={g.text} className={g.goal ? 'is-goal' : ''} style={{ '--n': i } as CSSProperties}>
              {g.text}
              <b>+{formatScore(g.xp)}</b>
            </li>
          ))}
        </ul>
        {earned.length > 0 ? <Earned achievements={earned} after={lines.length} /> : null}
        {extras.length > 0 ? <Opened extras={extras} after={lines.length + earned.length} /> : null}
      </div>
    </section>
  );
}
