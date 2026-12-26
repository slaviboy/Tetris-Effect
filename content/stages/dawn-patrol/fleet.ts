import { seeded, z } from '@prismfall/sdk';
import { EYE } from './air';
import { clamp01, ease, lerp } from './hours';

/**
 * The balloons as numbers: where each one flies, how it rocks and turns, and when its burner is on.
 * No drawing here, so that all of it can be tested.
 */

const DEG = Math.PI / 180;
const pair = (a: number, b: number) => z.tuple([z.number(), z.number()]).default([a, b]);

export const placeSchema = z.object({
  /** Degrees right of straight ahead, distance from the viewer, and the height of the basket's floor (units). */
  azimuth: z.number(),
  away: z.number().positive(),
  high: z.number(),
  /** Height of the whole balloon, which pattern it has, and the degrees it is turned to begin with. */
  tall: z.number().positive().default(27),
  livery: z.number().int().min(0),
  turned: z.number().default(0),
  /** When it rises out of the mist: how far the run has come (0: it is there from the start). */
  from: z.number().min(0).max(1).default(0),
});
export type Place = z.infer<typeof placeSchema>;

export const fleetSchema = z.object({
  /** The balloons near enough to be known one by one, nearest first. */
  near: z.array(placeSchema).default([]),
  /**
   * The field behind them: how many, between which distances and degrees off the board's axis, how high they fly (as a
   * share of their distance), how many are in the air from the start, by what progress all of them are, and how many
   * degrees they keep from each other. Low down at the right, where no text of the game stands, they come closer to the
   * board: from `beside` degrees, below `under` (a share of the distance).
   */
  field: z
    .object({
      count: z.number().int().min(0).max(80).default(18),
      away: pair(400, 1050),
      aside: pair(17.5, 43),
      high: pair(-0.018, 0.21),
      tall: pair(24, 30),
      early: z.number().min(0).max(1).default(0.35),
      until: z.number().min(0).max(1).default(0.78),
      apart: z.number().min(0).default(1.5),
      beside: z.number().default(12.5),
      under: z.number().default(0.085),
      seed: z.number().int().default(7),
    })
    .prefault({}),
  /** How they ride the air: how far up and down and to the side (units), how long a round of it takes (seconds), how fast they turn (degrees a second), how far one tilts when it is pushed (degrees). */
  ride: z.object({ up: z.number().default(1.3), aside: z.number().default(3.2), round: pair(34, 74), turn: z.number().default(1.3), tilt: z.number().default(3.2) }).prefault({}),
  /** What a burner lifts its balloon by (units), and how long the air inside takes to answer (seconds). */
  lift: z.object({ by: z.number().default(2.6), after: z.number().positive().default(5) }).prefault({}),
  /** A burner's light: seconds to swell and to die away, and how long one burst lasts. */
  burst: z.object({ rise: z.number().positive().default(0.42), fall: z.number().positive().default(0.95), hold: pair(3.2, 6.4), rest: z.number().default(5) }).prefault({}),
  /** How many of the near ones burn at a time when the music is quiet and when it is at its height. */
  watch: pair(1.6, 4.4),
  /** The far ones each burn for themselves: seconds from burst to burst, and the share of it that is light. */
  far: z.object({ every: pair(13, 31), share: pair(0.16, 0.3) }).prefault({}),
  /** A clear is answered by so many balloons (one, two, three lines), and for how long (seconds). */
  answer: z.object({ count: z.tuple([z.number(), z.number(), z.number()]).default([4, 9, 18]), hold: z.tuple([z.number(), z.number(), z.number()]).default([1.5, 2.2, 3]) }).prefault({}),
  /** A QUAD: how long every burner stays on, over how long they go out again, and the great balloon that rises beside the board: where, how tall, how fast (units a second), and seconds before another may come. */
  quad: z
    .object({
      hold: z.number().default(6),
      out: z.number().default(4),
      azimuth: z.number().default(30),
      away: z.number().default(43),
      tall: z.number().default(29),
      speed: z.number().positive().default(6.2),
      again: z.number().default(16),
      livery: z.number().int().default(0),
    })
    .prefault({}),
});
export type FleetParams = z.infer<typeof fleetSchema>;

