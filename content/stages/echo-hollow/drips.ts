/**
 * Water falling from the roof: which stalactites drip, when, and what the lake does with a drop.
 * Pure TypeScript; the lake's shader (lake.ts) draws from the same numbers.
 *
 * A drop swells at the tip of a stalactite, falls, throws up a few smaller ones where it lands and
 * leaves two or three rings that widen over the water. The landings of the player's pieces reach
 * the water too, as rings alone.
 */
import { EYE, type Cave, type Hanging, type Hit } from './field';

/** A place that drips: over open water, seen from the board, never behind it. */
export interface DripSite {
  readonly x: number;
  readonly z: number;
  /** Height of the tip the drop leaves. */
  readonly tip: number;
}

export interface DripShape {
  /** Seconds a drop swells before it falls. */
  readonly swell: number;
  /** World units a second, each second. */
  readonly gravity: number;
  /** World units a second the rings widen. */
  readonly spread: number;
  /** Seconds the rings last. */
  readonly rings: number;
}

/** Drops and rings that can be seen at once. */
export const DRIP_SLOTS = 6;

/** Seconds a drop takes to fall from `tip` to the lake. */
export const fallTime = (tip: number, lake: number, gravity: number): number => Math.sqrt((2 * Math.max(0, tip - lake)) / gravity);

/** Height of a falling drop, `t` seconds after it let go. */
export const dropHeight = (tip: number, t: number, gravity: number): number => tip - 0.5 * gravity * t * t;

/** World units two places that drip keep apart. */
export const DRIP_ROOM = 11;

/** Share of a drop's way down, and of the rings it leaves, that no rock hides from the player. */
export function dripSeen(cave: Cave, x: number, z: number, tip: number): { fall: number; rings: number } {
  const hit: Hit = { x: 0, y: 0, z: 0 };
  const depth = EYE.z - z;
  const seen = (px: number, y: number): boolean => {
    const first = cave.look((px - EYE.x) / depth, (y - EYE.y) / depth, hit);
    return first < 0 || first > Math.hypot(px - EYE.x, y - EYE.y, depth) - 1.5;
  };
  const low = cave.lake + 0.3;
  const share = (all: readonly boolean[]): number => all.filter(Boolean).length / all.length;
  return { fall: share([0.15, 0.4, 0.65, 0.9].map((f) => seen(x, tip - 0.4 + (low - tip) * f))), rings: share([-4, -2, 0, 2, 4].map((d) => seen(x + d, low))) };
}

/**
 * Picks the stalactites that drip: over open water, where the player sees the drop fall and its
 * rings spread, apart from each other and to both sides. Long ones and near ones first.
 */
export function dripSites(cave: Cave, wanted: number, rand: () => number): DripSite[] {
  const over = (h: Hanging): boolean => {
    const across = Math.abs(h.x - EYE.x) / (EYE.z - h.z);
    const depth = EYE.z - h.z;
    if (across <= 0.31 || across >= 0.86 || depth <= 45 || depth >= 165 || h.top - h.tip <= 2.5) return false;
    // Water all round, or the rings would run into a bank at once.
    if (cave.air(h.x, cave.lake + 0.5, h.z) < 2.5) return false;
    const { fall, rings } = dripSeen(cave, h.x, h.z, h.tip);
    return fall >= 0.75 && rings >= 0.6;
  };
  const from = cave.stalactites.filter(over).map((h) => ({ h, rank: (h.top - h.tip) * (0.5 + rand()) * (1 + 70 / (EYE.z - h.z)) }));
  from.sort((a, b) => b.rank - a.rank);
  const out: DripSite[] = [];
  for (const { h } of from) {
    if (out.length >= wanted) break;
    if (out.some((s) => Math.hypot(s.x - h.x, s.z - h.z) < DRIP_ROOM)) continue;
    // Both sides of the board get their share.
    const left = out.filter((s) => s.x < 0).length;
    if (h.x < 0 ? left > wanted / 2 : out.length - left > wanted / 2) continue;
    out.push({ x: h.x, z: h.z, tip: h.tip });
  }
  return out;
}

/** One drop, or the rings of a landing: seconds until (negative) or since it met the water. */
export interface Drip {
  x: number;
  z: number;
  tip: number;
  /** Negative while the drop hangs and falls, 0 when it lands. */
  since: number;
  /** 0 is a free slot. */
  strength: number;
  /** The drop has a fall to show (false for the rings of a landing). */
  falls: boolean;
}

/**
 * When it drips. Every site keeps its own rough time, as real drips do, and the player hears them
 * all: the pauses between two drops are irregular, but on average `every` seconds. The same seed
 * drips the same way.
 */
export class DripClock {
  readonly drips: Drip[] = Array.from({ length: DRIP_SLOTS }, () => ({ x: 0, z: 0, tip: 0, since: 1e3, strength: 0, falls: false }));
  private wait: number;
  private last = -1;

  constructor(
    readonly sites: readonly DripSite[],
    readonly shape: DripShape,
    readonly lake: number,
    private readonly every: number,
    private readonly rand: () => number,
  ) {
    this.wait = 1 + 1.5 * rand();
  }

  private place(): Drip | null {
    let best: Drip | null = null;
    for (const d of this.drips) if (d.strength <= 0 || d.since > this.shape.rings) if (!best || d.since > best.since) best = d;
    return best;
  }

  /** Lets a drop go now (an extra one for a moment of the music, or the clock's own). */
  let(strength = 1): boolean {
    if (this.sites.length === 0) return false;
    const slot = this.place();
    if (!slot) return false;
    let i = Math.floor(this.rand() * this.sites.length);
    if (i === this.last) i = (i + 1) % this.sites.length;
    this.last = i;
    const s = this.sites[i]!;
    slot.x = s.x;
    slot.z = s.z;
    slot.tip = s.tip;
    slot.since = -this.shape.swell - fallTime(s.tip, this.lake, this.shape.gravity);
    slot.strength = strength;
    slot.falls = true;
    return true;
  }

  /** Rings where something else touches the water. */
  touch(x: number, z: number, strength: number): boolean {
    const slot = this.place();
    if (!slot) return false;
    Object.assign(slot, { x, z, tip: this.lake, since: 0, strength, falls: false });
    return true;
  }

  /** Moves time on. `rate` 0 stops new drops; `landed` hears each drop that meets the water. */
  update(dt: number, rate: number, landed: (d: Readonly<Drip>) => void): void {
    for (const d of this.drips) {
      if (d.strength <= 0) continue;
      const before = d.since;
      d.since += dt;
      if (d.falls && before < 0 && d.since >= 0) landed(d);
      if (d.since > this.shape.rings) d.strength = 0;
    }
    this.wait -= dt * Math.max(0, rate);
    if (this.wait > 0) return;
    this.let(0.7 + 0.5 * this.rand());
    // Mostly near the mean, now and then two close together or a long silence.
    const r = this.rand();
    this.wait = this.every * (r < 0.18 ? 0.12 + 0.2 * this.rand() : 0.55 + 1.35 * this.rand() ** 1.4);
  }
}
