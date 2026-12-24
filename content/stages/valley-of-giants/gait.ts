import { CatmullRomCurve3, Vector3 } from 'three/webgpu';
import { smooth } from './valley';

/**
 * How the giants walk: where each animal is on its path at any moment, where its four feet come
 * down and when. Pure, so that the player can feel the herds long before a model of them exists,
 * and so that the models, when they come, step where the ground has been answering all along.
 *
 * - `Walk` follows a path exactly as the engine's `model` layer walks an instance along one (the
 *   same curve through the same points, the same cruising speed, phase, stops and strolling, the
 *   same clock), so a herd given to a `model` layer with these numbers covers this very ground.
 * - Where a model shows the animal and its foot bones are known, the ground answers those (`Planted`),
 *   and the sums below are only what it falls back on.
 * - The feet follow the walk of every heavy four-footed animal: a lateral sequence, left hind, left
 *   fore, right hind, right fore, evenly spaced, three feet on the ground most of the time. The hind
 *   foot comes down close behind the print the fore foot of its side has just left. That rule is
 *   what fixes the length of the trunk against the stride, and trackways show it: a stride of 3 m
 *   under a sauropod whose hips and shoulders stand 5.5 m apart, at 1.3 metres a second. A hunter on
 *   two legs sets them down in turn, one before the other.
 */

export interface WalkStop {
  /** Share of the path (0..1) where the animal halts, how long (s), and the clip a model plays there. */
  readonly at: number;
  readonly for: number;
  readonly clip?: string;
}

/** One animal's walk: the fields of a `model` instance's `position` and `walk`, under the same names. */
export interface WalkPlan {
  readonly position: readonly [number, number, number];
  readonly via: readonly (readonly [number, number, number])[];
  readonly to: readonly [number, number, number];
  readonly closed: boolean;
  readonly smooth: boolean;
  /** Units a second. */
  readonly speed: number;
  readonly phase: number;
  /** Share of an open path over which the animal comes and goes. */
  readonly fade: number;
  readonly stops: readonly WalkStop[];
  /** Seconds to slow into a stop and to get going again. */
  readonly ease: number;
  /** How much its pace wanders around `speed` (share, 0..0.6), and its own place in those slow waves (radians). */
  readonly stroll?: number;
  readonly mood?: number;
}

export interface Gait {
  /** On how many legs it goes (four, if not said). */
  readonly legs?: 2 | 4;
  /** Ground between two prints of the same foot (units). */
  readonly stride: number;
  /** Ground between the left and the right prints (units, across). */
  readonly gauge: number;
  /** How far behind the fore foot's print the hind foot comes down (units). */
  readonly behind: number;
  /** How many strides later the hind foot reaches that print: 1 for a short trunk, 2 for a long one. */
  readonly laps: 1 | 2;
  /** Share of its stride a foot stays on the ground. */
  readonly duty: number;
}

export interface Foot {
  readonly name: 'left hind' | 'left fore' | 'right hind' | 'right fore';
  /** -1 left, 1 right. */
  readonly side: -1 | 1;
  readonly hind: boolean;
  /** Where in the stride it comes down (0..1). */
  readonly phase: number;
}

/** The feet in the order they come down. */
export const FEET: readonly Foot[] = [
  { name: 'left hind', side: -1, hind: true, phase: 0 },
  { name: 'left fore', side: -1, hind: false, phase: 0.25 },
  { name: 'right hind', side: 1, hind: true, phase: 0.5 },
  { name: 'right fore', side: 1, hind: false, phase: 0.75 },
];

/** The two of a hunter. */
export const TWO_FEET: readonly Foot[] = [
  { name: 'left hind', side: -1, hind: true, phase: 0 },
  { name: 'right hind', side: 1, hind: true, phase: 0.5 },
];
export const feetOf = (g: Gait): readonly Foot[] => (g.legs === 2 ? TWO_FEET : FEET);

/** Ground between hips and shoulders that makes the hind feet follow the fore feet's prints (none under a hunter, whose feet come down below its middle). */
export const trunkLength = (g: Gait): number => (g.legs === 2 ? 0 : (g.laps - 0.25) * g.stride + g.behind);

