/**
 * "Folded Sky": Crater Lake in Oregon as it is seen from the level's eye, half a kilometre over the water, drawn once as
 * pictures of numbers that the level lights live; and the same land once more as the lake mirrors it.
 *
 *     node scripts/build-crater.ts maps               the survey's maps of it: heights, photographs, the heights of the trees
 *     node scripts/build-crater.ts scene              the land and its trees, for Blender
 *     node scripts/build-crater.ts paint [--rough]    Blender works out the light on it, one light at a time
 *     node scripts/build-crater.ts pack [--rough]     its results as the level's pictures
 *     node scripts/build-crater.ts stars              the stars over the lake before that October morning
 *     node scripts/build-crater.ts crane              the paper crane that a QUAD sends up
 *
 * What is real: every height (U.S. Geological Survey, a point to each metre), every colour of the ground (its aerial
 * photographs), and every tree in its place and as tall as it is (Oregon's survey from the air). What is not: which
 * kind of tree it is. All these maps are in the public domain. Run `scene paint pack` again whenever the level's
 * `place.ts` moves the viewer or a light.
 */
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import sharp from 'sharp';
import { BEARING, EARTH, GRID, LAKE, MOONS, MOST, NIGHT, OVER, REACH, seen, sideOf, SUNS, VIEWER, VIEWS } from '../content/stages/folded-sky/place.ts';
import { floats, type Net, packed, type Place, runBlender, said, SceneFolder, type Stand } from './baked-view.ts';
import { type Albedo, evened, litBy, paperIn, PAPERS, tops } from './crater-shape.ts';
import { type Bytes, HeightMap, heightIn, type HeightWindow, onServer } from './geotiff.ts';
import { julianDay, nightSky, readStars } from './night-sky.ts';
import { joined, modelOf, readScan, ROOT, simpler, writeModel } from './scan.ts';
import { chance } from './watch-shape.ts';

const CACHE = join(ROOT, '.cache', 'crater');
const SQUARES = join(CACHE, 'squares');
const SCENE = join(CACHE, 'scene');
const LEVEL = join(ROOT, 'content/stages/folded-sky');
const RAD = Math.PI / 180;

/** From the map to Blender's metres: x right, y ahead, z up, the eye at nothing. */
const ahead = (east: number, north: number, high: number): Place => {
  const p = seen(east, north, high);
  return [p[0], -p[2], p[1]];
};

// ---------------------------------------------------------------- the grid of the maps

const [TURN_COS, TURN_SIN] = [Math.cos(GRID.turned * RAD), Math.sin(GRID.turned * RAD)];
/** From the grid of the survey's maps to metres east and north of the middle of the lake, and back. */
const fromGrid = (x: number, y: number): readonly [east: number, north: number] => {
  const [a, b] = [x - GRID.east, y - GRID.north];
  return [a * TURN_COS - b * TURN_SIN, a * TURN_SIN + b * TURN_COS];
};
const toGrid = (east: number, north: number): readonly [x: number, y: number] => [GRID.east + east * TURN_COS + north * TURN_SIN, GRID.north - east * TURN_SIN + north * TURN_COS];

/** Metres of a square of the fine maps, and how far round the lake the coarse one reaches from its middle. */
const SIDE = 500;
const COARSE = { half: 8000, res: 6 } as const;
/** The squares that show from the eye, by their numbers in the grid (its metres divided by `SIDE`), and how near each comes. */
type Square = readonly [x: number, y: number, near: number];

const onDisk = (file: string): Bytes => async (from, to) => {
  const open = openSync(file, 'r');
  try {
    const out = Buffer.alloc(Math.min(to, statSync(file).size - 1) - from + 1);
    readSync(open, out, 0, out.length, from);
    return out;
  } finally {
    closeSync(open);
  }
};

