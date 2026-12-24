import { smooth } from './optics';

/**
 * How the dots of the world move, in plain numbers. Every formula here is evaluated once per dot in
 * the vertex shader of the layer it belongs to, from the same constants (glints.ts, smoke.ts,
 * spindrift.ts, dust.ts, puffs.ts); the functions are the reference the tests hold them to.
 */
const fract = (x: number): number => x - Math.floor(x);

/** Whatever travels goes at a third of its speed for a player who has asked for less motion; crystals only turn more slowly. */
export const calmOf = (reducedMotion: boolean): number => (reducedMotion ? 1 / 3 : 1);
export const turningOf = (reducedMotion: boolean): number => (reducedMotion ? 0.6 : 1);

// ------------------------------------------------------------------------------------- glints

/**
 * A crystal flashes when its slow tumbling brings its faces to the right angle: a narrow peak once a
 * turn. `turn` is counted in turns; the peak stands in the middle of each, so between two turns the
 * dot is dark and may become another crystal without anyone seeing it.
 */
export function glint(turn: number, width: number): number {
  const x = (fract(turn) - 0.5) / width;
  return Math.exp(-x * x);
}
/** Mean light of a glint over a turn (width well below 1). */
export const glintMean = (width: number): number => width * Math.sqrt(Math.PI);

// ------------------------------------------------------------------------------------- sea smoke

/** Share of a wisp's path that follows the wind at once; the rest comes as it rises into faster air. */
export const LEAN = 0.3;

/** A dot of sea smoke at `age` 0..1 of its life: how high it has risen, how far the wind has carried it (0..1 of the whole), and how much of it is seen. */
export function smokeAt(age: number): { rise: number; lean: number; seen: number } {
  return {
    rise: age * (1.5 - 0.5 * age),
    lean: LEAN * age + (1 - LEAN) * age * age,
    seen: smooth(0, 0.12, age) * (1 - smooth(0.42, 1, age)),
  };
}

// ------------------------------------------------------------------------------------- spindrift

/** Share of a ribbon's length over which drifting snow appears at its start and settles at its end. */
export const RIBBON_ENDS = [0.14, 0.2] as const;

/** Where on its ribbon a dot is (0..1) after the wind has blown `travel` units, and how much of it is seen there. */
export function ribbonAt(phase: number, pace: number, travel: number, length: number): { along: number; seen: number } {
  const along = fract(phase + (travel * pace) / length);
  return { along, seen: smooth(0, RIBBON_ENDS[0], along) * (1 - smooth(1 - RIBBON_ENDS[1], 1, along)) };
}

// ------------------------------------------------------------------------------------- diamond dust lifted by a clear

/** Seconds a front takes to lift the dust it passes. */
export const LIFT_RISE = 1.1;
/** Share of the time in the air after which it begins to sink. */
export const LIFT_HANG = 0.22;

/** Height (0..1) of dust `age` seconds after the front has passed, back on the ice after `hang` seconds. */
export function liftAt(age: number, hang: number): number {
  if (age <= 0 || age >= hang) return 0;
  return (1 - Math.exp(-age / LIFT_RISE)) * (1 - smooth(LIFT_HANG * hang, hang, age));
}

/** Seconds after the clear at which its front reaches a distance: the same front as the world's `clearFront`. */
export function arrival(distance: number, near: number, far: number, travel: number): number {
  return (Math.log(Math.max(distance, near) / near) / Math.log(far / near)) * travel;
}

/** What a clear of so many lines lifts: how much of the dust (0..1), and how far out (share of the front's way). */
const LIFTS = [
  [0, 0],
  [0.38, 0.62],
  [0.55, 0.74],
  [0.75, 0.88],
  [1, 1.05],
] as const;

/**
 * What a clear does to the dust: how much of it goes up, how far out and how high (1: all the way).
 * `limit` is the engine's own measure of how much a front may move things (`frameUniforms.waveMotion`:
 * less for a small clear, under reduced motion and with calm world events, none when they are off).
 */
export function liftOf(lines: number, limit: number): { share: number; reach: number; height: number } {
  const n = Math.min(4, Math.max(1, Math.round(lines)));
  const [share, reach] = LIFTS[n]!;
  return { share, reach, height: (0.55 + 0.45 * (n / 4)) * Math.min(1.1, Math.max(0, limit)) };
}

