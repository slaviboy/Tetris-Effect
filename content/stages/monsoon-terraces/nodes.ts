import type { NodeMaterial } from 'three/webgpu';
import { abs, atan, cameraPosition, clamp, dot, exp, float, floor, fract, int, length, max, mix, mx_noise_float, normalize, positionWorld, pow, sin, smoothstep, sqrt, step, vec2, vec3 } from 'three/tsl';
import { environmentUniforms, frameUniforms } from '@prismfall/sdk';
import { GUST } from './director';
import { FIELD } from './field';
import { BACK, CLOUD_LIGHT, DUSK, HALO, HOURS, light, NIGHT, SUN_HALO, toward, WATER_LEAD, type Hour, type Rgb, type SkyParams } from './light';
import { EYE } from './terraces';
import { as, hourNow, LAMPS, type F, type V2, type V3, type V4, type Valley } from './valley';

/**
 * The light of light.ts for the shaders: the same functions from the same constants, with the
 * clouds' noise, the stars and the discs added. Colours are written as the screen should show them;
 * `written()` turns them round against the host's night grade at the very end of a material.
 */

/** Works something out on the first call and gives the same nodes back ever after: the hooks of a cloud share what they need of a dot. */
export function once<A, B>(make: (a: A) => B): (a: A) => B {
  let made: { value: B } | null = null;
  return (a) => (made ??= { value: make(a) }).value;
}

export const rgb = (c: Rgb, k = 1): V3 => as<V3>(vec3(c[0] * k, c[1] * k, c[2] * k));
export const tint = (hex: string, k = 1): V3 => rgb(light(hex), k);
/** 1 at `full`, 0 at `none`, whichever is larger. */
export const fall = (full: number, none: number, x: F): F => (full < none ? as<F>(float(1).sub(smoothstep(full, none, x))) : as<F>(smoothstep(none, full, x)));

/** The hour everything here is painted by. */
export const daylight = as<F>(hourNow);
/** The night the host lays over every material at this moment, a clear's lift included: only `written` reads it. */
const graded = as<F>(environmentUniforms.daylight);
export const clock = as<F>(frameUniforms.time);

/** How far night has gone over into dawn and dawn into day (see `hours` in light.ts). */
export type HourNodes = readonly [toDawn: F, toDay: F];
export const hoursNode = (day: F): HourNodes => [as<F>(smoothstep(HOURS.dawn[0], HOURS.dawn[1], day)), as<F>(smoothstep(HOURS.day[0], HOURS.day[1], day))];
/** The hours of the sky and of the land. */
export const now: HourNodes = hoursNode(daylight);

/** One of the sky's colours at an hour. */
export function hourColor(look: SkyParams, key: keyof SkyParams['night'], [toDawn, toDay]: HourNodes): V3 {
  return as<V3>(mix(mix(tint(look.night[key]), tint(look.dawn[key]), toDawn), tint(look.day[key]), toDay));
}

const RAD = Math.PI / 180;

/** The calm behind the playfield; `sine` is the sine of the angle off the board's direction. */
export function calmNode(look: SkyParams, sine: F, day: F): F {
  const c = look.calm;
  return as<F>(mix(mix(float(c.night), float(c.day), day), float(1), smoothstep(Math.sin(c.inner * RAD), Math.sin(c.outer * RAD), abs(sine))));
}

/** How far the calm has gone over from its night share to its day share. */
export const calmHour = as<F>(now[1].max(now[0].mul(0.5)));
/** A direction's angle off the board's, as a sine. */
export const sideOf = (dir: V3): F => as<F>(dir.x.div(length(dir.xz).max(1e-3)));

const lobes = (cos: F, halo: readonly (readonly [number, number])[]): F => {
  let sum = as<F>(float(0));
  for (const [n, k] of halo) sum = as<F>(sum.add(pow(cos, n).mul(k)));
  return sum;
};

