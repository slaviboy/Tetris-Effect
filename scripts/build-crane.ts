/**
 * "Crane Castle": the keep of Tsuruga Castle in Aizu as it is seen from the level's eye, drawn once as pictures of numbers
 * that the level lights live.
 *
 *     node scripts/build-crane.ts scene [--rough]     the castle, the guard on his wall, garden and hills, for Blender
 *     node scripts/build-crane.ts paint [--rough]     Blender works out the light on it, one light at a time
 *     node scripts/build-crane.ts pack [--rough]      its results as the level's pictures
 *     node scripts/build-crane.ts stars               the stars over Aizu in that April night
 *
 * What is real: a drone's scan of the castle (CC BY), an old armour that a museum had scanned (CC BY), the heights of the
 * hills west of Aizu (Copernicus), and modelled cherry trees and pines (CC BY). What is not: the trees of the scan are lumps,
 * and others stand in their place; and the end of the long gallery and a corner of the keep's stone base stand there twice,
 * the second time close to the viewer.
 * Run the first three again whenever the level's `place.ts` moves something.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { CORNER, EARTH, FAR, FIRE, GUARD, MOONLIGHT, MOST, NEAR, NIGHT, REACH, seen, sideOf, SUNS, VIEWER } from '../content/stages/crane-castle/place.ts';
import { floats, type Net, packed, runBlender, said, SceneFolder, type Stand } from './baked-view.ts';
import type { Soup } from './cherry-shape.ts';
import { cutAt } from './city-shape.ts';
import { HeightMap, heightIn, type HeightWindow, onServer } from './geotiff.ts';
import { julianDay, nightSky, readStars } from './night-sky.ts';
import { readScan, ROOT } from './scan.ts';
import { chance, rough, type Seam } from './watch-shape.ts';

const CACHE = join(ROOT, '.cache', 'crane');
const SCENE = join(CACHE, 'scene');
const LEVEL = join(ROOT, 'content/stages/crane-castle');
const RAD = Math.PI / 180;

/** A place in the castle's scan: x east, y up, z south (metres). */
type Place = readonly [x: number, y: number, z: number];

/** From the scan to Blender's metres: x right, y ahead, z up, the eye at nothing. */
const ahead = ([x, y, z]: Place): Place => {
  const p = seen(x, -z, y);
  return [p[0], -p[2], p[1]];
};

// ---------------------------------------------------------------- pieces of scans

interface Scan {
  readonly soup: Soup;
  readonly pictures: readonly string[];
}

/** The triangles whose middle is to be kept, each point set down where `to` says. `turned`: `to` is a mirror. */
function cut(scan: Scan, keep: (x: number, y: number, z: number) => boolean, to: (p: Place) => Place, turned = false): Net {
  const { position: at, uv, index, picture } = scan.soup;
  const fresh = new Map<number, number>();
  const [own, which]: [number[], number[]] = [[], []];
  for (let t = 0; t < index.length / 3; t++) {
    const corners = [index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!] as const;
    const [x, y, z] = [0, 1, 2].map((c) => (at[corners[0] * 3 + c]! + at[corners[1] * 3 + c]! + at[corners[2] * 3 + c]!) / 3) as [number, number, number];
    if (!keep(x, y, z)) continue;
    for (const c of turned ? [corners[0], corners[2], corners[1]] : corners) {
      if (!fresh.has(c)) fresh.set(c, fresh.size);
      own.push(fresh.get(c)!);
    }
    which.push(picture[t]!);
  }
  const [place, spot] = [new Float32Array(fresh.size * 3), new Float32Array(fresh.size * 2)];
  for (const [from, k] of fresh) {
    place.set(ahead(to([at[from * 3]!, at[from * 3 + 1]!, at[from * 3 + 2]!])), k * 3);
    spot.set(uv.subarray(from * 2, from * 2 + 2), k * 2);
  }
  // A scan has other pictures too, of its slopes for one: only those that colour something.
  const used = [...new Set(which)].sort((a, b) => a - b);
  return { place, uv: spot, index: Uint32Array.from(own), pictures: used.map((p) => scan.pictures[p]!), which: Uint32Array.from(which, (p) => used.indexOf(p)) };
}