/**
 * The two slow waves in which a walker hurries a little and dawdles a little: turn rate, share, how
 * its mood shifts them. The engine's own (`strollTime` of the `model` layer, SDK 1.10).
 */
const STROLL = [
  { rate: (Math.PI * 2) / 17.3, share: 0.62, mood: 1 },
  { rate: (Math.PI * 2) / 7.1, share: 0.38, mood: 2.7 },
] as const;
/** The time such a walker keeps: ahead of the clock, behind it, never backwards. */
export function strolled(time: number, amount: number, mood: number): number {
  let own = time;
  for (const w of STROLL) own += amount * (w.share / w.rate) * Math.sin(w.rate * time + w.mood * mood);
  return own;
}
/** How fast its time runs just now (1: with the clock). */
export function strollPace(time: number, amount: number, mood: number): number {
  let pace = 1;
  for (const w of STROLL) pace += amount * w.share * Math.cos(w.rate * time + w.mood * mood);
  return pace;
}

/** How far ahead of the animal's middle a foot comes down (negative: behind it). */
export const reachOf = (g: Gait, foot: Foot): number => ((foot.hind ? -1 : 1) * trunkLength(g)) / 2 + (g.stride * g.duty) / 2;

export interface WalkState {
  /** Ground covered since the clock's zero, whole rounds included. */
  covered: number;
  /** Ground covered in this round, 0 .. the path's length. */
  distance: number;
  /** 0 standing .. 1 cruising. */
  pace: number;
  /** Rounds completed. */
  round: number;
  /** 0 not there .. 1 fully there (open paths fade in and out at their ends). */
  shown: number;
}

interface Leg {
  readonly from: number;
  readonly length: number;
  readonly easeIn: number;
  readonly easeOut: number;
  readonly duration: number;
  /** Seconds it stands at the leg's end. */
  readonly stand: number;
}

const mod = (x: number, m: number): number => ((x % m) + m) % m;

/** An animal on its path. Built once; `at` and `place` allocate nothing. */
export class Walk {
  readonly plan: WalkPlan;
  readonly length: number;
  /** Seconds one round takes, stops included. */
  readonly cycle: number;
  private readonly xs: Float64Array;
  private readonly zs: Float64Array;
  private readonly run: Float64Array;
  private readonly legs: readonly Leg[];

  constructor(plan: WalkPlan) {
    this.plan = plan;
    let points = [plan.position, ...plan.via, plan.to].map((p) => new Vector3(p[0], p[1], p[2]));
    if (plan.smooth && points.length >= 3) {
      points = new CatmullRomCurve3(points, plan.closed, 'centripetal').getSpacedPoints(Math.max(32, points.length * 48));
      if (plan.closed) points.pop();
    }
    if (plan.closed) points.push((points[0] as Vector3).clone());
    this.xs = Float64Array.from(points, (p) => p.x);
    this.zs = Float64Array.from(points, (p) => p.z);
    this.run = new Float64Array(points.length);
    for (let i = 1; i < points.length; i++) this.run[i] = (this.run[i - 1] as number) + (points[i] as Vector3).distanceTo(points[i - 1] as Vector3);
    this.length = Math.max(1e-6, this.run[points.length - 1] as number);

    const stops = plan.stops.filter((s) => s.at > 0 && s.at < 1 && s.for > 0).sort((a, b) => a.at - b.at);
    const marks = [0, ...stops.map((s) => s.at), 1];
    const legs: Leg[] = [];
    for (let i = 0; i < marks.length - 1; i++) {
      const from = (marks[i] as number) * this.length;
      const length = Math.max(0, (marks[i + 1] as number) * this.length - from);
      const ramps = (i > 0 ? 1 : 0) + (i < marks.length - 2 ? 1 : 0);
      const ease = ramps > 0 ? Math.min(plan.ease, (2 * length) / (plan.speed * ramps)) : 0;
      const easeIn = i > 0 ? ease : 0;
      const easeOut = i < marks.length - 2 ? ease : 0;
      legs.push({ from, length, easeIn, easeOut, duration: length / plan.speed + (easeIn + easeOut) / 2, stand: stops[i]?.for ?? 0 });
    }
    this.legs = legs;
    this.cycle = legs.reduce((sum, l) => sum + l.duration + l.stand, 0);
  }

