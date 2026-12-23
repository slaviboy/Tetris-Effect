import { cos, exp, float, floor, mix, pow, sin, smoothstep, vec3 } from 'three/tsl';
import { z } from '@prismfall/sdk';
import { as, smooth, type F, type V3 } from './sheet';

/**
 * What a drop of ink does in still water, as arithmetic.
 *
 * The drop goes in with its own speed and rolls up into a ring, as a smoke ring does: a thin sheet
 * of ink wound round a core that carries it down. The ring takes water in, so it widens and slows;
 * behind it a veil of ink hangs back to the place it entered. Heavier than the water, the ring does
 * not stay round: it bulges into lobes, some heavier than others, which sink ahead of the rest on
 * threads of their own, and each closes into a small ring. All of it is analytic (where a mote of
 * ink is depends only on its age), so it needs no simulation and never jumps.
 *
 * Coordinates: the entry point is the origin, y up, in units of the drop's own size (its ring ends
 * about five of them across); ages in seconds since the drop touched the water, at its own pace.
 * The functions here are the ones the tests follow; `headNode` and `veilNode` are the same lines in
 * TSL, from the same numbers.
 */

const pair = (a: number, b: number) => z.tuple([z.number(), z.number()]).default([a, b]);
export const zVortex = z
  .object({
    /** How deep the ring sinks in the end, and the seconds that takes to 63 %. */
    depth: z.number().positive().default(3.9),
    sinking: z.number().positive().default(4.2),
    /** Radius of the ring at first and at last, and the seconds it widens over. */
    radius: pair(0.28, 2.3),
    widening: z.number().positive().default(5),
    /** Radius of the wound core, and what it gains a second. */
    core: z.number().positive().default(0.24),
    spread: z.number().min(0).default(0.055),
    /** Turns of ink wound round the core (radians), and how fast the core turns at first. */
    winding: z.number().default(6.5),
    spin: z.number().default(3.4),
    /** Lobes, when they begin to bulge and are fully formed (s), how far the heaviest runs ahead (units). */
    lobes: z.number().int().min(2).max(12).default(7),
    bulge: pair(2, 9),
    ahead: z.number().min(0).default(1.5),
    /** When lobes close into rings of their own (s), those rings' radius, how much deeper they get. */
    pinch: pair(5.5, 15),
    small: pair(0.14, 0.62),
    deeper: z.number().min(0).default(1.7),
  })
  .prefault({});
export type Vortex = z.infer<typeof zVortex>;

const TAU = Math.PI * 2;

export const ringDepth = (V: Vortex, age: number): number => V.depth * (1 - Math.exp(-age / V.sinking));
export const ringRadius = (V: Vortex, age: number): number => V.radius[0] + (V.radius[1] - V.radius[0]) * (1 - Math.exp(-age / V.widening));

/** How heavy the lobe is that points `middle` (radians) in a bloom of this `kind`: about 0 .. 1.3, no two alike. */
export const lobeWeight = (middle: number, kind: number): number => 0.62 + 0.4 * Math.sin(middle * 2 + kind) + 0.3 * Math.sin(middle * 3 - kind * 1.7);

type Place = { x: number; y: number; z: number };

/** A mote in the ring: `theta` round the ring, `rho` 0..1 from the core's middle, `psi` its place on the winding. */
export function headAt(V: Vortex, age: number, theta: number, rho: number, psi: number, kind: number, out: Place): Place {
  const a = Math.max(0, age);
  const bulge = smooth(V.bulge[0], V.bulge[1], a);
  const pinch = smooth(V.pinch[0], V.pinch[1], a);
  const turn = (theta * V.lobes) / TAU;
  // Where in its lobe it is, -pi .. pi, and the lobe's own direction.
  const chi = (turn - Math.floor(turn + 0.5)) * TAU;
  const middle = theta - chi / V.lobes;
  const weight = lobeWeight(middle, kind);
  const radius = ringRadius(V, a);
  const depth = ringDepth(V, a);
  const lean = 0.5 + 0.5 * Math.cos(chi);
  // On the ring: gathered towards the lobe, which runs ahead.
  const at = middle + (chi / V.lobes) * (1 - 0.42 * bulge);
  const r1 = radius * (1 + 0.13 * bulge * (lean - 0.5));
  const y1 = -depth - V.ahead * weight * bulge * lean * lean;
  // On the small ring that the lobe closes into.
  const b = V.small[0] + (V.small[1] - V.small[0]) * pinch;
  const cm = Math.cos(middle);
  const sm = Math.sin(middle);
  const rr = radius * 1.04 + b * Math.cos(chi);
  const tt = b * Math.sin(chi);
  const x2 = cm * rr - sm * tt;
  const z2 = sm * rr + cm * tt;
  const y2 = -depth - weight * (V.ahead * bulge + V.deeper * pinch);
  // The core: wound ink, turning, slower as the ring grows.
  const core = (V.core + V.spread * a) * rho * (1 - 0.35 * pinch);
  const wound = psi + V.winding * rho - (V.spin / (0.4 + rho)) * Math.log(1 + a * 1.4);
  const cr = core * Math.cos(wound);
  const cy = core * Math.sin(wound);
  const x1 = Math.cos(at) * r1;
  const z1 = Math.sin(at) * r1;
  out.x = x1 + (x2 - x1) * pinch + Math.cos(at) * cr;
  out.y = y1 + (y2 - y1) * pinch + cy;
  out.z = z1 + (z2 - z1) * pinch + Math.sin(at) * cr;
  return out;
}

