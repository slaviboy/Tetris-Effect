import { Color, Vector3, Vector4, type Node } from 'three/webgpu';
import { asin, atan, cameraPosition, clamp, cos, dot, exp, float, int, length, log, max, min, mix, normalize, pow, sin, smoothstep, sqrt, step, uniform, uniformArray, vec2, vec3 } from 'three/tsl';
import { clearFrontMotion, currents, DAYLIGHT, environmentUniforms, floatUniform, frameUniforms, type EnvironmentContext, type GroundField } from '@prismfall/sdk';
import { EYE, NARROWS, WANDER, WIND, createValley, ramp, type RiverParams, type Valley } from './valley';

/**
 * What the parts of the valley share within one built world: the valley itself (the land layer sets
 * it), the colours of the sky (the sky layer sets them, the land's haze and the river read them), and
 * the few things that happened lately and that everything answers: the last heavy steps near the
 * player, the rings on the river, the giants on their paths, the wave through the ground and the
 * light on the horizon after a QUAD.
 *
 * Every array here is short and written on the CPU when something happens; the dots read them in
 * their vertex shaders, so nothing loops over dots.
 */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export type V4 = Node<'vec4'>;
export const cast = <T>(n: unknown): T => n as T;
/** Squared (`pow` of a negative number is undefined on the GPU). */
export const sq = (n: unknown): F => cast<F>(cast<F>(n).mul(cast<F>(n)));

/** A manifest's "#rrggbb" as linear light. The picture shows it as it is written. */
export function rgb(hex: string, scale = 1): Vector3 {
  const c = new Color(hex);
  return new Vector3(c.r * scale, c.g * scale, c.b * scale);
}
export const tint = (hex: string, scale = 1) => uniform(rgb(hex, scale));
export const vec = (v: Vector3): V3 => cast<V3>(vec3(v.x, v.y, v.z));

/** Fewer dots are drawn larger and more are drawn finer, so that a meadow stays a meadow at every quality: what a dot's size is multiplied by when `share` of the dots are there. */
export const fullness = (share: number): number => Math.min(1.5, Math.max(0.8, Math.pow(Math.max(share, 0.01), -0.42)));

type FloatU = ReturnType<typeof floatUniform>;
type ColorU = ReturnType<typeof tint>;
type ArrayU = { element(i: Node<'int'>): V4 };

/** Heavy steps near the player that the ferns still feel. */
export const NEAR_STEPS = 12;
/** Rings on the river at once. */
export const RINGS = 8;
/** Giants on their paths, the one that passes close by included. */
export const MAX_WALKERS = 16;

/** Three heights of sky: overhead, half way and along the horizon. */
interface Tones {
  readonly top: ColorU;
  readonly mid: ColorU;
  readonly low: ColorU;
}

export interface Air {
  /** The light the run has earned, 0 night .. 1 day, without the moment's lift a clear gives it: what the colours of the dawn follow (the sky layer sets it). */
  readonly day: FloatU;
  readonly night: Tones;
  readonly rose: Tones;
  readonly gold: Tones;
  /** The light before the sun: its colours early and late, its bearing and spread (radians), its height (degrees), its strength. */
  readonly early: ColorU;
  readonly late: ColorU;
  readonly bearing: FloatU;
  readonly spread: FloatU;
  readonly height: FloatU;
  readonly strength: FloatU;
  /** Share of the day's brightness taken away behind the board, so that the blocks stand out. */
  readonly calm: FloatU;
  /** The light on the horizon after a QUAD: where it is strongest, and what is left of it higher up. */
  readonly fire: ColorU;
  readonly smoulder: ColorU;
  /** Share of the light lost to the air per unit, and up to about where the air is still clear (units; the land's layer sets both). */
  readonly haze: FloatU;
  readonly clear: FloatU;
}

/** Where a herd walks, for what lies on its way: its walkers' first index and points along its path (x, z, x, z...). */
export interface Track {
  readonly first: number;
  readonly points: Float32Array;
  /** Height of the animals' backs and how far their bodies reach to either side (units). */
  readonly height: number;
  readonly radius: number;
}

/** The tip of a frond: where it is at rest, and what `bent` in ferns.ts needs to know to say where it is now. */
export interface Tip {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly foot: readonly [number, number];
  readonly reach: number;
  readonly asks: number;
  readonly phase: number;
}

