import { smooth } from './celestial';

/**
 * Who comes out of the sky, and when: the choreography of the beasts, as pure logic.
 *
 * There is one stage on either side of the board, and on each at most one beast. A beast's turn is
 * always the same story: its constellation is brought forward, gold dust gathers out of the drawn
 * lines into a body, the animal stands and breathes, takes a few steps, comes apart and falls back
 * into its stars, and the constellation returns to its place. The two sides take turns, so that there
 * is one beast to look at, and for a few seconds two.
 *
 * Only a constellation the pen has finished can wake, and one that has just been finished wakes next:
 * the player's lines draw it, then it comes alive.
 *
 * A QUAD sends a beast out: whoever is standing leaves its stars and passes the board on its own
 * side, then goes home as dust. A second QUAD during the first sends the other side's beast after it
 * rather than starting the same one again; a third only makes the gold run faster (`surge`). Nobody
 * vanishes to make room: one that is just gathering is hurried, and where one is still falling back
 * into its stars the next waits for it.
 */

export type Phase = 'away' | 'gather' | 'stand' | 'walk' | 'run' | 'dissolve';

export interface BeastPlan {
  /** Which side of the board its constellation stands on: 0 left, 1 right. */
  readonly side: 0 | 1;
  /** Can it be sent past the board? */
  readonly runs: boolean;
}

export interface Timing {
  /** Seconds after the start of a run (or of the world) at which the two sides first wake. */
  readonly first: readonly [number, number];
  /** Seconds the constellation takes to come forward, and to go back. */
  readonly rise: number;
  readonly sink: number;
  /** Seconds the dust takes to gather into a body, and to fall back into the stars. */
  readonly gather: number;
  readonly dissolve: number;
  /** Seconds a beast stands (between these two), and walks. */
  readonly stand: readonly [number, number];
  readonly walk: number;
  /** Seconds a side stays empty between two beasts (between these two). */
  readonly rest: readonly [number, number];
  /** Seconds in which whoever is out comes apart when a new run begins. */
  readonly clear: number;
  /** Seconds the dust needs when a QUAD calls a beast that is not out, and seconds of the run. */
  readonly call: number;
  readonly run: number;
  /** Seconds after a QUAD in which the next one varies it instead of repeating it. */
  readonly cooldown: number;
}

/** What one side is doing; the renderer reads it every frame. */
export interface Act {
  readonly side: 0 | 1;
  /** Index of the beast (into the plans), or -1. */
  beast: number;
  phase: Phase;
  /** Seconds in this phase, and how long it lasts. */
  time: number;
  length: number;
  /** 0..1: dust gathered out of the lines, and dust gone back to the stars. */
  gather: number;
  scatter: number;
  /** The beast whose constellation is in front (it is still on its way back when the beast itself is gone), or -1; how far it has been brought forward, 0..1; seconds it has walked. */
  front: number;
  near: number;
  walked: number;
  /** The one before it, if its constellation has not reached its place yet, and the same of it. */
  leaving: number;
  left: number;
  strayed: number;
  /** How fast each of the two is on its way, the whole way a second (below 0: homeward). */
  speed: number;
  leftSpeed: number;
  /** 0..1: standing clip to walking clip. */
  stride: number;
  /** It was called by a QUAD: it sets out as soon as it stands. */
  called: boolean;
  /** A QUAD came while the last one was falling back into its stars: the next is called right after it. */
  queued: boolean;
  /** 0..1 along its way past the board. */
  run: number;
  /** Counts the runs (a new one makes the renderer lay out a new way). */
  runs: number;
}

export interface DirectorInput {
  /** Has the pen finished this beast's constellation? */
  readonly ready: (beast: number) => boolean;
  /** 0..1: how busy the sky may be (heat of the run, daylight): shorter rests, both sides at once. */
  readonly busy: number;
}

const newAct = (side: 0 | 1): Act => ({ side, beast: -1, phase: 'away', time: 0, length: 0, gather: 0, scatter: 0, front: -1, near: 0, walked: 0, leaving: -1, left: 0, strayed: 0, speed: 0, leftSpeed: 0, stride: 0, called: false, queued: false, run: 0, runs: 0 });

/** Seconds in which a constellation takes up a new speed: one that is called back halfway home slows down first and then turns. */
const SWING = 0.2;

/** A constellation a moment further on its way, and its speed then. `pace`: the speed it tends to. */
function moved(at: number, speed: number, pace: number, dt: number): [at: number, speed: number] {
  const now = speed + (pace - speed) * (1 - Math.exp(-dt / SWING));
  const to = Math.min(1, Math.max(0, at + now * dt));
  return [to, to === 0 || to === 1 ? 0 : now];
}