/** Heights round the lake, a point to every six metres, the first row in the north. */
function coarse(): (east: number, north: number) => number {
  const wide = Math.round((2 * COARSE.half) / COARSE.res);
  const w: HeightWindow = { res: COARSE.res, west: -COARSE.half, north: COARSE.half, wide, high: wide, h: floats(join(CACHE, 'crater-lake-6m.f32')) };
  return (east, north) => heightIn(w, east, north);
}

/** Which squares of the fine maps the viewer sees: the ground, or a tree that may stand on it. */
function squares(high: (east: number, north: number) => number): Square[] {
  const got = new Map<string, [number, number, number]>();
  const reach = Math.atan(VIEWS.ahead.side) / RAD + 1.5;
  for (let side = -reach; side < reach; side += 0.05) {
    const a = (BEARING + side) * RAD;
    let top = -Infinity;
    for (let d = 700; d < 9000; d *= 1.0006) {
      const [e, n] = [VIEWER.east + Math.sin(a) * d, VIEWER.north + Math.cos(a) * d];
      if (Math.abs(e) > COARSE.half - 10 || Math.abs(n) > COARSE.half - 10) break;
      const h = high(e, n);
      if (h < LAKE + 1) continue;
      const rise = (up: number): number => ahead(e, n, h + up)[2] / d;
      if (rise(12) >= top) {
        const [x, y] = toGrid(e, n).map((v) => Math.floor(v / SIDE)) as [number, number];
        const known = got.get(`${x}-${y}`);
        if (!known) got.set(`${x}-${y}`, [x, y, d]);
        else known[2] = Math.min(known[2], d);
      }
      top = Math.max(top, rise(0));
    }
  }
  return [...got.values()];
}

// ---------------------------------------------------------------- the maps

const PHOTOS = 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage';
const OVERVIEW = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export';
const TREES = 'https://gis.dogami.oregon.gov/arcgis/rest/services/lidar/CANOPY_HEIGHT_MODEL_MOSAIC/ImageServer/exportImage';
const HEIGHTS = 'https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/OR_SouthEast_D22/TIFF/USGS_1M_10_';
const ELEVATION = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage';
const COUNTRY = 72_000;

/** One answer of a public server, kept; what is there already is not asked for again. */
async function kept(file: string, url: string, good: (b: Buffer) => boolean): Promise<boolean> {
  if (existsSync(file) && good(readFileSync(file))) return true;
  for (let tries = 1; tries <= 5; tries++) {
    try {
      const answer = await fetch(url, { headers: { 'User-Agent': 'asset-browser/1.0' }, signal: AbortSignal.timeout(110_000) });
      const b = Buffer.from(await answer.arrayBuffer());
      if (answer.ok && good(b)) {
        writeFileSync(file, b);
        return true;
      }
    } catch {
      // Asked again below.
    }
    await new Promise((r) => setTimeout(r, 3000 * tries));
  }
  console.log(`  not to be had: ${file}`);
  return false;
}
const isJpeg = (b: Buffer): boolean => b.length > 1000 && b[0] === 0xff && b[1] === 0xd8;
const isTiff = (b: Buffer): boolean => b.length > 1000 && b[0] === 0x49 && b[1] === 0x49;

