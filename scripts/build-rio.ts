/**
 * Builds Rio de Janeiro for the level "Open Arms", as it is seen from beside the summit of Corcovado.
 *
 *   node scripts/build-rio.ts city        what is seen of the city: five pictures of numbers, a flat one ahead and a coarse ring with the rest
 *   node scripts/build-rio.ts city --rough   the same in a quarter of the time, for trying something out
 *   node scripts/build-rio.ts stars       the stars over the sea when the new year begins, by their place in the sky (the Bright Star Catalogue)
 *   node scripts/build-rio.ts look        a quick view of it out of those pictures, at night, at sunrise and by day (test-results/rio/)
 *
 * The city is the real one, out of its own open maps (`rio-data.ts`): every house by its outline and its
 * height, every street with its lamps, the ground as a laser has measured it, colours from a picture taken
 * straight from above, whose own sunlight is taken out first. Nothing of the light is fixed: the pictures say
 * how high the sun has to stand before it reaches a place, how much sky is seen from there, how much of the
 * street lamps' light falls on it and which windows are lit, and the level lights the city live.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import sharp from 'sharp';
import { BEARING, EYE_EAST, EYE_NORTH, FRONT, NEAR, REACH, RING, seen, sideOf, STANDS, SUNRISE, VIEWER } from '../content/stages/open-arms/place.ts';
import { julianDay, nightSky, readStars } from './night-sky.ts';
import { above, CACHE, covers, ground as groundOf, houses as housesOf, streets as streetsOf, type Grid, type House, type Street } from './rio-data.ts';
import { chanceOf, crossings, deepOf, fillRings, growCrowns, HOUSE, lampsAlong, LIGHT_OF, metresOf, OPEN, ROUND, shine, shownAs, spread, standsBefore, TREE, WATER, waysFrom, type Lamp } from './rio-shape.ts';

const ROOT = join(import.meta.dirname, '..');
const LEVEL = join(ROOT, 'content/stages/open-arms');
const RAD = Math.PI / 180;
const started = Date.now();
const told = (what: string): void => console.log(`${((Date.now() - started) / 1000).toFixed(1).padStart(6)} s  ${what}`);

/** The city in two maps: fine where it is looked at, coarse for the mountains and islands behind. */
const ROUGH = process.argv.includes('--rough');
const FINE: Grid = ROUGH ? { west: 680_400, north: 7_461_200, res: 2, wide: 2700, high: 2500 } : { west: 680_400, north: 7_461_200, res: 1, wide: 5400, high: 5000 };
const COARSE: Grid = { west: 673_000, north: 7_463_000, res: 4, wide: 4000, high: 3000 };

/** Where the sun stood when the pictures from above were taken (found by whose shadows fit the dark in them): degrees from the north, and up. */
const THEN = { compass: 0, up: 50 } as const;
/** How strong the lamps' light can get in the kept maps, in units of what lies straight under one of them. */
const BRIGHT = 4;

/** Height of a lamp over its street. */
const HANGS = 8.5;

interface Town {
  readonly grid: Grid;
  readonly ground: Float32Array;
  /** The ground with what stands on it. */
  readonly top: Float32Array;
  readonly kind: Uint8Array;
  readonly house: Int32Array;
  /** Colour of what is seen from above, without light: red, green, blue as a picture keeps them. */
  readonly paint: Uint8Array;
  /** How far it leans towards the sunrise and how level it lies (0..255), and the share of the sky over it. */
  readonly sunny: Uint8Array;
  readonly up: Uint8Array;
  readonly sky: Uint8Array;
  /** How high the sun has to stand (coded as in STANDS). */
  readonly stand: Uint8Array;
  readonly gold: Uint8Array;
  readonly white: Uint8Array;
}

const standCode = (slope: number): number => Math.round(Math.min(1, Math.max(0, (Math.atan(slope) / RAD - STANDS[0]) / (STANDS[1] - STANDS[0]))) * 255);