/** How far the wind, a step, a passing body, the wave after a QUAD and a clear front bend a frond. */
export type Sway = Readonly<Record<'wind' | 'step' | 'body' | 'wave' | 'clear', F>>;

export interface Giants {
  valley: Valley;
  /** The herds' paths (the herds' layer sets them). */
  tracks: Track[];
  /** The ferns' tips, where something light may rest, and how far things move the ferns (the ferns' layer sets both). */
  tips: readonly Tip[];
  sway: Sway | null;
  readonly air: Air;
  readonly u: {
    /** x, z, when (s), weight. */
    readonly steps: ArrayU;
    readonly rings: ArrayU;
    /** x, z of a giant's middle and its heading times half its length; then its radius and how much of it is there. */
    readonly walkers: ArrayU;
    readonly bodies: ArrayU;
    /** The wave through the ground: start (s), strength, seconds it travels. */
    readonly wave: { value: Vector4 };
    /** Two lights on the horizon: bearing (radians), light, half width (radians), height (degrees). */
    readonly glows: ArrayU;
  };
  readonly stepValues: Vector4[];
  readonly ringValues: Vector4[];
  readonly walkerValues: Vector4[];
  readonly bodyValues: Vector4[];
  readonly glowValues: Vector4[];
  nextRing: number;
}

const store = new WeakMap<GroundField, Giants>();
const slots = (n: number): Vector4[] => Array.from({ length: n }, () => new Vector4(0, 0, -1000, 0));
const tones = (top: string, mid: string, low: string): Tones => ({ top: tint(top), mid: tint(mid), low: tint(low) });

/** The state of the world being built in `ctx` (each build has its own ground field). */
export function giants(ctx: EnvironmentContext): Giants {
  let g = store.get(ctx.ground);
  if (!g) {
    const stepValues = slots(NEAR_STEPS);
    const ringValues = slots(RINGS);
    const walkerValues = Array.from({ length: MAX_WALKERS }, () => new Vector4(0, 9000, 0, 1));
    const bodyValues = Array.from({ length: MAX_WALKERS }, () => new Vector4(1, 0, 0, 0));
    const glowValues = Array.from({ length: 2 }, () => new Vector4(0, 0, 0.2, 3));
    g = {
      valley: createValley(),
      tracks: [],
      tips: [],
      sway: null,
      air: {
        day: floatUniform(0),
        night: tones('#0a1330', '#13234a', '#20405a'),
        rose: tones('#2a1f5c', '#6a3a78', '#b0597a'),
        gold: tones('#4a3f8c', '#a06a98', '#e0a070'),
        early: tint('#d8588a'),
        late: tint('#ffc45a'),
        bearing: floatUniform(0.38),
        spread: floatUniform(0.42),
        height: floatUniform(5),
        strength: floatUniform(0.6),
        calm: floatUniform(0.3),
        fire: tint('#ffb070'),
        smoulder: tint('#d8503c'),
        haze: floatUniform(0.0016),
        clear: floatUniform(90),
      },
      u: {
        steps: cast<ArrayU>(uniformArray(stepValues, 'vec4')),
        rings: cast<ArrayU>(uniformArray(ringValues, 'vec4')),
        walkers: cast<ArrayU>(uniformArray(walkerValues, 'vec4')),
        bodies: cast<ArrayU>(uniformArray(bodyValues, 'vec4')),
        wave: uniform(new Vector4(-1000, 0, 4, 0)) as unknown as { value: Vector4 },
        glows: cast<ArrayU>(uniformArray(glowValues, 'vec4')),
      },
      stepValues,
      ringValues,
      walkerValues,
      bodyValues,
      glowValues,
      nextRing: 0,
    };
    store.set(ctx.ground, g);
  }
  return g;
}

/** How many walkers what stands or drifts at a place asks for (from `walkersAt`), so that a dot never asks for all of them. */
export const ASKED = 5;

