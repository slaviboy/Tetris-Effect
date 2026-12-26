import { abs, atan, cameraPosition, clamp, cos, dot, exp, float, int, length, max, mix, normalize, pow, sin, smoothstep, sqrt, texture, vec2, vec3 } from 'three/tsl';
import { bakedNoise, clearFront, clearFrontMotion, frameUniforms } from '@prismfall/sdk';
import { LAMPS, PUFFS, as, type Air, type F, type V2, type V3, type V4 } from './air';

/**
 * The light of this world for the shaders: the sky in a direction, the top of the mist at a place
 * and the light on it, and what the air does to things far away. This world has hours of its own, the
 * same in the menus and in a run: every material here says `ownNight`, and the host leaves it as it is.
 */

const RAD = Math.PI / 180;
export const rgb = (r: number, g: number, b: number): V3 => as<V3>(vec3(r, g, b));

// ---------------------------------------------------------------- the sky

/** The angle of a level direction off the board's axis, as a sine (0 behind the board). */
export const sideOf = (dir: V3): F => as<F>(dir.x.div(length(dir.xz).max(1e-3)));

/** The calm behind the board: 1 outside, less behind it. */
export function calmNode(air: Air, dir: V3): F {
  const c = air.p.calm;
  const ahead = smoothstep(-0.2, 0.2, dir.z.negate());
  const kept = mix(float(c.night), float(c.day), as<F>(air.u.hour));
  return as<F>(mix(float(1), mix(kept, 1, smoothstep(Math.sin(c.inner * RAD), Math.sin(c.outer * RAD), abs(sideOf(dir)))), ahead));
}

/** The light of the bare sky in a direction, without clouds, stars or discs: also what far things fade into. */
export function skyLight(air: Air, dir: V3): V3 {
  const { u } = air;
  const c = u.color;
  const up = as<F>(dir.y.max(0));
  const low = as<F>(smoothstep(0, 0.17, up).oneMinus().pow(1.35).oneMinus());
  const high = smoothstep(0.1, 0.66, up);
  let sky = as<V3>(mix(mix(c.horizon, c.middle, low), c.zenith, high));
  // The bright place where the sun is coming up, wide and low before it, close round it after.
  const off = as<F>(atan(dir.x, dir.z.negate()).sub(air.p.sun.azimuth * RAD));
  const wide = as<F>(mix(float(0.62), float(0.5), as<F>(u.hour)));
  const place = exp(off.div(wide).mul(off.div(wide)).negate()).mul(exp(up.div(-0.11)));
  sky = as<V3>(mix(sky, c.glow, place.mul(0.88)));
  const near = as<F>(max(dot(dir, u.sun), 0));
  sky = as<V3>(sky.add(as<V3>(u.color.key).mul(pow(near, 90).mul(0.55).add(pow(near, 16).mul(0.16)).mul(u.risen))));
  return sky;
}

// ---------------------------------------------------------------- the mist

export interface Top {
  /** Height of the mist's top there. */
  readonly y: F;
  /** Its slope across and along the valley (units a unit). */
  readonly slope: V2;
  /** 0 in a hollow .. 1 on a crest. */
  readonly crest: F;
  /** The fine streaks in it, 0..1, already faded with distance. */
  readonly streaks: F;
}

/** The top of the mist at a place in the plan: relief, swells, the front of a clear, the rings of landings. */
export function mistTop(air: Air, xz: V2, fine: boolean): Top {
  const { u, p } = air;
  const m = p.mist;
  const away = as<F>(length(xz.sub(cameraPosition.xz)));
  const share = [float(1), float(1).div(away.div(m.far[0]).pow(2).add(1)), float(1).div(away.div(m.far[1]).pow(2).add(1))] as const;
  let y = as<F>(float(0));
  let slope = as<V2>(vec2(0, 0));
  let streaks = as<F>(float(0.5));
  const layers = fine ? 3 : 2;
  for (let i = 0; i < layers; i++) {
    const tile = m.tiles[i]!;
    const high = m.height[i]!;
    const scale = vec2(1 / tile, m.rolls / tile);
    const at = as<V2>(xz.sub(u.drift[i as 0 | 1 | 2]).mul(scale).add(vec2(i * 0.371, i * 0.613)));
    const t = as<V4>(texture(air.map, at).level(float(0)));
    const k = as<F>(share[i]!).mul(high);
    y = as<F>(y.add(t.x.mul(k)));
    slope = as<V2>(slope.add(vec2(t.y, t.z).mul(scale).mul(k)));
    if (i > 0) streaks = as<F>(streaks.add(t.w.sub(0.5).mul(as<F>(share[i]!)).mul(i === 1 ? 0.6 : 0.3)));
  }
  const relief = m.height[0] + m.height[1];
  const crest = as<F>(smoothstep(-0.62 * relief, 0.62 * relief, y));
  y = as<F>(y.mul(u.billows));
  slope = as<V2>(slope.mul(u.billows));
  // Long swells from the horizon, bent by the relief so that they are not lines.
  const s = p.swell;
  const wave = (Math.PI * 2) / s.length;
  const phase = as<F>(xz.y.mul(0.92).add(xz.x.mul(0.39)).sub(u.rolled).mul(wave).add(y.mul(0.22)));
  y = as<F>(y.add(sin(phase).mul(s.height)));
  slope = as<V2>(slope.add(vec2(0.39, 0.92).mul(cos(phase).mul(s.height * wave))));
  // The front of a clear runs through it as a swell of its own.
  const place = as<V3>(vec3(xz.x, m.level, xz.y));
  y = as<F>(y.add(clearFrontMotion(place).mul(p.lift.front)));
  for (let i = 0; i < PUFFS; i++) {
    const q = as<V4>(u.puffs.element(int(i)));
    const age = as<F>(frameUniforms.time).sub(q.z);
    const r = length(xz.sub(q.xy));
    const ring = r.sub(age.mul(p.lift.reach * 0.42)).div(5.5);
    const strength = q.w.mul(exp(age.max(0).div(-0.95))).mul(smoothstep(0, 0.25, age)).mul(as<F>(frameUniforms.waveMotion).min(1));
    y = as<F>(y.add(exp(ring.mul(ring).negate()).mul(strength).mul(p.lift.landing)));
  }
  return { y: as<F>(y.add(u.level)), slope, crest, streaks };
}

