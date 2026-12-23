import { DEG, EYE } from './sheet';

/**
 * Which drop falls where, and when: a pool of a fixed number of blooms in the water, shared by the
 * world's own slow drops and the ones the player's pieces send. A landing always finds room unless
 * the lake is full of other landings; the world's own drops leave places free for them.
 */

export interface Drop {
  readonly x: number;
  readonly z: number;
  /** When it touches the water (it falls for `fall` seconds before that). */
  readonly touch: number;
  readonly life: number;
  readonly scale: number;
  readonly turn: number;
  readonly strength: number;
}

/** Seconds a drop falls from `height` units over the lake: gravity at three units to the metre, a little slower, as the eye likes it. */
export const fallSeconds = (height: number): number => Math.sqrt((2 * height) / 26);

/** Height of a falling drop over the water, `before` seconds before it touches. */
export function fallHeight(height: number, before: number): number {
  const all = fallSeconds(height);
  const t = Math.min(1, Math.max(0, (all - before) / all));
  return height * (1 - t * t);
}

export class DropPool {
  private readonly ends: Float64Array;
  private readonly own: Uint8Array;

  constructor(
    readonly size: number,
    /** Places the world's own drops never take. */
    readonly kept: number,
  ) {
    this.ends = new Float64Array(size).fill(-1e9);
    this.own = new Uint8Array(size);
  }

  busy(now: number): number {
    let n = 0;
    for (const e of this.ends) if (e > now) n++;
    return n;
  }

  /**
   * A place for a drop that lives until `end`, or -1 when there is none. `ambient`: one of the
   * world's own. A landing may also take the place of the world's oldest drop once that has all but
   * faded (`faded` seconds or less to live), which nobody sees go.
   */
  take(now: number, end: number, ambient: boolean, faded = 2.5): number {
    let slot = -1;
    let free = 0;
    for (let i = 0; i < this.size; i++) {
      if (this.ends[i]! > now) continue;
      free++;
      if (slot < 0) slot = i;
    }
    if (ambient && free <= this.kept) return -1;
    if (slot < 0 && !ambient) {
      let least = faded;
      for (let i = 0; i < this.size; i++) {
        const left = this.ends[i]! - now;
        if (this.own[i] === 1 && left < least) {
          least = left;
          slot = i;
        }
      }
    }
    if (slot < 0) return -1;
    this.ends[slot] = end;
    this.own[slot] = ambient ? 1 : 0;
    return slot;
  }

  clear(): void {
    this.ends.fill(-1e9);
  }
}

/** The water the drops may fall into: between two azimuths on either side, and two distances. */
export interface Basin {
  readonly az: readonly [number, number];
  readonly distance: readonly [number, number];
}

/**
 * Where a drop falls on one side (-1 left, 1 right). `out` 0..1 says how far to that side (a piece
 * by the wall sends its drop further out); among a few candidates it takes the one with most water
 * around it, so blooms do not grow into each other.
 */
export function placeDrop(basin: Basin, side: number, out: number, rand: () => number, others: readonly { x: number; z: number }[]): { x: number; z: number } {
  let best = { x: 0, z: 0 };
  let room = -1;
  for (let k = 0; k < 5; k++) {
    const share = Math.min(1, Math.max(0, out * 0.55 + rand() * 0.45));
    const az = side * (basin.az[0] + (basin.az[1] - basin.az[0]) * share) * DEG;
    const d = basin.distance[0] + (basin.distance[1] - basin.distance[0]) * rand();
    const x = EYE.x + Math.sin(az) * d;
    const z = EYE.z - Math.cos(az) * d;
    let nearest = 1e9;
    // Side by side counts for more than one behind the other: that is how they are seen.
    for (const o of others) nearest = Math.min(nearest, Math.hypot(o.x - x, (o.z - z) * 0.4));
    if (nearest > room) {
      room = nearest;
      best = { x, z };
    }
  }
  return best;
}

/** Which side of the lake answers a piece that landed at `column` (0..10), and how far out. */
export function sideOf(column: number, even: boolean): { side: number; out: number } {
  const off = column - 5;
  const side = Math.abs(off) < 0.26 ? (even ? 1 : -1) : Math.sign(off);
  return { side, out: Math.min(1, Math.abs(off) / 4.5) };
}

/** How much ink of a bloom is left at an age (s since it touched the water): it comes with the splash, thins as it spreads, and is gone at its end. */
export function bloomInk(age: number, life: number): number {
  if (age < 0 || age >= life) return 0;
  const come = Math.min(1, age / 0.18);
  const thin = Math.exp(-age / (life * 0.75));
  const t = Math.min(1, Math.max(0, (age - life * 0.62) / (life * 0.38)));
  return come * thin * (1 - t * t * (3 - 2 * t));
}
