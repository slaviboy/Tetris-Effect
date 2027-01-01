import type { PieceType } from '../pieces/pieces';
import { turned, type LatticeKind, type Spot } from './lattice';

/**
 * The seven pieces of the two other grids. Each takes the place, and so the colour, of a tetromino it
 * is like: a bar for I, the compact one for O, the one that is the same on both sides for T, and two pairs of
 * mirrored ones for S and Z, J and L. They were chosen by playing thousands of games with every set of
 * such pieces: with these, lines come about as often, and a stack stays about as tidy, as with tetrominoes.
 */
export interface LatticePiece {
  /** Cells as it comes in, around the point it turns about, in thirds of a step. */
  readonly cells: readonly Spot[];
  /** Positions that differ; after these it lies as it did before. */
  readonly positions: 2 | 3 | 6;
  /** What a position is moved by, so that a piece without a middle of its own does not wander as it turns. */
  readonly shift?: readonly Spot[];
}

/** Hexagons are written in whole steps. */
const hex = (cells: readonly Spot[], positions: 2 | 3 | 6, shift?: readonly Spot[]): LatticePiece => ({
  cells: cells.map(thrice),
  positions,
  ...(shift ? { shift: shift.map(thrice) } : {}),
});
const thrice = ([a, b]: Spot): Spot => [3 * a, 3 * b];

const HEXAGONS: Readonly<Record<PieceType, LatticePiece>> = {
  // four in a line
  I: hex([[0, -1], [0, 0], [0, 1], [0, 2]], 3, [[0, 0], [0, 0], [0, 1]]),
  // four close together
  O: hex([[0, 0], [1, 0], [1, -1], [0, 1]], 3, [[0, 0], [0, 0], [1, 0]]),
  // three arms
  T: hex([[0, 0], [1, 0], [0, -1], [-1, 1]], 2),
  // three in a bend
  S: hex([[0, 0], [0, -1], [-1, 1]], 6),
  // three close together
  Z: hex([[0, 0], [1, 0], [0, 1]], 2, [[0, 0], [1, -1]]),
  // three in a line with one beside them, and its mirror image
  J: hex([[0, -1], [0, 0], [0, 1], [1, -1]], 6),
  L: hex([[1, -1], [0, 0], [-1, 1], [0, 1]], 6),
};

const TRIANGLES: Readonly<Record<PieceType, LatticePiece>> = {
  // a strip of five
  I: { cells: [[-2, -2], [-1, -1], [-2, 1], [-1, 2], [-2, 4]], positions: 6 },
  // four around a corner: it lies in the floor as in a bowl
  O: { cells: [[1, -2], [-1, -1], [-2, 1], [-1, 2]], positions: 6 },
  // three around a corner
  T: { cells: [[1, -2], [-1, -1], [-2, 1]], positions: 6 },
  // strips of four, mirrored
  S: { cells: [[1, -2], [2, -1], [1, 1], [2, 2]], positions: 3, shift: [[0, 0], [0, 0], [3, 0]] },
  Z: { cells: [[-1, 2], [1, 1], [2, -1], [4, -2]], positions: 3, shift: [[0, 0], [3, -3], [3, -3]] },
  // strips of six, mirrored
  J: { cells: [[1, -5], [2, -4], [1, -2], [2, -1], [1, 1], [2, 2]], positions: 3, shift: [[0, 0], [0, 0], [3, -3]] },
  L: { cells: [[-4, 5], [-2, 4], [-1, 2], [1, 1], [2, -1], [4, -2]], positions: 3, shift: [[0, 0], [3, 0], [3, 0]] },
};

export const LATTICE_PIECES: Readonly<Record<LatticeKind, Readonly<Record<PieceType, LatticePiece>>>> = {
  hexagon: HEXAGONS,
  triangle: TRIANGLES,
};

/** The cells of a piece in one of its six positions, around the point it turns about. */
export function spotsOf(kind: LatticeKind, type: PieceType, rotation: number): readonly Spot[] {
  const piece = LATTICE_PIECES[kind][type];
  const position = rotation % piece.positions;
  let cells = piece.cells;
  for (let i = 0; i < position; i++) cells = cells.map(turned);
  const by = piece.shift?.[position];
  return by ? cells.map(([a, b]) => [a + by[0], b + by[1]] as const) : cells;
}
