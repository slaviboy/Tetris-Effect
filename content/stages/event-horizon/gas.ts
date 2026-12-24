import type { Vector4 } from 'three/webgpu';
import { cos, exp, float, fract, log, max, min, mix, smoothstep, vec3 } from 'three/tsl';
import { LAST_STABLE, type F, type V3, type V4 } from './optics';

/**
 * The gas of the disc: where a grain is, how hot, and what patterns run through it. Plain
 * TypeScript first (tested), the same in TSL beside it (`…Node`), from the same constants.
 *
 * Each grain falls slowly through the disc while it circles. Its radius shrinks by the same share
 * every second, and its angular speed is Kepler's, so the angle it has swept is known in closed
 * form and nothing has to be stepped: `angle = (2/3) * fold * speed(r)` plus where it started.
 * Grains that start side by side at slightly different radii part company on the way in: knots
 * draw out into arcs, arcs into threads, and each grain that is swallowed is born again outside,
 * one at a time, so that the disc winds up for ever and never has to be reset.
 */

/** The orbital clock and the reach of the disc. */
export interface GasSpec {
  /** Seconds of one turn at the last stable orbit. */
  readonly period: number;
  /** Seconds a grain takes from the outer edge to the inner one. */
  readonly fall: number;
  /** Outer edge, Schwarzschild radii. */
  readonly outer: number;
}

const TAU = Math.PI * 2;

/** Angular speed at radius r (radians a second): Kepler's r^(-3/2). */
export function orbitSpeed(r: number, period: number): number {
  return (TAU / period) * Math.pow(r / LAST_STABLE, -1.5);
}

/** The disc's reach in natural logarithms of the radius, and the seconds in which a grain falls by a factor e. */
export function reach(spec: GasSpec): { span: number; fold: number } {
  const span = Math.log(spec.outer / LAST_STABLE);
  return { span, fold: spec.fall / span };
}

/** A grain in the disc: `birth` 0..1 is where in its fall it stands at clock 0, `short` divides the fall (1 = from the outer edge, 2 = from half way in, in logarithms, 4 = from a quarter). */
export interface GrainOrbit {
  readonly birth: number;
  readonly short: number;
  readonly start: number;
}

/** How far through its fall a grain is (0 = just born, 1 = at the inner edge). `phase` is the clock over the full fall, 0..1. */
export function fallen(g: Pick<GrainOrbit, 'birth' | 'short'>, phase: number): number {
  const s = g.birth + g.short * phase;
  return s - Math.floor(s);
}

/** Depth: ln(r / 3), 0 at the inner edge. */
export function depthOf(g: Pick<GrainOrbit, 'birth' | 'short'>, phase: number, spec: GasSpec): number {
  return (reach(spec).span / g.short) * (1 - fallen(g, phase));
}

/** Radius and azimuth of a grain. */
export function orbit(g: GrainOrbit, phase: number, spec: GasSpec): { r: number; phi: number; depth: number } {
  const depth = depthOf(g, phase, spec);
  const r = LAST_STABLE * Math.exp(depth);
  return { r, phi: g.start + (2 / 3) * reach(spec).fold * orbitSpeed(r, spec.period), depth };
}

/**
 * Inside the last stable orbit there is no circling any more. A particle nudged over the edge
 * follows one curve, r = 3 / (1 + 12 / a^2): it leaves the edge in ever wider turns (a from minus
 * infinity) and crosses the horizon at a = -sqrt(6).
 */
export function plungeRadius(a: number): number {
  return LAST_STABLE / (1 + 12 / (a * a));
}
export const PLUNGE = { from: -13, to: -Math.sqrt(6) } as const;

/** What the shader needs of the gas law. */
export interface GasNodes {
  readonly depth: F;
  readonly r: F;
  readonly phi: F;
  /** 0..1 along the fall. */
  readonly fallen: F;
}

