import type { Engine } from '../../core/engine';
import type { ActivePiece } from '../../core/types';
import { PIECE_TYPES, type PieceType } from '../../pieces/pieces';
import { paramsOf, type ModSpec } from '../config';
import type { Modifier } from '../modifier';
import type { ModRuntime } from '../runtime';

/** Pieces that change on the way down: they turn by themselves or become another piece, after a flicker. */
export function randomizer(m: ModRuntime, spec: ModSpec): Modifier {
  const { chance, warnMs } = paramsOf('randomizer', spec);

  const change = (piece: ActivePiece): void => {
    if (piece.mutation === 'turn') {
      const quarter = (1 + m.rng.nextInt(3)) as 1 | 2 | 3;
      if (m.control.turnPiece(piece, quarter)) m.control.emit({ type: 'mutate', tick: m.tickNow, piece: piece.type, how: 'turn' });
      return;
    }
    const others = PIECE_TYPES.filter((t) => t !== piece.type);
    const type = others[m.rng.nextInt(others.length)] as PieceType;
    if (m.control.reshape(piece, { type })) m.control.emit({ type: 'mutate', tick: m.tickNow, piece: type, how: 'morph' });
  };

  return {
    id: 'randomizer',
    dress: (piece) => {
      if (piece.size === 'single' || m.rng.nextInt(100) >= chance) return;
      piece.mutateIn = warnMs + 300 + m.rng.nextInt(1500);
      piece.mutation = m.rng.nextInt(2) === 0 ? 'turn' : 'morph';
    },
    tick: () => {
      for (const p of m.control.falling()) {
        if (p.mutateIn === undefined || p.slide !== undefined) continue;
        if (--p.mutateIn > 0) continue;
        p.mutateIn = undefined;
        change(p);
      }
    },
  };
}

/** How many of the next pieces are shown, and turn round together. */
export const REVERSED_WINDOW = 5;

/**
 * How many of the next pieces are shown: as many as the player wants. A queue that runs backwards and
 * the pieces of a puzzle are shown whole, whatever the setting.
 */
export function nextShown(engine: Engine, wanted: number): number {
  if (engine.mods?.live.hideNext) return 0;
  if (engine.mods?.has('reverseQueue')) return REVERSED_WINDOW;
  return engine.queue.left !== null ? 6 : wanted;
}

/** Every few pieces the queue runs the other way: the piece shown last comes first. */
export function reverseQueue(m: ModRuntime, spec: ModSpec): Modifier {
  const { everyPieces } = paramsOf('reverseQueue', spec);
  let left = everyPieces;
  const turn = (): void => {
    m.queueReversed = !m.queueReversed;
    m.engine.queue.reverse(REVERSED_WINDOW);
    m.control.emit({ type: 'queueTurn', tick: m.tickNow, reversed: m.queueReversed });
  };
  return {
    id: 'reverseQueue',
    begin: turn,
    end: () => {
      if (m.queueReversed) turn();
    },
    settled: () => {
      if (--left > 0) return 0;
      left = everyPieces;
      turn();
      return 0;
    },
    status: (s) => {
      s.gauges.push({ id: 'reverseQueue', unit: 'pieces', value: left, max: everyPieces, warn: left <= 2 });
    },
    state: () => [left],
  };
}