const smooth = (t: number): number => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};
/** A line through a few known points, level before the first and after the last. */
const through = (points: readonly (readonly [number, number])[]) => (v: number): number => {
  const k = points.findIndex(([a]) => v < a);
  if (k === 0) return points[0]![1];
  if (k < 0) return points.at(-1)![1];
  const [[a, x], [b, y]] = [points[k - 1]!, points[k]!];
  return x + ((y - x) * (v - a)) / (b - a);
};

/** How far east the keep's stone base reaches at a height, measured on three lines from north to south. */
const BASE: readonly (readonly [z: number, reach: (y: number) => number])[] = [
  [-24, through([[4.3, 16], [7.2, 14], [10.2, 12], [13.4, 10]])],
  [-10, through([[4, 16], [5.5, 14], [8.7, 12], [13.2, 10]])],
  [4, through([[3.5, 16], [5.3, 14], [8, 12], [13.1, 10]])],
];
function baseReaches(y: number, z: number): number {
  const k = z < -10 ? 0 : 1;
  const [[a, one], [b, two]] = [BASE[k]!, BASE[k + 1]!];
  const t = Math.min(1, Math.max(0, (z - a) / (b - a)));
  return one(y) * (1 - t) + two(y) * t;
}

/** What of the castle's scan is castle: no lumps that were trees, no cars, no signs. */
function castle(x: number, y: number, z: number): boolean {
  if (x < -25 || z < -26.5 || z > 88 || y < 1) return false;
  if (z < 9.2) {
    // The keep and the parapet on its base. The way up to its porch leaves the base in the north.
    if (y > 11.2) return x < 13.5 && z > -26.4;
    if (z > -23 && z < -11 && x < 19 && y < 8.8) return true;
    if (z > -20 && z < -9 && y > 9.5) return x < 13.5;
    return x < baseReaches(y, z) + 0.7;
  }
  if (z < 57.8) {
    if (z < 12 && y > 10.5 && x < 13) return true;
    // The south side of the base leans against the long gallery.
    if (z < 15 && y < 13.4 - 1.45 * (z - 8.5) && x < baseReaches(y, 4) + 0.7) return x > 1.35 || x < 0.2;
    return x < 0.2 || (x < 2.15 && y > (z < 33 ? 9.62 : 8.6) && (y > UNDER || x > 1.3));
  }
  return x < -4 && x > -25 && y > 1.5 && !(x < -19 && y > 9.5);
}

/** How far up the long gallery's wall reaches under its eaves, and how far west at its end. */
const [UNDER, WEST] = [9.42, -4.92];
/** That wall, white over a base of stone. Trees and the visitors' entrance hide most of it; this stretch is free, and stands four times. */
const PLAIN_WALL = { from: 37.4, long: 12.1 } as const;
const galleryReaches = (y: number): number => 1.32 + 0.2 * Math.max(0, 5.9 - y);
/** Its plaster is as even as a wall is: the scan has dents in it, where nothing white can be told from its neighbour. */
function plastered([x, y, z]: Place): Place {
  if (y < 5.98) return [x, y, z];
  const [front, end] = [1.1 - 0.043 * (y - 6), 55.28 - 0.043 * (y - 6)];
  // One point folds the end wall over itself: onto the edge it was pushed across.
  if (z > 55 && Math.hypot(x + 0.64, y - 6.94) < 0.03) return [-0.52, 7.284, end];
  return [x > front - 0.8 ? front : x, y, z > end - (x < 0.3 ? 3 : 0.9) ? end : z];
}

/** Its end once more, near by: the stretch with the gable as it is, and a flawless one before it, moved until the rows of tiles meet. */
const ROOF = { seam: 49.9, on: 4.41, down: 0.057 } as const;
/** Turned over north to south, and set down with its ridge at the viewer's height. */
const nearBy = ([x, y, z]: Place): Place => [x + 43.3, y - 1.9, 76.25 - z];

/** The corner of the keep's stone base in the scan, and where it stands a second time: as the wall the guard is on. */
const WALL = { x: 10.08, y: 10.7, z: 9.7 } as const;
const [ALONG, ACROSS] = [Math.sin(CORNER.turn * RAD), Math.cos(CORNER.turn * RAD)];
/** A place on that wall: metres to the north along its edge, metres in from it, metres up. */
const onWall = (along: number, inward: number, y: number): Place => [CORNER.east + along * ALONG - inward * ACROSS, y, -CORNER.north - along * ACROSS - inward * ALONG];
const wallTo = ([x, y, z]: Place): Place => onWall(WALL.z - z, WALL.x - x, y - WALL.y + CORNER.high);

