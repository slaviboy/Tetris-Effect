/**
 * What the country is written in. The shape of the land is needed three times: in the shaders that
 * draw it, on the CPU for the ground under lamps and models, and in the tests. So its formulas are
 * written once, with the few operations that a shader node and a number both have.
 *
 * A TSL float node already has these methods; `num()` gives a plain number the same ones.
 */
export interface Real {
  add(o: Real | number): Real;
  sub(o: Real | number): Real;
  mul(o: Real | number): Real;
  div(o: Real | number): Real;
  min(o: Real | number): Real;
  max(o: Real | number): Real;
  abs(): Real;
  floor(): Real;
  fract(): Real;
  sin(): Real;
  cos(): Real;
  asin(): Real;
  exp(): Real;
  exp2(): Real;
  log2(): Real;
  sqrt(): Real;
}

/** A number with a shader node's methods. */
export class Num implements Real {
  constructor(readonly value: number) {}
  add(o: Real | number): Num {
    return new Num(this.value + valueOf(o));
  }
  sub(o: Real | number): Num {
    return new Num(this.value - valueOf(o));
  }
  mul(o: Real | number): Num {
    return new Num(this.value * valueOf(o));
  }
  div(o: Real | number): Num {
    return new Num(this.value / valueOf(o));
  }
  min(o: Real | number): Num {
    return new Num(Math.min(this.value, valueOf(o)));
  }
  max(o: Real | number): Num {
    return new Num(Math.max(this.value, valueOf(o)));
  }
  abs(): Num {
    return new Num(Math.abs(this.value));
  }
  floor(): Num {
    return new Num(Math.floor(this.value));
  }
  fract(): Num {
    return new Num(this.value - Math.floor(this.value));
  }
  sin(): Num {
    return new Num(Math.sin(this.value));
  }
  cos(): Num {
    return new Num(Math.cos(this.value));
  }
  asin(): Num {
    return new Num(Math.asin(this.value));
  }
  exp(): Num {
    return new Num(Math.exp(this.value));
  }
  exp2(): Num {
    return new Num(Math.pow(2, this.value));
  }
  log2(): Num {
    return new Num(Math.log2(this.value));
  }
  sqrt(): Num {
    return new Num(Math.sqrt(this.value));
  }
}

export const num = (v: number): Num => new Num(v);
export const valueOf = (r: Real | number): number => (typeof r === 'number' ? r : (r as Num).value);

/** 0 at `from`, 1 at `to`, eased at both ends (either may be the larger). */
export function ramp(x: Real, from: Real | number, to: Real | number): Real {
  const span = typeof to === 'number' && typeof from === 'number' ? to - from : typeof to === 'number' ? (from as Real).mul(-1).add(to) : to.sub(from);
  const t = x.sub(from).div(span).max(0).min(1);
  return t.mul(t).mul(t.mul(-2).add(3));
}

/** The way back through `ramp` from 0 to 1: where along it a share `y` (0..1) of its height is reached. */
export const unramp = (y: Real): Real => y.mul(-2).add(1).asin().div(3).sin().mul(-1).add(0.5);

/** `a` at 0, `b` at 1. */
export const blend = (a: Real, b: Real | number, t: Real): Real => t.mul(typeof b === 'number' ? a.mul(-1).add(b) : b.sub(a)).add(a);

/** 1 at 0, falling to 0 at a distance of 1 on either side. */
export const tent = (x: Real): Real => x.abs().mul(-1).add(1).max(0);

/** A stable random number 0..1 for a pair of whole numbers (Hoskins' hash without sine: the same on every GPU). */
export function hash2(x: Real, y: Real): Real {
  const a = x.mul(0.1031).fract();
  const b = y.mul(0.1031).fract();
  const c = a;
  const d = a.mul(b.add(33.33)).add(b.mul(c.add(33.33))).add(c.mul(a.add(33.33)));
  return a.add(d).add(b.add(d)).mul(c.add(d)).fract();
}

// The same few curves for the logic that only ever runs on the CPU.

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
/** Smoothstep between two edges (either may be the larger). */
export function smooth(from: number, to: number, x: number): number {
  const t = clamp01((x - from) / (to - from));
  return t * t * (3 - 2 * t);
}
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** The remainder that is never negative. */
export const mod = (x: number, m: number): number => ((x % m) + m) % m;
/** The share of the way a value covers in `dt` towards its target with a time constant of `tau` seconds. */
export const follow = (dt: number, tau: number): number => 1 - Math.exp(-Math.max(0, dt) / Math.max(1e-3, tau));
