import { Vector2, type Node } from 'three/webgpu';
import { abs, atan, dot, exp, float, length, max, mix, smoothstep, uniform, vec3 } from 'three/tsl';
import { bakedNoise, levelCloud, loadRelief, overTheLand, throughHaze, towards, type EnvFrame, type EnvironmentContext, type GroundField, type HourColors, type Relief } from '@prismfall/sdk';
import { MIST, MOON_UP, SCARF, SUN_UP, along, hours, type HourName } from './hours';
import { EYE, FACTS, LAKE } from './place';

export { EYE, FACTS, LAKE };

/**
 * What all layers of Alpine Horizon share: the hour and its light, the mist, the clouds that draw their
 * shadows over the range, and what a QUAD does to them. Whichever layer updates first in a frame
 * moves it on.
 */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export const f = (n: unknown): F => n as F;
export const v2 = (n: unknown): V2 => n as V2;
export const v3 = (n: unknown): V3 => n as V3;

/** Seconds the light of a QUAD needs from one end of the range to the other. */
export const SWEEP = { seconds: 8.5, from: -66, to: 66, wide: 13 } as const;

const _u1 = (v = 0) => uniform(v);

export interface Valley {
  users: number;
  readonly time: ReturnType<typeof _u1>;
  /** 0 night .. 1 morning. */
  readonly day: ReturnType<typeof _u1>;
  readonly sunUp: ReturnType<typeof _u1>;
  readonly moonUp: ReturnType<typeof _u1>;
  readonly light: HourColors<HourName> & { readonly amount: { readonly mist: ReturnType<typeof _u1>; readonly scarf: ReturnType<typeof _u1> } };
  /** Metres the wind has carried the clouds and the mist. */
  readonly wind: V2 & { value: Vector2 };
  /** How much mist there is for the hour (1 = as it should be). */
  readonly mist: ReturnType<typeof _u1>;
  /** The gap in the clouds a QUAD opens: how bright, and in which direction (degrees). */
  readonly sweep: ReturnType<typeof _u1>;
  readonly sweepAt: ReturnType<typeof _u1>;
  sweepAge: number;
  readonly relief: Promise<Relief>;
  lastTime: number;
  readonly reduced: boolean;
}

const valleys = new WeakMap<GroundField, Valley>();

export function valleyOf(ctx: EnvironmentContext): Valley {
  const known = valleys.get(ctx.ground);
  if (known) {
    known.users++;
    return known;
  }
  const valley: Valley = {
    users: 1,
    time: _u1(),
    day: _u1(1),
    sunUp: _u1(24),
    moonUp: _u1(MOON_UP),
    light: { ...hours(), amount: { mist: _u1(), scarf: _u1() } },
    wind: uniform(new Vector2()) as unknown as Valley['wind'],
    mist: _u1(1),
    sweep: _u1(),
    sweepAt: _u1(SWEEP.from),
    sweepAge: Infinity,
    relief: loadRelief(ctx, FACTS),
    lastTime: -1,
    reduced: ctx.quality.reducedMotion,
  };
  valley.light.set(1);
  valleys.set(ctx.ground, valley);
  return valley;
}

