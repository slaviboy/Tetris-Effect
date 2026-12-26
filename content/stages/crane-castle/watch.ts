/**
 * The guard's fire as a number: how high it burns. It flickers by itself; a landing makes it leap up, soft or hard, and it
 * sinks back. It never flashes: whatever happens, it takes some tenths of a second to rise.
 */

/** Seconds the fire takes to leap up, and to fall back by two thirds. */
export const RISES = 0.11;
export const FALLS = 1.15;
/** The most a leap adds to it. */
export const MOST_LEAP = 1.5;

/** How a fire flickers that nothing disturbs: around 1. */
export const flickerAt = (t: number): number => 1 + 0.075 * Math.sin(t * 7.3 + 1.1 * Math.sin(t * 2.9)) + 0.055 * Math.sin(t * 12.7 + 2.3) + 0.06 * Math.sin(t * 3.1 + 0.7);

export class WatchFire {
  /** What a leap has yet to give. */
  private asked = 0;
  /** What it adds now. */
  leap = 0;
  private time = 0;

  /** Something fell: `strength` 0.3 a soft landing .. 1 a drop from the top. */
  stir(strength: number): void {
    this.asked = Math.min(MOST_LEAP, Math.max(this.asked, this.leap) + strength);
  }
  /** Goes on by `dt` seconds; gives back how bright it burns, 1 on the average. */
  update(dt: number): number {
    this.time += dt;
    this.leap += (this.asked - this.leap) * (1 - Math.exp(-dt / RISES));
    this.asked *= Math.exp(-dt / FALLS);
    return flickerAt(this.time) * (1 + this.leap);
  }
}
