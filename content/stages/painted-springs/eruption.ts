import { seeded, z } from '@prismfall/sdk';
import { clamp01, lerp, smooth } from './basin';

/**
 * Geysers, in plain TypeScript. An eruption is a pure function of the time since it began: how hard
 * the vent throws at each moment. A droplet remembers only when it left the vent, so its speed is
 * the vent's strength at that moment and it then flies on its own: thrown up, slowed by the air,
 * carried by the wind. Nothing is simulated and nothing can jump: changing an eruption's end while
 * it plays leaves everything already in the air as it was.
 *
 * nodes.ts mirrors `strengthAt`, `rise` and `carry` for the shader from the same constants.
 */

/** How every eruption breathes. */
export const JET = {
  /** Seconds to come up to strength, and to die down at the end. */
  attack: 1.3,
  release: 2.4,
  /** The surges: seconds from one to the next and how far the column sinks between them. */
  surge: 2.35,
  sink: 0.32,
  /** The first surge is the smallest: its share, and the seconds until they are full. */
  first: 0.66,
  grow: 2.6,
  /** The quick spurts within a surge. */
  spurt: 0.46,
  sputter: 0.16,
  /** Water welling up in the vent before it goes: share of the full strength. */
  simmer: 0.1,
} as const;

/** One eruption: when it breaks out, how long it plays, its strength (1 = the geyser's full height) and the seconds of warning before it. */
export interface Eruption {
  start: number;
  length: number;
  strength: number;
  warn: number;
}

/** The rhythm of a column `s` seconds after it broke out, 0..1. */
export function surgeAt(s: number): number {
  const wave = 1 - JET.sink * (0.5 - 0.5 * Math.cos((Math.PI * 2 * s) / JET.surge));
  const spurts = 1 - JET.sputter * (0.5 + 0.5 * Math.sin((Math.PI * 2 * s) / JET.spurt + 2.1 * Math.sin(1.7 * s)));
  return lerp(JET.first, 1, smooth(s / JET.grow)) * wave * spurts;
}

/** How hard an eruption throws at time `t`: 0 outside it, never a step. */
export function strengthAt(e: Readonly<Eruption>, t: number): number {
  const s = t - e.start;
  if (e.strength <= 0 || s < -e.warn || s > e.length) return 0;
  const welling = e.warn > 0 ? JET.simmer * (0.66 + 0.34 * Math.sin(s * 5.3)) * smooth((s + e.warn) / 0.9) * (1 - smooth(s / JET.attack)) : 0;
  const column = smooth(s / JET.attack) * (1 - smooth((s - (e.length - JET.release)) / JET.release)) * surgeAt(s);
  return Math.max(welling, column) * e.strength;
}

// ------------------------------------------------------------------ flight

/** Height above the vent, `t` seconds after leaving it at `v` upwards, under gravity `g` and an air drag of `k` per second. */
export const rise = (v: number, g: number, k: number, t: number): number => ((v + g / k) * (1 - Math.exp(-k * t))) / k - (g * t) / k;
/** Distance sideways: the droplet's own speed gives way to the wind's. */
export const carry = (v: number, wind: number, k: number, t: number): number => wind * t + ((v - wind) * (1 - Math.exp(-k * t))) / k;
/** Seconds to the top of the flight. */
export const apexTime = (v: number, g: number, k: number): number => Math.log(1 + (k * v) / g) / k;

/** Speed that carries a droplet to `height`. */
export function launchSpeed(height: number, g: number, k: number): number {
  let lo = 0;
  let hi = 10 * Math.sqrt(2 * g * height) + 1;
  for (let i = 0; i < 60; i++) {
    const v = (lo + hi) / 2;
    if (rise(v, g, k, apexTime(v, g, k)) < height) lo = v;
    else hi = v;
  }
  return (lo + hi) / 2;
}

/** Seconds until it is back at the height of the vent. */
export function airTime(v: number, g: number, k: number): number {
  let lo = apexTime(v, g, k);
  let hi = lo + 1;
  while (rise(v, g, k, hi) > 0) hi *= 1.6;
  for (let i = 0; i < 50; i++) {
    const t = (lo + hi) / 2;
    if (rise(v, g, k, t) > 0) lo = t;
    else hi = t;
  }
  return (lo + hi) / 2;
}

// ------------------------------------------------------------------ what plays when

/** Eruptions kept for each geyser: the one playing, and older ones whose spray is still in the air. */
export const SLOTS = 3;

/** Keeps the eruptions of all geysers. The shader reads the same slots. */
export class Fountains {
  /** `SLOTS` for each geyser, one after another. */
  readonly slots: Eruption[];
  private readonly latest: number[];

  /** `air`: seconds each geyser's finest spray stays up. */
  constructor(private readonly air: readonly number[]) {
    this.slots = Array.from({ length: air.length * SLOTS }, () => ({ start: -1e4, length: 0, strength: 0, warn: 0 }));
    this.latest = air.map(() => 0);
  }