/** Three random numbers for a cell. */
export const hash3 = (id: V3): V3 => as<V3>(fract(sin(vec3(dot(id, vec3(127.1, 311.7, 74.7)), dot(id, vec3(269.5, 183.3, 246.1)), dot(id, vec3(113.5, 271.9, 124.6)))).mul(43758.5453)));

/** The clouds over a direction: how much they cover, and how deep into one it looks. `apart`: how much further they stand open there. */
function clouds(v: Valley, look: SkyParams, dir: V3, octaves: number, apart: F): { cover: F; core: F; storm: F; puff: F } {
  const c = look.clouds;
  const up = as<F>(dir.y.max(0));
  const slow = as<F>(clock.mul(0.018));
  const at = as<V2>(dir.xz.div(up.add(c.flat)).mul(c.scale).sub(v.u.drift));
  // Bent by a slower noise, so that they are banks and rags of cloud and not blots.
  const bent = as<V2>(at.add(vec2(mx_noise_float(vec3(at.mul(0.7), slow)), mx_noise_float(vec3(at.mul(0.7), slow.add(19.7)))).mul(0.42)));
  let n = as<F>(mx_noise_float(vec3(bent, slow.mul(1.7))).mul(0.6));
  if (octaves > 1) n = as<F>(n.add(mx_noise_float(vec3(bent.mul(2.17).add(3.7), slow.mul(2.3).add(5))).mul(0.3)));
  if (octaves > 2) n = as<F>(n.add(mx_noise_float(vec3(bent.mul(4.6).add(8.1), slow.mul(3).add(9))).mul(0.16)));
  if (octaves > 3) n = as<F>(n.add(mx_noise_float(vec3(bent.mul(9.7).add(1.3), slow.mul(4).add(2))).mul(0.08)));
  // The rain cloud at the head of the valley: it stands up from behind the mountains, spreads as it
  // rises, and its edges billow; behind the board it is always whole.
  const m = c.storm;
  const side = sideOf(dir);
  const off = as<F>(abs(side));
  let puff = as<F>(mx_noise_float(vec3(side.mul(5.2), up.mul(7.5).sub(slow.mul(2)), 31)).mul(0.62));
  puff = as<F>(puff.add(mx_noise_float(vec3(side.mul(12.5).add(puff), up.mul(19).sub(slow.mul(3)), 47)).mul(0.3)));
  if (octaves > 2) puff = as<F>(puff.add(mx_noise_float(vec3(side.mul(31), up.mul(44).sub(slow.mul(5)), 53)).mul(0.13)));
  const from = Math.sin(m.from * RAD);
  const storm = as<F>(fall(from, Math.sin(m.to * RAD), as<F>(off.sub(up.mul(m.spread)).add(puff.mul(m.billow).mul(smoothstep(from * 0.85, from * 1.5, off))))));
  const edge = as<F>(mix(float(-0.42), float(0.34), v.u.open).add(apart).sub(storm.mul(0.82)));
  const cover = as<F>(smoothstep(edge, edge.add(c.soft), n).mul(smoothstep(0, 0.08, up).max(storm)));
  const core = as<F>(smoothstep(edge.add(c.soft * 0.35), edge.add(c.soft * 2.3), n));
  return { cover, core, storm, puff };
}

/** Stars: two sizes in jittered cells of the sky, few bright and many faint. */
function stars(look: SkyParams, dir: V3): V3 {
  const s = look.stars;
  const layer = (density: number, cells: number, gain: number, steep: number): V3 => {
    const at = as<V3>(dir.mul(cells / s.size));
    const r = hash3(as<V3>(floor(at)));
    const off = length(fract(at).sub(r.mul(0.6).add(0.2)));
    const there = step(1 - s.amount * density, r.x);
    const blink = sin(clock.mul(r.z.mul(2.4).add(0.9)).add(r.y.mul(40))).mul(s.twinkle * 0.5).add(1 - s.twinkle * 0.5);
    return as<V3>(mix(vec3(0.72, 0.84, 1.15), vec3(1.15, 0.94, 0.76), r.z).mul(there.mul(pow(r.y, steep)).mul(fall(0, 0.16, as<F>(off))).mul(blink).mul(gain)));
  };
  return as<V3>(layer(0.4, 330, 1.1, 4).add(layer(0.09, 130, 2.2, 2.4)).mul(s.light));
}

