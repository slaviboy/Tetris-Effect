/**
 * Works out how the light of a few groups of lamps falls into a scene that stands still: for every corner
 * of its meshes, how much of each group's light arrives there, shadows and the light thrown back by walls
 * and floor included. The level stores these numbers in its models and multiplies them by what the fires
 * do: a room full of soft shadows for the price of reading a few numbers.
 *
 * `scripts/build-forge.ts` uses it for Ember Foundry; `light.test.ts` holds it in rooms whose light can be
 * worked out by hand.
 */

export interface Mesh {
  /** Three numbers a corner. */
  readonly position: Float32Array;
  readonly normal: Float32Array;
  /** Three corners a triangle. */
  readonly index: Uint32Array;
}

/** A small glowing thing. It shines to all sides, or into the half room before it. */
export interface Lamp {
  /** Which group of the result it counts to. */
  readonly group: number;
  readonly at: readonly [number, number, number];
  /** The way it faces, if it is a window or a door and not a flame. */
  readonly facing?: readonly [number, number, number];
  /** How far a point of it may lie from its middle: soft shadows. */
  readonly size: number;
  /** Its strength: the light on a surface one unit away that looks at it. */
  readonly power: number;
}

/** What a ray met: the triangle, and where in it. */
export interface Hit {
  triangle: number;
  u: number;
  v: number;
}

const LEAF = 4;

/** A tree of boxes over the triangles of a scene, so that a ray needs to look at a few of them only. */
export class Rays {
  private readonly box: Float32Array;
  /** For an inner node its first child (the second follows it); for a leaf -1 - its first place in `order`. */
  private readonly next: Int32Array;
  private readonly count: Uint8Array;
  private readonly order: Uint32Array;
  /** Of every triangle in the order of the leaves: a corner and the two edges from it. */
  private readonly tri: Float32Array;
  private readonly stack = new Int32Array(128);

  constructor(mesh: Pick<Mesh, 'position' | 'index'>) {
    const { position: p, index } = mesh;
    const n = index.length / 3;
    const middle = new Float32Array(n * 3);
    for (let t = 0; t < n; t++)
      for (let c = 0; c < 3; c++) middle[t * 3 + c] = (p[index[t * 3]! * 3 + c]! + p[index[t * 3 + 1]! * 3 + c]! + p[index[t * 3 + 2]! * 3 + c]!) / 3;
    this.order = Uint32Array.from({ length: n }, (_, i) => i);
    const most = Math.max(1, 2 * n);
    this.box = new Float32Array(most * 6);
    this.next = new Int32Array(most);
    this.count = new Uint8Array(most);
    let used = 1;
    const work: [node: number, from: number, to: number][] = [[0, 0, n]];
    while (work.length > 0) {
      const [node, from, to] = work.pop()!;
      const low = [Infinity, Infinity, Infinity];
      const high = [-Infinity, -Infinity, -Infinity];
      const [ml, mh] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
      for (let i = from; i < to; i++) {
        const t = this.order[i]!;
        for (let c = 0; c < 3; c++) {
          for (let e = 0; e < 3; e++) {
            const v = p[index[t * 3 + e]! * 3 + c]!;
            if (v < low[c]!) low[c] = v;
            if (v > high[c]!) high[c] = v;
          }
          const m = middle[t * 3 + c]!;
          if (m < ml[c]!) ml[c] = m;
          if (m > mh[c]!) mh[c] = m;
        }
      }
      this.box.set([...low, ...high], node * 6);
      const widest = [0, 1, 2].reduce((a, c) => (mh[c]! - ml[c]! > mh[a]! - ml[a]! ? c : a), 0);
      if (to - from <= LEAF || !(mh[widest]! > ml[widest]!)) {
        // Triangles that lie in one place cannot be parted: they stay together, however many they are.
        if (to - from > 255) throw new Error('more than 255 triangles in one place');
        this.next[node] = -1 - from;
        this.count[node] = to - from;
        continue;
      }
      const cut = (ml[widest]! + mh[widest]!) / 2;
      let [a, b] = [from, to - 1];
      while (a <= b) {
        if (middle[this.order[a]! * 3 + widest]! < cut) a++;
        else {
          const swap = this.order[a]!;
          this.order[a] = this.order[b]!;
          this.order[b] = swap;
          b--;
        }
      }
      const half = a === from || a === to ? (from + to) >> 1 : a;
      this.next[node] = used;
      work.push([used, from, half], [used + 1, half, to]);
      used += 2;
    }
    this.tri = new Float32Array(n * 9);
    for (let i = 0; i < n; i++) {
      const t = this.order[i]!;
      const [a, b, c] = [index[t * 3]! * 3, index[t * 3 + 1]! * 3, index[t * 3 + 2]! * 3];
      for (let k = 0; k < 3; k++) {
        this.tri[i * 9 + k] = p[a + k]!;
        this.tri[i * 9 + 3 + k] = p[b + k]! - p[a + k]!;
        this.tri[i * 9 + 6 + k] = p[c + k]! - p[a + k]!;
      }
    }
  }