  /** Where it is in its walk at `time` seconds. */
  at(time: number, out: WalkState): WalkState {
    const { speed, fade, closed, stroll = 0, mood = 0 } = this.plan;
    const clock = this.plan.phase * this.cycle + strolled(time, stroll, mood);
    out.round = Math.floor(clock / this.cycle);
    let left = mod(clock, this.cycle);
    let distance = this.length;
    let pace = 1;
    for (let i = 0; i < this.legs.length; i++) {
      const l = this.legs[i] as Leg;
      if (left < l.duration || i === this.legs.length - 1) {
        const s = Math.min(left, l.duration);
        if (l.easeIn > 0 && s < l.easeIn) {
          distance = (speed * s * s) / (2 * l.easeIn);
          pace = s / l.easeIn;
        } else if (l.easeOut > 0 && s > l.duration - l.easeOut) {
          const q = l.duration - s;
          distance = l.length - (speed * q * q) / (2 * l.easeOut);
          pace = q / l.easeOut;
        } else distance = (speed * l.easeIn) / 2 + speed * (s - l.easeIn);
        distance = l.from + Math.min(l.length, Math.max(0, distance));
        break;
      }
      left -= l.duration;
      if (left < l.stand) {
        distance = l.from + l.length;
        pace = 0;
        break;
      }
      left -= l.stand;
    }
    out.distance = distance;
    out.pace = pace * strollPace(time, stroll, mood);
    out.covered = out.round * this.length + distance;
    const t = distance / this.length;
    out.shown = closed || fade <= 0 ? 1 : smooth(Math.min(1, t / fade, (1 - t) / fade));
    return out;
  }

  /**
   * The point of the path `distance` units along it and the way it runs there (`hx`, `hz`, unit).
   * A closed path goes round; an open one runs straight on beyond its ends, so that a fore foot can
   * be set down where the animal has yet to go.
   */
  place(distance: number, out: PathPoint): PathPoint {
    const { xs, zs, run } = this;
    const d = this.plan.closed ? mod(distance, this.length) : distance;
    let lo = 0;
    let hi = run.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((run[mid] as number) <= d) lo = mid;
      else hi = mid - 1;
    }
    const x0 = xs[lo] as number;
    const z0 = zs[lo] as number;
    const dx = (xs[lo + 1] as number) - x0;
    const dz = (zs[lo + 1] as number) - z0;
    const span = Math.max(1e-9, Math.hypot(dx, dz));
    const f = (d - (run[lo] as number)) / span;
    out.x = x0 + dx * f;
    out.z = z0 + dz * f;
    out.hx = dx / span;
    out.hz = dz / span;
    return out;
  }
}

export interface PathPoint {
  x: number;
  z: number;
  hx: number;
  hz: number;
}

/** Number of the last print `foot` has made when the animal has covered `covered` units. */
export const printNumber = (g: Gait, foot: Foot, covered: number): number => Math.floor(covered / g.stride - foot.phase);

/** Ground the animal has covered when `foot` makes its print number `n`. */
export const printMoment = (g: Gait, foot: Foot, n: number): number => (n + foot.phase) * g.stride;

const scratch: PathPoint = { x: 0, z: 0, hx: 0, hz: 1 };

/**
 * Where print number `n` of `foot` lies. The prints stand to the left and right of the path itself,
 * so on a curve the hind feet follow the fore feet round it. An open path starts again from its
 * beginning: the print belongs to the round it is made in, or to the given one.
 */
export function printPlace(walk: Walk, g: Gait, foot: Foot, n: number, out: PathPoint, round = Math.floor(printMoment(g, foot, n) / walk.length)): PathPoint {
  let along = printMoment(g, foot, n) + reachOf(g, foot);
  if (!walk.plan.closed) along -= round * walk.length;
  walk.place(along, out);
  // Left of the way it walks is (hz, -hx) on the ground plane.
  const across = (-foot.side * g.gauge) / 2;
  out.x += out.hz * across;
  out.z -= out.hx * across;
  return out;
}

export interface FootState {
  x: number;
  z: number;
  /** 0 on the ground .. 1 highest. */
  lift: number;
  planted: boolean;
}

