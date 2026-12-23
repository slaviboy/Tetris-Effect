import type { Node } from 'three/webgpu';
import { cos, exp, float, fract, max, min, pow, sin, sqrt, vec3 } from 'three/tsl';
import { currents, currentsAt } from '@prismfall/sdk';

/**
 * How things move in black water. Every motion here is a closed form of time: nothing is simulated,
 * so ten thousand fish cost the CPU nothing and a world always looks the same at the same moment.
 *
 * Each formula is written once, over an `Algebra`: the shader runs it on nodes (`inShader`), the
 * tests run the very same lines on numbers (`onCpu`).
 */

export type Vec<T> = readonly [T, T, T];

export interface Algebra<T> {
  num(v: number): T;
  add(...v: readonly T[]): T;
  sub(a: T, b: T): T;
  mul(...v: readonly T[]): T;
  div(a: T, b: T): T;
  sin(a: T): T;
  cos(a: T): T;
  sqrt(a: T): T;
  exp(a: T): T;
  pow(a: T, power: number): T;
  max(a: T, b: number): T;
  min(a: T, b: number): T;
  fract(a: T): T;
  /** The shared eddies (SDK `currents`). */
  current(p: Vec<T>, time: T): Vec<T>;
}

export type F = Node<'float'>;
export type V3 = Node<'vec3'>;

export const onCpu: Algebra<number> = {
  num: (v) => v,
  add: (...v) => v.reduce((a, b) => a + b, 0),
  sub: (a, b) => a - b,
  mul: (...v) => v.reduce((a, b) => a * b, 1),
  div: (a, b) => a / b,
  sin: Math.sin,
  cos: Math.cos,
  sqrt: Math.sqrt,
  exp: Math.exp,
  pow: Math.pow,
  max: Math.max,
  min: Math.min,
  fract: (a) => a - Math.floor(a),
  current: (p, time) => {
    const c = currentsAt(p[0], p[1], p[2], time, { x: 0, y: 0, z: 0 });
    return [c.x, c.y, c.z];
  },
};

const f = (n: unknown): F => n as F;
export const inShader: Algebra<F> = {
  num: (v) => f(float(v)),
  add: (...v) => v.reduce((a, b) => f(a.add(b))),
  sub: (a, b) => f(a.sub(b)),
  mul: (...v) => v.reduce((a, b) => f(a.mul(b))),
  div: (a, b) => f(a.div(b)),
  sin: (a) => f(sin(a)),
  cos: (a) => f(cos(a)),
  sqrt: (a) => f(sqrt(a)),
  exp: (a) => f(exp(a)),
  pow: (a, p) => f(pow(a, p)),
  max: (a, b) => f(max(a, b)),
  min: (a, b) => f(min(a, b)),
  fract: (a) => f(fract(a)),
  current: (p, time) => {
    const c = currents(vec3(p[0], p[1], p[2]) as unknown as V3, time);
    return [f(c.x), f(c.y), f(c.z)];
  },
};

/** 0 below `a`, 1 above `b`, smooth between. */
export function ramp<T>(m: Algebra<T>, a: T, b: T, x: T): T {
  const t = m.min(m.max(m.div(m.sub(x, a), m.sub(b, a)), 0), 1);
  return m.mul(t, t, m.sub(m.num(3), m.mul(m.num(2), t)));
}

export const between = <T>(m: Algebra<T>, a: Vec<T>, b: Vec<T>, k: T): Vec<T> => [0, 1, 2].map((i) => m.add(a[i]!, m.mul(m.sub(b[i]!, a[i]!), k))) as unknown as Vec<T>;

/** Half the width and height, in board units, of the water nothing swims through as the player sees it. */
export const WELL = { x: 8, y: 12.6 } as const;

/**
 * The water parts around the well. What would pass behind the board as seen from `eye` (the
 * camera's z) is led around it instead, the way a current parts around a stone: the map moves
 * every point outwards just enough to leave the well's ellipse free and keeps areas as they are, so
 * a river neither thins nor piles up at the edge.
 */
export function aroundWell<T>(m: Algebra<T>, p: Vec<T>, eye: T): Vec<T> {
  // Where it is seen on the plane of the board.
  const near = m.div(eye, m.max(m.sub(eye, p[2]), 1));
  const x = m.div(m.mul(p[0], near), m.num(WELL.x));
  const y = m.div(m.mul(p[1], near), m.num(WELL.y));
  const r2 = m.max(m.add(m.mul(x, x), m.mul(y, y)), 1e-4);
  const k = m.sqrt(m.div(m.add(r2, m.num(1)), r2));
  return [m.mul(p[0], k), m.mul(p[1], k), p[2]];
}

