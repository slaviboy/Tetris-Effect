/**
 * The storm in plain numbers: how far away its wall stands, how much sand is in the air and how hard
 * it blows, by how far the run has come; the gusts that run over the land; and the light that wakes
 * inside the wall. Everything the shaders draw follows from here, and it can be tested without them.
 *
 * The course of a run: at night the wall stands on the horizon and shows itself by the lightning
 * inside it. While the morning comes it grows until it towers over the land in the sun. At about two
 * thirds it comes over the board, for a while there is nothing but driving sand, then the air clears.
 */

export type Curve = readonly (readonly [number, number])[];

export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** A line through the points that never overshoots them: between two of them it only rises or only falls. */
export function along(points: Curve, x: number): number {
  const n = points.length;
  const at = (i: number): readonly [number, number] => points[i]!;
  if (x <= at(0)[0]) return at(0)[1];
  if (x >= at(n - 1)[0]) return at(n - 1)[1];
  let i = 0;
  while (x > at(i + 1)[0]) i++;
  const slope = (k: number): number => (at(k + 1)[1] - at(k)[1]) / (at(k + 1)[0] - at(k)[0]);
  const lean = (k: number): number => {
    if (k === 0 || k === n - 1) return 0;
    const [a, b] = [slope(k - 1), slope(k)];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const [x0, y0] = at(i);
  const [x1, y1] = at(i + 1);
  const h = x1 - x0;
  const t = (x - x0) / h;
  const [t2, t3] = [t * t, t * t * t];
  return y0 * (2 * t3 - 3 * t2 + 1) + lean(i) * h * (t3 - 2 * t2 + t) + y1 * (3 * t2 - 2 * t3) + lean(i + 1) * h * (t3 - t2);
}

export interface Course {
  /** How far ahead of the viewer the wall stands (units; less than nothing: it has gone over them). */
  readonly front: Curve;
  /** How much sand hangs in the air around the viewer, 0..1. */
  readonly dust: Curve;
  /** How hard it blows, 0..1. */
  readonly wind: Curve;
}

/** By how far the run has come (0..1). The menu's picture is taken at 0.6. */
export const COURSE: Course = {
  front: [
    [0, 1450],
    [0.3, 1150],
    [0.5, 880],
    [0.6, 740],
    [0.66, 440],
    [0.72, 40],
    [0.75, -260],
  ],
  dust: [
    [0.67, 0],
    [0.725, 1],
    [0.83, 0.92],
    [0.95, 0.1],
    [1, 0.03],
  ],
  wind: [
    [0, 0.36],
    [0.45, 0.5],
    [0.62, 0.72],
    [0.71, 1],
    [0.84, 0.95],
    [1, 0.4],
  ],
};

/** The hour (0 night .. 1 day) turned back into how far a run has come (`daylightTarget` of the host: smoothstep over the first 0.6). */
export const comeBy = (daylight: number): number => {
  const y = clamp01(daylight);
  return 0.6 * (0.5 - Math.sin(Math.asin(1 - 2 * y) / 3));
};

export interface Pace {
  /** The course never moves on faster than this (share of the course a second), so that a QUAD in a short run does not throw the wall over the board at once. */
  readonly fastest: number;
  /** Seconds it takes to catch up with the run, and to change its speed. */
  readonly follow: number;
  readonly ease: number;
  /** A run without an end: once it is day, the storm goes on by itself, this many seconds for its whole course … */
  readonly alone: number;
  /** … and after so many seconds of clear air the next one rises from the horizon, at this place of the course. */
  readonly rest: number;
  readonly again: number;
}
export const PACE: Pace = { fastest: 0.0135, follow: 5, ease: 1.4, alone: 420, rest: 45, again: 0.12 };

/**
 * Where the storm is on its course. It follows the run and never goes back; a new run, or the next
 * storm of a run without an end, begins with an empty horizon out of which the wall comes up.
 */
export class Storm {
  /** 0 on the horizon .. 0.6 towering .. 0.72 over the board .. 1 gone. */
  at: number;
  /** How much of the storm there is: falls to 0 when it has to begin anew, then comes up again. */
  here = 1;
  private speed = 0;
  private begun = false;
  private mostDay = 0;
  private rested = 0;
  private leaving: number | null = null;

  constructor(
    private readonly pace: Pace = PACE,
    start = 0.56,
  ) {
    this.at = start;
  }

  step(dt: number, progress: number, daylight: number): void {
    // Shown for the first time at night: the run has just begun.
    if (!this.begun) {
      this.begun = true;
      this.mostDay = daylight;
      if (progress > 0) this.at = progress;
      else if (daylight < 0.98) this.at = comeBy(daylight);
    }
    if (daylight < this.mostDay - 0.04) {
      // The light falls only when a run begins. The wall does not walk backwards: it is let go and stands on the horizon again.
      if (this.leaving === null && this.at > 0.03) this.leaving = 0;
      this.mostDay = daylight;
    } else if (this.leaving === null) this.mostDay = Math.max(this.mostDay, daylight);

    if (this.leaving !== null) {
      this.here = Math.max(0, this.here - dt / 0.9);
      if (this.here > 0) return;
      this.at = this.leaving;
      this.speed = 0;
      this.rested = 0;
      this.leaving = null;
      this.mostDay = daylight;
      return;
    }
    this.here = Math.min(1, this.here + dt / 4);

    let goal = Math.max(this.at, progress);
    if (progress <= 0) {
      goal = Math.max(goal, comeBy(daylight));
      if (daylight > 0.995) goal = Math.max(goal, Math.min(1, this.at + 1e-3));
    }
    const endless = progress <= 0 && daylight > 0.995;
    const wanted = endless ? 1 / this.pace.alone : Math.min(this.pace.fastest, (goal - this.at) / this.pace.follow);
    this.speed += (wanted - this.speed) * (1 - Math.exp(-dt / this.pace.ease));
    this.at = Math.min(endless ? 1 : Math.max(goal, this.at), this.at + this.speed * dt);
    if (this.at >= 1 && endless) {
      this.rested += dt;
      if (this.rested > this.pace.rest) this.leaving = this.pace.again;
    }
  }
}

// ---- Gusts

/** Gusts on their way over the land at a time. */
export const GUSTS = 4;
export const GUST = {
  /** Seconds a gust takes to rise and to die down again at a place it reaches. */
  rise: 0.9,
  fall: 3.4,
  /** What makes its strongest moment 1. */
  full: 2.26,
  /** Units a second it runs over the land. */
  speed: 46,
} as const;

/** How strongly a gust blows at a place `t` seconds after it got there. */
export const gustShape = (t: number): number => (t <= 0 ? 0 : (1 - Math.exp(-t / GUST.rise)) ** 2 * Math.exp(-t / GUST.fall) * GUST.full);

export interface Gust {
  /** When it sets out from where the wind comes from (seconds of the storm's own clock), and how strong it is. */
  start: number;
  strength: number;
}

/** Gusts that come by themselves, now one and now two, and those a clear sends. */
export class Gusts {
  readonly list: Gust[] = Array.from({ length: GUSTS }, () => ({ start: -999, strength: 0 }));
  private next = 2;
  private slot = 0;

  constructor(private readonly rand: () => number) {}

  /** `wind` 0..1: the harder it blows, the more often and the stronger they come. */
  step(now: number, wind: number): void {
    if (now < this.next) return;
    this.send(now, (0.32 + 0.5 * this.rand()) * (0.55 + 0.6 * wind));
    this.next = now + (4.5 + 8 * this.rand()) * (1.25 - 0.6 * wind);
  }

  send(now: number, strength: number): void {
    this.list[this.slot] = { start: now, strength };
    this.slot = (this.slot + 1) % GUSTS;
  }

  /** The wind the gusts add at a place they reach `delay` seconds after setting out. */
  at(now: number, delay: number): number {
    return this.list.reduce((sum, g) => sum + g.strength * gustShape(now - g.start - delay), 0);
  }
}

// ---- Light inside the wall

/** Glows in the wall at a time. */
export const GLOWS = 5;

export interface Glow {
  /** Degrees right of straight ahead; share of the wall's height; how deep in it (units behind its face). */
  az: number;
  up: number;
  deep: number;
  start: number;
  strength: number;
  /** When its flickers come, seconds after `start`, and how strong each is. */
  beats: readonly (readonly [number, number])[];
}

export interface Comfort {
  /** 1 all of it, 0.5 calm, 0 none (the player's setting for sudden things in a world). */
  readonly events: number;
  /** The player wants no flashing: one slow swell of light instead of flickers. */
  readonly still: boolean;
}

/** Seconds a flicker takes to light up and to go out: sand is thick, light comes through it softly. */
export const FLICKER = { rise: 0.09, fall: 0.34, still: { rise: 0.7, fall: 1.5 } } as const;

export function flicker(t: number, still: boolean): number {
  const { rise, fall } = still ? FLICKER.still : FLICKER;
  return t <= 0 ? 0 : (1 - Math.exp(-t / rise)) * Math.exp(-t / fall);
}

/** How brightly a glow shines `now`. */
export function glowAt(g: Glow, now: number, still: boolean): number {
  let sum = 0;
  for (const [t, s] of g.beats) sum = Math.max(sum, s * flicker(now - g.start - t, still));
  return sum * g.strength * 1.45;
}

/** At least so many seconds between two flickers anywhere in the wall: never more than three a second. */
export const APART = 0.36;

/** Lightning inside the wall: a flicker here and there by night, seldom by day, and a storm of it for a QUAD. */
export class Glows {
  readonly list: Glow[] = Array.from({ length: GLOWS }, () => ({ az: 0, up: 0.5, deep: 60, start: -999, strength: 0, beats: [[0, 0]] }));
  private next = 1.2;
  private slot = 0;
  private lastBeat = -9;
  private queue: { at: number; az: number; up: number; strength: number }[] = [];

  constructor(private readonly rand: () => number) {}

  /** `share` 0..1: how much of the wall's own light there is (all of it at night, little by day). */
  step(now: number, share: number, comfort: Comfort): Glow[] {
    const born: Glow[] = [];
    while (this.queue.length > 0 && this.queue[0]!.at <= now) {
      const q = this.queue.shift()!;
      born.push(this.light(now, q.az, q.up, q.strength, comfort));
    }
    if (now >= this.next) {
      const pause = (comfort.events < 0.75 ? 2 : 1) * (2.2 + 4.6 * this.rand()) * (1 + 2.5 * (1 - share));
      this.next = now + pause;
      if (comfort.events > 0.2 && share > 0.02) {
        // Never straight ahead: the board stands there.
        const side = this.rand() < 0.5 ? -1 : 1;
        born.push(this.light(now, side * (15 + 27 * this.rand()), 0.18 + 0.6 * this.rand() ** 1.3, (0.3 + 0.55 * this.rand()) * (0.35 + 0.65 * share), comfort));
      }
    }
    return born;
  }

  /** A QUAD: light runs through the wall from the middle to both ends, higher and higher. */
  storm(now: number, strength: number, comfort: Comfort): void {
    const n = comfort.still || comfort.events < 0.75 ? 3 : 8;
    const seconds = comfort.still ? 5 : 6.2;
    this.queue = Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1);
      return { at: now + 0.15 + seconds * t ** 1.15, az: (i % 2 ? 1 : -1) * (15 + 25 * t), up: 0.2 + 0.55 * t, strength: strength * (0.75 + 0.35 * Math.sin(Math.PI * t)) };
    });
  }

  private light(now: number, az: number, up: number, strength: number, comfort: Comfort): Glow {
    const count = comfort.still ? 1 : 1 + Math.floor(3 * this.rand());
    const beats: [number, number][] = [];
    let t = 0;
    for (let i = 0; i < count; i++) {
      // The first may have to wait for the last flicker of another glow.
      t = Math.max(t, this.lastBeat + APART - now);
      beats.push([t, i === 0 ? 1 : 0.45 + 0.5 * this.rand()]);
      this.lastBeat = now + t;
      t += APART + 0.3 * this.rand();
    }
    const glow: Glow = { az, up, deep: 34 + 60 * this.rand(), start: now, strength, beats };
    this.list[this.slot] = glow;
    this.slot = (this.slot + 1) % GLOWS;
    return glow;
  }
}