/** The first of the `ASKED` walkers that come nearest to (x, z): those of the herd whose path is nearest. Near the player: the last ones, among them the one that passes close by. */
export function walkersAt(g: Giants, x: number, z: number, near: number): number {
  const last = MAX_WALKERS - ASKED;
  if (Math.hypot(x - EYE.x, z - EYE.z) < near) return last;
  let first = last;
  let best = Infinity;
  for (const track of g.tracks) {
    for (let i = 0; i < track.points.length; i += 2) {
      const d = Math.hypot((track.points[i] as number) - x, (track.points[i + 1] as number) - z);
      if (d < best) {
        best = d;
        first = track.first;
      }
    }
  }
  return Math.min(first, last);
}

/**
 * A heavy step near the player: the ferns around it answer. It takes the place of the step that is
 * felt least by now, and when even that one is felt more than the new one, nothing: a fern that
 * still swings must not stop from one frame to the next.
 */
export function addStep(g: Giants, x: number, z: number, time: number, weight: number): boolean {
  let least = Infinity;
  let place = 0;
  for (let i = 0; i < NEAR_STEPS; i++) {
    const s = g.stepValues[i] as Vector4;
    const felt = s.w * Math.exp(-Math.max(0, time - s.z) / SWING.fade);
    if (felt < least) {
      least = felt;
      place = i;
    }
  }
  if (least > weight * 0.3) return false;
  (g.stepValues[place] as Vector4).set(x, z, time, weight);
  return true;
}

/** Rings on the river, from the point of the water nearest to (x, z); nothing when that is further than `within`. */
export function addRing(g: Giants, x: number, z: number, time: number, strength: number, within = 3): boolean {
  const shore = g.valley.shore(x, z);
  if (shore > within) return false;
  let px = x;
  if (shore > -0.8) {
    // A step on the bank: its rings start at the water's edge.
    const side = x < g.valley.centre(z) ? 1 : -1;
    const s = g.valley.slope(z);
    px += side * (shore + 0.8) * Math.sqrt(1 + s * s);
  }
  (g.ringValues[g.nextRing] as Vector4).set(px, z, time, strength * Math.min(1, 1.25 - Math.max(0, shore) / (within * 1.2)));
  g.nextRing = (g.nextRing + 1) % RINGS;
  return true;
}

// ------------------------------------------------------------------------------------------------
// The night

const LUMA = [0.2126, 0.7152, 0.0722] as const;
/** The host's night turned round: what is left of a bright surface's light, how much more a dark one asks for (fitted to the grade's curve), the tint, and the lamps' range (where it begins, how wide it is). */
const NIGHT = { floor: DAYLIGHT.floor, dark: 0.76, scale: 0.022, tint: DAYLIGHT.tint, lamp: [DAYLIGHT.lamp[0], DAYLIGHT.lamp[1] - DAYLIGHT.lamp[0]] } as const;
const greatest = (v: V3): F => cast<F>(max(v.x, max(v.y, v.z)));

/**
 * The host takes most of the light off every lit surface at night (rendering/environments/
 * daylight.ts) so that worlds painted for the day have a night at all. This one paints its own
 * night, so the colour a surface is meant to have in the picture is lifted here by just what the
 * grade will take away again: 45 % of a dark surface's light and 87 % of a bright one's, and its
 * bluish tint. What is wished brighter than a lit surface can be at night (a tip that lightens, the
 * light on the horizon) is given as the lamp it is, which the grade lets through. For anything
 * that is not additive. A clear lifts the whole night a little for its moment, as everywhere.
 */
export function throughTheNight(g: Giants, wanted: V3): V3 {
  const day = cast<F>(environmentUniforms.daylight);
  const wished = cast<V3>(wanted.mul(day.sub(g.air.day).max(0).mul(0.8).add(1)));
  const y = max(dot(wished, vec3(...LUMA)), 0);
  const moon = mix(vec3(...NIGHT.tint), vec3(1, 1, 1), day);
  const plain = wished.div(mix(float(NIGHT.floor).div(float(1).sub(exp(y.div(-NIGHT.scale)).mul(NIGHT.dark))), float(1), day)).div(moon);
  // Brighter than that: how far into the lamps' range it must be put to come out as wished (fitted to the grade's own curve).
  const over = greatest(cast<V3>(wished.div(moon))).sub(mix(float(NIGHT.floor), float(1), day).mul(NIGHT.lamp[0]));
  const x = sqrt(max(over, 0).mul(NIGHT.tint[1])).mul(0.4057).min(1);
  const through = x.mul(x).mul(float(3).sub(x.mul(2)));
  const bare = wished.div(mix(moon, vec3(1, 1, 1), through));
  const lamp = bare.mul(x.mul(NIGHT.lamp[1]).add(NIGHT.lamp[0]).div(greatest(cast<V3>(bare)).max(1e-4)));
  return cast<V3>(mix(plain, lamp, step(1e-5, over).mul(float(1).sub(step(0.9, day)))));
}

