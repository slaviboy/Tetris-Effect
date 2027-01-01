import { abs, float, fwidth, max, min, mix, step, vec2 } from 'three/tsl';
import type { GridKind, LatticeKind } from '../../game/grid/lattice';
import { HALF, borderDistance, cast, faceUV, type F, type V2, type V3 } from './surfaceKit';

/** What the surfaces have to know about the block they lie on, whatever its shape. */
export interface BlockShape {
  /** Distance from the border of the face a point belongs to: 0 on the block's edges. */
  readonly border: F;
  /** Where a point is on its face: upright on the front, along the side and back to front on a side. */
  readonly face: V2;
  /** The size of a pixel on the block. */
  readonly pixel: F;
  /**
   * How far a point is out towards each side, from 0 in the middle of the block to `APOTHEM` on
   * the side: in the order of `besideOf`, the cells on the other side of them.
   */
  readonly sides: readonly F[];
}

/**
 * From the middle of a block to its sides. A hexagon is as high as a cube; a triangle with a side of
 * 1.4 (`CELL_HEIGHT`) has less room around its middle. All of them leave the same gap to the next block.
 */
export const APOTHEM: Readonly<Record<GridKind, number>> = { square: HALF, hexagon: HALF, triangle: 0.374 };

const UP = Math.sqrt(3) / 2;

/** The second smallest of four: the smallest is the face a point lies on, the next one the nearest edge of it. */
function second(a: F, b: F, c: F, d: F): F {
  return cast<F>(min(max(min(a, b), min(c, d)), min(max(a, b), max(c, d))));
}

/** A cube is measured by its three axes alone (`surfaceKit.ts`); its sides are not asked for. */
export function cubeShape(p: V3): BlockShape {
  const face = faceUV(p);
  return { border: borderDistance(p), face, pixel: cast<F>(max(max(fwidth(face.x), fwidth(face.y)), float(1e-4))), sides: [] };
}

/**
 * A prism. `g` is the point as the geometry has it (a triangle always points to the right there), `p`
 * the same point upright, as it is seen.
 */
export function prismShape(grid: LatticeKind, g: V3, p: V3): BlockShape {
  // Three directions cover both: a hexagon has a side at either end of each, a triangle at one end.
  const right = cast<F>(g.x.mul(grid === 'hexagon' ? UP : 0.5));
  const up = cast<F>(g.y.mul(grid === 'hexagon' ? 0.5 : UP));
  const a = grid === 'hexagon' ? cast<F>(g.y) : cast<F>(right.add(up));
  const b = grid === 'hexagon' ? cast<F>(right.add(up)) : cast<F>(right.sub(up));
  const c = grid === 'hexagon' ? cast<F>(right.sub(up)) : cast<F>(g.x.negate());
  const half = APOTHEM[grid];
  const reach = (v: F): F => (grid === 'hexagon' ? cast<F>(abs(v)) : v);
  const from = (v: F): F => cast<F>(float(half).sub(reach(v)));
  const [da, db, dc] = [from(a), from(b), from(c)];
  const dz = cast<F>(float(HALF).sub(abs(g.z)));

  // The face a point lies on is the one it is nearest to; on a side, x runs along it and y from back to front.
  const onFront = step(dz, min(da, min(db, dc)));
  const onA = step(da, min(db, dc));
  const onB = step(db, min(da, dc));
  const along = (nx: number, ny: number): F => cast<F>(p.x.mul(ny).sub(p.y.mul(nx)));
  const [na, nb, nc] = grid === 'hexagon' ? ([[0, 1], [UP, 0.5], [UP, -0.5]] as const) : ([[0.5, UP], [0.5, -UP], [-1, 0]] as const);
  const side = mix(mix(along(nc[0], nc[1]), along(nb[0], nb[1]), onB), along(na[0], na[1]), onA);

  return {
    border: second(da, db, dc, dz),
    face: cast<V2>(mix(vec2(side, p.z), p.xy, onFront)),
    // Measured on the block and not on its faces: from one face to the next their coordinates jump, and
    // along an edge that runs across the pixels at an angle a fine line would break up into dots.
    pixel: cast<F>(max(max(fwidth(p.x), fwidth(p.y)), max(fwidth(p.z), float(1e-4)))),
    sides: grid === 'hexagon' ? [a, b, c, cast<F>(a.negate()), cast<F>(b.negate()), cast<F>(c.negate())] : [a, b, c],
  };
}
