import { PIECE_TYPES, type Cell, type PieceType, type Rotation } from '../pieces/pieces';
import { centredColumn, kicksFor, shapeCells, spawnBottom, type PieceSize } from '../pieces/shapes';
import { besideOf, cellOf, moved, pivotOf, spotOf, type GridKind, type LatticeKind, type Spot } from './lattice';
import { piecesOf, spotsOf, type LatticePiece, type PieceSet } from './latticePieces';

/** A way to go: by how much, and every cell that has to be free for it, seen from where the piece is then. */
export interface Step {
  readonly dx: number;
  readonly dy: number;
  readonly cells: readonly Cell[];
}

export type Kick = readonly [dx: number, dy: number];

/**
 * What the cells of a game are, and with that how pieces look, move, turn and fall. The engine asks it
 * for everything that is different from squares. Cells are seen from the place (x, y) of their piece;
 * with hexagons and triangles they depend on its column, because every other one stands half a row higher.
 */
export interface Grid {
  readonly kind: GridKind;
  /** Which of its sets of pieces; absent for the first. */
  readonly set?: PieceSet;
  /** Turns until a piece has gone round once. */
  readonly turns: 4 | 6;
  /** Cells of a row in one column: one, or the two triangles. */
  readonly perColumn: 1 | 2;
  /** Blocks in a piece, on average. */
  readonly blocks: number;
  /** Where a piece comes in: in the middle, its lowest cells in row `row`. */
  start(type: PieceType, size: PieceSize | undefined, width: number, row: number): Cell;
  cells(type: PieceType, rotation: Rotation, size: PieceSize | undefined, x: number): readonly Cell[];
  /** What has to be free for a piece to be one row lower, seen from there. */
  below(type: PieceType, rotation: Rotation, size: PieceSize | undefined, x: number): readonly Cell[];
  /** The ways to the side, `columns` wide (left of 0: to the left). The first one that is free is taken. */
  aside(type: PieceType, rotation: Rotation, size: PieceSize | undefined, x: number, columns: number): readonly Step[];
  /** Where a piece that is turned may end up, in the order in which it is tried. */
  kicks(type: PieceType, size: PieceSize | undefined, from: Rotation, to: Rotation, x: number): readonly Kick[];
}

const SQUARES: Grid = {
  kind: 'square',
  turns: 4,
  perColumn: 1,
  blocks: 4,
  start: (type, size, width, row) => ({ x: centredColumn(type, size, width), y: spawnBottom(type, size, row) }),
  cells: (type, rotation, size) => shapeCells(type, rotation, size),
  below: (type, rotation, size) => shapeCells(type, rotation, size),
  aside: (type, rotation, size, _x, columns) => [{ dx: columns, dy: 0, cells: shapeCells(type, rotation, size) }],
  kicks: (type, size, from, to) => kicksFor(type, size, from, to),
};

// ------------------------------------------------------------------ hexagons and triangles

const UP: Spot = [1, 0];
const DOWN: Spot = [-1, 0];
const UP_RIGHT: Spot = [0, 1];
const DOWN_RIGHT: Spot = [-1, 1];
const UP_LEFT: Spot = [1, -1];
const DOWN_LEFT: Spot = [0, -1];

/** What a piece of one kind, in one position, in an even or an odd column needs to know. */
interface Pose {
  readonly cells: readonly Cell[];
  readonly below: readonly Cell[];
  readonly left: readonly Step[];
  readonly right: readonly Step[];
}

/** A column further and seen from there, in whole steps: first along the row, then the other way round the corner. */
function asideSteps(kind: LatticeKind, column: number, dir: -1 | 1): readonly Spot[] {
  const [up, down] = dir > 0 ? [UP_RIGHT, DOWN_RIGHT] : [UP_LEFT, DOWN_LEFT];
  // Hexagons: odd columns stand half a cell higher. Triangles: between odd columns the floor is lower.
  return (column % 2 === 0) === (kind === 'hexagon') ? [up, down] : [down, up];
}

/** The triangles that one going by a step of the lattice passes over: what lies between where it was and where it is then. */
function passed(x: number, y: number, [a, b]: Spot): Cell[] {
  const [fromA, fromB] = spotOf('triangle', x, y);
  const to = cellOf('triangle', [fromA + 3 * a, fromB + 3 * b]);
  const near = besideOf('triangle', to.x, to.y);
  return besideOf('triangle', x, y).filter((c) => near.some((n) => n.x === c.x && n.y === c.y));
}

function poseOf(kind: LatticeKind, piece: LatticePiece, rotation: number, column: 0 | 1): Pose {
  // A place far enough from 0 that nothing is negative; only odd or even matters.
  const x = (10 + column) * (kind === 'triangle' ? 2 : 1);
  const y = 50;
  const [pa, pb] = pivotOf(kind, x, y);
  const here = spotsOf(piece, rotation)
    .map(([a, b]) => cellOf(kind, [a + pa, b + pb]))
    .sort((p, q) => p.y - q.y || p.x - q.x);
  const seenFrom = (cells: readonly Cell[], at: Cell): Cell[] => cells.map((c) => ({ x: c.x - at.x, y: c.y - at.y }));
  const step = (by: Spot): Step => {
    const d = moved(kind, x, by);
    const target = here.map((c) => {
      const [a, b] = spotOf(kind, c.x, c.y);
      return cellOf(kind, [a + 3 * by[0], b + 3 * by[1]]);
    });
    const over = kind === 'triangle' ? here.flatMap((c) => passed(c.x, c.y, by)) : [];
    return { dx: d.x, dy: d.y, cells: seenFrom([...target, ...over], { x: x + d.x, y: y + d.y }) };
  };
  return {
    cells: seenFrom(here, { x, y }),
    below: step(DOWN).cells,
    left: asideSteps(kind, column, -1).map(step),
    right: asideSteps(kind, column, 1).map(step),
  };
}

