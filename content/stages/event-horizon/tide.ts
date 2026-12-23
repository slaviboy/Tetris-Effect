import { DataTexture, FloatType, NearestFilter, RGBAFormat } from 'three/webgpu';
import { floor, int, ivec2, length, max, mix, textureLoad, vec2 } from 'three/tsl';
import { orbitSpeed } from './gas';
import type { F, V2 } from './optics';

/**
 * A star torn apart by the hole: where each of its grains is.
 *
 * The star falls in from rest far away, on the orbit a black hole really gives it: Schwarzschild's
 * geodesic, which sweeps half as much again around the hole as Newton's parabola does, so that it
 * can come down the left of the picture, pass under the board and climb the right. As it nears, the
 * tide draws it out along its path into a long bundle of threads. A thread on the side of the hole
 * has a little less energy than the star, one on the far side a little more, and keeps it: from -1
 * (the most tightly bound) to +1 (the fastest). So the bundle opens like a fan. The freed half
 * leaves in a wide arc. The bound half turns back; gas of the disc takes hold of it, rounds its
 * orbits and slows it to the disc's own pace.
 *
 * These orbits have no formula once the disc drags on them, so they are integrated once, when the
 * world is built, for a few dozen energies, and laid down in a small table the shader reads:
 * radius and azimuth by time (columns) and energy (rows). The tests read the same table.
 * `barker`, Newton's own closed answer, is what the table must agree with far from the hole.
 */
export interface TideSpec {
  /** Nearest distance to the hole, Schwarzschild radii (a star that comes within 2 is swallowed whole). */
  readonly near: number;
  /** How fast the star's time runs in the picture: light crosses this many Schwarzschild radii in a second. */
  readonly clock: number;
  /** Azimuth of the nearest point (radians; three quarters of a turn is under the board). */
  readonly turn: number;
  /** How far around the hole before that point the star appears (radians). */
  readonly appears: number;
  /** Energy of the fastest grain and of the most tightly bound, in units of its rest energy. */
  readonly freed: number;
  readonly bound: number;
  /** Seconds between the head of the stream and its end, once the star is drawn out. */
  readonly length: number;
  /** Seconds in which the disc takes hold of the bound half. */
  readonly grip: number;
  /** Round orbits it ends on: the most tightly bound grains and the loosest (Schwarzschild radii). */
  readonly inner: number;
  readonly outer: number;
  /** Seconds after the nearest point at which the bound half starts to slow to the disc's pace, and how long it takes. */
  readonly slows: number;
  readonly slowing: number;
  /** One turn of the disc at its inner edge (seconds). */
  readonly period: number;
  /** Seconds the table goes on after the nearest point. */
  readonly lasts: number;
}

export interface TideTable {
  /** (radius, azimuth, 0, 0) for each time and energy. */
  readonly data: Float32Array;
  readonly width: number;
  readonly height: number;
  /** Time of the first column and between columns (seconds; 0 = nearest). */
  readonly from: number;
  readonly step: number;
  /** Seconds from the star's appearance to its nearest point. */
  readonly lead: number;
}

const ROWS = 33;
const STEP = 0.04;
/** From this share of the binding energy on, the disc's hold on a grain is complete; a loosely bound one hardly feels it. */
const HELD = 0.8;
/** The hole's mass where its Schwarzschild radius is 1. */
const M = 0.5;

const ease = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Angular momentum of a round orbit at r. */
const round = (r: number): number => r * Math.sqrt(M / (r - 3 * M));

