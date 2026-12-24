/**
 * One monarch's wing as a small picture (pure TypeScript, unit-tested).
 *
 * The picture comes off the project's real butterfly (`fluttering-butterfly.glb`, which is a
 * monarch): many thousand points of its surface, as `sampleModelDots` returns them, with its two
 * wings raised in a V about the body. This file finds the hinge they turn about, lays both wings
 * flat and paints them, one on top of the other, into one picture: orange cells between black veins,
 * the black margin with its white spots, and along the inner edge half of the dark body. The swarm
 * draws every insect as two such panes on one hinge, and sets the picture in dots.
 *
 * Both wings are the same picture mirrored, so an insect is symmetrical by construction.
 */

/** Points off a model's surface (what `sampleModelDots` returns, or a test's own). */
export interface SurfaceDots {
  readonly count: number;
  readonly positions: Float32Array;
  /** Linear RGB. */
  readonly colors: Float32Array;
}

/** The surface with both wings folded onto one flat half (the body kept apart). */
export interface FlatButterfly {
  /** Half-width of the thorax: the hinge lines run along the body this far from its middle. */
  readonly hinge: number;
  /** How far the wing reaches from the hinge. */
  readonly reach: number;
  /** Area of one wing pair (fore and hind) on one side, square wingspans. */
  readonly area: number;
  readonly wing: readonly FlatPoint[];
  readonly body: readonly FlatPoint[];
}

export interface FlatPoint {
  readonly u: number;
  readonly v: number;
  readonly w: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/** Shares of the model's half-width (it stands with the wings raised in a V). */
const HINGE_AT = 0.055;
const PLANE_FROM = 0.32;
const PLANE_THICK = 0.085;

/** The V's angle and height, by least squares over the outer wings (legs and antennae stay near the body). */
function wingPlane(d: SurfaceDots, xc: number, half: number): { slope: number; at: number } {
  let n = 0;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < d.count; i++) {
    const a = Math.abs((d.positions[i * 3] as number) - xc);
    if (a < PLANE_FROM * half) continue;
    const y = d.positions[i * 3 + 1] as number;
    n++;
    sx += a;
    sy += y;
    sxx += a * a;
    sxy += a * y;
  }
  const spread = n * sxx - sx * sx;
  if (n < 3 || spread < 1e-12) return { slope: 0, at: n > 0 ? sy / n : 0 };
  const slope = (n * sxy - sx * sy) / spread;
  return { slope, at: (sy - slope * sx) / n };
}

/** Lays the wings flat about their hinges and scales the insect to one unit from tip to tip. */
export function flatten(d: SurfaceDots): FlatButterfly {
  let x0 = Infinity;
  let x1 = -Infinity;
  for (let i = 0; i < d.count; i++) {
    const x = d.positions[i * 3] as number;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
  }
  if (!(x1 > x0)) return { hinge: 0, reach: 0, area: 0, wing: [], body: [] };
  const xc = (x0 + x1) / 2;
  const half = (x1 - x0) / 2;
  const { slope, at } = wingPlane(d, xc, half);
  const cos = 1 / Math.hypot(1, slope);
  const sin = slope * cos;
  const hx = HINGE_AT * half;
  const hy = at + slope * hx;
  const wing: FlatPoint[] = [];
  const body: FlatPoint[] = [];
  let reach = 0;
  for (let i = 0; i < d.count; i++) {
    const a = Math.abs((d.positions[i * 3] as number) - xc);
    const y = (d.positions[i * 3 + 1] as number) - hy;
    const v = d.positions[i * 3 + 2] as number;
    const u = (a - hx) * cos + y * sin;
    const w = y * cos - (a - hx) * sin;
    const colour = { r: d.colors[i * 3] as number, g: d.colors[i * 3 + 1] as number, b: d.colors[i * 3 + 2] as number };
    if (u > 0.02 * half && Math.abs(w) < PLANE_THICK * half) {
      wing.push({ u, v, w, ...colour });
      reach = Math.max(reach, u);
    } else if (a < 0.1 * half && Math.abs(y) < 0.22 * half) {
      // The body itself: legs and antennae are left out, they are thinner than any dot.
      body.push({ u: a, v, w: y, ...colour });
    }
  }
  if (wing.length === 0) return { hinge: 0, reach: 0, area: 0, wing: [], body: [] };
  // The origin along the body is the wings' root: that is where it holds on and what it flies about.
  let root = 0;
  let roots = 0;
  for (const p of wing) {
    if (p.u > 0.2 * reach) continue;
    root += p.v;
    roots++;
  }
  root = roots > 0 ? root / roots : wing.reduce((s, p) => s + p.v, 0) / wing.length;
  const k = 1 / (2 * (hx + reach));
  const scaled = (p: FlatPoint): FlatPoint => ({ ...p, u: p.u * k, v: (p.v - root) * k, w: p.w * k });
  const flat = wing.map(scaled);
  return { hinge: hx * k, reach: reach * k, area: coveredArea(flat), wing: flat, body: body.map(scaled) };
}

