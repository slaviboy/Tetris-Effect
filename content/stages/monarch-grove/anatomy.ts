/**
 * One monarch as a handful of dots (pure TypeScript, unit-tested).
 *
 * The dots come off the project's real butterfly (`fluttering-butterfly.glb`, which is a monarch):
 * thousands of points of its surface, as `sampleModelDots` returns them, with its two wings raised
 * in a V about the body. This file finds the hinge they turn about, lays both wings flat, and picks
 * the few dots that say "monarch" at the size they will be seen: the orange cells, the black margin,
 * the white spots in it, and the dark body. The swarm's shader then turns the flat wings about the
 * hinge again, to whatever angle each insect holds them at.
 *
 * Both wings are the same dots mirrored, so an insect is symmetrical by construction.
 */

/** Points off a model's surface (what `sampleModelDots` returns, or a test's own). */
export interface SurfaceDots {
  readonly count: number;
  readonly positions: Float32Array;
  /** Linear RGB. */
  readonly colors: Float32Array;
}

export type DotKind = 'cell' | 'margin' | 'spot' | 'body';

/** A dot of the butterfly, in wingspans: the flat-spread insect is one unit across. */
export interface WingDot {
  /** -1 and 1 the two wings, 0 the body (which the hinge does not turn). */
  readonly side: -1 | 0 | 1;
  /** Distance out from the hinge along the wing (body: across it, signed). */
  readonly u: number;
  /** Along the body: towards the head is positive. */
  readonly v: number;
  /** Off the wing's plane, towards its upper face (body: height above the hinge). */
  readonly w: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly size: number;
  readonly kind: DotKind;
  /** 0 at the hinge .. 1 at the outer margin: how much of the warm glow it carries. */
  readonly edge: number;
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

const kindOf = (p: FlatPoint): DotKind => {
  const least = Math.min(p.r, p.g, p.b);
  if (least > 0.3) return 'spot';
  return p.r > 0.22 && p.b < p.r * 0.5 ? 'cell' : 'margin';
};

export interface ButterflyOptions {
  /** Dots of the whole insect, body included. */
  readonly dots: number;
  /** Shares of a wing's dots that are the black margin and the white spots in it. */
  readonly margin: number;
  readonly spots: number;
  /** Share of the wing the dots cover together: 1 = no gaps to speak of. */
  readonly cover: number;
}

/** Spreads `n` picks over the candidates, each as far as it can be from those before it (blue noise). */
function spread(from: readonly FlatPoint[], n: number, taken: readonly FlatPoint[], start: number): FlatPoint[] {
  const out: FlatPoint[] = [];
  if (from.length === 0 || n <= 0) return out;
  const gap = new Float64Array(from.length).fill(Infinity);
  const touch = (q: FlatPoint, own: boolean): void => {
    for (let i = 0; i < from.length; i++) {
      const p = from[i] as FlatPoint;
      const d = (p.u - q.u) ** 2 + (p.v - q.v) ** 2;
      // Dots of another kind count for less: a spot may sit close to the cell beside it.
      gap[i] = Math.min(gap[i] as number, own ? d : d * 2.6 + 1e-4);
    }
  };
  for (const q of taken) touch(q, false);
  if (taken.length === 0) {
    const first = from[start % from.length] as FlatPoint;
    out.push(first);
    touch(first, true);
  }
  while (out.length < n) {
    let best = 0;
    for (let i = 1; i < from.length; i++) if ((gap[i] as number) > (gap[best] as number)) best = i;
    const q = from[best] as FlatPoint;
    out.push(q);
    touch(q, true);
  }
  return out;
}

/**
 * Moves each pick to the middle of the patch of wing it stands for and gives it that patch's mean
 * colour (a few rounds of Lloyd's), so that the dots share the wing evenly between them.
 */
function settle(from: readonly FlatPoint[], picks: readonly FlatPoint[], rounds: number): FlatPoint[] {
  let now = [...picks];
  for (let round = 0; round < rounds && now.length > 0; round++) {
    const sum = now.map(() => ({ u: 0, v: 0, w: 0, r: 0, g: 0, b: 0, n: 0 }));
    for (const p of from) {
      let best = 0;
      let least = Infinity;
      for (let i = 0; i < now.length; i++) {
        const q = now[i] as FlatPoint;
        const d = (p.u - q.u) ** 2 + (p.v - q.v) ** 2;
        if (d < least) {
          least = d;
          best = i;
        }
      }
      const s = sum[best]!;
      s.u += p.u;
      s.v += p.v;
      s.w += p.w;
      s.r += p.r;
      s.g += p.g;
      s.b += p.b;
      s.n++;
    }
    now = sum.map((s, i) => (s.n > 0 ? { u: s.u / s.n, v: s.v / s.n, w: s.w / s.n, r: s.r / s.n, g: s.g / s.n, b: s.b / s.n } : (now[i] as FlatPoint)));
  }
  return now;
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

/** Picks the dots of one butterfly off its flattened surface. */
export function butterflyDots(flat: FlatButterfly, o: ButterflyOptions): WingDot[] {
  const out: WingDot[] = [];
  if (flat.wing.length === 0) return out;
  // Two dots for the body when there are dots to spare, one otherwise.
  const bodies = o.dots >= 16 ? 2 + (o.dots % 2) : 1 + ((o.dots + 1) % 2);
  const side = Math.max(1, Math.floor((o.dots - bodies) / 2));
  const spots = side >= 4 ? Math.max(1, Math.round(side * o.spots)) : 0;
  const margin = side >= 3 ? Math.max(1, Math.round(side * o.margin)) : 0;
  const cells = Math.max(1, side - spots - margin);
  const of = { cell: [] as FlatPoint[], margin: [] as FlatPoint[], spot: [] as FlatPoint[], body: [] as FlatPoint[] };
  for (const p of flat.wing) of[kindOf(p)].push(p);
  const all = flat.wing;
  const from = (kind: readonly FlatPoint[]): readonly FlatPoint[] => (kind.length > 0 ? kind : all);
  // The dark that matters is the rim: the veins between the cells are thinner than a dot. The tips
  // are dark too, whatever orange streaks they hold: that is what makes the outline a monarch's.
  const rim = of.margin.filter((p) => p.u > flat.reach * 0.42);
  const inside = of.cell.filter((p) => p.u < flat.reach * 0.8);
  const pick = (pool: readonly FlatPoint[], n: number, taken: readonly FlatPoint[]): FlatPoint[] => settle(pool, spread(pool, n, taken, Math.floor(pool.length * 0.37)), 6);
  const inner = pick(from(inside), cells, []);
  const dark = pick(from(rim), margin, inner);
  const white = pick(from(of.spot), spots, [...inner, ...dark]);
  const own = Math.sqrt((4 * flat.area * o.cover) / (Math.PI * side));
  const add = (picks: readonly FlatPoint[], kind: 'cell' | 'margin' | 'spot', size: number): void => {
    for (const q of picks) {
      for (const s of [-1, 1] as const) out.push({ side: s, u: q.u, v: q.v, w: q.w * 0.6, r: q.r, g: q.g, b: q.b, size, kind, edge: kind === 'cell' ? Math.min(1, q.u / flat.reach) * 0.35 : 1 });
    }
  };
  add(inner, 'cell', own * 1.08);
  // The rim is narrow and the spots in it are small: large dark dots would read as holes.
  add(dark, 'margin', own * 0.72);
  add(white, 'spot', own * 0.5);
  const v0 = flat.body.length > 0 ? Math.min(...flat.body.map((p) => p.v)) : -0.3;
  const v1 = flat.body.length > 0 ? Math.max(...flat.body.map((p) => p.v)) : 0.2;
  for (let i = 0; i < bodies; i++) {
    const t = bodies === 1 ? 0.6 : 0.24 + (0.56 * i) / (bodies - 1);
    out.push({ side: 0, u: 0, v: v0 + (v1 - v0) * t, w: -0.01, r: 0.03, g: 0.024, b: 0.022, size: own * (i === bodies - 1 ? 0.85 : 0.7), kind: 'body', edge: 0 });
  }
  return out;
}