export interface Balloon {
  readonly place: Place;
  /** Its number: 0 is the great balloon of a QUAD, then the near ones, then the field. */
  readonly index: number;
  readonly own: number;
  x: number;
  y: number;
  z: number;
  /** Radians it is turned, and how far its basket hangs out of line, across and along (as a slope). */
  yaw: number;
  tiltX: number;
  tiltZ: number;
  /** The burner's light in it, 0..1, and the flame itself (quicker). */
  burn: number;
  flame: number;
  /** The warm air it has inside: what it is lifted by. */
  warm: number;
  /** How far it has risen out of the mist, 0..1. */
  risen: number;
  /** Bursts asked for: from, until, how strong. */
  readonly asked: { from: number; until: number; strength: number };
  lastBurn: number;
}

/** What the fleet is told every frame. */
export interface FleetInput {
  readonly time: number;
  readonly dt: number;
  /** How far the run has come, or 1 where there is none. */
  readonly progress: number;
  /** How much is going on in the music, 0..1. */
  readonly intensity: number;
  readonly heat: number;
  readonly danger: number;
  /** The mist's top. */
  readonly level: number;
}

const groundPlace = (azimuth: number, away: number): { x: number; z: number } => ({ x: EYE.x + Math.sin(azimuth * DEG) * away, z: EYE.z - Math.cos(azimuth * DEG) * away });

/** Sets out the field: places over the valley that keep clear of the board and of each other. */
export function setField(p: FleetParams, liveries: number): Place[] {
  const f = p.field;
  const rand = seeded(f.seed * 131 + 5);
  const places: Place[] = [];
  const known = p.near.map((q) => ({ az: q.azimuth, el: ((q.high + q.tall / 2 - EYE.y) / q.away) / DEG, r: ((q.tall / 2 / q.away) / DEG) * 0.75 }));
  for (let tries = 0; places.length < f.count && tries < f.count * 400; tries++) {
    const side = places.length % 2 ? 1 : -1;
    // Even in the picture: farther ones stand closer together.
    const away = f.away[0] * Math.pow(f.away[1] / f.away[0], Math.pow(rand(), 0.8));
    const inner = side > 0 ? f.beside : f.aside[0];
    const azimuth = side * lerp(inner, f.aside[1], rand());
    const tall = lerp(f.tall[0], f.tall[1], rand());
    const high = EYE.y + away * lerp(f.high[0], f.high[1], Math.pow(rand(), 1.35)) - tall * 0.4;
    if (Math.abs(azimuth) < f.aside[0] && (high + tall - EYE.y) / away > f.under) continue;
    const el = ((high + tall / 2 - EYE.y) / away) / DEG;
    const r = ((tall / 2 / away) / DEG) * 0.75;
    if (known.some((k) => Math.hypot((k.az - azimuth) * 0.95, k.el - el) < k.r + r + f.apart * (0.35 + 0.65 * rand()))) continue;
    known.push({ az: azimuth, el, r });
    const i = places.length;
    places.push({ azimuth, away, high, tall, livery: Math.floor(rand() * liveries) % Math.max(1, liveries), turned: rand() * 360, from: i < f.count * f.early ? 0 : lerp(0.12, f.until, (i / f.count - f.early) / Math.max(1e-6, 1 - f.early)) });
  }
  return places;
}

export class Fleet {
  readonly balloons: Balloon[];
  /** Seconds since the great balloon left the mist, or −1. */
  private great = -1;
  private greatSide = 1;
  private lastGreat = -1000;
  private side = 1;
  private now = 0;
  private readonly rand = seeded(41);
  private started = false;
  /** 0..1: the share of its movement the world may show. */
  still = 1;
  /** 0..1: how sudden things may be; 0: no great balloon. */
  events = 1;

  constructor(
    private readonly p: FleetParams,
    liveries: number,
  ) {
    const places = [{ azimuth: p.quad.azimuth, away: p.quad.away, high: -1000, tall: p.quad.tall, livery: p.quad.livery % liveries, turned: 0, from: 2 }, ...p.near.map((q) => ({ ...q, livery: q.livery % liveries })), ...setField(p, liveries)];
    const own = seeded(17);
    this.balloons = places.map((place, index) => ({ place, index, own: own(), ...groundPlace(place.azimuth, place.away), y: -1000, yaw: place.turned * DEG, tiltX: 0, tiltZ: 0, burn: 0, flame: 0, warm: 0, risen: 0, asked: { from: -100, until: -100, strength: 0 }, lastBurn: -100 }));
  }

  /** The near ones, nearest first. */
  get near(): readonly Balloon[] {
    return this.balloons.slice(1, 1 + this.p.near.length);
  }

