/**
 * What the grove is doing (pure TypeScript, unit-tested): which trees the sun has reached, how many
 * of each tree's insects are in the air, and what the game has asked of them. The swarm's shader
 * reads a few dozen numbers of it a frame; every insect works out the rest for itself.
 */
import { TREES } from './grove';

/** How the grove answers and how much goes on: what the manifest sets. */
export interface Temper {
  /** Share of a tree's insects that make rounds at night, and by day (about half of them are out at any moment). */
  readonly nightFlight: number;
  readonly dayFlight: number;
  /** What the end of the run, its heat and the music add to the day's share. */
  readonly laterFlight: number;
  readonly heatFlight: number;
  readonly musicFlight: number;
  /** Shares of the insects that one, two, three and four lines lift off. */
  readonly clearShares: readonly [number, number, number, number];
  /** How far a clear of one to four lines opens the wings it passes. */
  readonly clearOpens: readonly [number, number, number, number];
  /** Share of the near and middle trees that joins the QUAD's river. */
  readonly riverShare: number;
  /** Seconds a clear's lift lasts, and what every line adds. */
  readonly clearLong: number;
  readonly clearLonger: number;
  /** Seconds the sun takes to come down a tree, and to leave it when a new run begins. */
  readonly wakeSeconds: number;
  readonly duskSeconds: number;
}

export const TEMPER: Temper = {
  nightFlight: 0.016,
  dayFlight: 0.26,
  laterFlight: 0.14,
  heatFlight: 0.1,
  musicFlight: 0.1,
  clearShares: [0.12, 0.2, 0.28, 0.2],
  clearOpens: [0.55, 0.7, 0.85, 1],
  riverShare: 0.5,
  clearLong: 3.5,
  clearLonger: 0.3,
  wakeSeconds: 12,
  duskSeconds: 2,
};

export interface TreeState {
  /** How far the sun has come down it: 0 dark, 1.25 lit to the foot. */
  front: number;
  /** Share of its insects that make rounds. */
  active: number;
  /** Seconds since it began to wake (large when that is long ago, or when it sleeps). */
  lift: number;
  /** Between waking and falling asleep. */
  awake: boolean;
}

export interface PassingSlot {
  start: number;
  share: number;
  open: number;
  long: number;
}

export interface ShiverSlot {
  x: number;
  y: number;
  z: number;
  start: number;
}

export interface FloodSlot {
  start: number;
  share: number;
}

/** What the frame tells the grove. */
export interface Moment {
  readonly dt: number;
  /** The run's daylight and how far it is, 0..1; its heat; the music's intensity (0.5 = usual). */
  readonly daylight: number;
  readonly progress: number;
  readonly heat: number;
  readonly intensity: number;
  /** Where the music is in its four-bar phrase, 0..1 (below 0: no music). */
  readonly phrase: number;
}

/** What the director is told about the swarm it directs. */
export interface Company {
  /** Seconds a river needs from its first insect to its last. */
  readonly riverLasts: number;
  /** Seconds of one breath. */
  readonly breathPeriod: number;
  /** The clusters a landing can wake, left and right, the nearest first. */
  readonly clusters: readonly [readonly Spot[], readonly Spot[]];
}
export type Spot = readonly [number, number, number];

/** How much faster or slower the grove breathes, at most, to come into step with the music. */
const YIELD = 0.3;

/** Long enough ago that nothing of it is left. */
const LONG_AGO = -1000;
const LIT = 1.25;
/** Seconds after which a clear, a landing or a river has let go of every insect. */
const CLEAR_REST = 3;
const LOCK_LASTS = 3.4;

export const CLEAR_SLOTS = 4;
export const LOCK_SLOTS = 4;

export class Director {
  /** The grove's own clock, seconds. */
  time = 60;
  /** Breaths drawn so far. */
  turn = 8;
  readonly trees: TreeState[];
  readonly clears: PassingSlot[];
  readonly locks: ShiverSlot[];
  readonly rivers: [FloodSlot, FloodSlot];
  readonly #temper: Temper;
  readonly #company: Company;
  #light = -1;
  /** Landings so far, left and right: they take turns among the clusters of their side. */
  readonly #landings: [number, number] = [0, 0];