/**
 * How much of its light a dot keeps where the water squeezes past the well (0 at its very edge, 1
 * in open water), so that what is led around it never draws its outline.
 */
export function clearOfWell<T>(m: Algebra<T>, p: Vec<T>, eye: T): T {
  const near = m.div(eye, m.max(m.sub(eye, p[2]), 1));
  const x = m.div(m.mul(p[0], near), m.num(WELL.x));
  const y = m.div(m.mul(p[1], near), m.num(WELL.y));
  return ramp(m, m.num(1), m.num(1.7), m.sqrt(m.add(m.mul(x, x), m.mul(y, y))));
}

/** A river of light: a loop that winds and turns over slowly, never twice the same. */
export interface River<T> {
  readonly center: Vec<T>;
  /** How far it reaches to each side, up and down, and in depth. */
  readonly radius: Vec<T>;
  /** Thickness of the shoal. */
  readonly width: T;
  /** Three numbers that make it a river of its own. */
  readonly phase: Vec<T>;
  /** Radians a second along the loop (negative: the other way). */
  readonly turn: T;
}

/** A fish's place in its river: how far along (radians) and where across, in widths. */
export interface Lane<T> {
  readonly along: T;
  readonly side: T;
  readonly up: T;
}

export function riverPoint<T>(m: Algebra<T>, r: River<T>, lane: Lane<T>, time: T): Vec<T> {
  const n = m.num;
  const a = m.add(lane.along, m.mul(r.turn, time));
  const c = m.cos(a);
  const s = m.sin(a);
  const bend = (times: number, phase: T, pace: number): T => m.sin(m.add(m.mul(n(times), a), phase, m.mul(n(pace), time)));
  const reach = m.add(n(1), m.mul(n(0.17), bend(2, r.phase[0], 0.05)));
  const sink = m.add(m.mul(n(0.66), bend(1, r.phase[1], 0.031)), m.mul(n(0.4), bend(3, r.phase[2], -0.043)));
  const depth = m.add(n(1), m.mul(n(0.2), bend(2, r.phase[1], -0.037)));
  // The shoal narrows and fans out along the way, and turns over like a rope.
  const breadth = m.mul(r.width, m.add(n(1), m.mul(n(0.5), bend(2, r.phase[2], 0.06))));
  const twist = m.add(m.mul(n(2), a), r.phase[0], m.mul(n(0.16), time));
  const ct = m.cos(twist);
  const st = m.sin(twist);
  const across = m.mul(breadth, m.sub(m.mul(lane.side, ct), m.mul(lane.up, st)));
  const over = m.mul(breadth, m.add(m.mul(lane.side, st), m.mul(lane.up, ct)));
  return [
    m.add(r.center[0], m.mul(r.radius[0], c, reach), m.mul(across, c)),
    m.add(r.center[1], m.mul(r.radius[1], sink), over),
    m.add(r.center[2], m.mul(r.radius[2], s, depth), m.mul(across, s)),
  ];
}

/** The ring the rivers wind into around the well: a slow vortex, faster towards its eye. */
export interface Ring<T> {
  readonly center: Vec<T>;
  readonly inner: T;
  readonly outer: T;
  /** Height over width. */
  readonly squash: T;
  readonly depth: T;
  /** Radians a second at the inner edge. */
  readonly turn: T;
}

export function ringPoint<T>(m: Algebra<T>, r: Ring<T>, spot: { readonly angle: T; readonly out: T; readonly deep: T }, time: T): Vec<T> {
  const n = m.num;
  const radius = m.add(r.inner, m.mul(m.sub(r.outer, r.inner), spot.out));
  const a = m.add(spot.angle, m.mul(r.turn, m.div(r.inner, radius), time));
  const bend = (times: number, pace: number, phase: number): T => m.sin(m.add(m.mul(n(times), a), m.mul(n(pace), time), n(phase)));
  const swell = m.add(n(1), m.mul(n(0.08), bend(3, -0.21, 0.4)), m.mul(n(0.05), bend(5, 0.13, 2.1)));
  const reach = m.mul(radius, swell);
  return [
    m.add(r.center[0], m.mul(reach, m.cos(a))),
    m.add(r.center[1], m.mul(reach, r.squash, m.sin(a))),
    m.add(r.center[2], m.mul(r.depth, m.add(spot.deep, m.mul(n(0.24), bend(2, 0.1, 1.2))))),
  ];
}

