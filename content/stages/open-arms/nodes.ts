import { Loop, abs, dot, exp, float, length, max, mix, normalize, pow, smoothstep, vec3 } from 'three/tsl';
import { RINGS, f, v3, v4, type Air, type F, type V3 } from './air';
import { VIEWER } from './place';

/**
 * The light of this world for the shaders: the sky in a direction, what the air makes of things far away, and
 * what the fireworks throw on them. This world has hours of its own, the same in the menus and in a run:
 * every material here says `ownNight`, and the host leaves it as it is.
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

/** The light of the bare sky in a direction, without clouds, stars or fireworks: also what far things fade into. */
export function skyLight(air: Air, dir: V3): V3 {
  const c = air.u.color;
  const up = f(dir.y.max(0));
  const low = f(smoothstep(0, 0.24, up).oneMinus().pow(1.5).oneMinus());
  let sky = v3(mix(mix(c.horizon, c.middle, low), c.zenith, smoothstep(0.1, 0.72, up)));
  // The bright place where the sun is about to come up, left of the picture; the rosy band across from it.
  const towards = f(dot(levelOf(dir), levelOf(v3(air.u.sun))));
  const warm = f(smoothstep(-0.25, 1, towards).mul(exp(up.div(-0.13))));
  sky = v3(mix(sky, c.glow, warm.mul(0.92)));
  const band = f(up.sub(0.085).div(0.075));
  sky = v3(mix(sky, c.belt, exp(band.mul(band).negate()).mul(smoothstep(0.35, -0.8, towards)).mul(0.85)));
  return sky;
}

/** How much of a thing still shows through the air, `metres` away and `high` metres above the sea: low down it is thicker. */
export function clearAir(air: Air, metres: F, high: F): F {
  const thin = air.p.haze.high;
  const eye = VIEWER.high / thin;
  // The mean of the air's thickness between the eye and the thing.
  const lift = f(high.div(thin).sub(eye));
  const steep = f(mix(lift, float(1e-3), smoothstep(2e-3, 1e-3, abs(lift))));
  const mean = f(exp(steep.negate()).oneMinus().div(steep).mul(Math.exp(-eye)));
  return f(exp(metres.div(1000).mul(air.u.thick).mul(mean).negate()));
}

/** What the distance makes of a colour. `clear` is what still shows of it. */
export function distant(air: Air, color: V3, dir: V3, clear: F): V3 {
  const veil = v3(mix(air.u.color.veil, skyLight(air, levelOf(dir)), clear.oneMinus().mul(0.85).add(0.1)));
  return v3(mix(veil, color, clear));
}

/** The light the fireworks throw on a place (metres from the viewer's eye) that faces `n`. */
export function burstLight(air: Air, at: V3, n: V3 | null): V3 {
  const { u } = air;
  const sum = v3(vec3(0, 0, 0).toVar());
  Loop({ start: 0, end: u.burning, type: 'int' } as never, ({ i }) => {
    const burst = v4(u.bursts.element(i));
    const to = v3(burst.xyz.sub(at));
    const far = f(length(to));
    const falls = f(float(1).div(far.div(300).pow(2).add(0.35)));
    const turned = n ? f(dot(n, to.div(far.max(1))).mul(0.8).add(0.2).max(0)) : f(float(0.7));
    (sum as unknown as { addAssign(v: V3): void }).addAssign(v3(v4(u.glow.element(i)).rgb.mul(falls.mul(turned))));
  });
  return sum;
}

/** How much brighter the lamps burn at a place of the streets (its way from the middle, 0..1) while the light of a landing runs through. */
export function ringAt(air: Air, way: F): F {
  let sum = f(float(0));
  for (let i = 0; i < RINGS; i++) {
    const ring = v4(air.u.rings.element(i));
    const off = f(way.sub(ring.x).div(air.p.ring.wide));
    // A steep front and a long tail.
    const shape = f(mix(exp(off.mul(off).mul(-1.4)), exp(off.mul(0.55)), smoothstep(0.05, -0.05, off)));
    sum = f(sum.add(shape.mul(ring.w)));
  }
  return f(sum.min(2.5));
}

/** Grey of a colour, as bright as the eye finds it. */
export const greyOf = (c: V3): F => f(dot(c, vec3(0.2126, 0.7152, 0.0722)));
export const powMax = (v: F, k: number): F => f(pow(max(v, 0), k));
