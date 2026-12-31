/**
 * The ground of the Moon for `build-moon.ts`: NASA's height maps laid over one another, the finest where the viewer
 * stands, and under what they can tell the small craters that every such ground is full of, as many of each size as
 * have been counted there. And the questions that are asked of it: how high it is, and how far the sun has to rise
 * until it is seen from a place.
 */
import { RADIUS } from '../content/stages/earthlight/place.ts';

/** A map of heights: `h` row by row from the north (y falls), the middle of the first point `west` and `north`. */
export interface Level {
  readonly res: number;
  readonly west: number;
  readonly north: number;
  readonly wide: number;
  readonly high: number;
  readonly h: Float32Array;
}

/** Smooth between the points of one map; NaN outside it. */
export function heightOn(l: Level, x: number, y: number): number {
  const [c, r] = [(x - l.west) / l.res, (l.north - y) / l.res];
  const [i, j] = [Math.floor(c), Math.floor(r)];
  if (i < 0 || j < 0 || i >= l.wide - 1 || j >= l.high - 1) return NaN;
  const [u, v, k] = [c - i, r - j, j * l.wide + i];
  return (l.h[k]! * (1 - u) + l.h[k + 1]! * u) * (1 - v) + (l.h[k + l.wide]! * (1 - u) + l.h[k + l.wide + 1]! * u) * v;
}

/** All of it: maps from the finest to the coarsest. */
export class Ground {
  readonly levels: readonly Level[];
  constructor(levels: readonly Level[]) {
    this.levels = levels;
  }
  /** The height at a place, from the finest map there whose points are not much finer than `scale` metres. */
  at(x: number, y: number, scale = 0): number {
    const last = this.levels.length - 1;
    for (let i = 0; i <= last; i++) {
      const l = this.levels[i]!;
      if (i < last && this.levels[i + 1]!.res <= scale) continue;
      const h = heightOn(l, x, y);
      if (h === h) return h;
    }
    return -4000;
  }

  /**
   * How steeply one has to look up from a place (`h` high) to see over everything that way (`dx`, `dy`: one metre on the
   * map), as a tangent; the ground falls away with the roundness of the Moon. `first`: metres to the first look.
   */
  rise(x: number, y: number, h: number, dx: number, dy: number, first: number, reach = 90_000, grow = 1.05): number {
    let best = -2;
    let where = first;
    let wide = 0;
    let step = first;
    const look = (d: number, scale: number): number => (this.at(x + dx * d, y + dy * d, scale) - h) / d - d / (2 * RADIUS);
    for (let d = first; d < reach; d += step) {
      const t = look(d, step * 0.5);
      if (t > best) [best, where, wide] = [t, d, step];
      step = Math.max(first, d * (grow - 1));
    }
    // Far away the steps are long: the crest itself lies somewhere between two of them.
    for (let pass = 0; pass < 2 && wide > 60; pass++) {
      const middle = where;
      for (let q = -4; q <= 4; q++) {
        const d = middle + (q / 4) * wide;
        if (d <= first) continue;
        const t = look(d, wide * 0.12);
        if (t > best) [best, where] = [t, d];
      }
      wide /= 4;
    }
    return best;
  }

  /** How high over a place (`h` high) one has to be to see what stands `tangent` steep that way: 0 where the ground itself does. */
  over(x: number, y: number, h: number, dx: number, dy: number, tangent: number, first: number, reach = 90_000): number {
    let most = 0;
    let step = first;
    for (let d = first; d < reach; d += step) {
      const need = this.at(x + dx * d, y + dy * d, step * 0.5) - h - (d * d) / (2 * RADIUS) - tangent * d;
      if (need > most) most = need;
      step = Math.max(first, d * 0.05);
    }
    return most;
  }
}

/** A number 0..1 that belongs to a cell: always the same one. */
export function lot(i: number, j: number, k: number): number {
  let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647 ^ 0x5bd1e995);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** How many craters wider than `d` metres lie on a square metre of old ground: old ones vanish as fast as new ones fall (Xiao and Werner, 2015). */
export const crowd = (d: number): number => 0.079 * d ** -1.83;

/** The height of a crater's shape at `t` radii from its middle, for one a metre deep: a bowl, a low rim, and what was thrown out of it. */
export function bowl(t: number): number {
  const rim = 0.24;
  if (t < 1) return -1 + (1 + rim) * t * t;
  return t < 2.2 ? rim * ((2.2 - t) / 1.2) ** 3 : 0;
}

export interface Crater {
  readonly x: number;
  readonly y: number;
  /** Radius and depth (metres), and how young it is (0..1): the young are deep and bright. */
  readonly r: number;
  readonly deep: number;
  readonly young: number;
}

/** The craters between `least` and `2 * least` metres wide whose middles lie in a cell; the cells are four times as wide as the smallest. */
export function cratersIn(i: number, j: number, least: number): Crater[] {
  const cell = least * 4;
  const mean = (crowd(least) - crowd(least * 2)) * cell * cell;
  // As many as a lot says, one after the other, so that a cell has always the same.
  let [n, p] = [0, Math.exp(-mean)];
  for (let sum = p, u = lot(i, j, least * 7 + 1); u > sum && n < 9; ) {
    n++;
    p *= mean / n;
    sum += p;
  }
  return Array.from({ length: n }, (_, k) => {
    const draw = (m: number): number => lot(i, j, Math.round(least * 131 + k * 17 + m));
    const wide = least * (1 - draw(3) * (1 - 2 ** -1.83)) ** (-1 / 1.83);
    // Most are old and half filled up; one in a dozen or so is young.
    const young = draw(4) ** 11;
    return { x: (i + draw(1)) * cell, y: (j + draw(2)) * cell, r: wide / 2, deep: wide * (0.022 + 0.05 * draw(5) ** 2 + 0.085 * young), young };
  });
}

