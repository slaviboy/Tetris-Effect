/**
 * "Broken Skyline": a bombed city as it is seen from the level's eye, drawn once as pictures of numbers that the level lights
 * live, and the clouds of its bombs.
 *
 *     node scripts/build-skyline.ts ruins [--look <ruin>,…]   the buildings cut out of their scans; `--look` shows them
 *     node scripts/build-skyline.ts scene [--rough]            the city as Blender needs it
 *     node scripts/build-skyline.ts paint [--rough] [light…]   Blender works out the light on it, one light at a time (`--missing`: goes on where a run was broken off)
 *     node scripts/build-skyline.ts pack [--rough]             its results as the level's pictures
 *     node scripts/build-skyline.ts clouds                     the clouds (`fluid.ts great`, `other`) as the level's pictures
 *
 * The city is invented and has no name. Its buildings are scans of abandoned ones that stand in different countries, and
 * none of them is a place where people died. Run `scene paint pack` again whenever the level's `place.ts` moves the viewer
 * or a light.
 */
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { AIR, BOMBS, BURNS, CITY, DECKS as HEIGHTS, FIRES, GLOW, HIGH, MOST, REACH, type Sheet, SHEETS, SKY, SUNS, WET } from '../content/stages/broken-skyline/place.ts';
import { floats, halves, type Net, packed, rooted, runBlender, said, SceneFolder, type Stand } from './baked-view.ts';
import { CLOUDS, cloudsOf, type Frame } from './fluid.ts';
import { readScan, ROOT } from './scan.ts';
import { bled, chance, noise, rough } from './watch-shape.ts';

const CACHE = join(ROOT, '.cache', 'skyline');
const SCENE = join(CACHE, 'scene');
const LEVEL = join(ROOT, 'content/stages/broken-skyline');
const RAD = Math.PI / 180;

// ---------------------------------------------------------------- the ruins

/**
 * A building as it stands in its scan, and how it is cut out: `turn` is the direction of its long way (degrees from x
 * towards z), `middle` and `floor` its place, `metres` what a unit of the scan is long. In the city its front looks to the
 * viewer when it is not turned; `back`: the other side is its front.
 */
interface Ruin {
  readonly scan: string;
  readonly turn: number;
  readonly middle: readonly [x: number, z: number];
  readonly floor: number;
  readonly metres: number;
  readonly back?: boolean;
  /** What of the scan is the building: metres along it, over the floor and towards its front. */
  readonly keep: (along: number, high: number, front: number) => boolean;
  /** How high its walls are (metres), and how dark a wall is where it is a window. */
  readonly eaves: number;
  readonly panes?: number;
  /** Triangles larger than this (square metres) are no part of the scan: the walls and the floor somebody closed it with. */
  readonly largest?: number;
  /** Walls broken off above this height, unevenly (metres). */
  readonly broken?: (along: number, front: number) => number;
  readonly more?: Readonly<Record<string, unknown>>;
}