/** A fish of the bait ball: the sine of its latitude, where it started, its shell (0..1), its turning speed. */
export interface Baitfish<T> {
  readonly lat: T;
  readonly start: T;
  readonly shell: T;
  readonly turn: T;
}

/**
 * The bait ball, about its own centre: shells of fish circling one upright axis, the whole of it
 * leaning, bulging and wrung by the shared currents, so that its outline is never a sphere for long.
 */
export function ballPoint<T>(m: Algebra<T>, radius: T, fish: Baitfish<T>, time: T): Vec<T> {
  const n = m.num;
  const { lat } = fish;
  const flat = m.sqrt(m.max(m.sub(n(1), m.mul(lat, lat)), 1e-4));
  // Bands of fish hurry and lag.
  const a = m.add(fish.start, m.mul(fish.turn, time), m.mul(n(0.32), m.sin(m.add(m.mul(n(0.23), time), m.mul(n(3), lat)))));
  const wave = (times: number, pace: number, lean: number): T => m.sin(m.add(m.mul(n(times), a), m.mul(n(pace), time), m.mul(n(lean), lat)));
  const bulge = m.add(n(1), m.mul(n(0.15), wave(2, 0.31, 2.2)), m.mul(n(0.09), wave(0, -0.47, 5.6)), m.mul(n(0.07), wave(1, -0.23, 1.1)));
  const r = m.mul(radius, fish.shell, bulge);
  const x = m.mul(r, flat, m.cos(a));
  const y = m.mul(r, n(0.84), m.add(lat, m.mul(n(0.16), wave(1, 0.2, 0))));
  const z = m.mul(r, flat, m.sin(a));
  const eddy = m.div(n(1.5), radius);
  const c = m.current([m.mul(x, eddy), m.mul(y, eddy), m.mul(z, eddy)], m.mul(n(1.1), time));
  const pull = m.mul(radius, n(0.17));
  return [m.add(x, m.mul(c[0], pull)), m.add(y, m.mul(c[1], pull)), m.add(z, m.mul(c[2], pull))];
}

/** A hunter: its snout, the way it goes (unit), how wide the shoal opens for it and how long the water behind it stays empty. */
export interface Hunter<T> {
  readonly snout: Vec<T>;
  readonly way: Vec<T>;
  readonly girth: T;
  readonly wake: T;
}

/**
 * The shoal opens: every fish is led out of a hollow that starts ahead of the hunter's snout and
 * closes behind it, by a map that keeps volumes (in the round), so the fish it displaces crowd at
 * the rim as they do. `alarm` (0..1) is how close it came.
 */
export function shyFrom<T>(m: Algebra<T>, p: Vec<T>, h: Hunter<T>): { at: Vec<T>; alarm: T } {
  const dx = m.sub(p[0], h.snout[0]);
  const dy = m.sub(p[1], h.snout[1]);
  const dz = m.sub(p[2], h.snout[2]);
  const behind = m.mul(m.num(-1), m.add(m.mul(dx, h.way[0]), m.mul(dy, h.way[1]), m.mul(dz, h.way[2])));
  // The nearest point of the hollow's axis, 0 at the snout, 1 where it has closed again.
  const s = m.min(m.max(m.div(behind, h.wake), 0), 1);
  const back = m.mul(m.num(-1), s, h.wake);
  const ox = m.sub(dx, m.mul(h.way[0], back));
  const oy = m.sub(dy, m.mul(h.way[1], back));
  const oz = m.sub(dz, m.mul(h.way[2], back));
  const girth = m.mul(h.girth, m.sub(m.num(1), m.mul(s, s)));
  const r = m.sqrt(m.max(m.add(m.mul(ox, ox), m.mul(oy, oy), m.mul(oz, oz)), 1e-3));
  const r3 = m.mul(r, r, r);
  const k = m.pow(m.div(m.add(r3, m.mul(girth, girth, girth)), r3), 1 / 3);
  const out = m.sub(k, m.num(1));
  const calm = m.div(r, m.mul(h.girth, m.num(1.7)));
  return {
    at: [m.add(p[0], m.mul(ox, out)), m.add(p[1], m.mul(oy, out)), m.add(p[2], m.mul(oz, out))],
    alarm: m.mul(m.exp(m.mul(m.num(-1), calm, calm)), m.sub(m.num(1), m.mul(s, s))),
  };
}