/** The face of the moon: its lit share, its seas; or the plain disc of the sun. */
function disc(dir: V3, azimuth: number, elevation: number, radius: number, phase: number | null, soft: number): F {
  const to = toward(azimuth, elevation);
  const right: Rgb = toward(azimuth + 90, 0);
  const over: Rgb = [right[1] * to[2] - right[2] * to[1], right[2] * to[0] - right[0] * to[2], right[0] * to[1] - right[1] * to[0]];
  const r = 1 / Math.sin(radius * RAD);
  const x = as<F>(dot(dir, rgb(right)).mul(r));
  const y = as<F>(dot(dir, rgb(over)).mul(r));
  const rr = as<F>(x.mul(x).add(y.mul(y)));
  const ahead = step(0.5, dot(dir, rgb(to)));
  const round = fall(1 - soft, 1 + soft, as<F>(sqrt(rr))).mul(ahead);
  if (phase === null) return as<F>(round);
  // Lit from the right and a little below, where the sun will come up.
  const cos = 2 * phase - 1;
  const sine = Math.sqrt(Math.max(0, 1 - cos * cos));
  const lit = smoothstep(-0.03, 0.16, x.mul(sine * 0.95).sub(y.mul(sine * 0.3)).add(sqrt(float(1).sub(rr).max(0)).mul(cos)));
  const seas = mx_noise_float(vec3(x.mul(1.5).add(4.2), y.mul(1.7).add(1.1), 3)).mul(0.5).add(mx_noise_float(vec3(x.mul(4), y.mul(4), 8)).mul(0.16));
  return as<F>(round.mul(lit).mul(float(0.9).sub(smoothstep(-0.05, 0.42, seas).mul(0.38))));
}

export interface SkyOptions {
  /** Octaves of cloud noise. */
  readonly octaves: number;
  readonly stars: boolean;
}

