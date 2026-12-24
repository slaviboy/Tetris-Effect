import type { Node } from 'three/webgpu';
import { abs, acos, atan, cameraPosition, clamp, cos, dot, exp, float, fract, int, length, log, max, mix, mx_noise_float, normalize, positionWorld, pow, sin, smoothstep, step, uniform, vec2, vec3 } from 'three/tsl';
import { environmentUniforms, frameUniforms } from '@prismfall/sdk';
import { CALM, DEG, EYE } from './basin';
import { BOW, PRIMARY, SECONDARY } from './bow';
import { JET, SLOTS } from './eruption';
import { NIGHT } from './hours';
import { HEAT_LIGHT, light, MEANDER, type Stops, type ThermalParams } from './thermal';
import { WAKE } from './wake';

/**
 * The shader's side of the plain functions in thermal.ts, eruption.ts, bow.ts and basin.ts: the same
 * maths from the same constants. Change them there.
 */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export type V4 = Node<'vec4'>;
/** three.js types its nodes more narrowly than its operators return them. */
export const f = (n: unknown): F => n as F;
export const v2 = (n: unknown): V2 => n as V2;
export const v3 = (n: unknown): V3 => n as V3;
export const v4 = (n: unknown): V4 => n as V4;

/** 0 below `a`, 1 above `b` (always a < b: a reversed smoothstep is not defined on every backend). */
export const up = (a: number, b: number, x: F): F => f(smoothstep(a, b, x));
/** 1 below `a`, 0 above `b`. */
export const down = (a: number, b: number, x: F): F => f(smoothstep(a, b, x).oneMinus());

export const element = (array: unknown, index: F | number): V4 => v4((array as { element(i: unknown): unknown }).element(typeof index === 'number' ? int(index) : int(index.add(0.5))));

/** 0 while a board stands in the middle of the picture, 1 where the world is shown alone (`restOf` in hours.ts; shared.ts keeps it). */
export const alone = uniform(0);

/** Mirrors `calm`: how much of its light a place may keep, by its direction from the eye. Without a board, all of it. */
export const calmNode = (p: V3): F => f(mix(up(CALM[0] * DEG, CALM[1] * DEG, f(abs(atan(p.x.sub(EYE.x), float(EYE.z).sub(p.z))))), 1, alone));

const rgb = (hex: string): V3 => v3(vec3(...light(hex)));

/** Mirrors `ramp`. */
export function rampNode(stops: Stops, t: F): V3 {
  let c = rgb((stops[0] as Stops[number])[1]);
  for (let i = 1; i < stops.length; i++) {
    const [t1, hex] = stops[i] as Stops[number];
    c = v3(mix(c, rgb(hex), smoothstep((stops[i - 1] as Stops[number])[0], t1, t)));
  }
  return c;
}

/** Mirrors `heatLight`. */
export const heatNode = (stops: Stops, t: F): V3 => v3(rampNode(stops, t).mul(mix(HEAT_LIGHT.cold, HEAT_LIGHT.hot, clamp(t, 0, 1))));

/** Mirrors `asSeenAt`: a lit surface's colour as it must be for the engine's night to show it as `c`. */
export function asSeen(c: V3): V3 {
  const day = environmentUniforms.daylight;
  const x = v3(c.div(mix(vec3(...NIGHT.tint), vec3(1, 1, 1), day)));
  const want = dot(x, vec3(...NIGHT.luma));
  const kept = (l: F): F => f(mix(exp(l.div(-NIGHT.scale)).mul(NIGHT.dark - NIGHT.floor).add(NIGHT.floor), 1, day));
  let l: F = f(want.div(mix(0.3, 1, day)));
  for (let i = 0; i < NIGHT.steps; i++) l = f(l.add(want.div(kept(l))).mul(0.5));
  const lifted = v3(x.div(kept(l)));
  // A colour too bright for that keeps its hue and stays just below a lamp.
  return v3(lifted.div(max(max(lifted.x, max(lifted.y, lifted.z)).div(NIGHT.lamp), 1)));
}