/** Everything of the town on one of the two maps. */
async function townOn(grid: Grid, all: readonly House[], ways: readonly Street[], beyond: Town | null): Promise<Town> {
  const { west, north, res, wide, high } = grid;
  const n = wide * high;
  const ground = await groundOf(grid);
  const photo = await above(grid);
  told(`  ground and picture from above, ${wide} x ${high} at ${res} m`);

  // Water is what none of the city's maps of the land covers, and the lakes they name.
  const kind = new Uint8Array(n).fill(WATER);
  const lakes: Awaited<ReturnType<typeof covers>> = [];
  for (const c of await covers()) {
    if (c.kind.includes('Corpos d')) lakes.push(c);
    else fillRings(grid, c.rings, (k) => (kind[k] = OPEN));
  }
  for (const c of lakes) fillRings(grid, c.rings, (k) => (kind[k] = WATER));
  // Where a wave has drawn back since: sand is yellow, water is not.
  for (let k = 0; k < n; k++) {
    const [r, g, b] = [photo[k * 3]!, photo[k * 3 + 1]!, photo[k * 3 + 2]!];
    if (kind[k] === WATER && r > 150 && r > b * 1.14 && r + g + b < 755) kind[k] = OPEN;
    if (kind[k] === WATER) ground[k] = 0;
  }
  // The picture from above ends a little way out at sea, in white: what is known of the islands there is their heights, and those in steps.
  const ended = spread(Float32Array.from({ length: n }, (_, k) => (photo[k * 3]! + photo[k * 3 + 1]! + photo[k * 3 + 2]! > 750 ? 1 : 0)), wide, high, Math.max(2, Math.round(8 / res)));
  const island = (k: number): boolean => kind[k] === OPEN && ended[k]! > 0.75;
  const even = spread(ground, wide, high, Math.max(1, Math.round(10 / res)));
  for (let k = 0; k < n; k++) if (island(k)) ground[k] = even[k]!;

  const house = new Int32Array(n).fill(-1);
  const top = Float32Array.from(ground);
  all.forEach((h, id) => {
    if (h.top - h.base < 1.5 || h.top - h.base > 200 || needle(h)) return;
    fillRings(grid, h.rings, (k) => {
      if (kind[k] === WATER || (house[k]! >= 0 && top[k]! >= h.top)) return;
      house[k] = id;
      kind[k] = HOUSE;
      top[k] = Math.max(h.top, ground[k]! + 1.5);
    });
  });
  told('  land, water and houses');

  const { near, woods } = greenOf(grid, photo, ground, kind);
  const own = new Uint8Array(n);
  const count = growCrowns(grid, ground, near, (k) => (woods[k]! > 0.82 ? { every: 6.2, wide: [2.8, 6.4], tall: [9, 19] } : { every: 6.6, wide: [2.4, 5], tall: [5.5, 11] }), 11, top, kind, own);
  told(`  ${count} trees`);

  // How the sun lay on it when the picture was taken: that is taken out of its colours.
  const shade = standsBefore(top, grid, THEN.compass, standCode);
  const then = standCode(Math.tan(THEN.up * RAD));
  const soft = spread(ground, wide, high, Math.max(1, Math.round(4 / res)));
  const [thenUp, thenAcross] = [Math.sin(THEN.up * RAD), Math.cos(THEN.up * RAD)];
  const paint = new Uint8Array(n * 3);
  const roofs = new Float64Array(all.length * 4);
  const clean = new Float32Array(3);
  const cleaned = (k: number): number => {
    const i = k % wide;
    const [l, r] = [soft[k - (i > 0 ? 1 : 0)]!, soft[k + (i < wide - 1 ? 1 : 0)]!];
    const [u, d] = [soft[Math.max(0, k - wide)]!, soft[Math.min(n - 1, k + wide)]!];
    const [gx, gy] = [(r - l) / (2 * res), (u - d) / (2 * res)];
    const flat = 1 / Math.sqrt(1 + gx * gx + gy * gy);
    const [sx, sy] = [Math.sin(THEN.compass * RAD), Math.cos(THEN.compass * RAD)];
    const lit = shade[k]! > then ? 0 : Math.max(0, (-gx * sx - gy * sy) * thenAcross + thenUp) * flat;
    for (let c = 0; c < 3; c++) clean[c] = LIGHT_OF[photo[k * 3 + c]!]! / ([0.2, 0.225, 0.27][c]! + lit * 0.98);
    return lit;
  };
  for (let k = 0; k < n; k++) {
    const h = house[k]!;
    if (h < 0) continue;
    if (cleaned(k) <= 0) continue;
    for (let c = 0; c < 3; c++) roofs[h * 4 + c]! += Math.min(0.9, clean[c]!);
    roofs[h * 4 + 3]!++;
  }
  for (let k = 0; k < n; k++) {
    const h = house[k]!;
    const lit = cleaned(k);
    let [r, g, b] = [clean[0]!, clean[1]!, clean[2]!];
    if (kind[k] === HOUSE) {
      const m = roofs[h * 4 + 3]!;
      const mean = m > 3 ? [roofs[h * 4]! / m, roofs[h * 4 + 1]! / m, roofs[h * 4 + 2]! / m] : [0.34, 0.31, 0.28];
      // A roof has its own colour all over; of the picture only as much detail as its light allows.
      const keep = lit > 0 ? 0.45 : 0;
      [r, g, b] = [mean[0]! * (1 - keep) + r * keep, mean[1]! * (1 - keep) + g * keep, mean[2]! * (1 - keep) + b * keep].map((v) => v * 0.62) as [number, number, number];
    } else if (kind[k] === TREE) {
      // Its own green, a little different from tree to tree; brightness belongs to the light, not to the leaf.
      const sum = r + g + b + 1e-4;
      const t = own[k]! / 255;
      const bright = (0.105 + 0.05 * Math.min(1, Math.max(0, (sum - 0.12) / 0.4))) * (0.72 + 0.56 * t);
      const hue = 0.55;
      [r, g, b] = [(r / sum) * hue + (0.3 + 0.07 * (1 - t)) * (1 - hue), (g / sum) * hue + 0.53 * (1 - hue), (b / sum) * hue + 0.14 * (1 - hue)].map((v) => v * bright) as [number, number, number];
    } else if (kind[k] === WATER) {
      // Only what is not deep water: surf, and the green of the shallows.
      [r, g, b] = ended[k]! > 0.02 ? [0, 0, 0] : [Math.max(0, r - 0.03), Math.max(0, g - 0.045), Math.max(0, b - 0.045)].map((v) => v * 0.8) as [number, number, number];
    } else if (island(k)) {
      // Bare granite where it is steep, low bushes where they can hold on.
      const [i, j] = [k % wide, Math.floor(k / wide)];
      const steep = Math.hypot((soft[k + 1] ?? 0) - (soft[k - 1] ?? 0), (soft[k + wide] ?? 0) - (soft[k - wide] ?? 0)) / (2 * res);
      const own = 0.8 + 0.4 * chanceOf(i, j, 1);
      const bush = steep < 0.55 + 0.5 * chanceOf(i >> 2, j >> 2, 2);
      [r, g, b] = (bush ? [0.05, 0.075, 0.032] : [0.19, 0.165, 0.135]).map((v) => v * own) as [number, number, number];
    } else {
      // In the shade of houses the picture knows little: grey of the street, a trace of what it shows.
      if (lit <= 0) [r, g, b] = [r * 0.4 + 0.075, g * 0.4 + 0.073, b * 0.4 + 0.07];
      [r, g, b] = [r * 0.6, g * 0.6, b * 0.6];
    }
    paint[k * 3] = shownAs(r);
    paint[k * 3 + 1] = shownAs(g);
    paint[k * 3 + 2] = shownAs(b);
  }
  told('  colours without their sunlight');

  // How it lies to the light.
  const [sunE, sunN] = [Math.sin(SUNRISE * RAD), Math.cos(SUNRISE * RAD)];
  const sunny = new Uint8Array(n);
  const up = new Uint8Array(n);
  for (let j = 0; j < high; j++)
    for (let i = 0; i < wide; i++) {
      const k = j * wide + i;
      if (kind[k] === HOUSE || kind[k] === WATER) {
        up[k] = 255;
        continue;
      }
      const z = top[k]!;
      const from = (q: number): number => (kind[q] === HOUSE ? z : top[q]!);
      const gx = (from(k + (i < wide - 1 ? 1 : 0)) - from(k - (i > 0 ? 1 : 0))) / (2 * res);
      const gy = (from(k - (j > 0 ? wide : 0)) - from(k + (j < high - 1 ? wide : 0))) / (2 * res);
      const flat = 1 / Math.sqrt(1 + gx * gx + gy * gy);
      sunny[k] = Math.round(Math.max(0, (-gx * sunE - gy * sunN) * flat) * 255);
      up[k] = Math.round(flat * 255);
    }
  const sky = new Uint8Array(n);
  const [close, wider] = [spread(top, wide, high, Math.max(1, Math.round(5 / res))), spread(top, wide, high, Math.round(20 / res))];
  for (let k = 0; k < n; k++) sky[k] = Math.round(255 / (1 + Math.max(0, close[k]! - top[k]!) / 5 + Math.max(0, wider[k]! - top[k]!) / 16));
  const stand = standsBefore(top, grid, SUNRISE, standCode, beyond ? { height: (e, m) => heightOn(beyond, e, m), reach: 9000, step: 6 } : undefined);
  told('  slopes, sky and what stands before the sun');

  const light = { gold: new Float32Array(n), white: new Float32Array(n) };
  const lamps = lampsOf(ways).filter((l) => l.east > west && l.east < west + wide * res && l.north < north && l.north > north - high * res);
  for (const lamp of lamps) shine(grid, ground, top, kind, lamp, HANGS, lamp.power > 2 ? 60 : 34, lamp.white ? light.white : light.gold);
  // Streets and walls throw some of it on: over a lit quarter the air itself is golden, roofs and all.
  const round = (from: Float32Array): Uint8Array => {
    const thrown = spread(from, wide, high, Math.round(45 / res));
    return Uint8Array.from(from, (v, k) => Math.round(Math.sqrt(Math.min(1, (v + thrown[k]! * 0.45) / BRIGHT)) * 255));
  };
  const gold = round(light.gold);
  const white = round(light.white);
  // A lamp hangs lower than a crown is high: little of its light comes through the leaves.
  for (let k = 0; k < n; k++)
    if (kind[k] === TREE) {
      gold[k] = Math.round(gold[k]! * 0.55);
      white[k] = Math.round(white[k]! * 0.55);
    }
  told(`  the light of ${lamps.length} lamps`);
  return { grid, ground, top, kind, house, paint, sunny, up, sky, stand, gold, white };
}

