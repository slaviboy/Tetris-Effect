import type { Texture } from 'three/webgpu';
import { Break, Fn, If, Loop, abs, dot, exp, float, length, max, mix, normalize, smoothstep, sqrt, step, texture, vec2, vec3 } from 'three/tsl';
import { bakedNoise } from '@game/sdk';
import { WAVES, f, v2, v3, v4, type Air, type F, type V2, type V3 } from './air';
import { EYE, REACH, SCALE } from './place';

/**
 * The light of this world for the shaders: the sky in a direction with the moon in it, what the air makes of things far
 * away, the light that runs through the lanterns, and what stands before what. This world has hours of its own, the same
 * in the menus and in a run: every material here says `ownNight`, and the host leaves it as it is.
 */

const RAD = Math.PI / 180;
/** The light of burning wood and oil in the air, and as it lies on things: a little less red, or grass beside a fire would turn yellow. */
export const FLAME = [1, 0.44, 0.13] as const;
export const FIRELIGHT = [1, 0.47, 0.21] as const;
/** How large the moon is drawn (degrees from its middle to its edge): as large as one remembers it, not as it is. */
export const MOON_SIZE = 3.3;

/** One of the two pictures, as `place.ts` describes it. */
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
  const kept = mix(float(c.night), float(c.day), f(air.u.hour));
  return f(mix(float(1), mix(kept, 1, smoothstep(Math.sin(c.inner * RAD), Math.sin(c.outer * RAD), side)), ahead));
}

/** The light of the bare sky in a direction, without moon, clouds or stars: also what far things fade into. */
export function skyLight(air: Air, dir: V3): V3 {
  const c = air.u.color;
  const up = f(dir.y.max(0));
  const low = f(smoothstep(0, 0.34, up).oneMinus().pow(1.5).oneMinus());
  const sky = v3(mix(mix(c.horizon, c.middle, low), c.zenith, smoothstep(0.14, 0.8, up)));
  // Across from the sun, before it comes up, a rosy band lies over the shadow of the earth; both sink as it climbs.
  const over = f(smoothstep(-9, 4, air.u.amount.sun).mul(-0.1).add(0.17));
  const band = f(up.sub(over).div(0.072));
  return v3(mix(sky, c.belt, exp(band.mul(band).negate()).mul(0.85)));
}

/** The moon in the sky: how much of a direction is its face, the light of that, and the light in the air round it. */
export function moonIn(air: Air, photo: Texture, dir: V3): { readonly disc: F; readonly face: V3; readonly halo: V3 } {
  const { u } = air;
  const flat = v2(vec2(dot(dir, u.moonRight), dot(dir, u.moonNorth)).div(Math.sin(MOON_SIZE * RAD)));
  const face = v4(texture(photo, flat.mul(0.5).add(0.5)));
  const beside = f(max(dot(dir, u.moonward), 0));
  const there = f(smoothstep(0.972, 1, sqrt(dot(flat, flat))).oneMinus().mul(step(0.5, beside)).mul(face.a).mul(smoothstep(0, 0.12, u.amount.halo)));
  // As the eye sees it, not as a camera does: its seas stand out, and all of it shines.
  const bright = f(greyOf(v3(face.rgb)).max(1e-4).pow(0.72).mul(1.62).add(0.1));
  // Its highlands are as yellow as the hour has them, its seas keep some of the blue of the night.
  const shown = v3(mix(v3(u.color.face).mul(0.5).add(vec3(0.3, 0.33, 0.42)), u.color.face, smoothstep(0.4, 0.95, bright)).mul(bright));
  const off = f(beside.oneMinus());
  const halo = v3(v3(u.color.moon).mul(exp(off.mul(-520)).mul(0.34).add(exp(off.mul(-95)).mul(0.17)).add(exp(off.mul(-14)).mul(0.1))).mul(u.amount.halo));
  return { disc: there, face: shown, halo };
}

