import { abs, dot, exp, float, fract, length, max, mix, normalize, sin, smoothstep, step, texture, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, unrooted } from '@game/sdk';
import { f, v2, v3, v4, type Air, type F, type Misty, type V2, type V3 } from './air';
import { AIR, BURNS, GLOW, MOST, direction } from './place';

/**
 * The light of this world for the shaders: what the sky sends out of a direction, what the air makes of things far away,
 * the light that hangs in it, and the film that sees it all. Everything is light as it is until `filmed`: fire, sun and dusk
 * keep their true distance from each other, and what is too bright turns white softly. This world has a day of its own:
 * every material here says `ownNight`, and the host leaves it as it is.
 */

const RAD = Math.PI / 180;
/** The light of a burning house on what stands round it. */
export const FLAMES = [1.5, 0.6, 0.16] as const;
/** The contrast of the manifest's grade, which `filmed` takes back. */
const CONTRAST = 1.05;
/** How much light the film gets. */
const GAIN = 1;

function film(light: V3): V3 {
  const x = v3(light.max(0).mul(GAIN));
  const shown = v3(x.mul(x.mul(2.51).add(0.03)).div(x.mul(x.mul(2.43).add(0.59)).add(0.14)).min(1));
  // The host's own tone curve holds back what is brighter than three quarters: here the film has done that already.
  const most = f(max(max(shown.r, shown.g), shown.b).max(1e-4));
  const before = f(float(0.0576).div(float(1.0001).sub(most.min(0.985))).add(0.52));
  return v3(shown.mul(mix(float(1), before.div(most), step(0.76, most))));
}
/** Light as it is, as the screen shows it. */
export const filmed = (light: V3): V3 => asShown(film(light), CONTRAST);
/** The same for what is added to the picture behind it: no light adds nothing. */
export const shone = (light: V3): V3 => v3(film(light).div(CONTRAST));

/** A little chance in the last bit: light this even would show its steps. */
export const grainOf = (at: V2): F => f(fract(sin(dot(at, vec2(12.9898, 78.233)).mul(913)).mul(43758.5453)).sub(0.5).mul(0.0024));

/** The calm behind the board: 1 outside, less behind it. */
export function calmNode(air: Air, dir: V3): F {
  const c = air.p.calm;
  const side = f(abs(dir.x).div(length(dir.xz).max(1e-3)));
  const ahead = smoothstep(-0.2, 0.2, dir.z.negate());
  return f(mix(float(1), mix(float(c.kept), 1, smoothstep(Math.sin(c.inner * RAD), Math.sin(c.outer * RAD), side)), ahead));
}

/** A direction along the ground. */
const levelOf = (dir: V3): V3 => v3(normalize(vec3(dir.x, 0.02, dir.z.add(1e-4))));

/**
 * The light of the open sky in a direction, without the sun's face and the clouds: also what far things fade into. Between
 * the viewer and a far tower hangs only a part of the air that glares round the sun and a bomb: `glare` says how much, and
 * the tower stands dark before it.
 */
export function skyLight(air: Air, dir: V3, glare = 1): V3 {
  const { u } = air;
  const c = u.color;
  const up = f(dir.y.max(0));
  let sky = v3(mix(c.horizon, c.zenith, smoothstep(0, 0.66, up).oneMinus().pow(2.6).oneMinus()));
  // Away from the sun the smoke has no colour of its own: it is grey, and cooler (less so under the black clouds).
  const turned = f(smoothstep(0.35, 1, dot(levelOf(dir), levelOf(v3(u.sun)))).oneMinus().mul(f(u.amount.storm).mul(-0.6).add(1)));
  sky = v3(sky.mul(mix(vec3(1), vec3(0.56, 0.74, 1), turned)));
  // Over the fires beyond the horizon it glows.
  const [gx, , gz] = direction(GLOW, 0);
  const beside = f(dot(levelOf(dir), vec3(gx, 0, gz)).oneMinus().max(0));
  sky = v3(sky.add(v3(c.glow).mul(exp(beside.mul(-7).sub(up.mul(11))).mul(0.42))));
  // The sun in its smoke lights the air round it, and so does a bomb.
  const off = f(dot(dir, u.sun).oneMinus().max(0));
  sky = v3(sky.add(v3(c.sun).mul(vec3(1, 0.62, 0.45).mul(exp(off.mul(-900)).mul(0.2 * glare)).add(exp(off.mul(-80)).mul(0.065 * glare)).add(exp(off.mul(-9)).mul(0.03))).mul(u.face)));
  for (const k of [0, 1] as const) {
    const away = farFrom(air, k, dir);
    sky = v3(sky.add(blazeOf(air, k).mul(exp(away.mul(-90)).mul(0.04 * glare).add(exp(away.mul(-16)).mul(0.0062 * (0.4 + 0.6 * glare))))));
  }
  return sky;
}