// ------------------------------------------------------------------------------------- light that runs through the ice

/**
 * A clear sends its light through the ice, as a landing fills the glass of a block: it comes out
 * where the ice is broken. It runs with the world's clear front but stays a while behind it, and a
 * small clear is seen as well as a large one, only less far. Seconds before the front in which it
 * rises, seconds in which it fades behind it, and the power that lifts the small ones.
 */
export const PASSING = { lead: 0.17, after: 0.9, lift: 0.45 } as const;

/** That light at `way` (0 the board .. 1 the horizon, evenly on the screen), `age` seconds after a clear. */
export function passingLight(way: number, age: number, strength: number, reach: number, travel: number): number {
  if (strength <= 0) return 0;
  return swell(age - way * travel, PASSING.lead, PASSING.after) * strength ** PASSING.lift * (1 - smooth(reach * 0.7, reach * 1.1, way));
}

/** A landing sends a small light out through the ice under the board: how fast it runs and how far it gets (world units), how long it rises and how soon it is gone (s). */
export const STRIKE = { speed: 44, reach: 20, lead: 0.1, after: 0.6 } as const;

/** That light `distance` from the place on the ice under the piece, `age` seconds after it has landed. */
export const strikeLight = (distance: number, age: number, strength: number): number => (strength <= 0 ? 0 : strength * swell(age - distance / STRIKE.speed, STRIKE.lead, STRIKE.after) * Math.exp(-distance / STRIKE.reach));

/** Light that rises before its moment and drains after it. */
const swell = (since: number, lead: number, after: number): number => (since > 0 ? Math.exp(-since / after) : Math.exp(-((since / lead) ** 2)));

/** Tells landings from the game's events. A hard drop counts by its height; the lock that follows it at once is the same landing. */
export class Landings {
  private dropped = -Infinity;
  /** `gentle`: strength of a piece that is only set down. */
  constructor(private readonly gentle: number) {}
  /** Strength (0..1) of the landing this event stands for; 0: it is none, or it has been counted. */
  of(e: { readonly kind: string; readonly rows?: number }, now: number): number {
    if (e.kind === 'hardDrop') {
      this.dropped = now;
      return this.gentle + (1 - this.gentle) * Math.min(1, (e.rows ?? 0) / 14);
    }
    return e.kind === 'lock' && Math.abs(now - this.dropped) > 0.08 ? this.gentle : 0;
  }
}

// ------------------------------------------------------------------------------------- the calm middle

/**
 * How far the middle of the picture may shine (0: it keeps quiet for the board .. 1: nobody plays).
 * No layer is told that there is no board, but the menus show a world in full light, with no way
 * made and nothing stacked: when that has lasted a moment the calm lifts, slowly, and it is back at
 * once when a run begins.
 */
export function restOf(rest: number, dt: number, s: { readonly daylight: number; readonly progress: number; readonly stackHeight: number }): number {
  const idle = s.daylight > 0.98 && s.progress <= 0 && s.stackHeight < 0.02;
  return Math.min(1, Math.max(0, rest + (idle ? dt / 3 : -dt / 0.7)));
}

// ------------------------------------------------------------------------------------- a puff of powder

/** A grain of powder snow `age` seconds after a landing: how far out it has blown (0..1), how high (0..1), how much of it is seen. */
export function puffAt(age: number, life: number): { out: number; up: number; seen: number } {
  if (age <= 0 || age >= life) return { out: 0, up: 0, seen: 0 };
  const t = age / life;
  return { out: 1 - Math.exp(-3.4 * t), up: (1 - Math.exp(-9 * t)) * (1 - t) ** 1.4, seen: smooth(0, 0.05, t) * (1 - smooth(0.35, 1, t)) };
}

/** Where on the near ice a landing in `column` (0..10) blows its puff: the same side, just outside the calm middle. */
export function puffPlace(column: number, inner: number, outer: number): number {
  const x = Math.min(1, Math.max(-1, (column - 5) / 5));
  const side = x < 0 ? -1 : 1;
  return side * (inner + (outer - inner) * Math.abs(x));
}