/**
 * The host's tone mapping takes most of a dark colour's weakest channel away (the toe of the
 * "neutral" curve), which burns a dark green to brown. What it is going to take is added here, or
 * `share` of it, so that shaded ground stays as green as it is meant to be.
 */
export function keepDark(c: V3, share: F): V3 {
  const least = min(c.x, min(c.y, c.z)).clamp(0, 0.04);
  return cast<V3>(c.add(sqrt(least).mul(0.4).sub(least).mul(share)));
}

/** How much of the first and of the second half of the dawn has come: violet to rose, rose to gold. */
export const firstLight = (g: Giants): F => cast<F>(smoothstep(0.02, 0.5, g.air.day));
export const fullLight = (g: Giants): F => cast<F>(smoothstep(0.42, 1, g.air.day));

/** Share of its light that something `dist` units away still has: all of it close by, where the morning air is clean, less and less further out. */
export const throughAir = (g: Giants, dist: F): F => cast<F>(exp(dist.mul(dist).div(dist.add(g.air.clear)).mul(g.air.haze.negate())));

/** What the air close by adds to what is seen through it: the light of the whole sky, cooler than the horizon's. */
export function wholeSky(g: Giants): V3 {
  const tone = (t: Tones): V3 => cast<V3>(mix(t.mid, t.low, 0.25));
  return cast<V3>(mix(mix(tone(g.air.night), tone(g.air.rose), firstLight(g)), tone(g.air.gold), fullLight(g)));
}

/**
 * The clear sky's colour in the unit direction `d`, as it is to look in the picture. The dome draws
 * it, the land fades into it with distance and the river mirrors it, so they always agree. `fire`:
 * how much is seen of the light after a QUAD. It stands behind the mountains, so the air in front of
 * them has little of it, and they are dark against it.
 */
export function skyColour(g: Giants, d: V3, fire = 1): V3 {
  const a = g.air;
  const up = cast<F>(asin(clamp(d.y, -1, 1)).max(0).mul(180 / Math.PI));
  const bearing = cast<F>(atan(d.x, d.z.negate()));
  const tone = (t: Tones): V3 => cast<V3>(mix(mix(t.low, t.mid, smoothstep(0, 10, up)), t.top, smoothstep(6, 27, up)));
  const first = firstLight(g);
  const full = fullLight(g);
  let c = cast<V3>(mix(mix(tone(a.night), tone(a.rose), first), tone(a.gold), full));
  // The light before the sun, low where the sun will come up and thinner all along the horizon.
  const off = bearing.sub(a.bearing).div(a.spread);
  const near = exp(off.mul(off).negate()).mul(exp(up.div(a.height).negate()));
  const wide = exp(off.mul(off).mul(-0.13)).mul(exp(up.div(a.height.mul(2.4)).negate())).mul(0.38);
  c = cast<V3>(c.add(mix(a.early, a.late, full).mul(near.add(wide)).mul(first).mul(a.strength)));
  // Behind the board the sky keeps back.
  const behind = exp(bearing.mul(bearing).mul(-19));
  c = cast<V3>(c.mul(float(1).sub(behind.mul(a.calm).mul(first))));
  for (let i = 0; i < 2; i++) {
    const glow = g.u.glows.element(int(i));
    const o = sq(bearing.sub(glow.x).div(glow.z));
    const heart = exp(o.negate()).mul(exp(up.div(glow.w).negate()));
    const about = exp(o.mul(-0.28)).mul(exp(up.div(glow.w.mul(-1.9)))).mul(0.36);
    c = cast<V3>(c.add(a.fire.mul(heart).add(a.smoulder.mul(about)).mul(glow.y.mul(fire))));
  }
  return c;
}

// ------------------------------------------------------------------------------------------------
// The river