/** What the clouds send down out of a direction, roughly, in streaks as they lie: enough for water, which mirrors nothing sharply. */
export function cloudsOver(air: Air, dir: V3): V3 {
  const { u } = air;
  const c = u.color;
  const up = f(dir.y.max(0.05));
  const [x, y, t] = [f(dir.x.div(up)), f(dir.z.div(up)), f(u.time)];
  const streaks = f(bakedNoise(v3(vec3(x.mul(0.42).add(t.mul(0.012)), y.mul(0.2), t.mul(0.007)))).mul(0.75).add(bakedNoise(v3(vec3(x.mul(1.2).add(t.mul(0.03)), y.mul(0.55), 4))).mul(0.4)).add(0.42).clamp(0, 1.3));
  const evening = f(u.shares.z.mul(0.06).add(u.shares.w.mul(0.5)));
  const under = v3(v3(c.sun).mul(evening).mul(streaks.mul(streaks)).add(v3(c.above).mul(streaks.mul(0.35).add(0.08))).add(v3(c.below).mul(0.8)).add(blazeOf(air, 0).mul(exp(farFrom(air, 0, dir).mul(-11)).mul(0.03).add(0.003))).add(blazeOf(air, 1).mul(exp(farFrom(air, 1, dir).mul(-11)).mul(0.03).add(0.003))).add(v3(u.flash).mul(0.05)));
  return v3(under.mul(f(u.amount.storm).mul(0.55).add(0.45)));
}

/** What the distance makes of a light, `metres` away; `thick`: how much more there is in the air than usually. */
export function distant(air: Air, light: V3, dir: V3, metres: F, thick: F | number = 0): V3 {
  const clear = f(exp(metres.div(air.u.amount.clear).add(thick as number).negate()));
  return v3(mix(skyLight(air, levelOf(dir), 0.3), light, clear));
}

/** The light of all bombs on one side as it stands at a place the sheets have their light from. */
export const blazeOf = (air: Air, k: 0 | 1): V3 => v3(v4(air.u.blaze.element(k)).rgb);
/** How far from a bomb one looks (0: straight at it), so that its light stays round it and the rest of the sky dark. */
const farFrom = (air: Air, k: 0 | 1, dir: V3): F => f(dot(dir, v3(v4(air.u.toward.element(k)).xyz)).oneMinus().max(0));

/** How a fire lives, each by itself: `at` in metres from the eye. */
export function flickerAt(air: Air, at: V3): F {
  const t = f(air.u.time);
  const own = v3(at.div(vec3(31, 60, 31)));
  return f(bakedNoise(v3(own.add(vec3(0, t.mul(0.9), t.mul(0.37))))).mul(0.3).add(bakedNoise(v3(own.mul(1.3).add(vec3(t.mul(2.3), 3, 0)))).mul(0.16)).add(1));
}
/** How high the fires burn at a place: each side by itself. */
export const firesAt = (air: Air, x: F): F => f(mix(air.u.fires.x, air.u.fires.y, smoothstep(-14, 14, x)));

/** The light that hangs in the dusty air towards a direction: shafts of it stand between the ruins. */
export function airLight(air: Air, misty: Misty, dir: V3): V3 {
  const { u } = air;
  const ahead = f(dir.z.negate().max(0.05));
  const [x, y] = [f(dir.x.div(ahead)), f(dir.y.div(ahead))];
  const spot = v2(vec2(x.div(AIR.side).mul(0.5).add(0.5), float(AIR.to).sub(y).div(AIR.to - AIR.from)));
  const inside = f(smoothstep(0, 0.02, spot.x).mul(smoothstep(0.98, 1, spot.x).oneMinus()).mul(smoothstep(0, 0.06, spot.y)).mul(step(0.1, dir.z.negate())));
  const read = (map: Misty[keyof Misty]): V3 => unrooted(v3(v4(texture(map, spot)).rgb), MOST.air);
  const [sun, left, right] = [read(misty.sun), read(misty.left), read(misty.right)];
  const at = v3(vec3(x, y, -1).mul(160));
  let light = v3(v3(u.color.sun).mul(sun.x.mul(u.shares.x).add(sun.y.mul(u.shares.y))));
  light = v3(light.add(vec3(...FLAMES).mul(sun.z).mul(flickerAt(air, at)).mul(firesAt(air, x))));
  const side = (v: V3, k: number): V3 => {
    const [low, middle, high] = [0, 1, 2].map((h) => v3(v4(u.bombs.element(k * 3 + h)).rgb)) as [V3, V3, V3];
    return v3(low.mul(v.x).add(middle.mul(v.x.add(v.y).mul(0.5))).add(high.mul(v.y)));
  };
  light = v3(light.add(v3(side(left, 0).add(side(right, 1))).mul(0.55)));
  // Dust is never even: it drifts.
  const drift = f(bakedNoise(v3(vec3(x.mul(2.6).sub(f(u.blown).mul(0.035)), y.mul(4.2), f(u.blown).mul(0.02)))).mul(0.5).add(1));
  return v3(light.mul(u.amount.air).mul(drift).mul(inside));
}

// ---------------------------------------------------------------- what the simulated pictures say

/** What burns, in the colours of its heat: white hot, yellow, orange, and dark red where it is nearly out. */
export function heat(v: F): V3 {
  // Beyond white hot it only gets brighter: no fire is blue.
  const hue = f(v.min(2.4));
  return v3(vec3(hue, hue.pow(1.55).mul(0.42), hue.pow(2.3).mul(0.1)).mul(v.div(hue.max(1e-4)).max(1)));
}
/** How a sheet keeps its own fire: its fourth root. */
export const unburned = (v: F): F => f(v.mul(v).mul(v).mul(v).mul(BURNS.fire));
export const unlit = (v: F): F => f(v.mul(v).mul(BURNS.lit));

/** A colour and how much of it is there. */
export const shaded = (light: V3, much: F): ReturnType<typeof v4> => v4(vec4(light, much));