  /**
   * Starts an eruption, or lengthens the one that is playing when that one is as strong. Nothing in
   * the past changes, so nothing in the air jumps. Returns what it did.
   */
  play(geyser: number, now: number, strength: number, length: number, warn = 0): 'new' | 'longer' | 'none' {
    if (strength <= 0 || !(geyser in this.latest)) return 'none';
    const at = geyser * SLOTS;
    const playing = this.slots[at + (this.latest[geyser] as number)] as Eruption;
    const full = Math.max(length, JET.attack + JET.release);
    if (playing.strength > 0 && now >= playing.start && now < playing.start + playing.length - JET.release && strength <= playing.strength + 0.02) {
      playing.length = Math.max(playing.length, now - playing.start + full);
      return 'longer';
    }
    // The slot whose last spray came down longest ago.
    let pick = -1;
    let oldest = Infinity;
    for (let i = 0; i < SLOTS; i++) {
      const e = this.slots[at + i] as Eruption;
      const over = e.strength > 0 ? e.start + e.length + (this.air[geyser] as number) : -1e5;
      if (over < oldest) {
        oldest = over;
        pick = i;
      }
    }
    const e = this.slots[at + pick] as Eruption;
    e.start = now + warn;
    e.length = full;
    e.strength = strength;
    e.warn = warn;
    this.latest[geyser] = pick;
    return 'new';
  }

  /** How hard a geyser throws at `t`. */
  strength(geyser: number, t: number): number {
    let s = 0;
    for (let i = 0; i < SLOTS; i++) s = Math.max(s, strengthAt(this.slots[geyser * SLOTS + i] as Eruption, t));
    return s;
  }

  /** When a geyser's present or announced eruption is over. */
  until(geyser: number): number {
    let t = -Infinity;
    for (let i = 0; i < SLOTS; i++) {
      const e = this.slots[geyser * SLOTS + i] as Eruption;
      if (e.strength > 0) t = Math.max(t, e.start + e.length);
    }
    return t;
  }
}

const zRange = z.tuple([z.number().min(0), z.number().min(0)]);
export const habitSchema = z.object({
  /** Seconds from the end of one eruption to the next (between these two). */
  every: zRange,
  /** Seconds it plays. */
  length: zRange,
  /** Its strength, 1 = the geyser's full height. */
  strength: zRange,
  /** Seconds the water wells up in the vent before it goes. */
  warn: z.number().min(0).default(4),
  /** Share of the run (0..1) from which it plays of its own accord. */
  from: z.number().min(0).max(1).default(0),
  /** Seconds after the world appears until the first one. */
  first: z.number().min(0).default(10),
});
export type Habit = z.infer<typeof habitSchema>;

/** Each geyser's own irregular hours. Seeded: a world plays the same day twice, but no interval is like the last. */
export class EruptionClock {
  private readonly next: number[];
  private readonly rand: () => number;
  private started = false;

  constructor(private readonly habits: readonly Habit[], seed: number) {
    this.rand = seeded(seed);
    this.next = habits.map(() => 0);
  }

  private between(r: readonly [number, number]): number {
    return lerp(r[0], r[1], this.rand());
  }

  /**
   * Lets the geysers whose time has come begin (with their warning). `large` ones wait for each
   * other, so that the eye is led from one to the next. `rate` hurries or delays the hours.
   */
  update(now: number, arrival: number, fountains: Fountains, large: (geyser: number) => boolean, amount = 1): void {
    if (!this.started) {
      this.started = true;
      this.habits.forEach((h, i) => (this.next[i] = now + h.first));
    }
    for (let i = 0; i < this.habits.length; i++) {
      const h = this.habits[i] as Habit;
      if (now < (this.next[i] as number)) continue;
      if (arrival < h.from || amount <= 0) {
        this.next[i] = now + 1 + this.rand() * 2;
        continue;
      }
      let free = Math.max(now, fountains.until(i) + 2);
      if (large(i)) for (let j = 0; j < this.habits.length; j++) if (j !== i && large(j)) free = Math.max(free, fountains.until(j) + 1.5);
      if (free > now) {
        this.next[i] = free + this.rand() * 3;
        continue;
      }
      const length = this.between(h.length);
      fountains.play(i, now, this.between(h.strength) * amount, length, h.warn);
      this.next[i] = now + h.warn + length + this.between(h.every);
    }
  }
}

/**
 * How far the run has come for what arrives with it, 0..1. A run with a goal counts by its progress;
 * one without (Zen) by the daylight it has earned; the menus, with full light and no game, show
 * everything.
 */
export function arrivalAt(progress: number, daylight: number): number {
  return progress > 1e-3 ? clamp01(progress) : clamp01(daylight);
}
