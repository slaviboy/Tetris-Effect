import { Color, Group, Quaternion, Vector3, Vector4, type Node, type Object3D } from 'three/webgpu';
import { dot, exp, float, fract, length, mix, normalize, sin, smoothstep, step, uniform, uniformArray, vec3 } from 'three/tsl';
import { environmentUniforms, frameUniforms, z, zColor, type EnvFrame, type EnvironmentContext } from '@prismfall/sdk';
import { EYE, VIEW_AXIS, direction, type Vec3 } from './celestial';
import type { Atlas } from './atlas';

/**
 * What the layers of Star Atlas have in common within one built world: the slow turning of the sky
 * they are all mounted on, the stars that are ringing, how far the run has gilded the whole, and (once
 * the constellations are built) the atlas itself with its pens and its beasts.
 *
 * Everything overhead is placed in "sky space": the world's own axes, measured from the viewer's eye.
 */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export type V4 = Node<'vec4'>;
/** A node as the type it has (TSL's own typings lose it in longer chains). */
export const cast = <T>(n: unknown): T => n as T;
export const v3 = (v: Vec3 | Vector3): V3 => cast<V3>(Array.isArray(v) ? vec3(...(v as unknown as [number, number, number])) : uniform(v as Vector3));

/** A manifest colour as linear light, once linearised: `#ffffff` is 1. */
export const light = (hex: string, scale = 1): V3 => {
  const c = new Color(hex);
  return cast<V3>(uniform(new Vector3(c.r * scale, c.g * scale, c.b * scale)));
};
export const linearOf = (hex: string): Vec3 => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};

/** What the host leaves of added light at full night (it dims every layer of a world until the run has earned its day). */
const NIGHT_SHARE = 0.72;
/** Undoes that, for what has to look by night exactly as it is given. */
export const againstNight = (day: F): F => cast<F>(float(1).div(mix(NIGHT_SHARE, 1, day)));

/**
 * The light that shows on the screen as this colour. The picture's tone curve takes the least of the
 * three channels off all of them where it is dark, and the stage's contrast takes a little more: that
 * keeps black black, but it also turns every dark blue-grey into navy and swallows the faint lights in
 * front of it. So the sky is given as it should look and worked back to light from there.
 */
export function asSeen(hex: string, contrast = 1.1): Vec3 {
  const c = linearOf(hex);
  const least = Math.min(...c);
  const root = Math.sqrt(least / 6.25);
  const off = root < 0.08 ? root - least : 0.04;
  const back = (v: number): number => (v + off - 0.18) / contrast + 0.18;
  return [back(c[0]), back(c[1]), back(c[2])];
}

/** A random number of a dot's own, from its seed: `k` picks which. */
export const hash = (seed: F, k: number): F => cast<F>(fract(sin(seed.mul(91.7).add(k * 7.13)).mul(43758.5453)));

/** 0 in the middle of the picture, where the board stands, 1 from `outer` degrees off it. `p` is in sky space. */
export function aside(p: V3, inner: number, outer: number): F {
  const c = dot(normalize(p), vec3(...VIEW_AXIS));
  return cast<F>(smoothstep(Math.cos((inner * Math.PI) / 180), Math.cos((outer * Math.PI) / 180), c));
}

/** A place in sky space as the world place the clear front is measured at (the turning of the sky left aside). */
export const inWorld = (p: V3): V3 => cast<V3>(p.add(vec3(...EYE)));

/** Stars that can ring at once. */
export const RINGS = 6;

/**
 * The golds a layer paints with, from the shadow of the metal to a leaf that catches the light (see
 * `gilt`). There is hardly any blue in them: gold is light added to a blue sheet, and what blue it
 * brought along itself would turn it to cream.
 */
export const goldSchema = z
  .object({
    shade: zColor.default('#6a4006'),
    gold: zColor.default('#e4a624'),
    leaf: zColor.default('#ffc850'),
    /** How much brighter than white paper the leaf is where it catches the light. */
    shine: z.number().min(0).default(1.6),
  })
  .prefault({});

export interface Tones {
  readonly shade: V3;
  readonly gold: V3;
  readonly leaf: V3;
}
export const tonesOf = (g: z.infer<typeof goldSchema>): Tones => ({ shade: light(g.shade), gold: light(g.gold), leaf: light(g.leaf, g.shine) });

/**
 * The gilding of a dot by its light: from the dark of old bronze through gold to the pale of a turned
 * leaf. Additive gold turns to lemon and then to white when it is merely made brighter; walking up a
 * ramp of three hues instead is what keeps it warm and deep.
 */
export function gilt(level: F, tones: Tones): V3 {
  // Below the first tone the shade itself goes out, so that an unlit dot adds nothing.
  const low = mix(tones.shade.mul(smoothstep(0, 0.12, level)), tones.gold, smoothstep(0.05, 0.6, level));
  return cast<V3>(mix(low, tones.leaf, smoothstep(0.65, 1.6, level)));
}

export interface Turning {
  /** Direction of the celestial pole: azimuth and elevation, degrees. */
  readonly pole: readonly [number, number];
  /** Degrees the sky swings to either side, and seconds of one whole swing. */
  readonly range: number;
  readonly period: number;
}

/** Angle of the sky (radians) after `clock` seconds: a swing so slow that only the change is seen. */
export const turnedBy = (t: Turning, clock: number): number => ((t.range * Math.PI) / 180) * Math.sin((clock * Math.PI * 2) / Math.max(1, t.period));