  constructor(temper: Temper, company: Company) {
    this.#temper = temper;
    this.#company = company;
    this.trees = TREES.map(() => ({ front: 0, active: temper.nightFlight, lift: -LONG_AGO, awake: false }));
    this.clears = Array.from({ length: CLEAR_SLOTS }, () => ({ start: LONG_AGO, share: 0, open: 0, long: temper.clearLong }));
    this.locks = Array.from({ length: LOCK_SLOTS }, () => ({ x: 0, y: 500, z: 0, start: LONG_AGO }));
    this.rivers = [
      { start: LONG_AGO, share: 0 },
      { start: LONG_AGO, share: 0 },
    ];
  }

  update(m: Moment): void {
    const dt = Math.max(0, m.dt);
    this.time += dt;
    // The grove breathes with the music where the two are about as long: it hurries or lingers a
    // little until they are in step, and never jumps.
    const behind = m.phrase < 0 ? 0 : ((((m.phrase - this.turn) % 1) + 1.5) % 1) - 0.5;
    this.turn += (dt / this.#company.breathPeriod) * (1 + Math.max(-YIELD, Math.min(YIELD, behind * 1.6)));
    // A jump in the light (the first frame, a menu, a new run) is not a sunrise: the grove is simply there.
    const jump = this.#light < 0 || Math.abs(m.daylight - this.#light) > 0.25;
    // Within a run the light only grows. It falls when a new run begins, and then the sun leaves
    // every tree at once: one that went on being lit would stand as a patch of day in the night.
    const falling = m.daylight < this.#light - 1e-6;
    this.#light = m.daylight;
    const t = this.#temper;
    const day = Math.min(0.62, t.dayFlight + t.laterFlight * m.progress + t.heatFlight * m.heat + t.musicFlight * (m.intensity - 0.5));
    this.trees.forEach((s, i) => {
      const dawn = TREES[i]!.dawn;
      if (!s.awake && !falling && m.daylight >= dawn) {
        s.awake = true;
        s.lift = 0;
      } else if (s.awake && falling) {
        s.awake = false;
        s.lift = -LONG_AGO;
      }
      s.lift = Math.min(-LONG_AGO, s.lift + dt);
      if (jump) {
        s.awake = m.daylight >= dawn;
        s.front = s.awake ? LIT : 0;
        s.lift = -LONG_AGO;
      } else {
        s.front = Math.min(LIT, Math.max(0, s.front + (s.awake ? dt / t.wakeSeconds : -dt / t.duskSeconds)));
      }
      const lit = Math.min(1, s.front);
      const want = t.nightFlight + (day - t.nightFlight) * lit * lit * (3 - 2 * lit);
      s.active = jump ? want : s.active + (want - s.active) * (1 - Math.exp(-dt / (want > s.active ? 3 : 1.6)));
    });
  }

  /** Lines were cleared: the front takes a share of the insects with it. `strength` 0..1 is the player's setting. */
  clear(lines: number, strength: number): void {
    if (lines <= 0 || strength <= 0) return;
    const n = Math.min(4, lines) - 1;
    if (n === 3 && this.#river(strength)) {
      this.#pass(3, strength);
      return;
    }
    this.#pass(n === 3 ? 2 : n, strength);
  }

  /** The nearest clusters on the side the piece landed on shiver, one after the other. */
  lock(column: number, strength: number): void {
    if (strength <= 0) return;
    const slot = this.locks.find((s) => this.time - s.start > LOCK_LASTS);
    if (!slot) return;
    const side = column < 5 ? 0 : 1;
    const spots = this.#company.clusters[side];
    const at = spots[this.#landings[side]++ % Math.max(1, spots.length)];
    if (!at) return;
    [slot.x, slot.y, slot.z] = at;
    slot.start = this.time;
  }

  /** The two halves of the swarm take turns: a second QUAD during the first sends the other half. */
  #river(strength: number): boolean {
    const slot = this.rivers.find((r) => this.time - r.start > this.#company.riverLasts);
    if (!slot) return false;
    slot.start = this.time;
    slot.share = this.#temper.riverShare * Math.min(1, strength);
    return true;
  }

  /** A slot is taken again only when it has set down everyone it lifted. */
  #pass(n: number, strength: number): void {
    const slot = this.clears.find((c) => this.time - c.start > c.long + CLEAR_REST);
    if (!slot) return;
    const t = this.#temper;
    slot.start = this.time;
    slot.share = t.clearShares[n]! * Math.min(1, strength);
    slot.open = t.clearOpens[n]! * Math.min(1, 0.4 + 0.6 * strength);
    slot.long = t.clearLong + t.clearLonger * (n + 1);
  }
}