export function orbitNode(birth: F, short: F, start: F, phase: F, spec: GasSpec): GasNodes {
  const { span, fold } = reach(spec);
  const s = fract(birth.add(short.mul(phase)));
  const depth = float(1).sub(s).mul(span).div(short);
  const swept = exp(depth.mul(-1.5)).mul((2 / 3) * fold * (TAU / spec.period));
  return {
    depth: depth as unknown as F,
    r: exp(depth).mul(LAST_STABLE) as unknown as F,
    phi: start.add(swept) as unknown as F,
    fallen: s as unknown as F,
  };
}

/** The last stretch: `s` 0..1 from the edge to the horizon, at the inner edge's own pace. */
export function plungeNode(birth: F, short: F, start: F, phase: F): GasNodes {
  const s = fract(birth.add(short.mul(phase)));
  const a = mix(float(PLUNGE.from), float(PLUNGE.to), s);
  const r = float(LAST_STABLE).div(float(12).div(a.mul(a)).add(1));
  return { depth: log(r.div(LAST_STABLE)) as unknown as F, r: r as unknown as F, phi: start.add(a) as unknown as F, fallen: s as unknown as F };
}

// --- What the disc is fed ---------------------------------------------------------------------

const ramp = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How the share of gas in the disc grows as the run feeds it. */
export interface FeedSpec {
  /** Share of the grains alight in the ring at the inner edge of a starving hole. */
  readonly ember: number;
  /** Share left in the dark lanes outside it. */
  readonly lanes: number;
  /** Outer edge of that ring, Schwarzschild radii. */
  readonly emberReach: number;
}

/**
 * The share of grains alight at a depth, for a hole fed by `fed` (0 = starving, 1 = full). The
 * starving hole keeps a thin ring at its edge. New gas comes from outside: its front moves in with
 * `fed`, so for a while a dark lane lies between it and the old ring, and closes.
 */
export function abundance(depth: number, fed: number, span: number, spec: FeedSpec): number {
  const rim = Math.log(spec.emberReach / LAST_STABLE);
  const ring = (1 - ramp(rim * 0.6, rim * 1.45, depth)) * (spec.ember + (1 - spec.ember) * ramp(0.35, 1, fed));
  const front = span * (1.12 - 1.5 * fed);
  const fresh = ramp(front - 0.1, front + 0.3, depth) * ramp(0, 0.12, fed) * (0.55 + 0.45 * fed);
  return Math.max(ring, fresh, spec.lanes);
}

export function abundanceNode(depth: F, fed: F, span: number, spec: FeedSpec): F {
  const rim = Math.log(spec.emberReach / LAST_STABLE);
  const ring = float(1).sub(smoothstep(rim * 0.6, rim * 1.45, depth)).mul(smoothstep(0.35, 1, fed).mul(1 - spec.ember).add(spec.ember));
  const front = fed.mul(-1.5).add(1.12).mul(span);
  const fresh = smoothstep(front.sub(0.1), front.add(0.3), depth).mul(smoothstep(0, 0.12, fed)).mul(fed.mul(0.45).add(0.55));
  return max(max(ring, fresh), spec.lanes) as unknown as F;
}

// --- Heat and colour --------------------------------------------------------------------------

/** Temperature of the light we see: r^(-3/4), times the shift, times how well the hole is fed. 1 = the inner edge of a full disc, unshifted. */
export function temperature(depth: number, g: number, heat: number): number {
  return heat * Math.exp(-0.75 * depth) * g;
}

/** Where the colours of `heatColor` stand on the temperature scale. */
export const HEAT_STOPS = [0.13, 0.25, 0.4, 0.67, 0.78, 0.88, 1.13] as const;

/** The colours of the disc from cold to hot, linear RGB, one for each stop. */
export type HeatColors = readonly (readonly [number, number, number])[];

