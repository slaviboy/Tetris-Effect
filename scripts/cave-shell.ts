/**
 * The rock of Echo Hollow as a solid surface, for `build-cave.ts`: the cave's field
 * (content/stages/echo-hollow/field.ts) is cut into triangles wherever the player can see it,
 * directly or in the lake.
 *
 * - The cave is cut into slabs by distance, and the cells of each are about the same size on
 *   screen: small folds near by, large ones far off. A slab reaches a cell into the next, so that
 *   no gap opens between them.
 * - A block of cells is only looked into when the field says rock may be in it, and when a coarse
 *   picture of how far one sees in every direction says that nothing nearer hides it.
 * - A corner of the surface lies on the rock itself, not between the cells' corners, and knows
 *   which way the rock faces there and how open it is.
 */
import { EYE, FAR, type Cave, type Hit } from '../content/stages/echo-hollow/field.ts';

export interface ShellOptions {
  /** The picture the rock must be whole in, as tangents from the eye: to each side, down and up. */
  readonly side: number;
  readonly down: number;
  readonly up: number;
  /** Size of a cell on screen, as a tangent (1/1407: a pixel of a 1080-line picture). */
  readonly cell: number;
  /** What is cut: the rock seen through the air, or the rock whose image is seen in the lake. */
  readonly seen: 'air' | 'lake';
}

/** One slab of the rock. */
export interface Shell {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly index: Uint32Array;
  /** Size of its cells in world units. */
  readonly cell: number;
}

/** Distances ahead of the eye where one slab ends and the next begins. */
export const SLABS = [12, 46, 62, 84, 114, 156, 214, 296, 432] as const;
/** The largest block that can be told empty by the field at its middle, which looks no further than 6 units. */
const BLOCK = 5;
/** How far the field may be wrong next to a sharp edge. */
const LIP = 1.4;
/** One line of sight of the coarse picture, as a tangent. */
const LOOK = 0.0105;
/** Lines of sight that share the open part of their way. */
const BUNDLE = 6;

/** How far one sees in every direction, for telling what is hidden. */
interface Distances {
  readonly across: number;
  readonly rise: number;
  readonly far: Float32Array;
  readonly side: number;
  readonly low: number;
}

function* distances(cave: Cave, o: ShellOptions): Generator<void, Distances> {
  const side = o.side + 0.04;
  const low = -o.down - 0.04;
  const across = Math.ceil((2 * side) / LOOK);
  const rise = Math.ceil((o.up + 0.04 - low) / LOOK);
  const far = new Float32Array(across * rise);
  const hit: Hit = { x: 0, y: 0, z: 0 };
  for (let k = 0; k < rise; k += BUNDLE) {
    for (let h = 0; h < across; h += BUNDLE) {
      const from = Math.max(6, cave.clear(-side + (h + BUNDLE / 2) * LOOK, low + (k + BUNDLE / 2) * LOOK, LOOK * BUNDLE * 0.72) * 0.985 - 0.2);
      for (let j = k; j < Math.min(rise, k + BUNDLE); j++) {
        for (let i = h; i < Math.min(across, h + BUNDLE); i++) {
          const t = cave.look(-side + (i + 0.5) * LOOK, low + (j + 0.5) * LOOK, hit, from);
          far[j * across + i] = t > 0 ? t : 2 * FAR;
        }
      }
    }
    yield;
  }
  return { across, rise, far, side, low };
}

/** Whether something of a ball of rock is seen: some line of sight that passes near it runs as far as it is. */
function seen(d: Distances, x: number, y: number, z: number, radius: number): boolean {
  const depth = EYE.z - z;
  if (depth < radius + 2) return true;
  const away = Math.hypot(x - EYE.x, y - EYE.y, depth) - radius - 1.2;
  // Two lines more to every side, for the camera's sway.
  const wide = radius / depth / LOOK + 2;
  const h = ((x - EYE.x) / depth + d.side) / LOOK;
  const k = ((y - EYE.y) / depth - d.low) / LOOK;
  const [h0, h1] = [Math.max(0, Math.floor(h - wide)), Math.min(d.across - 1, Math.floor(h + wide))];
  const [k0, k1] = [Math.max(0, Math.floor(k - wide)), Math.min(d.rise - 1, Math.floor(k + wide))];
  for (let j = k0; j <= k1; j++) for (let i = h0; i <= h1; i++) if (d.far[j * d.across + i]! >= away) return true;
  return false;
}

/** The eight corners of a cell: bit 0 to the side, bit 1 up, bit 2 towards the viewer. */
const EDGES: readonly (readonly [number, number])[] = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
/** A block's corners that nothing has asked for yet. */
const UNKNOWN = 1e9;