export class Director {
  readonly plans: readonly BeastPlan[];
  readonly timing: Timing;
  readonly acts: readonly [Act, Act] = [newAct(0), newAct(1)];
  /** 0..1: the gold runs faster (a QUAD inside another's run); drains away by itself. */
  surge = 0;
  private readonly random: () => number;
  private clock = 0;
  private lastCall = -1e9;
  private lastSide: 0 | 1 = 1;
  /** Beasts seen ready, in the order they became so. */
  private readonly known: number[] = [];
  /** Beasts whose turn it is before all others (just drawn). */
  private readonly fresh: number[] = [];
  private readonly turn: [number, number] = [-1, -1];
  /** Sides whose next beast comes as at the start of a run. */
  private readonly early: [boolean, boolean] = [false, false];

  constructor(plans: readonly BeastPlan[], timing: Timing, random: () => number) {
    this.plans = plans;
    this.timing = timing;
    this.random = random;
    this.reset();
  }

  /** A new run: the stages are cleared (whoever is out goes home) and wait for their first turn. */
  reset(): void {
    this.known.length = 0;
    this.fresh.length = 0;
    this.lastCall = -1e9;
    this.turn[0] = -1;
    this.turn[1] = -1;
    for (const a of this.acts) {
      a.queued = false;
      if (a.phase === 'away') {
        a.time = 0;
        a.length = this.timing.first[a.side];
      } else {
        this.early[a.side] = true;
        if (a.phase !== 'dissolve') this.enter(a, 'dissolve', this.timing.clear);
      }
    }
  }

  /** Everyone goes home (the game is over). */
  dismissAll(): void {
    for (const a of this.acts) {
      a.queued = false;
      if (a.phase !== 'away') this.dismiss(a);
    }
  }

  private dismiss(a: Act): void {
    if (a.phase === 'dissolve') return;
    this.enter(a, 'dissolve', this.timing.dissolve);
  }

  private enter(a: Act, phase: Phase, length: number): void {
    a.phase = phase;
    a.time = 0;
    a.length = Math.max(0.01, length);
    a.called = false;
    if (phase === 'gather') {
      a.gather = 0;
      a.scatter = 0;
      a.stride = 0;
      a.run = 0;
    } else if (phase === 'dissolve') a.scatter = 0;
  }

  private span(range: readonly [number, number]): number {
    return range[0] + (range[1] - range[0]) * this.random();
  }

  /** The next beast of a side: one just drawn, else the next in turn after the last one shown. */
  private choose(side: 0 | 1, input: DirectorInput, running: boolean): number {
    const fits = (b: number): boolean => this.plans[b]?.side === side && input.ready(b) && (!running || (this.plans[b]?.runs ?? false));
    const i = this.fresh.findIndex(fits);
    if (i >= 0) return this.fresh.splice(i, 1)[0] as number;
    const n = this.plans.length;
    for (let k = 1; k <= n; k++) {
      const b = (this.turn[side] + k + n) % n;
      if (fits(b)) return b;
    }
    return -1;
  }

  private begin(a: Act, beast: number, seconds: number): void {
    if (a.front !== beast) {
      // The constellation before it finds its way home by itself.
      if (a.front >= 0 && a.near > 0) {
        a.leaving = a.front;
        a.left = a.near;
        a.leftSpeed = a.speed;
        a.strayed = a.walked;
      }
      a.front = beast;
      a.near = 0;
      a.speed = 0;
      a.walked = 0;
    }
    a.beast = beast;
    this.turn[a.side] = beast;
    this.enter(a, 'gather', seconds);
  }

  /**
   * A QUAD or a perfect clear. Returns the side whose beast sets out, or null when both are already
   * on their way (the gold surges instead) or none can.
   */
  quad(input: DirectorInput): 0 | 1 | null {
    const again = this.clock - this.lastCall < this.timing.cooldown;
    const next = this.acts[this.lastSide === 0 ? 1 : 0];
    const sides = again ? [next] : [next, this.acts[this.lastSide]];
    // Whoever stands there already goes first, then one that is just gathering, then one that has to
    // be called; one that would have to wait for another comes last. Within each the sides take turns.
    for (const way of [this.standing, this.gathering, this.calling, this.waiting]) {
      for (const a of sides) {
        if (a.phase === 'run' || a.called || a.queued || !way(a, input)) continue;
        this.lastCall = this.clock;
        this.lastSide = a.side;
        return a.side;
      }
    }
    this.surge = 1;
    return null;
  }