/** Digs the craters from `from` to `to` metres into a map, each `strength` as deep as it should be (0 where the map itself knows them); gives back how bright the young ones made the ground. */
export function dug(l: Level, from: number, to: number, strength: (x: number, y: number, r: number) => number): Float32Array {
  const bright = new Float32Array(l.h.length);
  for (let least = from; least < to; least *= 2) {
    if (least < l.res * 1.7) continue;
    const cell = least * 4;
    const south = l.north - l.high * l.res;
    for (let j = Math.floor(south / cell) - 1; j * cell < l.north + cell; j++)
      for (let i = Math.floor(l.west / cell) - 1; i * cell < l.west + l.wide * l.res + cell; i++)
        for (const c of cratersIn(i, j, least)) {
          const s = strength(c.x, c.y, c.r);
          if (s <= 0) continue;
          const reach = c.r * 2.2;
          const [a, b] = [Math.max(0, Math.ceil((c.x - reach - l.west) / l.res)), Math.min(l.wide - 1, Math.floor((c.x + reach - l.west) / l.res))];
          const [e, f] = [Math.max(0, Math.ceil((l.north - c.y - reach) / l.res)), Math.min(l.high - 1, Math.floor((l.north - c.y + reach) / l.res))];
          for (let q = e; q <= f; q++)
            for (let p = a; p <= b; p++) {
              const t = Math.hypot(l.west + p * l.res - c.x, l.north - q * l.res - c.y) / c.r;
              if (t >= 2.2) continue;
              const k = q * l.wide + p;
              l.h[k] = l.h[k]! + c.deep * s * bowl(t);
              if (c.young > 0.25) bright[k] = Math.max(bright[k]!, c.young * (1 - t / 2.2));
            }
        }
  }
  return bright;
}

/** The smallest (`sign` 1) or largest (-1) of the values within `r` points along the rows and then the columns. */
function spread(h: Float32Array, wide: number, high: number, r: number, sign: 1 | -1): Float32Array {
  const half = new Float32Array(h.length);
  const out = new Float32Array(h.length);
  const [near, far] = [new Float32Array(Math.max(wide, high) + 2 * r + 1), new Float32Array(Math.max(wide, high) + 2 * r + 1)];
  const size = 2 * r + 1;
  // Van Herk's way: two running extremes, one from either end of every block, whatever the size of the window.
  const line = (from: Float32Array, to: Float32Array, at: number, step: number, many: number): void => {
    const value = (i: number): number => from[at + Math.min(many - 1, Math.max(0, i - r)) * step]! * sign;
    const all = many + 2 * r;
    for (let i = 0; i < all; i++) near[i] = i % size === 0 ? value(i) : Math.min(near[i - 1]!, value(i));
    for (let i = all - 1; i >= 0; i--) far[i] = i === all - 1 || (i + 1) % size === 0 ? value(i) : Math.min(far[i + 1]!, value(i));
    for (let i = 0; i < many; i++) to[at + i * step] = Math.min(far[i]!, near[i + 2 * r]!) * sign;
  };
  for (let j = 0; j < high; j++) line(h, half, j * wide, 1, wide);
  for (let i = 0; i < wide; i++) line(half, out, i, wide, high);
  return out;
}

/**
 * Cuts down what stands on the land like a tower: where the instrument was wrong by a hundred metres for a moment, its
 * maps have walls and needles no hill has. Whatever is narrower than `width` metres and rises more than `keep` metres
 * out of what is round it keeps so much of its height and no more. Returns how many points were cut.
 */
export function shaved(l: Level, width: number, keep: number): number {
  const { wide, high, h, res } = l;
  const r = Math.max(1, Math.round(width / res / 2));
  const under = spread(spread(h, wide, high, r, 1), wide, high, r, -1);
  let n = 0;
  for (let k = 0; k < h.length; k++) {
    const over = h[k]! - under[k]!;
    if (over <= keep) continue;
    h[k] = under[k]! + keep;
    n++;
  }
  return n;
}

/** Takes the dashes out of a map that the instrument's own tracks left in it: points far off the middle of those round them. */
export function calmed(l: Level, slope = 0.55): number {
  const { wide, high, h, res } = l;
  const was = Float32Array.from(h);
  const near = new Float32Array(24);
  let n = 0;
  for (let j = 2; j < high - 2; j++)
    for (let i = 2; i < wide - 2; i++) {
      const k = j * wide + i;
      // Quick way out: nearly all points lie well among their neighbours.
      const mid = (was[k - 2]! + was[k + 2]! + was[k - 2 * wide]! + was[k + 2 * wide]!) / 4;
      if (Math.abs(was[k]! - mid) < res * slope * 0.7) continue;
      let m = 0;
      for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) if (p || q) near[m++] = was[k + q * wide + p]!;
      near.sort();
      const middle = (near[11]! + near[12]!) / 2;
      const spread = near[18]! - near[5]!;
      if (Math.abs(was[k]! - middle) > Math.max(res * slope, spread * 1.1)) {
        h[k] = middle;
        n++;
      }
    }
  return n;
}