/** The ground of the garden (metres): a lawn that sinks a little towards the south. */
const lawn = (x: number, z: number): number => 3.45 - 0.032 * Math.max(0, z - 14) + 0.1 * rough(x / 9, z / 9, 2, 5);

/** A piece of ground as squares of `step` metres between two corners of a map, each point where `to` says. */
function ground(x0: number, z0: number, x1: number, z1: number, step: number, to: (x: number, z: number) => Place): Net {
  const [wide, long] = [Math.round((x1 - x0) / step) + 1, Math.round((z1 - z0) / step) + 1];
  const place = new Float32Array(wide * long * 3);
  for (let j = 0; j < long; j++) for (let i = 0; i < wide; i++) place.set(ahead(to(x0 + i * step, z0 + j * step)), (j * wide + i) * 3);
  const index: number[] = [];
  for (let j = 0; j < long - 1; j++)
    for (let i = 0; i < wide - 1; i++) {
      const [a, b, c, d] = [j * wide + i, j * wide + i + 1, (j + 1) * wide + i + 1, (j + 1) * wide + i];
      index.push(a, b, c, a, c, d);
    }
  return { place, index: Uint32Array.from(index) };
}

// ---------------------------------------------------------------- the hills

/** Heights west of Aizu, a point to every second of arc: the tile of the world's map in which the castle lies. */
async function hills(): Promise<(east: number, north: number) => number> {
  const file = join(CACHE, '37-139.f32');
  const TILE = 3600;
  if (!existsSync(file)) {
    const name = 'Copernicus_DSM_COG_10_N37_00_E139_00_DEM';
    const map = await HeightMap.open(onServer(`https://copernicus-dem-30m.s3.amazonaws.com/${name}/${name}.tif`));
    const w = await map.window(139.5, 37.5, 0.5);
    if (w.wide !== TILE) throw new Error(`${name}: ${w.wide} points a side, not ${TILE}`);
    writeFileSync(file, Buffer.from(w.h.buffer, w.h.byteOffset, w.h.byteLength));
  }
  const w: HeightWindow = { res: 1 / TILE, west: 139, north: 38, wide: TILE, high: TILE, h: floats(file) };
  const p = EARTH.lat * RAD;
  const [mx, my] = [111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p), 111132.92 - 559.82 * Math.cos(2 * p)];
  return (east, north) => heightIn(w, EARTH.lon + east / mx, EARTH.lat + north / my) - EARTH.high + 3.4;
}

/** The land ahead as a fan: columns by bearing, rows further and further apart. */
function fan(high: (east: number, north: number) => number, near: number, far: number, columns: number, grow: number): Net {
  const rows = Math.ceil(Math.log(far / near) / Math.log(grow)) + 1;
  const place = new Float32Array((columns + 1) * rows * 3);
  const over = new Float32Array((columns + 1) * rows);
  for (let i = 0; i <= columns; i++) {
    const a = (222 + (96 * i) / columns) * RAD;
    for (let k = 0; k < rows; k++) {
      const r = near * grow ** k;
      const [e, n] = [VIEWER.east + Math.sin(a) * r, VIEWER.north + Math.cos(a) * r];
      const h = high(e, n);
      place.set(ahead([e, h, -n]), (i * rows + k) * 3);
      over[i * rows + k] = h + EARTH.high - 3.4;
    }
  }
  const index = new Uint32Array(columns * (rows - 1) * 6);
  let o = 0;
  for (let i = 0; i < columns; i++)
    for (let k = 0; k < rows - 1; k++) {
      const [a, b, c, d] = [i * rows + k, (i + 1) * rows + k, (i + 1) * rows + k + 1, i * rows + k + 1];
      index.set([a, b, c, a, c, d], o);
      o += 6;
    }
  return { place, index, own: { over } };
}

// ---------------------------------------------------------------- what grows

