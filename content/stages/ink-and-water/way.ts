import { clamp, float, floor, int, max, min, mix, normalize, step, vec3 } from 'three/tsl';
import { as, smooth, type F, type V3, type V4 } from './sheet';

/**
 * Ways through the picture for a body that bends along them (a fish, a dragon), and the plain
 * arithmetic of a figure made of dots: laying it straight, and when it is under way. The shader
 * wants a way as a few points equally far apart; `alongWay` and `wayNode` are the same curve.
 */

export type Point = readonly [number, number, number];
type Four = readonly [Point, Point, Point, Point];
const spline = (q: Four, c: number, f: number): number => {
  const [a, b, d, e] = [q[0][c]!, q[1][c]!, q[2][c]!, q[3][c]!];
  return 0.5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f * f + (3 * b - a - 3 * d + e) * f * f * f);
};
const slope = (q: Four, c: number, f: number): number => {
  const [a, b, d, e] = [q[0][c]!, q[1][c]!, q[2][c]!, q[3][c]!];
  return 0.5 * (d - a + 2 * (2 * a - 5 * b + 4 * d - e) * f + 3 * (3 * b - a - 3 * d + e) * f * f);
};
const each = (f: (c: number) => number): Point => [f(0), f(1), f(2)];
/** The four points a stretch of the way is drawn through. At its ends one is made up straight ahead: the way arrives there at full speed. */
const around = (points: readonly Point[], i: number): Four => {
  const b = points[i]!;
  const d = points[i + 1]!;
  return [points[i - 1] ?? each((c) => 2 * b[c]! - d[c]!), b, d, points[i + 2] ?? each((c) => 2 * d[c]! - b[c]!)];
};

/** A smooth way through `points`, as `count` points equally far apart along it. */
export function evenWay(points: readonly Point[], count: number): { points: Point[]; spacing: number } {
  const fine: Point[] = [];
  const per = 48;
  for (let i = 0; i < points.length - 1; i++) {
    const q = around(points, i);
    for (let k = 0; k < per; k++) fine.push(each((c) => spline(q, c, k / per)));
  }
  fine.push(points[points.length - 1]!);
  const gone = [0];
  for (let i = 1; i < fine.length; i++) gone.push(gone[i - 1]! + Math.hypot(...each((c) => fine[i]![c]! - fine[i - 1]![c]!)));
  const whole = gone[gone.length - 1]!;
  const spacing = whole / (count - 1);
  const out: Point[] = [];
  let j = 0;
  for (let k = 0; k < count; k++) {
    const want = Math.min(whole, k * spacing);
    while (j < fine.length - 2 && gone[j + 1]! < want) j++;
    const f = (want - gone[j]!) / Math.max(1e-6, gone[j + 1]! - gone[j]!);
    out.push(each((c) => fine[j]![c]! + (fine[j + 1]![c]! - fine[j]![c]!) * f));
  }
  return { points: out, spacing };
}

/** Where a way is `t` points along it, and which way it leads there (not normalised). Beyond its ends it goes straight on. */
export function alongWay(points: readonly Point[], t: number): { at: Point; to: Point } {
  const last = points.length - 1;
  const c = Math.min(last - 1e-3, Math.max(0, t));
  const i = Math.floor(c);
  const q = around(points, i);
  const to = each((k) => slope(q, k, c - i));
  return { at: each((k) => spline(q, k, c - i) + to[k]! * (t - c)), to };
}

/** TSL twin of `alongWay`: `count` points of the uniform array `way`, beginning at the one numbered `from`. */
export function wayNode(way: { element(i: unknown): unknown }, from: F, count: number, t: F): { at: V3; to: V3 } {
  const last = count - 1;
  const c = clamp(t, 0, last - 1e-3);
  const i = floor(c);
  const f = c.sub(i);
  const pick = (k: unknown): V3 => as<V3>(as<V4>(way.element(int(from.add(as<F>(k)).add(0.5)))).xyz);
  const b = pick(i);
  const d = pick(i.add(1));
  const a = mix(pick(max(i.sub(1), 0)), b.mul(2).sub(d), step(i, 0.5));
  const e = mix(pick(min(i.add(2), last)), d.mul(2).sub(b), step(last - 1.5, i));
  const one = d.sub(a);
  const two = a.mul(2).sub(b.mul(5)).add(d.mul(4)).sub(e);
  const three = b.mul(3).sub(a).sub(d.mul(3)).add(e);
  const to = one.add(two.mul(f).mul(2)).add(three.mul(f).mul(f).mul(3)).mul(0.5);
  const at = b.mul(2).add(one.mul(f)).add(two.mul(f).mul(f)).add(three.mul(f).mul(f).mul(f)).mul(0.5).add(to.mul(t.sub(c)));
  return { at: as<V3>(at), to: as<V3>(to) };
}

