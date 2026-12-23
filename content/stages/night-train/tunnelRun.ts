import { clamp01, lerp, smooth } from './maths';

/**
 * A passage through a tunnel, as times and edges. Its mouth sweeps across the picture from the
 * side the train is heading for (the right), the wall stays for a while, then the far mouth sweeps
 * across in the same direction and the country beyond comes into view. Pure logic.
 *
 * Edges are measured as the picture is: x divided by the distance from the eye, so −1 .. 1 covers
 * a little more than a 21:9 screen.
 */

export interface TunnelOptions {
  /** Seconds the first mouth takes across the picture, the wall stays, and the far mouth takes. */
  close: number;
  inside: number;
  open: number;
  /** Seconds a second call while inside adds, and the longest the wall may stay. */
  extend: number;
  longest: number;
  /** Seconds after a passage before the next one. */
  rest: number;
  /** Seconds of the three parts when a new run begins (the journey starts over in the dark). */
  quick: readonly [number, number, number];
}

/** Half the picture in the edges' measure, with room for the mouth's own softness and curve. */
export const REACH = 1.35;

export type TunnelCall = 'entered' | 'extended' | 'refused';

export class TunnelRun {
  /** Seconds since the mouth appeared, or −1 outside. */
  private at = -1;
  private times: [number, number, number] = [2, 4, 2];
  private rested = Infinity;
  private crossed = false;
  /** The present passage is the short one in which a new run begins. */
  private brief = false;

  constructor(readonly options: TunnelOptions) {}

  get running(): boolean {
    return this.at >= 0;
  }

  /** The whole picture is wall: what lies outside may be changed. */
  get dark(): boolean {
    return this.at >= this.times[0] && this.at < this.times[0] + this.times[1];
  }

  /** Seconds since the last passage ended. */
  get restedFor(): number {
    return this.rested;
  }

  /**
   * Asks for a passage: a new one, a longer stay in the present one, or none while the last is
   * still fresh. `inside` sets how long the wall stays (music that has a tunnel of its own).
   */
  call(quick = false, inside?: number): TunnelCall {
    const o = this.options;
    if (this.running) {
      if (quick || this.at >= this.times[0] + this.times[1]) return 'refused';
      const longer = Math.min(o.longest, this.times[1] + o.extend);
      if (longer <= this.times[1]) return 'refused';
      this.times[1] = longer;
      return 'extended';
    }
    if (!quick && this.rested < o.rest) return 'refused';
    this.times = quick ? [...o.quick] : [o.close, inside === undefined ? o.inside : Math.min(o.longest, Math.max(1, inside)), o.open];
    this.at = 0;
    this.crossed = false;
    this.brief = quick;
    return 'entered';
  }

  /** Lets `dt` seconds pass. Returns true once a passage: when the last of the old country is out of sight. */
  step(dt: number): boolean {
    if (!this.running) {
      this.rested += dt;
      return false;
    }
    this.at += dt;
    const [close, inside, open] = this.times;
    let hidden = false;
    if (!this.crossed && this.at >= close) {
      this.crossed = true;
      hidden = true;
      // A long frame must not carry the train out of a tunnel nobody saw.
      this.at = Math.min(this.at, close + Math.max(0, inside - 0.05));
    }
    if (this.at >= close + inside + open) {
      this.at = -1;
      // The beginning of a run is no tunnel yet: its first QUAD shall have one, however soon it comes.
      this.rested = this.brief ? Infinity : 0;
    }
    return hidden;
  }

  /** Where the mouth we came in by stands: the wall is to the right of it. */
  get entrance(): number {
    if (!this.running) return REACH;
    return lerp(REACH, -REACH, sweep(clamp01(this.at / this.times[0])));
  }

  /** Where the mouth ahead stands: the country is to the right of it. */
  get exit(): number {
    if (!this.running) return REACH;
    return lerp(REACH, -REACH, sweep(clamp01((this.at - this.times[0] - this.times[1]) / this.times[2])));
  }

  /** How much of the picture is wall, 0..1. */
  get cover(): number {
    return this.running ? clamp01((this.exit - this.entrance) / (2 * REACH)) : 0;
  }
}

/** A mouth crosses at an even pace; only its first and last moments are eased. */
function sweep(t: number): number {
  return lerp(t, smooth(0, 1, t), 0.5);
}

/** The wall (0..1) at a place in the picture, for a mouth `soft` wide. The shader's twin is in tunnel.ts. */
export function wallAt(x: number, entrance: number, exit: number, soft: number): number {
  return smooth(entrance - soft, entrance + soft, x) * (1 - smooth(exit - soft, exit + soft, x));
}

/**
 * The distance between two lamps on the wall. They pass at the train's own speed, so the rhythm of
 * light is speed / spacing: never more than `mostPerSecond`, even at the highest speed.
 */
export function lampSpacing(wanted: number, topSpeed: number, mostPerSecond: number): number {
  return Math.max(wanted, topSpeed / Math.max(0.05, mostPerSecond));
}