const CHERRIES = ['cherry-1', 'cherry-2', 'cherry-3'] as const;
/** Trees set by hand: where the scan's map has them, and how tall. */
const BELOW: readonly (readonly [x: number, z: number, tall: number])[] = [[46.5, 13.4, 4.7], [42.6, 9.6, 5.2], [45.4, 17.2, 3.5], [40.4, 14.2, 5.0], [47.6, 9.4, 4.4], [38.2, 6.8, 5.6], [36.6, 11.6, 5.4]];
/** The one on the great wall: metres along its edge and in from it. */
const OLD_TREE = { along: 7.6, inward: 3.1, tall: 3.7, turn: 2.1 } as const;

/** The garden's trees: a sea of blossom from under the viewer to the castle's foot. */
function garden(): Record<string, Stand[]> {
  const out: Record<string, Stand[]> = {};
  const plant = (kind: string, x: number, z: number, tall: number, turn: number, y = lawn(x, z)): void => {
    (out[kind] ??= []).push([...ahead([x, y - 0.05, z]), turn, tall]);
  };
  // Under the viewer, one by one: the blossom that fills the picture's foot, with room for the light between.
  for (const [x, z, tall] of BELOW) plant(CHERRIES[Math.floor(chance(x, z, 17) * 2.999)]!, x, z, tall, 6.28 * chance(x, z, 18));
  // On the great wall stands one that is older than its guard.
  const [wx, , wz] = onWall(OLD_TREE.along, OLD_TREE.inward, 0);
  plant('cherry-1@near', wx, wz, OLD_TREE.tall, OLD_TREE.turn, CORNER.high);
  const free = (x: number, z: number): boolean => {
    // The keep's base with its stairs, the gallery, the roof near by, the great wall and what its guard sees first.
    if (x < (z < 9 ? 19.5 : z < 14 ? 17 : 8.6) && z > -30) return false;
    if (x > 33.5 && z > 14.8) return false;
    if (x > CORNER.east - CORNER.wide - 3.4 && z < -CORNER.north + 3.4) return false;
    return !BELOW.some(([bx, bz]) => Math.hypot(x - bx, z - bz) < 3.6) && x < 50;
  };
  const cell = 4.4;
  for (let i = 0; i * cell < 60; i++)
    for (let j = 0; j * cell < 150; j++) {
      const [x, z] = [4 + (i + 0.15 + 0.7 * chance(i, j, 11)) * cell, -72 + (j + 0.15 + 0.7 * chance(i, j, 12)) * cell];
      if (!free(x, z) || chance(i, j, 13) > 0.93) continue;
      plant(CHERRIES[Math.floor(chance(i, j, 14) * 2.999)]!, x, z, 4.9 + 1.7 * chance(i, j, 15), 6.28 * chance(i, j, 16));
    }
  // Dark pines between them where they hide no wall, and tall ones north of the keep, before the plain.
  for (const [x, z, tall] of [[12, 27, 6.5], [15, 40, 7.5], [8, -34, 11], [2, -38, 14], [-5, -43, 16], [-3, -34, 13], [-13, -40, 15], [-12, -50, 17], [-22, -46, 16], [-24, -58, 18], [-32, -52, 17], [-36, -66, 19], [-20, -36, 13]] as const) plant('pine', x, z, tall, x + z);
  return out;
}

/** The lamps in the garden, under the trees; the castle's own fires before its base and behind its parapet; the guard's. */
const LANTERNS: readonly (readonly [x: number, z: number])[] = [
  [24, -14], [26, -3], [25, 8], [23, 19], [21, 31], [18, 46], [33, -20], [35, -8], [36, 4], [32, 14], [30, 25], [43, -4], [45, 9], [28, -30], [41, -28], [52, 16], [57.5, 8.5], [56.8, 2.5],
];
const CASTLE_FIRES: readonly Place[] = [[18.6, 5.2, -19], [18.4, 5.2, -7], [18.2, 5.2, 4], [8.8, 12.7, -22], [8.8, 12.7, -8], [8.8, 12.7, -1], [1, 12.6, 2.6], [6.6, 27.6, -10.5]];

