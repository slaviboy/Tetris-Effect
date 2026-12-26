/**
 * The galley's voyage and the stroke of her oars, in plain numbers. She lies in the opening of the river, rows
 * away behind the right bank, and after a while comes back from behind the houses on the left. While she lies
 * there her oars are held level; a salute raises them all.
 */

/** Metres along her way: where she lies, where nobody sees her any more, and where she comes from. */
export const WAY = { from: -84, rests: 0, gone: 122 } as const;
/** Metres a second at full stroke, how quickly she gathers way and loses it, and seconds to a stroke when no music leads it. */
export const PACE = { most: 3.6, gathers: 0.34, loses: 0.2, stroke: 2.5 } as const;
/** Seconds she stays away, and at least lies still. */
export const WAITS = { away: 7, lying: 26 } as const;

export type Sailing = 'lying' | 'leaving' | 'away' | 'coming';

export const eased = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class Voyage {
  way: number = WAY.rests;
  speed = 0;
  now: Sailing = 'lying';
  /** 0..1 through a stroke: 0 as the blades go into the water at the bow side. */
  stroke = 0;
  /** 0 the oars are held level .. 1 she is rowed; and 0..1 how far they are raised to a salute. */
  rowed = 0;
  raised = 0;
  private since = 0;
  private salute = 0;

  /** Off she goes, if she lies there and has lain long enough, or at once if it is an order. */
  leave(order = false): boolean {
    if (this.now !== 'lying' || (!order && this.since < WAITS.lying)) return false;
    this.now = 'leaving';
    this.since = 0;
    return true;
  }

  /** All oars up, for some seconds: a greeting. Only while she lies still. */
  greet(seconds = 3.4): boolean {
    if (this.now !== 'lying' || this.speed > 0.4) return false;
    this.salute = seconds;
    return true;
  }

  /** `every`: seconds to a stroke. */
  step(dt: number, every: number = PACE.stroke): void {
    this.since += dt;
    let want = 0;
    if (this.now === 'leaving') {
      want = PACE.most;
      if (this.way > WAY.gone) {
        [this.now, this.since, this.way, this.speed] = ['away', 0, WAY.from, 0];
      }
    } else if (this.now === 'away') {
      if (this.since > WAITS.away) {
        [this.now, this.since, this.speed] = ['coming', 0, PACE.most * 0.8];
      }
    } else if (this.now === 'coming') {
      const left = WAY.rests - this.way;
      // As fast as still lets her come to rest in time.
      want = Math.min(PACE.most, Math.sqrt(2 * PACE.loses * Math.max(0, left)) + 0.05);
      if (left < 0.05) [this.now, this.since, want] = ['lying', 0, 0];
    }
    const change = want - this.speed;
    this.speed += Math.sign(change) * Math.min(Math.abs(change), dt * (change > 0 ? PACE.gathers : PACE.loses * 1.6));
    if (this.now !== 'away') this.way += this.speed * dt;
    // The last metres she glides with her oars held level.
    const rows = this.now === 'leaving' || (this.now === 'coming' && WAY.rests - this.way > 13);
    this.rowed += ((rows ? 1 : 0) - this.rowed) * Math.min(1, dt * 1.4);
    if (this.rowed > 0.02) this.stroke = (this.stroke + dt / every) % 1;
    this.salute = Math.max(0, this.salute - dt);
    this.raised += ((this.salute > 0 ? 1 : 0) - this.raised) * Math.min(1, dt * (this.salute > 0 ? 2.6 : 1.5));
  }

  /** The drum gives the stroke: `off` is how far (0..1) the stroke should have been at this moment. It is drawn there gently. */
  drum(off: number): void {
    let apart = (((off - this.stroke) % 1) + 1) % 1;
    if (apart > 0.5) apart -= 1;
    this.stroke = (((this.stroke + apart * 0.3) % 1) + 1) % 1;
  }
}

/** Metres of an oar from her side to the end of its blade. */
export const OAR = 4.1;
/** Radians an oar swings to either side, metres its blade goes under water, and over it on the way back. */
const SWING = 0.52;
const [UNDER, OVER] = [0.3, 0.42];
/** The part of a stroke in which the blades are in the water. */
const PULL = 0.44;

export interface OarPose {
  /** Radians it is swung towards the stern, dipped below level, and its blade turned from lying flat to standing upright (0..1). */
  readonly swung: number;
  readonly dipped: number;
  readonly upright: number;
}

/** How an oar stands that goes through her side so many metres over the river. */
export function oarAt(stroke: number, rowed: number, raised: number, height: number): OarPose {
  const p = ((stroke % 1) + 1) % 1;
  const swung = p < PULL ? -Math.cos((Math.PI * p) / PULL) : Math.cos((Math.PI * (p - PULL)) / (1 - PULL));
  const wet = eased(-0.04, 0.05, p) * eased(PULL + 0.04, PULL - 0.05, p) + eased(0.95, 1.04, p);
  const angle = (over: number): number => Math.asin(Math.min(1, Math.max(-1, (height - over) / OAR)));
  const [low, high, level] = [angle(-UNDER), angle(OVER), angle(height * 0.86)];
  const down = level + (high + (low - high) * wet - level) * rowed;
  return { swung: SWING * swung * rowed * (1 - raised), dipped: down + (-1.36 - down) * raised, upright: Math.min(1, eased(-0.02, 0.05, p) * eased(PULL + 0.06, PULL, p) + eased(0.9, 0.99, p)) * rowed };
}
