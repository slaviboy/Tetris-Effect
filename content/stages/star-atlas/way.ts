import { addScaled3, cross3, direction, dot3, length3, normalize3, type Vec3 } from './celestial';

/**
 * The way a beast takes when it leaves its stars: out of the constellation, down and across its own
 * side of the sky, round the near corner beside the board and away past the viewer.
 *
 * Everything on it is measured in body lengths, because the animal changes size on the way: in the
 * sky it is as large as its constellation, beside the board a few times a man. So "how far" is always
 * how many of its own lengths, its speed is a number of lengths a second, and its nose and tail are
 * half a length ahead of and behind its middle wherever it is. The same table carries the body (which
 * bends along it) and the stream of gold leaf it leaves.
 *
 * All places are relative to the viewer's eye.
 */

/** A place on the way: degrees outward from the view axis (on the beast's own side), degrees up, units away, and the body's length there. */
export interface Waypoint {
  readonly azimuth: number;
  readonly elevation: number;
  readonly distance: number;
  readonly length: number;
}

/** Body lengths an animal needs to swing round into its way. */
const TURN = 1.6;

/** Entries of the table (equal steps of body lengths). */
export const WAY_STEPS = 60;

export interface WayPlace {
  x: number;
  y: number;
  z: number;
  /** The body's length here, in world units. */
  length: number;
  /** Unit vectors: the way ahead, and up. */
  fx: number;
  fy: number;
  fz: number;
  ux: number;
  uy: number;
  uz: number;
}

export const newPlace = (): WayPlace => ({ x: 0, y: 0, z: 0, length: 1, fx: 1, fy: 0, fz: 0, ux: 0, uy: 1, uz: 0 });

type Knot = readonly [number, number, number, number];

/** Time the curve takes from one knot to the next: the root of their distance (a centripetal curve), so that a short stretch beside a long one makes no kink. */
const stretch = (a: Knot, b: Knot): number => Math.max(1e-3, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])));

/** How fast the value `i` changes at the knot `b`, between its neighbours. */
function slope(a: Knot, b: Knot, c: Knot, i: number): number {
  const u = stretch(a, b);
  const v = stretch(b, c);
  const p0 = a[i] as number;
  const p1 = b[i] as number;
  const p2 = c[i] as number;
  return (p1 - p0) / u - (p2 - p0) / (u + v) + (p2 - p1) / v;
}

/** From `p` to `q`, leaving with the slope `m` and arriving with `n`. */
function between(p: number, m: number, q: number, n: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p + (t3 - 2 * t2 + t) * m + (3 * t2 - 2 * t3) * q + (t3 - t2) * n;
}

export class Way {
  /** The whole way in body lengths. */
  total = 1;
  /** `WAY_STEPS + 1` places: x, y, z and the body's length. */
  readonly places = new Float32Array((WAY_STEPS + 1) * 4);
  /** Up at each place. */
  private readonly ups = new Float32Array((WAY_STEPS + 1) * 3);
  private start: Vec3 = [0, 0, 0];
  private heading: Vec3 = [1, 0, 0];
  private startUp: Vec3 = [0, 1, 0];
  private startLength = 1;

