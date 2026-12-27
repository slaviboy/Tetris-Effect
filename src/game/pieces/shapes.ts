import { kickTests, pieceCells, PIECE_TYPES, type Cell, type PieceType, type Rotation } from './pieces';

/**
 * Sizes a piece may come in. `normal` is the tetromino itself; `giant` doubles every cell of it;
 * `tiny` stands in for it with one to three cells; `single` is the one cell a bomb is thrown as.
 */
export type PieceSize = 'normal' | 'giant' | 'tiny' | 'single';

export interface Shape {
  readonly boxSize: number;
  /** cells[rotation]: the occupied cells of each rotation state, from the bottom left. */
  readonly cells: readonly (readonly Cell[])[];
  /** order[rotation][k]: where the k-th cell of the spawn state has gone in this rotation. */
  readonly order: readonly (readonly number[])[];
}

/** What a tetromino shrinks to, top row first. Its silhouette still hints at the piece it stands for. */
const TINY_ROWS: Record<PieceType, readonly string[]> = {
  I: ['...', 'XXX', '...'],
  O: ['X'],
  T: ['.X', 'XX'],
  S: ['.X', 'XX'],
  Z: ['X.', 'XX'],
  J: ['X.', 'XX'],
  L: ['..', 'XX'],
};

function parse(rows: readonly string[]): Cell[] {
  const cells: Cell[] = [];
  rows.forEach((row, i) => {
    for (let x = 0; x < row.length; x++) if (row[x] === 'X') cells.push({ x, y: rows.length - 1 - i });
  });
  return cells;
}

/** The four states of a set of cells in an N×N box, sorted like the tetrominoes, with the way each cell takes. */
function build(spawn: readonly Cell[], boxSize: number, turns: boolean): Shape {
  const sorted = [...spawn].sort((a, b) => a.y - b.y || a.x - b.x);
  const cells: Cell[][] = [];
  const order: number[][] = [];
  let state = sorted;
  for (let r = 0; r < 4; r++) {
    if (r > 0 && turns) state = state.map(({ x, y }) => ({ x: y, y: boxSize - 1 - x }));
    const ranked = state.map((c, k) => ({ c, k })).sort((a, b) => a.c.y - b.c.y || a.c.x - b.c.x);
    cells.push(ranked.map((e) => e.c));
    const way = new Array<number>(state.length).fill(0);
    ranked.forEach((e, i) => (way[e.k] = i));
    order.push(way);
  }
  return { boxSize, cells, order };
}

const BOX: Record<PieceType, number> = { I: 4, O: 2, T: 3, S: 3, Z: 3, J: 3, L: 3 };

function shapesOf(type: PieceType): Record<PieceSize, Shape> {
  const normal = build(pieceCells(type, 0), BOX[type], type !== 'O');
  const doubled = pieceCells(type, 0).flatMap((c) => [0, 1].flatMap((dx) => [0, 1].map((dy) => ({ x: c.x * 2 + dx, y: c.y * 2 + dy }))));
  const tiny = TINY_ROWS[type];
  return {
    normal,
    giant: build(doubled, BOX[type] * 2, type !== 'O'),
    tiny: build(parse(tiny), tiny.length, type !== 'O'),
    single: build([{ x: 0, y: 0 }], 1, false),
  };
}

const SHAPES = Object.fromEntries(PIECE_TYPES.map((t) => [t, shapesOf(t)])) as Record<PieceType, Record<PieceSize, Shape>>;

export function shapeOf(type: PieceType, size: PieceSize = 'normal'): Shape {
  return SHAPES[type][size];
}

/** Occupied cells of a piece of any size, relative to its box. Tetrominoes share the arrays of `pieceCells`. */
export function shapeCells(type: PieceType, rotation: Rotation, size?: PieceSize): readonly Cell[] {
  if (size === undefined || size === 'normal') return pieceCells(type, rotation);
  return SHAPES[type][size].cells[rotation] as readonly Cell[];
}

/** Leftmost box column that puts a piece in the middle of `width` columns starting at `from`. */
export function centredColumn(type: PieceType, size: PieceSize | undefined, width: number, from = 0): number {
  return from + Math.floor((width - shapeOf(type, size).boxSize) / 2);
}

/** Box bottom row such that the lowest filled cells of the spawn state stand in row `spawnRow`. */
export function spawnBottom(type: PieceType, size: PieceSize | undefined, spawnRow: number): number {
  let lowest = Infinity;
  for (const c of shapeCells(type, 0, size)) lowest = Math.min(lowest, c.y);
  return spawnRow - lowest;
}

type Kicks = readonly (readonly [number, number])[];
const NO_KICK: Kicks = [[0, 0]];
const GIANT_KICKS = new Map<string, Kicks>();

/** Kick tests for a piece of any size: a giant tries the doubled steps first, then the plain ones. */
export function kicksFor(type: PieceType, size: PieceSize | undefined, from: Rotation, to: Rotation): Kicks {
  if (size === undefined || size === 'normal') return kickTests(type, from, to);
  if (size === 'single' || (size === 'tiny' && type === 'O')) return NO_KICK;
  // A tiny I turns in a box of three like the other small pieces.
  if (size === 'tiny') return kickTests('T', from, to);
  const key = `${type}${from}${to}`;
  let kicks = GIANT_KICKS.get(key);
  if (!kicks) {
    const plain = kickTests(type, from, to);
    kicks = [...plain.map(([x, y]) => [x * 2, y * 2] as const), ...plain.slice(1), [1, 0], [-1, 0]];
    GIANT_KICKS.set(key, kicks);
  }
  return kicks;
}