/** Shafts and masts that the city's map takes for houses: far taller than they are wide. */
function needle(h: House): boolean {
  const ring = h.rings[0]!;
  let area = 0;
  for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) area += (ring[k]![0] * ring[i]![1] - ring[i]![0] * ring[k]![1]) / 2;
  const tall = h.top - h.base;
  return tall > 14 && tall > 4.2 * Math.sqrt(Math.abs(area));
}

/** Where trees stand: how much of the ground close by is overgrown, and how much further round (0..1). Seen from above a tree is green and rough, grass is green and smooth. */
function greenOf(grid: Grid, photo: Uint8Array, ground: Float32Array, kind: Uint8Array): { near: Float32Array; woods: Float32Array } {
  const { res, wide, high } = grid;
  const n = wide * high;
  let smooth = new Float32Array(n);
  {
    const light = new Float32Array(n);
    for (let k = 0; k < n; k++) light[k] = (photo[k * 3]! + photo[k * 3 + 1]! + photo[k * 3 + 2]!) / 3;
    const mean = spread(light, wide, high, Math.max(1, Math.round(3 / res)));
    for (let k = 0; k < n; k++) light[k] = light[k]! * light[k]!;
    const square = spread(light, wide, high, Math.max(1, Math.round(3 / res)));
    for (let k = 0; k < n; k++) smooth[k] = Math.sqrt(Math.max(0, square[k]! - mean[k]! * mean[k]!)) / (mean[k]! + 4);
  }
  // Grass beside a path is rough by its edge alone: the smoothest place close by counts.
  const reach = Math.max(1, Math.round(3 / res));
  for (const step of [1, wide]) {
    const least = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      let low = smooth[k]!;
      for (let q = -reach; q <= reach; q++) {
        const v = smooth[k + q * step];
        if (v !== undefined && v < low) low = v;
      }
      least[k] = low;
    }
    smooth = least;
  }
  let green: Float32Array = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    if (kind[k] !== OPEN) continue;
    const [r, g, b] = [photo[k * 3]!, photo[k * 3 + 1]!, photo[k * 3 + 2]!];
    const sum = r + g + b + 1;
    green[k] = sum < 345 ? (2 * g - r - b) / sum : 0;
  }
  green = spread(green, wide, high, Math.max(1, Math.round(1.6 / res)));
  const slope = 2 * res * 0.95;
  for (let k = 0; k < n; k++) {
    const sum = photo[k * 3]! + photo[k * 3 + 1]! + photo[k * 3 + 2]!;
    const bare = sum > 150 && Math.hypot((ground[k + 1] ?? 0) - (ground[k - 1] ?? 0), (ground[k + wide] ?? 0) - (ground[k - wide] ?? 0)) > slope;
    green[k] = green[k]! > 0.03 && (smooth[k]! > 0.1 || sum < 105) && !bare ? 1 : 0;
  }
  return { near: spread(green, wide, high, Math.max(1, Math.round(2.4 / res))), woods: spread(green, wide, high, Math.round(18 / res)) };
}

const heightOn = (t: Town, east: number, north: number): number => {
  const [i, j] = [Math.floor((east - t.grid.west) / t.grid.res), Math.floor((t.grid.north - north) / t.grid.res)];
  return i < 0 || j < 0 || i >= t.grid.wide || j >= t.grid.high ? 0 : t.top[j * t.grid.wide + i]!;
};

/** The avenues along the open beaches: tall white lights that reach far over the sand. */
const SHORE = /Vieira Souto|Delfim Moreira|Avenida Atl[âa]ntica|Avenida L[úu]cio Costa|Avenida Prefeito Mendes/i;
const LAKE = /Epit[áa]cio Pessoa|Borges de Medeiros/i;

/** The lamps of all streets. */
function lampsOf(ways: readonly Street[]): Lamp[] {
  const lamps: Lamp[] = [];
  ways.forEach((street, s) => {
    const shore = SHORE.test(street.name);
    const lake = LAKE.test(street.name);
    const [every, aside, both, power] = shore ? [30, 13, true, 2.6] : lake ? [30, 8, true, 1.5] : street.rank === 'Estrutural' ? [36, 9, true, 1.5] : street.rank.startsWith('Arterial') ? [33, 7, true, 1.25] : street.rank === 'Coletora' ? [32, 5, false, 1] : [34, 3.8, false, 0.8];
    const white = shore || street.rank === 'Estrutural' || (street.rank.startsWith('Arterial') && !lake && chanceOf(street.name.length, street.name.charCodeAt(8) || 0, 7) < 0.45);
    for (const path of street.paths) lampsAlong(path, every, aside, both, (east, north) => lamps.push({ east, north, white, power: power * (0.75 + 0.5 * chanceOf(s, lamps.length, 3)) }));
  });
  return lamps;
}

/** Walls of houses, by their share: red, green and blue. */
const WALLS: readonly (readonly [number, readonly [number, number, number]])[] = [
  [0.4, [0.55, 0.53, 0.48]],
  [0.58, [0.44, 0.42, 0.38]],
  [0.7, [0.33, 0.32, 0.3]],
  [0.81, [0.47, 0.39, 0.28]],
  [0.87, [0.36, 0.24, 0.17]],
  [0.93, [0.22, 0.27, 0.31]],
  [1, [0.5, 0.38, 0.32]],
];