/** The sky's light in a direction at an hour (see `skyAt` in light.ts), and the light of its discs alone. */
export function skyNode(v: Valley, look: SkyParams, dir: V3, hour: HourNodes, o: SkyOptions): { color: V3; discs: V3 } {
  const up = as<F>(dir.y.max(0));
  const [toDawn, toDay] = hour;
  const night = as<F>(float(1).sub(toDawn));
  // While the lanterns of a QUAD are out, a cloud stands before the sun and the moon shows again.
  const dusk = as<F>(v.u.hush);
  const low = smoothstep(0, look.heights[0], up);
  const high = smoothstep(look.heights[0] * 0.6, look.heights[1], up);
  const gradient = (h: Hour): V3 => as<V3>(mix(mix(tint(look[h].horizon), tint(look[h].middle), low), tint(look[h].zenith), high));
  let clear = as<V3>(mix(mix(gradient('night'), gradient('dawn'), toDawn), gradient('day'), toDay));
  const nearMoon = as<F>(max(dot(dir, rgb(toward(look.moon.azimuth, look.moon.elevation))), 0));
  const nearSun = as<F>(max(dot(dir, rgb(toward(look.sun.azimuth, look.sun.elevation))), 0));
  const moonColor = tint(look.moon.color);
  const sunColor = tint(look.sun.color);
  // The dawn's glow, low over the place where the sun will rise.
  const bearing = as<F>(atan(dir.x, dir.z.negate()).sub(look.sun.azimuth * RAD).div(look.glow.spread * RAD));
  const glow = as<F>(exp(bearing.mul(bearing).negate()).mul(exp(up.div(-look.glow.height))).mul(look.glow.strength));
  clear = as<V3>(
    clear
      .add(moonColor.mul(lobes(nearMoon, HALO).mul(look.moon.halo).mul(night.max(dusk.mul(0.8)))))
      .add(sunColor.mul(lobes(nearSun, SUN_HALO).mul(look.sun.halo).mul(toDay)))
      .add(tint(look.glow.color).mul(glow.mul(toDawn).mul(toDay.oneMinus()))),
  );

  // The deck parts around the moon: a night of this valley is a moon in a gap with clouds passing by it.
  const { cover, core, storm, puff } = clouds(v, look, dir, o.octaves, as<F>(pow(nearMoon, 60).mul(look.clouds.moon).mul(night.max(dusk))));
  const [n1, k1, n2, k2] = CLOUD_LIGHT.moon;
  const [m1, l1, m2, l2] = CLOUD_LIGHT.sun;
  const byMoon = pow(nearMoon, n1).mul(k1).add(pow(nearMoon, n2).mul(k2));
  const bySun = pow(nearSun, m1).mul(l1).add(pow(nearSun, m2).mul(l2));
  const lit = as<F>(mix(mix(byMoon, bySun, toDawn), bySun.mul(0.4).add(CLOUD_LIGHT.day), toDay).add(byMoon.mul(dusk.mul(toDawn))));
  // Thin edges let the light through, the middle of a cloud keeps it.
  const thin = as<F>(core.oneMinus());
  const cloud = as<V3>(hourColor(look, 'cloud', hour).add(hourColor(look, 'lit', hour).mul(lit.mul(thin.mul(1 - CLOUD_LIGHT.thick).add(CLOUD_LIGHT.thick)))).mul(mix(float(1), smoothstep(-0.5, 0.5, puff).mul(0.7).add(0.65).mul(look.clouds.storm.light), storm)));
  const covered = as<F>(cover.mul(look.clouds.cover));
  const open = as<F>(covered.oneMinus());
  let color = as<V3>(mix(clear, cloud, covered));
  if (o.stars) color = as<V3>(color.add(stars(look, dir).mul(open.mul(open)).mul(night.mul(night)).mul(smoothstep(0.03, 0.14, up))));
  // The discs show through thin cloud, as a brightness in it. The moon is too faint for more: a
  // whole cloud hides it (what a cloud lets through elsewhere left a grey disc on its dark side).
  const bare = as<F>(smoothstep(0.12, 0.85, open));
  const moon = disc(dir, look.moon.azimuth, look.moon.elevation, look.moon.size, look.phase, 0.035).mul(look.moon.light).mul(bare).mul(night.mul(0.75).add(0.25).mul(toDay.oneMinus()).max(dusk));
  const sun = disc(dir, look.sun.azimuth, look.sun.elevation, look.sun.size, null, 0.4).mul(look.sun.light).mul(open.mul(0.75).add(thin.mul(0.25))).mul(toDay).mul(dusk.mul(1.3).min(1).oneMinus());
  // Its shadow has its own shape (`skyLeft` in light.ts), so that no straight edge stands in the sky.
  const shadow = mix(float(1), mix(float(look.calm.night), float(look.calm.day), toDay.max(toDawn.mul(0.5))), storm);
  // The dusk of a QUAD takes from the sky's light, not from the moon's.
  const discs = as<V3>(moonColor.mul(moon).add(sunColor.mul(sun)).mul(shadow));
  return { color: as<V3>(color.mul(hushed(v, look)).mul(shadow).add(discs)), discs };
}

/** What the QUAD's cloud leaves of the light: most of it at night, `1 - hush` by day, and more of the blue than of the red. */
export const hushed = (v: Valley, look: SkyParams): V3 => as<V3>(mix(vec3(1, 1, 1), rgb(DUSK, 1 - look.hush), as<F>(v.u.hush).mul(smoothstep(0.1, 0.75, daylight).mul(0.85).add(0.15))));

/** The hours a step's water shows (see `waterHours` in light.ts): `up` is how far up the stair it lies, 1 at the eye. */
export function waterHoursNode(up: F): HourNodes {
  const lead = as<F>(pow(clamp(up, 0, 1).oneMinus().max(1e-4), WATER_LEAD.power).mul(4).mul(daylight).mul(daylight.oneMinus()));
  return [hoursNode(as<F>(daylight.add(lead.mul(WATER_LEAD.dawn))))[0], hoursNode(as<F>(daylight.add(lead.mul(WATER_LEAD.day))))[1]];
}

