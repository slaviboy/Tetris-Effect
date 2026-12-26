/**
 * The mountains of "Ten Thousand Li" for `build-watch.ts`: heights of the whole country round the scanned
 * watchtower (Copernicus GLO-30), the fine shape between their points, the line of the Wall and its towers out
 * of the open map, and what grows where. Metres on the scan's map: x east, y north, z above the sea.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { EARTH, ROUND, VIEWER } from '../content/stages/ten-thousand-li/place.ts';
import { HeightMap, onServer } from './geotiff.ts';
import { carved, eased, evenly, joinedFrom, middleOf, rough, type Spot } from './watch-shape.ts';

export const CACHE = resolve(import.meta.dirname, '../.cache/watch');
const RAD = Math.PI / 180;

/** The scan stands this much higher than the map of heights: the drone's own idea of the level of the sea. */
export const HIGHER = 4;
/** The scan covers this piece of the land. */
export const SCAN = { west: -81, east: 102.5, south: -76.8, north: 65.5 } as const;
/** The open map was drawn over pictures that lie a little off: so its things are to be moved, metres east and north. */
const DRAWN_OFF = [19.5, -21.3] as const;

/** Metres of a degree along and across the parallels at a latitude (WGS 84). */
export function degree(lat: number): readonly [east: number, north: number] {
  const p = lat * RAD;
  return [111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) + 0.118 * Math.cos(5 * p), 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p)];
}

/** The two tiles of the world's map of heights round the place: one point to every second of arc. */
const TILES = [114, 115] as const;
const TILE = 3600;

export async function tiles(): Promise<Float32Array[]> {
  mkdirSync(CACHE, { recursive: true });
  const out: Float32Array[] = [];
  for (const lon of TILES) {
    const file = join(CACHE, `39-${lon}.f32`);
    if (!existsSync(file)) {
      const name = `Copernicus_DSM_COG_10_N39_00_E${lon}_00_DEM`;
      const map = await HeightMap.open(onServer(`https://copernicus-dem-30m.s3.amazonaws.com/${name}/${name}.tif`));
      const w = await map.window(lon + 0.5, 39.5, 0.5);
      if (w.wide !== TILE) throw new Error(`${name}: ${w.wide} points a side, not ${TILE}`);
      writeFileSync(file, Buffer.from(w.h.buffer, w.h.byteOffset, w.h.byteLength));
    }
    const bytes = readFileSync(file);
    out.push(new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
  }
  return out;
}

/** What the scan's ground is, seen from above, without what grows on it: a point every two metres. */
export interface Floor {
  readonly step: number;
  readonly wide: number;
  readonly high: number;
  readonly h: Float32Array;
}

export class Mountains {
  readonly #tiles: readonly Float32Array[];
  readonly #floor: Floor | null;

  constructor(maps: readonly Float32Array[], floor: Floor | null = null) {
    this.#tiles = maps;
    this.#floor = floor;
  }

  #point(i: number, j: number): number {
    const row = Math.min(TILE - 1, Math.max(0, j));
    const at = Math.min(2 * TILE - 1, Math.max(0, i));
    return this.#tiles[at < TILE ? 0 : 1]![row * TILE + (at % TILE)]!;
  }

  /** The map of heights alone, smooth through its points. */
  map(x: number, y: number): number {
    const lat = EARTH.lat + y / degree(EARTH.lat + y / 222_000)[1];
    const lon = EARTH.lon + x / degree(lat)[0];
    const [fx, fy] = [(lon - TILES[0]) * TILE - 0.5, (40 - lat) * TILE - 0.5];
    const [i, j] = [Math.floor(fx), Math.floor(fy)];
    const [a, b] = [fx - i, fy - j];
    // B-splines: no kink at any point of the map, at the price of the last metre of its highest tops.
    const w = (t: number): readonly number[] => [((1 - t) ** 3) / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
    const [u, v] = [w(a), w(b)];
    let sum = 0;
    for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) sum += this.#point(i + p - 1, j + q - 1) * u[p]! * v[q]!;
    return sum + HIGHER;
  }

  slope(x: number, y: number, reach = 12): readonly [number, number] {
    return [(this.map(x + reach, y) - this.map(x - reach, y)) / (2 * reach), (this.map(x, y + reach) - this.map(x, y - reach)) / (2 * reach)];
  }

  /** Metres of height that the map does not know: gullies down the slopes and a rough surface. Nothing below `smallest` metres wide. */
  fine(x: number, y: number, smallest = 0): number {
    const s = this.slope(x, y);
    const steep = Math.min(1, Math.hypot(s[0], s[1]) / 0.6);
    const cut = carved(x, y, s, { size: 230, sizes: 6, deep: 0.075, seed: 7 }, smallest);
    return cut + (smallest < 24 ? rough(x / 26, y / 26, 4, 91) * (1 + 3.4 * steep) : 0);
  }

  #wild(x: number, y: number, smallest: number): number {
    return this.map(x, y) + this.fine(x, y, smallest);
  }

  /** Height of the bare ground. Beside the scan it runs into the scan's own ground. */
  ground(x: number, y: number, smallest = 0): number {
    const f = this.#floor;
    const h = this.#wild(x, y, smallest);
    if (!f) return h;
    const [cx, cy] = [Math.min(SCAN.east, Math.max(SCAN.west, x)), Math.min(SCAN.north, Math.max(SCAN.south, y))];
    const away = Math.hypot(x - cx, y - cy);
    if (away > 60) return h;
    const floor = this.floor(cx, cy);
    if (away < 1e-6) return floor;
    const t = 1 - away / 60;
    return h + (floor - this.#wild(cx, cy, smallest)) * t * t * (3 - 2 * t);
  }

  /** The scan's ground without its plants. */
  floor(x: number, y: number): number {
    const f = this.#floor!;
    const fx = Math.min(f.wide - 1.001, Math.max(0, (x - SCAN.west) / f.step));
    const fy = Math.min(f.high - 1.001, Math.max(0, (y - SCAN.south) / f.step));
    const [i, j] = [Math.floor(fx), Math.floor(fy)];
    const [a, b] = [fx - i, fy - j];
    const o = j * f.wide + i;
    return (f.h[o]! * (1 - a) + f.h[o + 1]! * a) * (1 - b) + (f.h[o + f.wide]! * (1 - a) + f.h[o + f.wide + 1]! * a) * b;
  }
}