/** Cuts the rock into triangles, in slices, so that a page can go on drawing between them. */
export function* shellOf(cave: Cave, o: ShellOptions): Generator<void, Shell[]> {
  const view = yield* distances(cave, o);
  const slabs: Shell[] = [];
  const out: Hit = { x: 0, y: 0, z: 0 };
  const corner = new Float64Array(8);
  for (let slab = 0; slab + 1 < SLABS.length; slab++) {
    const [near, far] = [SLABS[slab]!, SLABS[slab + 1]!];
    const s = o.cell * Math.sqrt(near * far) * (slab === 0 ? 1.45 : 1);
    const cells = 2 ** Math.max(1, Math.floor(Math.log2(BLOCK / s)));
    const block = cells * s;
    // The slab, a cell more at its far end; the picture's edges; the water, with one cell under it.
    const wide = (o.side + 0.05) * (far + s);
    const x0 = Math.floor(-wide / block);
    const x1 = Math.ceil(wide / block);
    const low = cave.lake - 1.2 * s;
    const y0 = Math.floor(low / block);
    const y1 = Math.ceil((EYE.y + (o.up + 0.05) * far) / block);
    const z0 = Math.floor((EYE.z - far - s) / block);
    const z1 = Math.ceil((EYE.z - near) / block);
    const [nx, ny] = [(x1 - x0) * cells + 2, (y1 - y0) * cells + 2];
    const positions: number[] = [];
    const normals: number[] = [];
    const index: number[] = [];
    const vertexAt = new Map<number, number>();
    const signs: number[] = [];
    const keys: number[] = [];
    const side = cells + 1;
    const lattice = new Float32Array(side ** 3);
    for (let bz = z0; bz < z1; bz++) {
      for (let by = y0; by < y1; by++) {
        for (let bx = x0; bx < x1; bx++) {
          const [ox, oy, oz] = [bx * block, by * block, bz * block];
          lattice.fill(UNKNOWN);
          const at = (i: number, j: number, k: number): number => {
            const n = (k * side + j) * side + i;
            const known = lattice[n]!;
            return known !== UNKNOWN ? known : (lattice[n] = cave.air(ox + i * s, oy + j * s, oz + k * s));
          };
          const visit = (i: number, j: number, k: number, n: number): void => {
            const half = (n * s) / 2;
            const [cx, cy, cz] = [ox + i * s + half, oy + j * s + half, oz + k * s + half];
            const round = half * 1.7321;
            if (n > 1) {
              const a = cave.air(cx, cy, cz);
              // Under a lip of flowstone the field jumps by as much as the lip stands out.
              if (a > round + LIP || a < -1.6 * round - LIP) return;
              if (n >= 4 && !seen(view, cx, o.seen === 'air' ? cy : 2 * cave.lake - cy, cz, round)) return;
              const m = n / 2;
              for (let c = 0; c < 8; c++) visit(i + (c & 1) * m, j + ((c >> 1) & 1) * m, k + (c >> 2) * m, m);
              return;
            }
            if (cz > EYE.z - near || cz < EYE.z - far - s || cy < low - half) return;
            let mask = 0;
            for (let c = 0; c < 8; c++) {
              corner[c] = at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2));
              if (corner[c]! < 0) mask |= 1 << c;
            }
            if (mask === 0 || mask === 255) return;
            // Where the surface crosses the cell's edges, on the average, …
            let [x, y, z, count] = [0, 0, 0, 0];
            for (const [a, b] of EDGES) {
              if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
              const t = corner[a]! / (corner[a]! - corner[b]!);
              x += (a & 1) + ((b & 1) - (a & 1)) * t;
              y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
              z += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
              count++;
            }
            let [px, py, pz] = [ox + (i + x / count) * s, oy + (j + y / count) * s, oz + (k + z / count) * s];
            // … and from there on to the rock, no further than its cell and a little.
            cave.normal(px, py, pz, 0.42 * s, out);
            const off = Math.max(-0.6 * s, Math.min(0.6 * s, cave.air(px, py, pz)));
            px -= out.x * off;
            py -= out.y * off;
            pz -= out.z * off;
            const key = ((bz - z0) * cells + k) * nx * ny + ((by - y0) * cells + j) * nx + (bx - x0) * cells + i;
            vertexAt.set(key, positions.length / 3);
            keys.push(key);
            signs.push(mask);
            positions.push(px, py, pz);
            normals.push(out.x, out.y, out.z);
          };
          visit(0, 0, 0, cells);
        }
      }
      yield;
    }
    // A face for every edge of the lattice the rock crosses: it joins the four cells round that edge.
    const step = [1, nx, nx * ny] as const;
    for (let n = 0; n < keys.length; n++) {
      const key = keys[n]!;
      const mask = signs[n]!;
      const inside = mask & 1;
      for (let axis = 0; axis < 3; axis++) {
        if (((mask >> (1 << axis)) & 1) === inside) continue;
        const u = step[(axis + 1) % 3]!;
        const v = step[(axis + 2) % 3]!;
        const a = vertexAt.get(key);
        const b = vertexAt.get(key - u);
        const c = vertexAt.get(key - u - v);
        const d = vertexAt.get(key - v);
        if (a === undefined || b === undefined || c === undefined || d === undefined) continue;
        if (inside) index.push(a, b, c, a, c, d);
        else index.push(a, c, b, a, d, c);
      }
    }
    slabs.push({ positions: Float32Array.from(positions), normals: Float32Array.from(normals), index: Uint32Array.from(index), cell: s });
    yield;
  }
  return slabs;
}
