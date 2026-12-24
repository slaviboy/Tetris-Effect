import { Vector4 } from 'three/webgpu';
import { exp, float, log, max, pow, smoothstep } from 'three/tsl';
import { seeded } from '@prismfall/sdk';
import { orbitSpeed } from './gas';
import { LAST_STABLE, type F, type V4 } from './optics';

/**
 * What a landing sends into the disc: a small dense clump of gas that lets go of the outer disc on
 * the side the piece came down, runs with the gas in a falling curve, is drawn out as it goes and
 * ends as an arc in the inner disc, brighter for a moment where it strikes. Left clumps fall down
 * the left panel, right ones climb the right panel, because that is the way the disc turns.
 *
 * Eight can be on their way at once, all in one cloud: every grain belongs to a slot, and a slot is
 * four numbers (seconds since it let go, starting azimuth, flash limit, strength).
 */
export interface ClumpSpec {
  readonly fall: number;
  readonly linger: number;
  readonly from: number;
  readonly to: number;
  /** The disc's turn at its inner edge, seconds: what the clump joins. */
  readonly period: number;
}

export const CLUMP_SLOTS = 8;
/** How far a clump sweeps around the hole on the way in, and how much further its head goes than its tail (radians). */
const SWEEP = 1.3;
const SPREAD = 0.55;
/** Half its length when it lets go (radians), and its half width against its distance from the hole. */
const LONG = 0.026;
const WIDE = 0.018;

const ease = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** The azimuth a clump lets go at, for a landing in `column` (0..10). */
export function clumpStart(column: number): number {
  const side = column < 5 ? 1 : 0;
  const off = Math.min(1, Math.max(0, Math.abs(column - 5) / 5));
  // Far-left, running down; or near-right, running up. A piece at the wall starts a little further round.
  return side ? Math.PI * (0.8 + 0.08 * off) : Math.PI * (-0.18 + 0.08 * off);
}

/** A grain of a clump `age` seconds after it let go. `along` is -1 (tail) .. 1 (head), `across` its place in the clump's width. */
export function clumpAt(age: number, start: number, along: number, across: number, spec: ClumpSpec): { r: number; phi: number; light: number } {
  const q = ease(age / spec.fall);
  const r = (spec.from - (spec.from - spec.to) * Math.pow(q, 1.4)) * (1 + WIDE * across * (1 - 0.35 * q));
  const phi = start + SWEEP * Math.pow(q, 1.5) + (SPREAD * Math.pow(q, 2.3) + LONG) * along + orbitSpeed(spec.to, spec.period) * age;
  const struck = Math.exp(-(((age - spec.fall) / 0.42) ** 2));
  const light = ease(age / 0.5) * (0.75 + 0.25 * q + 0.6 * struck) * (1 - ease((age - spec.fall) / spec.linger));
  return { r, phi, light: age < 0 ? 0 : light };
}

/** `clumpAt` in the shader: `place` is (along, across, own light, soft), `limit` holds the strike back where flashes are limited. */
export function clumpNode(age: F, start: F, place: V4, limit: F, spec: ClumpSpec): { r: F; phi: F; light: F; depth: F; fallen: F } {
  const q = smoothstep(0, 1, age.div(spec.fall));
  const r = float(spec.from)
    .sub(pow(q, 1.4).mul(spec.from - spec.to))
    .mul(place.y.mul(WIDE).mul(float(1).sub(q.mul(0.35))).add(1));
  const phi = start
    .add(pow(q, 1.5).mul(SWEEP))
    .add(pow(q, 2.3).mul(SPREAD).add(LONG).mul(place.x))
    .add(age.mul(orbitSpeed(spec.to, spec.period)));
  const late = age.sub(spec.fall).div(0.42);
  const struck = exp(late.mul(late).negate());
  const light = smoothstep(0, 0.5, age)
    .mul(q.mul(0.25).add(struck.mul(limit).mul(0.6)).add(0.75))
    .mul(float(1).sub(smoothstep(0, 1, age.sub(spec.fall).div(spec.linger))))
    .mul(place.z);
  return { r: r as unknown as F, phi: phi as unknown as F, light: light as unknown as F, depth: log(max(r, 0.1).div(LAST_STABLE)) as unknown as F, fallen: q as unknown as F };
}

export class Clumps {
  readonly slots: Vector4[] = Array.from({ length: CLUMP_SLOTS }, () => new Vector4(-1, 0, 0, 0));
  private latest = 0;

  constructor(readonly spec: ClumpSpec & { readonly calmer: number }) {}

  /** Whether one is on its way. */
  get any(): boolean {
    return this.slots.some((s) => s.x >= 0);
  }

  /** The grains of all the slots: (along, across, own light, soft) and which slot each belongs to. One in ten is large, faint and soft: together they are the glow of its gas. */
  lay(perClump: number, size: number, seed: number): { home: Float32Array; sizes: Float32Array; along: Float32Array; slot: Float32Array } {
    const n = perClump * CLUMP_SLOTS;
    const rand = seeded(seed);
    const home = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const along = new Float32Array(n * 4);
    const slot = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      // Denser towards the head.
      const a = 1 - 2 * rand() ** 1.5;
      const across = (rand() + rand() + rand() - 1.5) * 1.3;
      home[i * 3 + 2] = (rand() + rand() + rand() - 1.5) * 1.6;
      const soft = rand() < 0.1 ? 1 : 0;
      sizes[i] = size * (soft ? 8 + 5 * rand() : 0.6 + 0.8 * rand());
      along.set([a, across, (0.35 + 0.65 * rand()) * (0.65 + 0.35 * a) * (soft ? 0.05 : 1), soft], i * 4);
      slot[i * 4] = i % CLUMP_SLOTS;
    }
    return { home, sizes, along, slot };
  }

  /**
   * A piece came down in `column` after falling `rows`: a free slot takes the new clump, or the one
   * whose clump is all but lost in the disc. When very fast play has all eight on their way, none is
   * taken from the picture: the landing makes the last one stronger.
   */
  drop(column: number, rows: number): void {
    const strength = 0.75 + 0.35 * Math.min(1, rows / 14);
    let at = 0;
    for (let i = 0; i < CLUMP_SLOTS; i++) {
      const age = (this.slots[i] as Vector4).x;
      if (age < 0) {
        at = i;
        break;
      }
      if (age > (this.slots[at] as Vector4).x) at = i;
    }
    const s = this.slots[at] as Vector4;
    if (s.x >= 0 && s.x < this.spec.fall + 0.8 * this.spec.linger) {
      const last = this.slots[this.latest] as Vector4;
      last.w = Math.min(1.5, last.w + 0.3 * strength);
      return;
    }
    this.latest = at;
    s.set(0, clumpStart(column), 0, strength);
  }

  update(dt: number, limit: number): void {
    const end = this.spec.fall + this.spec.linger;
    for (const s of this.slots) {
      if (s.x < 0) continue;
      s.x += dt * (0.6 + 0.4 * this.spec.calmer);
      s.z = limit;
      if (s.x > end) s.set(-1, 0, 0, 0);
    }
  }
}