/** The river's middle at `z` (mirrors `Valley.centre`). */
export function riverCentre(r: RiverParams, z: F): F {
  const a = z.sub(r.bend).mul((Math.PI * 2) / r.wavelength);
  const winding = cos(a).sub(cos(a.mul(2)).mul(r.dwell)).add(r.dwell).mul(r.swing).add(r.middle);
  return cast<F>(winding.add(sin(z.mul((Math.PI * 2) / WANDER.length).add(WANDER.phase)).mul(WANDER.reach)));
}

/** Half its width at `z` (mirrors `Valley.half`). */
export const riverHalf = (r: RiverParams, z: F): F => cast<F>(sin(z.mul((Math.PI * 2) / NARROWS.length).add(NARROWS.phase)).mul(r.vary).add(1).mul(r.width / 2));

/** Units from the water's edge, negative in the water (mirrors `Valley.shore`, without its end in the haze). */
export function riverShore(r: RiverParams, x: F, z: F): F {
  const k = (Math.PI * 2) / r.wavelength;
  const a = z.sub(r.bend).mul(k);
  const slope = sin(a)
    .sub(sin(a.mul(2)).mul(2 * r.dwell))
    .mul(-r.swing * k)
    .add(cos(z.mul((Math.PI * 2) / WANDER.length).add(WANDER.phase)).mul((WANDER.reach * Math.PI * 2) / WANDER.length));
  return cast<F>(x.sub(riverCentre(r, z)).abs().div(sqrt(slope.mul(slope).add(1))).sub(riverHalf(r, z)));
}

/** Rings: how fast they spread (units a second), how long a ripple is, how soon they die away (s). */
export const RING = { speed: 5.2, length: 1.9, life: 1.5 } as const;

/** Slope of the river's surface where the last rings pass: (x, z), small numbers. */
export function ringSlope(g: Giants, p: V2, time: F): V2 {
  let sum = cast<V2>(vec2(0, 0));
  for (let i = 0; i < RINGS; i++) {
    const r = g.u.rings.element(int(i));
    const to = p.sub(r.xy);
    const d = length(to).add(0.05);
    const age = time.sub(r.z).max(0);
    const front = age.mul(RING.speed);
    // A few ripples behind a front that spreads and flattens.
    const s = d.sub(front);
    const packet = exp(sq(s.add(RING.length * 0.9).div(RING.length * 1.5)).negate());
    const fade = exp(age.div(-RING.life)).mul(step(0.001, age)).mul(r.w).div(sqrt(front.add(1)));
    sum = cast<V2>(sum.add(to.div(d).mul(sin(s.mul((Math.PI * 2) / RING.length)).mul(packet).mul(fade))));
  }
  return sum;
}

/** Slope of the slow water itself: a few long ripples crossing one another. */
export function calmSlope(p: V2, time: F, chop: F): V2 {
  const w = (dx: number, dz: number, len: number, rate: number, phase: number): F => cast<F>(sin(p.x.mul((dx * Math.PI * 2) / len).add(p.y.mul((dz * Math.PI * 2) / len)).add(time.mul(rate)).add(phase)));
  const a = w(0.8, 0.6, 5.1, 0.9, 0).mul(0.42);
  const b = w(-0.35, 0.94, 3.3, 1.3, 1.7).mul(0.34);
  const c = w(0.98, -0.2, 9.7, 0.55, 4.1).mul(0.5);
  const e = w(0.2, 0.98, 1.7, 2.1, 2.9).mul(0.22);
  return cast<V2>(vec2(a.mul(0.8).sub(b.mul(0.35)).add(c), a.mul(0.6).add(b).add(e).add(c.mul(-0.2))).mul(chop));
}

/** How far up the eye ray from the water a mirrored dot hangs, so that the surface does not cut it in half. */
const LIFTED = 0.965;

export interface Mirrored {
  /** Where its picture is drawn. */
  readonly at: V3;
  /** Distance from the eye to that place. */
  readonly distance: F;
  /** Share of its light that the water gives back at that angle. */
  readonly share: F;
}

/**
 * The picture on the river of something far away in the unit direction `d`: the eye ray is turned
 * down and met with the water's level, where the mirrored dot is drawn. The banks and the plain hide
 * it wherever there is no water, by their depth alone. `nod` tilts the surface (radians) and moves
 * the picture up and down as ripples do.
 */