/** Area the points cover, counted in small squares (they lie evenly over the surface). */
function coveredArea(points: readonly FlatPoint[]): number {
  const cell = 0.03;
  const seen = new Set<number>();
  for (const p of points) seen.add(Math.floor(p.u / cell) * 4096 + Math.floor(p.v / cell) + 2048);
  return seen.size * cell * cell;
}

/**
 * A plain stand-in for when the model cannot be read: two ovals of dots a side, orange with a dark
 * rim, so that the grove still stands. Also what a test uses that has no model.
 */
export function plainWings(count = 1600): SurfaceDots {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const s = i % 2 === 0 ? 1 : -1;
    const hind = i % 4 > 1;
    const r = Math.sqrt((i + 0.5) / count);
    const a = i * golden;
    const x = s * (0.05 + (hind ? 0.3 : 0.45) * (1 + r * Math.cos(a)) * 0.98);
    const z = (hind ? -0.3 : 0.22) + r * Math.sin(a) * (hind ? 0.32 : 0.24);
    positions.set([x, Math.abs(x) * 0.6, z], i * 3);
    colors.set(r > 0.8 ? (i % 7 < 2 ? [0.8, 0.78, 0.7] : [0.02, 0.015, 0.012]) : [0.85, 0.32, 0.03], i * 3);
  }
  return { count, positions, colors };
}

/** The picture of a wing and its half of the body: what the swarm's shader reads. */
export interface WingImage {
  readonly width: number;
  readonly height: number;
  /** Red, green, blue (sRGB) and coverage, a byte each; rows run from the tail to the head. */
  readonly data: Uint8Array;
  /** Where it lies, in wingspans: out from the hinge (the body is on the other side of it) and along the body. */
  readonly u: readonly [number, number];
  readonly v: readonly [number, number];
}

const srgb = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

/** Half-width of the body (1 = the thorax) at `t` along it, tail to head: abdomen, waist, thorax, head. */
const figure = (t: number): number => {
  const part = (at: number, half: number, wide: number): number => {
    const d = (t - at) / half;
    return Math.abs(d) < 1 ? wide * Math.sqrt(1 - d * d) : 0;
  };
  return Math.max(part(0.27, 0.27, 0.72), part(0.68, 0.19, 1), part(0.92, 0.08, 0.7));
};

/** The body's colour (linear): black fur with a little brown in it. */
const FUR = [0.022, 0.018, 0.016] as const;

/**
 * Paints the flattened wing and its half of the body. `tint` multiplies the orange of the scan
 * (linear), to push it a little to the red or back; black and white stay as they are.
 */