const skies = new WeakMap<EnvironmentContext, Sky>();

export class Sky {
  readonly ctx: EnvironmentContext;
  /** Seconds this world has run. */
  clock = 0;
  readonly u = {
    /** 0..1: how much of the sky is gilded (the run's light and its progress, eased). */
    gild: uniform(1),
  };
  /** The turning of the sky undone, as three rows: what is painted on the dome itself turns with the rest. */
  readonly rows = [uniform(new Vector3(1, 0, 0)), uniform(new Vector3(0, 1, 0)), uniform(new Vector3(0, 0, 1))] as const;
  /** Set by the constellations layer. */
  atlas: Atlas | null = null;
  turning: Turning = { pole: [0, 60], range: 0, period: 300 };
  private readonly mounted: Group[] = [];
  private readonly turn = new Quaternion();
  private readonly pole = new Vector3(0, 1, 0);
  private stamp = -1;
  /** Two entries a ring: place and start; strength, and the speed and width of its wave. */
  private readonly ringValues = Array.from({ length: RINGS * 2 }, (_, i) => (i % 2 === 0 ? new Vector4(0, 0, 0, -1000) : new Vector4(0, 1, 1, 0)));
  private readonly ringArray = cast<{ element(i: number): V4 }>(uniformArray(this.ringValues, 'vec4'));
  private nextRing = 0;

  constructor(ctx: EnvironmentContext) {
    this.ctx = ctx;
  }

  /** A group that hangs in the sky and turns with it. */
  mount(...children: Object3D[]): Group {
    const g = new Group();
    g.position.set(...EYE);
    g.quaternion.copy(this.turn);
    if (children.length > 0) g.add(...children);
    this.mounted.push(g);
    return g;
  }

  unmount(g: Group): void {
    const i = this.mounted.indexOf(g);
    if (i >= 0) this.mounted.splice(i, 1);
  }

  setTurning(t: Turning): void {
    this.turning = t;
    this.pole.set(...direction(t.pole[0], t.pole[1])).normalize();
  }

  /** Every layer calls this at the start of its update; the first of a frame does the work. */
  step(frame: EnvFrame): void {
    if (frame.time === this.stamp) return;
    this.stamp = frame.time;
    this.clock += frame.dt;
    this.turn.setFromAxisAngle(this.pole, turnedBy(this.turning, this.clock));
    for (const g of this.mounted) g.quaternion.copy(this.turn);
    this.rows[0].value.set(1, 0, 0).applyQuaternion(this.turn);
    this.rows[1].value.set(0, 1, 0).applyQuaternion(this.turn);
    this.rows[2].value.set(0, 0, 1).applyQuaternion(this.turn);
    this.atlas?.step(frame, this);
  }

  /** A star at `place` rings: its light swells, and a soft wave runs out through the dust around it. */
  ring(place: Vec3, time: number, strength: number, speed: number, width: number): void {
    const a = this.ringValues[this.nextRing * 2] as Vector4;
    const b = this.ringValues[this.nextRing * 2 + 1] as Vector4;
    a.set(place[0], place[1], place[2], time);
    b.set(strength, speed, width, 0);
    this.nextRing = (this.nextRing + 1) % RINGS;
  }

  /** How strongly the ringing stars light something at `p` (sky space): the wave passing, and the star itself. */
  ringing(p: V3): F {
    let sum: F = cast<F>(float(0));
    const now = frameUniforms.time;
    for (let i = 0; i < RINGS; i++) {
      const a = this.ringArray.element(i * 2);
      const b = this.ringArray.element(i * 2 + 1);
      const age = now.sub(a.w);
      const d = length(p.sub(a.xyz));
      const front = age.mul(b.y);
      const off = d.sub(front).div(b.z.add(front.mul(0.22)));
      const wave = exp(off.mul(off).negate()).mul(exp(age.div(-0.9))).mul(0.55);
      // The star swells in a tenth of a second and dies away like a struck glass.
      const near = d.div(b.z.mul(0.45));
      const star = exp(near.mul(near).negate()).mul(smoothstep(0, 0.12, age)).mul(exp(age.div(-1.3)));
      sum = cast<F>(sum.add(wave.add(star).mul(step(0, age)).mul(b.x)));
    }
    return cast<F>(sum.min(2));
  }

  /** A direction of the world as the turning sky sees it. */
  unturned(d: V3): V3 {
    return cast<V3>(vec3(dot(d, this.rows[0]), dot(d, this.rows[1]), dot(d, this.rows[2])));
  }

  /** How gilded the sky is: 0 chalk and starlight .. 1 gold. */
  get gild(): F {
    return cast<F>(this.u.gild);
  }

  get day(): F {
    return cast<F>(environmentUniforms.daylight);
  }
}

/** The sky all layers of one built world share (they are given the same context). */
export function skyOf(ctx: EnvironmentContext): Sky {
  let sky = skies.get(ctx);
  if (!sky) {
    sky = new Sky(ctx);
    skies.set(ctx, sky);
  }
  return sky;
}

/** Eases `current` towards `target` with a time constant of `seconds`. */
export const ease = (current: number, target: number, dt: number, seconds: number): number => current + (target - current) * (1 - Math.exp(-Math.max(0, dt) / Math.max(1e-3, seconds)));