  /** Lights a burner in `delay` seconds for `hold` seconds. A burst that is still going on is only made longer. */
  fire(b: Balloon, hold: number, strength = 1, delay = 0): void {
    const from = this.now + delay;
    const until = from + hold;
    if (this.now < b.asked.until && from <= b.asked.until + 0.4) {
      b.asked.until = Math.max(b.asked.until, until);
      b.asked.strength = Math.max(b.asked.strength, strength);
      return;
    }
    b.asked.from = from;
    b.asked.until = until;
    b.asked.strength = strength;
  }

  /** Clears of one to three lines: so many balloons answer, each as the front reaches it. */
  answer(lines: number, frontAt: (away: number) => number): void {
    const k = Math.min(3, Math.max(1, Math.round(lines))) - 1;
    const there = this.balloons.filter((b) => b.index > 0 && b.risen > 0.5).sort((a, b) => a.place.away - b.place.away);
    // The two nearest always; then others, picked over the whole depth, so that the answer runs to the horizon.
    const count = Math.min(there.length, this.p.answer.count[k]!);
    const picked = new Set(there.slice(0, 2));
    for (let i = 0; picked.size < count && i < there.length * 3; i++) picked.add(there[Math.min(there.length - 1, 2 + Math.floor(((i + this.rand()) / count) * (there.length - 2)) % Math.max(1, there.length - 2))]!);
    for (const b of picked) this.fire(b, this.p.answer.hold[k]! * (0.85 + 0.3 * this.rand()), 0.72 + 0.14 * k, frontAt(b.place.away));
  }

  /** A QUAD: every burner from the nearest to the horizon, and the great balloon beside the board. */
  quad(frontAt: (away: number) => number): void {
    const { hold, out, again } = this.p.quad;
    for (const b of this.balloons) if (b.index > 0) this.fire(b, hold + out * this.rand() - 0.4 * frontAt(b.place.away), 1, frontAt(b.place.away));
    if (this.events <= 0 || this.now - this.lastGreat < again || this.still < 0.5) return;
    this.lastGreat = this.now;
    this.great = 0;
    this.greatSide = this.side;
    this.side = -this.side;
  }

  /** `count` of the near ones light up one after another (a phrase, a drop). */
  burst(count: number, hold: number, strength = 1): void {
    const free = [...this.near].filter((b) => b.risen > 0.6).sort((a, b) => a.lastBurn - b.lastBurn);
    free.slice(0, count).forEach((b, i) => this.fire(b, hold, strength, i * 0.35));
  }

  /** The near balloon on the side of a column is pushed a little, and its pilot gives it a short burst. */
  nudge(column: number, strength: number): void {
    const side = column < 5 ? -1 : 1;
    const b = this.near.find((n) => Math.sign(n.place.azimuth) === side && n.risen > 0.6);
    if (!b) return;
    b.tiltX += side * strength * this.p.ride.tilt * DEG * this.still;
    if (strength > 0.6 && b.burn < 0.1) this.fire(b, 0.35, 0.45);
  }

  step(input: FleetInput): void {
    const { p } = this;
    const dt = Math.min(0.1, Math.max(0, input.dt));
    this.now = input.time;
    if (!this.started) {
      // Whoever comes in sees the field in the air and the nearest balloon alight.
      this.started = true;
      for (const b of this.balloons) if (b.index > 0) b.risen = input.progress >= b.place.from ? 1 : 0;
      const first = this.near[0];
      if (first) this.fire(first, 7.5);
      if (this.near[1]) this.fire(this.near[1], 5, 1, 4.5);
      for (const b of this.near.slice(2)) b.lastBurn = this.now - 40 * this.rand();
    }
    this.keepWatch(input);
    const calm = 1 - 0.5 * clamp01(input.danger);
    for (const b of this.balloons) {
      if (b.index === 0) this.moveGreat(b, dt, input.level);
      else this.move(b, dt, input);
      const { asked } = b;
      let wanted = input.time >= asked.from && input.time < asked.until ? asked.strength : 0;
      if (b.index > p.near.length) wanted = Math.max(wanted, this.ownBurst(b, input.time) * calm);
      if (wanted > 0.3) b.lastBurn = input.time;
      const pace = wanted > b.burn ? p.burst.rise : p.burst.fall;
      b.burn += (wanted - b.burn) * (1 - Math.exp(-dt / (pace * 0.45)));
      if (b.burn < 0.002) b.burn = 0;
      b.flame += (wanted - b.flame) * (1 - Math.exp(-dt / 0.12));
      b.warm += (b.burn - b.warm) * (1 - Math.exp(-dt / p.lift.after));
      // A push swings out like a pendulum.
      const back = Math.exp(-dt / 1.9);
      b.tiltX *= back;
      b.tiltZ *= back;
    }
  }

