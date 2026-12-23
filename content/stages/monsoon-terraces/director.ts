import { z } from '@prismfall/sdk';

/**
 * What happens in the valley and when (pure TypeScript, tested in director.test.ts): the rain
 * thinning as the night goes, the fields being planted, and the valley's answers to the player.
 *
 * It keeps times and amounts only. The shaders get the moment something began and work out the rest
 * from the clock, so nothing here runs per dot, and a thing once begun plays the same everywhere.
 */

/** [run, amount] pairs in rising order of the run (0..1); straight between them. */
const curve = (points: [number, number][]) => z.array(z.tuple([z.number().min(0).max(1), z.number().min(0)])).min(2).default(points);
const four = (a: number, b: number, c: number, d: number) => z.tuple([z.number(), z.number(), z.number(), z.number()]).default([a, b, c, d]);

export const directorSchema = z.object({
  /** How hard it rains as the run goes on, how many seconds the rain takes to follow, and how much the music's intensity adds. */
  rain: z
    .object({
      run: curve([
        [0, 1],
        [0.2, 0.78],
        [0.4, 0.5],
        [0.6, 0.26],
        [0.8, 0.1],
        [1, 0.03],
      ]),
      ease: z.number().positive().default(3),
      music: z.number().min(0).default(0.2),
    })
    .prefault({}),
  /** What share of the fields is planted as the run goes on. */
  planted: curve([
    [0, 0.36],
    [0.3, 0.55],
    [0.6, 0.8],
    [0.9, 1],
  ]),
  /** Steam off the banks once the sun is on them. */
  steam: curve([
    [0, 0],
    [0.45, 0],
    [0.65, 0.7],
    [0.85, 1],
    [1, 1],
  ]),
  /** Share of the walkers whose lanterns are lit: more before dawn, then one after another they go out. */
  walkers: curve([
    [0, 0.6],
    [0.2, 1],
    [0.42, 1],
    [0.6, 0.15],
    [0.7, 0],
  ]),
  /** Wind: its share at rest, what the music's motion, the heat of the game and danger add, and how strong a gust is. */
  wind: z.object({ gust: z.number().min(0).max(1.5).default(0.8), base: z.number().min(0).default(0.35), music: z.number().min(0).default(0.35), heat: z.number().min(0).default(0.25), danger: z.number().min(0).default(0.35) }).prefault({}),
  /** A piece landing: the drop falls for `fall` seconds, its rings run at `speed` units a second and live `life` seconds; how strong for a lock and for a hard drop. */
  drop: z.object({ fall: z.number().positive().default(0.55), speed: z.number().positive().default(2.7), life: z.number().positive().default(3.6), lock: z.number().min(0).default(0.75), hard: z.number().min(0).default(1) }).prefault({}),
  /**
   * A clear: `wait` seconds after it the water comes over the banks, first at rank `from` of the
   * stair (0 its foot, 1 its top; the player's eye is near 0.73), then step by step down to `to` (for
   * 1, 2, 3 and 4 lines) at `pace` seconds for the whole stair; each bank runs over for `runs` seconds.
   */
  spill: z.object({ wait: z.number().min(0).default(0.35), from: z.number().default(0.74), to: four(0.44, 0.3, 0.16, 0), pace: z.number().positive().default(4.2), runs: z.number().positive().default(1.7), strength: four(0.55, 0.75, 0.9, 1) }).prefault({}),
  /**
   * A QUAD or a perfect clear: the rain stops within `dry` seconds, and by day a dusk falls within
   * `dusk` seconds, so that lanterns can be seen at all; from `first` to `last` seconds
   * after it the lanterns are lit from the lowest step to the highest; they stay `stay` seconds more,
   * go out one after another over `out` seconds, and the rain takes `wet` seconds to come back. A
   * second one while they burn keeps them `more` seconds longer (`most` in all) and sends more of
   * them up.
   */
  feast: z
    .object({
      dry: z.number().positive().default(1.1),
      dusk: z.number().positive().default(6),
      first: z.number().min(0).default(0.4),
      last: z.number().positive().default(8.4),
      stay: z.number().min(0).default(3.4),
      out: z.number().positive().default(5),
      wet: z.number().positive().default(7),
      more: z.number().min(0).default(6),
      most: z.number().positive().default(28),
    })
    .prefault({}),
});
export type DirectorParams = z.infer<typeof directorSchema>;