/** Mirrors `temperatureAt`. */
export function temperatureNode(profile: ThermalParams['profile'], rho: F): F {
  let t: F = float(profile[0]?.[1] ?? 1);
  for (let i = 1; i < profile.length; i++) {
    const [r0, t0] = profile[i - 1] as readonly [number, number];
    const [r1, t1] = profile[i] as readonly [number, number];
    t = f(t.sub(smoothstep(r0, r1, rho).mul(t0 - t1)));
  }
  return t;
}

/** Mirrors `truthAt`. */
export const truthNode = (reveal: ThermalParams['reveal'], t: F, day: F): F => {
  const x = clamp(day.sub(mix(reveal.rim, reveal.heart, clamp(t, 0, 1))).div(reveal.over), 0, 1);
  return f(x.mul(x).mul(float(3).sub(x.mul(2))));
};

/** Mirrors `runnelAngle`. */
export const meanderNode = (angle: F, bend: F, phase: F, rho: F): F => f(angle.add(bend.mul(rho.sub(1)).mul(sin(rho.sub(1).mul(MEANDER).add(phase)))));

/** Mirrors `surgeAt`. */
export function surgeNode(s: F): F {
  const wave = float(1).sub(float(0.5).sub(cos(s.mul((Math.PI * 2) / JET.surge)).mul(0.5)).mul(JET.sink));
  const spurts = float(1).sub(sin(s.mul((Math.PI * 2) / JET.spurt).add(sin(s.mul(1.7)).mul(2.1))).mul(0.5).add(0.5).mul(JET.sputter));
  return f(mix(JET.first, 1, up(0, JET.grow, s)).mul(wave).mul(spurts));
}

/** Mirrors `strengthAt` for one slot (start, length, strength, warning). */
export function strengthNode(slot: V4, t: F): F {
  const s = f(t.sub(slot.x));
  const welling = clamp(s.add(slot.w).div(0.9), 0, 1);
  const simmer = welling
    .mul(welling)
    .mul(float(3).sub(welling.mul(2)))
    .mul(down(0, JET.attack, s))
    .mul(sin(s.mul(5.3)).mul(0.34).add(0.66))
    .mul(JET.simmer)
    .mul(step(1e-3, slot.w));
  const end = clamp(s.sub(slot.y.sub(JET.release)).div(JET.release), 0, 1);
  const column = up(0, JET.attack, s)
    .mul(end.mul(end).mul(float(3).sub(end.mul(2))).oneMinus())
    .mul(surgeNode(s));
  return f(max(simmer, column).mul(slot.z));
}

/** How hard geyser `g` threw at time `t`: the strongest of its slots. */
export function throwNode(slots: unknown, g: F, t: F): F {
  let s: F = float(0);
  for (let i = 0; i < SLOTS; i++) s = f(max(s, strengthNode(element(slots, f(g.mul(SLOTS).add(i))), t)));
  return s;
}

/** Mirrors `rise` and `carry` together: where a droplet is `t` seconds after leaving the vent with velocity `v`. */
export function flightNode(v: V3, wind: V3, g: F, k: F, t: F): V3 {
  const lost = exp(k.mul(t).negate()).oneMinus().div(k);
  const x = wind.x.mul(t).add(v.x.sub(wind.x).mul(lost));
  const z = wind.z.mul(t).add(v.z.sub(wind.z).mul(lost));
  const y = v.y.add(g.div(k)).mul(lost).sub(g.mul(t).div(k));
  return v3(vec3(x, y, z));
}

const band = (angle: F, at: number, soft: number): F => {
  const d = angle.sub(at).div(soft);
  return f(exp(d.mul(d).negate()));
};

