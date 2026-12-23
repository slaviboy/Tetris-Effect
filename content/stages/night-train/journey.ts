import { FRONT, FRONTS, NO_FRONT, PERIOD, REGION_COUNT, frontPassed } from './country';
import { clamp01, follow, lerp, mod } from './maths';

/**
 * The journey: how far the train has come, how fast it runs, which country lies ahead and what
 * hour it is. One of these is shared by everything the world draws, so all of it moves on one
 * clock. Pure logic, no graphics.
 */

export interface Timetable {
  /** World units a second in quiet, ordinary and intense music. */
  slow: number;
  cruise: number;
  fast: number;
  /** The most the speed changes in a second, and how gently a change begins. */
  accel: number;
  ease: number;
  /** Progress of the run at which the valley, the lake, the mountains, the gorge and the coast begin. */
  arrivals: readonly number[];
  /** Seconds a region lasts when nothing measures the run (menus, endless play). */
  regionSeconds: number;
  /** Seconds a run may stand at no progress before the train travels on by its own clock. */
  patience: number;
  /** Where the story stands when the world is shown without a game (whole part: the region). */
  start: number;
  /** Least distance between two borders. */
  stretch: number;
  /** Share of the speed left under reduced motion. */
  reduced: number;
}

export const TIMETABLE: Timetable = {
  slow: 8.5,
  cruise: 13,
  fast: 19,
  accel: 0.9,
  ease: 1.2,
  arrivals: [0.14, 0.29, 0.44, 0.57, 0.7],
  regionSeconds: 46,
  patience: 40,
  start: 1.7,
  stretch: 170,
  reduced: 0.2,
};

/** What the journey listens to. */
export interface Signals {
  /** Progress of the run, 0..1; 0 when there is none. */
  progress: number;
  /** The light the run has earned: 0 at its beginning, 1 in the menus. */
  daylight: number;
  /** The music's composed intensity, and how much it belongs to a quiet passage. */
  intensity: number;
  calm: number;
  /** Heat of the play. */
  heat: number;
  /** Times the speed (a layer's reactive target). */
  pace: number;
}

/** The place in the story a run has reached: regions 0..5 and the way through each. */
export function storyOf(progress: number, arrivals: readonly number[]): number {
  const p = clamp01(progress);
  const edges = [0, ...arrivals, 1];
  for (let k = edges.length - 2; k >= 0; k--) {
    const from = edges[k] as number;
    if (p >= from) return k + Math.min(0.98, (p - from) / Math.max(1e-6, (edges[k + 1] as number) - from));
  }
  return 0;
}

/** Hours of the night against the story: where in the journey, and how much of the morning has come (0..1). */
const HOURS: readonly (readonly [number, number])[] = [
  [2.5, 0],
  [3, 0.1],
  [4, 0.32],
  [4.6, 0.5],
  [5, 0.64],
  [5.35, 0.84],
  [5.75, 1],
];

/** How much of the morning has come at a place in one round of the story. */
export function morningOf(story: number): number {
  const k = mod(story, REGION_COUNT);
  let last = HOURS[0]!;
  if (k <= last[0]) return 0;
  for (const next of HOURS) {
    if (k < next[0]) return lerp(last[1], next[1], (k - last[0]) / (next[0] - last[0]));
    last = next;
  }
  return 1;
}

/** The speed the train is asked for by the music and the play. */
export function wantedSpeed(t: Timetable, s: Pick<Signals, 'intensity' | 'calm' | 'heat' | 'pace'>, reduced: boolean): number {
  const drive = clamp01(s.intensity * 0.78 + s.heat * 0.27 - s.calm * 0.3);
  const v = drive < 0.5 ? lerp(t.slow, t.cruise, drive * 2) : lerp(t.cruise, t.fast, drive * 2 - 1);
  return Math.min(topSpeed(t), v * Math.max(0, s.pace)) * (reduced ? t.reduced : 1);
}

/** No speed is ever above this. */
export const topSpeed = (t: Timetable): number => t.fast * 1.2;

export class Journey {
  /** World units travelled since the world was built. */
  distance = 0;
  speed: number;
  /** The place in the story, counted on from round to round; its whole part is the region it wants to be in. */
  story = 0;
  /** The newest region laid ahead, and the one before the oldest front, both counted on. */
  newest = 0;
  base = 0;
  /** Where along the line the fronts in play stand, oldest first. */
  readonly fronts: number[] = [];
  /** A place in the story that can only be reached in the dark (a new run, a leap): a tunnel's business. */
  pending: number | null = null;
  /** How much of the morning has come (0 night .. 1), eased. */
  morning = 0;

  private pull = 0;
  private begun = false;
  private evening = false;
  private lastProgress = 0;
  private light = 1;
  /** Seconds without progress. */
  private still = 0;
  private waiting = 0;

  constructor(
    public timetable: Timetable = TIMETABLE,
    public reduced = false,
  ) {
    this.speed = timetable.cruise * (reduced ? timetable.reduced : 1);
  }

  /** Lets `dt` seconds pass. */
  step(dt: number, s: Signals): void {
    this.drive(dt, s);
    this.read(dt, s);
    this.layAhead(dt);
    const target = this.hour();
    this.morning += (target - this.morning) * follow(dt, 2.5);
  }

