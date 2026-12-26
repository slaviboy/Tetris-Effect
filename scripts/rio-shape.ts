/**
 * The working part of `build-rio.ts`: a city as it is mapped (outlines of houses with their heights, streets,
 * the bare ground, a picture from straight above) becomes a city that can be looked at from one place. Plain
 * numbers, no files and no network, so that it can be tested.
 */
import type { Grid, Ring } from './rio-data.ts';

const RAD = Math.PI / 180;
/** Twice the earth's radius, a little more for the air that bends the light along it. */
export const ROUND = 2 * 6_371_000 * 1.15;

/** The same row of chances every time. */
export function chances(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
/** A chance (0..1) that belongs to three whole numbers: the same window of the same floor of the same house. */
export function chanceOf(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(c + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4_294_967_296;
}

/** Calls `set` for every cell of a map whose middle lies inside of these rings; a ring within a ring is a hole. */
export function fillRings(grid: Grid, rings: readonly Ring[], set: (cell: number) => void): void {
  const { west, north, res, wide, high } = grid;
  let [top, bottom] = [Infinity, -Infinity];
  for (const ring of rings)
    for (const p of ring) {
      const y = (north - p[1]) / res - 0.5;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  const cuts: number[] = [];
  for (let j = Math.max(0, Math.ceil(top)); j <= Math.min(high - 1, Math.floor(bottom)); j++) {
    cuts.length = 0;
    for (const ring of rings)
      for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
        const [a, b] = [ring[k]!, ring[i]!];
        const [y0, y1] = [(north - a[1]) / res - 0.5, (north - b[1]) / res - 0.5];
        if (y0 <= j === y1 <= j) continue;
        cuts.push((a[0] + ((b[0] - a[0]) * (j - y0)) / (y1 - y0) - west) / res - 0.5);
      }
    cuts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k += 2) for (let i = Math.max(0, Math.ceil(cuts[k]!)); i <= Math.min(wide - 1, Math.floor(cuts[k + 1]!)); i++) set(j * wide + i);
  }
}

/** A place where a line over the map goes through a wall: metres along the line, which way the wall looks (east, north), and metres along the wall from its first corner. */
export interface Crossing {
  readonly d: number;
  readonly east: number;
  readonly north: number;
  readonly along: number;
}

/** Every wall of a house that a line from (e, n) in the direction (s, c) goes through, the nearest first. */
export function crossings(rings: readonly Ring[], e: number, n: number, s: number, c: number): Crossing[] {
  const out: Crossing[] = [];
  for (const ring of rings)
    for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) {
      const [a, b] = [ring[k]!, ring[i]!];
      // How far to the side of the line the two corners lie.
      const sideA = (a[0] - e) * c - (a[1] - n) * s;
      const sideB = (b[0] - e) * c - (b[1] - n) * s;
      if (sideA < 0 === sideB < 0) continue;
      const t = sideA / (sideA - sideB);
      const [x, y] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      let [ne, nn] = [(b[1] - a[1]) / long, -(b[0] - a[0]) / long];
      // Towards whoever comes along the line.
      if (ne * s + nn * c > 0) [ne, nn] = [-ne, -nn];
      out.push({ d: (x - e) * s + (y - n) * c, east: ne, north: nn, along: t * long });
    }
  return out.sort((p, q) => p.d - q.d);
}

/** What lies beyond the edge of a map on the side a light comes from: its heights, how many metres of it count, and the metres from one look to the next. */
export interface Beyond {
  height(east: number, north: number): number;
  readonly reach: number;
  readonly step: number;
}

/**
 * How high the land stands before a light in one direction of the compass, for every cell of a map: `code` turns
 * the slope of the line that just clears everything on that side into the number that is kept. A light that
 * stands higher than that reaches the cell.
 */