/** A foot at any moment of the walk: still where it stands, or swinging over to its next print. */
export function footAt(walk: Walk, g: Gait, foot: Foot, covered: number, out: FootState): FootState {
  const n = printNumber(g, foot, covered);
  const u = covered / g.stride - foot.phase - n;
  const round = Math.floor(covered / walk.length);
  printPlace(walk, g, foot, n, scratch, round);
  out.x = scratch.x;
  out.z = scratch.z;
  out.planted = u <= g.duty;
  out.lift = 0;
  if (!out.planted) {
    const s = smooth((u - g.duty) / (1 - g.duty));
    printPlace(walk, g, foot, n + 1, scratch, round);
    out.x += (scratch.x - out.x) * s;
    out.z += (scratch.z - out.z) * s;
    out.lift = Math.sin(Math.PI * s);
  }
  return out;
}

export interface Footfall {
  /** When the foot comes down (s, on the frame clock). */
  readonly time: number;
  readonly x: number;
  readonly z: number;
  /** Index into its feet (`feetOf`). */
  readonly foot: number;
  /** Number of the print. */
  readonly n: number;
  /** How much of the animal was there (open paths, near their ends). */
  readonly shown: number;
}

/** Every footfall of one animal between two moments, in order. For the tests, the tools and the models' sake; the world itself uses `Treads`. */
export function footfalls(walk: Walk, g: Gait, from: number, to: number): Footfall[] {
  const state: WalkState = { covered: 0, distance: 0, pace: 0, round: 0, shown: 0 };
  const point: PathPoint = { x: 0, z: 0, hx: 0, hz: 1 };
  const start = walk.at(from, state).covered;
  const end = walk.at(to, state).covered;
  const out: Footfall[] = [];
  feetOf(g).forEach((foot, i) => {
    for (let n = printNumber(g, foot, start) + 1; printMoment(g, foot, n) <= end; n++) {
      // The moment itself: the ground covered only ever grows, so halving finds it.
      const goal = printMoment(g, foot, n);
      let a = from;
      let b = to;
      for (let k = 0; k < 44; k++) {
        const mid = (a + b) / 2;
        if (walk.at(mid, state).covered < goal) a = mid;
        else b = mid;
      }
      printPlace(walk, g, foot, n, point);
      out.push({ time: b, x: point.x, z: point.z, foot: i, n, shown: walk.at(b, state).shown });
    }
  });
  return out.sort((p, q) => p.time - q.time);
}

/** Told of each footfall as it happens: index of the foot, its print, when (s) and how much of the animal is there. */
export type OnTread = (foot: number, x: number, z: number, time: number, shown: number) => void;

/**
 * Follows one animal through the frames and reports each foot as it comes down, with the moment
 * between the frames when it did. Allocates nothing while it runs.
 */
export class Treads {
  readonly walk: Walk;
  readonly gait: Gait;
  private readonly feet: readonly Foot[];
  readonly state: WalkState = { covered: 0, distance: 0, pace: 0, round: 0, shown: 0 };
  /** The animal's middle and the way it faces. */
  readonly place: PathPoint = { x: 0, z: 0, hx: 0, hz: 1 };
  private readonly last = new Float64Array(FEET.length);
  private readonly print: PathPoint = { x: 0, z: 0, hx: 0, hz: 1 };
  private before = Number.NaN;
  private covered = 0;
  private readonly onTread: OnTread;

  constructor(walk: Walk, gait: Gait, onTread: OnTread) {
    this.walk = walk;
    this.gait = gait;
    this.feet = feetOf(gait);
    this.onTread = onTread;
  }

  update(time: number): void {
    const s = this.walk.at(time, this.state);
    this.walk.place(s.distance, this.place);
    const first = Number.isNaN(this.before) || time < this.before || time - this.before > 2;
    for (let i = 0; i < this.feet.length; i++) {
      const foot = this.feet[i] as Foot;
      const n = printNumber(this.gait, foot, s.covered);
      // On the first frame, and after the clock has jumped, the feet simply stand where they are.
      if (!first && n > (this.last[i] as number)) {
        const share = (printMoment(this.gait, foot, n) - this.covered) / Math.max(1e-9, s.covered - this.covered);
        const when = this.before + (time - this.before) * Math.min(1, Math.max(0, share));
        printPlace(this.walk, this.gait, foot, n, this.print);
        this.onTread(i, this.print.x, this.print.z, when, s.shown);
      }
      this.last[i] = n;
    }
    this.before = time;
    this.covered = s.covered;
  }
}

