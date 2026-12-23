/**
 * The comet, by the physics that shapes a real one.
 *
 * A comet's dust tail is not a flame behind a torch. Grains of every size leave the nucleus slowly;
 * from then on sunlight pushes each of them away from the sun with a constant share (`beta`) of the
 * sun's pull, more for fine grains, less for coarse ones, while the comet goes on along its orbit
 * and leaves them behind. In the frame that travels with the comet a grain of age `t` is therefore
 * at (Bessel and Bredikhin's closed form)
 *
 *     along  = 1/2 · beta · g · t²            straight away from the sun
 *     across = 1/3 · beta · g · w · t³        back along the orbit (w: how fast the comet turns about the sun)
 *
 * Grains of one `beta` lie on a curve (a syndyne), grains of one age on a straight line through the
 * nucleus (a synchrone), and all of them together fill the broad curved fan. When larger grains
 * crumble on the way, their pieces, now of many sizes, are combed out into the thin parallel
 * streaks called striae: the same two lines once more, from the place and the moment of the break.
 *
 * Ions are another matter: the solar wind carries them straight back at hundreds of kilometres a
 * second, in a narrow blue tail of a few rays with kinks and knots that run outward along it.
 *
 * Everything here is written in the comet's own frame and in units of `reach`, the way an ordinary
 * grain (`beta` 1) is driven in its lifetime: `x` away from the sun, `y` back along the orbit; ages
 * are shares of that lifetime. `comet.ts` mirrors `grainPlace`, `grainAge` and `ionPlace` in TSL
 * from the same constants. Pure TypeScript.
 */

import { ramp, smooth } from './valley';

export interface Place {
  x: number;
  y: number;
}

/** What a dust grain is, for `grainPlace`. */
export interface Grain {
  /** Radiation pressure on it (or on the grain it broke from), as a share of the sun's pull. */
  readonly beta: number;
  /** How much more its own is, since the break (0 for a grain that never broke). */
  readonly excess: number;
  /** Age at which it broke off (share of the lifetime). */
  readonly broke: number;
  /** The slow velocity it left the nucleus with, in units of `reach` a lifetime. */
  readonly vx: number;
  readonly vy: number;
}

/**
 * A grain's place at `age` (0..1). `curl` is the angle the orbit turns in one lifetime (radians):
 * how much the tail bends.
 */
export function grainPlace(age: number, g: Grain, curl: number, out: Place = { x: 0, y: 0 }): Place {
  const since = Math.max(0, age - g.broke);
  out.x = g.vx * age + g.beta * age * age + g.excess * since * since;
  out.y = g.vy * age + ((2 * curl) / 3) * (g.beta * age * age * age + g.excess * since * since * since);
  return out;
}

/**
 * A grain's age from its phase (0..1), which advances evenly. Released at an even rate and seen at
 * one instant, grains crowd at the head and are few at the far end, too few to draw a tail with:
 * the phase is stretched, so that they spread along it. Every grain still lies exactly where its
 * age puts it; only the pace of the outflow is evened.
 */
export const AGE_POWER = 0.78;
export const grainAge = (phase: number, life: number): number => life * Math.pow(phase, AGE_POWER);

/** Angle of a synchrone (grains of one age) from the direction away from the sun, radians. */
export const synchroneAngle = (age: number, curl: number): number => Math.atan((2 * curl * age) / 3);

/** The rays of the ion tail: angle from the sun's direction (degrees) and share of its light. */
export const ION_RAYS: readonly { readonly angle: number; readonly light: number }[] = [
  { angle: 0, light: 1 },
  { angle: 1.5, light: 0.7 },
  { angle: -1.3, light: 0.6 },
  { angle: 2.9, light: 0.4 },
  { angle: -2.6, light: 0.34 },
];

/** Two waves run out along the ion tail: waves in its length, how many a minute pass a point, share of the amplitude. */
export const ION_WAVES = [
  { count: 1.9, rate: 2.6, share: 0.68 },
  { count: 4.7, rate: 7.1, share: 0.32 },
] as const;

/**
 * An ion's place, `s` (0..1) along the tail, on the ray at `angle` degrees with random phase `own`
 * (turns), at `time` seconds. `kink`: how far the waves throw the tail sideways at its end.
 */