/** Value of a curve at `t`. */
export function along(points: readonly (readonly [number, number])[], t: number): number {
  const first = points[0] as readonly [number, number];
  if (t <= first[0]) return first[1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i] as readonly [number, number];
    const [x0, y0] = points[i - 1] as readonly [number, number];
    if (t <= x1) return x1 > x0 ? y0 + ((y1 - y0) * (t - x0)) / (x1 - x0) : y1;
  }
  return (points[points.length - 1] as readonly [number, number])[1];
}

/**
 * How far the run has come, 0..1. The host turns progress into daylight (all of it at 0.6 of the
 * run, sooner in long runs), and the menus show full daylight with no run at all: whichever says
 * more counts, so that the weather and the light always belong together.
 */
export function runOf(progress: number, daylight: number): number {
  const d = Math.min(1, Math.max(0, daylight));
  const inverse = 0.5 - Math.sin(Math.asin(1 - 2 * d) / 3);
  return Math.min(1, Math.max(progress, 0.6 * inverse));
}

/** A drop from a landing: where, when it began to fall, how strong. */
export interface Drop {
  x: number;
  y: number;
  z: number;
  start: number;
  strength: number;
  /** Units to the nearest bank there. */
  room: number;
}
/** Water coming over the banks: when it began, down to which rank, how strong. */
export interface Spill {
  start: number;
  to: number;
  strength: number;
}
/** The lanterns of a QUAD: when the first is lit, when they begin to go out, when some were last sent up, and what share of them comes (0..1). */
export interface Feast {
  start: number;
  end: number;
  lift: number;
  strength: number;
}
/** A few lanterns set out for a while, for the music's quiet end: from when, until when, and what share of all. */
export interface Vigil {
  start: number;
  end: number;
  share: number;
}

/** A gust that crosses the valley: when it set out, to the right (1) or the left (-1), and how strong. */
export interface Gust {
  start: number;
  side: number;
  strength: number;
}
/**
 * How a gust travels: units a second; how far out it sets out; how much its front leans (it reaches
 * what is far a little later); over how many units it rises, and over how many it dies down behind.
 */
export const GUST = { speed: 27, from: 105, lean: 0.35, rise: 9, trail: 24 } as const;

/** How many of each can be under way at once (also the length of the shaders' arrays). */
export const DROPS = 6;
export const SPILLS = 3;

const NEVER = -1000;

export interface RunSignals {
  readonly time: number;
  readonly dt: number;
  readonly progress: number;
  readonly daylight: number;
  readonly heat: number;
  readonly danger: number;
  /** The music director's intensity and motion drives. */
  readonly intensity: number;
  readonly motion: number;
}

export class MonsoonDirector {
  rain: number;
  /** 1 while a QUAD holds the rain back. */
  dry = 0;
  /** 1 while a cloud keeps the daylight off the lanterns. */
  hush = 0;
  /** How much of the valley the lanterns of a QUAD light, 0..1. */
  glow = 0;
  planted: number;
  steam = 0;
  walkers: number;
  wind: number;
  readonly drops: Drop[] = Array.from({ length: DROPS }, () => ({ x: 0, y: 0, z: 0, start: NEVER, strength: 0, room: 1 }));
  readonly spills: Spill[] = Array.from({ length: SPILLS }, () => ({ start: NEVER, to: 1, strength: 0 }));
  readonly feast: Feast = { start: NEVER, end: NEVER, lift: NEVER, strength: 0 };
  readonly gust: Gust = { start: NEVER, side: 1, strength: 0 };
  readonly vigil: Vigil = { start: NEVER, end: NEVER, share: 0 };
  private started = false;
  private nextDrop = 0;
  private nextSpill = 0;
  private hits = 0;
  /** Where the last drop fell. */
  private hit: Place | null = null;
  /** The last landing's drop, and when it was. */
  private last: Drop | null = null;
  private landed = NEVER;

