import type { PieceType } from '../pieces/pieces';
import { turned, type LatticeKind, type Spot } from './lattice';

/**
 * The pieces of the two other grids. Each takes the place, and so the colour, of a tetromino it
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

type Pieces = Readonly<Record<PieceType, LatticePiece>>;

const HEXAGONS: Pieces = {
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

/** The first set of triangles. Hard to play with: it is the choice for experts now. */
const TRIANGLES: Pieces = {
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

/** Three triangles, the long side on the right. They turn about its middle. */
const THREE: LatticePiece = { cells: [[-1, -1], [1, -2], [2, -1]], positions: 6 };

/**
 * Triangles that are easy to play with (the owner's wish of 2027-01-01, after playing with the first set):
 * straight strips only. They come in upright, all in the same column and as wide as it, so that a piece fits
 * wherever the ground slopes like its lower end; a single triangle fits into the smallest gap. Somebody who
 * is new to triangles clears about seven times as many lines with them (a simulation of such a player;
 * round and bent pieces made it harder, every one of them). The deal (`STRIP_BAG`) has the three twice and no L.
 */
const STRIPS: Pieces = {
  // five, the long side on the left
  I: { cells: [[-2, -2], [-1, -1], [1, -2], [2, -1], [4, -2]], positions: 6 },
  // two: one stays where it is and the other goes round it, as the middle of all even strips does
  O: { cells: [[-1, -1], [1, -2]], positions: 3, shift: [[0, 0], [-3, 0], [-3, 0]] },
  T: THREE,
  // four, mirrored
  S: { cells: [[-1, -1], [1, -2], [2, -1], [4, -2]], positions: 3, shift: [[0, 0], [0, 0], [3, -3]] },
  Z: { cells: [[-2, -2], [-1, -1], [1, -2], [2, -1]], positions: 3, shift: [[0, 0], [-3, 0], [-3, 0]] },
  // one
  J: { cells: [[1, -2]], positions: 2 },
  L: THREE,
};

/** What a bag of strips holds. */
export const STRIP_BAG: readonly PieceType[] = ['I', 'O', 'T', 'T', 'S', 'Z', 'J'];

/** Another set of pieces than the first one of a grid; the rules of a game name it (`RuleConfig.pieceSet`). */
export type PieceSet = 'strips';

const FIRST: Readonly<Record<LatticeKind, Pieces>> = { hexagon: HEXAGONS, triangle: TRIANGLES };

export function piecesOf(kind: LatticeKind, set?: PieceSet): Pieces {
  return set === 'strips' && kind === 'triangle' ? STRIPS : FIRST[kind];
}

/** The cells of a piece in one of its six positions, around the point it turns about. */
export function spotsOf(piece: LatticePiece, rotation: number): readonly Spot[] {
  const position = rotation % piece.positions;
  let cells = piece.cells;
  for (let i = 0; i < position; i++) cells = cells.map(turned);
  const by = piece.shift?.[position];
  return by ? cells.map(([a, b]) => [a + by[0], b + by[1]] as const) : cells;
}
