import type { ReactNode } from 'react';
import { useProgress } from '../../app/progressStore';
import { useApp, useHud } from '../../app/stores';
import type { BoardRect } from '../../rendering/view';
import { useSettings } from '../../settings/store';

/** Someone who has finished this many games knows how it is done. */
const FIRST_GAMES = 3;
/** It goes away when this many pieces have come. */
const PIECES = 4;

const TWO_FINGERS = 'Tap with two fingers';
const GESTURES = [
  ['Drag', 'to move'],
  ['Tap', 'to turn'],
  [TWO_FINGERS, 'to turn over'],
  ['Pull down', 'to fall faster'],
  ['Flick down', 'to drop at once'],
  ['Flick up', 'to hold'],
] as const;

/** What the fingers do, low over the well while the first pieces of the first games fall: gestures cannot be seen. */
export function GestureHint(props: { rect: BoardRect }): ReactNode {
  const { rect: r } = props;
  const playing = useApp((s) => s.screen) === 'game';
  const early = useHud((s) => s.pieces < PIECES && s.ending === null);
  const halfTurns = useHud((s) => s.halfTurns);
  const gestures = useSettings((s) => s.touch.controls !== 'buttons');
  const games = useProgress((s) => s.lifetime.games);
  if (!playing || !gestures || !early || games >= FIRST_GAMES) return null;
  return (
    <ul className="gesture-hint" style={{ left: r.x + r.w / 2, top: r.y + r.h * 0.54 }} data-testid="gesture-hint">
      {GESTURES.filter(([what]) => halfTurns || what !== TWO_FINGERS).map(([what, why]) => (
        <li key={what}>
          <b>{what}</b> {why}
        </li>
      ))}
    </ul>
  );
}