async function maps(): Promise<void> {
  mkdirSync(join(CACHE, 'heights'), { recursive: true });
  mkdirSync(SQUARES, { recursive: true });
  const box = (x0: number, y0: number, x1: number, y1: number, srid: number, size: number): string => `bbox=${x0},${y0},${x1},${y1}&bboxSR=${srid}&imageSR=${srid}&size=${size},${size}`;
  const whole = join(CACHE, 'crater-lake-6m.f32');
  if (!existsSync(whole)) {
    // Straight north, and metres are metres: a plane laid against the earth in the middle of the lake.
    const sr = encodeURIComponent(JSON.stringify({ wkt: `PROJCS["lake",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Azimuthal_Equidistant"],PARAMETER["False_Easting",0.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",${EARTH.lon}],PARAMETER["Latitude_Of_Origin",${EARTH.lat}],UNIT["Meter",1.0]]` }));
    const side = Math.round((2 * COARSE.half) / COARSE.res);
    const file = join(CACHE, 'crater-lake-6m.tif');
    const h = COARSE.half;
    if (!(await kept(file, `${ELEVATION}?bbox=${-h},${-h},${h},${h}&bboxSR=${sr}&imageSR=${sr}&size=${side},${side}&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image`, isTiff))) throw new Error('no heights');
    const map = await HeightMap.open(onDisk(file));
    const w = await map.window(0, 0, h);
    writeFileSync(whole, Buffer.from(w.h.buffer, w.h.byteOffset, w.h.byteLength));
  }
  const near = squares(coarse());
  writeFileSync(join(CACHE, 'squares.json'), JSON.stringify(near));
  said(`${near.length} squares of ${SIDE} m show`);
  for (const [name, half, size] of [['round', 8500, 4096], ['country', COUNTRY, 2048]] as const)
    await kept(join(CACHE, `${name}.jpg`), `${OVERVIEW}?${box(GRID.east - half, GRID.north - half, GRID.east + half, GRID.north + half, 26910, size)}&format=jpg&f=image`, isJpeg);
  for (const t of ['x56y476', 'x57y476']) {
    const file = join(CACHE, 'heights', `${t}.tif`);
    if (!existsSync(file)) throw new Error(`${file} is missing: ${HEIGHTS}${t}_OR_SouthEast_D22.tif`);
  }
  const todo = near.flatMap(([x, y]): (readonly [file: string, url: string, good: (b: Buffer) => boolean])[] => {
    const at = box(x * SIDE, y * SIDE, (x + 1) * SIDE, (y + 1) * SIDE, 26910, 0).replace(/&size=.*/, '');
    return [
      [join(SQUARES, `${x}-${y}.jpg`), `${PHOTOS}?${at}&size=1000,1000&format=jpg&compressionQuality=92&f=image`, isJpeg],
      [join(SQUARES, `${x}-${y}.tif`), `${TREES}?${at}&size=${SIDE},${SIDE}&format=tiff&pixelType=F32&interpolation=RSP_BilinearInterpolation&f=image`, isTiff],
    ];
  });
  const work = async (): Promise<void> => {
    for (let job = todo.shift(); job; job = todo.shift()) await kept(job[0], job[1], job[2]);
  };
  await Promise.all([work(), work(), work()]);
  said('maps');
}

// ---------------------------------------------------------------- the land

/** Squares of points as triangles, without those that `keep` leaves out; points nobody needs are left out as well. */
function sheet(wide: number, high: number, at: (i: number, j: number) => readonly [place: Place, u: number, v: number] | null, keep: (a: number, b: number, c: number) => boolean = () => true): Net {
  const fresh = new Int32Array(wide * high).fill(-1);
  const got: (readonly [place: Place, u: number, v: number] | null)[] = [];
  for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) got.push(at(i, j));
  const [place, uv, index]: [number[], number[], number[]] = [[], [], []];
  const put = (k: number): number => {
    if (fresh[k]! < 0) {
      fresh[k] = place.length / 3;
      const [p, u, v] = got[k]!;
      place.push(...p);
      uv.push(u, v);
    }
    return fresh[k]!;
  };
  for (let j = 0; j < high - 1; j++)
    for (let i = 0; i < wide - 1; i++) {
      const k = j * wide + i;
      // The first row lies in the north: seen from above the corners go round against the clock.
      for (const [a, b, c] of [[k, k + wide, k + 1], [k + 1, k + wide, k + wide + 1]] as const) if (got[a] && got[b] && got[c] && keep(a, b, c)) index.push(put(a), put(b), put(c));
    }
  return { place: Float32Array.from(place), uv: Float32Array.from(uv), index: Uint32Array.from(index) };
}

