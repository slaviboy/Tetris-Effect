import { PIECE_TYPES, type Cell, type PieceType, type Rotation } from '../pieces/pieces';
import { centredColumn, kicksFor, shapeCells, spawnBottom, type PieceSize } from '../pieces/shapes';
import { besideOf, cellOf, moved, pivotOf, type GridKind, type LatticeKind, type Spot } from './lattice';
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
 * for everything that is different from squares. Cells are seen from the place (x, y) of their piece. With
 * hexagons they depend on its column, because every other one stands half a cell higher.
 */
export interface Grid {
  readonly kind: GridKind;
  /** Which of its sets of pieces, where it has more than one. */
  readonly set?: PieceSet;
  /** Turns until a piece has gone round once. */
  readonly turns: 4 | 6;
  /** Rows that a piece falls at a time. A triangle fits into the row below only the other way round, so these fall two. */
  readonly fall: 1 | 2;
  /** Blocks in a piece, on average. */
  readonly blocks: number;
  /** Where a piece comes in: in the middle, its lowest cells in row `row`. */
  start(type: PieceType, size: PieceSize | undefined, width: number, row: number, fold?: number): Cell;
  cells(type: PieceType, rotation: Rotation, size: PieceSize | undefined, x: number): readonly Cell[];
  /** What has to be free for a piece to fall once, seen from where it is then. */
  below(type: PieceType, rotation: Rotation, size: PieceSize | undefined, x: number): readonly Cell[];
  /** The ways to the side, `columns` wide (left of 0: to the left). The first one that is free is taken. */
  aside(type: PieceType, rotation: Rotation, size: PieceSize | undefined, x: number, y: number, columns: number): readonly Step[];
  /** Where a piece that is turned may end up, in the order in which it is tried. */
  kicks(type: PieceType, size: PieceSize | undefined, from: Rotation, to: Rotation, x: number, y: number): readonly Kick[];
}

const SQUARES: Grid = {
  kind: 'square',
  turns: 4,
  fall: 1,
  blocks: 4,
  start: (type, size, width, row) => ({ x: centredColumn(type, size, width), y: spawnBottom(type, size, row) }),
  cells: (type, rotation, size) => shapeCells(type, rotation, size),
  below: (type, rotation, size) => shapeCells(type, rotation, size),
  aside: (type, rotation, size, _x, _y, columns) => [{ dx: columns, dy: 0, cells: shapeCells(type, rotation, size) }],
  kicks: (type, size, from, to) => kicksFor(type, size, from, to),
};

// ------------------------------------------------------------------ hexagons and triangles

const UP: Spot = [1, 0];
const DOWN: Spot = [-1, 0];
const UP_RIGHT: Spot = [0, 1];
const DOWN_RIGHT: Spot = [-1, 1];
const UP_LEFT: Spot = [1, -1];
const DOWN_LEFT: Spot = [0, -1];

/** What a piece of one kind, in one position and at an even or an odd place needs to know. */
interface Pose {
  readonly cells: readonly Cell[];
  readonly below: readonly Cell[];
  readonly left: readonly Step[];
  readonly right: readonly Step[];
}

/**
 * Of the two half steps to a side, whether the one upwards comes first. They alternate, so that a piece goes along the
 * row. With hexagons it depends on the column: odd ones stand half a cell higher. With triangles it depends on the
 * row, and a piece that has just gone down goes up next. That way it also follows the floor, however that lies.
 */
const upFirst = (kind: LatticeKind, odd: 0 | 1): boolean => (odd === 0) === (kind === 'hexagon');

/** A column further and seen from there, in whole steps: first along the row, then the other way round the corner. */
function asideSteps(kind: LatticeKind, odd: 0 | 1, dir: -1 | 1): readonly Spot[] {
  const [up, down] = dir > 0 ? [UP_RIGHT, DOWN_RIGHT] : [UP_LEFT, DOWN_LEFT];
  return upFirst(kind, odd) ? [up, down] : [down, up];
}

/** The triangles that one passes over on its way to the next of its kind: what lies between the two. */
function passed(from: Cell, to: Cell): Cell[] {
  const near = besideOf('triangle', to.x, to.y);
  return besideOf('triangle', from.x, from.y).filter((c) => near.some((n) => n.x === c.x && n.y === c.y));
}

function poseOf(kind: LatticeKind, piece: LatticePiece, rotation: number, odd: 0 | 1): Pose {
  // A place far enough from 0 that nothing is negative; only odd or even matters. Triangles turn where both are the same.
  const at = { x: 10 + odd, y: kind === 'triangle' ? 50 + odd : 50 };
  const [pa, pb] = pivotOf(kind, at.x, at.y);
  const here = spotsOf(piece, rotation)
    .map(([a, b]) => cellOf(kind, [a + pa, b + pb]))
    .sort((p, q) => p.y - q.y || p.x - q.x);
  const seenFrom = (cells: readonly Cell[], place: Cell): Cell[] => cells.map((c) => ({ x: c.x - place.x, y: c.y - place.y }));
  const step = (by: Spot): Step => {
    const d = moved(kind, at.x, by);
    const target = here.map((c) => {
      const own = moved(kind, c.x, by);
      return { x: c.x + own.x, y: c.y + own.y };
    });
    const over = kind === 'triangle' ? here.flatMap((c, i) => passed(c, target[i] as Cell)) : [];
    return { dx: d.x, dy: d.y, cells: seenFrom([...target, ...over], { x: at.x + d.x, y: at.y + d.y }) };
  };
  return {
    cells: seenFrom(here, at),
    below: step(DOWN).cells,
    left: asideSteps(kind, odd, -1).map(step),
    right: asideSteps(kind, odd, 1).map(step),
  };
}