/** A broken edge: about `high` metres, and by how much and how quickly it goes up and down along the wall. */
const jagged = (high: number, by: number, every: number, seed: number) => (a: number, f: number): number => high + by * rough(a / every, f / every, 3, seed) * 2;
const fall = (from: number, to: number, a: number): number => {
  const t = Math.min(1, Math.max(0, (a - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

const FACTORY = { scan: 'polygraphenwerk', turn: -52, middle: [4.82, -4.79], floor: 1.75, metres: 1.68, back: true, eaves: 24, panes: 0.045 } as const;
const STORE = { scan: 'speicher-lindenau', turn: -34, middle: [-9.5, -4.8], floor: -6.75, metres: 1.6, eaves: 17.2, panes: 0.02 } as const;
const CLINIC = { scan: 'old-preventorium', turn: -68, middle: [-1.74, -4.92], floor: 0.4, metres: 2.1, eaves: 15, panes: 0.03 } as const;
const FRONT = { scan: 'tenement-front', turn: -2, middle: [7.12, -10.7], floor: -1.6, metres: 1.28, eaves: 17.5, panes: 0.085 } as const;
const HALL = { scan: 'factory-front', turn: 0, middle: [-4.3, -3.3], floor: 2.2, metres: 1, eaves: 24.5, panes: 0.018 } as const;
const PLANT = { scan: 'heating-plant', turn: 1, middle: [-0.96, 6.05], floor: 5, metres: 1.3, eaves: 22, panes: 0.05, more: { colourful: 0.25, tint: [0.2, 0.15, 0.11] } } as const;
const VILLA = { scan: 'destroyed-building', turn: -55, middle: [-1.1, -0.61], floor: -3.6, metres: 1.1, eaves: 9, panes: 0.006, more: { colourful: 0.3 } } as const;

export const RUINS: Readonly<Record<string, Ruin>> = {
  factory: { ...FACTORY, keep: (a, h, f) => Math.abs(a) < 23 && Math.abs(f) < 14.5 && h > 0.5 },
  store: { ...STORE, keep: (a, h, f) => Math.abs(a) < 19 && Math.abs(f) < 13 && h > 0.5 },
  clinic: { ...CLINIC, keep: (_, h) => h > 0.6 },
  front: { ...FRONT, keep: (a, h) => h > 0.2 && a > -33.2 && h < 20.5, broken: (a, f) => 20.5 - 9 * fall(12, 40, a) + 5 * rough(a / 4, f, 3, 5) * fall(4, 20, a) },
  hall: { ...HALL, keep: (_, h) => h > 0.3 },
  plant: { ...PLANT, keep: (a, h, f) => Math.abs(a) < 30 && Math.abs(f) < 14 && h > 0.4 },
  house: { scan: 'forest-house-ruin', turn: -1, middle: [0.24, 0.33], floor: -5.7, metres: 1.05, eaves: 6, panes: 0.015, keep: (a, h, f) => Math.abs(a) < 16.5 && Math.abs(f) < 8 && h > 0.2 },
  villa: { ...VILLA, back: true, keep: (_, h) => h > 0.2 },
  // The same once more, burnt out from the roof down: another building for an eye that looks over hundreds of them.
  shell: { ...FACTORY, keep: (a, h, f) => Math.abs(a) < 23 && Math.abs(f) < 14.5 && h > 0.5, broken: jagged(15, 6, 7, 3) },
  cut: { ...STORE, keep: (a, h, f) => Math.abs(a) < 19 && Math.abs(f) < 13 && h > 0.5, broken: (a, f) => 15 - 7 * fall(-4, 10, a) + 5 * rough(a / 5, f / 5, 3, 9) },
  ward: { ...CLINIC, keep: (a, h) => h > 0.6 && a > -46 && a < 12, broken: (a, f) => 16 - 11 * fall(-8, 10, a) + 5 * rough(a / 5, f / 5, 3, 15) },
};
const THINGS: Readonly<Record<string, Ruin>> = {
  van: { scan: 'wrecked-van', turn: 0, middle: [0, 0], floor: 0.1, metres: 1, keep: () => true, eaves: 9, more: { colourful: 0.5, bright: 0.45 } },
  ...Object.fromEntries(([[-1.95, 1.1], [-0.55, 1.05], [1.75, 1.3]] as const).map(([from, long], k) => [`bits-${k + 1}`, { scan: 'rubble-corner', turn: 0, middle: [1.4, -3.1], floor: -1.47, metres: 1, keep: (a, _, f) => Math.hypot((a - from) / long, f / 0.8) * (1 + 0.45 * rough(a * 1.7, f * 1.7, 3, 21 + k)) < 1, largest: 0.0004, eaves: 9, more: { bright: 0.62, colourful: 0.8 } } satisfies Ruin])),
  suv: { scan: 'burnt-suv', turn: 45, middle: [-6.9, 4.7], floor: 0.95, metres: 0.207, keep: (a, h, f) => h > 0.09 && a > -3 && a < 2.4 && Math.abs(f) < 1.2, eaves: 9, more: { bright: 0.55, colourful: 0.4 } },
  car: { scan: 'burnt-car', turn: -89, middle: [0.09, -1.6], floor: 0.12, metres: 0.33, keep: (a, h, f) => h > 0.07 && a > -2.6 && a < 2.4 && Math.abs(f) < 1.15, eaves: 9, more: { bright: 0.6 } },
  roof: { scan: 'roof-rubble', turn: 0, middle: [0.2, 3.2], floor: 0.02, metres: 1, keep: (a, _, f) => Math.hypot(a / 2.5, f / 2.8) * (1 + 0.4 * rough(a * 0.7, f * 0.7, 3, 27)) < 1, eaves: 9, more: { colourful: 0.6, bright: 0.9 } },
  bricks: { scan: 'brick-debris', turn: 0, middle: [2, 0], floor: 0.1, metres: 0.5, keep: (a, h, f) => h > 0.1 && h < 2.2 && a + 0.2 * f < 2.1, eaves: 9 },
};

/** The pictures of a scan, no larger than the eye can tell from 40 metres away: 8192 points a side would fill the card. */
async function pictures(files: readonly string[], scan: string, used: ReadonlySet<number>): Promise<readonly string[]> {
  const folder = join(CACHE, 'pictures');
  mkdirSync(folder, { recursive: true });
  return Promise.all(files.map(async (file, k) => {
    const to = join(folder, `${scan}-${k}.jpg`);
    if (used.has(k) && !existsSync(to)) await sharp(file, { limitInputPixels: false }).resize(4096, 4096, { fit: 'inside', withoutEnlargement: true }).removeAlpha().jpeg({ quality: 93 }).toFile(to);
    return to;
  }));
}

/** A building in metres: its front looks to the viewer (-y), its floor lies at 0. */
async function ruinNet(r: Ruin): Promise<Net> {
  const scan = readScan(r.scan);
  const { position: at, uv, index, picture } = scan.soup;
  const [c, s, way] = [Math.cos(r.turn * RAD), Math.sin(r.turn * RAD), r.back ? -1 : 1];
  const place = new Float32Array(at.length);
  for (let i = 0; i < at.length; i += 3) {
    const [x, z] = [at[i]! - r.middle[0], at[i + 2]! - r.middle[1]];
    place.set([(x * c + z * s) * r.metres * way, (x * s - z * c) * r.metres * way, (at[i + 1]! - r.floor) * r.metres], i);
  }
  const fresh = new Map<number, number>();
  const [own, which]: [number[], number[]] = [[], []];
  for (let t = 0; t < picture.length; t++) {
    const corners = [index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!];
    const [x, y, h] = [0, 1, 2].map((k) => (place[corners[0]! * 3 + k]! + place[corners[1]! * 3 + k]! + place[corners[2]! * 3 + k]!) / 3) as [number, number, number];
    if (!r.keep(x, h, -y) || (r.broken && h > r.broken(x, -y))) continue;
    if (r.largest) {
      const [a, b] = [1, 2].map((n) => [0, 1, 2].map((k) => place[corners[n]! * 3 + k]! - place[corners[0]! * 3 + k]!)) as [number[], number[]];
      if (Math.hypot(a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!) / 2 > r.largest) continue;
    }
    for (const k of corners) {
      if (!fresh.has(k)) fresh.set(k, fresh.size);
      own.push(fresh.get(k)!);
    }
    which.push(picture[t]!);
  }
  const used = [...new Set(which)].filter((p) => p < scan.pictures.length).sort((a, b) => a - b);
  const files = await pictures(scan.pictures, r.scan, new Set(used));
  const out = { place: new Float32Array(fresh.size * 3), uv: new Float32Array(fresh.size * 2), over: new Float32Array(fresh.size) };
  for (const [from, k] of fresh) {
    out.place.set(place.subarray(from * 3, from * 3 + 3), k * 3);
    out.uv.set(uv.subarray(from * 2, from * 2 + 2), k * 2);
    out.over[k] = place[from * 3 + 2]!;
  }
  return { place: out.place, uv: out.uv, index: Uint32Array.from(own), pictures: used.map((p) => files[p]!), which: Uint32Array.from(which, (p) => Math.max(0, used.indexOf(p))), own: { over: out.over } };
}

/** Some nets as one. */
function together(nets: readonly Net[]): Net {
  const sum = (of: (n: Net) => number): number => nets.reduce((a, n) => a + of(n), 0);
  const files = [...new Set(nets.flatMap((n) => n.pictures ?? []))];
  const out = { place: new Float32Array(sum((n) => n.place.length)), uv: new Float32Array(sum((n) => n.uv!.length)), over: new Float32Array(sum((n) => n.place.length / 3)), index: new Uint32Array(sum((n) => n.index.length)), which: new Uint32Array(sum((n) => n.which!.length)) };
  let [p, i] = [0, 0];
  for (const n of nets) {
    out.place.set(n.place, p * 3);
    out.uv.set(n.uv!, p * 2);
    out.over.set(n.own!.over!, p);
    out.index.set(n.index.map((k) => k + p), i * 3);
    out.which.set(n.which!.map((k) => files.indexOf(n.pictures![k]!)), i);
    p += n.place.length / 3;
    i += n.index.length / 3;
  }
  return { place: out.place, uv: out.uv, index: out.index, which: out.which, pictures: files, own: { over: out.over } };
}
function moved(n: Net, x: number, y: number, turn: number): Net {
  const [c, s] = [Math.cos(turn * RAD), Math.sin(turn * RAD)];
  const place = new Float32Array(n.place.length);
  for (let k = 0; k < place.length; k += 3) place.set([n.place[k]! * c - n.place[k + 1]! * s + x, n.place[k]! * s + n.place[k + 1]! * c + y, n.place[k + 2]!], k);
  return { ...n, place };
}

/** A whole block of a city as fire leaves it: four fronts round a yard, each broken off in its own way. */
async function block(wide: number, deep: number, high: number, seed: number): Promise<Net> {
  const wall = async (from: number, long: number, k: number): Promise<Net> =>
    moved(await ruinNet({ ...FRONT, keep: (a, h) => h > 0.2 && a > from && a < from + long && h < 20.5, broken: (a, f) => high + 11 * rough(a / 9, f / 9 + k * 7, 4, seed + k) + 3 * noise(a / 2.1, k, seed) }), -from - long / 2, 0, 0);
  const west = -33;
  return together([
    moved(await wall(west, wide, 1), 0, -deep / 2, 0),
    moved(await wall(west + 74 - wide, wide, 2), 0, deep / 2, 180),
    moved(await wall(west + 10, deep, 3), -wide / 2, 0, -90),
    moved(await wall(west + 30, deep, 4), wide / 2, 0, 90),
  ]);
}
/** A factory hall: a front with windows as high as a house, and the same at its other end. */
async function halls(): Promise<Net> {
  const wall = async (seed: number, high: number): Promise<Net> => ruinNet({ ...HALL, keep: (a, h) => h > 0.3 && a > -40, broken: (a, f) => high + 9 * rough(a / 8, f, 3, seed) });
  return together([await ruinNet({ ...HALL, keep: (a, h) => h > 0.3 && a > -40 }), moved(await wall(31, 21), 4, 46, 180)]);
}

/** Every building of the city as Blender takes it: one shape each, however often it stands there. */
async function ruins(out: SceneFolder, names: readonly string[]): Promise<void> {
  for (const name of names) {
    const r = RUINS[name] ?? THINGS[name];
    const made = name === 'block' ? await block(70, 40, 15, 3) : name === 'yard' ? await block(52, 44, 11, 23) : name === 'halls' ? await halls() : await ruinNet(r!);
    const of = r ?? (name === 'halls' ? HALL : FRONT);
    out.net(name, THINGS[name] ? 'stuff' : 'ruin', made, { of: name, joined: 40, eaves: of.eaves, ...(of.panes ? { panes: of.panes } : {}), ...(r?.more ?? {}) });
  }
  said('ruins');
}
const BUILT = [...Object.keys(RUINS).filter((n) => n !== 'hall'), 'block', 'yard', 'halls'];

// ---------------------------------------------------------------- the city

/** The square below the viewer, and the boulevard that leads away from it: metres from its middle line, and how far along. */
const BOULEVARD = { side: 2.5, wide: 17 } as const;
function along(x: number, y: number): { readonly off: number; readonly far: number } {
  const [s, c] = [Math.sin(BOULEVARD.side * RAD), Math.cos(BOULEVARD.side * RAD)];
  return { off: x * c - y * s, far: x * s + y * c };
}
/** 1 on a street, 0 in the rubble beside it. */
function even(x: number, y: number): number {
  return paved(x, y) * (1 - crater(x, y).torn);
}
function paved(x: number, y: number): number {
  const { off, far } = along(x, y);
  const edge = 2.2 * rough(x / 11, y / 11, 3, 41);
  const road = 1 - fall(BOULEVARD.wide - 3, BOULEVARD.wide + 1.5, Math.abs(off) + edge);
  const square = 1 - fall(0.88, 1.06, Math.hypot(x / 47, (y - 62) / 32) + edge / 40);
  const cross = far > 120 ? 1 - fall(6.5, 9.5, Math.abs(((far + 20) % 92) - 46) + edge) : 0;
  return Math.max(road, square, far < 900 ? cross : 0);
}

/** Where bombs fell into the streets: metres to the right and ahead, and how wide. Rain fills them. */
const CRATERS = [[-25, 67, 7.5], [28.5, 65, 6.2], [-7, 127, 5], [13.5, 163, 6.5], [-31, 150, 6], [3, 233, 7]] as const;
/** How far under the streets the rain stands in them when it has rained long enough (metres), and how deep the water is then. */
const WATER = { under: 0.35, deep: 1.15 } as const;
/** How deep it goes down at a place (metres; less than nothing on the rim), where the road is torn up, and how deep the water stands there (1: where it is deepest). */
function crater(x: number, y: number): { readonly down: number; readonly torn: number; readonly water: number } {
  for (const [cx, cy, wide] of CRATERS) {
    const t = (Math.hypot(x - cx, y - cy) / wide) * (1 + 0.16 * rough(x / 3.1, y / 3.1, 3, 45));
    if (t >= 1.7) continue;
    const down = (WATER.under + WATER.deep) * (1 - fall(0.5, 1, t)) - 0.75 * Math.exp(-(((t - 1.1) / 0.2) ** 2));
    return { down, torn: 1 - fall(1.12, 1.55, t), water: t < 1 ? Math.min(1, Math.max(0, (down - WATER.under) / WATER.deep)) : 0 };
  }
  return { down: 0, torn: 0, water: 0 };
}

interface Grey {
  readonly wide: number;
  readonly high: number;
  readonly v: Uint8Array;
}
async function heights(name: string): Promise<Grey> {
  const { data, info } = await sharp(join(ROOT, `assets/external/polyhaven/${name}/${name}_displacement_2k.jpg`)).greyscale().raw().toBuffer({ resolveWithObject: true });
  return { wide: info.width, high: info.height, v: new Uint8Array(data.buffer, data.byteOffset, data.length) };
}
/** A tile laid again and again, `size` metres wide: 0..1. */
function tile(g: Grey, x: number, y: number, size: number): number {
  const [a, b] = [x / size - Math.floor(x / size), y / size - Math.floor(y / size)];
  return g.v[Math.floor(b * g.high) * g.wide + Math.floor(a * g.wide)]! / 255;
}

/** How high the ground lies over the streets: rubble, heaped up where houses stood. */
function heaped(x: number, y: number, flat: number): number {
  const far = Math.hypot(x, y);
  const lie = Math.max(0, rough(x / 13, y / 13, 3, 51) + 0.34) * 2.4 + Math.max(0, rough(x / 41, y / 41, 2, 53)) * 3.5;
  const broken = 0.42 * Math.max(0, rough(x / 2.3, y / 2.3, 4, 55) + 0.25);
  return (1 - flat) * (0.35 + lie * (far < 110 ? 0.42 : 1) + broken) + flat * 0.05 * rough(x / 3, y / 3, 2, 57);
}
/** How high the ground is: what lies on it lies here. */
const lies = (x: number, y: number): number => -HIGH + heaped(x, y, even(x, y)) * (1 - crater(x, y).torn) - crater(x, y).down;
/** Where rain stays: in hollows of the streets with ragged edges, and in strips along their kerbs; about a third of a street. */
function pooled(x: number, y: number, flat: number): number {
  return fall(0.03, 0.1, hollow(x, y)) * fall(0.62, 0.95, flat);
}
/** The water in the craters, level and still: only what it mirrors is drawn. */
function water(): Net {
  const [place, index]: [number[], number[]] = [[], []];
  const around = 48;
  for (const [cx, cy, wide] of CRATERS) {
    const first = place.length / 3;
    place.push(cx, cy, -HIGH - WATER.under);
    for (let k = 0; k < around; k++) {
      const a = (k / around) * 2 * Math.PI;
      place.push(cx + Math.cos(a) * wide * 1.02, cy + Math.sin(a) * wide * 1.02, -HIGH - WATER.under);
      index.push(first, first + 1 + k, first + 1 + ((k + 1) % around));
    }
  }
  return { place: Float32Array.from(place), index: Uint32Array.from(index) };
}
/** How low a place lies: where it is lowest rain gathers first. */
function hollow(x: number, y: number): number {
  const { off } = along(x, y);
  const kerb = 0.16 * Math.exp(-(((Math.abs(off) - BOULEVARD.wide + 4.5) / 2.2) ** 2));
  return rough(x / 6.5, y / 9, 4, 61) + 0.42 * rough(x / 1.9, y / 2.4, 4, 63) + 0.16 * rough(x / 0.55, y / 0.7, 2, 65) + kerb;
}

/** The ground as the eye sees it: lines of points to the side and into the distance, as many as the picture has. */
async function ground(): Promise<Net> {
  const [rubble, bricks] = [await heights('rubble'), await heights('brick_gravel')];
  const [columns, rows] = [2400, 820];
  const place = new Float32Array((columns + 1) * (rows + 1) * 3);
  const own = { even: new Float32Array(place.length / 3), wet: new Float32Array(place.length / 3), pit: new Float32Array(place.length / 3) };
  const [near, far] = [1 / 46, 1 / 4200];
  for (let j = 0; j <= rows; j++) {
    const y = 1 / (near + (far - near) * (j / rows));
    for (let i = 0; i <= columns; i++) {
      const x = y * (-1.12 + (2.24 * i) / columns);
      const k = j * (columns + 1) + i;
      const flat = even(x, y);
      const pit = crater(x, y);
      const pool = Math.max(pooled(x, y, flat), pit.water);
      const waste = noise(x / 9, y / 9, 71) > 0 ? tile(rubble, x, y, 4) * 0.5 : tile(bricks, x, y, 2.6) * 0.3;
      const rise = (heaped(x, y, flat) * (1 - pit.torn) + (1 - flat) * waste * (y < 400 ? 1 : 0)) * (1 - pool) - 0.03 * pool - pit.down;
      place.set([x, y, -HIGH + rise], k * 3);
      own.pit[k] = pit.water;
      own.even[k] = flat;
      own.wet[k] = pool;
    }
  }
  const index = new Uint32Array(columns * rows * 6);
  let o = 0;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < columns; i++) {
      const a = j * (columns + 1) + i;
      index.set([a, a + 1, a + columns + 2, a, a + columns + 2, a + columns + 1], o);
      o += 6;
    }
  return { place, index, own };
}

/** A building that stands where I want it: metres to the right and ahead, turned (degrees, against the clock). */
type Set_ = readonly [ruin: string, x: number, y: number, turn: number, size?: number];
/** The ones the eye knows by heart after a while, near and not so near. */
const STANDING: readonly Set_[] = [
  ['factory', -53, 97, 17],
  ['store', 54, 93, -103],
  ['front', -52, 176, 62],
  ['halls', 74, 178, -14],
  ['clinic', -118, 262, 24],
  ['plant', 148, 262, -24],
  ['villa', -98, 128, 38],
  ['villa', 101, 128, -152],
  ['house', 30, 152, -78],
  ['house', -24, 131, 86],
  ['yard', -96, 190, 16],
  ['block', 146, 190, -12],
];
const GROUND: Readonly<Record<string, readonly [wide: number, deep: number]>> = {
  factory: [46, 29], store: [38, 26], front: [75, 8], halls: [84, 54], clinic: [92, 36], plant: [62, 30], villa: [32, 20], house: [32, 16], yard: [54, 46], block: [72, 42], shell: [46, 29], cut: [38, 26], ward: [60, 36],
};

/** The rest of the city: blocks along its streets, one ruin or two to each, thinner and broken lower the closer the bombs came. */
function city(): { readonly ruins: Record<string, Stand[]>; readonly spots: readonly (readonly [x: number, y: number, wide: number])[] } {
  const out: Record<string, Stand[]> = {};
  const spots: [number, number, number][] = [];
  const put = (name: string, x: number, y: number, turn: number, size = 1): void => {
    (out[name] ??= []).push([x, y, -HIGH - 0.3, turn * RAD, size]);
    spots.push([x, y, Math.max(...GROUND[name]!) * 0.5 * size]);
  };
  for (const [name, x, y, turn, size] of STANDING) put(name, x, y, turn, size);
  const own = [...spots];
  const KINDS = ['block', 'yard', 'shell', 'cut', 'ward', 'block', 'yard', 'clinic', 'halls', 'shell', 'villa', 'plant'] as const;
  const [cellX, cellY] = [84, 92];
  for (let j = 1; j < 42; j++)
    for (let i = -34; i < 34; i++) {
      // The grid of the streets is turned a little against the eye.
      const far = j * cellY - 20 + 10;
      const off = (i + 0.5) * cellX + (i >= 0 ? 6 : -6);
      const [s, c] = [Math.sin(BOULEVARD.side * RAD), Math.cos(BOULEVARD.side * RAD)];
      const [x, y] = [off * c + far * s, -off * s + far * c];
      if (y < 120 || Math.abs(x) > y * 1.1 + 60 || chance(i, j, 91) > 0.93) continue;
      const kind = KINDS[Math.floor(chance(i, j, 92) * 11.999)]!;
      const size = 0.86 + 0.3 * chance(i, j, 93);
      const turn = -BOULEVARD.side + 90 * Math.floor(chance(i, j, 94) * 4) * (kind === 'block' || kind === 'yard' ? 2 : 1) + 7 * (chance(i, j, 95) - 0.5);
      const reach = Math.max(...GROUND[kind]!) * 0.5 * size;
      if (own.some(([a, b, r]) => Math.hypot(a - x, b - y) < (r + reach) * 0.78)) continue;
      put(kind, x + 8 * (chance(i, j, 96) - 0.5), y + 8 * (chance(i, j, 97) - 0.5), turn, size);
    }
  return { ruins: out, spots };
}

/** Towers of the skyline: degrees to the right, how far away, how high, which of them, how far they lean. None before a bomb, the sun or behind the board. */
const TOWERS: readonly (readonly [side: number, far: number, tall: number, kind: number, lean?: number])[] = [
  [-41.5, 900, 150, 3, 0.05], [-38, 1450, 230, 5], [-35.2, 1250, 170, 1, -0.07], [-20.2, 1700, 215, 6], [-17.6, 1180, 165, 2, 0.06], [-14.9, 2100, 250, 4], [-11.6, 1500, 150, 1, -0.05],
  [-5.5, 2300, 200, 5], [1.5, 2600, 230, 3], [6.5, 1900, 160, 6], [12.4, 1600, 200, 4, 0.04], [15.2, 1150, 140, 1], [18, 2200, 235, 5, -0.05], [34.5, 1700, 215, 4], [37.2, 1350, 190, 2, 0.06], [39.6, 980, 150, 6], [42.5, 1600, 220, 3],
];
/** What the blast left of houses ten floors high, nearer than those: the same, and which of the five skeletons. */
const SKELETONS: readonly (readonly [side: number, far: number, tall: number, kind: number])[] = [
  [-41, 330, 34, 5], [-37, 470, 46, 9], [-33, 390, 36, 6], [-22.2, 560, 46, 7], [-19.6, 400, 31, 8], [-16, 690, 47, 5], [-11, 540, 30, 6],
  [-4, 760, 34, 8], [5, 700, 30, 7], [11.5, 590, 33, 9], [14.8, 440, 34, 7], [18.2, 640, 47, 6], [33.5, 480, 42, 5], [37, 350, 37, 7], [41, 420, 44, 9],
];

async function scene(): Promise<void> {
  const out = new SceneFolder(SCENE);
  out.net('street', 'street', await ground());
  out.net('water', 'water', water());
  await ruins(out, BUILT);
  await ruins(out, Object.keys(THINGS));
  const { ruins: all, spots } = city();
  for (const [name, stands] of Object.entries(all)) out.grown(name, stands);

  const more: Record<string, Stand[]> = {};
  const put = (kind: string, x: number, y: number, tall: number, turn: number, deep = 0.15, lean: readonly [number, number] = [0, 0]): void => {
    (more[kind] ??= []).push([x, y, lies(x, y) - deep * tall, turn, tall, lean[0], lean[1]]);
  };
  /** A piece of a heap, or a car: it lies on the ground as the ground is, `deep` metres in it. */
  const lay = (kind: string, x: number, y: number, size: number, turn: number, deep = 0.12, wide = 1.2): void => {
    const [gx, gy] = [(lies(x + wide, y) - lies(x - wide, y)) / (2 * wide), (lies(x, y + wide) - lies(x, y - wide)) / (2 * wide)];
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    (more[kind] ??= []).push([x, y, lies(x, y) - deep * size, turn, size, Math.atan(gy * c - gx * s), -Math.atan(gx * c + gy * s)]);
  };
  const any = (k: number, seed: number): string => { const v = chance(k, 3, seed); return v < 0.34 ? 'bits-1' : v < 0.64 ? 'bits-2' : v < 0.88 ? 'bits-3' : 'roof'; };
  for (const [side, far, tall, kind, lean = 0] of TOWERS) put(`tower-${kind}`, Math.sin(side * RAD) * far, Math.cos(side * RAD) * far, tall, side * 1.7, 0.01, [0, lean]);
  for (const [side, far, tall, kind] of SKELETONS) put(`frames-${kind}`, Math.sin(side * RAD) * far, Math.cos(side * RAD) * far, tall, side * 2.3, 0.04);
  // Floors and roofs that came down, between the walls that still stand and where others stood.
  for (const [k, [x, y, wide]] of spots.entries()) {
    if (y < 120) continue;
    const many = y < 420 ? 3 : 1;
    for (let n = 0; n < many; n++) {
      const [a, r] = [6.28 * chance(k, n, 101), wide * (0.25 + 0.95 * chance(k, n, 102))];
      const [px, py] = [x + Math.cos(a) * r, y + Math.sin(a) * r];
      if (even(px, py) > 0.4) continue;
      put(`frames-${5 + Math.floor(chance(k, n, 103) * 4.999)}`, px, py, 6 + 9 * chance(k, n, 104), 6.28 * chance(k, n, 105), 0.12);
    }
  }
  // Broken stone over all the waste ground: near by brick by brick, thick in some places and thin in others; farther away in larger pieces, and some of it on the road.
  for (const [many, from, to, seed, least, most] of [[5200, 50, 150, 131, 0.55, 1.5], [3000, 140, 330, 133, 1.3, 2.7], [1500, 320, 700, 137, 2.5, 5]] as const)
    for (let k = 0; k < many; k++) {
      const y = 1 / (1 / from + (1 / to - 1 / from) * chance(k, 1, seed) ** 1.15);
      const x = y * (-1.08 + 2.16 * chance(k, 2, seed));
      const [flat, pit] = [paved(x, y), crater(x, y)];
      if (pit.water > 0) continue;
      const thick = 0.62 + 0.9 * rough(x / 14, y / 14, 3, 139) + 0.5 * pit.torn;
      if (chance(k, 7, seed) > (flat > 0.5 && pit.torn < 0.3 ? 0.055 + 0.05 * Math.max(0, thick - 0.6) : thick)) continue;
      const [kind, size] = [any(k, seed), least + (most - least) * chance(k, 4, seed) ** 2];
      lay(kind, x, y, (kind === 'roof' ? 0.42 : 1) * size * (flat > 0.5 ? 0.75 : 1), 6.28 * chance(k, 5, seed), kind === 'roof' ? 0.12 : 0.015, size);
    }
  // Heaps of brick along the fronts, near the eye one by one; cars as they were left, never with their back to the eye, where the scan has a number plate.
  for (const [name, x, y, turn, size = 1] of [
    ['bricks', -40, 82, 0.3, 0.9], ['bricks', -34.5, 80.5, -0.35, 0.8], ['bricks', -25.5, 86.5, -0.4, 0.85], ['bricks', -29, 90, 0.2, 0.95], ['bricks', -64, 79.5, 0.1, 0.95], ['bricks', -57, 76, -0.4, 0.7], ['bricks', -24, 101, 0.45, 1], ['bricks', -28, 107, -0.3, 1.1], ['bricks', -27, 118, -0.2, 1.15],
    ['bricks', 24.5, 93, -0.1, 0.8], ['bricks', 29, 88.5, 0.4, 0.75], ['bricks', 39, 79, 0.2, 0.85], ['bricks', 44, 75.5, -0.3, 0.65], ['bricks', 63, 73, -0.3, 0.9], ['bricks', 70, 77, 0.3, 1], ['bricks', 27, 108, 0.3, 1], ['bricks', 31, 116, -0.4, 1.1], ['bricks', 33, 127, -0.35, 1.2],
    ['bricks', -77, 110, 0, 1.3], ['bricks', 80, 100, 0.2, 1.3], ['bricks', -19, 139, 0.2, 1.2], ['bricks', 22, 151, 0.1, 1.3], ['bricks', -52, 73, 0.35, 0.6], ['bricks', 55, 68, 0.1, 0.6],
    ['car', -21.5, 79, 0.35], ['suv', -17.5, 91, 2.9], ['car', -37, 73.5, 5.5], ['suv', 20, 80, 3.5], ['van', 16.5, 72.5, 1.9], ['car', 34, 82, 0.3], ['car', -13, 108, 1.2], ['suv', 14.5, 104, 5.4], ['car', 18, 118, 2.6],
    ['van', -14.5, 131, 4.6], ['car', -11, 146, 0.4], ['suv', 19.5, 139, 0.2], ['car', -9, 176, 2], ['car', 15, 177, 5], ['suv', 22, 205, 6], ['car', -8, 214, 3.9], ['car', -49, 75.5, 2.9], ['car', 48, 75, 0.9], ['suv', -44, 68, 0.15],
  ] as const) lay(name, x, y, size, turn, name === 'bricks' ? 0.1 : 0.04);
  // What is left of the trees and lamps along the boulevard.
  for (const [kind, x, y, tall, turn, lean] of [
    ['tree-1', -15.5, 96, 11, 0.3, 0.04], ['tree-2', -15, 118, 9, 2.1, -0.07], ['tree-3', 21, 97, 12, 4, 0.06], ['tree-1', 23, 138, 10.5, 1.2, 0.1], ['tree-2', -13, 156, 9, 5, 0.05], ['tree-3', 25, 172, 12, 3.3, -0.05], ['tree-1', -67, 80, 10, 2.8, 0.02], ['tree-2', 69, 74, 9, 0.9, -0.04],
    ['lamp', -13, 75, 8.5, 1.5, 0.22], ['lamp', 17, 80.5, 8.5, 4.7, -0.12], ['lamp', -12, 108, 8.5, 1.5, -0.42], ['lamp', 19, 112, 8.5, 4.7, 0.3], ['lamp', -10, 142, 8.5, 1.5, 0.1], ['lamp', 21, 146, 8.5, 4.7, 0.55],
  ] as const) put(kind, x, y, tall, turn, 0.02, [lean, lean * 0.6]);
  for (const [kind, stands] of Object.entries(more)) out.grown(kind, stands);

  const flames = (side: 'left' | 'right'): number[][] => FIRES[side].map(({ at, size }) => [at[0], at[1], at[2] + 1.4 * size]);
  out.save({ left: flames('left'), right: flames('right'), high: HIGH });
  said(`written: ${spots.length} buildings`);
}

// ---------------------------------------------------------------- the light on it

const strengths = (side: 'left' | 'right'): number[] => FIRES[side].map(({ size }) => size ** 2.4);
/** The open sky and where it glows, the sun in its smoke twice, what burns on either side, and the bombs on either side at three heights. */
const LIGHTS = {
  sky: { kind: 'sky', rays: 128 },
  glow: { kind: 'glow', side: GLOW, narrow: 3, strength: 4, rays: 96 },
  sun1: { kind: 'far', side: SUNS[0].side, up: SUNS[0].up, wide: 2, rays: 64 },
  sun2: { kind: 'far', side: SUNS[1].side, up: SUNS[1].up, wide: 2.5, rays: 64 },
  fires1: { kind: 'left', size: 1.2, reach: 7, strong: strengths('left'), rays: 192 },
  fires2: { kind: 'right', size: 1.2, reach: 7, strong: strengths('right'), rays: 192 },
  ...Object.fromEntries((['left', 'right'] as const).flatMap((side) => BOMBS.heights.map(({ up, wide }, k) => [`${side}${k + 1}`, { kind: 'far', side: BOMBS[side].side, up, wide, rays: 64 }]))),
} as Readonly<Record<string, { readonly kind: string; readonly rays: number }>>;

/** The air over the city: how thick the dust in it is, how much of the light goes on nearly the way it came, and between which corners it lies. */
const MIST = { thick: 0.0011, forward: 0.6, box: [[-1100, 24, -HIGH - 2], [1100, 1300, 46]] } as const;
/** The three pictures: the city, what its streets mirror when they are wet, and the light that hangs in the air over them. */
const views = (small: boolean) => {
  const by = small ? 4 : 1;
  return {
    city: { ...CITY, wide: CITY.wide / by, high: Math.round(CITY.high / by), least: 0.02, lights: Object.keys(LIGHTS), rays: small ? 0.25 : 1 },
    wet: { ...WET, wide: WET.wide / (small ? 2 : 1), high: Math.round(WET.high / (small ? 2 : 1)), glossy: 2, mirrored: true, lights: ['sky', 'glow', 'sun1', 'sun2', 'fires1', 'fires2', 'left2', 'right2'], rays: small ? 0.5 : 3 },
    air: { ...AIR, wide: AIR.wide / (small ? 2 : 1), high: Math.round(AIR.high / (small ? 2 : 1)), mist: MIST, lights: ['sun1', 'sun2', 'fires1', 'fires2', 'left1', 'left3', 'right1', 'right3'], rays: small ? 0.5 : 3 },
  } as const;
};
type View = keyof ReturnType<typeof views>;
const folderOf = (view: View, small: boolean): string => join(CACHE, small ? `rough-${view}` : view);

/** Whether a picture is newer than what it shows: what was drawn before a run was broken off need not be drawn again (`--missing`). */
const fresh = (file: string, than: string): boolean => process.argv.includes('--missing') && existsSync(file) && statSync(file).mtimeMs > statSync(than).mtimeMs;

function paint(small: boolean, only: readonly string[]): void {
  if (!existsSync(join(SCENE, 'plants.blend')) || only.includes('plants')) runBlender('bake_skyline.py', 'plants', SCENE);
  const all = views(small);
  const which = (Object.keys(all) as View[]).filter((v) => only.includes(v));
  for (const view of which.length ? which : (Object.keys(all) as View[])) {
    const out = folderOf(view, small);
    mkdirSync(out, { recursive: true });
    const { lights, rays, ...told } = all[view];
    const wanted = lights.filter((l) => !only.some((o) => o in LIGHTS) || only.includes(l) || (view === 'city' && l === 'sky')).filter((l) => !fresh(join(out, `${l}.f16`), join(SCENE, 'scene.json')));
    if (!wanted.length) continue;
    // Water mirrors nothing so sharply that it would need the large pictures of the walls: that saves two gigabytes of memory.
    const job = { name: view, shape: 'flat', ...told, out, pictures: view === 'wet' ? 1024 : 2048, lights: wanted.map((name) => ({ name, ...LIGHTS[name]!, rays: Math.max(8, Math.round(LIGHTS[name]!.rays * rays)) })) };
    writeFileSync(join(out, 'job.json'), JSON.stringify(job));
    runBlender('bake_skyline.py', 'view', SCENE, join(out, 'job.json'));
  }
}

// ---------------------------------------------------------------- the clouds over it

/**
 * Two decks of cloud as real clouds, in hundreds of metres: how high they hang, how thick they are, how large their heaps
 * are, how much of the sky they leave free (about a half: broken), how dense and how far they reach. The high one lies
 * behind the bombs, the low one comes with the rain and in front of them.
 */
const DECKS = {
  high: { low: HEIGHTS.high / 100, thick: 22, size: 34, free: 0.475, dense: 0.6, near: 90, far: 1400, drawn: 1, rough: 0.58 },
  storm: { low: HEIGHTS.storm / 100, thick: 13, size: 10, free: 0.395, dense: 0.62, near: 18, far: 700, drawn: 1.5, rough: 0.64 },
} as const;
const spotAt = (side: number, far: number, up: number): number[] => [Math.sin(side * RAD) * far, Math.cos(side * RAD) * far, up];
/** Lightning runs for miles through a cloud, and not straight: the places it shines from, strongest in the middle. */
const stroke = (side: number, far: number, up: number, seed: number): { readonly at: number[][]; readonly strong: number[] } => {
  const [x, y, z] = spotAt(side, far, up) as [number, number, number];
  const at = Array.from({ length: 9 }, (_, k) => [x + (k - 4) * 4.2 + 5 * (chance(k, seed, 1) - 0.5), y + (k - 4) * 3 * (chance(seed, 4, 9) - 0.5) + 7 * (chance(k, seed, 2) - 0.5), z + 3.4 * (chance(k, seed, 3) - 0.5)]);
  return { at, strong: at.map((_, k) => (0.45 * (0.4 + 1.2 * chance(k, seed, 4))) / (1 + 0.12 * (k - 4) ** 2)) };
};
/** What lights them: the bombs, the sun over them and from under the horizon, the sky from above, the fires from below, and in the low ones lightning inside them. */
const deckLights = (name: keyof typeof DECKS) => {
  const inside = DECKS[name].low + DECKS[name].thick * 0.42;
  const bolts = {
    bolt1: { kind: 'points', ...stroke(-33, 66, inside, 3), size: 1.4, reach: 14, rays: 256 },
    bolt2: { kind: 'points', ...stroke(32, 60, inside, 5), size: 1.4, reach: 14, rays: 256 },
    bolt3: { kind: 'points', ...stroke(-14, 105, inside, 8), size: 1.8, reach: 20, rays: 256 },
  };
  return {
    left: { kind: 'points', at: [spotAt(BOMBS.left.side, BOMBS.left.far / 100, 22)], size: 4, reach: 60, rays: 256 },
    right: { kind: 'points', at: [spotAt(BOMBS.right.side, BOMBS.right.far / 100, 20)], size: 4, reach: 60, rays: 256 },
    sun: { kind: 'far', side: SUNS[0].side, up: SUNS[0].up, wide: 1.5, rays: 256 },
    dusk: { kind: 'far', side: SUNS[1].side, up: -1.3, wide: 2, rays: 256 },
    above: { kind: 'above', rays: 192 },
    below: { kind: 'below', rays: 192 },
    ...(name === 'storm' ? bolts : {}),
  } as Readonly<Record<string, { readonly kind: string; readonly rays: number }>>;
};

function clouds(small: boolean, only: readonly string[]): void {
  for (const name of Object.keys(DECKS) as (keyof typeof DECKS)[]) {
    if (only.some((o) => o in DECKS) && !only.includes(name)) continue;
    const out = join(CACHE, small ? `rough-deck-${name}` : `deck-${name}`);
    mkdirSync(out, { recursive: true });
    const by = small ? 2 : 1;
    const lights = Object.entries(deckLights(name)).filter(([l]) => !only.some((o) => o in deckLights(name)) || only.includes(l)).filter(([l]) => !fresh(join(out, `${l}.f16`), join(SCENE, 'scene.json'))).map(([l, told]) => ({ name: l, ...told, rays: Math.round(told.rays / (small ? 4 : 2.6)) }));
    if (!lights.length) continue;
    writeFileSync(join(out, 'job.json'), JSON.stringify({ ...SKY, wide: SKY.wide / by, high: SKY.high / by, out, deck: DECKS[name], lights }));
    runBlender('bake_skyline.py', 'deck', join(out, 'job.json'));
  }
}

// ---------------------------------------------------------------- a look at it, before the level shows it

type Rgb = readonly [number, number, number];
interface Look {
  readonly sky: Rgb;
  readonly haze: Rgb;
  /** How far the eye sees (metres), and how wet the streets are. */
  readonly clear: number;
  readonly wet?: number;
  readonly light: Readonly<Record<string, Rgb>>;
  /** How much of each light hangs in the air. */
  readonly air?: number;
  readonly cloud?: readonly { readonly name: string; readonly k: number; readonly side: number; readonly tall: number; readonly fire: number; readonly lit: Rgb }[];
  /** What lights the clouds, and how much of the low ones is there. */
  readonly deck?: Readonly<Partial<Record<'left' | 'right' | 'sun' | 'dusk' | 'above' | 'below' | 'bolt1' | 'bolt2' | 'bolt3', Rgb>>>;
  readonly storm?: number;
}
const film = (v: number): number => {
  const x = Math.max(0, v) * 0.72;
  return 255 * Math.min(1, ((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)) ** (1 / 2.2));
};
const FLAMES: Rgb = [1.5, 0.6, 0.16];
const OLD = (fire: number, lit: Rgb): Look['cloud'] => [{ name: 'great', k: 33, side: BOMBS.left.side, tall: 19.5, fire: 1.5 * fire, lit }, { name: 'other', k: 36, side: BOMBS.right.side, tall: 12, fire, lit }];
const LOOKS: Readonly<Record<string, Look>> = {
  night: {
    sky: [0.022, 0.018, 0.019], haze: [0.045, 0.03, 0.024], clear: 1500, air: 0.9, light: { sky: [0.05, 0.05, 0.062], glow: [0.05, 0.028, 0.018], fires1: FLAMES, fires2: FLAMES }, cloud: OLD(1, [0.05, 0.04, 0.04]),
    deck: { left: [0.5, 0.2, 0.07], above: [0.02, 0.022, 0.03], below: [0.07, 0.034, 0.018] },
  },
  bomb: {
    sky: [0.03, 0.022, 0.02], haze: [0.13, 0.075, 0.045], clear: 1500, air: 0.22,
    light: { sky: [0.1, 0.075, 0.06], glow: [0.08, 0.05, 0.03], fires1: FLAMES, fires2: FLAMES, left2: [5, 3, 1.5], left3: [0.5, 0.3, 0.15], left1: [0.5, 0.3, 0.15] },
    cloud: [{ name: 'great', k: 15, side: BOMBS.left.side, tall: 19.5, fire: 0.5, lit: [0.05, 0.04, 0.04] }, { name: 'other', k: 36, side: BOMBS.right.side, tall: 12, fire: 1, lit: [0.1, 0.07, 0.05] }],
    deck: { left: [6, 3.6, 1.9], above: [0.02, 0.022, 0.03], below: [0.1, 0.06, 0.03] },
  },
  sun: {
    sky: [0.34, 0.17, 0.1], haze: [0.34, 0.18, 0.105], clear: 1300, air: 0.25, light: { sky: [0.3, 0.22, 0.19], glow: [0.2, 0.1, 0.06], fires1: FLAMES, fires2: FLAMES, sun1: [3.2, 1.3, 0.5] }, cloud: OLD(0.6, [0.5, 0.28, 0.16]),
    deck: { sun: [3.4, 1.5, 0.66], above: [0.16, 0.12, 0.12], below: [0.1, 0.05, 0.03] },
  },
  dusk: {
    sky: [0.2, 0.075, 0.05], haze: [0.14, 0.07, 0.05], clear: 1000, wet: 0.6, air: 0.3, light: { sky: [0.13, 0.1, 0.1], glow: [0.2, 0.08, 0.04], fires1: FLAMES, fires2: FLAMES, sun2: [3.5, 1.1, 0.3] }, cloud: OLD(0.5, [0.25, 0.11, 0.07]),
    deck: { dusk: [3, 0.85, 0.3], above: [0.07, 0.06, 0.07], below: [0.06, 0.03, 0.02] }, storm: 0.45,
  },
  rain: {
    sky: [0.06, 0.045, 0.045], haze: [0.07, 0.052, 0.046], clear: 700, wet: 1, air: 0.8, light: { sky: [0.08, 0.07, 0.072], glow: [0.06, 0.03, 0.02], fires1: FLAMES, fires2: FLAMES }, cloud: OLD(0.5, [0.05, 0.04, 0.035]),
    deck: { left: [1.2, 0.42, 0.13], above: [0.12, 0.11, 0.115], below: [0.07, 0.036, 0.02] }, storm: 1,
  },
  flash: {
    sky: [0.05, 0.05, 0.055], haze: [0.08, 0.082, 0.085], clear: 700, wet: 1, air: 0.8, light: { sky: [0.16, 0.18, 0.2], glow: [0.05, 0.03, 0.02], fires1: FLAMES, fires2: FLAMES }, cloud: OLD(0.5, [0.05, 0.05, 0.05]),
    deck: { bolt1: [3, 3.6, 4], bolt3: [1, 1.2, 1.4], above: [0.05, 0.05, 0.055], below: [0.06, 0.03, 0.018] }, storm: 1,
  },
  dark: {
    sky: [0.01, 0.011, 0.011], haze: [0.022, 0.023, 0.022], clear: 650, wet: 1, air: 1, light: { sky: [0.03, 0.034, 0.036], glow: [0.03, 0.02, 0.012], fires1: FLAMES, fires2: FLAMES }, cloud: OLD(0.5, [0.02, 0.02, 0.02]),
    deck: { left: [0.5, 0.17, 0.05], above: [0.022, 0.025, 0.026], below: [0.05, 0.026, 0.014] }, storm: 1,
  },
};
/** What the lights that are drawn only once for the street and the air stand in for. */
const STAND_IN: Readonly<Record<string, readonly string[]>> = { left1: ['left2', 'left1'], left2: ['left2', 'left3'], left3: ['left2', 'left3'], right1: ['right2', 'right1'], right2: ['right2', 'right3'], right3: ['right2', 'right3'] };

/** The city under some of its lights as one picture of 21 to 9, as far as it has been painted: for the eye, not for the level. */
async function show(small: boolean, out: string, names: readonly string[]): Promise<void> {
  const all = views(small);
  const has = (view: View): boolean => existsSync(join(folderOf(view, small), 'job.json'));
  const light = (view: View, name: string): Float32Array | undefined => {
    const known = [name, ...(STAND_IN[name] ?? [])].find((n) => existsSync(join(folderOf(view, small), `${n}.f16`)));
    return known ? halves(join(folderOf(view, small), `${known}.f16`)) : undefined;
  };
  const [four, deep] = [halves(join(folderOf('city', small), 'paint.f16')), floats(join(folderOf('city', small), 'far.f32'))];
  // What the game shows at 2560 x 1080.
  const [w, h] = small ? [1280, 540] : [2560, 1080];
  const up = Math.tan(21 * RAD);
  const sheets: Buffer[] = [];
  for (const name of names) {
    const look = LOOKS[name]!;
    const lit = (view: View): { c: Rgb; v: Float32Array }[] => (has(view) ? Object.entries(look.light).flatMap(([n, c]) => (light(view, n) ? [{ c, v: light(view, n)! }] : [])) : []);
    const [on, wet, air] = [lit('city'), look.wet ? lit('wet') : [], look.air ? lit('air') : []];
    const clouds = (look.cloud ?? []).filter((c) => existsSync(join(CLOUDS, c.name, 'job.json'))).map((c) => ({ ...c, all: cloudsOf(c.name) })).map((c) => ({ ...c, f: c.all.frame(c.k), across: c.all.job.picture.across, low: c.all.job.picture.low }));
    const at = (view: View, px: number, py: number): number => {
      const v = all[view];
      const [x, y] = [(px / v.side + 1) / 2, 1 - (py - v.from) / (v.to - v.from)];
      return x < 0 || x >= 1 || y < 0 || y >= 1 ? -1 : Math.floor(y * v.high) * v.wide + Math.floor(x * v.wide);
    };
    const deckOf = (kind: keyof typeof DECKS): { cover: Float32Array; lit: { c: Rgb; v: Float32Array }[] } | undefined => {
      const folder = [join(CACHE, small ? `rough-deck-${kind}` : `deck-${kind}`), join(CACHE, `rough-deck-${kind}`)].find((d) => existsSync(join(d, 'cover.f16')));
      if (!folder || !look.deck) return undefined;
      return { cover: halves(join(folder, 'cover.f16')), lit: Object.entries(look.deck).filter(([n]) => existsSync(join(folder, `${n}.f16`))).map(([n, c]) => ({ c, v: halves(join(folder, `${n}.f16`)) })) };
    };
    const [upper, lower] = [deckOf('high'), deckOf('storm')];
    /** A deck of cloud over what is behind it; far away it is lost in the haze. */
    const under = (deck: typeof upper, behind: number[], px: number, py: number, share: number, hundreds: number): number[] => {
      if (!deck || share <= 0 || py < SKY.from || py >= SKY.to) return behind;
      const by = Math.sqrt((SKY.wide * SKY.high) / deck.cover.length);
      const [dw, dh] = [SKY.wide / by, SKY.high / by];
      const k = Math.min(dh - 1, Math.floor((1 - (py - SKY.from) / (SKY.to - SKY.from)) * dh)) * dw + Math.min(dw - 1, Math.max(0, Math.floor(((px / SKY.side + 1) / 2) * dw)));
      const clear = Math.exp(-(hundreds / Math.max(py, 0.004)) / 420);
      const there = share * deck.cover[k]!;
      return behind.map((s, c) => s * (1 - there) + share * deck.lit.reduce((a, l) => a + l.c[c]! * Math.max(0, l.v[k]!), 0) * clear + there * (1 - clear) * look.haze[c]!);
    };
    const b = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const [px, py] = [((x + 0.5) / w * 2 - 1) * up * (w / h), (1 - (y + 0.5) / h * 2) * up];
        let rgb = [0, 1, 2].map((c) => look.sky[c]! * (0.35 + 0.9 * Math.exp(-Math.max(0, py) * 5)));
        rgb = under(upper, rgb, px, py, 1, DECKS.high.low);
        for (const c of clouds) {
          const size = Math.tan(c.tall * RAD) / Math.cos(c.side * RAD);
          const [u, v] = [(px - Math.tan(c.side * RAD)) / (size * c.across) + 0.5, 1 - (py / size - c.low) / ((c.across * c.f.high) / c.f.wide)];
          if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
          const k = Math.floor(v * c.f.high) * c.f.wide + Math.floor(u * c.f.wide);
          const fire = c.f.fire[k]! * c.fire;
          const own = [fire, fire ** 1.55 * 0.42, fire ** 2.3 * 0.1];
          const far = Math.exp(-0.5);
          rgb = rgb.map((s, i) => s * (1 - c.f.cover[k]! * far) + far * (own[i]! + c.lit[i]! * (c.f.left[k]! + c.f.sky[k]! * 0.5)));
        }
        rgb = under(lower, rgb, px, py, look.storm ?? 0, DECKS.storm.low);
        const k = at('city', px, py);
        const cover = k < 0 ? 0 : Math.min(1, four[k * 4 + 3]!);
        if (cover > 0.01) {
          const clear = Math.exp(-deep[k]! / look.clear);
          const m = at('wet', px, py);
          rgb = rgb.map((s, c) => {
            const bright = on.reduce((a, l) => a + l.c[c]! * Math.max(0, l.v[k]!), 0);
            const mirrored = m < 0 ? 0 : wet.reduce((a, l) => a + l.c[c]! * Math.min(MOST.wet, Math.max(0, l.v[m]!)), 0);
            return s * (1 - cover) + cover * (((four[k * 4 + c]! / Math.max(cover, 1e-3)) * bright * (1 - 0.45 * (look.wet ?? 0)) + mirrored) * clear + look.haze[c]! * (1 - clear));
          });
        }
        const n = at('air', px, py);
        if (n >= 0) rgb = rgb.map((s, c) => s + (look.air ?? 0) * air.reduce((a, l) => a + l.c[c]! * Math.max(0, l.v[n]!), 0));
        rgb.forEach((c, i) => (b[(y * w + x) * 3 + i] = film(c * 1.4)));
      }
    sheets.push(b);
  }
  await sharp(Buffer.concat(sheets), { raw: { width: w, height: h * sheets.length, channels: 3 } }).jpeg({ quality: 90 }).toFile(out);
  said(`look: ${out}`);
}

// ---------------------------------------------------------------- the level's pictures

const TEXTURES = join(LEVEL, 'textures');
let bytes = 0;
/** Three numbers of every point as a picture that keeps them apart. Each has a little chance in its last bit: light this even would show its steps. */
async function saved(name: string, wide: number, high: number, of: readonly ((k: number) => number)[], exact = false): Promise<void> {
  const b = Buffer.alloc(wide * high * 3);
  of.forEach((f, c) => {
    for (let k = 0; k < wide * high; k++) {
      const v = f(k);
      b[k * 3 + c] = v <= 0 ? 0 : Math.min(255, Math.floor(v * 255 + (exact ? 0.5 : chance(k % wide, Math.floor(k / wide), 71 + c))));
    }
  });
  const file = join(TEXTURES, `${name}.webp`);
  await sharp(b, { raw: { width: wide, height: high, channels: 3 } }).webp({ lossless: true, nearLossless: true, quality: 40, effort: 4 }).toFile(file);
  bytes += statSync(file).size;
  said(`  ${name}: ${(statSync(file).size / 1e6).toFixed(2)} MB`);
}
/** Half as fine: the middle of four points. */
function halved(v: Float32Array, wide: number, high: number): Float32Array {
  const [w, h] = [wide / 2, Math.floor(high / 2)];
  return Float32Array.from({ length: w * h }, (_, k) => {
    const at = Math.floor(k / w) * 2 * wide + (k % w) * 2;
    return (v[at]! + v[at + 1]! + v[at + wide]! + v[at + wide + 1]!) / 4;
  });
}
const nothing = (): number => 0;

/** The city, its wet streets and its air. */
async function packCity(small: boolean): Promise<void> {
  const { city, wet, air } = views(small);
  const from = (view: View, name: string): Float32Array => halves(join(folderOf(view, small), `${name}.f16`));
  const depth = await packed({
    from: folderOf('city', small),
    to: TEXTURES,
    name: 'city',
    wide: city.wide,
    high: city.high,
    reach: REACH,
    light: {
      open: { most: MOST.open, of: [[['sky', 1]], [['glow', 1]], 'cover'] },
      sun: { most: MOST.sun, of: [[['sun1', 1]], [['sun2', 1]], [['fires1', 1], ['fires2', 1]]] },
    },
    gaps: small ? 2 : 8,
    beyond: small ? 1 : 3,
    carry: 2,
  });
  const four = from('city', 'paint');
  const known = (k: number): boolean => four[k * 4 + 3]! > 0.04;
  for (const side of ['left', 'right'] as const) {
    const lights = [1, 2, 3].map((n) => halved(bled(from('city', `${side}${n}`).map((v) => rooted(v, MOST.bomb)), 1, city.wide, city.high, known, 8), city.wide, city.high));
    await saved(`city-${side}`, city.wide / 2, Math.floor(city.high / 2), lights.map((l) => (k: number) => l[k]!));
  }
  // Where rain gathers, and how deep: each point of the picture where it lies on the ground.
  const pools = new Float32Array(wet.wide * wet.high);
  for (let k = 0; k < pools.length; k++) {
    const [px, py] = [(((k % wet.wide) + 0.5) / wet.wide * 2 - 1) * wet.side, wet.to - ((Math.floor(k / wet.wide) + 0.5) / wet.high) * (wet.to - wet.from)];
    const [cx, cy] = [Math.floor(((px / city.side + 1) / 2) * city.wide), Math.floor(((city.to - py) / (city.to - city.from)) * city.high)];
    const ahead = depth[cy * city.wide + cx]!;
    if (!(ahead > 0) || ahead > 1e6) continue;
    const [x, y, z] = [px * ahead, ahead, py * ahead];
    // What lies under the water's level is under water; where it is deepest it was first.
    if (crater(x, y).water > 0 && z < -HIGH - WATER.under) {
      pools[k] = 0.16 + 0.84 * Math.min(1, (-HIGH - WATER.under - z) / WATER.deep);
      continue;
    }
    const flat = even(x, y);
    if (Math.abs(z + HIGH) > 0.35 + ahead * 0.004) continue;
    pools[k] = fall(-0.03, 0.4, hollow(x, y)) * fall(0.62, 0.95, flat);
  }
  const [light, lit] = [(name: string): ((k: number) => number) => { const v = from('wet', name); return (k) => rooted(v[k]!, MOST.wet); }, { w: wet.wide, h: wet.high }];
  const both = (view: 'wet' | 'air', most: number): ((k: number) => number) => { const [a, b] = [from(view, 'fires1'), from(view, 'fires2')]; return (k) => rooted(a[k]! + b[k]!, most); };
  await saved('wet-open', lit.w, lit.h, [light('sky'), light('glow'), both('wet', MOST.wet)]);
  await saved('wet-sun', lit.w, lit.h, [light('sun1'), light('sun2'), (k) => pools[k]!]);
  await saved('wet-bomb', lit.w, lit.h, [light('left2'), light('right2'), nothing]);
  const misty = (name: string): ((k: number) => number) => { const v = from('air', name); return (k) => rooted(v[k]!, MOST.air); };
  await saved('air-sun', air.wide, air.high, [misty('sun1'), misty('sun2'), both('air', MOST.air)]);
  await saved('air-left', air.wide, air.high, [misty('left1'), misty('left3'), nothing]);
  await saved('air-right', air.wide, air.high, [misty('right1'), misty('right3'), nothing]);
}

/** The two decks of cloud: cover and every light that is drawn for them. */
async function packDecks(small: boolean): Promise<void> {
  for (const name of Object.keys(DECKS) as (keyof typeof DECKS)[]) {
    const folder = join(CACHE, small ? `rough-deck-${name}` : `deck-${name}`);
    const by = small ? 2 : 1;
    const [wide, high] = [SKY.wide / by, SKY.high / by];
    const read = (light: string, most: number): ((k: number) => number) => { const v = halves(join(folder, `${light}.f16`)); return (k) => rooted(v[k]!, most); };
    const cover = halves(join(folder, 'cover.f16'));
    await saved(`${name}-bombs`, wide, high, [read('left', MOST.deck), read('right', MOST.deck), (k) => cover[k]!]);
    await saved(`${name}-sun`, wide, high, [read('sun', MOST.deck), read('dusk', MOST.deck), nothing]);
    await saved(`${name}-sky`, wide, high, [read('above', MOST.deck), read('below', MOST.deck), nothing]);
    if (name === 'storm') await saved(`${name}-bolts`, wide, high, [read('bolt1', MOST.bolt), read('bolt2', MOST.bolt), read('bolt3', MOST.bolt)]);
  }
}

/** Numbers spread over the edges of what is there: so that a point just outside still knows which way the smoke beside it goes. */
function spread(v: Float32Array, weight: Float32Array, wide: number, high: number, reach: number): Float32Array {
  const run = (from: Float32Array, step: number, count: number, other: number, lines: number): Float32Array => {
    const out = new Float32Array(from.length);
    for (let l = 0; l < lines; l++) {
      let sum = 0;
      const at = (i: number): number => from[l * other + Math.min(count - 1, Math.max(0, i)) * step]!;
      for (let i = -reach; i <= reach; i++) sum += at(i);
      for (let i = 0; i < count; i++) {
        out[l * other + i * step] = sum / (2 * reach + 1);
        sum += at(i + reach + 1) - at(i - reach);
      }
    }
    return out;
  };
  const soft = (a: Float32Array): Float32Array => run(run(a, 1, wide, wide, high), wide, high, 1, wide);
  const [top, low] = [soft(soft(v.map((x, k) => x * weight[k]!))), soft(soft(weight))];
  return top.map((x, k) => x / Math.max(low[k]!, 1e-4));
}

/** The simulated pictures of one kind as its sheets: what they look like (as fine as they are), and half as fine where they move to and what else lights them. */
async function packSheet(name: keyof typeof SHEETS): Promise<void> {
  const sheet: Sheet = SHEETS[name];
  const clouds = cloudsOf(name);
  const { wide, high, across, low } = clouds.job.picture;
  if (wide !== sheet.wide || high !== sheet.high || Math.abs(across - sheet.across) > 0.001 || low !== sheet.low) throw new Error(`${name}: SHEETS in place.ts says another picture than ${wide} x ${high}, ${across}, ${low}`);
  const [w, h] = [wide / 2, high / 2];
  const [W, H] = [sheet.columns * wide, sheet.rows * high];
  const fine = { fire: new Float32Array(W * H), side: new Float32Array(W * H), cover: new Float32Array(W * H) };
  const half = Object.fromEntries(['x', 'y', 'sky', 'ground', 'dust'].map((n) => [n, new Float32Array((W * H) / 4)])) as Record<'x' | 'y' | 'sky' | 'ground' | 'dust', Float32Array>;
  const extra = clouds.steps.length - sheet.frames;
  let [farthest, hottest, brightest] = [0, 0, 0];
  for (let k = 0; k < sheet.frames; k++) {
    let f = clouds.frame(k);
    // What burns on: after the last picture goes on what came after it, and turns into the first ones.
    if (k < extra) {
      const [late, s] = [clouds.frame(sheet.frames + k), k / extra];
      const mixed = (n: keyof Frame): Float32Array => (f[n] as Float32Array).map((v, i) => v * s + (late[n] as Float32Array)[i]! * (1 - s));
      f = { ...f, fire: mixed('fire'), left: mixed('left'), right: mixed('right'), sky: mixed('sky'), ground: mixed('ground'), cover: mixed('cover'), dust: mixed('dust'), moves: mixed('moves') };
    }
    const steps = sheet.round ? clouds.steps[1]! - clouds.steps[0]! : k + 1 < sheet.frames ? clouds.steps[k + 1]! - clouds.steps[k]! : clouds.steps[k]! - clouds.steps[k - 1]!;
    const [x0, y0] = [(k % sheet.columns) * wide, Math.floor(k / sheet.columns) * high];
    for (let i = 0; i < wide * high; i++) {
      const at = (y0 + Math.floor(i / wide)) * W + x0 + (i % wide);
      fine.fire[at] = f.fire[i]!;
      fine.side[at] = f.right[i]!;
      fine.cover[at] = f.cover[i]!;
      if (f.fire[i]! > hottest) hottest = f.fire[i]!;
      if (f.right[i]! > brightest) brightest = f.right[i]!;
    }
    const thick = halved(f.cover, wide, high);
    const parts = { x: f.moves.filter((_, i) => i % 2 === 0).map((v) => (v * steps) / wide), y: f.moves.filter((_, i) => i % 2 === 1).map((v) => (v * steps) / high), sky: f.sky, ground: f.ground, dust: f.dust };
    for (const [n, v] of Object.entries(parts) as [keyof typeof half, Float32Array][]) {
      const small = n === 'x' || n === 'y' || n === 'dust' ? spread(halved(v, wide, high), thick, w, h, 3) : halved(v, wide, high);
      for (let i = 0; i < w * h; i++) {
        half[n][(y0 / 2 + Math.floor(i / w)) * (W / 2) + x0 / 2 + (i % w)] = small[i]!;
        if ((n === 'x' || n === 'y') && thick[i]! > 0.1) farthest = Math.max(farthest, Math.abs(small[i]!));
      }
    }
  }
  said(`${name}: goes ${farthest.toFixed(3)} of a picture, fire ${hottest.toFixed(2)}, light ${brightest.toFixed(2)}`);
  const moved = (v: Float32Array) => (k: number): number => 0.5 + v[k]! / (2 * sheet.way);
  const root = (v: Float32Array, most: number) => (k: number): number => rooted(v[k]!, most);
  if (name === 'flames') {
    const big = (v: Float32Array) => (k: number): number => 0.5 + v[Math.floor(Math.floor(k / W) / 2) * (W / 2) + Math.floor((k % W) / 2)]! / (2 * sheet.way);
    await saved(name, W, H, [root(fine.fire, BURNS.flames), big(half.x), big(half.y)]);
    return;
  }
  await saved(name, W, H, [(k) => (Math.max(0, fine.fire[k]!) / BURNS.fire) ** 0.25, root(fine.side, BURNS.lit), (k) => fine.cover[k]!]);
  await saved(`${name}-moves`, W / 2, H / 2, [moved(half.x), moved(half.y), root(half.sky, BURNS.lit)]);
  await saved(`${name}-more`, W / 2, H / 2, [root(half.ground, BURNS.lit), (k) => half.dust[k]!, nothing]);
}

async function pack(small: boolean, only: readonly string[]): Promise<void> {
  mkdirSync(TEXTURES, { recursive: true });
  const all = !only.length;
  if (all || only.includes('city')) await packCity(small);
  if (all || only.includes('decks')) await packDecks(small);
  for (const name of Object.keys(SHEETS) as (keyof typeof SHEETS)[]) if (all || only.includes(name) || only.includes('sheets')) await packSheet(name);
  said(`packed: ${(bytes / 1e6).toFixed(1)} MB and the city's own`);
}

const [step, ...rest] = process.argv.slice(2);
const after = (flag: string): string | undefined => (rest.includes(flag) ? rest[rest.indexOf(flag) + 1] : undefined);

if (step === 'ruins') {
  const names = after('--look')?.split(',') ?? BUILT;
  const folder = join(CACHE, `look-${names[0]}`);
  const out = new SceneFolder(folder);
  await ruins(out, names);
  out.save({});
  const sheet = after('--out') ?? join(CACHE, `${names[0]}.png`);
  runBlender('bake_skyline.py', 'look', folder, sheet, ...names);
  await sharp(sheet).jpeg({ quality: 90 }).toFile(sheet.replace(/\.png$/, '.jpg'));
  said(sheet);
} else if (step === 'scene') await scene();
else if (step === 'paint') paint(rest.includes('--rough'), rest.filter((r) => !r.startsWith('--')));
else if (step === 'clouds') clouds(rest.includes('--rough'), rest.filter((r) => !r.startsWith('--')));
else if (step === 'show') await show(rest.includes('--rough'), after('--out') ?? join(CACHE, 'look.jpg'), (after('--looks') ?? Object.keys(LOOKS).join(',')).split(','));
else if (step === 'pack') await pack(rest.includes('--rough'), rest.filter((r) => !r.startsWith('--')));
else console.log('ruins, scene, paint, clouds, show or pack');