export function standsBefore(h: Float32Array, grid: Grid, compass: number, code: (slope: number) => number, beyond?: Beyond): Uint8Array {
  const { west, north, res, wide, high } = grid;
  const out = new Uint8Array(wide * high);
  // Away from the light, in cells to the right and down.
  const [dx, dy] = [-Math.sin(compass * RAD), Math.cos(compass * RAD)];
  const across = Math.abs(dx) >= Math.abs(dy);
  const [long, short] = across ? [wide, high] : [high, wide];
  const [major, minor] = across ? [dx, dy] : [dy, dx];
  const lean = minor / Math.abs(major);
  const step = res * Math.hypot(1, lean);
  const extra = beyond ? Math.floor(beyond.reach / beyond.step) : 0;
  const [ts, hs] = [new Float64Array(long + extra + 1), new Float64Array(long + extra + 1)];
  const most = Math.ceil(Math.abs(lean) * long) + 1;
  for (let line = lean > 0 ? -most : 0; line < short + (lean < 0 ? most : 0); line++) {
    let count = 0;
    const put = (t: number, z: number): number => {
      while (count > 1 && (hs[count - 1]! - z) * (t - ts[count - 2]!) <= (hs[count - 2]! - z) * (t - ts[count - 1]!)) count--;
      const slope = count > 0 ? (hs[count - 1]! - z) / (t - ts[count - 1]!) : -Infinity;
      ts[count] = t;
      hs[count++] = z;
      return slope;
    };
    if (beyond) {
      const i = major > 0 ? 0 : long - 1;
      const [e, n] = across ? [west + (i + 0.5) * res, north - (line + 0.5) * res] : [west + (line + 0.5) * res, north - (i + 0.5) * res];
      for (let k = extra; k > 0; k--) {
        const t = k * beyond.step;
        put(-t, beyond.height(e - dx * t, n + dy * t));
      }
    }
    for (let k = 0; k < long; k++) {
      const m = line + Math.round(lean * k);
      if (m < 0 || m >= short) continue;
      const i = major > 0 ? k : long - 1 - k;
      const cell = across ? m * wide + i : i * wide + m;
      const z = h[cell]!;
      // Over the open sea a light is seen a little earlier the higher one stands.
      out[cell] = code(Math.max(put(k * step + 1e-3, z), -2 * Math.sqrt(Math.max(z, 0) / ROUND)));
    }
  }
  return out;
}

/** The mean over a square of `radius` cells to every side. */
export function spread(from: ArrayLike<number>, wide: number, high: number, radius: number): Float32Array {
  const half = new Float32Array(wide * high);
  const out = new Float32Array(wide * high);
  for (let j = 0; j < high; j++) {
    const o = j * wide;
    let sum = 0;
    for (let i = -radius; i <= radius; i++) sum += from[o + Math.min(wide - 1, Math.max(0, i))]!;
    for (let i = 0; i < wide; i++) {
      half[o + i] = sum;
      sum += from[o + Math.min(wide - 1, i + radius + 1)]! - from[o + Math.max(0, i - radius)]!;
    }
  }
  const share = 1 / (2 * radius + 1) ** 2;
  const sums = new Float64Array(wide);
  for (let j = -radius; j <= radius; j++) for (let i = 0, o = Math.min(high - 1, Math.max(0, j)) * wide; i < wide; i++) sums[i]! += half[o + i]!;
  for (let j = 0; j < high; j++) {
    const [o, add, take] = [j * wide, Math.min(high - 1, j + radius + 1) * wide, Math.max(0, j - radius) * wide];
    for (let i = 0; i < wide; i++) {
      out[o + i] = sums[i]! * share;
      sums[i]! += half[add + i]! - half[take + i]!;
    }
  }
  return out;
}

/** The kinds of a cell. */
export const [OPEN, TREE, HOUSE, WATER] = [0, 1, 2, 3];

/** What crowns look like where they stand close together, and where a tree has room: metres from one to the next, their half widths and their heights. */
export interface Crowns {
  readonly every: number;
  readonly wide: readonly [number, number];
  readonly tall: readonly [number, number];
}

