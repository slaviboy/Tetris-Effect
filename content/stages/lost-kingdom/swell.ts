/** What a run wakes in the old place, as plain numbers: light, water and the rings on the pool. Nothing in here jumps. */

/** A light or a flow that something wakes: it rises softly, stays a moment, and sinks back. */
export class Swell {
  /** What it adds now. */
  now = 0;
  /** What has been asked of it and is not there yet. */
  private asked = 0;
  private readonly rises: number;
  private readonly falls: number;
  private readonly most: number;

  /** Seconds to rise by two thirds, seconds to sink by two thirds, and the most it can reach. */
  constructor(rises: number, falls: number, most: number) {
    this.rises = rises;
    this.falls = falls;
    this.most = most;
  }
  wake(by: number): void {
    this.asked = Math.min(this.most, Math.max(this.asked, this.now) + Math.max(0, by));
  }
  update(dt: number): number {
    const step = Math.max(0, dt);
    this.now += (this.asked - this.now) * (1 - Math.exp(-step / this.rises));
    this.asked *= Math.exp(-step / this.falls);
    return this.now;
  }
}

/**
 * Something that touches the water, as the ring it leaves there: round which place (metres of the site) and how long a stretch to the left
 * and right of it, how far from there the ring begins, how wide its crest is and how high (metres).
 */
export interface Touch {
  readonly x: number;
  readonly z: number;
  readonly long: number;
  readonly from: number;
  readonly crest: number;
  readonly high: number;
}
/** Touches the pool can take in with one step of its waves. */
export const TOUCHES = 6;

/** What has touched the water and waits for the next step of the waves. When nobody looks at the water, what is old is forgotten. */
export class Touches {
  private readonly waiting: Touch[] = [];

  add(touch: Touch): void {
    if (this.waiting.length >= 4 * TOUCHES) this.waiting.shift();
    this.waiting.push(touch);
  }
  /** The next ones, the first first. */
  take(): readonly Touch[] {
    return this.waiting.splice(0, TOUCHES);
  }
}