async function scene(): Promise<void> {
  const out = new SceneFolder(SCENE);
  const whole = readScan('tsuruga-castle');
  const [sharp, near] = [{ joined: 35 }, { joined: 35, near: true }] as const;
  const part = (from: Soup, ...planes: readonly (readonly [axis: 0 | 1 | 2, at: number, keep: 1 | -1])[]): Scan => ({ ...whole, soup: planes.reduce((soup, [axis, at, keep]) => cutAt(soup, axis, at, keep), from) });
  out.net('castle', 'castle', cut(whole, castle, (p) => p), sharp);
  // The gallery's wall: as it is in the south, and its free stretch three times more, the last of them half inside the keep's base.
  const wall = part(whole.soup, [1, UNDER, -1], [1, 1.5, 1], [0, WEST, 1], [0, 2.4, -1], [2, PLAIN_WALL.from, 1], [2, 56.2, -1]);
  const itsOwn = (x: number, y: number, z: number): boolean => x > (z > 51.5 ? WEST : 0.2) && x < (y > 6 && y < 8.6 ? 1.9 : galleryReaches(y)) && z < 55.4 + 0.2 * Math.max(0, 5.9 - y);
  const stretch = part(wall.soup, [2, PLAIN_WALL.from + PLAIN_WALL.long, -1]);
  out.net('gallery', 'castle', cut(wall, itsOwn, plastered), sharp);
  for (const k of [1, 2, 3]) out.net(`gallery${k}`, 'castle', cut(stretch, itsOwn, (p) => { const [x, y, z] = plastered(p); return [x, y, z - k * PLAIN_WALL.long]; }), sharp);
  // The building near by, without the wing of the gate that joins it from behind.
  out.net('walls', 'castle', cut(part(wall.soup, [1, 4.6, 1]), itsOwn, (p) => nearBy(plastered(p)), true), near);
  const roofs: readonly (readonly [name: string, lap: number, scan: Scan])[] = [
    ['eaves', 0.1, part(whole.soup, [1, 8.4, 1], [1, UNDER, -1], [0, WEST, 1], [0, 2.2, -1])],
    ['rim', 0.3, part(whole.soup, [1, UNDER, 1], [1, 9.95, -1], [0, -6.6, 1], [0, 2.2, -1])],
    ['tiles', 0.01, part(whole.soup, [1, 9.95, 1], [0, -6.6, 1], [0, 2.2, -1])],
  ];
  for (const [name, lap, { soup }] of roofs) {
    const may = (x: number, _: number, z: number): boolean => name !== 'eaves' || x > 1.3 || z > 55.55;
    out.net(`${name}-end`, 'castle', cut(part(soup, [2, ROOF.seam - lap, 1], [2, 57.9, -1]), may, nearBy, true), near);
    out.net(`${name}-long`, 'castle', cut(part(soup, [2, ROOF.seam - ROOF.on + lap, -1], [2, 31, 1]), may, ([x, y, z]) => nearBy([x, y - ROOF.down, z + ROOF.on]), true), near);
  }

  const faces = (x: number, y: number, z: number): boolean => (z < WALL.z - 0.1 ? x > 9.7 : x > WALL.x - CORNER.wide - 0.4) && x < baseReaches(y, 4) + 0.7 && z < WALL.z + 0.5 + 0.65 * (WALL.y - y);
  out.net('wall', 'stone', cut(part(whole.soup, [1, WALL.y - 0.06, -1]), (x, y, z) => y > 4 && z > -9 && faces(x, y, z), wallTo), { ...near, joined: 80, rounder: 2 });
  // Its earth goes down behind the stones of the rim, and towards the garden.
  out.net('terrace', 'terrace', ground(-0.2, -0.2, 18, CORNER.wide + 0.8, 0.05, (a, b) => {
    const rim = Math.min(a, b);
    return onWall(a, b, CORNER.high - 0.03 + 0.05 * rough(a / 1.3, b / 1.3, 3, 3) - 0.1 * smooth(1 - rim / 0.5) - 5 * Math.max(0, 0.12 - rim) - 1.4 * Math.max(0, b - CORNER.wide - 0.25 * rough(a / 1.7, 3, 2, 8)) ** 1.4);
  }), near);
  out.net('garden', 'garden', ground(-30, -90, 61, 90, 0.75, (x, z) => [x, lawn(x, z), z]));
  const country = await hills();
  // The town round the castle is flat, and hidden by its trees.
  out.net('hills', 'hills', fan((e, n) => (Math.hypot(e - VIEWER.east, n - VIEWER.north) < 2600 ? -2 : country(e, n)), 95, 58_000, 960, 1.014));
  said('walls and land');

  // The armour stands on a red block that stays where it is: in the museum.
  const armour = readScan('do-maru');
  // In the scan it looks south.
  const [size, turn] = [0.0597, (180 - GUARD.facing) * RAD];
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  out.net('guard', 'armour', cut(armour, (_, y) => y > -10.55, ([x, y, z]) => {
    const [a, b] = [(x + 3.9) * size, (z - 17) * size];
    return [GUARD.east + a * c + b * s, CORNER.high + (y + 10.6) * size, -GUARD.north - a * s + b * c];
  }), { ...near, normals: join(ROOT, 'assets/external/sketchfab/do-maru/gltf/textures/BMVB1451_LP_1M_u1_v1_normal.jpeg') });

  for (const [kind, stands] of Object.entries(garden())) out.grown(kind, stands);
  out.grown('brazier@near', [[...ahead([FIRE.east, CORNER.high, -FIRE.north]), 0.4, FIRE.tall]]);
  // Tufts on the wall's top, thicker along its rim.
  const tufts: Record<string, Stand[]> = {};
  const cell = 0.085;
  for (let i = 0; i < 56; i++)
    for (let j = 0; j < 150; j++) {
      const [a, b] = [0.1 + (j + chance(i, j, 32)) * cell, 0.1 + (i + chance(i, j, 31)) * cell];
      const [x, , z] = onWall(a, b, 0);
      const edge = Math.exp(-Math.min(a, b) / 0.3);
      const thick = 0.34 + 0.6 * edge + 1.3 * rough(a / 1.1, b / 1.1, 2, 21);
      if (chance(i, j, 33) > thick || Math.hypot(x - FIRE.east, z + FIRE.north) < 0.7) continue;
      (tufts[`grass-${1 + Math.floor(chance(i, j, 34) * 2.999)}@near`] ??= []).push([...ahead([x, CORNER.high - 0.06 - 0.1 * edge, z]), 6.28 * chance(i, j, 35), 0.055 + 0.075 * chance(i, j, 36) ** 2 + 0.07 * edge]);
    }
  for (const [kind, stands] of Object.entries(tufts)) out.grown(kind, stands);

  const lamps = LANTERNS.map(([x, z]) => ahead([x, lawn(x, z) + 1.4, z]));
  out.save({
    lanterns: lamps,
    castle: CASTLE_FIRES.map(ahead),
    guard: [ahead([FIRE.east, CORNER.high + FIRE.tall + 0.22, -FIRE.north])],
  });
  said('written');
}