  /** How far the ray gets before it meets something (at most `far`, then Infinity); `hit` is told what it met. */
  nearest(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number, hit?: Hit): number {
    return this.walk(ox, oy, oz, dx, dy, dz, far, false, hit);
  }

  /** Whether anything stands in the ray's way within `far`. */
  blocked(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number): boolean {
    return this.walk(ox, oy, oz, dx, dy, dz, far, true) < Infinity;
  }

  // The one place where all the time goes: plain numbers, no arrays made on the way.
  private walk(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number, any: boolean, hit?: Hit): number {
    const { box, next, count, tri, stack } = this;
    const ix = 1 / dx;
    const iy = 1 / dy;
    const iz = 1 / dz;
    // Which side of a box the ray enters by.
    const nx = dx >= 0 ? 0 : 3;
    const ny = dy >= 0 ? 1 : 4;
    const nz = dz >= 0 ? 2 : 5;
    const fx = 3 - nx;
    const fy = 5 - ny;
    const fz = 7 - nz;
    let best = far;
    let found = false;
    let top = 0;
    stack[top++] = 0;
    while (top > 0) {
      const node = stack[--top]!;
      const b = node * 6;
      // A ray that runs exactly in a side of the box gives no number there: then the box is looked into.
      let enter = (box[b + nx]! - ox) * ix;
      const ey = (box[b + ny]! - oy) * iy;
      const ez = (box[b + nz]! - oz) * iz;
      if (ey > enter) enter = ey;
      if (ez > enter) enter = ez;
      let leave = (box[b + fx]! - ox) * ix;
      const ly = (box[b + fy]! - oy) * iy;
      const lz = (box[b + fz]! - oz) * iz;
      if (ly < leave) leave = ly;
      if (lz < leave) leave = lz;
      if (enter > leave || leave < 0 || enter > best) continue;
      const to = next[node]!;
      if (to >= 0) {
        // The nearer of the two is looked into first: what is found there spares the other one.
        const a = to * 6;
        const c = a + 6;
        const nearer = (box[a]! + box[a + 3]! - box[c]! - box[c + 3]!) * dx + (box[a + 1]! + box[a + 4]! - box[c + 1]! - box[c + 4]!) * dy + (box[a + 2]! + box[a + 5]! - box[c + 2]! - box[c + 5]!) * dz;
        stack[top++] = nearer > 0 ? to : to + 1;
        stack[top++] = nearer > 0 ? to + 1 : to;
        continue;
      }
      const from = -1 - to;
      const end = from + count[node]!;
      for (let i = from; i < end; i++) {
        const t = i * 9;
        const e1x = tri[t + 3]!;
        const e1y = tri[t + 4]!;
        const e1z = tri[t + 5]!;
        const e2x = tri[t + 6]!;
        const e2y = tri[t + 7]!;
        const e2z = tri[t + 8]!;
        const px = dy * e2z - dz * e2y;
        const py = dz * e2x - dx * e2z;
        const pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (det < 1e-12 && det > -1e-12) continue;
        const inv = 1 / det;
        const sx = ox - tri[t]!;
        const sy = oy - tri[t + 1]!;
        const sz = oz - tri[t + 2]!;
        const u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y;
        const qy = sz * e1x - sx * e1z;
        const qz = sx * e1y - sy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (d <= 1e-5 || d >= best) continue;
        best = d;
        found = true;
        if (any) return d;
        if (hit) {
          hit.triangle = this.order[i]!;
          hit.u = u;
          hit.v = v;
        }
      }
    }
    return found ? best : Infinity;
  }
}

