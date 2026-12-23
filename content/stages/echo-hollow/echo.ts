/**
 * The echoes: what makes the cave visible. Pure TypeScript; the shaders compute the same light from
 * the same numbers (`echoLight` in shared.ts).
 *
 * A pulse is a sphere of sound that leaves a point and grows at one speed everywhere, so that near
 * rock answers first and the far galleries last. Where it passes, the rock answers at once with a
 * bright crest, keeps an ember for a second and an afterglow for some seconds more. A great pulse
 * also comes back: from the far walls it has reached, the same sphere shrinks towards the player,
 * fainter and softer.
 *
 * Sixteen pulses are alive at most, in three kinds that never take each other's place: a fast
 * player's landings cannot cut off the echo of a QUAD, nor a bat's calls those of a landing.
 */

/** How a pulse looks (the `echo` parameters of the echoCave layer). */
export interface EchoShape {
  /** World units a second. */
  readonly speed: number;
  /** Seconds the front takes to rise before the crest, and the crest to fall behind it. */
  readonly ahead: number;
  readonly shell: number;
  /** Seconds the ember lasts (to 1/e). */
  readonly cool: number;
  /** Light of the crest, the ember and the afterglow, for a pulse of strength 1. */
  readonly crest: number;
  readonly ember: number;
  readonly after: number;
  /** Distance of the walls a great pulse comes back from, at most. */
  readonly wall: number;
}

export type PulseKind = 'great' | 'small' | 'own';

/** How many pulses of each kind can be alive. */
export const PULSE_SLOTS: Readonly<Record<PulseKind, number>> = { great: 4, small: 7, own: 5 };
export const PULSES = PULSE_SLOTS.great + PULSE_SLOTS.small + PULSE_SLOTS.own;

export interface Pulse {
  x: number;
  y: number;
  z: number;
  /** Seconds since it left. */
  age: number;
  /** Its light now: 0 is a free slot. */
  strength: number;
  /** How far it is heard. */
  reach: number;
  /** Seconds its afterglow lasts (to 1/e). */
  linger: number;
  /** Strength of its return from the walls, as a share. */
  back: number;
}

export interface PulseCall {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly strength: number;
  readonly reach: number;
  readonly linger: number;
  readonly back?: number;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The far side a pulse returns from. */
export const wallOf = (p: Pick<Pulse, 'reach'>, s: EchoShape): number => Math.min(p.reach * 0.92, s.wall);
/** Softness of a returning front (s), and how long the rock keeps it. */
export const RETURN = { ahead: 0.32, hold: 0.9 } as const;

/** Light of one pulse on rock `distance` away from where it began. */
export function pulseLight(p: Readonly<Pulse>, distance: number, s: EchoShape): number {
  if (p.strength <= 0) return 0;
  const since = p.age - distance / s.speed;
  const lead = since < 0 ? Math.exp(-((since / s.ahead) ** 2)) : 1;
  const t = Math.max(0, since);
  const heard = 1 - smooth(p.reach * 0.5, p.reach, distance);
  let light = heard * lead * (s.crest * Math.exp(-t / s.shell) + s.ember * Math.exp(-t / s.cool) + s.after * Math.exp(-t / p.linger));
  if (p.back > 0) {
    const wall = wallOf(p, s);
    const again = p.age - (2 * wall - distance) / s.speed;
    const rise = again < 0 ? Math.exp(-((again / RETURN.ahead) ** 2)) : 1;
    light += p.back * (1 - smooth(wall * 0.8, wall * 1.1, distance)) * rise * Math.exp(-Math.max(0, again) / RETURN.hold);
  }
  return light * p.strength;
}

/** Seconds after which nothing of a pulse is left to see. */
export function pulseLife(p: Pick<Pulse, 'reach' | 'linger' | 'back'>, s: EchoShape): number {
  const out = Math.min(p.reach, 420) / s.speed + 4 * p.linger;
  return p.back > 0 ? Math.max(out, (2 * wallOf(p, s)) / s.speed + 4 * RETURN.hold) : out;
}

/** Seconds a pulse takes to leave when its place is wanted. */
const LEAVE = 0.4;

interface Slot extends Pulse {
  /** What `strength` is made of: the call's own, eased when more joins it, and its leaving. */
  full: number;
  target: number;
  gain: number;
  leaving: boolean;
}

const idle = (): Slot => ({ x: 0, y: 0, z: 0, age: -1, strength: 0, reach: 1, linger: 1, back: 0, full: 0, target: 0, gain: 0, leaving: false });

/**
 * The pulses alive. One slot of each kind is always kept free: taking the last one asks the oldest
 * pulse of that kind to leave, over a few tenths of a second, so that no light on the rock ever
 * goes out at once. If more come than that allows, they join the youngest.
 */
export class EchoRing {
  readonly pulses: readonly Pulse[];
  private readonly slots: Slot[];
  private readonly ranges: Record<PulseKind, readonly [number, number]>;