export function releaseValley(ctx: EnvironmentContext): void {
  const valley = valleys.get(ctx.ground);
  if (!valley || --valley.users > 0) return;
  valleys.delete(ctx.ground);
  void valley.relief.then((r) => r.dispose());
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How strong the light of a QUAD is and where, some seconds after it: it comes up at the left, crosses the range and goes out at the right. */
export function sweepAt(age: number): { strength: number; azimuth: number } {
  const t = age / SWEEP.seconds;
  if (!(t > 0 && t < 1)) return { strength: 0, azimuth: SWEEP.from };
  return { strength: smooth(0, 0.1, t) * smooth(1, 0.84, t), azimuth: SWEEP.from + (SWEEP.to - SWEEP.from) * t };
}

export function tick(ctx: EnvironmentContext, valley: Valley, frame: EnvFrame): void {
  if (frame.time === valley.lastTime) return;
  valley.lastTime = frame.time;
  const dt = Math.min(frame.dt, 0.1);
  valley.time.value += dt;
  const day = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
  valley.day.value = day;
  valley.sunUp.value = along(SUN_UP, day);
  valley.light.set(day);
  valley.light.amount.mist.value = along(MIST, day);
  valley.light.amount.scarf.value = along(SCARF, day);
  valley.wind.value.x += dt * 6.5;
  valley.wind.value.y += dt * 2.1;
  valley.sweepAge += dt;
  const { strength, azimuth } = sweepAt(valley.sweepAge);
  valley.sweep.value = strength * ctx.uniforms.worldEvents.value * (valley.reduced ? 0.5 : 1);
  valley.sweepAt.value = azimuth;
}

// ---- The shaders' side

export const sunDir = (v: Valley): V3 => towards(FACTS.sun, f(v.sunUp.max(-2)));
export const moonDir = (v: Valley): V3 => towards(FACTS.moon, f(v.moonUp));

/** The gap a QUAD opens in the clouds, in a direction: 0 .. 1. */
export function gapAt(v: Valley, dir: V3): F {
  const off = f(atan(dir.x, dir.z.negate()).mul(180 / Math.PI).sub(v.sweepAt)).div(SWEEP.wide);
  return f(exp(off.mul(off).negate()).mul(v.sweep));
}

/** What a QUAD makes of the direct light in a direction: the clouds close over the range, and through the one gap in them the light comes down on it. */
export const opened = (v: Valley, dir: V3): F => f(mix(v.sweep.mul(-0.5).add(1), 2.3, gapAt(v, dir)));

/** What the clouds leave of the direct light at a place (metres from the eye): 1 under a gap, less under a cloud. */
export function underClouds(v: Valley, at: V3): F {
  const q = vec3(at.x.add(v.wind.x.mul(1.6)).div(2300), 0.37, at.z.add(v.wind.y.mul(1.6)).div(2300));
  const n = bakedNoise(v3(q)).add(bakedNoise(v3(q.mul(2.9).add(4.4))).mul(0.4));
  return f(mix(float(0.52), 1, smoothstep(0.22, -0.18, n)));
}

const EYE_HIGH = FACTS.eye;
const WATER = FACTS.water!;

/**
 * The air between the eye and a place: haze that makes the far things blue, mist that lies on the
 * lake, and a scarf of it that hangs along the slopes. `p`: metres to it, its height above the sea,
 * and where it is (metres from the eye).
 */
export function inAir(v: Valley, color: V3, p: { readonly seen: F; readonly far: F; readonly high: F; readonly at: V3 }, dir: V3): V3 {
  const c = v.light.color;
  const haze = throughHaze(p, EYE_HIGH, WATER, f(float(0.05)), 1900);
  let out = v3(mix(c.haze, color, haze));
  // The mist drifts over the water in sheets, thicker here and thinner there.
  const q = vec3(p.at.x.add(v.wind.x).div(640), v.time.mul(0.014), p.at.z.add(v.wind.y).div(640));
  const sheets = f(bakedNoise(v3(q)).mul(0.75).add(bakedNoise(v3(q.mul(3.1).add(2.2))).mul(0.4)).add(0.55).max(0.04));
  const low = throughHaze(p, EYE_HIGH, WATER, f(sheets.mul(v.light.amount.mist).mul(v.mist).mul(1.5)), 13);
  const scarf = levelCloud(p, dir, EYE_HIGH, { base: WATER + 215, top: WATER + 300, thick: f(v.light.amount.scarf.mul(v.mist).mul(2.2)), size: 700, gaps: 0.2, drift: v2(v.wind.mul(1.2)), lens: FACTS.lens ?? 1 });
  const lit = v3(c.mist.mul(gapAt(v, dir).mul(0.7).add(1)));
  out = v3(mix(out, lit, low.oneMinus()));
  return v3(mix(out, lit, scarf.mul(0.86)));
}

/** A colour as an eye sees it at this hour: by the moon it sees hardly any. */
export const byMoon = (v: Valley, albedo: V3): V3 => v3(mix(vec3(dot(albedo, vec3(0.25, 0.65, 0.1))), albedo, smoothstep(0.02, 0.5, v.day).mul(0.8).add(0.2)));

/** Until the sun stands this high (degrees) the hills behind the viewer keep it from the near shore and the lake. */
export const NEAR_SUN = 4.2;

/** What stands near: its light, and the air before it. `soft`: how far light reaches round what is not solid (needles, grass); `open`: share of the sky over it. */
export function nearLit(v: Valley, albedo: V3, normal: V3, at: V3, soft: F | number = 0, open: F | number = 1): V3 {
  const c = v.light.color;
  const from = v3(at.sub(vec3(EYE.x, EYE.y, EYE.z)));
  const far = f(length(from));
  const dir = v3(from.div(far));
  const wrap = f(float(0).add(soft));
  const on = (toward: V3): F => f(max(dot(normal, toward).add(wrap).div(wrap.add(1)), 0));
  const gap = opened(v, dir);
  const sun = v3(c.sun.mul(on(sunDir(v))).mul(overTheLand(f(v.sunUp), f(float(NEAR_SUN)))).mul(underClouds(v, from)));
  const moon = v3(c.moon.mul(on(moonDir(v))).mul(overTheLand(f(v.moonUp), f(float(4)))));
  const sky = v3(c.sky.mul(normal.y.mul(0.35).add(0.65)).mul(open).mul(v.sweep.mul(-0.25).add(1)));
  const lit = v3(byMoon(v, albedo).mul(sun.add(moon).mul(gap).add(sky)));
  return inAir(v, lit, { seen: f(float(1)), far, high: f(at.y.sub(LAKE).max(0).add(WATER)), at: from }, dir);
}

/** 0 straight ahead, where the board stands .. 1 at the sides. */
export const sideOf = (dir: V3, from = 8, to = 24): F => f(smoothstep((from * Math.PI) / 180, (to * Math.PI) / 180, abs(atan(dir.x, dir.z.negate()))));
