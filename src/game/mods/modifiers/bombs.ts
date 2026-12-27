import { shapeCells } from '../../pieces/shapes';
import { MARK, paramsOf, type ModSpec } from '../config';
import type { Modifier } from '../modifier';
import type { ModRuntime } from '../runtime';

const KINDS = [MARK.bombCross, MARK.bombRound, MARK.bombSquare] as const;

/**
 * Every few pieces one carries a bomb. What a bomb does (it goes off when its row is cleared, when
 * another blast reaches it, or when it touches another bomb) belongs to the runtime, so bombs that
 * are left in the well keep working after the modifier has ended.
 */
export function bombs(m: ModRuntime, spec: ModSpec): Modifier {
  const { everyPieces } = paramsOf('bombs', spec);
  let left = Math.min(2, everyPieces);
  let last = -1;
  return {
    id: 'bombs',
    dress: (piece) => {
      if (piece.mark) return;
      left--;
      if (left > 0) return;
      left = everyPieces;
      // Never the same kind twice running: the three shapes ask for different places.
      let kind = m.rng.nextInt(KINDS.length);
      if (kind === last) kind = (kind + 1) % KINDS.length;
      last = kind;
      piece.mark = { cell: m.rng.nextInt(shapeCells(piece.type, 0, piece.size).length), id: KINDS[kind]! };
    },
    state: () => [left, last],
  };
}
