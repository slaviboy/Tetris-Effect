import { BufferAttribute, BufferGeometry, SphereGeometry } from 'three/webgpu';
import { cornersOf, type GridKind, type LatticeKind, type Point } from '../../game/grid/lattice';
import { APOTHEM } from '../materials/blockShape';
import { BLOCK_SIZE } from './blockGeometry';

/** How the edges of a block are worked: how far they are rounded off or cut, in how many steps, and how deep the block is. */
interface Cut {
  readonly radius: number;
  readonly steps: number;
  /** Share of the depth of a cube. */
  readonly depth: number;
  /** A cut edge shines as one plane instead of turning softly. */
  readonly flat?: boolean;
}

const SOFT: Cut = { radius: 0.113, steps: 5, depth: 1 };
/** The designs of the block library (`blockLibrary.ts`) in another shape: the same edges on a hexagon or a triangle. */
const CUTS: Readonly<Record<string, Cut>> = {
  soft: SOFT,
  procedural: SOFT,
  chamfer: { radius: 0.066, steps: 1, depth: 1, flat: true },
  faceted: { radius: 0.085, steps: 2, depth: 1, flat: true },
  pillow: { radius: 0.17, steps: 7, depth: 1 },
  framed: { radius: 0.05, steps: 3, depth: 1 },
  tile: { radius: 0.07, steps: 4, depth: 0.55 },
};

/** From the middle of a cell to its sides, before the gap between blocks is taken off. */
function inradius(corners: readonly Point[]): number {
  const [a, b] = [corners[0] as Point, corners[1] as Point];
  return Math.abs(a.x * b.y - a.y * b.x) / Math.hypot(b.x - a.x, b.y - a.y);
}

/** The corners of a block, counter-clockwise: those of its cell drawn in to leave the gap to its neighbours. */
export function blockCorners(grid: GridKind): Point[] {
  const cell = cornersOf(grid, 0);
  const k = APOTHEM[grid] / inradius(cell);
  return cell.map((c) => ({ x: c.x * k, y: c.y * k })).reverse();
}

/**
 * A block with the outline of a hexagon or a triangle and the depth of a cube. All its edges are
 * rounded by one radius, those at the front as those between its sides: it is the smaller prism
 * inside with a ball rolled over it. Triangles point to the right (+x); the board turns the others round.
 */
export function createPrism(corners: readonly Point[], { radius, steps, depth, flat = false }: Cut): BufferGeometry {
  const half = (BLOCK_SIZE / 2) * depth;
  const n = corners.length;
  // The way out of each side, and the corners of the prism inside.
  const out = corners.map((a, i) => {
    const b = corners[(i + 1) % n] as Point;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: (b.y - a.y) / length, y: -(b.x - a.x) / length };
  });
  const inner = corners.map((c, i) => {
    const [p, q] = [out[(i + n - 1) % n] as Point, out[i] as Point];
    const k = radius / (1 + p.x * q.x + p.y * q.y);
    return { x: c.x - (p.x + q.x) * k, y: c.y - (p.y + q.y) * k };
  });

  // Once around the outline: at each corner from the way out of one side to that of the next.
  const around: { at: Point; angle: number }[] = [];
  corners.forEach((_, i) => {
    const [p, q] = [out[(i + n - 1) % n] as Point, out[i] as Point];
    const from = Math.atan2(p.y, p.x);
    let turn = Math.atan2(q.y, q.x) - from;
    if (turn < 0) turn += Math.PI * 2;
    for (let s = 0; s <= steps; s++) around.push({ at: inner[i] as Point, angle: from + (turn * s) / steps });
  });

  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  // From the front over the side to the back.
  const profile = [...Array.from({ length: steps + 1 }, (_, s) => ({ tilt: (Math.PI / 2) * (1 - s / steps), z: half - radius })), ...Array.from({ length: steps + 1 }, (_, s) => ({ tilt: (-Math.PI / 2) * (s / steps), z: radius - half }))];
  for (const { tilt, z } of profile) {
    for (const { at, angle } of around) {
      const [cx, cy, cz] = [Math.cos(tilt) * Math.cos(angle), Math.cos(tilt) * Math.sin(angle), Math.sin(tilt)];
      position.push(at.x + cx * radius, at.y + cy * radius, z + cz * radius);
      normal.push(cx, cy, cz);
    }
  }
  const ring = around.length;
  for (let r = 0; r + 1 < profile.length; r++) {
    for (let i = 0; i < ring; i++) {
      const j = (i + 1) % ring;
      const [a, b, c, d] = [r * ring + i, r * ring + j, (r + 1) * ring + i, (r + 1) * ring + j];
      index.push(a, c, b, b, c, d);
    }
  }
  for (const side of [1, -1]) {
    const first = position.length / 3;
    for (const c of inner) {
      position.push(c.x, c.y, side * half);
      normal.push(0, 0, side);
    }
    for (let i = 1; i + 1 < n; i++) index.push(first, ...(side > 0 ? [first + i, first + i + 1] : [first + i + 1, first + i]));
  }

  let g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(position.flatMap((v, i) => (i % 3 === 2 ? [] : [v + 0.5]))), 2));
  g.setIndex(index.filter((_, i) => i % 3 === 0).flatMap((a, t) => {
    const [b, c] = [index[t * 3 + 1] as number, index[t * 3 + 2] as number];
    return isPoint(position, a, b, c) ? [] : [a, b, c];
  }));
  if (flat) {
    g = g.toNonIndexed();
    g.computeVertexNormals();
  }
  g.computeBoundingSphere();
  return g;
}

/** Where corners fall together (the front ends in the corners of the prism inside), a triangle has no area. */
function isPoint(position: readonly number[], ...corners: [number, number, number]): boolean {
  const [a, b, c] = corners.map((i) => [position[i * 3] as number, position[i * 3 + 1] as number, position[i * 3 + 2] as number] as const) as [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
  const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-9;
}

/** A block design (`BLOCK_GEOMETRIES`) as a hexagon or a triangle. */
export function createShapeBlock(grid: LatticeKind, design: string): BufferGeometry {
  if (design === 'orb') {
    const g = new SphereGeometry(APOTHEM[grid] * 0.96, 40, 28);
    g.computeBoundingSphere();
    return g;
  }
  return createPrism(blockCorners(grid), CUTS[design] ?? SOFT);
}