/** Everything a square of the fine maps tells: heights, trees and its photograph. */
async function square(tiles: ReadonlyMap<string, HeightMap>, [x, y]: Square): Promise<{ readonly h: HeightWindow; readonly trees: Float32Array; readonly photo: Buffer }> {
  const tile = tiles.get(x * SIDE < 570_000 ? 'x56y476' : 'x57y476')!;
  const h = await tile.window((x + 0.5) * SIDE, (y + 0.5) * SIDE, SIDE / 2);
  const map = await HeightMap.open(onDisk(join(SQUARES, `${x}-${y}.tif`)));
  // It counts in feet; what is higher than any tree there is a cliff.
  const trees = (await map.window((x + 0.5) * SIDE, (y + 0.5) * SIDE, SIDE / 2)).h.map((v) => (Number.isFinite(v) && v > 0 && v < 160 ? v * 0.3048 : 0));
  const photo = await sharp(join(SQUARES, `${x}-${y}.jpg`)).removeAlpha().raw().toBuffer();
  return { h, trees, photo };
}

/** The trees: three firs, which one a tree is told by its place. */
const KINDS = ['fir-1', 'fir-2', 'fir-3'] as const;

async function scene(): Promise<void> {
  const high = coarse();
  const near = JSON.parse(readFileSync(join(CACHE, 'squares.json'), 'utf8')) as Square[];
  const known = new Set(near.map(([x, y]) => `${x}-${y}`));
  const out = new SceneFolder(SCENE);
  const tiles = new Map<string, HeightMap>();
  for (const t of ['x56y476', 'x57y476']) tiles.set(t, await HeightMap.open(onDisk(join(CACHE, 'heights', `${t}.tif`))));

  // The photographs have a summer's sunlight in them, which came from one side: what of it can be told is taken out.
  const all = [];
  for (const s of near) all.push({ s, ...(await square(tiles, s)) });
  const sun: Albedo = litBy(all, LAKE + 1);
  said(`the photographs' light: ${sun.level.toFixed(3)} on level ground, ${sun.by.map((v) => v.toFixed(3)).join(' and ')} more where it faces east and north`);

  const stands: Record<string, Stand[]> = {};
  let trees = 0;
  let last = 0;
  for (const { s, h, trees: tall, photo } of all) {
    const [x, y, near_] = s;
    const name = `${x}-${y}`;
    const file = join(SCENE, `ground-${name}.jpg`);
    await sharp(evened(photo, h, tall, sun), { raw: { width: 1000, height: 1000, channels: 3 } }).jpeg({ quality: 94 }).toFile(file);
    const step = near_ < 2400 ? 1 : near_ < 4600 ? 2 : 4;
    const n = SIDE / step + 1;
    const high_ = new Float32Array((n + 2) ** 2);
    const net = sheet(
      n + 2,
      n + 2,
      (i, j) => {
        // The outermost row hangs down behind its neighbours: no crack shows between two squares.
        const [a, b] = [Math.min(n - 1, Math.max(0, i - 1)), Math.min(n - 1, Math.max(0, j - 1))];
        const rim = a !== i - 1 || b !== j - 1;
        const [gx, gy] = [x * SIDE + a * step, (y + 1) * SIDE - b * step];
        const up = heightIn(h, gx, gy);
        high_[j * (n + 2) + i] = up;
        return [ahead(...fromGrid(gx, gy), Math.max(LAKE - 0.4, up - (rim ? 9 : 0))), (a * step) / SIDE, (b * step) / SIDE];
      },
      (a, b, c) => Math.max(high_[a]!, high_[b]!, high_[c]!) > LAKE + 0.35,
    );
    if (!net.index.length) continue;
    out.net(`ground-${name}`, 'ground', { ...net, pictures: [file], which: new Uint32Array(net.index.length / 3) });
    for (const [i, j, t] of tops(tall, SIDE)) {
      const [gx, gy] = [x * SIDE + i + 0.5, (y + 1) * SIDE - j - 0.5];
      const up = heightIn(h, gx, gy);
      if (up < LAKE + 0.6) continue;
      const kind = KINDS[Math.floor(chance(i + x * 7, j + y * 3, 5) * 2.999)]!;
      (stands[kind] ??= []).push([...ahead(...fromGrid(gx, gy), up - 0.3), 6.28 * chance(i, j, 6), t * 1.04 + 0.3, 0.05 * (chance(i, j, 7) - 0.5), 0.05 * (chance(i, j, 8) - 0.5)]);
      trees++;
    }
    last++;
  }
  for (const [kind, those] of Object.entries(stands)) out.grown(kind, those);
  said(`${last} squares, ${trees} trees`);

  // The rest of the crater: what throws its shadow on the land ahead, and what stands behind the viewer.
  const step = 16;
  const n = (2 * COARSE.half) / step + 1;
  const covered = (east: number, north: number, by: number): boolean => [[-by, -by], [by, -by], [-by, by], [by, by]].every(([a, b]) => known.has(toGrid(east + a!, north + b!).map((v) => Math.floor(v / SIDE)).join('-')));
  const round = new Float32Array(n * n);
  const crater = sheet(
    n,
    n,
    (i, j) => {
      const [e, b] = [-COARSE.half + i * step, COARSE.half - j * step];
      const up = high(e, b);
      round[j * n + i] = up;
      const [gx, gy] = toGrid(e, b);
      return covered(e, b, 2 * step) ? null : [ahead(e, b, Math.max(LAKE - 0.4, up) - (covered(e, b, 0) ? 3 : 0)), (gx - GRID.east + 8500) / 17_000, 1 - (gy - GRID.north + 8500) / 17_000];
    },
    (a, b, c) => Math.max(round[a]!, round[b]!, round[c]!) > LAKE + 0.35,
  );
  out.net('crater', 'ground', { ...crater, pictures: [join(CACHE, 'round.jpg')], which: new Uint32Array(crater.index.length / 3) });

  // And the country round it as far as one can see, column by column.
  const country = await countryside();
  const [columns, grow] = [1440, 1.0125];
  const [first, rows] = [COARSE.half * 0.97, Math.ceil(Math.log(COUNTRY / (COARSE.half * 0.97)) / Math.log(grow)) - 2];
  const fan = sheet(columns + 1, rows, (i, j) => {
    const a = ((i * 360) / columns) * RAD;
    const r = first * grow ** (rows - 1 - j);
    const [e, b] = [Math.sin(a) * r, Math.cos(a) * r];
    const under = Math.max(Math.abs(e), Math.abs(b)) < COARSE.half - 40;
    const [gx, gy] = toGrid(e, b);
    return [ahead(e, b, country(e, b) - (under ? 160 : 0)), (gx - GRID.east + COUNTRY) / (2 * COUNTRY), 1 - (gy - GRID.north + COUNTRY) / (2 * COUNTRY)];
  });
  out.net('country', 'country', { ...fan, pictures: [join(CACHE, 'country.jpg')], which: new Uint32Array(fan.index.length / 3) });
  out.save({ lake: -OVER });
  said('written');
}