export function ionPlace(s: number, angle: number, own: number, kink: number, time: number, out: Place = { x: 0, y: 0 }): Place {
  const x = Math.pow(s, 1.12);
  let wave = 0;
  for (const w of ION_WAVES) wave += w.share * Math.sin(Math.PI * 2 * (w.count * s - (w.rate * time) / 60 + own * w.count));
  out.x = x;
  out.y = x * Math.tan((angle * Math.PI) / 180) + kink * Math.pow(s, 1.35) * wave;
  return out;
}

// ------------------------------------------------------------------------------------------------
// Growth

export interface Growth {
  /** Length scale of the dust tail, share of its full reach. */
  tail: number;
  /** The ion tail: how much of it has lit up. */
  ion: number;
  /** Radius of the coma, share of its full size. */
  coma: number;
  /** Share of the grains that are there to be seen. */
  grains: number;
  /** Light of one grain, share of its full light. */
  light: number;
}

/**
 * The comet at `growth` (0 the first night's smudge .. 1 the last morning): at 0.2 a short tail, at
 * 0.5 both tails, at 0.8 a third of the sky. Every part of it only ever grows.
 */
export function growthOf(growth: number, out: Growth = { tail: 0, ion: 0, coma: 0, grains: 0, light: 0 }): Growth {
  const g = Math.min(1, Math.max(0, growth));
  out.tail = 0.022 + 0.978 * (0.35 * g + 0.65 * smooth(g));
  out.ion = ramp(0.24, 0.62, g);
  out.coma = 0.3 + 0.7 * smooth(g);
  out.grains = 0.05 + 0.95 * Math.pow(0.4 * g + 0.6 * smooth(g), 1.15);
  out.light = 0.3 + 0.7 * ramp(0, 0.55, g);
  return out;
}

/**
 * How far the comet has come, 0..1. In a game with a goal it follows the run's progress alone.
 * Where there is no progress to follow (the menus, an endless run) it follows the daylight, up to
 * `resting`, its size without a run.
 */
export function cometGrowth(progress: number, daylight: number, resting: number): number {
  const p = Math.min(1, Math.max(0, progress));
  const free = 1 - ramp(0, 0.03, p);
  return Math.max(p, resting * smooth(daylight) * free);
}

/**
 * The comet's size as the player sees it: it follows `cometGrowth` softly, so that a clear that
 * moves the run on by a tenth is a comet that swells for a few seconds. Within a run it never
 * shrinks; when a new night begins (progress or daylight fall back) it is small again.
 */
export class GrowthClock {
  value = Number.NaN;
  private progress = 0;
  private daylight = 0;
  private held = 0;

  update(progress: number, daylight: number, resting: number, dt: number, seconds: number): number {
    if (progress < this.progress - 0.02 || daylight < this.daylight - 0.02) {
      this.held = 0;
      this.progress = progress;
      this.daylight = daylight;
    }
    this.progress = Math.max(this.progress, progress);
    this.daylight = Math.max(this.daylight, daylight);
    this.held = Math.max(this.held, cometGrowth(progress, daylight, resting));
    // The first frame shows it as it is.
    if (Number.isNaN(this.value)) this.value = this.held;
    this.value += (this.held - this.value) * (1 - Math.exp(-dt / Math.max(1e-3, seconds)));
    return this.value;
  }
}

// ------------------------------------------------------------------------------------------------
// The grains

/** Free values of the dust's dots, four and four, as `comet.ts` reads them. */
export interface DustLayout {
  readonly count: number;
  /** phase, beta, excess, age at the break. */
  readonly a: Float32Array;
  /** velocity x and y, share of a lifetime it lives, own light. */
  readonly b: Float32Array;
  /** Diameter, relative. */
  readonly size: Float32Array;
}

export interface DustOptions {
  readonly count: number;
  /** Share of the grains that belong to striae, and how many striae there are. */
  readonly striae: { readonly share: number; readonly count: number; readonly length: number };
  /** Share of the grains that make the coma. */
  readonly coma: number;
  /** The sun's push on the grains, from the coarsest to the finest (share of its pull). */
  readonly beta: readonly [number, number];
  /** Width the ordinary grains' own velocities give the tail. */
  readonly spread: number;
  /** The dust too fine to be seen grain by grain: a share of the dots is drawn large and faint, `size` times as wide and with `light` of an ordinary one's light. */
  readonly haze: { readonly share: number; readonly size: number; readonly light: number };
}