export function onWater(g: Giants, d: V3, nod: F): Mirrored {
  const eye = cast<V3>(cameraPosition);
  const down = cast<F>(d.y.add(nod).max(0.02));
  const reach = eye.y.sub(g.valley.river.level).div(down).mul(LIFTED);
  const at = cast<V3>(eye.add(vec3(d.x, down.negate(), d.z).mul(reach)));
  // Fresnel's law for water, after Schlick.
  const share = cast<F>(float(1).sub(down.clamp(0, 1)).pow(5).mul(0.98).add(0.02));
  return { at, distance: cast<F>(reach), share };
}

/**
 * How far the moving surface tips the picture of the direction `d` (radians): the slow ripples,
 * and the rings of the giants' feet, which break the mirrored stars and the mirrored comet up for a
 * moment. `ripple` and `rings` are their strengths.
 */
export function waterNod(g: Giants, d: V3, time: F, ripple: F, rings: F): F {
  const p = cast<V2>(onWater(g, d, cast<F>(float(0))).at.xz);
  const slope = calmSlope(p, time, ripple).add(ringSlope(g, p, time).mul(rings));
  return cast<F>(dot(slope, d.xz.div(length(d.xz).add(1e-4))));
}

// ------------------------------------------------------------------------------------------------
// What passes over the plain

/**
 * The light of a clear in the meadow: it comes with the host's front (`clearFront`), but stays in
 * the leaves for a while when the front has passed, and a small clear is seen as well as a large
 * one: it only reaches less far. Seconds before the front in which the light rises, seconds in which
 * it fades behind it, and the power that lifts the small ones.
 */
export const PASSING = { lead: 0.15, after: 0.8, lift: 0.45 } as const;

/** That light at a place `x` of the way out (0 the board .. 1 the horizon, evenly on the screen), `age` seconds after a clear. */
export function passingLight(x: number, age: number, strength: number, reach: number, travel: number): number {
  if (strength <= 0) return 0;
  const since = age - x * travel;
  const band = since > 0 ? Math.exp(-since / PASSING.after) : Math.exp(-((since / PASSING.lead) ** 2));
  return band * Math.pow(strength, PASSING.lift) * (1 - ramp(reach * 0.7, reach * 1.1, x));
}

/** The same in the shader, summed over the fronts under way; as much of it as the player's settings leave. */
export function frontLight(at: V3, time: F): F {
  const shape = frameUniforms.waveShape;
  const x = cast<F>(log(max(length(at.sub(frameUniforms.waveOrigin)), shape.x).div(shape.x)).mul(shape.y));
  let sum = cast<F>(float(0));
  for (const slot of [frameUniforms.wave0, frameUniforms.wave1, frameUniforms.wave2, frameUniforms.wave3]) {
    const since = time.sub(slot.x).sub(x.div(shape.z));
    const band = mix(exp(max(since, 0).div(-PASSING.after)), exp(sq(since.min(0).div(PASSING.lead)).negate()), step(since, 0));
    const reaches = float(1).sub(smoothstep(slot.z.mul(0.7), slot.z.mul(1.1).add(1e-4), x));
    sum = cast<F>(sum.add(band.mul(pow(max(slot.y, 1e-6), PASSING.lift)).mul(reaches).mul(step(1e-3, slot.y))));
  }
  return cast<F>(sum.min(1.4).mul(frameUniforms.waveLight));
}

/** A stem pushed aside swings out and settles: how fast it swings (radians a second) and how soon it is still (s). */
export const SWING = { rate: 4.6, fade: 0.62, gain: 1.55, spread: 24 } as const;

/** Lean of a stem `age` seconds after a step beside it: out at once, back past the upright, and to rest. Mirrored below. */
export const swing = (age: number): number => (age <= 0 ? 0 : Math.exp(-age / SWING.fade) * Math.sin(age * SWING.rate) * SWING.gain);

/** How far a step of weight 1 reaches (units). */
export const STEP_REACH = 7.5;