/** Heights out to the horizon: nine tiles of the world's map, every third point. */
async function countryside(): Promise<(east: number, north: number) => number> {
  const [TILE, SKIP] = [3600, 3];
  const side = TILE / SKIP;
  const all = new Map<string, HeightWindow>();
  for (const lat of [42, 43])
    for (const lon of [122, 123]) {
      const file = join(CACHE, 'heights', `${lat}-${lon}.f32`);
      if (!existsSync(file)) {
        const name = `Copernicus_DSM_COG_10_N${lat}_00_W${lon}_00_DEM`;
        const w = await (await HeightMap.open(onServer(`https://copernicus-dem-30m.s3.amazonaws.com/${name}/${name}.tif`))).window(-lon + 0.5, lat + 0.5, 0.5);
        const small = Float32Array.from({ length: side * side }, (_, k) => w.h[(Math.floor(k / side) * SKIP + 1) * w.wide + (k % side) * SKIP + 1]!);
        writeFileSync(file, Buffer.from(small.buffer));
      }
      all.set(`${lat},${-lon}`, { res: SKIP / TILE, west: -lon, north: lat + 1, wide: side, high: side, h: floats(file) });
    }
  const p = EARTH.lat * RAD;
  const [mx, my] = [111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p), 111132.92 - 559.82 * Math.cos(2 * p)];
  return (east, north) => {
    const [lon, lat] = [EARTH.lon + east / mx, EARTH.lat + north / my];
    const w = all.get(`${Math.min(43, Math.max(42, Math.floor(lat)))},${Math.min(-122, Math.max(-123, Math.floor(lon)))}`)!;
    return heightIn(w, lon, lat);
  };
}