/** Light of the burners that falls on a place, through their coloured fabric. */
export function lampLight(air: Air, at: V3, facing: V3 | null): V3 {
  const { u } = air;
  let sum = as<V3>(vec3(0, 0, 0));
  for (let i = 0; i < LAMPS; i++) {
    const lamp = as<V4>(u.lamps.element(int(i)));
    const color = as<V4>(u.glow.element(int(i)));
    const to = as<V3>(lamp.xyz.sub(at));
    const d2 = as<F>(dot(to, to));
    // A balloon is a lantern some twenty metres wide: its light falls off softly near by.
    const far = pow(d2.div(color.w.mul(color.w).add(1e-3)).add(1), -1.5);
    const turned = facing ? as<F>(dot(facing, to).div(sqrt(d2).max(1e-3)).mul(0.72).add(0.28).max(0)) : as<F>(float(0.75));
    sum = as<V3>(sum.add(color.xyz.mul(lamp.w.mul(far).mul(turned))));
  }
  return sum;
}

/** The light the mist gives back at a place on its top. `dir` is the way the eye looks at it. */
export function mistLight(air: Air, at: V3, dir: V3, top: Top): V3 {
  const { u } = air;
  const c = u.color;
  const n = as<V3>(normalize(vec3(top.slope.x.negate(), 1, top.slope.y.negate())));
  const key = as<V3>(u.key);
  const facing = as<F>(dot(n, key));
  // Mist has no hard side: the light goes round it.
  const lit = pow(clamp(facing.add(0.3).div(1.3), 0, 1), 1.5);
  const open = as<F>(clamp(top.crest.mul(0.72).add(n.y.sub(0.86).mul(1.6)).add(top.streaks.sub(0.5).mul(0.34)), 0, 1));
  const body = mix(c.shade, c.crest, open);
  // Thin crests let through what stands behind them.
  const ahead = pow(max(dot(dir, key), 0), 7);
  const through = ahead.mul(smoothstep(0.4, 1, top.crest)).mul(0.55);
  const combed = top.streaks.sub(0.5).mul(0.22).add(1);
  let light = as<V3>(body.mul(combed).add(as<V3>(c.key).mul(lit.mul(0.42).add(through))));
  light = as<V3>(light.add(lampLight(air, at, n).mul(top.crest.mul(0.45).add(0.75)).mul(combed)));
  light = as<V3>(light.add(as<V3>(c.crest).mul(clearFront(at)).mul(top.crest.mul(0.5).add(0.25)).mul(0.55)));
  return light;
}

/** How much of a thing at a distance still shows through the air. */
export const clearAir = (air: Air, away: F): F => as<F>(exp(pow(away.div(air.p.haze), 1.35).negate()));

/** What the distance makes of a colour: it goes over into the light of the sky low over the horizon there. */
export function distant(air: Air, color: V3, at: V3): V3 {
  const to = as<V3>(at.sub(cameraPosition));
  const flat = as<V3>(normalize(vec3(to.x, 0, to.z).add(vec3(0, 0, -1e-3))));
  const clear = clearAir(air, as<F>(length(to)));
  const veil = as<V3>(mix(air.u.color.far, skyLight(air, flat), clear.oneMinus().mul(0.8).add(0.2)));
  return as<V3>(mix(veil, color, clear));
}

/** What is left of a solid thing where it stands in the mist: its colour goes over into the mist's own. `soft`: over how many units. */
export function inMist(air: Air, color: V3, at: V3, soft: number): V3 {
  const top = mistTop(air, as<V2>(at.xz), false);
  const time = as<F>(frameUniforms.time);
  const wisps = bakedNoise(vec3(at.x.mul(0.05), at.y.mul(0.09).sub(time.mul(0.04)), at.z.mul(0.05))).mul(soft * 0.7);
  const sunk = smoothstep(top.y.add(soft), top.y.sub(soft * 0.35), at.y.add(wisps));
  const dir = as<V3>(normalize(at.sub(cameraPosition)));
  return as<V3>(mix(color, mistLight(air, as<V3>(vec3(at.x, top.y, at.z)), dir, top), sunk));
}