export function wingImage(flat: FlatButterfly, tint: readonly [number, number, number] = [1, 1, 1], width = 112): WingImage {
  if (flat.wing.length === 0) return { width: 4, height: 4, data: new Uint8Array(64), u: [0, 1], v: [0, 1] };
  // The wing's own length along the body: an antenna that lies in the wing's plane reaches further.
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const p of flat.wing) {
    if (p.u < flat.reach * 0.25) continue;
    v0 = Math.min(v0, p.v);
    v1 = Math.max(v1, p.v);
  }
  // A texel of air all around, so that the outline is never cut by the picture's edge.
  const cell = (flat.hinge + flat.reach) / (width - 2);
  const u: readonly [number, number] = [-flat.hinge, -flat.hinge + cell * width];
  const height = Math.ceil((v1 - v0) / cell) + 4;
  const v: readonly [number, number] = [(v0 + v1) / 2 - (height / 2) * cell, (v0 + v1) / 2 + (height / 2) * cell];
  const n = width * height;
  const light = new Float64Array(n * 3);
  const weight = new Float64Array(n);
  for (const p of flat.wing) {
    const x = (p.u - u[0]) / cell - 0.5;
    const y = (p.v - v[0]) / cell - 0.5;
    const [i, j] = [Math.floor(x), Math.floor(y)];
    for (let k = 0; k < 4; k++) {
      const [a, b] = [i + (k & 1), j + (k >> 1)];
      if (a < 0 || b < 0 || a >= width || b >= height) continue;
      const w = (k & 1 ? x - i : 1 - (x - i)) * (k >> 1 ? y - j : 1 - (y - j));
      const at = b * width + a;
      weight[at] = weight[at]! + w;
      light[at * 3] = light[at * 3]! + w * p.r;
      light[at * 3 + 1] = light[at * 3 + 1]! + w * p.g;
      light[at * 3 + 2] = light[at * 3 + 2]! + w * p.b;
    }
  }
  // The points lie evenly, so that a texel well inside holds about this many: half of it is the edge.
  const full = flat.wing.length / Math.max(1, flat.area / (cell * cell));
  const near = (i: number, j: number, f: (at: number) => number): number => {
    let sum = 0;
    for (let b = Math.max(0, j - 1); b <= Math.min(height - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(width - 1, i + 1); a++) sum += f(b * width + a);
    return sum;
  };
  const colour = new Float64Array(n * 3);
  let known = new Uint8Array(n);
  const cover = new Float64Array(n);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const at = j * width + i;
      cover[at] = Math.min(1, near(i, j, (k) => weight[k]!) / (9 * full * 0.8));
      if (weight[at]! < full * 0.08) continue;
      known[at] = 1;
      const c = [0, 1, 2].map((k) => light[at * 3 + k]! / weight[at]!) as [number, number, number];
      // Orange is what is much redder than it is blue; the tint leaves black and white alone.
      const orange = Math.min(1, Math.max(0, (c[0] - c[2] * 1.5) / Math.max(1e-4, c[0]) / 0.5));
      for (const k of [0, 1, 2] as const) colour[at * 3 + k] = c[k] * (1 + (tint[k] - 1) * orange);
    }
  }
  // One wing in one piece: what is not joined to its middle (an antenna, a foot) is left out, and
  // what the hinge's own width hides between wing and body is filled.
  const middle = [flat.wing.reduce((sum, q) => sum + q.u, 0) / flat.wing.length, flat.wing.reduce((sum, q) => sum + q.v, 0) / flat.wing.length] as const;
  const joined = new Uint8Array(n);
  const open = [Math.floor((middle[1] - v[0]) / cell) * width + Math.floor((middle[0] - u[0]) / cell)];
  while (open.length > 0) {
    const at = open.pop()!;
    if (at < 0 || at >= n || joined[at] || cover[at]! < 0.45) continue;
    joined[at] = 1;
    const i = at % width;
    if (i > 0) open.push(at - 1);
    if (i < width - 1) open.push(at + 1);
    open.push(at - width, at + width);
  }
  const root = Math.round(flat.hinge / cell);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) if (near(i, j, (k) => joined[k]!) === 0) cover[j * width + i] = 0;
    const first = [0, 1, 2, 3, 4].find((d) => joined[j * width + root + d]);
    for (let d = 0; d < (first ?? 0); d++) cover[j * width + root + d] = 1;
  }
  // The colours go on beyond the outline, so that a picture made smaller has no dark seam there.
  for (let round = 0; round < Math.max(width, height) && known.some((k) => k === 0); round++) {
    const next = known.slice();
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) {
        const at = j * width + i;
        if (known[at]) continue;
        const count = near(i, j, (k) => known[k]!);
        if (count === 0) continue;
        for (const c of [0, 1, 2]) colour[at * 3 + c] = near(i, j, (k) => known[k]! * colour[k * 3 + c]!) / count;
        next[at] = 1;
      }
    }
    known = next;
  }
  // Half of the body along the inner edge: on the other side of the hinge, so it stays below folded wings.
  const b0 = flat.body.length > 0 ? Math.min(...flat.body.map((p) => p.v)) : -0.24;
  const b1 = flat.body.length > 0 ? Math.max(...flat.body.map((p) => p.v)) : 0.16;
  const data = new Uint8Array(n * 4);
  for (let j = 0; j < height; j++) {
    const half = figure((v[0] + (j + 0.5) * cell - b0) / Math.max(1e-6, b1 - b0)) * flat.hinge * 1.15;
    for (let i = 0; i < width; i++) {
      const at = j * width + i;
      const out = (i + 0.5) * cell;
      const body = Math.min(1, Math.max(0, (half - out) / cell + 0.5));
      for (const c of [0, 1, 2] as const) data[at * 4 + c] = Math.round(255 * srgb(Math.min(1, colour[at * 3 + c]! * (1 - body) + FUR[c] * body)));
      const wing = out < flat.hinge ? 0 : cover[at]!;
      data[at * 4 + 3] = Math.round(255 * Math.max(body, wing));
    }
  }
  return { width, height, data, u, v };
}
