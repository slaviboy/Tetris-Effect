import { EYE, type Slope, type Terraces } from './terraces';

/**
 * The stair cut out of the hillside (pure TypeScript, tested in terraces.test.ts).
 *
 * The hillside is sampled on a grid laid out from the eye, and every triangle of the grid is split at
 * the levels it spans. So the edges of the steps are the contour lines themselves and not a
 * staircase of grid cells, every water surface is level to the last bit, and neighbouring pieces
 * meet in the same points: there are no gaps. At each level stands a wall, on its lip the bank, and
 * behind the bank the water.
 */

/** The meshes, as plain arrays. */
export interface StairMesh {
  readonly water: {
    readonly position: Float32Array;
    /** Units to the water's edge at its own bank, units to the bank behind it, and the number of the step. */
    readonly shore: Float32Array;
    /** Uphill x, z as 16-bit fractions. */
    readonly uphill: Int16Array;
    readonly index: Uint32Array;
  };
  readonly earth: {
    readonly position: Float32Array;
    /**
     * Normal and face, as 16-bit fractions; the face (times `FACE_SCALE`) runs 0..1 up the wall of a
     * bank, 1..2 over its top down to the water it holds, and is 3 on the open hillside.
     */
    readonly face: Int16Array;
    readonly index: Uint32Array;
  };
}

export const FACE_SCALE = 4;

/** How finely the hillside is sampled: degrees between columns, and share of the distance between rows. */
export interface MeshDetail {
  readonly column: number;
  readonly row: number;
}

export const MESH_DETAIL: Readonly<Record<'low' | 'medium' | 'high' | 'ultra', MeshDetail>> = {
  low: { column: 0.8, row: 0.023 },
  medium: { column: 0.64, row: 0.019 },
  high: { column: 0.52, row: 0.0155 },
  ultra: { column: 0.42, row: 0.0125 },
};

/** Where the mesh begins and ends: units from the eye, and degrees to each side. Beyond `mid` and `fine` it is coarser. */
export const MESH_RANGE = { near: 36, mid: 240, far: 480, fine: 46, wide: 88 } as const;

/** Vertices and triangles as they come. */
class Pool {
  position = new Float32Array(90_000);
  extra: Float32Array;
  index = new Uint32Array(200_000);
  vertices = 0;
  indices = 0;
  constructor(readonly stride: number) {
    this.extra = new Float32Array(30_000 * stride);
  }
  vertex(x: number, y: number, z: number): number {
    if ((this.vertices + 1) * 3 > this.position.length) {
      const p = new Float32Array(this.position.length * 2);
      p.set(this.position);
      this.position = p;
      const e = new Float32Array(this.extra.length * 2);
      e.set(this.extra);
      this.extra = e;
    }
    this.position.set([x, y, z], this.vertices * 3);
    return this.vertices++;
  }
  /** A fan over the listed vertices (a convex piece, counter-clockwise from above). */
  fan(corners: readonly number[]): void {
    if (this.indices + corners.length * 3 > this.index.length) {
      const next = new Uint32Array(this.index.length * 2);
      next.set(this.index);
      this.index = next;
    }
    for (let i = 1; i < corners.length - 1; i++) {
      const a = corners[0] as number;
      const b = corners[i] as number;
      const c = corners[i + 1] as number;
      if (a === b || b === c || a === c) continue;
      this.index[this.indices++] = a;
      this.index[this.indices++] = b;
      this.index[this.indices++] = c;
    }
  }
}

/** A corner while the hillside is cut: x, z, smooth height, slope, uphill x, z, its number in the grid (-1 for a cut), and how wide a bank is there. */
type Corner = readonly [number, number, number, number, number, number, number, number];

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const between = (a: Corner, b: Corner, t: number): Corner => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t), lerp(a[4], b[4], t), lerp(a[5], b[5], t), -1, lerp(a[7], b[7], t)];
/** Where an edge crosses a level, always reckoned from its lower end, so that both triangles on it get the same point. */
const crossing = (a: Corner, b: Corner, fa: number, fb: number): Corner => (a[2] < b[2] || (a[2] === b[2] && a[0] < b[0]) ? between(a, b, fa / (fa - fb)) : between(b, a, fb / (fb - fa)));