/** One picture of what is seen: which way its columns look, how high its rows, and how many looks each point gets (across, up). */
interface View {
  readonly name: string;
  readonly wide: number;
  readonly high: number;
  /** Degrees to the right of straight ahead, by the place across (0..1). */
  side(u: number): number;
  /** Height over distance, by the place down (0..1) in a column that looks `side` degrees to the right. */
  rise(v: number, side: number): number;
  readonly looks: readonly [number, number];
}
const AHEAD: View = {
  name: 'city',
  wide: FRONT.wide,
  high: FRONT.high,
  side: (u) => Math.atan((u * 2 - 1) * FRONT.side) / RAD,
  rise: (v, side) => (FRONT.to - v * (FRONT.to - FRONT.from)) * Math.cos(side * RAD),
  looks: ROUGH ? [1, 1] : [2, 3],
};
const AROUND: View = { name: 'ring', wide: RING.wide, high: RING.high, side: (u) => u * 360 - 180, rise: (v) => RING.to - v * (RING.to - RING.from), looks: [2, 2] };

type Pictures = Record<'paint' | 'shape' | 'light' | 'night' | 'place', Uint8Array>;
const NAMES = ['paint', 'shape', 'light', 'night', 'place'] as const;

/** Follows every line of sight of a picture over the two maps to what it meets first, and writes down what that is like. */
function cast(view: View, towns: readonly Town[], all: readonly House[], ways: { readonly grid: Grid; readonly far: Uint8Array }): Pictures {
  const { wide, high, looks } = view;
  const [across, upwards] = looks;
  const out = Object.fromEntries(NAMES.map((k) => [k, new Uint8Array(wide * high * 3)])) as Pictures;
  const rows = high * upwards;
  const sum = new Float32Array(high * 16);
  const rises = new Float64Array(rows);
  const [sunE, sunN] = [Math.sin(SUNRISE * RAD), Math.cos(SUNRISE * RAD)];
  const horizon = VIEWER.high;
  for (let x = 0; x < wide; x++) {
    sum.fill(0);
    for (let q = 0; q < across; q++) {
      const side = view.side((x + (q + 0.5) / across) / wide);
      const [s, c] = [Math.sin((BEARING + side) * RAD), Math.cos((BEARING + side) * RAD)];
      // From the lowest look to the highest.
      for (let r = 0; r < rows; r++) rises[r] = view.rise((rows - r - 0.5) / rows, side);
      let r = 0;
      let d: number = NEAR;
      let t: Town = towns[0]!;
      const add = (row: number, far: number, red: number, green: number, blue: number, sunny: number, up: number, sky: number, stand: number, gold: number, white: number, windows: number, wet: number): void => {
        const o = (high - 1 - Math.floor(row / upwards)) * 16;
        const weight = 0.04 + sunny + up * 0.3;
        sum[o]! += red;
        sum[o + 1]! += green;
        sum[o + 2]! += blue;
        sum[o + 3]! += sunny;
        sum[o + 4]! += up;
        sum[o + 5]! += sky;
        sum[o + 6]! += stand * weight;
        sum[o + 7]! += stand * stand * weight;
        sum[o + 8]! += weight;
        sum[o + 9]!++;
        sum[o + 10]! += gold;
        sum[o + 11]! += windows;
        sum[o + 12]! += white;
        sum[o + 13]! += deepOf(far, REACH);
        sum[o + 14]! += wet;
        sum[o + 15]! += ways.far[wayCell(ways.grid, EYE_EAST + s * far, EYE_NORTH + c * far)]!;
      };
      /** A look that ends on the ground, a crown, a roof or on water. */
      const onTop = (row: number, far: number, cell: number): void => {
        const wet = t.kind[cell] === WATER ? 1 : 0;
        const k = cell * 3;
        add(row, far, LIGHT_OF[t.paint[k]!]!, LIGHT_OF[t.paint[k + 1]!]!, LIGHT_OF[t.paint[k + 2]!]!, t.sunny[cell]! / 255, t.up[cell]! / 255, t.sky[cell]! / 255, t.stand[cell]! / 255, wet ? 0 : (t.gold[cell]! / 255) ** 2, wet ? 0 : (t.white[cell]! / 255) ** 2, 0, wet);
      };
      while (r < rows && d < REACH[1]) {
        const [e, m] = [EYE_EAST + s * d, EYE_NORTH + c * d];
        let cell = -1;
        for (const other of towns) {
          const [i, j] = [Math.floor((e - other.grid.west) / other.grid.res), Math.floor((other.grid.north - m) / other.grid.res)];
          if (i < 1 || j < 1 || i >= other.grid.wide - 1 || j >= other.grid.high - 1) continue;
          t = other;
          cell = j * other.grid.wide + i;
          break;
        }
        const drop = d / ROUND;
        if (cell < 0) {
          // Beyond the maps lies the open sea.
          const slope = -horizon / d - drop;
          while (r < rows && rises[r]! <= slope) add(r++, d, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1);
          d += Math.max(20, d * 0.004);
          continue;
        }
        const id = t.house[cell]!;
        if (id >= 0) {
          const h = all[id]!;
          const walls = crossings(h.rings, EYE_EAST, EYE_NORTH, s, c);
          // In where the line stands now, and out at the next wall.
          let k = 0;
          while (k + 2 < walls.length && walls[k + 1]!.d < d) k += 2;
          const [into, exit] = [walls[k], walls[k + 1]];
          const roof = t.top[cell]!;
          if (into && exit && exit.d > into.d && into.d > NEAR && into.d < d + t.grid.res * 3) {
            const a = Math.min(into.d, d);
            const slope = (roof - horizon) / a - a / ROUND;
            if (r < rows && rises[r]! <= slope) {
              // The wall: floors of three metres, windows as wide as the house has them.
              const floors = Math.max(1, Math.round((roof - h.base) / 3));
              const floor = (roof - h.base) / floors;
              const pitch = 2.4 + 1.6 * chanceOf(id, 1, 0);
              const glass = 0.36 + 0.3 * chanceOf(id, 2, 0);
              const banded = chanceOf(id, 3, 0) < 0.42;
              const share = 0.1 + 0.42 * chanceOf(id, 4, 0) ** 2;
              const tint = WALLS.find((w) => chanceOf(id, 5, 0) <= w[0])![1];
              const own = 0.8 + 0.35 * chanceOf(id, 6, 0);
              const sunny = Math.max(0, into.east * sunE + into.north * sunN);
              const foot = cellAt(t, EYE_EAST + s * (a - 2.5), EYE_NORTH + c * (a - 2.5));
              const [goldFoot, whiteFoot, groundFoot] = foot < 0 ? [0, 0, h.base] : [(t.gold[foot]! / 255) ** 2, (t.white[foot]! / 255) ** 2, t.ground[foot]!];
              const [goldRound, whiteRound] = [(t.gold[cell]! / 255) ** 2, (t.white[cell]! / 255) ** 2];
              const [we, wn] = [EYE_EAST + s * a + into.east * 0.6, EYE_NORTH + c * a + into.north * 0.6];
              const column = Math.floor(into.along / pitch);
              const inColumn = into.along / pitch - column;
              for (; r < rows && rises[r]! <= slope; r++) {
                const z = horizon + (rises[r]! + a / ROUND) * a;
                const level = Math.floor((z - h.base) / floor);
                const inFloor = (z - h.base) / floor - level;
                const pane = level < floors && inFloor > 0.3 && inFloor < 0.78 && (banded || (inColumn > 0.5 - glass / 2 && inColumn < 0.5 + glass / 2));
                const lit = pane && inColumn > 0.12 && inColumn < 0.88 && chanceOf(id, level, column) < share;
                const wall = pane ? 0.32 : banded && inFloor <= 0.3 ? 1.12 : 1;
                let stand = 0;
                if (sunny > 0) {
                  // How high the sun has to stand to reach this part of the wall over the houses opposite.
                  let most = -2 * Math.sqrt(Math.max(z, 0) / ROUND);
                  for (let g = 3; g < 1400; g *= 1.32) most = Math.max(most, (heightOn(t, we + sunE * g, wn + sunN * g) - z) / g);
                  stand = standCode(most) / 255;
                }
                const down = Math.max(0, z - groundFoot);
                const near = Math.exp(-Math.max(0, down - 7) / 4.5) * 0.7;
                const canyon = 0.62 - 0.34 * Math.exp(-down / 9);
                add(r, a, tint[0] * own * wall, tint[1] * own * wall, tint[2] * own * wall, sunny, 0, canyon, stand, goldFoot * near + goldRound, whiteFoot * near + whiteRound, lit ? 0.45 + 0.55 * chanceOf(id, level + 100, column) : 0, 0);
              }
            }
            const b = exit.d;
            const end = (roof - horizon) / b - b / ROUND;
            for (; r < rows && rises[r]! <= end; r++) {
              const far = Math.min(b, Math.max(a, (roof - horizon) / (rises[r]! + a / ROUND)));
              const at = cellAt(t, EYE_EAST + s * far, EYE_NORTH + c * far);
              onTop(r, far, at >= 0 && t.house[at] === id ? at : cell);
            }
            d = Math.max(d, b) + t.grid.res * 0.35;
            continue;
          }
        }
        // Ground and crowns run evenly from point to point, except at a house.
        const { wide: w, res, west, north } = t.grid;
        const [fx, fy] = [(e - west) / res - 0.5, (north - m) / res - 0.5];
        const [i, j] = [Math.floor(fx), Math.floor(fy)];
        const o = j * w + i;
        let z = t.top[cell]!;
        if (t.house[o]! < 0 && t.house[o + 1]! < 0 && t.house[o + w]! < 0 && t.house[o + w + 1]! < 0) {
          const [u, v] = [fx - i, fy - j];
          z = (t.top[o]! * (1 - u) + t.top[o + 1]! * u) * (1 - v) + (t.top[o + w]! * (1 - u) + t.top[o + w + 1]! * u) * v;
        }
        const slope = (z - horizon) / d - drop;
        while (r < rows && rises[r]! <= slope) onTop(r++, d, cell);
        d += Math.max(res * 0.7, d * 0.0005);
      }
    }
    for (let y = 0; y < high; y++) {
      const o = y * 16;
      const k = (y * wide + x) * 3;
      const many = sum[o + 9]!;
      out.light[k + 2] = Math.round((many / (across * upwards)) * 255);
      if (many === 0) continue;
      const byte = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255);
      const wet = sum[o + 14]! / many;
      for (let c = 0; c < 3; c++) out.paint[k + c] = shownAs(sum[o + c]! / many);
      out.shape[k] = byte(sum[o + 3]! / many);
      // How level it lies takes four fifths of the numbers; what is over them is water.
      out.shape[k + 1] = byte(((sum[o + 4]! / many) * (1 - wet) + wet) * 0.8 + wet * 0.2);
      out.shape[k + 2] = byte(sum[o + 5]! / many);
      const stand = sum[o + 6]! / Math.max(1e-6, sum[o + 8]!);
      out.light[k] = byte(stand);
      out.light[k + 1] = byte(Math.sqrt(Math.max(0, sum[o + 7]! / Math.max(1e-6, sum[o + 8]!) - stand * stand)) * 2);
      out.night[k] = byte(Math.sqrt(sum[o + 10]! / many));
      out.night[k + 1] = byte(sum[o + 11]! / many);
      out.night[k + 2] = byte(Math.sqrt(sum[o + 12]! / many));
      const deep = Math.round((sum[o + 13]! / many) * 65535);
      out.place[k] = deep >> 8;
      out.place[k + 1] = deep & 255;
      out.place[k + 2] = Math.round(sum[o + 15]! / many);
    }
    if (x % 64 === 0) process.stdout.write(`\r  ${view.name} ${((x / wide) * 100).toFixed(0)} %  `);
  }
  process.stdout.write('\r');
  return out;
}