  /** Someone near is always alight, and more of them the more the music has in it. */
  private keepWatch(input: FleetInput): void {
    const [quiet, loud] = this.p.watch;
    const wanted = lerp(quiet, loud, clamp01(0.75 * input.intensity + 0.35 * input.heat)) * (1 - 0.35 * clamp01(input.danger));
    const near = this.near.filter((b) => b.risen > 0.6);
    const lit = near.filter((b) => input.time < b.asked.until).length;
    if (lit >= Math.floor(wanted + this.rand() * 0.02)) return;
    // Whoever has been dark longest, the nearer ones more often than the others.
    let best: Balloon | null = null;
    let most = this.p.burst.rest;
    for (const [i, b] of near.entries()) {
      if (input.time < b.asked.until) continue;
      const dark = (input.time - b.lastBurn) * (1.5 - (0.9 * i) / Math.max(1, near.length));
      if (dark > most) {
        most = dark;
        best = b;
      }
    }
    if (best) this.fire(best, lerp(this.p.burst.hold[0], this.p.burst.hold[1], this.rand()));
  }

  /** A far balloon's own bursts: from its number and the time alone. */
  private ownBurst(b: Balloon, time: number): number {
    const { every, share } = this.p.far;
    const length = lerp(every[0], every[1], (b.own * 7.31) % 1);
    const turn = time / length + b.own * 13.7;
    const round = Math.floor(turn);
    // It does not burn in every round, nor always for as long.
    const dice = Math.abs(Math.sin(round * 12.9898 + b.own * 78.233) * 43758.5453) % 1;
    const at = turn - round;
    return dice > 0.22 && at < lerp(share[0], share[1], dice) ? 0.6 + 0.4 * dice : 0;
  }

  private move(b: Balloon, dt: number, input: FleetInput): void {
    const { ride, lift } = this.p;
    const { place, own } = b;
    const wanted = input.progress >= place.from ? 1 : 0;
    if (wanted > b.risen) {
      // Half a minute to come up; the pilot keeps the burner on until it is clear of the mist.
      b.risen = Math.min(1, b.risen + dt / 30);
      if (b.risen < 0.7 && input.time >= b.asked.until) this.fire(b, 3.4, 1, 0.6 + 1.2 * this.rand());
    } else if (wanted < b.risen) {
      b.risen = Math.max(0, b.risen - dt / 6);
    }
    const t = input.time;
    const round = lerp(ride.round[0], ride.round[1], own);
    const turn = (t / round + own * 5) * Math.PI * 2;
    // Farther ones ride wider, or nobody would see them move.
    const wide = 1 + place.away / 420;
    const deep = input.level - place.tall * 1.12;
    const home = groundPlace(place.azimuth, place.away);
    const rides = this.still;
    b.x = home.x + Math.sin(turn * 0.61 + own * 9) * ride.aside * wide * rides;
    b.z = home.z + Math.cos(turn * 0.47 + own * 4) * ride.aside * wide * rides;
    b.y = lerp(deep, place.high + Math.sin(turn) * ride.up * wide * rides + (b.warm - 0.25) * lift.by * wide * rides, ease(0, 1, b.risen));
    b.yaw += ride.turn * DEG * dt * (own > 0.5 ? 1 : -1) * (0.5 + own) * rides;
  }

  /** The great balloon: out of the mist, past the board, and away above the picture. */
  private moveGreat(b: Balloon, dt: number, level: number): void {
    if (this.great < 0) {
      b.y = -1000;
      b.risen = 0;
      return;
    }
    const { quad } = this.p;
    const slow = this.events < 1 ? 0.7 : 1;
    this.great += dt * slow;
    const t = this.great;
    const from = level - quad.tall * 1.08;
    // It gathers way for two seconds.
    const way = quad.speed * (t < 2 ? (t * t) / 4 : t - 1);
    const home = groundPlace(quad.azimuth * this.greatSide, quad.away);
    b.x = home.x + Math.sin(t * 0.5) * 0.7;
    b.z = home.z;
    b.y = from + way;
    b.yaw = 0.4 * this.greatSide + t * 0.07 * this.greatSide;
    b.risen = 1;
    if (t < 2.6 || (t > 4 && t < 7.4) || (t > 9 && t < 11)) this.fire(b, 0.25);
    if (b.y > EYE.y + quad.away * 0.52) {
      this.great = -1;
      b.y = -1000;
      b.risen = 0;
    }
  }
}