/** Where a turned piece is tried: in place, beside it, higher, two columns away, and lower. The side it turns to comes first. */
const KICKS_RIGHT: readonly (readonly Spot[])[] = [0, 1].map((low) => {
  const side = (up: Spot, down: Spot): Spot[] => (low ? [down, up] : [up, down]);
  return [[0, 0], ...side(UP_RIGHT, DOWN_RIGHT), ...side(UP_LEFT, DOWN_LEFT), UP, [-1, 2], [1, -2], DOWN, [2, 0]];
});
const KICKS_LEFT: readonly (readonly Spot[])[] = [0, 1].map((low) => {
  const side = (up: Spot, down: Spot): Spot[] => (low ? [down, up] : [up, down]);
  return [[0, 0], ...side(UP_LEFT, DOWN_LEFT), ...side(UP_RIGHT, DOWN_RIGHT), UP, [1, -2], [-1, 2], DOWN, [2, 0]];
});

/**
 * The same places for half a turn, the ones first where the middle of the piece stays nearest to where it is. A
 * strip that stands in a column stands in it again, its other end down, instead of in the next one.
 */
function halfTurn(piece: LatticePiece, from: number, places: readonly Spot[]): readonly Spot[] {
  const middleOf = (spots: readonly Spot[]): readonly [number, number] => [0, 1].map((k) => spots.reduce((sum, s) => sum + (s[k] as number), 0) / spots.length / 3) as [number, number];
  const [[a0, b0], [a1, b1]] = [middleOf(spotsOf(piece, from)), middleOf(spotsOf(piece, from + 3))];
  // Two steps of the lattice stand at an angle of 60 degrees.
  const way = ([a, b]: Spot): number => {
    const [da, db] = [a1 + a - a0, b1 + b - b0];
    return Math.round((da * da + da * db + db * db) * 1000);
  };
  return [...places].sort((p, q) => way(p) - way(q));
}

function latticeGrid(kind: LatticeKind, set?: PieceSet): Grid {
  const pieces = piecesOf(kind, set);
  const perColumn = kind === 'triangle' ? 2 : 1;
  const columnOf = (x: number): 0 | 1 => (((((x / perColumn) % 2) + 2) % 2) === 0 ? 0 : 1);
  const poses = new Map<PieceType, readonly (readonly [Pose, Pose])[]>(
    PIECE_TYPES.map((type) => [type, [0, 1, 2, 3, 4, 5].map((r) => [poseOf(kind, pieces[type], r, 0), poseOf(kind, pieces[type], r, 1)] as const)]),
  );
  const pose = (type: PieceType, rotation: Rotation, x: number): Pose => (poses.get(type) as readonly (readonly [Pose, Pose])[])[rotation]?.[columnOf(x)] as Pose;
  // In which order the two half steps to a side come depends on the column alone.
  const upFirst = (column: number): boolean => (column === 0) === (kind === 'hexagon');
  const kickOf = (column: number) => (by: Spot): Kick => {
    const d = moved(kind, (10 + column) * perColumn, by);
    return [d.x, d.y];
  };
  const kicks = [KICKS_LEFT, KICKS_RIGHT].map((lists) => [0, 1].map((column) => (lists[upFirst(column) ? 0 : 1] as readonly Spot[]).map(kickOf(column))));
  // Games with the first sets were recorded with half turns like any other.
  const halves = set && new Map(
    PIECE_TYPES.map((type) => [type, [0, 1, 2, 3, 4, 5].map((from) => [0, 1].map((column) => halfTurn(pieces[type], from, KICKS_RIGHT[upFirst(column) ? 0 : 1] as readonly Spot[]).map(kickOf(column))))]),
  );
  return {
    kind,
    ...(set ? { set } : {}),
    turns: 6,
    perColumn,
    blocks: PIECE_TYPES.reduce((sum, type) => sum + pieces[type].cells.length, 0) / PIECE_TYPES.length,
    start: (type, _size, width, row) => {
      const x = Math.floor(width / perColumn / 2) * perColumn;
      const rows = pose(type, 0, x).cells.map((c) => c.y);
      const [low, high] = [Math.min(...rows), Math.max(...rows)];
      // Just above the well, and no higher than two rows: a long strip of triangles begins with its foot in it, where it can be seen.
      return { x, y: row - low - Math.max(0, high - low - 1) };
    },
    cells: (type, rotation, _size, x) => pose(type, rotation, x).cells,
    below: (type, rotation, _size, x) => pose(type, rotation, x).below,
    aside: (type, rotation, _size, x, columns) => (columns < 0 ? pose(type, rotation, x).left : pose(type, rotation, x).right),
    kicks: (type, _size, from, to, x) => {
      const turns = (to - from + 6) % 6;
      if (halves && turns === 3) return halves.get(type)?.[from]?.[columnOf(x)] as readonly Kick[];
      const clockwise = turns <= 3;
      return kicks[clockwise ? 1 : 0]?.[columnOf(x)] as readonly Kick[];
    },
  };
}

const GRIDS: Readonly<Record<GridKind, Grid>> = { square: SQUARES, hexagon: latticeGrid('hexagon'), triangle: latticeGrid('triangle') };
const STRIPS = latticeGrid('triangle', 'strips');

/** What the cells of a game are, and which pieces it brings: both are in its rules. */
export function gridOf(kind: GridKind | undefined, set?: PieceSet): Grid {
  return kind === 'triangle' && set === 'strips' ? STRIPS : GRIDS[kind ?? 'square'];
}