export function heatColor(t: number, colors: HeatColors): [number, number, number] {
  let out: [number, number, number] = [...(colors[0] as readonly [number, number, number])];
  for (let i = 1; i < HEAT_STOPS.length; i++) {
    const w = ramp(HEAT_STOPS[i - 1] as number, HEAT_STOPS[i] as number, t);
    const c = colors[i] as readonly [number, number, number];
    out = [out[0] + (c[0] - out[0]) * w, out[1] + (c[1] - out[1]) * w, out[2] + (c[2] - out[2]) * w];
  }
  return out;
}

export function heatColorNode(t: F, colors: HeatColors): V3 {
  let out = vec3(...(colors[0] as [number, number, number])) as unknown as V3;
  for (let i = 1; i < HEAT_STOPS.length; i++) {
    out = mix(out, vec3(...(colors[i] as [number, number, number])), smoothstep(HEAT_STOPS[i - 1] as number, HEAT_STOPS[i] as number, t)) as unknown as V3;
  }
  return out;
}

/**
 * The light the disc's left side throws on things, from a starving hole (`fed` 0) to a full one: from
 * the ember's colour through `between` to the day's. The gas itself goes that way (HEAT_STOPS);
 * orange mixed straight into blue would be grey for half of every run.
 */
export function throughNode(night: V3, between: V3, day: V3, fed: F): V3 {
  return mix(mix(night, between, smoothstep(0.2, 0.55, fed)), day, smoothstep(0.55, 0.95, fed)) as unknown as V3;
}

// --- Patterns in the gas ----------------------------------------------------------------------

/** The knots of the disc: a few waves in azimuth and depth. `m` is whole, or the pattern would have a seam. */
const KNOTS = [
  { m: 2, k: 4.6, amp: 0.5, a: 1, b: 0 },
  { m: 3, k: -3.7, amp: 0.42, a: 0, b: 1 },
  { m: 5, k: 8.9, amp: 0.36, a: 1.7, b: 0.6 },
  { m: 8, k: -10.3, amp: 0.3, a: 0.4, b: 2.3 },
  { m: 13, k: 17.1, amp: 0.2, a: 2.9, b: 1.4 },
] as const;

/** One generation of knots: how old it is (seconds), how much it counts, and the two phases that make it its own. */
export interface Generation {
  age: number;
  weight: number;
  a: number;
  b: number;
}

