import { pieceCells, type PieceType, type Rotation } from '../pieces/pieces';
import type { Puzzle } from './puzzles';

/**
 * Finds the ways to empty a puzzle: every piece in order, turned and moved above the stack, then
 * dropped straight down. Used to make the puzzles and to prove in a test that each has a solution.
 */

interface Drop {
  readonly rotation: Rotation;
  readonly x: number;
}

/** Rows as bit masks, from the bottom up. */
type Rows = readonly number[];

const SHAPES = new Map<PieceType, readonly { rotation: Rotation; width: number; rows: readonly number[]; low: number }[]>();

/** The turned shapes of a piece that differ from each other, pushed to the left edge. */
function shapesOf(type: PieceType): readonly { rotation: Rotation; width: number; rows: readonly number[]; low: number }[] {
  let shapes = SHAPES.get(type);
  if (shapes) return shapes;
  const seen = new Set<string>();
  const out: { rotation: Rotation; width: number; rows: number[]; low: number }[] = [];
  for (const rotation of [0, 1, 2, 3] as const) {
    const cells = pieceCells(type, rotation);
    const left = Math.min(...cells.map((c) => c.x));
    const low = Math.min(...cells.map((c) => c.y));
    const rows: number[] = [];
    for (const c of cells) rows[c.y - low] = (rows[c.y - low] ?? 0) | (1 << (c.x - left));
    const key = rows.join();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ rotation, width: Math.max(...cells.map((c) => c.x)) - left + 1, rows, low: left });
  }
  shapes = out;
  SHAPES.set(type, shapes);
  return shapes;
}

/** Solutions of a puzzle, up to `limit` of them, each as one drop per piece. */
export function solvePuzzle(puzzle: Puzzle, limit = 1): Drop[][] {
  const width = puzzle.rows[0]?.length ?? 0;
  const full = (1 << width) - 1;
  const start = [...puzzle.rows].reverse().map((row) => [...row].reduce((mask, c, x) => (c === '.' ? mask : mask | (1 << x)), 0));
  const found: Drop[][] = [];

  const place = (rows: Rows, index: number, path: readonly Drop[]): void => {
    if (found.length >= limit) return;
    if (index === puzzle.pieces.length) {
      if (rows.length === 0) found.push([...path]);
      return;
    }
    for (const shape of shapesOf(puzzle.pieces[index] as PieceType)) {
      for (let x = 0; x + shape.width <= width; x++) {
        const hits = (y: number): boolean => y < 0 || shape.rows.some((r, i) => ((rows[y + i] ?? 0) & (r << x)) !== 0);
        let y = rows.length;
        while (!hits(y - 1)) y--;
        // Every row has to go, and no more rows may begin: the pieces fit exactly.
        if (y + shape.rows.length > rows.length) continue;
        const next = rows.map((r, i) => r | ((shape.rows[i - y] ?? 0) << x)).filter((r) => r !== full);
        place(next, index + 1, [...path, { rotation: shape.rotation, x: x - shape.low }]);
        if (found.length >= limit) return;
      }
    }
  };
  place(start, 0, []);
  return found;
}