/** Integrates every orbit and lays the table. A few milliseconds. */
export function layTide(s: TideSpec): TideTable {
  // On the parabola the star falls in and flies out alike: one half is enough.
  const parabola = Math.sqrt((s.near * s.near) / (s.near - 1));
  const fall = (r: number, L: number): number => -M / (r * r) + (L * L) / (r * r * r) - (3 * M * L * L) / (r * r * r * r);
  const inward: [number, number][] = [[s.near, 0]];
  let lead = 0;
  {
    let r = s.near;
    let v = 0;
    let phi = 0;
    const h = STEP * s.clock;
    for (let i = 1; i < 2000 && (lead === 0 || i * STEP < lead + 0.6); i++) {
      // Leapfrog, eight steps to a column: it conserves the orbit's energy.
      for (let k = 0; k < 8; k++) {
        const d = h / 8;
        v += 0.5 * d * fall(r, parabola);
        phi += (0.5 * d * parabola) / (r * r);
        r += d * v;
        phi += (0.5 * d * parabola) / (r * r);
        v += 0.5 * d * fall(r, parabola);
      }
      inward.push([r, phi]);
      if (lead === 0 && phi >= s.appears) lead = i * STEP;
    }
  }
  const before = inward.length - 1;
  const width = before + 1 + Math.ceil(s.lasts / STEP);
  const data = new Float32Array(width * ROWS * 4);
  const disc = orbitSpeed(4.5, s.period) / (round(4.5) / (4.5 * 4.5));
  for (let j = 0; j < ROWS; j++) {
    const e = (2 * j) / (ROWS - 1) - 1;
    const put = (i: number, r: number, phi: number): void => {
      data[(j * width + i) * 4] = r;
      data[(j * width + i) * 4 + 1] = phi;
    };
    for (let i = 0; i <= before; i++) {
      const [r, phi] = inward[before - i] as [number, number];
      put(i, r, s.turn - phi);
    }
    const energy = e > 0 ? s.freed * e : s.bound * e;
    const held = ease(-e / HELD);
    const target = round(s.inner + ((s.outer - s.inner) * (1 + Math.min(0, e))) / 0.8);
    let L = parabola * Math.sqrt(Math.max(0.05, 1 + 2 * energy * s.near));
    let r = s.near;
    let v = 0;
    let phi = s.turn;
    for (let i = 1; before + i < width; i++) {
      for (let k = 0; k < 8; k++) {
        const t = (i - 1 + k / 8) * STEP;
        const slow = held * ease((t - s.slows) / s.slowing);
        const d = (STEP / 8) * (s.clock + (disc - s.clock) * slow);
        v += 0.5 * d * fall(r, L);
        phi += (0.5 * d * L) / (r * r);
        r = Math.max(1.2, r + d * v);
        phi += (0.5 * d * L) / (r * r);
        v += 0.5 * d * fall(r, L);
        // The disc's hold: it damps the motion in and out, and brings the turning to that of a round orbit.
        const hold = held * ease(t / (0.8 * s.grip)) * (STEP / 8 / s.grip);
        v *= 1 - Math.min(0.5, 1.5 * hold);
        L += (target - L) * Math.min(0.5, hold);
      }
      put(before + i, r, phi);
    }
  }
  return { data, width, height: ROWS, from: -before * STEP, step: STEP, lead };
}

/** Where a grain of energy `e` (-1 .. 1) is `t` seconds after its own nearest point, read from the table as the shader reads it. */
export function tideAt(table: TideTable, t: number, e: number, out: { r: number; phi: number } = { r: 0, phi: 0 }): { r: number; phi: number } {
  const x = Math.min(table.width - 1.001, Math.max(0, (t - table.from) / table.step));
  const y = Math.min(table.height - 1.001, Math.max(0, (e * 0.5 + 0.5) * (table.height - 1)));
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = (j * table.width + i) * 4;
  const down = table.width * 4;
  out.r = blend(table.data, k, down, x - i, y - j);
  out.phi = blend(table.data, k + 1, down, x - i, y - j);
  return out;
}

function blend(data: Float32Array, k: number, down: number, u: number, v: number): number {
  const a = (data[k] as number) + ((data[k + 4] as number) - (data[k] as number)) * u;
  const b = (data[k + down] as number) + ((data[k + down + 4] as number) - (data[k + down] as number)) * u;
  return a + (b - a) * v;
}

