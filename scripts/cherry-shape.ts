/**
 * The shape of Ancient Garden's old weeping cherry, worked out of a scan of the real tree in winter
 * (`scripts/build-cherry.ts` reads and writes the files; this is what it computes, and what
 * `cherry-shape.test.ts` holds). All in metres, the tree's own space: x to the right as one stands
 * before it, y up, z towards the viewer, the middle of the trunk's foot in the origin.
 */

export interface Soup {
  /** Three numbers a corner. */
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly uv: Float32Array;
  /** Three corners a triangle. */
  readonly index: Uint32Array;
  /** Which picture each triangle has. */
  readonly picture: Uint8Array;
}

/** Heights on a grid of squares; `at` is smooth between them and stays level beyond the edge. */
export interface HeightGrid {
  readonly x0: number;
  readonly z0: number;
  readonly step: number;
  readonly nx: number;
  readonly nz: number;
  readonly high: Float32Array;
}

export function heightAt(g: HeightGrid, x: number, z: number): number {
  const u = Math.min(g.nx - 1.001, Math.max(0, (x - g.x0) / g.step));
  const v = Math.min(g.nz - 1.001, Math.max(0, (z - g.z0) / g.step));
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [a, b] = [u - i, v - j];
  const h = (di: number, dj: number): number => g.high[(j + dj) * g.nx + i + di]!;
  return (h(0, 0) * (1 - a) + h(1, 0) * a) * (1 - b) + (h(0, 1) * (1 - a) + h(1, 1) * a) * b;
}

/**
 * The ground under what stands on it: the lowest point of the scan in every square, the trunk and
 * the posts taken out again (they are narrow; the ground is not), then smoothed.
 */
export function groundUnder(position: Float32Array, box: { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number }, step = 0.5): HeightGrid {
  const nx = Math.round((box.x1 - box.x0) / step) + 1;
  const nz = Math.round((box.z1 - box.z0) / step) + 1;
  const low = new Float32Array(nx * nz).fill(Infinity);
  for (let i = 0; i < position.length; i += 3) {
    const u = Math.round((position[i]! - box.x0) / step);
    const v = Math.round((position[i + 2]! - box.z0) / step);
    if (u < 0 || v < 0 || u >= nx || v >= nz) continue;
    const k = v * nx + u;
    if (position[i + 1]! < low[k]!) low[k] = position[i + 1]!;
  }
  // Squares the camera never saw take their neighbours' height.
  let known = low;
  for (let round = 0; round < 60 && known.some((h) => !Number.isFinite(h)); round++) {
    const next = known.slice();
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        if (Number.isFinite(known[j * nx + i]!)) continue;
        let [sum, n] = [0, 0];
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const h = i + a >= 0 && i + a < nx && j + b >= 0 && j + b < nz ? known[(j + b) * nx + i + a]! : Infinity;
            if (Number.isFinite(h)) [sum, n] = [sum + h, n + 1];
          }
        if (n > 0) next[j * nx + i] = sum / n;
      }
    known = next;
  }
  // A square far above the plane through what lies around it is something that stands there.
  const flat = blurred(known, nx, nz, 4);
  for (let k = 0; k < known.length; k++) known[k] = Math.min(known[k]!, flat[k]! + 0.25);
  return { x0: box.x0, z0: box.z0, step, nx, nz, high: blurred(known, nx, nz, 1.5) };
}