  constructor(readonly p: DirectorParams) {
    this.rain = along(p.rain.run, 0);
    this.planted = along(p.planted, 0);
    this.walkers = along(p.walkers, 0);
    this.wind = p.wind.base;
  }

  /** Whether the lanterns of a QUAD are lit or being lit. */
  feasting(time: number): boolean {
    return time < this.feast.end;
  }

  update(s: RunSignals): void {
    const run = runOf(s.progress, s.daylight);
    const ease = (now: number, to: number, seconds: number): number => (this.started ? now + (to - now) * (1 - Math.exp(-Math.max(0, s.dt) / Math.max(1e-3, seconds))) : to);
    const feasting = this.feasting(s.time);
    const f = this.p.feast;
    // Three time constants are as good as all of it.
    this.dry = ease(this.dry, feasting ? 1 : 0, (feasting ? f.dry : f.wet) / 3);
    this.hush = ease(this.hush, feasting ? this.feast.strength : 0, (feasting ? f.dusk : f.out) / 3);
    const lit = Math.min(1, Math.max(0, (s.time - this.feast.start - f.first) / (f.last - f.first)));
    this.glow = ease(this.glow, feasting ? lit * this.feast.strength : 0, feasting ? 0.6 : f.out / 2.5);
    const wet = along(this.p.rain.run, run) * (1 + s.intensity * this.p.rain.music);
    this.rain = ease(this.rain, wet, this.p.rain.ease);
    this.planted = ease(this.planted, along(this.p.planted, run), 2.5);
    this.steam = ease(this.steam, along(this.p.steam, run), 3);
    this.walkers = ease(this.walkers, along(this.p.walkers, run), 2);
    const w = this.p.wind;
    this.wind = ease(this.wind, w.base + s.motion * w.music + s.heat * w.heat + s.danger * w.danger, 1.2);
    this.started = true;
  }

  /** Rain that falls now. */
  get falling(): number {
    return this.rain * (1 - this.dry * Math.min(1, this.feast.strength));
  }

  /**
   * A piece has landed in `column` (0..10): a drop falls into a step on that side. `places` are the
   * open waters of the left and of the right hill, nearest first; a landing near the edge of the
   * board goes further out, and the same place is not hit twice in a row.
   */
  land(time: number, column: number | undefined, hard: boolean, places: readonly [readonly Place[], readonly Place[]]): Drop | null {
    // A hard drop is told twice, as the drop and as the landing it ends in: that is one drop of water.
    if (this.last && time - this.landed < 0.1) {
      if (hard) this.last.strength = this.p.drop.hard;
      return this.last;
    }
    const c = column ?? 5;
    // A piece in the middle takes the sides in turn.
    const right = Math.abs(c - 5) < 0.6 ? this.hits % 2 === 1 : c > 5;
    const side = right ? places[1] : places[0];
    if (side.length === 0) return null;
    const outward = [...side].sort((a, b) => Math.abs(a.azimuth) - Math.abs(b.azimuth));
    const share = Math.min(1, Math.abs(c - 5) / 5);
    let i = (Math.round(share * (outward.length - 1)) + (this.hits % 3)) % outward.length;
    if (outward[i] === this.hit) i = (i + 1) % outward.length;
    this.hits++;
    const at = outward[i] as Place;
    this.hit = at;
    const d = this.drops[this.nextDrop] as Drop;
    this.nextDrop = (this.nextDrop + 1) % DROPS;
    d.x = at.x;
    d.y = at.y;
    d.z = at.z;
    d.start = time;
    d.room = at.room;
    d.strength = hard ? this.p.drop.hard : this.p.drop.lock;
    this.last = d;
    this.landed = time;
    return d;
  }

  /** Sends a gust across the valley, from the left and from the right in turn. One that is under way is let pass. */
  blow(time: number, strength: number): void {
    const g = this.gust;
    if (time < g.start + (GUST.from * 2 + GUST.trail * 2) / GUST.speed) return;
    g.side = -g.side;
    g.start = time;
    g.strength = strength;
  }