/**
 * Lays out the dust. The grains' order is random, so any first part of it is a fair (thinner)
 * comet: the picture on the water is drawn from such a part.
 */
export function layDust(o: DustOptions, rand: () => number): DustLayout {
  const n = Math.max(1, Math.round(o.count));
  const a = new Float32Array(n * 4);
  const b = new Float32Array(n * 4);
  const size = new Float32Array(n);
  const gauss = (): number => (rand() + rand() + rand() + rand() - 2) * 0.87;
  const striae = Array.from({ length: Math.max(1, o.striae.count) }, (_, i, all = Math.max(1, o.striae.count)) => ({
    // Evenly apart along the outflow, so that there are always some to be seen, but not in step.
    phase: (i + 0.2 + 0.6 * rand()) / all,
    beta: 0.3 + 0.75 * rand(),
    broke: 0.3 + 0.28 * rand(),
    light: 0.42 + 0.5 * rand(),
    length: o.striae.length * (0.5 + 0.5 * rand()),
  }));
  for (let i = 0; i < n; i++) {
    const kind = rand();
    if (kind < o.coma) {
      // The coma: grains thrown off on all sides and driven back by the light, a fountain whose
      // near side stands towards the sun. They live a fraction of the tail's lifetime.
      const angle = rand() * Math.PI * 2;
      const speed = Math.pow(rand(), 0.75);
      a[i * 4] = rand();
      a[i * 4 + 1] = 0.25 + 0.35 * rand();
      a[i * 4 + 3] = 1;
      b[i * 4] = Math.cos(angle) * speed;
      b[i * 4 + 1] = Math.sin(angle) * speed;
      b[i * 4 + 2] = -(0.34 + 0.26 * rand());
      b[i * 4 + 3] = 0.5 + 0.7 * rand();
      size[i] = 0.7 + 0.6 * rand();
    } else if (kind < o.coma + o.striae.share) {
      const s = striae[Math.floor(rand() * striae.length)] as (typeof striae)[number];
      a[i * 4] = (s.phase + gauss() * 0.005 + 1) % 1;
      a[i * 4 + 1] = s.beta * (1 + gauss() * 0.012);
      a[i * 4 + 2] = (rand() * 1.12 - 0.12) * s.length;
      a[i * 4 + 3] = s.broke;
      b[i * 4] = gauss() * 0.011;
      b[i * 4 + 1] = gauss() * 0.011;
      b[i * 4 + 2] = 1;
      b[i * 4 + 3] = s.light * (0.8 + 0.5 * rand());
      size[i] = 0.62 + 0.4 * rand();
    } else {
      // Ordinary grains, as many of each size as of twice that size: the coarse stay near the head and
      // trail behind it, the fine are driven far out while they are young, and between them they
      // open the fan. The phases crowd a little, as an active nucleus smokes in bouts: broad
      // brighter bands that travel outward with the dust.
      let phase = rand();
      phase += (0.028 * Math.sin(phase * Math.PI * 2 * 5) + 0.012 * Math.sin(phase * Math.PI * 2 * 13 + 1)) * 0.8;
      a[i * 4] = (phase + 1) % 1;
      a[i * 4 + 1] = o.beta[0] * Math.pow(o.beta[1] / o.beta[0], Math.pow(rand(), 0.62));
      a[i * 4 + 3] = 1;
      const wide = o.spread * (0.35 + 0.65 * Math.sqrt(a[i * 4 + 1] as number));
      b[i * 4] = gauss() * wide;
      b[i * 4 + 1] = gauss() * wide;
      b[i * 4 + 2] = 1;
      const large = rand();
      b[i * 4 + 3] = 0.45 + 0.75 * rand();
      size[i] = large > 0.94 ? 1.4 + 0.6 * rand() : 0.55 + 0.75 * rand();
      if (rand() < o.haze.share) {
        // It keeps to the middle of the tail: alone at its edge a large dot would be a disc.
        a[i * 4 + 1] = o.beta[0] * Math.pow(o.beta[1] / o.beta[0], 0.4 + 0.5 * rand());
        b[i * 4] = gauss() * o.spread * 0.4;
        b[i * 4 + 1] = gauss() * o.spread * 0.4;
        b[i * 4 + 3] = o.haze.light * (0.6 + 0.6 * rand());
        size[i] = o.haze.size * (0.6 + 0.7 * rand());
      }
    }
  }
  return { count: n, a, b, size };
}