/** Where a turned piece is tried: in place, beside it, higher, two columns away, and lower. The side it turns to comes first. */
function kickSpots(clockwise: boolean, upwards: boolean): readonly Spot[] {
  const side = (up: Spot, down: Spot): Spot[] => (upwards ? [up, down] : [down, up]);
  const [right, left] = [side(UP_RIGHT, DOWN_RIGHT), side(UP_LEFT, DOWN_LEFT)];
  return clockwise
    ? [[0, 0], ...right, ...left, UP, [-1, 2], [1, -2], DOWN, [2, 0]]
    : [[0, 0], ...left, ...right, UP, [1, -2], [-1, 2], DOWN, [2, 0]];
}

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

const SIXTHS = [0, 1, 2, 3, 4, 5] as const;

function latticeGrid(kind: LatticeKind, set?: PieceSet): Grid {
  const pieces = piecesOf(kind, set);
  const fall = kind === 'triangle' ? 2 : 1;
  const both = <T>(make: (odd: 0 | 1) => T): readonly [T, T] => [make(0), make(1)];
  const oddOf = (v: number): 0 | 1 => (v & 1 ? 1 : 0);
  /** What the order of ways depends on (`upFirst`). */
  const placeOf = (x: number, y: number): 0 | 1 => oddOf(kind === 'hexagon' ? x : y);

  const poses = new Map<PieceType, readonly (readonly [Pose, Pose])[]>(PIECE_TYPES.map((type) => [type, SIXTHS.map((r) => both((odd) => poseOf(kind, pieces[type], r, odd)))]));
  const pose = (type: PieceType, rotation: Rotation, odd: 0 | 1): Pose => (poses.get(type) as readonly (readonly [Pose, Pose])[])[rotation]?.[odd] as Pose;

  const kicksOf = (spots: readonly Spot[], odd: 0 | 1): readonly Kick[] =>
    spots.map((by) => {
      const d = moved(kind, 10 + odd, by);
      return [d.x, d.y] as const;
    });
  const kicks = both((odd) => both((clockwise) => kicksOf(kickSpots(clockwise === 1, upFirst(kind, odd)), odd)));
  // Hexagons are turned like any other way round: games with them were recorded before there was this.
  const halves =
    kind === 'triangle' &&
    new Map(PIECE_TYPES.map((type) => [type, SIXTHS.map((from) => both((odd) => kicksOf(halfTurn(pieces[type], from, kickSpots(true, upFirst(kind, odd))), odd)))]));

  return {
    kind,
    ...(set ? { set } : {}),
    turns: 6,
    fall,
    blocks: PIECE_TYPES.reduce((sum, type) => sum + pieces[type].cells.length, 0) / PIECE_TYPES.length,
    start: (type, _size, width, row, fold = 0) => {
      const x = Math.floor(width / 2);
      const rows = pose(type, 0, oddOf(x)).cells.map((c) => c.y);
      const [low, high] = [Math.min(...rows), Math.max(...rows)];
      let y = row - low;
      // Every other place for triangles is none: the one there points to the right.
      if (kind === 'triangle' && oddOf(x + y + fold)) y++;
      // Above the well is room for two cells. What does not get into it begins with its foot in the well, where it can be seen.
      while (y + high > row + 2 * fall - 1) y -= fall;
      return { x, y };
    },
    cells: (type, rotation, _size, x) => pose(type, rotation, oddOf(x)).cells,
    below: (type, rotation, _size, x) => pose(type, rotation, oddOf(x)).below,
    aside: (type, rotation, _size, x, y, columns) => pose(type, rotation, placeOf(x, y))[columns < 0 ? 'left' : 'right'],
    kicks: (type, _size, from, to, x, y) => {
      const turns = (to - from + 6) % 6;
      const odd = placeOf(x, y);
      if (halves && turns === 3) return halves.get(type)?.[from]?.[odd] as readonly Kick[];
      return kicks[odd][turns <= 3 ? 1 : 0];
    },
  };
}

const GRIDS: Readonly<Record<GridKind, Grid>> = { square: SQUARES, hexagon: latticeGrid('hexagon'), triangle: latticeGrid('triangle', 'short') };
const LONG = latticeGrid('triangle', 'long');

/** What the cells of a game are, and which pieces it brings: both are in its rules. */
export function gridOf(kind: GridKind | undefined, set?: PieceSet): Grid {
  return kind === 'triangle' && set === 'long' ? LONG : GRIDS[kind ?? 'square'];
}
