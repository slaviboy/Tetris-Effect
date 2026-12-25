import { Vector2, type Node } from 'three/webgpu';
import { abs, atan, dot, exp, float, length, max, mix, smoothstep, uniform, vec3 } from 'three/tsl';
import { LakeRings, bakedNoise, levelCloud, loadRelief, overTheLand, throughHaze, towards, type EnvFrame, type EnvironmentContext, type GroundField, type HourColors, type Relief } from '@prismfall/sdk';
import { AURORA, MIST, MOON_UP, SCARF, SUN_UP, along, hours, type HourName } from './hours';
import { EYE, FACTS, ICE } from './place';

export { EYE, FACTS, ICE };

/**
 * What all layers of Frozen Kingdom share: the hour and its light, the aurora, the mist, and the light
 * that runs through the ice. Whichever layer updates first in a frame moves it on.
 */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export const f = (n: unknown): F => n as F;
export const v2 = (n: unknown): V2 => n as V2;
export const v3 = (n: unknown): V3 => n as V3;

/** What a QUAD does: seconds the aurora breaks up for, and metres a second its light runs through the ice, from the middle to both sides. */
export const BREAKUP = { seconds: 10, runs: 210, wide: 95 } as const;

const _u1 = (v = 0) => uniform(v);

export interface Gorge {
  users: number;
  readonly time: ReturnType<typeof _u1>;
  /** 0 night .. 1 day. */
  readonly day: ReturnType<typeof _u1>;
  readonly sunUp: ReturnType<typeof _u1>;
  readonly moonUp: ReturnType<typeof _u1>;
  readonly light: HourColors<HourName> & { readonly amount: { readonly mist: ReturnType<typeof _u1>; readonly scarf: ReturnType<typeof _u1> } };
  /** Metres the wind has carried the clouds, the mist and the drifting snow. */
  readonly wind: V2 & { value: Vector2 };
  /** The aurora: how strong it is, how far it has moved, and how much of a break-up it is in. */
  readonly aurora: ReturnType<typeof _u1>;
  readonly auroraTime: ReturnType<typeof _u1>;
  readonly breakup: ReturnType<typeof _u1>;
  /** What the music asks of it: times its light, times its pace. */
  auroraGain: number;
  auroraPace: number;
  /** The light that runs through the ice after a QUAD: how strong, and how many metres it has come. */
  readonly run: ReturnType<typeof _u1>;
  readonly runAt: ReturnType<typeof _u1>;
  quadAge: number;
  /** Light that runs through the cracks from where a block has landed. */
  readonly rings: LakeRings;
  readonly relief: Promise<Relief>;
  lastTime: number;
  readonly reduced: boolean;
}

const gorges = new WeakMap<GroundField, Gorge>();

export function gorgeOf(ctx: EnvironmentContext): Gorge {
  const known = gorges.get(ctx.ground);
  if (known) {
    known.users++;
    return known;
  }
  const gorge: Gorge = {
    users: 1,
    time: _u1(),
    day: _u1(1),
    sunUp: _u1(12),
    moonUp: _u1(MOON_UP),
    light: { ...hours(), amount: { mist: _u1(), scarf: _u1() } },
    wind: uniform(new Vector2()) as unknown as Gorge['wind'],
    aurora: _u1(),
    auroraTime: _u1(40),
    breakup: _u1(),
    auroraGain: 1,
    auroraPace: 1,
    run: _u1(),
    runAt: _u1(),
    quadAge: Infinity,
    rings: new LakeRings(),
    relief: loadRelief(ctx, FACTS),
    lastTime: -1,
    reduced: ctx.quality.reducedMotion,
  };
  gorge.light.set(1);
  gorges.set(ctx.ground, gorge);
  return gorge;
}