/** A mote in the veil that hangs between the entry (`v` 0) and the ring (`v` 1). */
export function veilAt(V: Vortex, age: number, theta: number, v: number, side: number, kind: number, out: Place): Place {
  const a = Math.max(0, age);
  const bulge = smooth(V.bulge[0], V.bulge[1], a);
  const turn = (theta * V.lobes) / TAU;
  const chi = (turn - Math.floor(turn + 0.5)) * TAU;
  const middle = theta - chi / V.lobes;
  const lean = 0.5 + 0.5 * Math.cos(chi);
  // The veil gathers into threads that lead to the lobes.
  const at = middle + (chi / V.lobes) * (1 - 0.8 * bulge * v) + 0.5 * (1 - v) * Math.log(1 + a);
  const mouth = 0.16 + 0.05 * a;
  const r = mouth + (ringRadius(V, a) * 0.98 - mouth) * Math.pow(v, 2.6) + side * (0.04 + 0.025 * a);
  out.x = Math.cos(at) * r;
  out.z = Math.sin(at) * r;
  out.y = -(ringDepth(V, a) + V.ahead * lobeWeight(middle, kind) * bulge * lean * lean * v) * Math.pow(v, 0.8);
  return out;
}

// ------------------------------------------------------------------------------------ in TSL

const depthNode = (V: Vortex, age: F): F => as<F>(float(1).sub(exp(age.div(-V.sinking))).mul(V.depth));
const radiusNode = (V: Vortex, age: F): F => as<F>(float(1).sub(exp(age.div(-V.widening))).mul(V.radius[1] - V.radius[0]).add(V.radius[0]));
const weightNode = (middle: F, kind: F): F => as<F>(sin(middle.mul(2).add(kind)).mul(0.4).add(sin(middle.mul(3).sub(kind.mul(1.7))).mul(0.3)).add(0.62));

/** Twin of `headAt`. */
export function headNode(V: Vortex, age: F, theta: F, rho: F, psi: F, kind: F): V3 {
  const bulge = smoothstep(V.bulge[0], V.bulge[1], age);
  const pinch = smoothstep(V.pinch[0], V.pinch[1], age);
  const turn = theta.mul(V.lobes / TAU);
  const chi = turn.sub(floor(turn.add(0.5))).mul(TAU);
  const middle = theta.sub(chi.div(V.lobes));
  const weight = weightNode(as<F>(middle), kind);
  const radius = radiusNode(V, age);
  const depth = depthNode(V, age);
  const lean = cos(chi).mul(0.5).add(0.5);
  const at = middle.add(chi.div(V.lobes).mul(bulge.mul(-0.42).add(1)));
  const r1 = radius.mul(bulge.mul(0.13).mul(lean.sub(0.5)).add(1));
  const y1 = depth.add(bulge.mul(lean).mul(lean).mul(weight).mul(V.ahead)).negate();
  const b = pinch.mul(V.small[1] - V.small[0]).add(V.small[0]);
  const cm = cos(middle);
  const sm = sin(middle);
  const rr = radius.mul(1.04).add(b.mul(cos(chi)));
  const tt = b.mul(sin(chi));
  const y2 = depth.add(weight.mul(bulge.mul(V.ahead).add(pinch.mul(V.deeper)))).negate();
  const core = age.mul(V.spread).add(V.core).mul(rho).mul(pinch.mul(-0.35).add(1));
  const wound = psi.add(rho.mul(V.winding)).sub(float(V.spin).div(rho.add(0.4)).mul(age.mul(1.4).add(1).log()));
  const out = vec3(cos(at), 0, sin(at));
  const one = vec3(out.x.mul(r1), y1, out.z.mul(r1));
  const two = vec3(cm.mul(rr).sub(sm.mul(tt)), y2, sm.mul(rr).add(cm.mul(tt)));
  return as<V3>(mix(one, two, pinch).add(out.mul(core.mul(cos(wound)))).add(vec3(0, core.mul(sin(wound)), 0)));
}

/** Twin of `veilAt`. */
export function veilNode(V: Vortex, age: F, theta: F, v: F, side: F, kind: F): V3 {
  const bulge = smoothstep(V.bulge[0], V.bulge[1], age);
  const turn = theta.mul(V.lobes / TAU);
  const chi = turn.sub(floor(turn.add(0.5))).mul(TAU);
  const middle = theta.sub(chi.div(V.lobes));
  const lean = cos(chi).mul(0.5).add(0.5);
  const at = middle.add(chi.div(V.lobes).mul(bulge.mul(v).mul(-0.8).add(1))).add(float(1).sub(v).mul(0.5).mul(age.add(1).log()));
  const mouth = age.mul(0.05).add(0.16);
  const r = mouth.add(radiusNode(V, age).mul(0.98).sub(mouth).mul(pow(v, 2.6))).add(side.mul(age.mul(0.025).add(0.04)));
  const y = depthNode(V, age).add(bulge.mul(lean).mul(lean).mul(v).mul(weightNode(as<F>(middle), kind)).mul(V.ahead)).mul(pow(v, 0.8)).negate();
  return as<V3>(vec3(cos(at).mul(r), y, sin(at).mul(r)));
}
