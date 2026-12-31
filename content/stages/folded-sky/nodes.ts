import type { Texture } from 'three/webgpu';
import { abs, dot, exp, float, length, mix, normalize, pow, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { f, v2, v3, v4, type Air, type F, type V2, type V3 } from './air';
import { EYE, REACH, VIEWS } from './place';

/**
 * The light of this world for the shaders: the bare sky in a direction, what the air makes of things far away, and where
 * a direction lies in the pictures. This world has hours of its own, the same in the menus and in a run: every material
 * here says `ownNight`, and the host leaves it as it is.
 */

const RAD = Math.PI / 180;

/** The calm behind the board: 1 outside, less behind it. */
export function calmNode(air: Air, dir: V3): F {
  const c = air.p.calm;
  const side = f(abs(dir.x).div(length(dir.xz).max(1e-3)));
  const ahead = smoothstep(-0.2, 0.2, dir.z.negate());
  const kept = mix(float(c.night), float(c.day), f(air.u.hour));
  return f(mix(float(1), mix(kept, 1, smoothstep(Math.sin(c.inner * RAD), Math.sin(c.outer * RAD), side)), ahead));
}

/** The level part of a direction, as long as one. */
export const levelOf = (dir: V3): V3 => v3(normalize(vec3(dir.x, 0, dir.z).add(vec3(0, 0, -1e-4))));

/** 1 towards the sun, 0 away from it, whatever its height. */
export const sunward = (air: Air, dir: V3): F => f(dot(levelOf(dir), levelOf(v3(air.u.sun))).mul(0.5).add(0.5));

/** The light of the bare sky in a direction, without folds, stars or the moon's face: also what far things fade into. */
export function skyLight(air: Air, dir: V3): V3 {
  const c = air.u.color;
  const up = f(dir.y.max(0));
  let sky = v3(mix(c.base, c.low, smoothstep(0, 0.13, up)));
  sky = v3(mix(sky, c.upper, smoothstep(0.06, 0.4, up)));
  sky = v3(mix(sky, c.zenith, smoothstep(0.28, 0.85, up)));
  // The shadow of the earth goes down ahead, and over it stands a rosy band; behind the viewer the horizon burns.
  const towards = sunward(air, dir);
  const band = f(up.sub(0.085).div(0.055));
  sky = v3(mix(sky, c.belt, exp(band.mul(band).negate()).mul(smoothstep(0.3, 0.62, towards).oneMinus()).mul(air.u.amount.rosy).mul(0.85)));
  sky = v3(mix(sky, c.warm, smoothstep(0.45, 1, towards).mul(exp(up.div(-0.17))).mul(0.92)));
  // The moon's light in the thin air round it; the sun's.
  const moon = f(dot(dir, v3(air.u.moon)).max(0));
  sky = v3(sky.add(v3(c.moon).mul(pow(moon, 700).mul(0.34).add(pow(moon, 60).mul(0.1)).add(pow(moon, 9).mul(0.035)))));
  const sun = f(dot(dir, v3(air.u.sun)).max(0));
  return v3(sky.add(v3(c.key).mul(pow(sun, 160).mul(0.12).add(pow(sun, 18).mul(0.035)).mul(smoothstep(-2, 2, air.u.sunHigh)))));
}

/** What the distance makes of a colour, `metres` away. */
export function distant(air: Air, color: V3, dir: V3, metres: F): V3 {
  const clear = f(exp(metres.div(air.u.clear).negate()));
  const veil = v3(mix(air.u.color.veil, skyLight(air, levelOf(dir)), clear.oneMinus().mul(0.7).add(0.1)));
  return v3(mix(veil, color, clear));
}

type Front = 'ahead' | 'below';
type Round = 'around' | 'under';
/** Where a direction lies in a picture like a photograph: across and up for a metre straight ahead. */
export function frontSpot(name: Front, x: F, y: F): V2 {
  const { side, from, to } = VIEWS[name];
  return v2(vec2(x.div(side).mul(0.5).add(0.5), float(to).sub(y).div(to - from)));
}
/** The same in a band round the viewer: `turn` 0..1 to the right from straight behind, and up for a metre along the ground. */
export function roundSpot(name: Round, turn: F, y: F): V2 {
  const { from, to } = VIEWS[name];
  return v2(vec2(turn, float(to).sub(y).div(to - from)));
}

const LONG = Math.log(REACH[1] / REACH[0]);
/** Metres straight ahead (in the bands: along the ground) at a place of a map, and how much of it is leaves. */
export function placeAt(map: Texture, spot: V2): { readonly far: F; readonly soft: F } {
  const got = v3(v4(texture(map, spot).level(float(0))).rgb);
  return { far: f(exp(got.x.mul(256 / 257).add(got.y.div(257)).mul(LONG)).mul(REACH[0])), soft: f(got.z) };
}

/** The same, but of what is nearest round that place: at the edge of a tree before the far hills one point holds a little of both. `point`: one of the picture's. */
export function nearestAt(map: Texture, spot: V2, point: readonly [number, number]): F {
  const [w, h] = [0.8 * point[0], 0.8 * point[1]];
  return [[w, h], [-w, h], [w, -h], [-w, -h]].map(([a, b]) => placeAt(map, v2(spot.add(vec2(a!, b!)))).far).reduce((a, b) => f(a.min(b)));
}

/** A picture of light as light again: it is kept as a square root. */
export const unrooted = (v: V3, most: number): V3 => v3(v.mul(v).mul(most));

/** From the world to metres from the eye. */
export const fromEye = (world: V3): V3 => v3(world.sub(vec3(...EYE)));

/** Grey of a colour, as bright as the eye finds it. */
export const greyOf = (c: V3): F => f(dot(c, vec3(0.2126, 0.7152, 0.0722)));

/** What would be brighter than white keeps its colour: it is held back as a whole from `from` on, and comes no higher than `from` and `over`. */
export function held(c: V3, from = 0.66, over = 0.32): V3 {
  const most = f(c.r.max(c.g).max(c.b).max(1e-4));
  const kept = f(exp(most.sub(from).max(0).div(-over)).oneMinus().mul(over).add(from));
  return v3(c.mul(mix(float(1), kept.div(most), smoothstep(from - 0.02, from + 0.02, most))));
}

/** The light of the hour on something in the open air that looks `n`: `thin` says how much light goes through it. */
export function openLight(air: Air, n: V3, thin: number): V3 {
  const c = air.u.color;
  const reaches = (to: V3): F => {
    const faces = f(dot(n, to));
    return f(faces.max(0).add(faces.negate().max(0).mul(thin)));
  };
  const sky = v3(v3(c.fill).mul(n.y.mul(0.34).add(0.8)));
  const dawn = v3(v3(c.dawn).mul(dot(n, levelOf(v3(air.u.sun))).mul(0.45).add(0.45).max(0.08)));
  const moon = v3(v3(c.moon).mul(reaches(v3(air.u.moon))).mul(smoothstep(-0.5, 2, air.u.moonHigh)));
  const sun = v3(v3(c.key).mul(reaches(v3(air.u.sun))).mul(smoothstep(-1.2, 0.6, air.u.sunHigh)));
  return v3(sky.add(dawn).add(moon).add(sun));
}

/** What a picture holds at a place, `level` halvings smaller. */
export const plainAt = (map: Texture, spot: V2, level: F | number = 0): V3 => v3(v4(texture(map, spot).level(float(level as number))).rgb);