/** Mirrors `bowColor`: the colour of a drop at an angle (degrees) from the point opposite the light. */
export function bowNode(angle: F): V3 {
  const violet = band(angle, PRIMARY.violet, BOW.soft);
  const violet2 = band(angle, SECONDARY.violet, BOW.secondSoft);
  return v3(
    vec3(
      band(angle, PRIMARY.red, BOW.soft).add(violet.mul(0.32)).add(band(angle, SECONDARY.red, BOW.secondSoft).add(violet2.mul(0.32)).mul(BOW.second)),
      band(angle, PRIMARY.green, BOW.soft).add(band(angle, SECONDARY.green, BOW.secondSoft).mul(BOW.second)),
      band(angle, PRIMARY.blue, BOW.soft).add(violet.mul(0.75)).add(band(angle, SECONDARY.blue, BOW.secondSoft).add(violet2.mul(0.75)).mul(BOW.second)),
    ),
  );
}

/** Degrees between the line of sight to `p` and the point opposite the light. */
export const bowAngleNode = (p: V3, opposite: V3): F => f(acos(clamp(dot(normalize(p.sub(cameraPosition)), opposite), -1, 1)).mul(1 / DEG));

/**
 * The rings running out from bubbles that burst, at a place on the water: x their light (0..1), y the
 * height they lift the water to (units, about ±1 before scaling). `ripples` holds x, z, start and
 * strength of the last few.
 */
export function rippleNode(ripples: unknown, count: number, p: V3, time: F, speed: number, width: number, life: number): V2 {
  let glow: F = float(0);
  let lift: F = float(0);
  for (let i = 0; i < count; i++) {
    const r = element(ripples, i);
    const age = max(time.sub(r.z), 0);
    const d = length(p.xz.sub(r.xy));
    const front = age.mul(speed);
    const x = d.sub(front).div(width);
    // One crest with two smaller ones behind it, losing height as the ring grows.
    const group = exp(x.mul(x).mul(-0.42)).mul(cos(x.mul(2.4)));
    const fade = exp(age.div(-life)).mul(down(life * 2.2, life * 3, f(age))).mul(r.w).mul(up(0, 0.12, f(age)));
    const reach = float(1).div(d.mul(0.09).add(1));
    glow = f(glow.add(max(group, 0).mul(fade).mul(reach)));
    lift = f(lift.add(group.mul(fade).mul(reach)));
  }
  return v2(vec2(glow.min(1.5), lift.clamp(-1.5, 1.5)));
}

/** Mirrors `wakeAt`, summed over the clears on their way: the warmth they leave at `p`, as much of it as the player's settings let light move. */
export function wakeNode(p: V3): F {
  const u = frameUniforms;
  const way = log(max(length(p.sub(u.waveOrigin)), u.waveShape.x).div(u.waveShape.x)).mul(u.waveShape.y);
  let sum: F = float(0);
  for (const slot of [u.wave0, u.wave1, u.wave2, u.wave3]) {
    const since = u.time.sub(slot.x).sub(way.div(u.waveShape.z));
    const before = since.min(0).div(WAKE.lead);
    const swell = mix(exp(since.max(0).div(-WAKE.after)), exp(before.mul(before).negate()), step(since, 0));
    const past = clamp(way.sub(slot.z.mul(0.75)).div(slot.z.mul(0.35).max(1e-4)), 0, 1);
    const near = past.mul(past).mul(float(3).sub(past.mul(2))).oneMinus();
    sum = f(sum.add(swell.mul(pow(clamp(slot.y, 1e-6, 1), WAKE.lift)).mul(near).mul(step(1e-3, slot.y))));
  }
  return f(sum.min(1.3).mul(u.waveLight));
}

/** While worlds change over, what is solid appears outward from the viewer (opacity, with alphaTest 0.5). */
export const appear = (presence: F): F => {
  const away = length(positionWorld.sub(cameraPosition)).div(1100).add(mx_noise_float(positionWorld.mul(0.045)).mul(0.08)).add(0.02);
  return f(step(away, up(0, 1, presence).mul(1.15)));
};

/** A random number in 0..1 from any number (small, repeatable, the same on both backends). */
export const chance = (n: F): F => f(fract(sin(n.mul(12.9898)).mul(43758.5453)));