  /**
   * Lays the way from where the beast stands. `side` is -1 (left of the board) or 1; `bank` leans it
   * into its turns; `share` (0..1) shortens the way (reduced motion).
   */
  lay(start: Vec3, heading: Vec3, up: Vec3, bodyLength: number, points: readonly Waypoint[], side: -1 | 1, bank: number, share = 1): void {
    this.start = start;
    this.heading = normalize3(heading);
    this.startUp = normalize3(up);
    this.startLength = bodyLength;
    const knots: Knot[] = [];
    const push = (p: Vec3, length: number): void => void knots.push([p[0], p[1], p[2], length]);
    push(start, bodyLength);
    points.forEach((w, i) => {
      const p = addScaled3([0, 0, 0], direction(w.azimuth * side, w.elevation), w.distance);
      // Places hardly further than its own length are passed over: no animal turns that short.
      const close = knots.length === 1 && i < points.length - 2 && length3(addScaled3(p, start, -1)) < bodyLength * TURN;
      if (!close) push(p, w.length);
    });
    const last = knots[knots.length - 1] as Knot;
    const before = knots[knots.length - 2] as Knot;
    knots.push([2 * last[0] - before[0], 2 * last[1] - before[1], 2 * last[2] - before[2], last[3]]);

    // Fine steps along the curve, and how many body lengths have passed at each.
    const fine: number[][] = [];
    const passed: number[] = [];
    const SUB = 24;
    for (let k = 0; k + 2 < knots.length; k++) {
      const a = knots[k - 1];
      const b = knots[k] as Knot;
      const c = knots[k + 1] as Knot;
      const d = knots[k + 2] as Knot;
      const own = stretch(b, c);
      // It sets off the way it stands and swings round to the first place in one wide turn.
      const leave: Knot = a ? [slope(a, b, c, 0) * own, slope(a, b, c, 1) * own, slope(a, b, c, 2) * own, slope(a, b, c, 3) * own] : [this.heading[0] * own * own, this.heading[1] * own * own, this.heading[2] * own * own, 0];
      for (let j = k === 0 ? 0 : 1; j <= SUB; j++) {
        const value = (i: 0 | 1 | 2 | 3): number => between(b[i], leave[i], c[i], slope(b, c, d, i) * own, j / SUB);
        fine.push([value(0), value(1), value(2), Math.max(0.1, value(3))]);
      }
    }
    let q = 0;
    fine.forEach((p, i) => {
      const o = fine[i - 1];
      if (o) q += Math.hypot((p[0] as number) - (o[0] as number), (p[1] as number) - (o[1] as number), (p[2] as number) - (o[2] as number)) / (((p[3] as number) + (o[3] as number)) / 2);
      passed.push(q);
    });
    this.total = Math.max(1e-3, q * Math.min(1, Math.max(0.05, share)));
    let j = 0;
    for (let i = 0; i <= WAY_STEPS; i++) {
      const at = (i / WAY_STEPS) * this.total;
      while (j + 2 < passed.length && (passed[j + 1] as number) < at) j++;
      const p0 = fine[j] as number[];
      const p1 = fine[Math.min(j + 1, fine.length - 1)] as number[];
      const f = Math.min(1, Math.max(0, (at - (passed[j] as number)) / Math.max(1e-9, (passed[Math.min(j + 1, passed.length - 1)] as number) - (passed[j] as number))));
      for (let r = 0; r < 4; r++) this.places[i * 4 + r] = (p0[r] as number) + ((p1[r] as number) - (p0[r] as number)) * f;
    }

    // Up: the constellation's at first, then the world's, leaning into the turns.
    for (let i = 0; i <= WAY_STEPS; i++) {
      const ahead = this.ahead(i);
      const before0 = this.ahead(Math.max(0, i - 3));
      const after = this.ahead(Math.min(WAY_STEPS, i + 3));
      const right = normalize3(cross3(ahead, [0, 1, 0]));
      const turn = dot3([after[0] - before0[0], after[1] - before0[1], after[2] - before0[2]], right);
      const level = addScaled3([0, 1, 0], right, bank * turn);
      const own = Math.min(1, Math.max(0, i / WAY_STEPS / 0.3));
      const w = own * own * (3 - 2 * own);
      let v: Vec3 = [this.startUp[0] * (1 - w) + level[0] * w, this.startUp[1] * (1 - w) + level[1] * w, this.startUp[2] * (1 - w) + level[2] * w];
      v = addScaled3(v, ahead, -dot3(v, ahead));
      if (length3(v) < 1e-3) v = this.startUp;
      v = normalize3(v);
      this.ups[i * 3] = v[0];
      this.ups[i * 3 + 1] = v[1];
      this.ups[i * 3 + 2] = v[2];
    }
  }

  private ahead(i: number): Vec3 {
    if (i <= 0) return this.heading;
    const a = Math.max(0, i - 1) * 4;
    const b = Math.min(WAY_STEPS, i + 1) * 4;
    const p = this.places;
    return normalize3([(p[b] as number) - (p[a] as number), (p[b + 1] as number) - (p[a + 1] as number), (p[b + 2] as number) - (p[a + 2] as number)]);
  }