  constructor(readonly shape: EchoShape) {
    this.slots = Array.from({ length: PULSES }, idle);
    this.pulses = this.slots;
    const g = PULSE_SLOTS.great;
    this.ranges = { great: [0, g], small: [g, g + PULSE_SLOTS.small], own: [g + PULSE_SLOTS.small, PULSES] };
  }

  /** Sends a pulse out; returns the slot it took, or that of the pulse it joined. */
  send(kind: PulseKind, call: PulseCall): number {
    if (!(call.strength > 0) || !(call.reach > 0)) return -1;
    const [from, to] = this.ranges[kind];
    let free = -1;
    let frees = 0;
    let youngest = from;
    for (let i = from; i < to; i++) {
      const s = this.slots[i]!;
      if (s.gain <= 0) {
        if (free < 0) free = i;
        frees++;
      } else if (this.slots[youngest]!.gain <= 0 || s.age < this.slots[youngest]!.age) youngest = i;
    }
    if (free < 0) {
      const y = this.slots[youngest]!;
      y.target = Math.min(1.6, Math.max(y.target, call.strength) + 0.25 * call.strength);
      return youngest;
    }
    const s = this.slots[free]!;
    s.x = call.x;
    s.y = call.y;
    s.z = call.z;
    s.age = 0;
    s.reach = call.reach;
    s.linger = Math.max(0.05, call.linger);
    s.back = call.back ?? 0;
    s.full = call.strength;
    s.target = call.strength;
    s.gain = 1;
    s.leaving = false;
    s.strength = call.strength;
    if (frees <= 1) {
      // That was the last free place: the oldest makes room.
      let oldest = -1;
      for (let i = from; i < to; i++) {
        const o = this.slots[i]!;
        if (i !== free && o.gain > 0 && !o.leaving && (oldest < 0 || o.age > this.slots[oldest]!.age)) oldest = i;
      }
      if (oldest >= 0) this.slots[oldest]!.leaving = true;
    }
    return free;
  }

  update(dt: number): void {
    for (const s of this.slots) {
      if (s.gain <= 0) continue;
      s.age += dt;
      s.full += (s.target - s.full) * (1 - Math.exp(-dt / 0.15));
      if (s.leaving) s.gain = Math.max(0, s.gain - dt / LEAVE);
      if (s.age > pulseLife(s, this.shape)) s.gain = 0;
      s.strength = s.full * s.gain;
    }
  }

  /** Light on rock at a place, from all of them (tests, and what answers the light on the CPU). */
  lightAt(x: number, y: number, z: number): number {
    let sum = 0;
    for (const p of this.slots) if (p.strength > 0) sum += pulseLight(p, Math.hypot(x - p.x, y - p.y, z - p.z), this.shape);
    return sum;
  }

  /** Pulses still to be seen. */
  get alive(): number {
    return this.slots.reduce((n, s) => n + (s.strength > 0 ? 1 : 0), 0);
  }

  clear(): void {
    for (const s of this.slots) Object.assign(s, idle());
  }
}

/**
 * How brightly the rock may answer, by the player's comfort settings: effects turned down (0..),
 * and flashes reduced (1 none .. 0). Never so little that the cave could not be seen by it.
 */
export const answering = (effects: number, flash: number): number => Math.max(0.45, Math.min(1.2, effects)) * (0.55 + 0.45 * Math.max(0, Math.min(1, flash)));

/** What the player's moments send out (the `answers` parameters of the echoCave layer). */
export interface Answers {
  /** A piece set down: strength, reach, afterglow. */
  readonly lock: { readonly strength: number; readonly reach: number; readonly linger: number };
  /** A hard drop adds this much reach for a fall of the whole board. */
  readonly fall: number;
  /** A clear, by its lines (one, two, three, four). */
  readonly clear: readonly { readonly strength: number; readonly reach: number; readonly linger: number }[];
}

/** Where a landing is heard from: low, on the side of the board it came down on, just over the water. */
export function landingFrom(column: number, lake: number, turn: number): { x: number; y: number; z: number } {
  const off = Math.max(-1, Math.min(1, (column - 5) / 5));
  const side = Math.abs(off) < 0.12 ? (turn % 2 === 0 ? -1 : 1) : Math.sign(off);
  return { x: side * (13 + 5 * Math.abs(off)), y: lake + 1.5, z: -3 };
}

/** The pulse of a clear: a spin, a chain or a combo carries it a little further, a perfect clear counts as four lines. */
export function clearPulse(a: Answers, e: { readonly lines: number; readonly spin: boolean; readonly perfectClear: boolean; readonly combo: number; readonly backToBack: boolean }): { strength: number; reach: number; linger: number } {
  const n = e.perfectClear ? 4 : Math.max(1, Math.min(4, Math.round(e.lines)));
  const base = a.clear[Math.min(n, a.clear.length) - 1] ?? { strength: 1, reach: 100, linger: 3 };
  const more = (e.spin ? 0.12 : 0) + (e.backToBack ? 0.1 : 0) + Math.min(0.2, Math.max(0, e.combo) * 0.03);
  return { strength: base.strength * (1 + more * 0.5), reach: base.reach * (1 + more), linger: base.linger };
}