interface OpenMap {
  readonly elements: readonly { readonly type: string; readonly lat?: number; readonly lon?: number; readonly tags: Readonly<Record<string, string>>; readonly geometry?: readonly { lat: number; lon: number }[] }[];
}

/** The Wall as the open map has it (© OpenStreetMap contributors): the pieces it is drawn in, as lines, and its towers. */
export async function openMap(): Promise<{ readonly pieces: Spot[][]; readonly towers: Spot[] }> {
  const file = join(CACHE, 'wall-osm.json');
  if (!existsSync(file)) {
    const box = '39.38,114.80,39.58,115.06';
    const asked = `[out:json][timeout:60];(way["barrier"="city_wall"](${box});way["historic"](${box}););out tags geom;`;
    const answer = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: asked }), headers: { 'User-Agent': 'asset-browser/1.0' } });
    if (!answer.ok) throw new Error(`the open map answers ${answer.status}`);
    mkdirSync(CACHE, { recursive: true });
    writeFileSync(file, await answer.text());
  }
  const map = JSON.parse(readFileSync(file, 'utf8')) as OpenMap;
  const local = (g: { lat: number; lon: number }): Spot => {
    const [e, n] = [degree(g.lat)[0], degree((g.lat + EARTH.lat) / 2)[1]];
    return [(g.lon - EARTH.lon) * e + DRAWN_OFF[0], (g.lat - EARTH.lat) * n + DRAWN_OFF[1]];
  };
  const ways = map.elements.filter((e) => e.type === 'way' && e.geometry);
  const pieces = ways.filter((e) => e.tags['barrier'] === 'city_wall' && e.geometry!.length > 3).map((e) => middleOf(e.geometry!.map(local)));
  const towers = ways
    .filter((e) => e.tags['historic'] === 'tower')
    .map((e): Spot => {
      const p = e.geometry!.map(local);
      const corners = p.length > 3 ? p.slice(0, -1) : p;
      return [corners.reduce((s, c) => s + c[0], 0) / corners.length, corners.reduce((s, c) => s + c[1], 0) / corners.length];
    });
  return { pieces, towers };
}

/** A line of the Wall: where it goes, how high its ground is, and how far each point is along it. */
export interface WallLine {
  readonly points: Spot[];
  readonly ground: number[];
  readonly along: number[];
}