/**
 * The real feet of an animal that is seen: told where each of them is, frame by frame, it reports a
 * foot at the moment it comes to rest. A foot that swings overtakes its animal, one that carries does
 * not move at all, whatever the model's clip, its pace or the slope: so a print is made where a foot
 * is, and none is missing. While the animal stands nothing is told: a foot that hangs in the air then
 * comes down when it goes on.
 */
export class Planted {
  private readonly at: Float64Array;
  private readonly swinging: Uint8Array;
  private readonly onTread: OnTread;
  private before = Number.NaN;

  /** `feet`: how many it has. */
  constructor(feet: number, onTread: OnTread) {
    this.at = new Float64Array(feet * 2);
    this.swinging = new Uint8Array(feet);
    this.onTread = onTread;
  }

  /** It is out of sight: whoever comes next starts afresh. */
  lose(): void {
    this.before = Number.NaN;
  }

  /** `feet`: x and z of each foot in turn; `pace`: how fast the animal itself has gone since the last frame (units a second). */
  update(feet: ArrayLike<number>, pace: number, time: number): void {
    const dt = time - this.before;
    if (dt === 0) return;
    // On the first frame, and after the clock has jumped, the feet simply stand where they are.
    const first = !(dt > 0 && dt < 0.5);
    for (let i = 0; i < this.swinging.length; i++) {
      const x = feet[i * 2] as number;
      const z = feet[i * 2 + 1] as number;
      if (first) this.swinging[i] = 0;
      else if (pace > 0.05) {
        const speed = Math.hypot(x - (this.at[i * 2] as number), z - (this.at[i * 2 + 1] as number)) / dt;
        if (speed > 0.7 * pace) this.swinging[i] = 1;
        else if (this.swinging[i] === 1 && speed < 0.35 * pace) {
          this.swinging[i] = 0;
          this.onTread(i, x, z, time, 1);
        }
      }
      this.at[i * 2] = x;
      this.at[i * 2 + 1] = z;
    }
    this.before = time;
  }
}

/**
 * The feet of an animal that something else moves (a `model` layer that sends one past): told where
 * its middle is, frame by frame, it sets them down along the way the animal goes.
 */
export class Followed {
  readonly gait: Gait;
  /** Its middle and the way it faces. */
  readonly place: PathPoint = { x: 0, z: 0, hx: 0, hz: 1 };
  private readonly feet: readonly Foot[];
  private readonly last = new Float64Array(FEET.length);
  private readonly onTread: OnTread;
  private seen = false;
  private covered = 0;
  private before = 0;

  constructor(gait: Gait, onTread: OnTread) {
    this.gait = gait;
    this.feet = feetOf(gait);
    this.onTread = onTread;
  }

  /** It is out of sight: whoever comes next starts afresh. */
  lose(): void {
    this.seen = false;
  }

  update(x: number, z: number, time: number): void {
    const { place, gait } = this;
    const dx = x - place.x;
    const dz = z - place.z;
    const moved = Math.hypot(dx, dz);
    if (this.seen && moved > 1e-5 && moved < 12) {
      const hx = dx / moved;
      const hz = dz / moved;
      for (let i = 0; i < this.feet.length; i++) {
        const foot = this.feet[i] as Foot;
        const n = printNumber(gait, foot, this.covered + moved);
        if (n <= (this.last[i] as number)) continue;
        this.last[i] = n;
        const share = (printMoment(gait, foot, n) - this.covered) / moved;
        const ahead = reachOf(gait, foot);
        const across = (-foot.side * gait.gauge) / 2;
        this.onTread(i, place.x + dx * share + hx * ahead + hz * across, place.z + dz * share + hz * ahead - hx * across, this.before + (time - this.before) * share, 1);
      }
      this.covered += moved;
      place.hx = hx;
      place.hz = hz;
    } else if (!this.seen || moved >= 12) {
      this.covered = 0;
      for (let i = 0; i < this.feet.length; i++) this.last[i] = printNumber(gait, this.feet[i] as Foot, 0);
    }
    this.seen = true;
    this.before = time;
    place.x = x;
    place.z = z;
  }
}