// ---------------------------------------------------------------- the light on it

/** The lights: the open sky, the glow in the east before the sun, the moon on its way down in the west, and four suns behind the viewer. */
const LIGHTS = [
  { name: 'sky', kind: 'sky', rays: 72 },
  { name: 'dawn', kind: 'glow', side: sideOf(108), strength: 3.2, narrow: 2.2, rays: 72 },
  ...MOONS.map(([side, up], k) => ({ name: `moon${k + 1}`, kind: 'far', side, up, wide: 1.2, rays: 48 })),
  ...SUNS.map(([side, up], k) => ({ name: `sun${k + 1}`, kind: 'far', side, up, rays: 48 })),
] as const;

const SMALLER = 4;
type View = keyof typeof VIEWS;
const views = (small: boolean) =>
  (Object.keys(VIEWS) as View[]).map((name) => {
    const v = VIEWS[name];
    return { name, shape: 'side' in v ? 'flat' : 'round', mirror: name === 'below' || name === 'under', ...v, wide: v.wide / (small ? SMALLER : 1), high: v.high / (small ? SMALLER : 1) };
  });

function paint(small: boolean, only: readonly string[]): void {
  if (!existsSync(join(SCENE, 'plants.blend'))) runBlender('bake_crater.py', 'plants', SCENE);
  for (const view of views(small)) {
    if (only.length && !only.includes(view.name)) continue;
    const out = join(CACHE, small ? `rough-${view.name}` : view.name);
    mkdirSync(out, { recursive: true });
    const job = {
      ...view,
      out,
      least: 0.02,
      // The mirrored land is seen from the eye's own image under the water; what lies under the surface is not in its way.
      ...(view.mirror ? { down: 2 * OVER, above: -OVER + 0.05 } : {}),
      lights: LIGHTS.map((l) => ({ ...l, rays: Math.max(8, Math.round(l.rays * (small ? 0.4 : 1))) })),
    };
    writeFileSync(join(out, 'job.json'), JSON.stringify(job));
    runBlender('bake_crater.py', 'view', SCENE, join(out, 'job.json'));
  }
}

async function pack(small: boolean): Promise<void> {
  for (const { name, wide, high } of views(small)) {
    await packed({
      from: join(CACHE, small ? `rough-${name}` : name),
      to: join(LEVEL, 'textures'),
      name,
      wide,
      high,
      reach: REACH,
      light: {
        open: { most: MOST.open, of: [[['sky', 1]], [['dawn', 1]], [['moon1', 1]]] },
        sun: { most: MOST.sun, of: [[['sun1', 1]], [['sun2', 1]], [['sun3', 1]]] },
        last: { most: MOST.sun, of: ['cover', [['sun4', 1]], [['moon2', 1]]] },
      },
      gaps: 2,
      beyond: 1,
    });
    // Nothing here is so near that the eye's own small movements would show it: the picture for them is not needed.
    rmSync(join(LEVEL, 'textures', `${name}-near.webp`));
  }
  await shallows();
}