/** The lean (x, z; about 1 at most for each step) that the last heavy steps give what stands at `p`. */
export function stepLean(g: Giants, p: V2, time: F): V2 {
  let sum = cast<V2>(vec2(0, 0));
  for (let i = 0; i < NEAR_STEPS; i++) {
    const s = g.u.steps.element(int(i));
    const to = p.sub(s.xy);
    const d = length(to).add(0.05);
    const age = time.sub(s.z).sub(d.div(SWING.spread)).max(0);
    const lean = exp(age.div(-SWING.fade)).mul(sin(age.mul(SWING.rate))).mul(SWING.gain);
    const q = d.div(s.w.mul(0.55).add(0.45).mul(STEP_REACH));
    sum = cast<V2>(sum.add(to.div(d).mul(lean).mul(exp(q.mul(q).negate())).mul(s.w)));
  }
  return sum;
}

/** The tremor of a heavy step in the leaves: how fast it runs out and how far (units), how wide it is, how soon it is gone (s). */
export const TREMOR = { rate: 2.3, reach: 11, width: 1.5, life: 0.6 } as const;

/** Light of that tremor `d` units from a step of weight 1, `age` seconds after it: the dew shaken off the leaves, first where the foot came down, then in a soft ring that runs out and is gone. */
export function tremorLight(d: number, age: number): number {
  if (age <= 0) return 0;
  const front = (1 - Math.exp(-age * TREMOR.rate)) * TREMOR.reach;
  const ring = Math.exp(-(((d - front) / (TREMOR.width + front * 0.12)) ** 2));
  return ring * Math.exp(-age / TREMOR.life) * ramp(0, 0.09, age);
}

/** The same in the shader, of the last heavy steps. */
export function tremor(g: Giants, p: V2, time: F): F {
  let sum = cast<F>(float(0));
  for (let i = 0; i < NEAR_STEPS; i++) {
    const s = g.u.steps.element(int(i));
    const age = time.sub(s.z).max(0);
    const front = float(1).sub(exp(age.mul(-TREMOR.rate))).mul(s.w.mul(0.45).add(0.55)).mul(TREMOR.reach);
    const ring = exp(sq(length(p.sub(s.xy)).sub(front).div(front.mul(0.12).add(TREMOR.width))).negate());
    sum = cast<F>(sum.add(ring.mul(exp(age.div(-TREMOR.life))).mul(smoothstep(0, 0.09, age)).mul(s.w)));
  }
  return cast<F>(sum.min(1.3));
}

/** What a passing giant does to the air and the plants around it at a point. */
export interface Parted {
  /** Out of its way (units on the ground plane). */
  readonly push: V2;
  /** 1 where its body is, 0 beyond it. */
  readonly body: F;
  /** 1 right behind it, fading along its track. */
  readonly wake: F;
}

/**
 * The giants part what they walk through: `first` and `count` pick the walkers to ask (a dot asks
 * only for those of the herd whose track it lies on, or all of them).
 */
export function parted(g: Giants, p: V2, time: F, first: Node<'int'>, count: number): Parted {
  let push = cast<V2>(vec2(0, 0));
  let body = cast<F>(float(0));
  let wake = cast<F>(float(0));
  for (let i = 0; i < count; i++) {
    const w = g.u.walkers.element(cast<Node<'int'>>(first.add(int(i))));
    const b = g.u.bodies.element(cast<Node<'int'>>(first.add(int(i))));
    const half = length(w.zw).add(1e-3);
    const ahead = w.zw.div(half);
    const rel = p.sub(w.xy);
    const along = dot(rel, ahead);
    const across = rel.x.mul(ahead.y).sub(rel.y.mul(ahead.x));
    // Nearest point of the body's line, and the way from it.
    const out = rel.sub(ahead.mul(clamp(along, half.negate(), half)));
    const d = length(out).add(0.05);
    const inside = cast<F>(smoothstep(b.x.mul(1.9), b.x.mul(0.5), d).mul(b.y));
    // Behind it the air closes again in two rows of slow eddies.
    const past = half.negate().sub(along).max(0);
    const trail = exp(past.div(half.mul(-3.4))).mul(step(along, half.negate())).mul(exp(sq(across.div(b.x.mul(1.5))).negate())).mul(b.y);
    const eddy = sin(past.div(b.x.mul(0.95)).sub(time.mul(1.3)).add(across.sign().mul(1.2)));
    push = cast<V2>(push.add(out.div(d).mul(inside).mul(b.x)).add(vec2(ahead.y, ahead.x.negate()).mul(eddy.mul(trail).mul(b.x).mul(0.42))));
    body = cast<F>(max(body, inside));
    wake = cast<F>(max(wake, trail));
  }
  return { push, body, wake };
}

