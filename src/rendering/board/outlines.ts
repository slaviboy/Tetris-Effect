import { besideOf, cornersOf, middleOf, pointsRight, type GridKind, type Point } from '../../game/grid/lattice';
import type { CellPos } from '../../game/core/types';

/** A point of a line with the way out of what the line goes around (one long). */
export interface LinePoint extends Point {
  readonly outX: number;
  readonly outY: number;
}

/** A line that goes clockwise around something, its corners rounded. */
export interface Line {
  readonly points: readonly LinePoint[];
  readonly closed: boolean;
}

/**
 * Rounds the corners of a line that goes clockwise around something. The line can then be drawn at
 * any distance from it (`along`) and keeps its thickness in every corner, which is why each corner
 * is an arc: one that bends outwards (a block that sticks out) as well as one that bends inwards.
 * A sharp corner is rounded less where more than `most` would be cut off it.
 */
export function rounded(points: readonly Point[], radius: number, closed: boolean, most = Infinity, steps = 5): Line {
  const n = points.length;
  const line: LinePoint[] = [];
  const way = (a: Point, b: Point): { x: number; y: number; length: number } => {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: (b.x - a.x) / length, y: (b.y - a.y) / length, length };
  };
  points.forEach((p, i) => {
    const before = points[i - 1] ?? (closed ? points[n - 1] : undefined);
    const after = points[i + 1] ?? (closed ? points[0] : undefined);
    if (!before || !after) {
      const d = before ? way(before, p) : after ? way(p, after) : { x: 1, y: 0 };
      line.push({ x: p.x, y: p.y, outX: -d.y, outY: d.x });
      return;
    }
    const [d, e] = [way(before, p), way(p, after)];
    // Positive when the line turns to the left: what it goes around bends in there.
    const turn = Math.atan2(d.x * e.y - d.y * e.x, d.x * e.x + d.y * e.y);
    if (Math.abs(turn) < 1e-4) {
      line.push({ x: p.x, y: p.y, outX: -d.y, outY: d.x });
      return;
    }
    const round = Math.min(radius, most / (1 / Math.cos(turn / 2) - 1));
    const reach = Math.min(round * Math.tan(Math.abs(turn) / 2), d.length * 0.48, e.length * 0.48);
    const r = reach / Math.tan(Math.abs(turn) / 2);
    const side = turn > 0 ? 1 : -1;
    const from = { x: p.x - d.x * reach, y: p.y - d.y * reach };
    const centre = { x: from.x - d.y * r * side, y: from.y + d.x * r * side };
    const start = Math.atan2(d.x, -d.y);
    for (let s = 0; s <= steps; s++) {
      const angle = start + (turn * s) / steps;
      const [outX, outY] = [Math.cos(angle), Math.sin(angle)];
      line.push({ x: centre.x - outX * r * side, y: centre.y - outY * r * side, outX, outY });
    }
  });
  return { points: line, closed };
}

/** A point `distance` outside a line (inside it when negative). */
export function along(p: LinePoint, distance: number): Point {
  return { x: p.x + p.outX * distance, y: p.y + p.outY * distance };
}

/**
 * The edges of a group of cells: every side that has no cell of the group on its other side, strung
 * together clockwise. More than one line when the group falls apart or has a hole. `place` says where
 * the middle of a cell is, for cells of height `size`; `fold` is which way a well of triangles lies.
 */
export function edgesOf(grid: GridKind, cells: readonly CellPos[], place: (x: number, y: number) => Point, size: number, { mirrored = false, fold = 0 } = {}): Point[][] {
  const key = (p: Point): string => `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`;
  const has = (x: number, y: number): boolean => cells.some((c) => c.x === x && c.y === y);
  const sides = new Map<string, [Point, Point][]>();
  for (const c of cells) {
    const middle = place(c.x, c.y);
    const corners = cornersOf(grid, pointsRight(c.x, c.y, fold)).map((o) => ({ x: middle.x + (mirrored ? -o.x : o.x) * size, y: middle.y + o.y * size }));
    besideOf(grid, c.x, c.y, fold).forEach((o, k) => {
      if (has(o.x, o.y)) return;
      const [a, b] = [corners[k] as Point, corners[(k + 1) % corners.length] as Point];
      // In a mirror the corners go round the other way.
      const side: [Point, Point] = mirrored ? [b, a] : [a, b];
      const from = key(side[0]);
      sides.set(from, [...(sides.get(from) ?? []), side]);
    });
  }
  const lines: Point[][] = [];
  for (;;) {
    const first = [...sides.values()].find((s) => s.length > 0)?.[0];
    if (!first) return lines;
    const line: Point[] = [];
    let side: [Point, Point] | undefined = first;
    while (side) {
      const from = key(side[0]);
      sides.set(from, (sides.get(from) ?? []).filter((s) => s !== side));
      line.push(side[0]);
      side = next(side, sides.get(key(side[1])) ?? []);
    }
    lines.push(straightened(line));
  }
}

/** Of the sides that begin where one ends, the one that turns furthest to the right: cells that only touch in a corner stay apart. */
function next([a, b]: readonly [Point, Point], from: readonly [Point, Point][]): [Point, Point] | undefined {
  const turn = ([, c]: readonly [Point, Point]): number => Math.atan2((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x), (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y));
  return [...from].sort((p, q) => turn(p) - turn(q))[0];
}

/** Leaves out the points of a closed line that lie on a straight piece of it. */
function straightened(line: readonly Point[]): Point[] {
  const n = line.length;
  return line.filter((p, i) => {
    const [a, b] = [line[(i + n - 1) % n] as Point, line[(i + 1) % n] as Point];
    return Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) > 1e-6;
  });
}

/** The edges of some cells around the middle of the group (signs, previews in the menus): cells are one high. */
export function edgesAround(grid: GridKind, cells: readonly CellPos[]): Point[][] {
  return edgesOf(grid, cells, (x, y) => middleOf(grid, x, y), 1);
}