  /** The train comes out of the dark at the place that was waiting for it. */
  arrive(): void {
    if (this.pending === null) return;
    this.settle(this.pending);
    this.pending = null;
  }

  /** In the dark of a tunnel: the country ahead is the next region at once (within a run not past the coast). */
  leap(): void {
    const last = Math.floor(this.newest / REGION_COUNT) * REGION_COUNT + REGION_COUNT - 1;
    const next = this.inRun ? Math.min(this.newest + 1, last) : this.newest + 1;
    if (!this.inRun) {
      if (next > last) this.evening = true;
      this.story = Math.max(this.story, next);
    }
    this.newest = next;
    this.base = next;
    this.fronts.length = 0;
  }

  /** The way travelled, for the shaders: 0 .. PERIOD. */
  get along(): number {
    return mod(this.distance, PERIOD);
  }

  /** The region before the oldest front, 0..5. */
  get from(): number {
    return mod(this.base, REGION_COUNT);
  }

  /** Where a front stands in view at the board plane. */
  frontAt(i: number): number {
    const f = this.fronts[i];
    return f === undefined ? NO_FRONT : f - this.distance;
  }

  /** Whether a run measures the journey (or has only just begun), rather than the train's own clock. */
  private get inRun(): boolean {
    return this.lastProgress > 0.001 || (this.light < 0.9 && this.still < this.timetable.patience);
  }

  private settle(story: number): void {
    this.story = story;
    this.newest = Math.floor(story);
    this.base = this.newest;
    this.fronts.length = 0;
    this.evening = false;
    this.morning = this.hour();
  }

  private hour(): number {
    const k = mod(this.story, REGION_COUNT);
    // Travelling on by its own clock, the coast's morning turns into the evening of the next fields.
    if (this.evening && k < 0.6) return Math.max(0, 1 - k / 0.6);
    return morningOf(this.story);
  }

  private drive(dt: number, s: Signals): void {
    const t = this.timetable;
    const share = this.reduced ? t.reduced : 1;
    const accel = t.accel * share;
    const want = wantedSpeed(t, s, this.reduced);
    const pull = Math.min(accel, Math.max(-accel, (want - this.speed) / 4));
    this.pull += (pull - this.pull) * follow(dt, t.ease);
    const before = this.speed;
    this.speed = Math.max(0, this.speed + this.pull * dt);
    this.distance += (before + this.speed) * 0.5 * dt;
  }

  /** Follows the run, or its own clock without one. */
  private read(dt: number, s: Signals): void {
    const t = this.timetable;
    const round = Math.floor(this.story / REGION_COUNT) * REGION_COUNT;
    const place = storyOf(s.progress, t.arrivals);
    if (!this.begun) {
      this.begun = true;
      this.light = s.daylight;
      this.lastProgress = s.progress;
      this.settle(s.progress > 0.001 || s.daylight < 0.9 ? place : t.start);
      return;
    }
    // A run that starts over: its progress falls back, or the night falls again.
    const restarted = s.progress < this.lastProgress - 0.05 || s.daylight < this.light - 0.15;
    this.light = Math.max(s.daylight, restarted ? s.daylight : this.light - dt * 0.02);
    this.still = s.progress > this.lastProgress + 1e-4 || restarted ? 0 : this.still + dt;
    this.lastProgress = s.progress;
    const running = this.inRun;
    if (restarted && s.daylight < 0.9 && round + place < this.story - 0.4) {
      this.pending = round + REGION_COUNT + place;
      this.waiting = 0;
    } else if (this.pending !== null) {
      // Whoever draws the tunnel fetches it from the dark; without one it simply arrives.
      if (running) this.pending = Math.max(this.pending, Math.floor(this.pending / REGION_COUNT) * REGION_COUNT + place);
      this.waiting += dt;
      if (this.waiting > 6) this.arrive();
    } else if (running) {
      this.story = Math.max(this.story, Math.min(round + place, this.story + dt * 0.5));
      if (Math.floor(round + place) >= this.newest + 2) {
        this.pending = round + place;
        this.waiting = 0;
      }
    } else {
      const next = this.story + dt / t.regionSeconds;
      if (Math.floor(next / REGION_COUNT) > Math.floor(this.story / REGION_COUNT)) this.evening = true;
      this.story = next;
    }
  }

  /** Lays the next front beyond the right edge and forgets those that have left on the other side. */
  private layAhead(dt: number): void {
    const t = this.timetable;
    while (this.fronts.length > 0 && frontPassed(this.fronts[0]! - this.distance)) {
      this.fronts.shift();
      this.base++;
    }
    if (this.pending !== null || Math.floor(this.story) <= this.newest) return;
    if (this.fronts.length >= FRONTS) {
      // A very quick run: the oldest border is hurried out of the far distance to make room.
      this.fronts[0]! -= Math.max(60, this.speed * 4) * dt;
      return;
    }
    const last = this.fronts[this.fronts.length - 1];
    if (last !== undefined && last - this.distance > FRONT.lead - t.stretch) return;
    this.fronts.push(this.distance + FRONT.lead);
    this.newest++;
  }
}