/** Where a picture shows nothing it goes on like the last thing under it: at the edge between land and sky a filter mixes both. Only how much is covered says that there is nothing. */
function goOn({ wide, high }: View, pictures: Pictures): void {
  for (let x = 0; x < wide; x++) {
    let y = 0;
    while (y < high && pictures.light[(y * wide + x) * 3 + 2] === 0) y++;
    if (y === high) continue;
    const from = (y * wide + x) * 3;
    for (let q = 0; q < y; q++) {
      const to = (q * wide + x) * 3;
      for (const kind of NAMES) for (let c = 0; c < 3; c++) if (kind !== 'light' || c < 2) pictures[kind][to + c] = pictures[kind][from + c]!;
    }
  }
}

const cellAt = (t: Town, east: number, north: number): number => {
  const [i, j] = [Math.floor((east - t.grid.west) / t.grid.res), Math.floor((t.grid.north - north) / t.grid.res)];
  return i < 0 || j < 0 || i >= t.grid.wide || j >= t.grid.high ? -1 : j * t.grid.wide + i;
};
const wayCell = (g: Grid, east: number, north: number): number => Math.min(g.high - 1, Math.max(0, Math.floor((g.north - north) / g.res))) * g.wide + Math.min(g.wide - 1, Math.max(0, Math.floor((east - g.west) / g.res)));

/** A lamp as the viewer sees it. */
interface Seen {
  readonly lamp: Lamp;
  /** Across and up on the picture ahead, in parts of the distance straight ahead. */
  readonly u: number;
  readonly v: number;
  /** Metres to it over the map, degrees to the right of straight ahead, and metres over the sea. */
  readonly far: number;
  readonly side: number;
  readonly high: number;
}
const lampsSeen = (lamps: readonly Lamp[], towns: readonly Town[]): Seen[] =>
  lamps.flatMap((lamp) => {
    const t = towns.find((o) => cellAt(o, lamp.east, lamp.north) >= 0);
    if (!t) return [];
    const high = t.ground[cellAt(t, lamp.east, lamp.north)]! + (lamp.power > 2 ? HANGS + 4 : HANGS);
    const [x, y, z] = seen(lamp.east, lamp.north, high);
    return [{ lamp, u: x / Math.max(1, -z), v: y / Math.max(1, -z), far: Math.hypot(x, z), side: Math.atan2(x, -z) / RAD, high }];
  });