  private readonly standing = (a: Act): boolean => {
    if ((a.phase !== 'stand' && a.phase !== 'walk') || !this.plans[a.beast]?.runs) return false;
    this.set(a);
    return true;
  };

  private readonly gathering = (a: Act): boolean => {
    if (a.phase !== 'gather' || !this.plans[a.beast]?.runs) return false;
    a.length = Math.min(a.length, this.timing.call);
    a.called = true;
    return true;
  };

  private readonly calling = (a: Act, input: DirectorInput): boolean => {
    if (a.phase !== 'away') return false;
    const beast = this.choose(a.side, input, true);
    if (beast < 0) return false;
    this.begin(a, beast, this.timing.call);
    a.called = true;
    return true;
  };

  private readonly waiting = (a: Act, input: DirectorInput): boolean => {
    if (a.phase !== 'dissolve' || !this.plans.some((p, b) => p.side === a.side && p.runs && input.ready(b))) return false;
    a.queued = true;
    return true;
  };

  private set(a: Act): void {
    this.enter(a, 'run', this.timing.run);
    a.gather = 1;
    a.runs++;
  }

  update(dt: number, input: DirectorInput): void {
    if (dt <= 0) return;
    const t = this.timing;
    this.clock += dt;
    this.surge = Math.max(0, this.surge - dt / 5);
    this.plans.forEach((_, b) => {
      if (!this.known.includes(b) && input.ready(b)) {
        this.known.push(b);
        this.fresh.push(b);
      }
    });
    for (const a of this.acts) {
      const other = this.acts[a.side === 0 ? 1 : 0];
      a.time += dt;
      const done = a.time >= a.length;
      if (a.leaving >= 0) {
        [a.left, a.leftSpeed] = moved(a.left, a.leftSpeed, -1 / t.sink, dt);
        if (a.left === 0) a.leaving = -1;
      }
      switch (a.phase) {
        case 'away': {
          [a.near, a.speed] = moved(a.near, a.speed, -1 / t.sink, dt);
          if (a.near === 0) {
            a.front = -1;
            a.walked = 0;
          }
          // The sides take turns: this one waits while the other's beast has only just come,
          // unless the sky is busy.
          const crowded = input.busy < 0.6 && (other.phase === 'gather' || other.phase === 'stand' || other.phase === 'run');
          if (!done || crowded || a.near > 0.02) break;
          const beast = this.choose(a.side, input, false);
          if (beast >= 0) this.begin(a, beast, t.gather);
          break;
        }
        case 'gather': {
          // It stands there when the animal does, whatever it lost in setting out.
          [a.near, a.speed] = moved(a.near, a.speed, 1 / Math.max(SWING, Math.min(t.rise, a.length) - 1.5 * SWING), dt);
          // By its own pace and not by the clock, so that one that is called halfway only hurries.
          a.gather = Math.min(1, a.gather + dt / a.length);
          if (a.gather < 1) break;
          if (a.called) this.set(a);
          else this.enter(a, 'stand', this.span(t.stand));
          break;
        }
        case 'stand': {
          [a.near, a.speed] = moved(a.near, a.speed, 1 / t.rise, dt);
          if (done) this.enter(a, 'walk', t.walk);
          break;
        }
        case 'walk': {
          // Into the step, and out of it before it comes apart.
          a.stride = smooth(0, 0.9, a.time);
          a.walked += dt * a.stride;
          if (done) this.dismiss(a);
          break;
        }
        case 'run': {
          a.stride = smooth(0, 0.7, a.time);
          a.run = Math.min(1, a.time / a.length);
          if (done) this.dismiss(a);
          break;
        }
        case 'dissolve': {
          a.scatter = Math.min(1, a.time / a.length);
          a.walked += dt * a.stride * (1 - a.scatter);
          // The constellation starts back as soon as most of the dust has come home.
          [a.near, a.speed] = moved(a.near, a.speed, a.scatter > 0.55 ? -1 / t.sink : 0, dt);
          if (!done) break;
          a.beast = -1;
          a.gather = 0;
          a.scatter = 0;
          a.stride = 0;
          a.run = 0;
          this.enter(a, 'away', this.early[a.side] ? t.first[a.side] : this.span(t.rest) * (1 - 0.6 * Math.min(1, input.busy)));
          this.early[a.side] = false;
          if (a.queued) {
            a.queued = false;
            this.calling(a, input);
          }
          break;
        }
      }
    }
  }
}
