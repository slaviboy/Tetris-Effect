import type { Texture } from 'three/webgpu';
import { abs, dot, exp, float, fract, length, mix, sin, smoothstep, texture, vec2 } from 'three/tsl';
import { f, v2, v3, v4, type Days, type F, type V2, type V3 } from './state';
import { REACH, VIEWS } from './place';

/**
 * What the shaders of Earthlight share: where a look lies in the pictures, how the ground of the Moon throws light back,
 * and the calm behind the board. This level has hours of its own, the same in the menus and in a run: every material
 * here says `ownNight`, and the host leaves it as it is.
 */

const RAD = Math.PI / 180;

/** The calm behind the board: 1 outside, less behind it. */
export function calmNode(days: Days, dir: V3): F {
  const c = days.p.calm;
  const side = f(abs(dir.x).div(length(dir.xz).max(1e-3)));
  const ahead = smoothstep(-0.2, 0.2, dir.z.negate());
  const kept = mix(float(c.night), float(c.day), smoothstep(0.2, 0.7, days.u.hour));
  return f(mix(float(1), mix(kept, 1, smoothstep(Math.sin(c.inner * RAD), Math.sin(c.outer * RAD), side)), ahead));
}

/** Where a direction lies in the picture like a photograph: across and up for a metre straight ahead. */
export function frontSpot(x: F, y: F): V2 {
  const { side, from, to } = VIEWS.ahead;
  return v2(vec2(x.div(side).mul(0.5).add(0.5), float(to).sub(y).div(to - from)));
}
/** The same in the band round the viewer: `turn` 0..1 to the right from straight behind, and up for a metre along the ground. */
export function roundSpot(turn: F, y: F): V2 {
  const { from, to } = VIEWS.around;
  return v2(vec2(turn, float(to).sub(y).div(to - from)));
}

/** What a picture holds at a place, `level` halvings smaller. */
export const plainAt = (map: Texture, spot: V2, level: F | number = 0): V3 => v3(v4(texture(map, spot).level(float(level as number))).rgb);

const LONG = Math.log(REACH[1] / REACH[0]);
/** Metres along the ground to a place of a map. */
export function farAt(map: Texture, spot: V2): F {
  const got = plainAt(map, spot);
  return f(exp(got.x.mul(256 / 257).add(got.y.div(257)).mul(LONG)).mul(REACH[0]));
}

/** A picture of light as light again: it is kept as a square root. */
export const unrooted = <T extends F | V3>(v: T, most: number): T => (v as F).mul(v as F).mul(most) as unknown as T;

/**
 * How bright ground without air over it shows itself: it leans `n`, is lit from `l` and seen from `v`. Dust throws light
 * back the way it came, so a plain under a high sun has no shine and a full Moon looks flat; that is the law of Lommel
 * and Seeliger, with a little more where one has the light behind one.
 */
export function moonShade(n: V3, l: V3, v: V3): F {
  const a = f(dot(n, l).max(0));
  const c = f(dot(n, v).max(0.03));
  const back = f(dot(v, l).max(0));
  return f(a.mul(2).div(a.add(c).max(1e-4)).mul(back.mul(back).mul(0.5).add(0.5)));
}

/** What would be brighter than white keeps its colour: it is held back as a whole from `from` on, and comes no higher than `from` and `over`. */
export function held(c: V3, from = 0.7, over = 0.3): V3 {
  const most = f(c.r.max(c.g).max(c.b).max(1e-4));
  const kept = f(exp(most.sub(from).max(0).div(-over)).oneMinus().mul(over).add(from));
  return v3(c.mul(mix(float(1), kept.div(most), smoothstep(from - 0.02, from + 0.02, most))));
}

/** Grey of a colour, as bright as the eye finds it. */
export const greyOf = (c: V3): F => f(c.r.mul(0.2126).add(c.g.mul(0.7152)).add(c.b.mul(0.0722)));

/** A small number of its own for every place, 0..1. */
export const lotOf = (p: V2): F => f(fract(sin(p.x.mul(127.1).add(p.y.mul(311.7))).mul(43758.5453)));