// ---------------------------------------------------------------- the light on it

/** The lights: the open sky, the glow before the sun, the moon ahead, two suns behind the viewer, the garden's lamps, the castle's own fires, and the guard's. */
const LIGHTS = [
  { name: 'sky', kind: 'sky', rays: 96 },
  { name: 'dawn', kind: 'glow', side: sideOf(76), rays: 80 },
  { name: 'moon', kind: 'far', side: sideOf(MOONLIGHT[0]), up: MOONLIGHT[1], wide: 1.2, rays: 80 },
  { name: 'sun1', kind: 'far', side: sideOf(SUNS[0][0]), up: SUNS[0][1], wide: 1, rays: 64 },
  { name: 'sun2', kind: 'far', side: sideOf(SUNS[1][0]), up: SUNS[1][1], rays: 64 },
  { name: 'lanterns', kind: 'lanterns', size: 0.3, reach: 4, rays: 160 },
  { name: 'castle', kind: 'castle', size: 0.35, reach: 6, rays: 128 },
  { name: 'guard', kind: 'guard', size: 0.22, reach: 2, rays: 128 },
] as const;

/** The two pictures, and how much smaller they are for a rough look. */
const views = (small: boolean) => {
  const by = small ? 4 : 1;
  return [
    { name: 'far', shape: 'flat', ...FAR, wide: FAR.wide / by, high: FAR.high / by, share: small ? 0.25 : 1 },
    { name: 'near', shape: 'flat', ...NEAR, wide: NEAR.wide / by, high: Math.round(NEAR.high / by), share: small ? 0.25 : 1 },
  ] as const;
};

