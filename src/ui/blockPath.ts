import { cornersOf, type LatticeKind, type Point } from '../game/grid/lattice';

const short = (v: number): number => Math.round(v * 1000) / 1000;

/** A closed line through `points`, which go round clockwise as they are seen, with its corners rounded: the path of an SVG or a `Path2D`. */
export function roundedPath(points: readonly Point[], radius: number): string {
  const n = points.length;
  const parts = points.map((p, i) => {
    const [a, b] = [points[(i + n - 1) % n] as Point, points[(i + 1) % n] as Point];
    const [before, after] = [Math.hypot(a.x - p.x, a.y - p.y), Math.hypot(b.x - p.x, b.y - p.y)];
    // An arc begins further from a sharp corner than from a blunt one.
    const half = Math.tan(Math.acos(((a.x - p.x) * (b.x - p.x) + (a.y - p.y) * (b.y - p.y)) / (before * after)) / 2);
    const reach = Math.min(radius / half, before / 2, after / 2);
    const at = (q: Point, length: number): string => `${short(p.x + ((q.x - p.x) * reach) / length)} ${short(p.y + ((q.y - p.y) * reach) / length)}`;
    const r = short(reach * half);
    return `${i === 0 ? 'M' : 'L'}${at(a, before)}A${r} ${r} 0 0 1 ${at(b, after)}`;
  });
  return `${parts.join('')}Z`;
}

/**
 * A hexagon or a triangle as the signs and the small pictures in the menus draw it, around the middle
 * of its cell and with y downwards: whether a triangle points to the right, how high the cell is, and how far
 * inside it the block ends.
 */
export function blockPath(grid: LatticeKind, right: boolean, height: number, inset: number, radius: number): string {
  const corners = cornersOf(grid, right);
  const [a, b] = corners as readonly [Point, Point];
  // All sides of a block are equally far from its middle.
  const reach = Math.abs(a.x * b.y - a.y * b.x) / Math.hypot(b.x - a.x, b.y - a.y);
  const size = height - inset / reach;
  return roundedPath(
    corners.map((p) => ({ x: p.x * size, y: -p.y * size })),
    radius,
  );
}