/**
 * The lamps beside still water stand in it upside down, drawn out into streaks by its ripples: for every point of
 * the picture that shows water, the light of all lamps behind it that a facet of a ripple can send to the viewer.
 */
function mirrorLamps(view: View, pictures: Pictures, lamps: readonly Seen[], towns: readonly Town[]): number {
  const { wide, high } = view;
  // How steep the ripples are, as the spread of their slopes.
  const rough = 0.115;
  const bins = new Map<number, Seen[]>();
  const every = 0.12;
  let count = 0;
  for (const l of lamps) {
    // Only what stands on the shore itself: nothing but trees between it and the water.
    let shore = -1;
    const [s, c] = [Math.sin((BEARING + l.side) * RAD), Math.cos((BEARING + l.side) * RAD)];
    for (let d = 4; d < 130; d += 2) {
      const [e, m] = [EYE_EAST + s * (l.far - d), EYE_NORTH + c * (l.far - d)];
      const t = towns.find((o) => cellAt(o, e, m) >= 0);
      if (!t) break;
      const kind = t.kind[cellAt(t, e, m)]!;
      if (kind === HOUSE) break;
      if (kind === WATER) {
        shore = d;
        break;
      }
    }
    if (shore < 0) continue;
    count++;
    const bin = Math.round(l.side / every);
    const list = bins.get(bin);
    if (list) list.push(l);
    else bins.set(bin, [l]);
  }
  for (let x = 0; x < wide; x++) {
    const side = view.side((x + 0.5) / wide);
    const bin = Math.round(side / every);
    const near: Seen[] = [];
    for (let b = bin - 6; b <= bin + 6; b++) near.push(...(bins.get(b) ?? []));
    if (near.length === 0) continue;
    for (let y = 0; y < high; y++) {
      const k = (y * wide + x) * 3;
      const wet = (pictures.shape[k + 1]! / 255 - 0.8) / 0.2;
      if (wet < 0.3) continue;
      const rise = view.rise((y + 0.5) / high, side);
      // Where on the water this look ends.
      const d = VIEWER.high / Math.max(1e-3, -rise);
      if (d > 6000) continue;
      const down = Math.atan2(VIEWER.high, d);
      let [gold, white] = [0, 0];
      for (const l of near) {
        const behind = l.far - d;
        if (behind < 3) continue;
        const tilt = Math.tan((down - Math.atan2(l.high, behind)) / 2) / rough;
        const aside = ((l.side - side) * RAD * l.far) / (behind * 2 * rough * Math.sin(down));
        const share = tilt * tilt + aside * aside;
        if (share > 9) continue;
        const light = (l.lamp.power * 520 * Math.exp(-share)) / (behind * behind + l.high * l.high + 200);
        if (l.lamp.white) white += light;
        else gold += light;
      }
      pictures.night[k] = Math.max(pictures.night[k]!, Math.round(Math.sqrt(Math.min(1, gold / BRIGHT)) * 255 * Math.min(1, wet)));
      pictures.night[k + 2] = Math.max(pictures.night[k + 2]!, Math.round(Math.sqrt(Math.min(1, white / BRIGHT)) * 255 * Math.min(1, wet)));
    }
  }
  return count;
}

/** How far the picture ahead sees in a direction, in metres over the map: the furthest of the points round it, so that a lamp is not lost behind the edge of its own street. -1 outside of it. */
function depthAt(view: View, pictures: Pictures, u: number, v: number, round = 1): number {
  const [x, y] = [Math.floor(((u / FRONT.side + 1) / 2) * view.wide), Math.floor(((FRONT.to - v) / (FRONT.to - FRONT.from)) * view.high)];
  if (x < round || y < round || x >= view.wide - round || y >= view.high - round) return -1;
  let most = 0;
  for (let j = -round; j <= round; j++)
    for (let i = -round; i <= round; i++) {
      const k = ((y + j) * view.wide + x + i) * 3;
      most = Math.max(most, metresOf((pictures.place[k]! * 256 + pictures.place[k + 1]!) / 65535, REACH));
    }
  return most;
}
const sixteen = (v: number, from: number, to: number): number => Math.round(Math.min(1, Math.max(0, (v - from) / (to - from))) * 65535);

/** Which lamps can be seen, and the avenues that cars drive on: into lights.json. */
function writeLights(view: View, pictures: Pictures, lamps: readonly Seen[], towns: readonly Town[], ways: readonly Street[], far: { readonly grid: Grid; readonly far: Uint8Array }): void {
  const free = lamps.filter((l) => l.far > NEAR && l.far <= depthAt(view, pictures, l.u, l.v) * 1.0015 + 5);
  // The nearest first: a small machine draws only the first of them.
  free.sort((a, b) => b.lamp.power / b.far - a.lamp.power / a.far);
  const data = Buffer.alloc(free.length * 8);
  free.forEach((l, i) => {
    data.writeUInt16LE(sixteen(l.u, -FRONT.side, FRONT.side), i * 8);
    data.writeUInt16LE(sixteen(l.v, FRONT.from, FRONT.to), i * 8 + 2);
    data.writeUInt8(Math.round(Math.min(1, l.lamp.power / 3.2) * 255), i * 8 + 4);
    data.writeUInt8(l.lamp.white ? 255 : 0, i * 8 + 5);
    data.writeUInt8(Math.round(deepOf(l.far, REACH) * 255), i * 8 + 6);
    data.writeUInt8(far.far[wayCell(far.grid, l.lamp.east, l.lamp.north)]!, i * 8 + 7);
  });
  // The pieces of an avenue, end to end.
  const wide = ways.filter((w) => w.rank === 'Estrutural' || w.rank.startsWith('Arterial') || SHORE.test(w.name) || LAKE.test(w.name));
  const pieces = wide.flatMap((w) => w.paths.map((p) => ({ name: w.name, path: p.map((q) => [q[0], q[1]] as [number, number]) })));
  const chains: { name: string; path: [number, number][] }[] = [];
  const same = (a: [number, number], b: [number, number]): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < 3;
  while (pieces.length > 0) {
    const chain = pieces.pop()!;
    for (let grown = true; grown; ) {
      grown = false;
      for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i]!;
        if (p.name !== chain.name) continue;
        const [head, tail] = [chain.path[0]!, chain.path[chain.path.length - 1]!];
        const [first, last] = [p.path[0]!, p.path[p.path.length - 1]!];
        if (same(tail, first)) chain.path.push(...p.path.slice(1));
        else if (same(tail, last)) chain.path.push(...p.path.reverse().slice(1));
        else if (same(head, last)) chain.path.unshift(...p.path.slice(0, -1));
        else if (same(head, first)) chain.path.unshift(...p.path.reverse().slice(0, -1));
        else continue;
        pieces.splice(i, 1);
        grown = true;
        break;
      }
    }
    chains.push(chain);
  }
  const step = 16;
  const roads: { name: string; count: number; data: string }[] = [];
  let long = 0;
  for (const { name, path } of chains) {
    const points: number[][] = [];
    lampsAlong(path, step, 0, false, (e, n) => {
      const t = towns.find((o) => cellAt(o, e, n) >= 0);
      if (!t) return;
      const [x, y, z] = seen(e, n, t.ground[cellAt(t, e, n)]! + 1);
      if (-z < NEAR) return;
      const [u, v] = [x / -z, y / -z];
      const free2 = Math.hypot(x, z) <= depthAt(view, pictures, u, v, 0) * 1.001 + 4 ? 1 : 0;
      points.push([u, v, free2, Math.hypot(x, z)]);
    });
    // Worth it only where some of it can be seen.
    const open = points.filter((q) => q[2] === 1 && Math.abs(q[0]!) < FRONT.side).length;
    if (points.length < 12 || open < 5) continue;
    const data2 = Buffer.alloc(points.length * 5);
    points.forEach((q, i) => {
      data2.writeUInt16LE(sixteen(q[0]!, -FRONT.side, FRONT.side), i * 5);
      data2.writeUInt16LE(sixteen(q[1]!, FRONT.from, FRONT.to), i * 5 + 2);
      data2.writeUInt8((q[2]! ? 128 : 0) + Math.round(deepOf(q[3]!, REACH) * 127), i * 5 + 4);
    });
    long += points.length * step;
    roads.push({ name, count: points.length, data: data2.toString('base64') });
  }
  const file = join(LEVEL, 'lights.json');
  writeFileSync(file, `${JSON.stringify({ step, lamps: { count: free.length, data: data.toString('base64') }, roads: roads.map(({ count, data: d }) => ({ count, data: d })) })}\n`);
  told(`${free.length} of ${lamps.length} lamps seen, ${roads.length} avenues with ${(long / 1000).toFixed(0)} km (${[...new Set(roads.map((q) => q.name))].slice(0, 12).join(', ')}): ${(statSync(file).size / 1e6).toFixed(2)} MB`);
}

