/**
 * What the jaguar does on the old altar, as plain numbers. Its model has one long clip: first it stands and breathes, then it
 * stretches, then it washes a paw, and there the clip closes. Two needles run over it, and one takes over from the other where the
 * jaguar should do something else than what comes next.
 */

/** Where in the clip it does what (seconds). */
export const CALM = [0, 4.5] as const;
export const STRETCH = [4.5, 10.8] as const;
export const WASH = [10.8, 14.667] as const;
export type Doing = 'calm' | 'stretch' | 'wash';

export class Rest {
  doing: Doing = 'calm';
  /** Where the needle is that leads, and the one it took over from; how much the first counts by now (0..1). */
  lead = 0;
  last = 0;
  share = 1;
  private takes = 1;
  private asked: Doing | null = null;
  /** Seconds until it does something of itself. */
  private wait: number;
  private readonly chance: () => number;

  constructor(chance: () => number = Math.random) {
    this.chance = chance;
    this.wait = 9 + 10 * chance();
  }
  /** Somebody wants it to do something: it does so as soon as it can. */
  ask(what: Doing): void {
    if (this.doing === 'calm') this.asked = what;
  }
  /** The leading needle goes on somewhere else, and takes over within so many seconds. */
  private over(to: number, takes: number): void {
    [this.last, this.lead, this.share, this.takes] = [this.lead, to, 0, takes];
  }
  update(dt: number): void {
    const step = Math.max(0, dt);
    this.lead += step;
    this.last = Math.min(WASH[1], this.last + step);
    this.share = Math.min(1, this.share + step / this.takes);
    // Not while one is still taking over from the other.
    if (this.share < 1) return;
    if (this.doing === 'calm') {
      this.wait -= step;
      if (this.wait <= 0 && !this.asked) this.asked = this.chance() < 0.6 ? 'wash' : 'stretch';
      if (this.asked === 'wash') {
        this.begins('wash');
        this.over(WASH[0], 1);
      } else if (this.asked === 'stretch') {
        // The clip goes on into it by itself.
        if (this.lead >= STRETCH[0]) this.begins('stretch');
      } else if (this.lead >= CALM[1] - 1.3) this.over(CALM[0], 1.3);
    } else if (this.doing === 'stretch' && this.lead >= STRETCH[1]) {
      this.begins('calm');
      this.over(CALM[0], 0.9);
    } else if (this.doing === 'wash' && this.lead >= WASH[1]) {
      this.begins('calm');
      this.lead -= WASH[1];
    }
  }
  private begins(what: Doing): void {
    this.doing = what;
    this.asked = null;
    this.wait = 12 + 22 * this.chance();
  }
}

/** Something that follows without a jerk, as a head does: it speeds up, and slows down before it gets there. */
export class Eased {
  now = 0;
  private speed = 0;
  private readonly quick: number;
  /** `quick`: how fast it follows (one over about the seconds it needs). */
  constructor(quick: number) {
    this.quick = quick;
  }
  update(target: number, dt: number): number {
    // Critically damped, worked out exactly for the step.
    const w = this.quick * 2;
    const step = Math.max(0, dt);
    const off = this.now - target;
    const rest = Math.exp(-w * step);
    const by = (this.speed + w * off) * step;
    this.now = target + (off + by) * rest;
    this.speed = (this.speed - w * by) * rest;
    return this.now;
  }
}