/** The Wall from a place on, piece by piece as long as they follow each other. */
export function wallFrom(land: Mountains, start: Spot, pieces: readonly (readonly Spot[])[], on: (from: Spot, to: Spot) => boolean): WallLine {
  const points = evenly(eased(evenly(joinedFrom(start, pieces, 260, on), 6), 3), 4);
  const raw = points.map((p) => land.ground(p[0], p[1]));
  // The Wall takes no notice of every hump: its foot follows the ground over a dozen metres.
  const ground = raw.map((_, k) => {
    let [sum, all] = [0, 0];
    for (let q = -3; q <= 3; q++) {
      const v = raw[k + q];
      if (v === undefined) continue;
      const w = 4 - Math.abs(q);
      sum += v * w;
      all += w;
    }
    return sum / all;
  });
  const along: number[] = [0];
  for (let k = 1; k < points.length; k++) along.push(along[k - 1]! + Math.hypot(points[k]![0] - points[k - 1]![0], points[k]![1] - points[k - 1]![1]));
  return { points, ground, along };
}

/** Metres from a place to a line, looked up in a coarse grid of its points. */
export class Nearness {
  readonly #cells = new Map<string, Spot[]>();
  readonly #size: number;

  constructor(lines: readonly (readonly Spot[])[], size = 40) {
    this.#size = size;
    for (const line of lines)
      for (const p of line) {
        const key = `${Math.floor(p[0] / size)}/${Math.floor(p[1] / size)}`;
        const cell = this.#cells.get(key);
        if (cell) cell.push(p);
        else this.#cells.set(key, [p]);
      }
  }

  /** At most the size of a cell. */
  to(x: number, y: number): number {
    const [i, j] = [Math.floor(x / this.#size), Math.floor(y / this.#size)];
    let best = this.#size;
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) for (const c of this.#cells.get(`${i + p}/${j + q}`) ?? []) best = Math.min(best, Math.hypot(c[0] - x, c[1] - y));
    return best;
  }
}

/** How much of the ground is wood (0..1): the shaded sides and the hollows of these dry mountains, in patches. */
export function woodAt(land: Mountains, x: number, y: number): number {
  const s = land.slope(x, y, 20);
  const steep = Math.hypot(s[0], s[1]);
  const shade = steep > 0.05 ? (-s[1] / steep) * Math.min(1, steep * 2.2) : 0;
  const hollow = (land.map(x + 45, y) + land.map(x - 45, y) + land.map(x, y + 45) + land.map(x, y - 45)) / 4 - land.map(x, y);
  const patch = rough(x / 210, y / 210, 3, 33) * 1.5 + rough(x / 46, y / 46, 2, 35) * 0.7;
  const t = 0.34 + 0.3 * shade + 0.055 * hollow + patch - Math.max(0, steep - 0.85) * 1.2;
  return Math.min(1, Math.max(0, t));
}

/** Rise over run at which the land stands up before the viewer, column by column: what lies behind and lower cannot be seen. */
export class Skyline {
  readonly #rise: Float32Array;
  readonly #from: number;
  readonly #columns: number;
  readonly #rows: number;
  readonly #sector: number;
  static readonly GROW = 1.012;

  /** `sector`: degrees to each side of `middle` (compass). */
  constructor(land: Mountains, middle: number, sector: number, columns: number, from: number, to: number) {
    this.#from = from;
    this.#columns = columns;
    this.#sector = sector;
    this.#rows = Math.ceil(Math.log(to / from) / Math.log(Skyline.GROW)) + 1;
    this.#rise = new Float32Array(columns * this.#rows);
    for (let i = 0; i < columns; i++) {
      const a = (middle - sector + ((i + 0.5) * 2 * sector) / columns) * RAD;
      let best = -Infinity;
      for (let k = 0; k < this.#rows; k++) {
        const r = from * Skyline.GROW ** k;
        // What stands at this distance hides only what is further away.
        this.#rise[i * this.#rows + k] = best;
        best = Math.max(best, (land.ground(VIEWER.east + Math.sin(a) * r, VIEWER.north + Math.cos(a) * r, r * 0.02) - VIEWER.high) / r - r / ROUND);
      }
    }
  }

  /** Whether something of that height above the sea can be seen, `side` degrees from the middle. */
  shows(side: number, r: number, high: number): boolean {
    if (Math.abs(side) >= this.#sector) return false;
    const i = Math.min(this.#columns - 1, Math.floor(((side + this.#sector) / (2 * this.#sector)) * this.#columns));
    const k = Math.min(this.#rows - 1, Math.max(0, Math.floor(Math.log(r / this.#from) / Math.log(Skyline.GROW))));
    return (high - VIEWER.high) / r - r / ROUND > this.#rise[i * this.#rows + k]! - 0.0004;
  }
}