/** How long a light takes that runs out from under the board through the streets: the way to every place, 1 the furthest. */
function waysOf(coarse: Town, ways: readonly Street[]): { grid: Grid; far: Uint8Array } {
  const grid: Grid = { west: COARSE.west, north: COARSE.north, res: 16, wide: 1000, high: 750 };
  const price = new Float32Array(grid.wide * grid.high);
  for (let j = 0; j < grid.high; j++) for (let i = 0; i < grid.wide; i++) price[j * grid.wide + i] = [2.6, 2.6, 2.2, 1.5][coarse.kind[(j * 4 + 2) * coarse.grid.wide + i * 4 + 2]!]!;
  for (const street of ways) for (const path of street.paths) lampsAlong(path, 8, 0, false, (e, n) => (price[wayCell(grid, e, n)] = 1));
  const from = wayCell(grid, EYE_EAST + Math.sin(BEARING * RAD) * 2500, EYE_NORTH + Math.cos(BEARING * RAD) * 2500);
  return { grid, far: Uint8Array.from(waysFrom(from, price, grid.wide, grid.high, grid.res), (v) => Math.round(Math.min(1, v / 7000) * 255)) };
}

async function save(name: string, view: { wide: number; high: number }, pictures: Pictures): Promise<void> {
  mkdirSync(join(LEVEL, 'textures'), { recursive: true });
  let bytes = 0;
  for (const kind of NAMES) {
    const file = join(LEVEL, 'textures', `${name}-${kind}.webp`);
    const picture = sharp(pictures[kind], { raw: { width: view.wide, height: view.high, channels: 3 } });
    // Three numbers a point that have nothing to do with one another: no codec may mix them as it mixes colours.
    await (kind === 'paint' ? picture.webp({ quality: 88, effort: 5, smartSubsample: true }) : picture.webp({ lossless: true, nearLossless: kind !== 'place', quality: kind === 'place' ? 100 : 40, effort: 4 })).toFile(file);
    bytes += statSync(file).size;
    told(`  ${name}-${kind}: ${(statSync(file).size / 1e6).toFixed(2)} MB`);
  }
  told(`${name}: ${(bytes / 1e6).toFixed(1)} MB`);
}

const steps: Record<string, () => Promise<void>> = {
  async city() {
    const [all, ways] = [await housesOf(), await streetsOf()];
    told(`${all.length} houses, ${ways.length} streets`);
    const coarse = await townOn(COARSE, all, ways, null);
    const fine = await townOn(FINE, all, ways, coarse);
    const far = waysOf(coarse, ways);
    told('the way of the light through the streets');
    for (const view of [AHEAD, AROUND]) {
      const towns = [fine, coarse];
      const pictures = cast(view, towns, all, far);
      told(`${view.name}: every line of sight followed`);
      const lamps = lampsSeen(lampsOf(ways), towns);
      told(`  ${mirrorLamps(view, pictures, lamps, towns)} lamps in the water`);
      if (view === AHEAD) writeLights(view, pictures, lamps, towns, ways, far);
      goOn(view, pictures);
      await save(view.name, view, pictures);
    }
  },
  stars,
  look,
};

/** Midnight in Rio between the years 2026 and 2027, in the time of Greenwich and in the calendar that `julianDay` counts in, which is 13 days behind ours. */
const MIDNIGHT = { year: 2026, month: 12, day: 19, hour: 3, lat: -22.952, lon: -43.2105 } as const;
const CATALOGUE = 'http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz';

/** The stars that one still sees over a city: degrees right of straight ahead and over the horizon, magnitude, colour. */
async function stars(): Promise<void> {
  const known = join(ROOT, '.cache', 'city', 'stars', 'bsc5.dat.gz');
  const file = existsSync(known) ? known : join(CACHE, 'bsc5.dat.gz');
  if (!existsSync(file)) {
    const answer = await fetch(CATALOGUE);
    if (!answer.ok) throw new Error(`${CATALOGUE}: ${answer.status}`);
    writeFileSync(file, Buffer.from(await answer.arrayBuffer()));
  }
  const day = julianDay(MIDNIGHT.year, MIDNIGHT.month, MIDNIGHT.day, MIDNIGHT.hour);
  const sky = nightSky({ lat: MIDNIGHT.lat, lon: MIDNIGHT.lon, day });
  const up = readStars(gunzipSync(readFileSync(file)).toString('latin1'))
    .filter((s) => s.mag <= 5.4)
    .map((s) => ({ s, at: sky.stands(s.ra, s.dec) }))
    .filter(({ at }) => at[1] > -1)
    .sort((a, b) => a.s.mag - b.s.mag);
  const round = (v: number, k: number): number => Math.round(v * k) / k;
  writeFileSync(join(LEVEL, 'stars.json'), `${JSON.stringify({ stars: up.flatMap(({ s, at }) => [round(sideOf(at[0]), 100), round(at[1], 100), s.mag, round(s.bv, 100)]) })}\n`);
  told(`${up.length} stars on day ${day}; ahead: ${up.filter(({ at }) => Math.abs(sideOf(at[0])) < 45 && at[1] < 24).slice(0, 12).map(({ s, at }) => `${s.name} ${s.mag} ${sideOf(at[0]).toFixed(0)}/${at[1].toFixed(0)}`).join(', ')}`);
}