function blurred(from: Float32Array, nx: number, nz: number, sigma: number): Float32Array {
  const reach = Math.ceil(sigma * 2.5);
  const weight = Array.from({ length: reach + 1 }, (_, i) => Math.exp(-((i / sigma) ** 2) / 2));
  const along = (src: Float32Array, dx: number, dz: number): Float32Array => {
    const out = new Float32Array(src.length);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        // Beyond the edge a slope goes on as it was.
        const here = src[j * nx + i]!;
        let [sum, all] = [0, 0];
        for (let k = -reach; k <= reach; k++) {
          const [a, b] = [i + dx * k, j + dz * k];
          const inside = a >= 0 && b >= 0 && a < nx && b < nz;
          const [ma, mb] = [i - dx * k, j - dz * k];
          const other = ma >= 0 && mb >= 0 && ma < nx && mb < nz ? 2 * here - src[mb * nx + ma]! : here;
          const w = weight[Math.abs(k)]!;
          sum += w * (inside ? src[b * nx + a]! : other);
          all += w;
        }
        out[j * nx + i] = sum / all;
      }
    return out;
  };
  return along(along(from, 1, 0), 0, 1);
}

/** For each corner of a mesh: which connected piece it belongs to. Corners in one place count as one. */
export function pieces(position: Float32Array, index: Uint32Array): Uint32Array {
  const n = position.length / 3;
  const parent = Uint32Array.from({ length: n }, (_, i) => i);
  const find = (of: number): number => {
    let a = of;
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]!]!;
      a = parent[a]!;
    }
    return a;
  };
  const seen = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(position[i * 3]! * 2000)},${Math.round(position[i * 3 + 1]! * 2000)},${Math.round(position[i * 3 + 2]! * 2000)}`;
    const twin = seen.get(key);
    if (twin === undefined) seen.set(key, i);
    else parent[find(i)] = find(twin);
  }
  for (let t = 0; t + 2 < index.length; t += 3) {
    parent[find(index[t]!)] = find(index[t + 1]!);
    parent[find(index[t + 1]!)] = find(index[t + 2]!);
  }
  return Uint32Array.from({ length: n }, (_, i) => find(i));
}

/**
 * What stands on the ground, without the ground: every triangle that lies over it, as long as the
 * piece it belongs to reaches higher than a fence (`tall`), with only the corners that are used.
 */
export function standing(all: Soup, ground: HeightGrid, reach: number, over = 0.1, tall = 1.8): Soup {
  const high = (i: number): number => all.position[i * 3 + 1]! - heightAt(ground, all.position[i * 3]!, all.position[i * 3 + 2]!);
  const within: number[] = [];
  for (let t = 0; t + 2 < all.index.length; t += 3) {
    const corner = [all.index[t]!, all.index[t + 1]!, all.index[t + 2]!] as const;
    // What lies flat a hand over the ground is the ground itself: a drift, a tussock.
    const flat = corner.reduce((s, i) => s + all.normal[i * 3 + 1]!, 0) / 3 > 0.62;
    if (corner.every((i) => Math.hypot(all.position[i * 3]!, all.position[i * 3 + 2]!) < reach && high(i) > (flat ? over * 5 : over))) within.push(t / 3);
  }
  const some = trianglesOf(all, within);
  const piece = pieces(some.position, some.index);
  const top = new Map<number, number>();
  for (let i = 0; i < piece.length; i++) top.set(piece[i]!, Math.max(top.get(piece[i]!) ?? 0, some.position[i * 3 + 1]! - heightAt(ground, some.position[i * 3]!, some.position[i * 3 + 2]!)));
  const kept: number[] = [];
  for (let t = 0; t + 2 < some.index.length; t += 3) if (top.get(piece[some.index[t]!]!)! > tall) kept.push(t / 3);
  return trianglesOf(some, kept);
}

/** Some of a mesh's triangles, with only the corners they use. */
export function trianglesOf(all: Soup, which: readonly number[]): Soup {
  const fresh = new Map<number, number>();
  const index = new Uint32Array(which.length * 3);
  which.forEach((t, k) => {
    for (let c = 0; c < 3; c++) {
      const i = all.index[t * 3 + c]!;
      let to = fresh.get(i);
      if (to === undefined) fresh.set(i, (to = fresh.size));
      index[k * 3 + c] = to;
    }
  });
  const position = new Float32Array(fresh.size * 3);
  const normal = new Float32Array(fresh.size * 3);
  const uv = new Float32Array(fresh.size * 2);
  for (const [from, to] of fresh) {
    position.set(all.position.subarray(from * 3, from * 3 + 3), to * 3);
    normal.set(all.normal.subarray(from * 3, from * 3 + 3), to * 3);
    uv.set(all.uv.subarray(from * 2, from * 2 + 2), to * 2);
  }
  return { position, normal, uv, index, picture: Uint8Array.from(which, (t) => all.picture[t]!) };
}

/** A patch of one of the scan's pictures, and where it goes in the new one (pixels of each). */
export interface Patch {
  readonly picture: number;
  readonly x: number;
  readonly y: number;
  /** Its size in the new picture. */
  readonly wide: number;
  readonly high: number;
  toX: number;
  toY: number;
}

/**
 * A scan's pictures hold the whole hillside; the tree needs only some patches of them. Finds the
 * patches (corners that hang together) and packs them, tallest first, into rows of a picture `wide`
 * pixels wide: each `shrink` times smaller than it was, with `margin` pixels of its surroundings.
 */
export function packPatches(tree: Soup, size: number, wide: number, shrink = 2, margin = 1): { readonly patches: Patch[]; readonly of: Uint32Array; readonly high: number } {
  const n = tree.uv.length / 2;
  const parent = Uint32Array.from({ length: n }, (_, i) => i);
  const find = (of: number): number => {
    let a = of;
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]!]!;
      a = parent[a]!;
    }
    return a;
  };
  const picture = new Uint8Array(n);
  for (let t = 0; t + 2 < tree.index.length; t += 3) {
    const [a, b, c] = [tree.index[t]!, tree.index[t + 1]!, tree.index[t + 2]!];
    parent[find(a)] = find(b);
    parent[find(b)] = find(c);
    picture[a] = picture[b] = picture[c] = tree.picture[t / 3]!;
  }
  const box = new Map<number, [number, number, number, number]>();
  for (let i = 0; i < n; i++) {
    const root = find(i);
    const [x, y] = [tree.uv[i * 2]! * size, tree.uv[i * 2 + 1]! * size];
    const b = box.get(root) ?? [Infinity, Infinity, -Infinity, -Infinity];
    box.set(root, [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]);
  }
  const order = [...box.keys()].map((root) => {
    const [x0, y0, x1, y1] = box.get(root)!;
    const [x, y] = [Math.floor(x0) - margin * shrink, Math.floor(y0) - margin * shrink];
    return { root, patch: { picture: picture[root]!, x, y, wide: Math.ceil((x1 - x) / shrink) + margin, high: Math.ceil((y1 - y) / shrink) + margin, toX: 0, toY: 0 } as Patch };
  });
  order.sort((a, b) => b.patch.high - a.patch.high || b.patch.wide - a.patch.wide);
  let [x, y, row] = [0, 0, 0];
  for (const { patch } of order) {
    if (patch.wide > wide) throw new Error(`a patch of ${patch.wide} pixels does not fit into ${wide}`);
    if (x + patch.wide > wide) [x, y, row] = [0, y + row, 0];
    patch.toX = x;
    patch.toY = y;
    x += patch.wide;
    row = Math.max(row, patch.high);
  }
  const number = new Map(order.map(({ root }, i) => [root, i]));
  return { patches: order.map((o) => o.patch), of: Uint32Array.from({ length: n }, (_, i) => number.get(find(i))!), high: y + row };
}

// ---------------------------------------------------------------- where it blossoms

/** A twig that hangs full of blossom, or a short one that stands up out of the crown. */
export interface Strand {
  /** Where it leaves the branch. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The way it sets out (unit), over how many metres its own weight bends it down, and how long it is. */
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
  readonly bend: number;
  readonly long: number;
  /** 0..1, its own number. */
  readonly chance: number;
  /** How much of the sky reaches its first and its last flower, and how much light from the ground before the tree reaches it (0..1). */
  openTop: number;
  openTip: number;
  below: number;
}

/** Where a strand is after `s` metres (0..long), hanging still. The shader has a twin of it. */
export function along(t: Pick<Strand, 'x' | 'y' | 'z' | 'dx' | 'dy' | 'dz' | 'bend'>, s: number): readonly [number, number, number] {
  const out = t.bend * (1 - Math.exp(-s / t.bend));
  return [t.x + t.dx * out, t.y + t.dy * out - (s - out), t.z + t.dz * out];
}

export interface PlantOptions {
  readonly hanging: number;
  readonly standing: number;
  readonly random: () => number;
  /** Lowest place a flower hangs to, at (x, z): over the ground, or over the water before it. */
  readonly floor: (x: number, z: number) => number;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How likely blossom grows out of a place of the tree: on what lies level high up, never on the trunk or on the posts that carry the branches. */
export function fertile(x: number, y: number, z: number, level: number, over: number): number {
  const out = Math.hypot(x, z);
  if (over < 2) return 0;
  const crown = Math.max(smooth(5.2, 7.2, y), smooth(2.2, 4.4, out));
  return crown * smooth(0.12, 0.5, Math.abs(level));
}

/** Grows blossom on the tree: strands that hang from the rim of the crown, shorter ones inside it, and little ones that stand up out of its top. */
export function plant(tree: Soup, ground: HeightGrid, o: PlantOptions): Strand[] {
  const { position: p, index } = tree;
  const count = index.length / 3;
  const sum = new Float64Array(count);
  const middle = new Float32Array(count * 3);
  const face = new Float32Array(count * 3);
  let total = 0;
  const step = 0.5;
  const half = 20;
  const side = (half * 2) / step;
  const roof = new Uint8Array(side * side);
  const cell = (x: number, z: number): number => {
    const [i, j] = [Math.floor((x + half) / step), Math.floor((z + half) / step)];
    return i < 0 || j < 0 || i >= side || j >= side ? -1 : j * side + i;
  };
  for (let t = 0; t < count; t++) {
    const [a, b, c] = [index[t * 3]! * 3, index[t * 3 + 1]! * 3, index[t * 3 + 2]! * 3];
    const [ux, uy, uz] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
    const [vx, vy, vz] = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(nx, ny, nz) || 1e-9;
    const [x, y, z] = [(p[a]! + p[b]! + p[c]!) / 3, (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3, (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3];
    middle.set([x, y, z], t * 3);
    face.set([nx / l, ny / l, nz / l], t * 3);
    const w = (l / 2) * fertile(x, y, z, ny / l, y - heightAt(ground, x, z));
    total += w;
    sum[t] = total;
    if (w > 0 && cell(x, z) >= 0) roof[cell(x, z)] = 1;
  }
  // How far inside the crown a place lies, seen from above: 0 at its rim, 1 deep in it.
  const inside = (x: number, z: number): number => {
    let [n, all] = [0, 0];
    for (let b = -3; b <= 3; b++)
      for (let a = -3; a <= 3; a++) {
        if (a * a + b * b > 10) continue;
        all++;
        const k = cell(x + a * step, z + b * step);
        if (k >= 0 && roof[k]) n++;
      }
    return smooth(0.45, 0.97, n / all);
  };
  const pick = (at: number): number => {
    let [lo, hi] = [0, count - 1];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sum[mid]! < at) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const r = o.random;
  const out: Strand[] = [];
  const grow = (n: number, up: boolean): void => {
    for (let k = 0; k < n; k++) {
      // One out of every equal share of the crown, so that none of it stays bare.
      const t = pick(((k + r()) / n) * total);
      const [x, y, z] = [middle[t * 3]!, middle[t * 3 + 1]!, middle[t * 3 + 2]!];
      const away = Math.hypot(x, z) || 1;
      const turn = r() * Math.PI * 2;
      let [dx, dz] = [(x / away) * 0.8 + face[t * 3]! * 0.5 + Math.cos(turn) * 0.6, (z / away) * 0.8 + face[t * 3 + 2]! * 0.5 + Math.sin(turn) * 0.6];
      const flat = Math.hypot(dx, dz) || 1;
      const rise = up ? 0.7 + r() * 1.1 : 0.05 + r() * 0.45;
      const l = Math.hypot(1, rise);
      [dx, dz] = [dx / flat / l, dz / flat / l];
      const dy = rise / l;
      const deep = inside(x, z);
      const chance = r();
      if (up) {
        out.push({ x, y, z, dx, dy, dz, bend: 0.5 + r() * 0.6, long: 0.3 + r() * 0.65, chance, openTop: 1, openTip: 1, below: 1 });
        continue;
      }
      const bend = (0.22 + r() * 0.5) * (1.35 - deep * 0.6);
      const free = y - o.floor(x + dx * bend, z + dz * bend) - r() * 1.1;
      // Before the trunk they stay short: one is to see how old it is.
      const window = smooth(3.4, 1.6, Math.abs(x)) * smooth(1.5, 4, z);
      const wish = (4.1 - deep * 2.9) * (0.5 + r() * 0.8) * (1 - window * 0.6);
      const long = Math.min(free, wish);
      if (long < 0.3) continue;
      out.push({ x, y, z, dx, dy, dz, bend, long, chance, openTop: 1, openTip: 1, below: 1 });
    }
  };
  grow(o.hanging, false);
  grow(o.standing, true);
  return out;
}

/** Metres of strand that take away two thirds of the light in a cubic metre. */
const VEIL = 0.075;

/** Works out how much light reaches each strand through all the others: a crown is bright outside and dark within. */
export function shade(strands: readonly Strand[]): void {
  const step = 0.6;
  const [x0, y0, z0] = [-18, -6, -18];
  const [nx, ny, nz] = [60, 32, 60];
  const dense = new Float32Array(nx * ny * nz);
  const cell = (x: number, y: number, z: number): number => {
    const [i, j, k] = [Math.floor((x - x0) / step), Math.floor((y - y0) / step), Math.floor((z - z0) / step)];
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : (k * ny + j) * nx + i;
  };
  for (const t of strands) {
    const n = Math.max(2, Math.ceil(t.long / 0.25));
    for (let i = 0; i < n; i++) {
      const c = cell(...along(t, (t.long * (i + 0.5)) / n));
      if (c >= 0) dense[c] = dense[c]! + t.long / n / step ** 3;
    }
  }
  const left = (from: readonly [number, number, number], d: readonly [number, number, number]): number => {
    let sum = 0;
    // The first step is the strand's own neighbourhood: half of it.
    for (let s = 0.45; s < 7; s += step) {
      const c = cell(from[0] + d[0] * s, from[1] + d[1] * s, from[2] + d[2] * s);
      if (c >= 0) sum += dense[c]! * step * (s < 1 ? 0.5 : 1);
    }
    return Math.exp(-sum * VEIL);
  };
  const unit = (x: number, y: number, z: number): readonly [number, number, number] => {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  };
  const sky = [unit(0, 1, 0), unit(1, 1, 0), unit(-1, 1, 0), unit(0, 1, 1), unit(0, 1, -1), unit(1, 0.25, 0.6), unit(-1, 0.25, 0.6), unit(0, 0.2, 1)];
  const ground = [unit(0, -0.55, 1), unit(0.7, -0.5, 1), unit(-0.7, -0.5, 1), unit(0, -1, 0.4)];
  const mean = (from: readonly [number, number, number], ways: readonly (readonly [number, number, number])[]): number => ways.reduce((s, d) => s + left(from, d), 0) / ways.length;
  for (const t of strands) {
    t.openTop = mean(along(t, t.long * 0.12), sky);
    const tip = along(t, t.long * 0.9);
    t.openTip = mean(tip, sky);
    t.below = mean(tip, ground);
  }
}