/** How near the shore a place of the lake is, over the picture ahead: there its blue turns green. 0 far out .. 1 at the water's edge. */
async function shallows(): Promise<void> {
  const high = coarse();
  const [wide, long, res] = [1280, 1280, 8];
  // Metres to the nearest land for every eight metres of the lake: twice over the map, from both corners.
  const far = new Float32Array(wide * long);
  const [west, north] = [-5120, 5120];
  for (let k = 0; k < far.length; k++) far[k] = high(west + ((k % wide) + 0.5) * res, north - (Math.floor(k / wide) + 0.5) * res) > LAKE + 0.35 ? 0 : 1e6;
  const pass = (from: number, by: number): void => {
    for (let n = 0, k = from; n < far.length; n++, k += by) {
      const [i, j] = [k % wide, Math.floor(k / wide)];
      for (const [a, b] of [[-1, 0], [0, -1], [-1, -1], [1, -1]] as const) {
        const [x, y] = [i + a * by, j + b * by];
        if (x >= 0 && x < wide && y >= 0 && y < long) far[k] = Math.min(far[k]!, far[y * wide + x]! + res * Math.hypot(a, b));
      }
    }
  };
  pass(0, 1);
  pass(far.length - 1, -1);
  const [w, h] = [1024, 256];
  const { side, from, to } = VIEWS.ahead;
  const out = Buffer.alloc(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const [x, rise] = [((i + 0.5) / w) * 2 * side - side, to - ((j + 0.5) / h) * (to - from)];
      if (rise > -0.05) continue;
      const deep = OVER / -rise;
      const [sin, cos] = [Math.sin(BEARING * RAD), Math.cos(BEARING * RAD)];
      const [e, n] = [VIEWER.east + deep * (sin + x * cos), VIEWER.north + deep * (cos - x * sin)];
      const k = Math.floor((north - n) / res) * wide + Math.floor((e - west) / res);
      const d = far[k] ?? 1e6;
      out[j * w + i] = Math.round(255 * Math.min(1, 0.75 * Math.exp(-d / 26) + 0.3 * Math.exp(-d / 110)));
    }
  const file = join(LEVEL, 'textures', 'shallows.webp');
  await sharp(out, { raw: { width: w, height: h, channels: 1 } }).webp({ quality: 88 }).toFile(file);
  said(`shallows: ${(statSync(file).size / 1e3).toFixed(0)} kB`);
}

// ---------------------------------------------------------------- the stars

const CATALOGUE = 'http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz';

/** The stars over the lake as a run begins (Bright Star Catalogue): four numbers a star, degrees right of straight ahead and over the horizon, magnitude, colour. */
async function stars(): Promise<void> {
  const file = join(CACHE, 'bsc5.dat.gz');
  if (!existsSync(file)) {
    const answer = await fetch(CATALOGUE);
    if (!answer.ok) throw new Error(`${CATALOGUE}: ${answer.status}`);
    writeFileSync(file, Buffer.from(await answer.arrayBuffer()));
  }
  // `julianDay` counts in the calendar of Julius Caesar, thirteen days behind ours; the clocks there were seven hours behind Greenwich.
  const day = julianDay(NIGHT.year, NIGHT.month, NIGHT.day, NIGHT.clock + 7) - 13;
  const sky = nightSky({ lat: EARTH.lat, lon: EARTH.lon, day });
  const up = readStars(gunzipSync(readFileSync(file)).toString('latin1'))
    .filter((s) => s.mag <= 5)
    .map((s) => ({ s, at: sky.stands(s.ra, s.dec) }))
    .filter(({ at }) => at[1] > -3)
    .sort((a, b) => a.s.mag - b.s.mag);
  const to = (v: number, k: number): number => Math.round(v * k) / k;
  writeFileSync(join(LEVEL, 'stars.json'), `${JSON.stringify({ stars: up.flatMap(({ s, at }) => [to(sideOf(at[0]), 100), to(at[1], 100), s.mag, to(s.bv, 100)]) })}\n`);
  const front = up.filter(({ at }) => Math.abs(sideOf(at[0])) < 45 && at[1] > 0 && at[1] < 24);
  said(`${up.length} stars; ahead: ${front.slice(0, 14).map(({ s, at }) => `${s.name} ${s.mag} ${sideOf(at[0]).toFixed(0)}/${at[1].toFixed(0)}`).join(', ')}`);
}