// ------------------------------------------------------------------------------------- a whale breathing

/** How a whale lies at one moment, in its own lengths: its middle's way forward and height above the water, its pitch (radians, nose up) and how that turns along the body towards the head. */
export interface WhalePose {
  forward: number;
  height: number;
  pitch: number;
  bend: number;
}

/**
 * One breath: it rises, its head breaks the surface and it blows, its back slides over, it arches,
 * and as it goes down steeply its flukes lift clear of the water and slip under. Times in seconds.
 */
const BREATH: readonly (readonly [time: number, forward: number, height: number, pitch: number, bend: number])[] = [
  [0, 0, -0.34, 15, -0.1],
  [1.5, 0.15, -0.07, 9, -0.25],
  [3.1, 0.37, -0.05, -2, -0.5],
  [4.8, 0.58, -0.035, -20, -1.3],
  [6.4, 0.75, -0.22, -52, -0.95],
  [7.9, 0.85, -0.45, -76, -0.35],
  [9.9, 0.92, -0.86, -85, -0.1],
];
/** Seconds one breath takes, and when it blows. */
export const BREATH_TIME = BREATH[BREATH.length - 1]![0];
export const BLOW_AT = 1.35;
/** Where the blowhole is, forward of the body's middle, and where the head and the flukes end (body lengths). */
export const BLOWHOLE = 0.19;
export const HEAD = 0.32;
export const TAIL = -0.68;

/** The pose `t` seconds into a breath (smooth through the keys above: no joint in the movement shows). */
export function breathAt(t: number, out: WhalePose): WhalePose {
  const n = BREATH.length;
  let i = 0;
  while (i < n - 2 && t > BREATH[i + 1]![0]) i++;
  const a = BREATH[i]!;
  const b = BREATH[i + 1]!;
  const before = BREATH[Math.max(0, i - 1)]!;
  const after = BREATH[Math.min(n - 1, i + 2)]!;
  const span = b[0] - a[0];
  const x = Math.min(1, Math.max(0, (t - a[0]) / span));
  const through = (k: 1 | 2 | 3 | 4): number => {
    const m0 = i === 0 ? (b[k] - a[k]) / span : (b[k] - before[k]) / (b[0] - before[0]);
    const m1 = i === n - 2 ? (b[k] - a[k]) / span : (after[k] - a[k]) / (after[0] - a[0]);
    const x2 = x * x;
    const x3 = x2 * x;
    return a[k] * (2 * x3 - 3 * x2 + 1) + m0 * span * (x3 - 2 * x2 + x) + b[k] * (3 * x2 - 2 * x3) + m1 * span * (x3 - x2);
  };
  out.forward = through(1);
  out.height = through(2);
  out.pitch = (through(3) * Math.PI) / 180;
  out.bend = through(4);
  return out;
}

/**
 * Where a point of the body is in that pose: `along` it (body lengths, towards the head) and `above`
 * its middle line. The body is bent into an arc of a circle, so nothing of it stretches.
 */
export function bodyAt(pose: WhalePose, along: number, above: number): [forward: number, height: number] {
  const angle = pose.pitch + pose.bend * along;
  // The arc's end by its chord: as long as sin(half)/half of the way, at the mean angle.
  const half = (pose.bend * along) / 2;
  const chord = along * (Math.abs(half) < 1e-3 ? 1 : Math.sin(half) / half);
  const mean = pose.pitch + half;
  return [pose.forward + Math.cos(mean) * chord - Math.sin(angle) * above, pose.height + Math.sin(mean) * chord + Math.cos(angle) * above];
}

/** A drop of its breath `age` seconds after it was blown out: how high (0..1), how far spread (0..1), and how much of it is seen. It is ice before it falls. */
export function blowAt(age: number, life: number): { up: number; out: number; seen: number } {
  if (age <= 0 || age >= life) return { up: 0, out: 0, seen: 0 };
  const t = age / life;
  return { up: (1 - Math.exp(-age / 0.42)) * (1 - 0.35 * t * t), out: 0.12 + 0.88 * (1 - Math.exp(-age / 1.5)), seen: smooth(0, 0.04, t) * (1 - smooth(0.3, 1, t)) };
}
