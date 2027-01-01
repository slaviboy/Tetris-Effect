import type { Cell } from '../pieces/pieces';

/** What the cells of a well are. */
export const GRID_KINDS = ['square', 'hexagon', 'triangle'] as const;
export type GridKind = (typeof GRID_KINDS)[number];
export type LatticeKind = Exclude<GridKind, 'square'>;

/**
 * Hexagons and triangles lie on one lattice whose steps are as long as a cell is high: `a` goes straight
 * up, `b` up to the right, so a point stands at (b · √3/2, a + b/2). Columns are upright for both, which is
 * why pieces fall straight down and the rows above a cleared one come down by exactly one. A row goes
 * across all columns in a zigzag. Places are counted in thirds of a step: then the middles of triangles
 * are whole numbers as well.
 *
 * - Hexagons lie flat side up, one in each column of a row; every other column stands half a cell higher.
 * - Triangles stand on their side edges, ▷ and ◁, two in each column of a row (x = 2 · column for ▷, and one
 *   more for ◁). The floor is high at the walls and low in every other place between two columns.
 */
export type Spot = readonly [a: number, b: number];

export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * How high a cell is when a square one is one high. Blocks of every shape hold about as much as each
 * other: a hexagon is as high as a square, and a triangle has to have sides this much longer.
 */
export const CELL_HEIGHT: Readonly<Record<GridKind, number>> = { square: 1, hexagon: 1, triangle: 1.4 };

/**
 * How much a clear is to everything that answers it: the world, the music, the hands. As many as its
 * lines, and four is what worlds keep their great moments for, because it is the most one piece can
 * clear. Rows of triangles are higher: there it is three, and they count as four.
 */
export const clearSize = (kind: GridKind, lines: number): number => (kind === 'triangle' && lines >= 3 ? lines + 1 : lines);

/** From one column to the next, for cells that are one high. */
export const COLUMN = Math.sqrt(3) / 2;
/** The side of a hexagon that is one high. */
export const HEX_SIDE = 1 / Math.sqrt(3);

const mod = (v: number, n: number): number => ((v % n) + n) % n;
const isOdd = (v: number): boolean => mod(v, 2) === 1;

/** A sixth of a turn, clockwise. */
export function turned([a, b]: Spot): Spot {
  return [-b, a + b];
}

/** Of the two triangles of a column in one row, whether ▷ (or ◁) is the upper one. */
function isUpper(column: number, right: boolean): boolean {
  return isOdd(column) !== right;
}

/** The cell of the well whose middle is at a spot. */
export function cellOf(kind: LatticeKind, [a, b]: Spot): Cell {
  const column = Math.floor(b / 3);
  if (kind === 'hexagon') return { x: column, y: a / 3 + Math.floor(column / 2) };
  const right = mod(b, 3) === 1;
  return { x: 2 * column + (right ? 0 : 1), y: ((2 * a + b) / 3 - (isUpper(column, right) ? 1 : 0)) / 2 };
}

/** The middle of a cell. */
export function spotOf(kind: LatticeKind, x: number, y: number): Spot {
  if (kind === 'hexagon') return pivotOf(kind, x, y);
  const column = Math.floor(x / 2);
  const right = mod(x, 2) === 0;
  const b = 3 * column + (right ? 1 : 2);
  return [(3 * (2 * y + (isUpper(column, right) ? 1 : 0)) - b) / 2, b];
}

/**
 * The point a piece at (x, y) turns around: the middle of that hexagon, or the corner that six triangles
 * share at the left end of the column, where the lower edge of row y begins.
 */
export function pivotOf(kind: LatticeKind, x: number, y: number): Spot {
  if (kind === 'hexagon') return [3 * (y - Math.floor(x / 2)), 3 * x];
  const column = x / 2;
  return [3 * (y - Math.ceil(column / 2)), 3 * column];
}

/** How x and y change when a piece in column `x` goes by a whole step of the lattice. */
export function moved(kind: LatticeKind, x: number, [a, b]: Spot): Cell {
  if (kind === 'hexagon') return { x: b, y: a + Math.floor((x + b) / 2) - Math.floor(x / 2) };
  const column = x / 2;
  return { x: 2 * b, y: a + Math.ceil((column + b) / 2) - Math.ceil(column / 2) };
}

/** How many columns a well has that is `width` cells wide. */
export function columnsOf(kind: GridKind, width: number): number {
  return kind === 'triangle' ? width / 2 : width;
}

/** The cells of a column in any one row, from the lower to the upper: one, or two triangles. */
export function cellsInColumn(kind: GridKind, column: number): readonly number[] {
  if (kind !== 'triangle') return [column];
  return isUpper(column, true) ? [2 * column + 1, 2 * column] : [2 * column, 2 * column + 1];
}

/** The cell right under another one, in the same column. Row -1 is the floor. */
export function under(kind: GridKind, { x, y }: Cell): Cell {
  if (kind !== 'triangle') return { x, y: y - 1 };
  const [lower, upper] = cellsInColumn(kind, Math.floor(x / 2)) as [number, number];
  return x === upper ? { x: lower, y } : { x: upper, y: y - 1 };
}

/** Whether cells at rest close no gap: each of them stands on the floor, on a block or on another one of them. */
export function fitsGround(kind: GridKind, cells: readonly Cell[], isFilled: (x: number, y: number) => boolean): boolean {
  return cells.every((c) => {
    const { x, y } = under(kind, c);
    return y < 0 || isFilled(x, y) || cells.some((o) => o.x === x && o.y === y);
  });
}