/** Along a way, across it to the right, and up from it: level as long as the way is not vertical. */
export function frameNode(to: V3): { along: V3; side: V3; up: V3 } {
  const along = as<V3>(normalize(to.add(vec3(0, 0, 1e-5))));
  const side = as<V3>(normalize(vec3(along.z.negate().add(1e-4), 0, along.x)));
  return { along, side, up: as<V3>(normalize(side.cross(along))) };
}

/** The dots of a model, turned upright, set on the origin and made one unit high (or long). */
export interface Laid {
  readonly count: number;
  readonly place: Float32Array;
  readonly normal: Float32Array;
  /** 0 black .. 1 white, and how far it is painted in cinnabar instead. */
  readonly white: Float32Array;
  readonly red: Float32Array;
  /** Share of the way from its head, which looks along -z, to its tail. */
  readonly along: Float32Array;
}

/** What a painter in ink makes of a model's colours. */
export interface Tones {
  /** The luminances (linear) between which its colours turn from ink into white. */
  readonly levels: readonly [number, number];
  /** How far what is red on the model is painted in cinnabar (0..1). */
  readonly red: number;
  /**
   * For a sculpt without a skin: its back is ink and its belly white, and white is also what stands
   * out from its middle line by more than this share of its length (horns, a beard, claws). The crest
   * on the middle of its back is as red as `red` says by day, and silver by night.
   */
  readonly carve?: number | undefined;
}
export const PLAIN: Tones = { levels: [0.06, 0.4], red: 0 };
/** Share of its red that a colour's other two lack: from which it counts as red, and from which it is all red. */
export const REDNESS = [0.42, 0.66] as const;

/** The paints for one colour of the model (linear RGB). `brush.ts` does the same for a surface. */
export function paintsFor(t: Tones, r: number, g: number, b: number): { white: number; red: number } {
  const red = t.red * smooth(REDNESS[0], REDNESS[1], (r - Math.max(g, b)) / Math.max(1e-4, r));
  return { white: smooth(t.levels[0], t.levels[1], r * 0.2126 + g * 0.7152 + b * 0.0722) * (1 - red), red };
}

/**
 * Turns the dots (degrees about x, then y, then z). One that stands is then set with its foot on
 * the ground and measured by its height; one that goes a way is centred on its spine and measured
 * by its length.
 */