/** The mist between the eye and a place: how much still shows through it, and its own light there. */
export function mistNode(v: Valley, look: SkyParams, at: V3): { clear: F; color: V3 } {
  const m = look.mist;
  const away = as<V3>(at.sub(cameraPosition));
  const distance = as<F>(length(away));
  const d = distance.mul(m.density);
  const low = fall(m.full, m.from, as<F>(at.y)).mul(m.valley).mul(smoothstep(50, 220, distance));
  const clear = as<F>(exp(d.mul(d).add(low).negate()));
  const flat = as<V3>(normalize(vec3(away.x, 0, away.z).add(vec3(0, 0, -1e-3))));
  return { clear, color: mistLight(v, look, flat) };
}

/** The light of the mist towards a level direction: brighter under the moon, warm under the dawn. */
export function mistLight(v: Valley, look: SkyParams, flat: V3): V3 {
  const [toDawn, toDay] = now;
  const underMoon = pow(max(dot(flat, rgb(toward(look.moon.azimuth, 0))), 0), 26).mul(look.mist.moon * 0.12).mul(toDawn.oneMinus());
  const underSun = pow(max(dot(flat, rgb(toward(look.sun.azimuth, 0))), 0), 9);
  const color = hourColor(look, 'mist', now)
    .add(tint(look.moon.color).mul(underMoon))
    .add(tint(look.glow.color).mul(underSun.mul(toDawn).mul(toDay.oneMinus()).mul(0.3)))
    .add(tint(look.sun.color).mul(underSun.mul(toDay).mul(0.12)));
  const warm = rgb(LAMPLIGHT, 0.05).mul(as<F>(v.u.glow));
  return as<V3>(color.mul(hushed(v, look)).add(warm).mul(calmNode(look, sideOf(flat), calmHour)));
}

/** What to put down so that the host's night grade leaves `wanted` (see `written` in light.ts). The last step of every lit material here. */
export function written(wanted: V3): V3 {
  const white = vec3(1, 1, 1);
  const brightest = (c: V3): F => as<F>(max(c.x, max(c.y, c.z)));
  const [from, full] = NIGHT.shine;
  const least = mix(float(NIGHT.floor), 1, graded);
  const rest = least.oneMinus();
  const extra = graded.oneMinus().mul(NIGHT.extra);
  const tinted = mix(vec3(...NIGHT.tint), white, graded);
  const bare = as<V3>(wanted.div(tinted));
  const left = max(dot(bare, vec3(0.2126, 0.7152, 0.0722)), 1e-5);
  const guess = left.div(exp(left.negate().div(mix(float(BACK.dark), NIGHT.scale, sqrt(graded)))).mul(extra).add(least));
  const e = exp(guess.div(-NIGHT.scale)).mul(extra);
  const need = max(left, guess.sub(guess.mul(e.add(least)).sub(left).div(e.mul(guess.div(NIGHT.scale).oneMinus()).add(least))));
  const bend = rest.mul(BACK.bend).add(1e-4);
  const over = max(brightest(bare).sub(least.mul(from)), 0);
  const first = sqrt(least.mul(least).add(bend.mul(over).mul(4))).sub(least).div(bend.mul(2)).add(from);
  const shows = smoothstep(from, full, first);
  const asked = brightest(as<V3>(wanted.div(mix(tinted, white, shows))));
  const u = clamp(first.sub(from).div(full - from), 0, 1);
  const top = first.sub(
    first
      .mul(rest.mul(shows).add(least))
      .sub(asked)
      .div(rest.mul(first.mul(u).mul(u.oneMinus()).mul(6 / (full - from)).add(shows)).add(least)),
  );
  const shining = smoothstep(from, full, top);
  return as<V3>(wanted.div(mix(tinted, white, shining).mul(mix(left.div(need), 1, shining))));
}

