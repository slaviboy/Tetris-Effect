import type { Cell } from '../pieces/pieces';

/** What the cells of a well are. */
export const GRID_KINDS = ['square', 'hexagon', 'triangle'] as const;
export type GridKind = (typeof GRID_KINDS)[number];
export type LatticeKind = Exclude<GridKind, 'square'>;

/**
 * Hexagons and triangles lie on one lattice whose steps are as long as a cell is high: `a` goes straight
 * up, `b` up to the right, so a point stands at (b · √3/2, a + b/2). Columns are upright for both, which is
 * why pieces fall straight down. Places are counted in thirds of a step: then the middles of triangles
 * are whole numbers as well.
 *
 * - Hexagons lie flat side up, one in each column of a row. Every other column stands half a cell higher, so
 *   a row goes across the well in a zigzag.
 * - Triangles stand on their side edges, ▷ and ◁, one in each column of a row: <><><><>. A row is half a cell
 *   above the one below it, and which way they point changes from column to column and from row to row.
 *
 * **A well of triangles can lie in two ways**, its `fold`: the zigzag of the floor is high at the walls (0) or low
 * there (1). When a row goes, what stood above it comes down by half a cell and keeps its shape, which fits
 * only if the floor lies the other way from then on, and with it whatever is left below that row. A fold
 * between the two is a floor on its way from one to the other, for drawing.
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

/** How far a row is above the one below it, in the same measure. */
export const ROW_HEIGHT: Readonly<Record<GridKind, number>> = { square: 1, hexagon: 1, triangle: CELL_HEIGHT.triangle / 2 };

/** From one column to the next, for cells that are one high. */
export const COLUMN = Math.sqrt(3) / 2;
/** The side of a hexagon that is one high. */
export const HEX_SIDE = 1 / Math.sqrt(3);

const isOdd = (v: number): boolean => ((v % 2) + 2) % 2 === 1;

/** A sixth of a turn, clockwise. */
export function turned([a, b]: Spot): Spot {
  return [-b, a + b];
}

/** Whether the triangle in a cell of the well points to the right. */
export function pointsRight(x: number, y: number, fold = 0): boolean {
  return isOdd(x + y + fold);
}

/** The cell whose middle is at a spot. With triangles: in a well whose floor is high at the walls. */
export function cellOf(kind: LatticeKind, [a, b]: Spot): Cell {
  const column = Math.floor(b / 3);
  return { x: column, y: kind === 'hexagon' ? a / 3 + Math.floor(column / 2) : (2 * a + b) / 3 };
}

/**
 * The point a piece at (x, y) turns around: the middle of that hexagon, or the tip of that triangle. The place of
 * a piece of triangles is always one that points to the left: only there the tip is a point of the lattice.
 */
export function pivotOf(kind: LatticeKind, x: number, y: number): Spot {
  return [kind === 'hexagon' ? 3 * (y - Math.floor(x / 2)) : (3 * (y - x)) / 2, 3 * x];
}

/** How x and y change when something in column `x` goes by a whole step of the lattice. */
export function moved(kind: LatticeKind, x: number, [a, b]: Spot): Cell {
  return { x: b, y: kind === 'hexagon' ? a + Math.floor((x + b) / 2) - Math.floor(x / 2) : 2 * a + b };
}

/** Whether cells at rest close no gap: each of them stands on the floor, on a block or on another one of them. */
export function fitsGround(cells: readonly Cell[], isFilled: (x: number, y: number) => boolean): boolean {
  return cells.every(({ x, y }) => y === 0 || isFilled(x, y - 1) || cells.some((o) => o.x === x && o.y === y - 1));
}

const AROUND_SQUARE: readonly (readonly [number, number])[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
/** Steps to the cells on the other side of each side of a hexagon, clockwise. */
const AROUND_HEXAGON: readonly Spot[] = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];

/** The cells on the other side of each of a cell's sides, in the order of `cornersOf` (they may be outside the well). */
export function besideOf(kind: GridKind, x: number, y: number, fold = 0): readonly Cell[] {
  if (kind === 'square') return AROUND_SQUARE.map(([dx, dy]) => ({ x: x + dx, y: y + dy }));
  if (kind === 'hexagon') {
    return AROUND_HEXAGON.map((by) => {
      const d = moved(kind, x, by);
      return { x: x + d.x, y: y + d.y };
    });
  }
  // Two are above and below it in its column, and the third is behind its upright side: the other half of a <>.
  const to = pointsRight(x, y, fold) ? 1 : -1;
  return [{ x, y: y + to }, { x, y: y - to }, { x: x - to, y }];
}

// ------------------------------------------------------------------ the picture of it

/** The middle of a cell, seen from the lower left of the box around the well. */
export function middleOf(kind: GridKind, x: number, y: number, fold = 0): Point {
  if (kind === 'square') return { x: x + 0.5, y: y + 0.5 };
  if (kind === 'hexagon') return { x: HEX_SIDE + x * COLUMN, y: y + (isOdd(x) ? 1 : 0.5) };
  return { x: (x + (pointsRight(x, y, fold) ? 1 / 3 : 2 / 3)) * COLUMN, y: (y + 1) / 2 };
}

/** The box around a well `width` cells wide. */
export function boxOf(kind: GridKind, width: number, rows: number): { readonly width: number; readonly height: number } {
  if (kind === 'square') return { width, height: rows };
  if (kind === 'hexagon') return { width: (width - 1) * COLUMN + 2 * HEX_SIDE, height: rows + 0.5 };
  return { width: width * COLUMN, height: (rows + 1) / 2 };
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

/** The corners of a cell around its middle, clockwise. Side k goes from corner k to the next. `right`: a triangle points there. */
export function cornersOf(kind: GridKind, right = true): readonly Point[] {
  if (kind === 'square') return SQUARE_CORNERS;
  if (kind === 'hexagon') return HEX_CORNERS;
  return right ? RIGHT_CORNERS : LEFT_CORNERS;
}

/** The edge of a well: `wall` from the top right down, along the floor and up on the left; `top` closes it from left to right. */
export interface Outline {
  readonly wall: readonly Point[];
  readonly top: readonly Point[];
}

/** The zigzag right under a row of triangles, from wall to wall. */
export function underRow(width: number, row: number, fold = 0): Point[] {
  return Array.from({ length: width + 1 }, (_, x) => ({ x: x * COLUMN, y: (row + (isOdd(x + row) ? fold : 1 - fold)) / 2 }));
}

/** The edge that the cells of a well give it. With triangles it has as many points whatever the fold is, also between the two. */
export function outlineOf(kind: GridKind, width: number, rows: number, fold = 0): Outline {
  if (kind !== 'triangle') return aroundCells(kind, width, rows);
  // The walls end at the same height whichever way the rows lie.
  const box = boxOf(kind, width, rows);
  return { wall: [{ x: box.width, y: box.height }, ...underRow(width, 0, fold).reverse(), { x: 0, y: box.height }], top: underRow(width, rows, fold) };
}

/** Every side of the well's cells that has nothing on its other side, strung together. */
function aroundCells(kind: GridKind, width: number, rows: number): Outline {
  const key = (p: Point): string => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`;
  const parts = { wall: new Map<string, [Point, Point]>(), top: new Map<string, [Point, Point]>() };
  const corners = cornersOf(kind);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < width; x++) {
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