export function releaseGorge(ctx: EnvironmentContext): void {
  const gorge = gorges.get(ctx.ground);
  if (!gorge || --gorge.users > 0) return;
  gorges.delete(ctx.ground);
  void gorge.relief.then((r) => r.dispose());
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Some seconds after a QUAD: how far the aurora is broken up (0..1), how strong the light in the ice is and how many metres it has run. */
export function quadAt(age: number): { breakup: number; run: number; at: number } {
  if (!(age >= 0 && age < BREAKUP.seconds)) return { breakup: 0, run: 0, at: 0 };
  return { breakup: smooth(0, 0.7, age) * smooth(BREAKUP.seconds, 4.5, age), run: smooth(0, 0.25, age) * smooth(5.2, 2.2, age), at: age * BREAKUP.runs };
}

export function tick(ctx: EnvironmentContext, g: Gorge, frame: EnvFrame): void {
  if (frame.time === g.lastTime) return;
  g.lastTime = frame.time;
  const dt = Math.min(frame.dt, 0.1);
  g.time.value += dt;
  const day = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
  g.day.value = day;
  g.sunUp.value = along(SUN_UP, day);
  g.light.set(day);
  g.light.amount.mist.value = along(MIST, day);
  g.light.amount.scarf.value = along(SCARF, day);
  g.wind.value.x += dt * 5.2;
  g.wind.value.y += dt * 1.7;
  g.quadAge += dt;
  const quad = quadAt(g.quadAge);
  const events = ctx.uniforms.worldEvents.value * (g.reduced ? 0.5 : 1);
  g.breakup.value = quad.breakup * events;
  g.run.value = quad.run * events;
  g.runAt.value = quad.at;
  g.aurora.value = along(AURORA, day) * g.auroraGain * (1 + g.breakup.value * 0.9);
  // In a break-up the curtains race; for who wants less motion they only brighten.
  g.auroraTime.value += dt * g.auroraPace * (1 + g.breakup.value * (g.reduced ? 0 : 5));
  g.rings.step(dt);
}

// ---- The shaders' side

export const sunDir = (g: Gorge): V3 => towards(FACTS.sun, f(g.sunUp.max(-2)));
export const moonDir = (g: Gorge): V3 => towards(FACTS.moon, f(g.moonUp));

/** What the aurora throws on the ground: green from the sky over the gap. */
export const auroraLight = (g: Gorge): V3 => v3(vec3(0.02, 0.05, 0.04).mul(g.aurora));

/** What thin clouds leave of the direct light at a place (metres from the eye). */
export function underClouds(g: Gorge, at: V3): F {
  const q = vec3(at.x.add(g.wind.x.mul(1.4)).div(2600), 0.61, at.z.add(g.wind.y.mul(1.4)).div(2600));
  const n = bakedNoise(v3(q)).add(bakedNoise(v3(q.mul(2.9).add(4.4))).mul(0.4));
  return f(mix(float(0.66), 1, smoothstep(0.28, -0.12, n)));
}

const EYE_HIGH = FACTS.eye;
const WATER = FACTS.water!;

/**
 * The air between the eye and a place: cold haze that makes far things blue, brighter towards the sun,
 * a thin mist that creeps over the ice, and a scarf of cloud along the walls. `p`: metres to it, its
 * height above the sea, and where it is (metres from the eye).
 */
export function inAir(g: Gorge, color: V3, p: { readonly seen: F; readonly far: F; readonly high: F; readonly at: V3 }, dir: V3): V3 {
  const c = g.light.color;
  const haze = throughHaze(p, EYE_HIGH, WATER, f(float(0.055)), 1500);
  const into = f(dot(dir, sunDir(g)).max(0).pow(6));
  const veil = v3(c.haze.add(c.sun.mul(into.mul(0.22)).mul(smoothstep(-2, 6, g.sunUp))));
  let out = v3(mix(veil, color, haze));
  const q = vec3(p.at.x.add(g.wind.x).div(420), g.time.mul(0.012), p.at.z.add(g.wind.y).div(420));
  const sheets = f(bakedNoise(v3(q)).mul(0.8).add(bakedNoise(v3(q.mul(3.3).add(2.2))).mul(0.45)).add(0.4).max(0.02));
  const low = throughHaze(p, EYE_HIGH, WATER, f(sheets.mul(g.light.amount.mist).mul(1.5)), 7);
  const scarf = levelCloud(p, dir, EYE_HIGH, { base: WATER + 330, top: WATER + 430, thick: f(g.light.amount.scarf.mul(1.9)), size: 620, gaps: 0.24, drift: v2(g.wind.mul(1.2)), lens: FACTS.lens ?? 1 });
  const lit = v3(c.mist.add(auroraLight(g).mul(0.6)).add(c.sun.mul(into.mul(0.3))));
  out = v3(mix(out, lit, low.oneMinus()));
  return v3(mix(out, lit, scarf.mul(0.8)));
}

/** Until the sun stands this high (degrees) the far ridges keep it from the ice. */
export const NEAR_SUN = 6.4;

export interface NearSurface {
  readonly albedo: V3;
  readonly normal: V3;
  /** World place. */
  readonly at: V3;
  /** How far light reaches round what is not solid (snow), 0..1. */
  readonly soft?: F | number;
  /** Share of the sky over it. */
  readonly open?: F | number;
  /** How much of the light from behind comes through it (thin ice), 0..1. */
  readonly thin?: F | number;
}

/** What stands near: its light. */
export function nearLight(g: Gorge, s: NearSurface): V3 {
  const c = g.light.color;
  const from = v3(s.at.sub(vec3(EYE.x, EYE.y, EYE.z)));
  const dir = v3(from.div(length(from)));
  const wrap = f(float(0).add(s.soft ?? 0));
  const on = (toward: V3): F => f(max(dot(s.normal, toward).add(wrap).div(wrap.add(1)), 0));
  const sun = overTheLand(f(g.sunUp), f(float(NEAR_SUN))).mul(underClouds(g, from));
  const direct = v3(c.sun.mul(on(sunDir(g))).mul(sun).add(c.moon.mul(on(moonDir(g)))));
  // The snow throws light back up at everything that stands on it.
  const around = v3(c.sky.mul(s.normal.y.mul(0.3).add(0.7)).add(auroraLight(g).mul(s.normal.y.mul(0.4).add(0.6))).mul(float(0).add(s.open ?? 1)));
  let light = v3(s.albedo.mul(direct.add(around)));
  if (s.thin !== undefined) {
    // Light that has gone through ice is blue; one sees most of it looking towards where it comes from.
    const ahead = (d: V3): F => f(dot(dir, d).mul(0.5).add(0.5).pow(3).mul(0.8).add(0.2));
    const inside = v3(c.sun.mul(ahead(sunDir(g))).mul(sun).add(c.moon.mul(ahead(moonDir(g))).mul(0.8)).add(auroraLight(g).mul(1.4)).add(c.sky.mul(0.5)));
    light = v3(light.add(inside.mul(c.through).mul(s.thin)));
  }
  return light;
}

/** What stands near: its light and the air before it. */
export function nearLit(g: Gorge, s: NearSurface): V3 {
  const from = v3(s.at.sub(vec3(EYE.x, EYE.y, EYE.z)));
  const far = f(length(from));
  return inAir(g, nearLight(g, s), { seen: f(float(1)), far, high: f(s.at.y.sub(ICE).max(0).add(WATER)), at: from }, v3(from.div(far)));
}

/** The light a QUAD sends through the ice, at a place (world x): it runs from behind the board to both sides. */
export function running(g: Gorge, x: F): F {
  const off = f(abs(x).sub(g.runAt).div(BREAKUP.wide));
  // A steep front, and a long glow behind it.
  const body = f(off.greaterThan(0).select(exp(off.mul(off).mul(-9)), exp(off.mul(0.85))));
  return f(body.mul(g.run));
}

/** The light in the cracks from where blocks have landed, at a place on the ice (world x, z). */
export function ringLight(g: Gorge, at: V2): F {
  let sum: F = float(0);
  for (let i = 0; i < g.rings.values.length; i++) {
    const ring = g.rings.node.element(i) as unknown as Node<'vec4'>;
    const age = f(g.rings.time.sub(ring.z).max(0));
    const r = f(length(at.sub(ring.xy)));
    const off = f(r.sub(age.mul(26)).div(age.mul(3.4).add(5)));
    sum = f(sum.add(off.greaterThan(0).select(exp(off.mul(off).mul(-5)), exp(off.mul(1.1))).mul(exp(age.mul(-1.15))).mul(ring.w)));
  }
  return sum;
}

/** 0 straight ahead, where the board stands .. 1 at the sides. */
export const sideOf = (dir: V3, from = 8, to = 24): F => f(smoothstep((from * Math.PI) / 180, (to * Math.PI) / 180, abs(atan(dir.x, dir.z.negate()))));