/** A stable random number, 0..1, for a whole number. */
function scatter(n: number, salt: number): number {
  const x = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Knots are carried round with the gas, faster inside than outside, so each turns into a spiral that
 * winds ever tighter. Before it is wound too fine to see, a new generation has taken its place: two
 * overlap at any time, each fading in and out as the other is at its height. When one starts over
 * it weighs nothing, so nothing is seen of it.
 */
export function generation(which: 0 | 1, clock: number, life: number, out: Generation): Generation {
  const s = clock / life + which * 0.5;
  const n = Math.floor(s);
  const at = s - n;
  const w = Math.sin(Math.PI * at);
  out.age = at * life;
  out.weight = w * w;
  out.a = TAU * scatter(n * 2 + which, 1);
  out.b = TAU * scatter(n * 2 + which, 2);
  return out;
}

/** The knots at a place: about -1.3 .. 1.3, zero on average. */
export function knots(depth: number, phi: number, period: number, gens: readonly Generation[]): number {
  let sum = 0;
  const speed = orbitSpeed(LAST_STABLE * Math.exp(depth), period);
  for (const g of gens) {
    const at = phi - speed * g.age;
    let n = 0;
    for (const w of KNOTS) n += w.amp * Math.cos(w.m * at + w.k * depth + w.a * g.a + w.b * g.b);
    sum += n * g.weight;
  }
  return sum;
}

/** `knots` in the shader; each generation comes as (age, weight, a, b). */
export function knotsNode(depth: F, phi: F, speed: F, gens: readonly V4[]): F {
  let sum = float(0) as unknown as F;
  for (const g of gens) {
    const at = phi.sub(speed.mul(g.x));
    let n = float(0) as unknown as F;
    for (const w of KNOTS) n = n.add(cos(at.mul(w.m).add(depth.mul(w.k)).add(g.z.mul(w.a)).add(g.w.mul(w.b))).mul(w.amp)) as unknown as F;
    sum = sum.add(n.mul(g.y)) as unknown as F;
  }
  return sum;
}

/** Writes a generation where the shader reads it. */
export function packGeneration(g: Generation, out: Vector4): void {
  out.set(g.age, g.weight, g.a, g.b);
}

/**
 * Two spiral arms, the density wave of the disc. It turns as one body, so unlike the knots it does
 * not wind up: gas runs through it, crowding and brightening as it passes. 0..1, `tight` is how far
 * the arms wrap.
 */
export function arms(depth: number, phi: number, turned: number, tight: number): number {
  return Math.exp(2.4 * (Math.cos(2 * phi + tight * depth - 2 * turned) - 1));
}

export function armsNode(depth: F, phi: F, turned: F, tight: number): F {
  return exp(cos(phi.mul(2).add(depth.mul(tight)).sub(turned.mul(2))).sub(1).mul(2.4)) as unknown as F;
}

// --- The feeding wave -------------------------------------------------------------------------

/**
 * Where the feeding wave of a clear stands after `t` seconds: it falls from rest far away, so
 * r^(3/2) shrinks evenly and the wave is faster the nearer it gets. It leaves `from` at 0 and
 * reaches the inner edge at `travel`; after that it goes on into the hole.
 */
export function feedFront(t: number, from: number, travel: number): number {
  const a = Math.pow(from, 1.5);
  const rate = (a - Math.pow(LAST_STABLE, 1.5)) / travel;
  return Math.pow(Math.max(0.35, a - rate * t), 2 / 3);
}

/** How a feeding wave lights the gas at radius r when its front stands at `front`: a sharp rise ahead, a slow decay behind. */
export function feedLight(r: number, front: number, width: number): number {
  const d = (r - front) / width;
  return d < 0 ? Math.exp(-d * d * 4) : Math.exp(-d * 0.8);
}

/** `feedLight` in the shader, with the front a little spiral: it arrives sooner on one side (`side`, radians). */
export function feedLightNode(r: F, phi: F, wave: V4, width: F): F {
  const front = wave.x.mul(cos(phi.sub(wave.z)).mul(0.12).add(1));
  const d = r.sub(front).div(width);
  // One side of the front each, so that neither is ever the exponential of a large number.
  const ahead = min(d, 0);
  return exp(ahead.mul(ahead).mul(-4)).mul(exp(max(d, 0).mul(-0.8))).mul(wave.y) as unknown as F;
}

/**
 * An answer that may be given again while the last one is still alive: it rises within about `rise`
 * seconds, dies away over `fall`, adds up to no more than `most`, and never jumps.
 */
export class Answer {
  value = 0;
  private aim = 0;

  constructor(
    private readonly rise: number,
    private readonly fall: number,
    private readonly most = Infinity,
  ) {}

  /** Adds to what is there. */
  give(by: number): void {
    this.aim = Math.min(this.most, this.aim + by);
  }

  /** Raises what is there to this much, if it is less. */
  raise(to: number): void {
    this.aim = Math.max(this.aim, Math.min(this.most, to));
  }

  update(dt: number): number {
    this.value += (this.aim - this.value) * (1 - Math.exp(-dt / this.rise));
    this.aim *= Math.exp(-dt / this.fall);
    return this.value;
  }
}

/** The glow of the stars whose gas reached the disc at the `times`: the strongest counts, so the next one never cuts off what the last one left. */
export function feasting(now: number, times: readonly number[], rise: number, fall: number): number {
  let most = 0;
  for (const at of times) most = Math.max(most, swell(now - at, rise, fall));
  return most;
}

/** An answer that swells over `rise` seconds and dies away over `fall`: 0 before, 1 at its height. */
export function swell(t: number, rise: number, fall: number): number {
  return t <= 0 ? 0 : ramp(0, rise, t) * Math.exp(-Math.max(0, t - rise) / fall);
}