/** What the distance makes of a colour, `metres` away. */
export function distant(air: Air, color: V3, dir: V3, metres: F): V3 {
  const clear = f(exp(metres.div(air.u.clear).negate()));
  const level = v3(normalize(vec3(dir.x, 0, dir.z).add(vec3(0, 0, -1e-4))));
  return v3(mix(mix(air.u.color.veil, skyLight(air, level), clear.oneMinus().mul(0.7).add(0.1)), color, clear));
}

/** The light that runs through the garden, where it is so many metres away. */
export function waveAt(air: Air, metres: F): F {
  let sum = f(float(0));
  for (let i = 0; i < WAVES; i++) {
    const w = v4(air.u.waves.element(i));
    const off = f(metres.sub(w.x).div(air.p.wave.wide));
    // A soft front, and a long tail behind it.
    const shape = f(mix(exp(off.mul(off).mul(-1.6)), exp(off.mul(0.6)), smoothstep(-0.15, 0.15, off).oneMinus()));
    sum = f(sum.add(shape.mul(w.y)));
  }
  return f(sum.min(1.6));
}

/** How a lantern's light lives, each by itself: `at` in metres from the eye. */
export function lanternAt(air: Air, at: V3): F {
  const t = f(air.u.time);
  const own = v3(at.div(vec3(8, 7, 8)));
  return f(bakedNoise(v3(own.add(vec3(0, t.mul(0.55), t.mul(0.31))))).mul(0.2).add(bakedNoise(v3(own.mul(1.7).add(vec3(t.mul(1.3), 3, 0)))).mul(0.09)).add(1));
}

// ---------------------------------------------------------------- what stands where

/** One divided by the metres straight ahead, out of the two numbers in which the map keeps them. */
const nearOf = (place: V3): F => f(exp(place.x.mul(256 / 257).add(place.y.div(257)).mul(-Math.log(REACH[1] / REACH[0]))).div(REACH[0]));
const read = (map: Texture, spot: V2, level: F | number = 0): V3 => v3(v4(texture(map, spot).level(float(level as number))).rgb);

/** Where a place (across and up for a metre straight ahead) lies in a picture. */
export const spotOf = (view: View, x: F, y: F): V2 => v2(vec2(x.div(view.side).mul(0.5).add(0.5), float(view.to).sub(y).div(view.to - view.from)));

/**
 * The picture as it is seen from beside the place it was drawn from: what is near moves against what is far, and
 * hides it. `x` and `y` say where one looks (across and up for a metre straight ahead), `off` how far the eye is
 * from the picture's own (metres). It goes from near (`most` for one over that distance) to far along the line on
 * which the answer must lie, until something is there. `map` says how far things are, with crowns and bushes as solid
 * things: between a leaf and the sky behind it, one point beside the other, the search would tear them to stripes.
 * Gives where to look in the picture.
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

/** Metres straight ahead at a place of a map, and how much of it is leaves, blossom and grass. */
export function placeAt(map: Texture, spot: V2): { readonly ahead: F; readonly soft: F } {
  const place = read(map, spot);
  return { ahead: f(float(1).div(nearOf(place))), soft: f(place.z) };
}

/** From the world to metres from the eye, and back. */
export const fromEye = (world: V3): V3 => v3(world.sub(vec3(...EYE)).div(SCALE));
export const toWorld = (at: V3): V3 => v3(at.mul(SCALE).add(vec3(...EYE)));

/** Grey of a colour, as bright as the eye finds it. */
export const greyOf = (c: V3): F => f(dot(c, vec3(0.2126, 0.7152, 0.0722)));

/** What would be brighter than white is held back as a whole: it gets bright, but it keeps its colour. */
export function held(color: V3, from = 0.64, room = 0.34): V3 {
  const most = f(max(max(color.r, color.g), color.b).max(1e-4));
  const less = f(exp(most.sub(from).max(0).div(-room * 1.12)).oneMinus().mul(room).add(from));
  return v3(color.mul(mix(float(1), less.div(most), smoothstep(from - 0.02, from + 0.02, most))));
}