export function layFigure(dots: { readonly count: number; readonly positions: Float32Array; readonly normals: Float32Array; readonly colors: Float32Array }, turn: Point, stands: boolean, tones: Tones = PLAIN): Laid {
  const n = dots.count;
  const place = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const white = new Float32Array(n);
  const red = new Float32Array(n);
  const along = new Float32Array(n);
  const [ax, ay, az] = each((c) => (turn[c]! * Math.PI) / 180);
  const put = (from: Float32Array, to: Float32Array, i: number): void => {
    const [x0, y0, z0] = [from[i * 3]!, from[i * 3 + 1]!, from[i * 3 + 2]!];
    const y1 = y0 * Math.cos(ax) - z0 * Math.sin(ax);
    const z1 = y0 * Math.sin(ax) + z0 * Math.cos(ax);
    const x2 = x0 * Math.cos(ay) + z1 * Math.sin(ay);
    to[i * 3] = x2 * Math.cos(az) - y1 * Math.sin(az);
    to[i * 3 + 1] = x2 * Math.sin(az) + y1 * Math.cos(az);
    to[i * 3 + 2] = z1 * Math.cos(ay) - x0 * Math.sin(ay);
  };
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    put(dots.positions, place, i);
    put(dots.normals, normal, i);
    for (let c = 0; c < 3; c++) {
      low[c] = Math.min(low[c]!, place[i * 3 + c]!);
      high[c] = Math.max(high[c]!, place[i * 3 + c]!);
    }
    const paints = paintsFor(tones, dots.colors[i * 3]!, dots.colors[i * 3 + 1]!, dots.colors[i * 3 + 2]!);
    white[i] = paints.white;
    red[i] = paints.red;
  }
  const long = Math.max(1e-6, high[2]! - low[2]!);
  const size = stands ? Math.max(1e-6, high[1]! - low[1]!) : long;
  const middle = each((c) => (stands && c === 1 ? low[1]! : (low[c]! + high[c]!) / 2));
  for (let i = 0; i < n; i++) {
    along[i] = Math.min(1, Math.max(0, (place[i * 3 + 2]! - low[2]!) / long));
    // Its middle line is where the import laid it: the model's own z axis.
    if (tones.carve !== undefined) {
      const [x, y] = [place[i * 3]! / long / tones.carve, place[i * 3 + 1]! / long / tones.carve];
      const out = smooth(1, 1.4, Math.hypot(x, y));
      white[i] = Math.max(smooth(0.45, -0.5, normal[i * 3 + 1]!), out);
      red[i] = tones.red * smooth(1, 1.25, y) * smooth(0.65, 0.4, Math.abs(x));
    }
    for (let c = 0; c < 3; c++) place[i * 3 + c] = (place[i * 3 + c]! - middle[c]!) / size;
  }
  return { count: n, place, normal, white, red, along };
}

/** One body under way: when it set out, when the next one may, and how it differs from the others. */
export interface Runner {
  start: number;
  next: number;
  readonly pace: number;
  readonly aside: number;
  readonly above: number;
  readonly beat: number;
}

/**
 * How far along a way of `points` points a body's head is, and how much of the body is seen. `body`
 * is its length in points of the way: at the end the whole of it has left. It hurries a little and
 * dawdles a little, and never turns back.
 */
export function headway(r: Runner, now: number, seconds: number, points: number, body: number, fade: number): { head: number; shown: number } {
  const share = (now - r.start) / (seconds / r.pace);
  if (share <= 0 || share >= 1) return { head: 0, shown: 0 };
  const eased = share + 0.022 * (Math.sin(share * Math.PI * 4 + r.beat) - Math.sin(r.beat));
  return { head: eased * (points - 1 + body), shown: smooth(0, fade, share) * (1 - smooth(1 - fade, 1, share)) };
}

/** A lamp's light `d` away from it (in figure heights): all of it at the flame, none at `radius`. */
export const lampLight = (d: F, radius: number): F => as<F>(float(1).sub(clamp(d.div(radius), 0, 1)).pow(1.6));

/**
 * A lantern for a figure that has none: `count` dots over an egg of the given half width and height
 * around `at` (figure heights), white as paper, a quarter of them in ink on the pole from `foot` it hangs on.
 */
export function lanternDots(count: number, at: Point, wide: number, high: number, foot: Point): Laid {
  const place = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const white = new Float32Array(count);
  const paper = Math.ceil(count * 0.75);
  for (let i = 0; i < count; i++) {
    if (i >= paper) {
      const f = (i - paper + 0.5) / (count - paper);
      normal.set([0, 1, 0], i * 3);
      place.set(each((c) => foot[c]! + (at[c]! + (c === 1 ? high * 1.25 : 0) - foot[c]!) * f), i * 3);
      continue;
    }
    // Evenly round the egg: a turn of the golden angle from one to the next, from the top down.
    const y = 1 - (2 * (i + 0.5)) / paper;
    const round = Math.sqrt(1 - y * y);
    const turn = i * 2.399963;
    const n: Point = [Math.cos(turn) * round, y, Math.sin(turn) * round];
    normal.set(n, i * 3);
    place.set([at[0] + n[0] * wide, at[1] + n[1] * high, at[2] + n[2] * wide], i * 3);
    white[i] = 1;
  }
  return { count, place, normal, white, red: new Float32Array(count), along: new Float32Array(count) };
}
