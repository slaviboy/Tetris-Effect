import { PIECE_TYPES, pieceCellId, type PieceType } from '../pieces/pieces';
import type { Rng } from '../random/rng';
import type { ObjectiveSet } from './config';
import type { Clear } from './modifier';

/**
 * Things to do in a mode with objectives. Plain data: the interface puts them into words, the
 * objectives modifier counts them.
 */
export type ObjectiveKind =
  /** Clear `target` lines. */
  | 'lines'
  /** Clear `lines` or more at once, `target` times. */
  | 'atOnce'
  /** Clear with a T-spin, `target` times. */
  | 'spin'
  /** Clear with `target` pieces in a row. */
  | 'combo'
  /** Clear `target` blocks of the colour of `piece`. */
  | 'color'
  /** Clear `target` lines with the piece `piece`. */
  | 'piece'
  /** Clear `target` lines without using Hold in between. */
  | 'noHold'
  /** Bring the stack down to `target` rows, from LOW_FROM or more. */
  | 'low'
  /** Empty the well, `target` times. */
  | 'empty';

export interface Objective {
  readonly kind: ObjectiveKind;
  readonly target: number;
  readonly lines?: number;
  readonly piece?: PieceType;
  /** Pieces allowed for it; 0: any number. */
  readonly pieces: number;
  readonly points: number;
  /** Time it gives back in modes with a clock, ms. */
  readonly gainMs: number;
}

/** A stack has to have been this high before it counts as brought down. */
export const LOW_FROM = 5;

/** What one clear adds to an objective. `combo` and `low` are states, not sums: they are read elsewhere. */
export function progressOf(objective: Objective, clear: Clear): number {
  switch (objective.kind) {
    case 'lines':
    case 'noHold':
      return clear.lines;
    case 'atOnce':
      return clear.chain === 0 && clear.lines >= (objective.lines ?? 2) ? 1 : 0;
    case 'spin':
      return clear.lines > 0 && clear.spin !== 'none' ? 1 : 0;
    case 'color': {
      const cell = objective.piece ? pieceCellId(objective.piece) : 0;
      return clear.gone.filter((c) => c.cell === cell).length;
    }
    case 'piece':
      return clear.piece?.type === objective.piece ? clear.lines : 0;
    case 'empty':
      return clear.perfect ? 1 : 0;
    default:
      return 0;
  }
}

/** The ladder of the Challenge mode: every step asks for more, each within so many pieces. */
export const LADDER: readonly Objective[] = [
  { kind: 'lines', target: 4, pieces: 20, points: 500, gainMs: 0 },
  { kind: 'atOnce', target: 1, lines: 2, pieces: 16, points: 700, gainMs: 0 },
  { kind: 'color', target: 12, piece: 'I', pieces: 34, points: 900, gainMs: 0 },
  { kind: 'combo', target: 2, pieces: 30, points: 1100, gainMs: 0 },
  { kind: 'piece', target: 4, piece: 'L', pieces: 36, points: 1300, gainMs: 0 },
  { kind: 'atOnce', target: 1, lines: 3, pieces: 24, points: 1600, gainMs: 0 },
  { kind: 'noHold', target: 8, pieces: 26, points: 1900, gainMs: 0 },
  { kind: 'color', target: 20, piece: 'T', pieces: 44, points: 2200, gainMs: 0 },
  { kind: 'atOnce', target: 1, lines: 4, pieces: 34, points: 2600, gainMs: 0 },
  { kind: 'combo', target: 3, pieces: 36, points: 3000, gainMs: 0 },
  { kind: 'low', target: 2, pieces: 24, points: 3400, gainMs: 0 },
  { kind: 'piece', target: 8, piece: 'J', pieces: 48, points: 3900, gainMs: 0 },
  { kind: 'atOnce', target: 2, lines: 3, pieces: 40, points: 4500, gainMs: 0 },
  { kind: 'spin', target: 1, pieces: 40, points: 5200, gainMs: 0 },
  { kind: 'atOnce', target: 2, lines: 4, pieces: 48, points: 6500, gainMs: 0 },
];

const any = (rng: Rng, list: readonly PieceType[]): PieceType => list[rng.nextInt(list.length)] as PieceType;

/** The next objective of a set. `step` counts from 0; `last` is the one before, so that none comes twice in a row. */
export function nextObjective(set: ObjectiveSet, step: number, rng: Rng, last: Objective | null): Objective | null {
  if (set === 'ladder') return LADDER[step] ?? null;
  const hard = Math.min(4, Math.floor(step / 3));
  const points = 400 + step * 150;
  const others = (skip: PieceType | undefined): PieceType[] => PIECE_TYPES.filter((t) => t !== skip);
  if (set === 'colors') {
    return { kind: 'color', piece: any(rng, others(last?.piece)), target: 8 + hard * 3, pieces: 0, points, gainMs: 20_000 - hard * 1500 };
  }
  if (set === 'shapes') {
    // The O clears two lines at a time and the I up to four; the others have it harder.
    return { kind: 'piece', piece: any(rng, others(last?.piece)), target: 2 + Math.floor(hard / 2), pieces: 0, points, gainMs: 24_000 - hard * 1500 };
  }
  const choices: Objective[] = [
    { kind: 'lines', target: 4 + hard * 2, pieces: 0, points, gainMs: 16_000 + hard * 2000 },
    { kind: 'atOnce', lines: 2, target: 1 + Math.floor(hard / 2), pieces: 0, points, gainMs: 15_000 + hard * 1500 },
    { kind: 'color', piece: any(rng, PIECE_TYPES), target: 8 + hard * 2, pieces: 0, points, gainMs: 18_000 },
    { kind: 'combo', target: hard >= 2 ? 3 : 2, pieces: 0, points: points + 150, gainMs: 18_000 },
  ];
  if (step >= 3) {
    choices.push({ kind: 'atOnce', lines: 3, target: 1, pieces: 0, points: points + 250, gainMs: 20_000 });
    choices.push({ kind: 'noHold', target: 5 + hard, pieces: 0, points, gainMs: 18_000 });
    choices.push({ kind: 'piece', piece: any(rng, PIECE_TYPES), target: 2, pieces: 0, points: points + 100, gainMs: 22_000 });
  }
  if (step >= 5) choices.push({ kind: 'atOnce', lines: 4, target: 1, pieces: 0, points: points + 600, gainMs: 28_000 });
  const fresh = choices.filter((c) => c.kind !== last?.kind || c.lines !== last?.lines);
  return fresh[rng.nextInt(fresh.length)] ?? null;
}