/** The wave through the ground comes from this far away to this near (units from the eye). */
export const GROUND_WAVE = { from: 620, to: 26 } as const;
/** It is all over after this many times the seconds it takes to the player. */
export const WAVE_OVER = 1.9;

/**
 * The wave after a QUAD at a point `d` units from the player: 0 before it comes, 1 as it passes,
 * then a long tail. It comes in at an even pace on the screen, as the clear fronts go out.
 */
export function groundWave(g: Giants, d: F, time: F): F {
  const w = cast<V4>(g.u.wave);
  const span = Math.log(GROUND_WAVE.from / GROUND_WAVE.to);
  const share = time.sub(w.x).div(w.z);
  // 0 at the horizon, 1 at the player's feet; how far the front is past this point.
  const here = float(GROUND_WAVE.from).div(d.max(GROUND_WAVE.to)).log().div(span);
  const past = share.sub(here);
  const ahead = exp(sq(past.div(0.045)).negate());
  const behind = exp(past.max(0).div(-0.17));
  const front = mix(ahead, behind, step(0, past));
  return cast<F>(front.mul(w.y).mul(step(0, share)).mul(smoothstep(WAVE_OVER, 1.3, share)));
}

/** The meadow's own wind: slow swells that travel over it the way the wind blows, with eddies in them. About 1 at most. */
export function meadowWind(p: V2, time: F): V2 {
  const along = p.x.mul(WIND.x).add(p.y.mul(WIND.z));
  const across = p.x.mul(-WIND.z).add(p.y.mul(WIND.x));
  const swell = sin(along.mul(0.098).sub(time.mul(0.62)).add(sin(across.mul(0.047).add(time.mul(0.11))).mul(1.8)));
  const gust = sq(swell.mul(0.5).add(0.5)).mul(0.9);
  const eddies = currents(cast<V3>(vec3(p.x.div(21), time.mul(0.05), p.y.div(21))), cast<F>(time.mul(1.4)));
  return cast<V2>(vec2(gust.mul(WIND.x).add(eddies.x.mul(0.5)), gust.mul(WIND.z).add(eddies.z.mul(0.5))));
}

/** For arrays of free values a dot: four numbers at once. */
export function put4(into: Float32Array, i: number, x: number, y: number, z: number, w: number): void {
  into[i * 4] = x;
  into[i * 4 + 1] = y;
  into[i * 4 + 2] = z;
  into[i * 4 + 3] = w;
}
export function put3(into: Float32Array, i: number, x: number, y: number, z: number): void {
  into[i * 3] = x;
  into[i * 3 + 1] = y;
  into[i * 3 + 2] = z;
}

/** Where a dot of a plant is now: bent by the wind, by steps, by whoever passes, and by the waves that cross the meadow. */
export function bent(g: Giants, home: V3, foot: V2, free: F, reach: F, asks: F, phase: F, time: F, s: Sway): V3 {
  const out = cast<V2>(normalize(foot.sub(cameraPosition.xz)));
  const far = cast<F>(length(foot.sub(cameraPosition.xz)));
  const near = parted(g, foot, time, int(asks), ASKED);
  const lean = meadowWind(cast<V2>(foot.add(home.xz.sub(foot).mul(0.35))), time)
    .mul(s.wind)
    .add(stepLean(g, foot, time).mul(s.step))
    .add(near.push.mul(s.body))
    .add(out.mul(clearFrontMotion(home).mul(s.clear)))
    .sub(out.mul(groundWave(g, far, time).mul(s.wave)));
  // However hard it is pushed, a stem only bends so far.
  const much = length(lean).add(1e-4);
  const held = cast<V2>(lean.div(much).mul(float(1).sub(much.mul(-1.35).exp()).mul(0.9)));
  const bend = free.mul(reach);
  const flutter = sin(time.mul(phase.mul(0.31).add(1.7)).add(phase.mul(7)).add(home.y.mul(1.9))).mul(free.mul(0.035));
  const down = held.x.mul(held.x).add(held.y.mul(held.y)).mul(-0.42).mul(bend);
  return cast<V3>(home.add(vec3(held.x.mul(bend).add(flutter), down.sub(near.body.mul(bend).mul(0.35)), held.y.mul(bend).add(flutter.mul(0.6)))));
}
