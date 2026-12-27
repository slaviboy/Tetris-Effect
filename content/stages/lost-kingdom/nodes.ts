import type { Texture } from 'three/webgpu';
import { Break, Fn, If, Loop, abs, dot, exp, float, length, max, mix, normalize, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import { bakedNoise } from '@game/sdk';
import { f, v2, v3, v4, type Air, type F, type V2, type V3, type V4 } from './air';
import { DAWN, EYE, EYE_HIGH, FAR, MIRROR, MOST, REACH, SCALE, sideOf } from './place';

/**
 * The light of this world for the shaders: the sky in a direction, with the morning star and the sun in it; the light that
 * falls on stones, leaves and the bed of the pool; what the mist makes of it; and what stands before what. This world has
 * hours of its own, the same in the menus and in a run: every material here says `ownNight`, and the host leaves it as it is.
 */

const RAD = Math.PI / 180;

/** One of the pictures, as `place.ts` describes it. */
export interface View {
  readonly side: number;
  readonly from: number;
  readonly to: number;
  readonly wide: number;
  readonly high: number;
}

/** The calm behind the board: 1 outside, less behind it. */
export function calmNode(air: Air, dir: V3): F {
  const c = air.p.calm;
  const side = f(abs(dir.x).div(length(dir.xz).max(1e-3)));
  const ahead = smoothstep(-0.2, 0.2, dir.z.negate());
  const kept = mix(float(c.night), float(c.day), f(smoothstep(0.4, 0.75, air.u.hour)));
  return f(mix(float(1), mix(kept, 1, smoothstep(Math.sin(c.inner * RAD), Math.sin(c.outer * RAD), side)), ahead));
}

const EAST = [Math.sin(sideOf(DAWN) * RAD), -Math.cos(sideOf(DAWN) * RAD)] as const;

/** The light of the bare sky in a direction: also what far things fade into. Long before the sun is up it is bright where it will be. */
export function skyLight(air: Air, dir: V3): V3 {
  const c = air.u.color;
  const up = f(dir.y.max(0));
  const low = f(smoothstep(0, 0.34, up).oneMinus().pow(1.5).oneMinus());
  const sky = v3(mix(mix(c.horizon, c.middle, low), c.zenith, smoothstep(0.14, 0.8, up)));
  const away = f(dot(normalize(dir.xz.add(vec2(0, -1e-4))), vec2(...EAST)).oneMinus());
  const wide = f(exp(away.mul(-9)).mul(0.72).add(exp(away.mul(-1.6)).mul(0.28)));
  return v3(mix(sky, c.glow, f(wide.mul(exp(up.mul(-4.2))).mul(air.u.amount.glowing)).min(0.94)));
}

/** What shines in the sky by itself: the sun with the light round it, and the morning star. To be laid over `skyLight`. */
export function skyFires(air: Air, dir: V3): V3 {
  const { u } = air;
  // How far a direction is from either, squared; taken from the difference, or the last figures of a cosine would show.
  const off = v3(dir.sub(u.sun));
  const s = f(dot(off, off));
  const risen = f(smoothstep(-0.8, 1.6, u.sunUp));
  const sun = v3(v3(u.color.key).mul(smoothstep((0.7 * RAD) ** 2, (0.95 * RAD) ** 2, s).oneMinus().mul(3.2).add(exp(s.sqrt().div(-1.3 * RAD)).mul(0.9)).add(exp(s.sqrt().div(-6 * RAD)).mul(0.34))).mul(risen));
  const at = v3(dir.sub(u.venus));
  const v = f(dot(at, at));
  const star = f(exp(v.div(-((0.062 * RAD) ** 2))).mul(5).add(exp(v.sqrt().div(-0.16 * RAD)).mul(0.55)).add(exp(v.sqrt().div(-0.9 * RAD)).mul(0.05)));
  return v3(sun.add(vec3(1, 0.96, 0.88).mul(star).mul(u.star)));
}

/** The mist where one looks: towards the place where the sun comes up it is full of light, away from it it keeps the cool of the shade. */
export function mistIn(air: Air, dir: V3): V3 {
  const { color: c, amount } = air.u;
  const away = f(dot(normalize(dir.xz.add(vec2(0, -1e-4))), vec2(...EAST)).oneMinus());
  return v3(mix(c.veil, v3(c.glow).mul(0.62), f(exp(away.mul(-10)).mul(0.62).add(exp(away.mul(-2.4)).mul(0.1)).mul(amount.glowing)).min(0.8)));
}

/** What the distance makes of a colour, `metres` away. */
export function distant(air: Air, color: V3, dir: V3, metres: F): V3 {
  const clear = f(exp(metres.div(air.u.amount.clear).negate()));
  const level = v3(normalize(vec3(dir.x, 0, dir.z).add(vec3(0, 0, -1e-4))));
  return v3(mix(mix(mistIn(air, dir), skyLight(air, level), clear.oneMinus().mul(0.7)), color, clear));
}

/** Where the mist lies in sheets over the pool: metres ahead of the eye. */
const SHEETS = [12, 17.5, 23.6, 33] as const;
/** How much the low mist hides of what is `ahead` metres straight ahead, where one looks (across and up for a metre ahead). */
export function lowMist(air: Air, x: F, y: F, ahead: F): F {
  let left = f(float(1));
  const t = f(air.u.time);
  SHEETS.forEach((z, k) => {
    const [side, high] = [f(x.mul(z)), f(y.mul(z).add(EYE_HIGH))];
    const n = f(bakedNoise(v3(vec3(side.mul(0.17).add(t.mul(0.021 * (k % 2 ? -1 : 1))), high.mul(0.42).sub(t.mul(0.012)), t.mul(0.017).add(k * 3.7)))).add(bakedNoise(v3(vec3(side.mul(0.46).sub(t.mul(0.03)), high.mul(0.95), t.mul(0.04).add(k * 5.1)))).mul(0.5)));
    const thick = f(smoothstep(-0.55, 0.75, n).mul(exp(high.max(0).mul(-0.42))).mul(smoothstep(-0.1, 0.5, high)));
    left = f(left.mul(thick.mul(smoothstep(z - 1, z + 3.5, ahead)).mul(0.34).mul(air.u.amount.mist).oneMinus()));
  });
  return f(left.oneMinus());
}

// ---------------------------------------------------------------- the light on things

/** The numbers of a point of a picture: how much of each light falls on it. */
export interface Lights {
  /** The open sky, the east before the sun, the moon. */
  readonly open: V3;
  /** The sun of the morning, that of the afternoon. */
  readonly sun: V3;
  /** The light of the old rooms. */
  readonly jade: F;
}
/** The light that falls on a point: what comes straight from moon and sun, which water can gather, and all other. */
export function lightOn(air: Air, l: Lights): { readonly straight: V3; readonly other: V3 } {
  const { u } = air;
  const c = u.color;
  const straight = v3(v3(c.moon).mul(l.open.z).add(v3(c.key).mul(l.sun.x.mul(u.morning).add(l.sun.y.mul(u.late)))));
  // Right beside such a light a stone gets no brighter than this: its carving stays to be seen.
  const jade = f(exp(l.jade.mul(u.awake).div(-1.7)).oneMinus().mul(1.7));
  return { straight, other: v3(v3(c.fill).mul(l.open.x).add(v3(c.dawn).mul(l.open.y)).add(v3(u.jade).mul(jade))) };
}
/** A light as a picture keeps it, back into light. */
export const unrooted = (v: V3, most: number): V3 => v3(v.mul(v).mul(most));

/** Bright lines on whatever the light of sun or moon reaches by way of the water, as places on a plane: they run together and apart. 1 on the average. */
export function gathered(q: V2, t: F): F {
  const line = (by: number, speed: number, far: number): F => {
    const at = v2(q.mul(by));
    const bent = f(bakedNoise(v3(vec3(at.x.mul(0.6).add(far), at.y.mul(0.6), t.mul(speed * 0.7)))));
    const n = f(bakedNoise(v3(vec3(at.x.add(bent.mul(0.9)), at.y.add(bent.mul(0.7)).add(far), t.mul(speed)))));
    return f(exp(n.div(0.105).pow(2).negate()));
  };
  return f(line(1.5, 0.34, 2.3).mul(1.5).add(line(2.7, 0.5, 7.9).mul(0.9)).add(0.34));
}

/** Grey of a colour, as bright as the eye finds it. */
export const greyOf = (c: V3): F => f(dot(c, vec3(0.2126, 0.7152, 0.0722)));

/** What would be brighter than white is held back as a whole: it gets bright, but it keeps its colour. */
export function held(color: V3, from = 0.66, room = 0.36): V3 {
  const most = f(max(max(color.r, color.g), color.b).max(1e-4));
  const less = f(exp(most.sub(from).max(0).div(-room * 1.12)).oneMinus().mul(room).add(from));
  return v3(color.mul(mix(float(1), less.div(most), smoothstep(from - 0.02, from + 0.02, most))));
}

// ---------------------------------------------------------------- what stands where

/** One divided by the metres straight ahead, out of the two numbers in which the map keeps them. */
const nearOf = (place: V3): F => f(exp(place.x.mul(256 / 257).add(place.y.div(257)).mul(-Math.log(REACH[1] / REACH[0]))).div(REACH[0]));
const read = (map: Texture, spot: V2): V3 => v3(v4(texture(map, spot).level(float(0))).rgb);

/** Where a place (across and up for a metre straight ahead) lies in a picture. */
export const spotOf = (view: View, x: F, y: F): V2 => v2(vec2(x.div(view.side).mul(0.5).add(0.5), float(view.to).sub(y).div(view.to - view.from)));

/**
 * The picture as it is seen from beside the place it was drawn from: what is near moves against what is far, and
 * hides it. `x` and `y` say where one looks (across and up for a metre straight ahead), `off` how far the eye is
 * from the picture's own (metres). It goes from near (`most` for one over that distance) to far along the line on
 * which the answer must lie, until something is there. `map` says how far things are, with crowns and bushes as solid
 * things. Gives where to look in the picture.
 */
export function shifted(map: Texture, view: View, x: F, y: F, off: V3, steps: number, most: F): V2 {
  const walk = Fn(() => {
    const by = v2(vec2(off.x.add(x.mul(off.z)), off.y.add(y.mul(off.z))));
    const each = f(most.div(steps));
    const near = f(most.toVar());
    const found = v2(vec2(x, y).toVar());
    const before = f(most.toVar());
    const set = (to: unknown, v: unknown): void => (to as { assign(v: unknown): void }).assign(v);
    Loop({ start: 0, end: steps, type: 'int' } as never, () => {
      const at = v2(vec2(x, y).add(by.mul(near)));
      const here = nearOf(read(map, spotOf(view, f(at.x), f(at.y))));
      If(here.greaterThanEqual(near), () => {
        // Between this step and the last one: where the line meets the surface.
        const share = f(before.div(before.add(here.sub(near)).max(1e-6)).clamp(0, 1));
        set(found, vec2(x, y).add(by.mul(near.add(each).sub(each.mul(share)))));
        Break();
      });
      set(before, near.sub(here));
      set(near, near.sub(each));
      set(found, at);
    });
    return found;
  });
  return v2(walk());
}

/** Metres straight ahead at a place of a map, and the map's third number. */
export function placeAt(map: Texture, spot: V2): { readonly ahead: F; readonly third: F } {
  const place = read(map, spot);
  return { ahead: f(float(1).div(nearOf(place))), third: f(place.z) };
}

/** Whether a place (metres from the eye) shows, or something of a picture stands before it: 1 it shows. */
export function shows(map: Texture, view: View, at: V3, give: F | number = 1.5): F {
  const deep = f(at.z.negate().max(1));
  const spot = spotOf(view, f(at.x.div(deep)), f(at.y.div(deep)));
  const there = nearOf(read(map, spot));
  // Compared as one over the distance, so that far away more is forgiven.
  const own = f(float(1).div(deep));
  const slack = f(own.mul(own).mul(give));
  const inside = f(smoothstep(0, 0.004, spot.x).mul(smoothstep(0.996, 1, spot.x).oneMinus()).mul(smoothstep(0, 0.002, spot.y)));
  return f(mix(float(1), smoothstep(own.add(slack.mul(0.5)), own.add(slack.mul(1.5)), there).oneMinus(), inside));
}

/** From the world to metres from the eye, and back. */
export const fromEye = (world: V3): V3 => v3(world.sub(vec3(...EYE)).div(SCALE));
export const toWorld = (at: V3): V3 => v3(at.mul(SCALE).add(vec3(...EYE)));
/** From the site (metres right, up from the water, ahead) to metres from the eye. */
export const seenFrom = (site: V3): V3 => v3(vec3(site.x, site.y.sub(EYE_HIGH), site.z.negate()));

// ---------------------------------------------------------------- whatever moves

/** Whatever moves is drawn twice: as the viewer sees it, and as the pool mirrors it, seen from the eye's own reflection under the water. */
export type Sight = 'air' | 'pool';
/** Where the eye of a sight is (metres of the site). */
export const eyeOf = (sight: Sight): V3 => v3(vec3(0, sight === 'air' ? EYE_HIGH : -EYE_HIGH, 0));
/** Where a place of the site is drawn in the picture of what lives in the pool's mirror, which looks the way `MIRROR` does. For a vertex shader. */
export function inMirror(site: V3): V4 {
  const ahead = f(site.z.max(0.5));
  const spot = spotOf(MIRROR, f(site.x.div(ahead)), f(site.y.add(EYE_HIGH).div(ahead)));
  return v4(vec4(spot.x.mul(2).sub(1), float(1).sub(spot.y.mul(2)), float(1).sub(float(1).div(ahead.add(1))), 1));
}
/** Whether the pool shows a place of the site, or a stone or a bank stands before it there; `give`: metres it may lie behind them. */
export const mirrorShows = (map: Texture, site: V3, give: number): F => shows(map, MIRROR, v3(vec3(site.x, site.y.add(EYE_HIGH), site.z.negate())), give);

/** The pictures that say what light there is. */
export interface LightMaps {
  readonly open: Texture;
  readonly sun: Texture;
  /** The light in the mist, and that of the old rooms. */
  readonly hanging: Texture;
}
/** What light falls on something small that hangs in the air (metres from the eye): that of the stones behind it, without the edges of their shadows. For a vertex shader. */
export function lightThere(air: Air, maps: LightMaps, at: V3): V3 {
  const deep = f(at.z.negate().max(1));
  const spot = spotOf(FAR, f(at.x.div(deep)), f(at.y.div(deep)));
  const taken = (map: Texture, level: number): V3 => v3(v4(texture(map, spot).level(float(level))).rgb);
  const jade = f(taken(maps.hanging, 0).z);
  // What hangs in the air is lighter than the hollow behind it.
  const over = (map: Texture): V3 => v3(max(taken(map, 4), taken(map, 6)));
  const l = lightOn(air, { open: unrooted(over(maps.open), MOST.open), sun: unrooted(over(maps.sun), MOST.sun), jade: f(jade.mul(jade).mul(MOST.own * 0.6)) });
  return v3(l.straight.mul(0.9).add(l.other));
}