  /** The place `q` body lengths along (before the start and beyond the end the way runs straight on). */
  at(q: number, out: WayPlace): WayPlace {
    if (q <= 0) {
      const s = this.startLength;
      out.x = this.start[0] + this.heading[0] * q * s;
      out.y = this.start[1] + this.heading[1] * q * s;
      out.z = this.start[2] + this.heading[2] * q * s;
      out.length = s;
      [out.fx, out.fy, out.fz] = this.heading;
      [out.ux, out.uy, out.uz] = this.startUp;
      return out;
    }
    const x = Math.min(1, q / this.total) * WAY_STEPS;
    const i = Math.min(WAY_STEPS - 1, Math.floor(x));
    const f = x - i;
    const p = this.places;
    const u = this.ups;
    const a = i * 4;
    out.x = (p[a] as number) + ((p[a + 4] as number) - (p[a] as number)) * f;
    out.y = (p[a + 1] as number) + ((p[a + 5] as number) - (p[a + 1] as number)) * f;
    out.z = (p[a + 2] as number) + ((p[a + 6] as number) - (p[a + 2] as number)) * f;
    out.length = (p[a + 3] as number) + ((p[a + 7] as number) - (p[a + 3] as number)) * f;
    const before = Math.max(0, i - 1) * 4;
    const after = Math.min(WAY_STEPS, i + 2) * 4;
    // The direction between the middles of the neighbouring steps, eased from one to the next.
    const e = Math.max(0, i) * 4;
    const g = Math.min(WAY_STEPS, i + 1) * 4;
    out.fx = ((p[g] as number) - (p[before] as number)) * (1 - f) + ((p[after] as number) - (p[e] as number)) * f;
    out.fy = ((p[g + 1] as number) - (p[before + 1] as number)) * (1 - f) + ((p[after + 1] as number) - (p[e + 1] as number)) * f;
    out.fz = ((p[g + 2] as number) - (p[before + 2] as number)) * (1 - f) + ((p[after + 2] as number) - (p[e + 2] as number)) * f;
    const l = Math.hypot(out.fx, out.fy, out.fz) || 1;
    out.fx /= l;
    out.fy /= l;
    out.fz /= l;
    if (i === 0) {
      // The first step has nothing behind it to measure by: it comes out of the direction the animal stands in.
      const h = this.heading;
      const x0 = h[0] * (1 - f) + out.fx * f;
      const y0 = h[1] * (1 - f) + out.fy * f;
      const z0 = h[2] * (1 - f) + out.fz * f;
      const n = Math.hypot(x0, y0, z0) || 1;
      out.fx = x0 / n;
      out.fy = y0 / n;
      out.fz = z0 / n;
    }
    const over = q - this.total;
    if (over > 0) {
      out.x += out.fx * over * out.length;
      out.y += out.fy * over * out.length;
      out.z += out.fz * over * out.length;
    }
    const c = i * 3;
    let ux = (u[c] as number) + ((u[c + 3] as number) - (u[c] as number)) * f;
    let uy = (u[c + 1] as number) + ((u[c + 4] as number) - (u[c + 1] as number)) * f;
    let uz = (u[c + 2] as number) + ((u[c + 5] as number) - (u[c + 2] as number)) * f;
    const along = ux * out.fx + uy * out.fy + uz * out.fz;
    ux -= along * out.fx;
    uy -= along * out.fy;
    uz -= along * out.fz;
    const m = Math.hypot(ux, uy, uz) || 1;
    out.ux = ux / m;
    out.uy = uy / m;
    out.uz = uz / m;
    return out;
  }
}

/** Share of its time in which a beast gathers speed. */
export const SETTING_OFF = 0.24;

/** Share of the way covered when the share `t` of its time has passed: a soft start, then an even run. */
export function wayAt(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  const a = SETTING_OFF;
  return (x < a ? (x * x) / (2 * a) : x - a / 2) / (1 - a / 2);
}

/** The time (share) at which the share `w` of the way is passed: `wayAt` turned round. Mirrored in the shader of the gold leaf. */
export function wayTime(w: number): number {
  const a = SETTING_OFF;
  const y = Math.max(0, w) * (1 - a / 2);
  return y < a / 2 ? Math.sqrt(2 * a * y) : y + a / 2;
}