/**
 * Crossfade between worlds for what stands solid (as the built-in terrain does it): the land is
 * revealed outward from the viewer with a ragged edge as presence rises, and never fades to black.
 */
export function reveal(material: NodeMaterial, presence: F, reach = 620): void {
  const edge = mx_noise_float(positionWorld.mul(0.04)).mul(0.06);
  material.opacityNode = step(length(positionWorld.sub(cameraPosition)).div(reach).add(edge).add(0.02), smoothstep(0, 1, presence).mul(1.12));
  material.alphaTest = 0.5;
}

/**
 * When the field at a place on a step is planted (0 first, 1 last): every step is parted along its
 * length into fields, planted in no order anyone would notice. The same as `fieldOrder` in
 * placing.ts, which sets out the seedlings.
 */
export function fieldNode(at: V3, level: F): F {
  const [far, fast, own] = FIELD.bend;
  const slant = sin(length(at.xz.sub(vec2(EYE.x, EYE.z))).mul(fast).add(level.mul(own))).mul(far);
  const across = atan(at.x.sub(EYE.x), float(EYE.z).sub(at.z)).div(FIELD.span).add(level.mul(FIELD.step)).add(slant);
  return as<F>(fract(floor(across).mul(FIELD.turn).add(level.mul(FIELD.lift))));
}

/** How strongly a gust that crosses the valley blows at a place now (`gustAt` in director.ts). */
export function gustNode(v: Valley, at: V3): F {
  const g = as<V4>(v.u.gust);
  const behind = clock.sub(g.x).mul(GUST.speed).sub(GUST.from).sub(at.x.mul(g.y)).sub(at.z.mul(-GUST.lean));
  return as<F>(smoothstep(0, GUST.rise, behind).mul(exp(behind.max(0).div(-GUST.trail))).mul(g.z));
}

/** Light of the walking lanterns at a place; `reach` is how far from one it has fallen to a quarter (units). */
export function lampsNode(v: Valley, at: V3, reach: number): F {
  let sum = as<F>(float(0));
  for (let i = 0; i < LAMPS; i++) {
    const lamp = as<V4>(v.u.lamps.element(int(i)));
    const to = lamp.xyz.sub(at);
    sum = as<F>(sum.add(lamp.w.div(pow(dot(to, to).div(reach * reach).add(1), 2))));
  }
  return sum;
}
/** The colour of lamplight. */
export const LAMPLIGHT = [1, 0.55, 0.2] as const;

/** 1 for a place that stands under a bearing (degrees), falling off to the sides the faster the higher `power`. */
export const under = (at: V3, azimuth: number, power: number): F => {
  const to = toward(azimuth, 0);
  const x = at.x.sub(cameraPosition.x);
  const z = at.z.sub(cameraPosition.z);
  return as<F>(pow(max(x.mul(to[0]).add(z.mul(to[2])).div(sqrt(x.mul(x).add(z.mul(z))).max(1e-3)), 0), power));
};

/**
 * The light of the whole sky on what lies under it. `cast` is how much of the sky's colour comes with
 * it (0 only its brightness, 1 all of it): green under a red dawn would otherwise turn brown.
 */
export function skyLight(v: Valley, look: SkyParams, cast: number): V3 {
  const whole = as<V3>(hourColor(look, 'middle', now).add(hourColor(look, 'horizon', now)).mul(0.5));
  return as<V3>(mix(vec3(dot(whole, vec3(0.2126, 0.7152, 0.0722))), whole, cast).mul(hushed(v, look)));
}

/** Where the eye sees `at` mirrored in level water at height `y` (see `mirrorShare` in terraces.ts): a point on that water. */
export function mirrored(at: V3, y: F): V3 {
  const above = cameraPosition.y.sub(y);
  const share = above.div(max(above.add(at.y.sub(y)), 1e-3));
  return as<V3>(vec3(mix(cameraPosition.x, at.x, share), y, mix(cameraPosition.z, at.z, share)));
}