/**
 * Lets trees grow where a picture from above is green: every one a round crown, as the woods of that coast look
 * from the air. `green` says how much of the ground round a cell is overgrown (0..1). Raises `top`, writes TREE
 * into `kind` and a chance of its own for every tree into `own` (1..255; 0 where the ground shows between them).
 */
export function growCrowns(grid: Grid, ground: Float32Array, green: Float32Array, crowns: (cell: number) => Crowns, seed: number, top: Float32Array, kind: Uint8Array, own: Uint8Array): number {
  const { res, wide, high } = grid;
  const chance = chances(seed);
  let count = 0;
  const every = 3.4;
  const [columns, rows] = [Math.floor((wide * res) / every), Math.floor((high * res) / every)];
  for (let gy = 0; gy < rows; gy++)
    for (let gx = 0; gx < columns; gx++) {
      const [x, y] = [((gx + chance()) * every) / res, ((gy + chance()) * every) / res];
      const [r1, r2, r3, r4] = [chance(), chance(), chance(), chance()];
      const [i, j] = [Math.min(wide - 1, Math.floor(x)), Math.min(high - 1, Math.floor(y))];
      const cell = j * wide + i;
      if (green[cell]! < 0.5 || kind[cell] === HOUSE || kind[cell] === WATER) continue;
      const c = crowns(cell);
      // The places lie closer together than trees do: only so many of them bear one.
      if (r1 > (every / c.every) ** 2) continue;
      count++;
      const size = c.wide[0] + (c.wide[1] - c.wide[0]) * r2 ** 1.6;
      const tall = c.tall[0] + (c.tall[1] - c.tall[0]) * (0.55 * r2 + 0.45 * r3);
      const [foot, r] = [ground[cell]!, size / res];
      const id = 1 + Math.floor(r4 * 254.99);
      for (let b = Math.max(0, Math.ceil(y - r - 0.5)); b <= Math.min(high - 1, Math.floor(y + r - 0.5)); b++)
        for (let a = Math.max(0, Math.ceil(x - r - 0.5)); a <= Math.min(wide - 1, Math.floor(x + r - 0.5)); a++) {
          const far = ((a + 0.5 - x) ** 2 + (b + 0.5 - y) ** 2) / (r * r);
          if (far >= 1) continue;
          const k = b * wide + a;
          if (kind[k] === HOUSE || kind[k] === WATER) continue;
          const z = foot + tall * (0.52 + 0.48 * Math.sqrt(1 - far));
          if (z <= top[k]!) continue;
          top[k] = z;
          kind[k] = TREE;
          own[k] = id;
        }
    }
  return count;
}

/** A lamp over a street: where it hangs, how strong it is, and whether its light is white (the wide avenues, the beach) or golden. */
export interface Lamp {
  readonly east: number;
  readonly north: number;
  readonly power: number;
  readonly white: boolean;
}

/** Lamps along a way: one every `every` metres, `aside` metres to its right, and where `both` is set on the other side as well. */
export function lampsAlong(path: Ring, every: number, aside: number, both: boolean, put: (east: number, north: number, turn: number) => void): void {
  let left = every / 2;
  for (let i = 0; i + 1 < path.length; i++) {
    const [a, b] = [path[i]!, path[i + 1]!];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (long < 0.01) continue;
    const [e, n] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
    for (; left < long; left += every) {
      const [x, y] = [a[0] + e * left, a[1] + n * left];
      put(x + n * aside, y - e * aside, 0);
      if (both) put(x - n * aside, y + e * aside, 1);
    }
    left -= long;
  }
}

/**
 * The light of a lamp on the ground round it, `high` metres over it: spreads evenly until a wall stands in its
 * way. Adds to `light`, in units of what lies straight under the lamp.
 */