  /** Water comes over the banks from the top of the stair down to rank `to`, by itself: a clear's own spills are let run. */
  overflow(time: number, to: number, strength: number): void {
    const s = this.spills[this.nextSpill] as Spill;
    const p = this.p.spill;
    if (time < s.start + (p.from - s.to) * p.pace + p.runs) return;
    this.nextSpill = (this.nextSpill + 1) % SPILLS;
    s.start = time;
    s.to = to;
    s.strength = strength;
  }

  /** Sets out a share of the lanterns for `seconds`, lowest first. One vigil at a time. */
  watch(time: number, share: number, seconds: number): void {
    const g = this.vigil;
    if (time < g.end + this.p.feast.out) return;
    g.start = time;
    g.end = time + seconds;
    g.share = share;
  }

  /** Lines were cleared. `events`: how much of sudden world events the player wants (1, 0.5 or 0). */
  clear(time: number, lines: number, perfect: boolean, events: number): void {
    const n = Math.min(4, Math.max(1, lines)) - 1;
    const s = this.spills[this.nextSpill] as Spill;
    this.nextSpill = (this.nextSpill + 1) % SPILLS;
    s.start = time + this.p.spill.wait;
    s.to = this.p.spill.to[n] as number;
    s.strength = this.p.spill.strength[n] as number;
    if ((lines >= 4 || perfect) && events > 0) this.light(time, events);
  }

  /** Lights the lanterns, or keeps the burning ones longer. */
  light(time: number, events: number): void {
    const f = this.p.feast;
    const g = this.feast;
    if (time < g.end + f.out * 0.5) {
      g.end = Math.max(g.end, Math.min(g.start + f.most, Math.max(g.start + f.last, time) + f.more));
      g.lift = time;
      g.strength = Math.max(g.strength, events);
      return;
    }
    g.start = time;
    g.end = time + f.last + f.stay;
    g.lift = NEVER;
    g.strength = events;
  }
}

/** How strongly a gust blows at a place at `time`. Mirrored in `nodes.ts`. */
export function gustAt(g: Gust, x: number, z: number, time: number): number {
  const behind = (time - g.start) * GUST.speed - GUST.from - x * g.side + z * GUST.lean;
  return smooth(0, GUST.rise, behind) * Math.exp(-Math.max(0, behind) / GUST.trail) * g.strength;
}

/** An open stretch of water a drop can fall into. */
export interface Place {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly azimuth: number;
  /** Units to the nearest bank. */
  readonly room: number;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** When a spill reaches the bank of a step at `rank`, in seconds after its start (Infinity where it does not come). Mirrored in `spillNodes.ts`. */
export function spillReaches(p: DirectorParams['spill'], to: number, rank: number): number {
  if (rank > p.from || rank < to) return Infinity;
  return (p.from - rank) * p.pace;
}

/** How much water comes over that bank `t` seconds after the spill's start: 0..1. */
export function spillAt(p: DirectorParams['spill'], to: number, rank: number, t: number): number {
  const at = spillReaches(p, to, rank);
  if (!Number.isFinite(at)) return 0;
  // It ends softly, not at a line across the hill.
  const last = smooth(to - 0.001, to + 0.1, rank);
  return smooth(at, at + 0.3, t) * (1 - smooth(at + p.runs * 0.5, at + p.runs, t)) * last;
}

/** When a lantern is lit, in seconds after the QUAD: its `order` runs 0..1 from the lowest bank to the highest. Mirrored in `lanterns.ts`. */
export function litAt(p: DirectorParams['feast'], order: number): number {
  return p.first + (p.last - p.first) * order;
}

/** How brightly a lantern of the QUAD burns at `time`: `order` as above, `whim` its own random number. Mirrored in `lanterns.ts`. */
export function burns(p: DirectorParams['feast'], f: Pick<Feast, 'start' | 'end'>, order: number, whim: number, time: number): number {
  const on = f.start + litAt(p, order);
  const off = f.end + whim * (p.out - 1.6);
  return smooth(on, on + 0.9, time) * (1 - smooth(off, off + 1.6, time));
}