/** The part of a convex piece where `f` is at least `level` (at most, with `below`). */
function clip(poly: readonly Corner[], f: (c: Corner) => number, level: number, below: boolean): Corner[] {
  const out: Corner[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i] as Corner;
    const b = poly[(i + 1) % poly.length] as Corner;
    const fa = below ? level - f(a) : f(a) - level;
    const fb = below ? level - f(b) : f(b) - level;
    if (fa >= 0) out.push(a);
    if (fa >= 0 !== fb >= 0) out.push(crossing(a, b, fa, fb));
  }
  return out;
}
const heightOf = (c: Corner): number => c[2];

/** Cuts the stair. `pause` is awaited between slices of the work. */
export async function cutStair(land: Terraces, detail: MeshDetail, pause?: () => Promise<void>): Promise<StairMesh> {
  const { levels, count } = land;
  const level = (k: number): number => levels[k] as number;
  const lip = land.shape.bank.height;

  const radii: number[] = [];
  for (let r: number = MESH_RANGE.near; r < MESH_RANGE.far; r *= 1 + detail.row * (r < MESH_RANGE.mid ? 1 : 2.2)) radii.push(r);
  // Columns, fine where the picture is and three times as wide at its sides, the same on both.
  const half: number[] = [];
  for (let a = detail.column / 2; a < MESH_RANGE.wide; a += detail.column * (a < MESH_RANGE.fine ? 1 : 3)) half.push(a);
  const angles = [...half.map((a) => -a).reverse(), ...half];
  const rows = radii.length;
  const cols = angles.length;
  const grid = new Array<Corner>(rows * cols);
  const o: Slope = { s: 0, ux: 0, uz: 0, g: 1 };
  for (let i = 0; i < rows; i++) {
    if (pause && i % 24 === 23) await pause();
    for (let j = 0; j < cols; j++) {
      const a = ((angles[j] as number) * Math.PI) / 180;
      const x = EYE.x + Math.sin(a) * (radii[i] as number);
      const z = EYE.z - Math.cos(a) * (radii[i] as number);
      land.slope(x, z, o);
      grid[i * cols + j] = [x, z, o.s, o.g, o.ux, o.uz, i * cols + j, land.bankWidth(x, z)];
    }
  }

  const water = new Pool(5);
  const earth = new Pool(4);
  // A grid point lies on one step only, so all the pieces round it share its vertex.
  const sharedWater = new Int32Array(rows * cols).fill(-1);
  const sharedEarth = new Int32Array(rows * cols).fill(-1);
  const corners: number[] = [];

  const waterPiece = (poly: readonly Corner[], k: number): void => {
    if (poly.length < 3) return;
    corners.length = 0;
    for (const c of poly) {
      const own = c[6] >= 0 && c[2] >= level(k) && c[2] < level(k + 1);
      let v = own ? (sharedWater[c[6]] as number) : -1;
      if (v < 0) {
        v = water.vertex(c[0], level(k), c[1]);
        water.extra.set([(c[2] - level(k) - land.bankSpan(k, c[3], c[7])) / c[3], (level(k + 1) - c[2]) / c[3], k, c[4], c[5]], v * 5);
        if (own) sharedWater[c[6]] = v;
      }
      corners.push(v);
    }
    water.fan(corners);
  };
  const earthVertex = (x: number, y: number, z: number, nx: number, ny: number, nz: number, face: number): number => {
    const n = Math.hypot(nx, ny, nz) || 1;
    const v = earth.vertex(x, y, z);
    earth.extra.set([nx / n, ny / n, nz / n, face / FACE_SCALE], v * 4);
    return v;
  };
  const hillPiece = (poly: readonly Corner[]): void => {
    if (poly.length < 3) return;
    corners.length = 0;
    for (const c of poly) {
      const own = c[6] >= 0 && (c[2] < level(0) || c[2] >= level(count));
      let v = own ? (sharedEarth[c[6]] as number) : -1;
      if (v < 0) {
        v = earthVertex(c[0], c[2], c[1], -c[4] * c[3], 1, -c[5] * c[3], 3);
        if (own) sharedEarth[c[6]] = v;
      }
      corners.push(v);
    }
    earth.fan(corners);
  };
  const bankPiece = (poly: readonly Corner[], k: number): void => {
    if (poly.length < 3) return;
    corners.length = 0;
    for (const c of poly) {
      const own = c[6] >= 0 && c[2] >= level(k) && c[2] < level(k + 1);
      let v = own ? (sharedEarth[c[6]] as number) : -1;
      if (v < 0) {
        const into = Math.min(1, Math.max(0, (c[2] - level(k)) / land.bankSpan(k, c[3], c[7])));
        // Rounded: it leans out over the wall at the lip and in towards the water it holds.
        const lean = 0.85 - 1.5 * into;
        v = earthVertex(c[0], level(k) + lip * (1 - into), c[1], -c[4] * lean, 1, -c[5] * lean, 1 + into);
        if (own) sharedEarth[c[6]] = v;
      }
      corners.push(v);
    }
    earth.fan(corners);
  };
  const wall = (a: Corner, b: Corner, from: number, to: number): void => {
    corners.length = 0;
    corners.push(earthVertex(a[0], from, a[1], -a[4], 0.25, -a[5], 0), earthVertex(b[0], from, b[1], -b[4], 0.25, -b[5], 0), earthVertex(b[0], to, b[1], -b[4], 0.62, -b[5], 1), earthVertex(a[0], to, a[1], -a[4], 0.62, -a[5], 1));
    earth.fan(corners);
  };

  const triangle = (a: Corner, b: Corner, c: Corner): void => {
    const lo = Math.min(a[2], b[2], c[2]);
    const hi = Math.max(a[2], b[2], c[2]);
    const steep = Math.max(a[3], b[3], c[3]);
    const wide = Math.max(a[7], b[7], c[7]);
    const k0 = land.step(lo);
    const k1 = land.step(hi);
    const whole = [a, b, c] as const;
    for (let k = k0; k <= k1; k++) {
      let poly: readonly Corner[] = whole;
      const passes = k >= 0 && lo < level(k);
      if (passes) poly = clip(poly, heightOf, level(k), false);
      if (k < count && hi >= level(k + 1)) poly = clip(poly, heightOf, level(k + 1), true);
      if (k < 0 || k >= count) hillPiece(poly);
      else if (!passes && lo - level(k) > land.bankSpan(k, steep, wide)) waterPiece(poly, k);
      else {
        const pastBank = (p: Corner): number => p[2] - land.bankSpan(k, p[3], p[7]);
        waterPiece(clip(poly, pastBank, level(k), false), k);
        bankPiece(clip(poly, pastBank, level(k), true), k);
      }
      if (!passes) continue;
      // The wall at the lower edge of this band. The same crossings as the clip: walls and steps meet.
      const cut: Corner[] = [];
      for (let i = 0; i < 3; i++) {
        const p = whole[i] as Corner;
        const q = whole[(i + 1) % 3] as Corner;
        if (p[2] >= level(k) !== q[2] >= level(k)) cut.push(crossing(p, q, p[2] - level(k), q[2] - level(k)));
      }
      const [p, q] = cut;
      if (!p || !q) continue;
      // Facing downhill: seen from below, its left end first.
      const swap = (q[0] - p[0]) * p[5] - (q[1] - p[1]) * p[4] > 0;
      wall(swap ? q : p, swap ? p : q, level(Math.max(0, k - 1)), k < count ? level(k) + lip : level(k));
    }
  };

  for (let i = 0; i < rows - 1; i++) {
    if (pause && i % 16 === 15) await pause();
    for (let j = 0; j < cols - 1; j++) {
      const a = grid[i * cols + j] as Corner;
      const b = grid[i * cols + j + 1] as Corner;
      const c = grid[(i + 1) * cols + j + 1] as Corner;
      const d = grid[(i + 1) * cols + j] as Corner;
      // Split along the more level diagonal: the contours come out smoother.
      if (Math.abs(a[2] - c[2]) <= Math.abs(b[2] - d[2])) {
        triangle(a, b, c);
        triangle(a, c, d);
      } else {
        triangle(a, b, d);
        triangle(b, c, d);
      }
    }
  }

  const shore = new Float32Array(water.vertices * 3);
  const uphill = new Int16Array(water.vertices * 2);
  for (let v = 0; v < water.vertices; v++) {
    for (let c = 0; c < 3; c++) shore[v * 3 + c] = water.extra[v * 5 + c] as number;
    for (let c = 0; c < 2; c++) uphill[v * 2 + c] = Math.round((water.extra[v * 5 + 3 + c] as number) * 32767);
  }
  const face = new Int16Array(earth.vertices * 4);
  for (let v = 0; v < earth.vertices * 4; v++) face[v] = Math.round((earth.extra[v] as number) * 32767);
  return {
    water: { position: water.position.slice(0, water.vertices * 3), shore, uphill, index: water.index.slice(0, water.indices) },
    earth: { position: earth.position.slice(0, earth.vertices * 3), face, index: earth.index.slice(0, earth.indices) },
  };
}