function paint(small: boolean, only: readonly string[]): void {
  if (!existsSync(join(SCENE, 'plants.blend')) || !only.length) runBlender('bake_crane.py', 'plants', SCENE);
  for (const view of views(small)) {
    if (only.length && !only.includes(view.name)) continue;
    const out = join(CACHE, small ? `rough-${view.name}` : view.name);
    mkdirSync(out, { recursive: true });
    const job = { ...view, out, glossy: 2, least: 0.045, lights: LIGHTS.map((l) => ({ ...l, rays: Math.max(8, Math.round(l.rays * view.share)) })) };
    writeFileSync(join(out, 'job.json'), JSON.stringify(job));
    runBlender('bake_crane.py', 'view', SCENE, join(out, 'job.json'));
  }
}

/** Where the scan has a crack in the eaves and a stain on the plaster, and where one tile of the far ridge shines in the moonlight (points of the full pictures). */
const SEAMS: Readonly<Record<string, readonly Seam[]>> = {
  far: [{ along: [[1281, 747], [1323, 747]], wide: 2.6 }],
  near: [
    { along: [[546, 590], [540, 598], [545, 608], [593, 609], [601, 628], [609, 645]], wide: 4.5 },
    { along: [[655, 645], [655, 652]], wide: 3.5 },
    { along: [[1314, 778], [1303, 812], [1289, 886]], wide: 13 },
  ],
};

async function pack(small: boolean): Promise<void> {
  for (const { name, wide, high } of views(small))
    await packed({
      from: join(CACHE, small ? `rough-${name}` : name),
      to: join(LEVEL, 'textures'),
      name,
      wide,
      high,
      reach: REACH,
      light: {
        open: { most: MOST.open, of: [[['sky', 1]], [['dawn', 1]], [['moon', 1]]] },
        sun: { most: MOST.sun, of: [[['sun1', 1]], [['sun2', 1]], [['castle', 1]]] },
        fire: { most: MOST.fire, of: [[['lanterns', 1]], [['guard', 1]], 'cover'] },
      },
      gaps: small ? 6 : 22,
      beyond: small ? 2 : 6,
      seams: small ? [] : SEAMS[name]!,
    });
}

// ---------------------------------------------------------------- the stars

const CATALOGUE = 'http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz';

/** The stars over the castle as a run begins (Bright Star Catalogue): four numbers a star, degrees right of straight ahead and over the horizon, magnitude, colour. */
async function stars(): Promise<void> {
  const known = join(ROOT, '.cache', 'city', 'stars', 'bsc5.dat.gz');
  const file = existsSync(known) ? known : join(CACHE, 'bsc5.dat.gz');
  if (!existsSync(file)) {
    const answer = await fetch(CATALOGUE);
    if (!answer.ok) throw new Error(`${CATALOGUE}: ${answer.status}`);
    writeFileSync(file, Buffer.from(await answer.arrayBuffer()));
  }
  // `julianDay` counts in the calendar of Julius Caesar, thirteen days behind ours; the clocks of Japan are nine hours ahead of Greenwich.
  const day = julianDay(NIGHT.year, NIGHT.month, NIGHT.day, NIGHT.clock - 9) - 13;
  const sky = nightSky({ lat: EARTH.lat, lon: EARTH.lon, day });
  const up = readStars(gunzipSync(readFileSync(file)).toString('latin1'))
    .filter((s) => s.mag <= 5)
    .map((s) => ({ s, at: sky.stands(s.ra, s.dec) }))
    .filter(({ at }) => at[1] > -3)
    .sort((a, b) => a.s.mag - b.s.mag);
  const to = (v: number, k: number): number => Math.round(v * k) / k;
  writeFileSync(join(LEVEL, 'stars.json'), `${JSON.stringify({ stars: up.flatMap(({ s, at }) => [to(sideOf(at[0]), 100), to(at[1], 100), s.mag, to(s.bv, 100)]) })}\n`);
  const ahead = up.filter(({ at }) => Math.abs(sideOf(at[0])) < 45 && at[1] > 0 && at[1] < 24);
  said(`${up.length} stars; ahead: ${ahead.slice(0, 14).map(({ s, at }) => `${s.name} ${s.mag} ${sideOf(at[0]).toFixed(0)}/${at[1].toFixed(0)}`).join(', ')}`);
}

const [step, ...rest] = process.argv.slice(2);
const small = rest.includes('--rough');
const only = rest.filter((r) => !r.startsWith('--'));
if (step === 'scene') await scene();
else if (step === 'paint') paint(small, only);
else if (step === 'pack') await pack(small);
else if (step === 'stars') await stars();
else console.log('scene, paint, pack or stars');