/** Steps to the cells on the other side of each side, clockwise, in the order of `cornersOf`. */
const AROUND: Readonly<Record<'hexagon' | 'right' | 'left', readonly Spot[]>> = {
  hexagon: [[3, 0], [0, 3], [-3, 3], [-3, 0], [0, -3], [3, -3]],
  right: [[1, 1], [-2, 1], [1, -2]],
  left: [[-1, -1], [2, -1], [-1, 2]],
};
const SQUARE_AROUND: readonly Spot[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];

/** Whether a triangle points to the right; hexagons and squares have one kind of cell only. */
export function pointsRight(x: number): boolean {
  return mod(x, 2) === 0;
}

/** The cells on the other side of each of a cell's sides, in the order of its sides (they may be outside the well). */
export function besideOf(kind: GridKind, x: number, y: number): readonly Cell[] {
  if (kind === 'square') return SQUARE_AROUND.map(([dx, dy]) => ({ x: x + dx, y: y + dy }));
  const [a, b] = spotOf(kind, x, y);
  const steps = AROUND[kind === 'hexagon' ? 'hexagon' : pointsRight(x) ? 'right' : 'left'];
  return steps.map(([da, db]) => cellOf(kind, [a + da, b + db]));
}

// ------------------------------------------------------------------ the picture of it

/** The middle of a cell, seen from the lower left of the box around the well. */
export function middleOf(kind: GridKind, x: number, y: number): Point {
  if (kind === 'square') return { x: x + 0.5, y: y + 0.5 };
  if (kind === 'hexagon') return { x: HEX_SIDE + x * COLUMN, y: y + (isOdd(x) ? 1 : 0.5) };
  const column = Math.floor(x / 2);
  const right = pointsRight(x);
  return { x: (column + (right ? 1 / 3 : 2 / 3)) * COLUMN, y: y + (isUpper(column, right) ? 1 : 0.5) };
}

/** The box around a well `width` cells wide. */
export function boxOf(kind: GridKind, width: number, rows: number): { readonly width: number; readonly height: number } {
  if (kind === 'square') return { width, height: rows };
  if (kind === 'hexagon') return { width: (width - 1) * COLUMN + 2 * HEX_SIDE, height: rows + 0.5 };
  return { width: (width / 2) * COLUMN, height: rows + 0.5 };
}

const SQUARE_CORNERS: readonly Point[] = [{ x: -0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: -0.5 }, { x: -0.5, y: -0.5 }];
const HEX_CORNERS: readonly Point[] = [
  { x: -HEX_SIDE / 2, y: 0.5 },
  { x: HEX_SIDE / 2, y: 0.5 },
  { x: HEX_SIDE, y: 0 },
  { x: HEX_SIDE / 2, y: -0.5 },
  { x: -HEX_SIDE / 2, y: -0.5 },
  { x: -HEX_SIDE, y: 0 },
];
const RIGHT_CORNERS: readonly Point[] = [{ x: -COLUMN / 3, y: 0.5 }, { x: (2 * COLUMN) / 3, y: 0 }, { x: -COLUMN / 3, y: -0.5 }];
const LEFT_CORNERS: readonly Point[] = [{ x: COLUMN / 3, y: -0.5 }, { x: (-2 * COLUMN) / 3, y: 0 }, { x: COLUMN / 3, y: 0.5 }];

/** The corners of a cell around its middle, clockwise. Side k goes from corner k to the next. */
export function cornersOf(kind: GridKind, x: number): readonly Point[] {
  if (kind === 'square') return SQUARE_CORNERS;
  if (kind === 'hexagon') return HEX_CORNERS;
  return pointsRight(x) ? RIGHT_CORNERS : LEFT_CORNERS;
}

/** The edge of a well: `wall` from the top right down, along the floor and up on the left; `top` closes it from left to right. */
export interface Outline {
  readonly wall: readonly Point[];
  readonly top: readonly Point[];
}

/** Every side of the well's cells that has nothing on its other side, strung together. */
export function outlineOf(kind: GridKind, width: number, rows: number): Outline {
  const key = (p: Point): string => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`;
  const parts = { wall: new Map<string, [Point, Point]>(), top: new Map<string, [Point, Point]>() };
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < width; x++) {
      const corners = cornersOf(kind, x);
      const middle = middleOf(kind, x, y);
      besideOf(kind, x, y).forEach((c, side) => {
        const open = c.y >= rows;
        if (!open && c.x >= 0 && c.x < width && c.y >= 0) return;
        const from = corners[side] as Point;
        const to = corners[(side + 1) % corners.length] as Point;
        const a = { x: middle.x + from.x, y: middle.y + from.y };
        // Beside the walls there is no top: a cell of the last row that looks out to the side is wall.
        const part = open && c.x >= 0 && c.x < width ? parts.top : parts.wall;
        part.set(key(a), [a, { x: middle.x + to.x, y: middle.y + to.y }]);
      });
    }
  }
  return { wall: strung(parts.wall, key), top: strung(parts.top, key) };
}

/** Joins sides that follow each other into one line; points on a straight piece of it are left out. */
function strung(sides: ReadonlyMap<string, readonly [Point, Point]>, key: (p: Point) => string): Point[] {
  const ends = new Set([...sides.values()].map(([, to]) => key(to)));
  const line: Point[] = [];
  let next = [...sides.entries()].find(([from]) => !ends.has(from))?.[1];
  if (next) line.push(next[0]);
  for (let left = sides.size; next && left > 0; left--) {
    const to: Point = next[1];
    const last = line[line.length - 1] as Point;
    const before = line[line.length - 2];
    const straight = before && Math.abs((last.x - before.x) * (to.y - last.y) - (last.y - before.y) * (to.x - last.x)) < 1e-6;
    if (straight) line[line.length - 1] = to;
    else line.push(to);
    next = sides.get(key(to));
  }
  return line;
}