/** A quick view of the city out of its pictures: at night, with the first sun, and by day. */
async function look(): Promise<void> {
  const out = join(ROOT, 'test-results/rio');
  mkdirSync(out, { recursive: true });
  const { wide, high } = FRONT;
  const read = async (kind: string): Promise<Uint8Array> => new Uint8Array(await sharp(join(LEVEL, 'textures', `city-${kind}.webp`)).removeAlpha().raw().toBuffer());
  const [paint, shape, light, night, place] = (await Promise.all(NAMES.map(read))) as [Uint8Array, Uint8Array, Uint8Array, Uint8Array, Uint8Array];
  const states = {
    night: { sun: -20, sky: [0.02, 0.032, 0.075], key: [0, 0, 0], lamps: 1, haze: [0.022, 0.03, 0.075], thin: 45_000, top: [0.004, 0.008, 0.03] },
    dawn: { sun: 3.5, sky: [0.26, 0.31, 0.55], key: [4.6, 2.1, 0.75], lamps: 0.3, haze: [0.72, 0.42, 0.4], thin: 30_000, top: [0.16, 0.2, 0.46] },
    day: { sun: 20, sky: [0.5, 0.72, 1.1], key: [4.6, 3.7, 2.6], lamps: 0, haze: [0.42, 0.62, 0.86], thin: 34_000, top: [0.05, 0.19, 0.55] },
  } as const;
  for (const [name, h] of Object.entries(states)) {
    const rgb = new Uint8Array(wide * high * 3);
    for (let k = 0; k < wide * high; k++) {
      const seen = light[k * 3 + 2]! / 255;
      const deep = (place[k * 3]! * 256 + place[k * 3 + 1]!) / 65535;
      const far = metresOf(deep, REACH);
      const wet = Math.max(0, shape[k * 3 + 1]! / 255 - 0.8) / 0.2;
      const up = Math.min(1, shape[k * 3 + 1]! / 255 / 0.8);
      const stand = STANDS[0] + (light[k * 3]! / 255) * (STANDS[1] - STANDS[0]);
      const wide2 = (light[k * 3 + 1]! / 255 / 2) * (STANDS[1] - STANDS[0]) * 2 + 0.4;
      const t = Math.min(1, Math.max(0, (h.sun - stand + wide2) / (2 * wide2)));
      const reached = t * t * (3 - 2 * t);
      const direct = ((shape[k * 3]! / 255) * Math.cos(h.sun * RAD) + up * Math.max(0, Math.sin(h.sun * RAD))) * reached;
      const open = shape[k * 3 + 2]! / 255;
      const [gold, glass, white] = [(night[k * 3]! / 255) ** 2 * BRIGHT, night[k * 3 + 1]! / 255, (night[k * 3 + 2]! / 255) ** 2 * BRIGHT];
      const haze = 1 - Math.exp(-far / h.thin);
      const v = 1 - (Math.floor(k / wide) + 0.5) / high;
      const rise = FRONT.from + v * (FRONT.to - FRONT.from);
      for (let c = 0; c < 3; c++) {
        const albedo = LIGHT_OF[paint[k * 3 + c]!]!;
        let l = albedo * (h.key[c]! * direct + h.sky[c]! * open);
        l += albedo * h.lamps * 6 * (gold * [1.5, 0.78, 0.24][c]! + white * [1.25, 1.1, 0.88][c]!) * (1 - wet);
        l += glass * h.lamps * [1, 0.66, 0.3][c]!;
        const mirror = h.top[c]! * 0.45 + h.haze[c]! * 0.1 + h.lamps * 6 * (gold * [1.5, 0.78, 0.24][c]! + white * [1.25, 1.1, 0.88][c]!) * 0.16;
        l = l * (1 - wet) + (albedo * (h.key[c]! * reached * 0.4 + h.sky[c]!) + mirror) * wet;
        l = l * (1 - haze) + h.haze[c]! * haze;
        const air = h.top[c]! + (h.haze[c]! - h.top[c]!) * Math.exp(-Math.max(0, rise) * 5);
        l = l * seen + air * (1 - seen);
        rgb[k * 3 + c] = shownAs(l / (1 + l * 0.3));
      }
    }
    if (h.lamps > 0) {
      const lights = JSON.parse(readFileSync(join(LEVEL, 'lights.json'), 'utf8')) as { lamps: { count: number; data: string } };
      const data = Buffer.from(lights.lamps.data, 'base64');
      for (let i = 0; i < lights.lamps.count; i++) {
        const [x, y] = [(data.readUInt16LE(i * 8) / 65535) * wide, (1 - data.readUInt16LE(i * 8 + 2) / 65535) * high];
        const [power, white] = [data[i * 8 + 4]! / 255, data[i * 8 + 5]!];
        for (let b = -2; b <= 2; b++)
          for (let a = -2; a <= 2; a++) {
            const [px, py] = [Math.floor(x) + a, Math.floor(y) + b];
            if (px < 0 || py < 0 || px >= wide || py >= high) continue;
            const dot = Math.exp(-((px + 0.5 - x) ** 2 + (py + 0.5 - y) ** 2) / 1.1) * (0.5 + power) * h.lamps;
            for (let c = 0; c < 3; c++) rgb[(py * wide + px) * 3 + c] = Math.min(255, rgb[(py * wide + px) * 3 + c]! + dot * (white ? [255, 244, 220] : [255, 196, 104])[c]!);
          }
      }
    }
    await sharp(rgb, { raw: { width: wide, height: high, channels: 3 } }).resize(2560).jpeg({ quality: 90 }).toFile(join(out, `${name}.jpg`));
    await sharp(rgb, { raw: { width: wide, height: high, channels: 3 } }).extract({ left: 900, top: 330, width: 1600, height: 640 }).jpeg({ quality: 90 }).toFile(join(out, `${name}-close.jpg`));
  }
  told(`test-results/rio: ${Object.keys(states).join(', ')}`);
}

const wanted = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (wanted.length === 0 || wanted.some((s) => !(s in steps))) {
  console.error(`node scripts/build-rio.ts ${Object.keys(steps).join(' | ')}`);
  process.exit(1);
}
if (!existsSync(CACHE)) mkdirSync(CACHE, { recursive: true });
for (const step of wanted) await steps[step]!();