export function tideTexture(table: TideTable): DataTexture {
  const tex = new DataTexture(table.data, table.width, table.height, RGBAFormat, FloatType);
  tex.minFilter = NearestFilter;
  tex.magFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** `tideAt` in the shader. */
export function tideNode(table: TideTable, texture: DataTexture, t: F, e: F): { r: F; phi: F } {
  const x = t.sub(table.from).div(table.step).clamp(0, table.width - 1.001);
  const y = e.mul(0.5).add(0.5).mul(table.height - 1).clamp(0, table.height - 1.001);
  const i = floor(x);
  const j = floor(y);
  const at = (di: number, dj: number): V2 => vec2(textureLoad(texture, ivec2(int(i.add(di + 0.5)), int(j.add(dj + 0.5)))).xy) as unknown as V2;
  const p = mix(mix(at(0, 0), at(1, 0), x.sub(i)), mix(at(0, 1), at(1, 1), x.sub(i)), y.sub(j));
  return { r: p.x as unknown as F, phi: p.y as unknown as F };
}

/**
 * A grain that keeps `wide` beside its orbit, square to the way it runs from `at` to `next`: out
 * from the hole where it goes round, sideways where it falls straight in. (Measured along the
 * radius alone the star would be pressed flat on its way in.)
 */
export function beside(at: { r: number; phi: number }, next: { r: number; phi: number }, wide: number, out: { r: number; phi: number } = { r: 0, phi: 0 }): { r: number; phi: number } {
  const away = next.r - at.r;
  const round = at.r * (next.phi - at.phi);
  const step = Math.max(1e-6, Math.hypot(away, round));
  out.r = at.r + (wide * round) / step;
  out.phi = at.phi - (wide * away) / (step * at.r);
  return out;
}

/** `beside` in the shader. */
export function besideNode(at: { r: F; phi: F }, next: { r: F; phi: F }, wide: F): { r: F; phi: F } {
  const away = next.r.sub(at.r);
  const round = at.r.mul(next.phi.sub(at.phi));
  const k = wide.div(max(length(vec2(away, round)), 1e-6));
  return { r: at.r.add(k.mul(round)) as unknown as F, phi: at.phi.sub(k.mul(away).div(at.r)) as unknown as F };
}

/**
 * Newton's answer for the parabola, Barker's equation: D + D^3 / 3 = t / pace, with D the tangent
 * of half the angle from the nearest point, is a cubic with one real root that can be written down.
 */
export function barker(t: number, pace: number): number {
  const w = (1.5 * t) / pace;
  const a = Math.cbrt(w + Math.hypot(w, 1));
  return a - 1 / a;
}

/**
 * How much further around the hole than Newton's parabola a star is carried that comes within
 * `near` Schwarzschild radii: the elliptic integral of the geodesic, by the arithmetic-geometric
 * mean. 1 far away, growing without end at 2, where even such an orbit is captured.
 */
export function apsidal(near: number): number {
  // In units where the hole's mass is 1: the roots of the radial equation are 1 / (2 near) and 1/2 less that.
  const u1 = 1 / (2 * near);
  const u2 = 0.5 - u1;
  if (u2 <= u1) return Infinity;
  let a = 1;
  let b = Math.sqrt(1 - u1 / u2);
  for (let i = 0; i < 24; i++) [a, b] = [(a + b) / 2, Math.sqrt(a * b)];
  return Math.SQRT1_2 / (a * Math.sqrt(u2));
}

/** How far the star is drawn out, `t` seconds after it was nearest: 0 whole, 1 a stream. It starts at about six radii from the hole. */
export function drawn(t: number): number {
  return ease((t + 2.8) / 3.4);
}

/** How far its grains have gathered into threads: soon after it starts to give. */
export function threaded(t: number): number {
  return ease((t + 2.4) / 1.7);
}

/** How wide the star or its stream is, against the star at rest: drawn out it is thin (`thin`), and then slowly spreads. */
export function streamWidth(t: number, thin: number): number {
  return 1 + (thin - 1) * ease((t + 2) / 2.6) + 0.05 * Math.max(0, t);
}

const from = { r: 0, phi: 0 };
const to = { r: 0, phi: 0 };

/** Length of the stream when its head runs `run` seconds ahead of its end, against the star at rest (`size`, its diameter): by this much each grain's light must grow to keep it bright as it thins. */
export function stretched(table: TideTable, t: number, run: number, size: number): number {
  let sum = 0;
  tideAt(table, t + run * 0.1, -0.5, from);
  for (let i = 1; i <= 4; i++) {
    tideAt(table, t + run * (0.1 + 0.2 * i), -0.5, to);
    sum += Math.hypot(from.r - to.r, 0.5 * (from.r + to.r) * (from.phi - to.phi));
    from.r = to.r;
    from.phi = to.phi;
  }
  return Math.max(1, sum / Math.max(1e-3, size));
}