export function shine(grid: Grid, ground: Float32Array, top: Float32Array, kind: Uint8Array, lamp: Lamp, high: number, reach: number, light: Float32Array): void {
  const { west, north, res, wide } = grid;
  const [x, y] = [(lamp.east - west) / res, (north - lamp.north) / res];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  if (i < 0 || j < 0 || i >= wide || j >= grid.high) return;
  const hangs = ground[j * wide + i]! + high;
  // How far the light gets in 64 directions.
  const rays = 64;
  const free = new Float32Array(rays);
  for (let k = 0; k < rays; k++) {
    const [s, c] = [Math.sin((k / rays) * 2 * Math.PI), Math.cos((k / rays) * 2 * Math.PI)];
    let d = 1.5;
    for (; d < reach; d += Math.max(1, res)) {
      const [a, b] = [Math.floor(x + (s * d) / res), Math.floor(y - (c * d) / res)];
      if (a < 0 || b < 0 || a >= wide || b >= grid.high) break;
      const cell = b * wide + a;
      if (kind[cell] === HOUSE && top[cell]! > hangs - 3) break;
    }
    free[k] = d + res;
  }
  const r = Math.ceil(reach / res);
  for (let b = Math.max(0, j - r); b <= Math.min(grid.high - 1, j + r); b++)
    for (let a = Math.max(0, i - r); a <= Math.min(wide - 1, i + r); a++) {
      const [dx, dy] = [(a + 0.5 - x) * res, (y - b - 0.5) * res];
      const d2 = dx * dx + dy * dy;
      if (d2 >= reach * reach) continue;
      const cell = b * wide + a;
      if (kind[cell] === HOUSE) continue;
      const d = Math.sqrt(d2);
      if (d > free[(Math.round((Math.atan2(dx, dy) / (2 * Math.PI)) * rays) + rays) % rays]!) continue;
      const over = Math.max(2, hangs - ground[cell]!);
      const fade = 1 - d / reach;
      light[cell]! += lamp.power * ((high * high) / (d2 + over * over)) ** 1.5 * fade;
    }
}

/** The shortest way from one place to every cell of a small map, in metres, where every cell has a price for each metre on it (Dijkstra, with buckets of a metre). */
export function waysFrom(start: number, price: Float32Array, wide: number, high: number, res: number): Float64Array {
  const far = new Float64Array(wide * high).fill(Infinity);
  const buckets: number[][] = [[start]];
  far[start] = 0;
  for (let b = 0; b < buckets.length; b++) {
    const now = buckets[b];
    if (!now) continue;
    for (let q = 0; q < now.length; q++) {
      const cell = now[q]!;
      const d = far[cell]!;
      if (Math.floor(d) < b) continue;
      const [i, j] = [cell % wide, Math.floor(cell / wide)];
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if ((di === 0 && dj === 0) || i + di < 0 || j + dj < 0 || i + di >= wide || j + dj >= high) continue;
          const to = cell + dj * wide + di;
          const next = d + ((price[cell]! + price[to]!) / 2) * res * (di !== 0 && dj !== 0 ? Math.SQRT2 : 1);
          if (next >= far[to]! - 1e-6) continue;
          far[to] = next;
          (buckets[Math.floor(next)] ??= []).push(to);
        }
    }
    buckets[b] = [];
  }
  return far;
}

/** Colours of a picture (0..255) as light (0..1), and back. */
export const LIGHT_OF = Float32Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
export const shownAs = (light: number): number => {
  const v = Math.min(1, Math.max(0, light));
  return Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255);
};

/** Metres as the share of the logarithm between two distances. */
export const deepOf = (metres: number, reach: readonly [number, number]): number => Math.min(1, Math.max(0, Math.log(metres / reach[0]) / Math.log(reach[1] / reach[0])));
export const metresOf = (deep: number, reach: readonly [number, number]): number => reach[0] * (reach[1] / reach[0]) ** deep;