/** Numbers 0..1 in no order that shows, the same every time: the i-th of a series, and of its second one. */
const spread = (i: number, shift: number): readonly [number, number] => {
  const a = (i * 0.7548776662466927 + shift) % 1;
  const b = (i * 0.5698402909980532 + shift * 1.6180339887) % 1;
  return [a, b];
};

/** A number 0..1 for a corner, so that neighbours look into different directions. */
const own = (i: number): number => {
  const s = Math.sin(i * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};

export interface LightOptions {
  readonly groups: number;
  /** Rays to every lamp. */
  readonly rays?: number;
  /** How far off a surface a ray starts, so that it does not meet the surface itself. */
  readonly off?: number;
  /** Nearer than this a lamp gets no stronger (a flame is no point). */
  readonly near?: number;
}

/** The light that comes straight from the lamps: `groups` numbers for every corner. */
export function direct(mesh: Mesh, scene: Rays, lamps: readonly Lamp[], { groups, rays = 6, off = 0.02, near = 0.3 }: LightOptions): Float32Array {
  const n = mesh.position.length / 3;
  const out = new Float32Array(n * groups);
  for (let i = 0; i < n; i++) {
    const [nx, ny, nz] = [mesh.normal[i * 3]!, mesh.normal[i * 3 + 1]!, mesh.normal[i * 3 + 2]!];
    const [x, y, z] = [mesh.position[i * 3]! + nx * off, mesh.position[i * 3 + 1]! + ny * off, mesh.position[i * 3 + 2]! + nz * off];
    const mine = own(i);
    for (const lamp of lamps) {
      const [lx, ly, lz] = [lamp.at[0] - x, lamp.at[1] - y, lamp.at[2] - z];
      // Nothing of it is before this surface.
      if (lx * nx + ly * ny + lz * nz < -lamp.size) continue;
      let sum = 0;
      for (let k = 0; k < rays; k++) {
        const [a, b] = spread(k + 1, mine);
        // A point on the lamp: anywhere on the ball of its size, or on the disc that looks the way it faces.
        const [t, h] = [a * Math.PI * 2, b * 2 - 1];
        const r = Math.sqrt(1 - h * h) * lamp.size;
        const [jx, jy, jz] = [Math.cos(t) * r, h * lamp.size, Math.sin(t) * r];
        const back = lamp.facing ? jx * lamp.facing[0] + jy * lamp.facing[1] + jz * lamp.facing[2] : 0;
        const [px, py, pz] = lamp.facing ? [lx + jx - back * lamp.facing[0], ly + jy - back * lamp.facing[1], lz + jz - back * lamp.facing[2]] : [lx + jx, ly + jy, lz + jz];
        const d = Math.hypot(px, py, pz);
        const cos = (px * nx + py * ny + pz * nz) / d;
        if (cos <= 0) continue;
        const shines = lamp.facing ? Math.max(0, -(px * lamp.facing[0] + py * lamp.facing[1] + pz * lamp.facing[2]) / d) : 1;
        if (shines <= 0) continue;
        if (scene.blocked(x, y, z, px / d, py / d, pz / d, d - lamp.size * 0.02 - 1e-3)) continue;
        sum += (cos * shines) / Math.max(near * near, d * d);
      }
      out[i * groups + lamp.group] = out[i * groups + lamp.group]! + (lamp.power * sum) / rays;
    }
  }
  return out;
}

export interface BounceOptions {
  readonly groups: number;
  /** Directions every corner looks into. */
  readonly rays?: number;
  readonly off?: number;
  /** How far light is followed. */
  readonly far?: number;
}

/**
 * The light that surfaces throw on: what every corner of `mesh` sees when it looks round, of a scene lit by
 * `light` (`groups` numbers a corner of `scene.mesh`) whose surfaces give back `albedo` of it.
 */
export function bounced(mesh: Mesh, scene: { readonly mesh: Mesh; readonly rays: Rays; readonly light: Float32Array; readonly albedo: Float32Array }, { groups, rays = 32, off = 0.02, far = 1e3 }: BounceOptions): Float32Array {
  const n = mesh.position.length / 3;
  const out = new Float32Array(n * groups);
  const hit: Hit = { triangle: 0, u: 0, v: 0 };
  const { index } = scene.mesh;
  for (let i = 0; i < n; i++) {
    const [nx, ny, nz] = [mesh.normal[i * 3]!, mesh.normal[i * 3 + 1]!, mesh.normal[i * 3 + 2]!];
    const [x, y, z] = [mesh.position[i * 3]! + nx * off, mesh.position[i * 3 + 1]! + ny * off, mesh.position[i * 3 + 2]! + nz * off];
    // Two directions along the surface.
    const s = nz >= 0 ? 1 : -1;
    const a = -1 / (s + nz);
    const b = nx * ny * a;
    const [tx, ty, tz] = [1 + s * nx * nx * a, s * b, -s * nx];
    const [bx, by, bz] = [b, s + ny * ny * a, -ny];
    const mine = own(i);
    for (let k = 0; k < rays; k++) {
      const [p, q] = spread(k + 1, mine);
      const [r, turn] = [Math.sqrt(p), q * Math.PI * 2];
      const [c, d, up] = [Math.cos(turn) * r, Math.sin(turn) * r, Math.sqrt(1 - p)];
      const [dx, dy, dz] = [tx * c + bx * d + nx * up, ty * c + by * d + ny * up, tz * c + bz * d + nz * up];
      if (scene.rays.nearest(x, y, z, dx, dy, dz, far, hit) === Infinity) continue;
      const [i0, i1, i2] = [index[hit.triangle * 3]!, index[hit.triangle * 3 + 1]!, index[hit.triangle * 3 + 2]!];
      const w = 1 - hit.u - hit.v;
      const back = (scene.albedo[i0]! * w + scene.albedo[i1]! * hit.u + scene.albedo[i2]! * hit.v) / rays;
      for (let g = 0; g < groups; g++) out[i * groups + g] = out[i * groups + g]! + back * (scene.light[i0 * groups + g]! * w + scene.light[i1 * groups + g]! * hit.u + scene.light[i2 * groups + g]! * hit.v);
    }
  }
  return out;
}

/** One mesh of several, each corner where it was: what rays have to be shot into. `from` says where each part's corners begin. */
export function together(parts: readonly Mesh[]): Mesh & { readonly from: readonly number[] } {
  const corners = parts.reduce((n, m) => n + m.position.length / 3, 0);
  const all = { position: new Float32Array(corners * 3), normal: new Float32Array(corners * 3), index: new Uint32Array(parts.reduce((n, m) => n + m.index.length, 0)), from: [] as number[] };
  let [at, t] = [0, 0];
  for (const m of parts) {
    all.from.push(at);
    all.position.set(m.position, at * 3);
    all.normal.set(m.normal, at * 3);
    for (let k = 0; k < m.index.length; k++) all.index[t + k] = m.index[k]! + at;
    at += m.position.length / 3;
    t += m.index.length;
  }
  return all;
}
