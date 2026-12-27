import { paramsOf, type ModSpec } from '../config';
import type { Modifier } from '../modifier';
import { LADDER, nextObjective, progressOf, type Objective } from '../objectives';
import type { ModRuntime } from '../runtime';

/** Hands out one objective after another, counts it, and rewards it with points and, where there is a clock, with time. */
export function objectives(m: ModRuntime, spec: ModSpec): Modifier {
  const { set, lives } = paramsOf('objectives', spec);
  let step = 0;
  let current: Objective | null = null;
  let progress = 0;
  let pieces = 0;
  let holds = 0;
  /** A low stack only counts for a stack that was high. */
  let wasHigh = false;

  const give = (): void => {
    const last = current;
    current = nextObjective(set, step, m.rng, last);
    progress = 0;
    pieces = 0;
    holds = m.engine.stats.holds;
    wasHigh = false;
    if (current) m.control.emit({ type: 'objective', tick: m.tickNow, state: 'new', index: step });
    else m.control.win();
  };

  const done = (): void => {
    if (!current) return;
    m.control.emit({ type: 'objective', tick: m.tickNow, state: 'done', index: step });
    m.reward('objective', current.points, step + 1);
    if (current.gainMs > 0) m.addTime(current.gainMs);
    step++;
    give();
  };

  return {
    id: 'objectives',
    begin: () => {
      if (lives > 0) m.lives = { left: lives, of: lives };
      give();
    },
    placed: () => {
      pieces++;
      if (m.board.stackHeight() >= 5) wasHigh = true;
      if (current?.kind === 'noHold' && m.engine.stats.holds !== holds) {
        holds = m.engine.stats.holds;
        progress = 0;
      }
    },
    cleared: (clear) => {
      if (!current) return;
      if (current.kind === 'combo') progress = Math.max(progress, m.engine.combo + 1);
      else progress += progressOf(current, clear);
      if (progress >= current.target && current.kind !== 'low') done();
    },
    settled: () => {
      if (!current) return 0;
      if (current.kind === 'low') {
        const height = m.board.stackHeight();
        if (wasHigh && height <= current.target) {
          done();
          return 0;
        }
      }
      if (current.pieces === 0 || pieces < current.pieces) return 0;
      m.control.emit({ type: 'objective', tick: m.tickNow, state: 'missed', index: step });
      m.loseLife();
      if (m.engine.isOver) return 0;
      // The same step again, from the beginning.
      give();
      return 0;
    },
    status: (s) => {
      if (!current) return;
      const shown = current.kind === 'low' ? Math.min(current.target, m.board.stackHeight()) : progress;
      s.objective = { objective: current, progress: Math.min(shown, current.target), index: step, of: set === 'ladder' ? LADDER.length : 0, piecesLeft: current.pieces > 0 ? Math.max(0, current.pieces - pieces) : -1 };
    },
    state: () => [step, progress, pieces],
  };
}