// ---------------------------------------------------------------- the crane

/** The model's own turn: its wings lie along a line that many degrees round from its x. */
const WINGS = 154.5;
/** A picture of paper is that wide; four of them, two by two, make the model's. */
const PAPER = 512;

/** A folded crane out of a scan: its head towards -z, its wings along x and one metre wide from tip to tip; and the paper it is made of in four colours. */
async function crane(): Promise<void> {
  const { soup, pictures } = readScan('origami-crane');
  const whole = joined(soup);
  const [sin, cos] = [Math.sin(WINGS * RAD), Math.cos(WINGS * RAD)];
  const turned = (v: Float32Array): Float32Array => {
    const out = new Float32Array(v.length);
    for (let i = 0; i < v.length; i += 3) out.set([v[i]! * cos + v[i + 2]! * sin, v[i + 1]!, v[i + 2]! * cos - v[i]! * sin], i);
    return out;
  };
  const [position, normal] = [turned(whole.position), turned(whole.normal)];
  const reach = (axis: number): readonly [number, number] => {
    let [least, most] = [Infinity, -Infinity];
    for (let i = axis; i < position.length; i += 3) [least, most] = [Math.min(least, position[i]!), Math.max(most, position[i]!)];
    return [least, most];
  };
  const [x, y, z] = [reach(0), reach(1), reach(2)];
  const metre = 1 / (x[1] - x[0]);
  // The wings' line is a third of its height under the tail's tip: that is where it turns.
  const middle = [(x[0] + x[1]) / 2, y[0] + (y[1] - y[0]) * 0.42, (z[0] + z[1]) / 2];
  for (let i = 0; i < position.length; i++) position[i] = (position[i]! - middle[i % 3]!) * metre;
  const small = await simpler({ position, normal, uv: whole.uv, index: whole.index }, 1500, 0.02, [0.3, 0.6]);
  const { doc, put } = modelOf();
  put('crane', { ...small, picture: new Uint8Array(small.index.length / 3) }, 'paper');
  const paper = await sharp(pictures[0]!).resize(PAPER, PAPER).removeAlpha().raw().toBuffer();
  const all = Buffer.alloc(PAPER * PAPER * 4 * 3);
  PAPERS.forEach((kind, k) => {
    const one = paperIn(paper, kind);
    for (let j = 0; j < PAPER; j++) one.copy(all, (((k >> 1) * PAPER + j) * 2 + (k & 1)) * PAPER * 3, j * PAPER * 3, (j + 1) * PAPER * 3);
  });
  const map = doc.createTexture('paper').setImage(await sharp(all, { raw: { width: 2 * PAPER, height: 2 * PAPER, channels: 3 } }).webp({ quality: 84, effort: 5 }).toBuffer()).setMimeType('image/webp');
  const [material] = doc.getRoot().listMaterials();
  material!.setBaseColorTexture(map).setMetallicFactor(0).setRoughnessFactor(1).setDoubleSided(true);
  await writeModel(doc, join(ROOT, 'content/shared/creatures/paper-crane.glb'));
  said(`the crane: ${small.index.length / 3} of ${whole.index.length / 3} triangles, never further off than ${(small.off * 100).toFixed(1)} % of its size`);
}

const [step, ...rest] = process.argv.slice(2);
const small = rest.includes('--rough');
const only = rest.filter((r) => !r.startsWith('--'));
if (step === 'maps') await maps();
else if (step === 'scene') await scene();
else if (step === 'paint') paint(small, only);
else if (step === 'pack') await pack(small);
else if (step === 'stars') await stars();
else if (step === 'crane') await crane();
else console.log('maps, scene, paint, pack, stars or crane');
