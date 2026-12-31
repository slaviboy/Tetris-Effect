/**
 * The Moon of the level "Earthlight": Amundsen crater near its south pole as it is seen from the level's eye, out of
 * NASA's own maps of heights, with the sun's way round the horizon worked out for every point; and the sky over it.
 *
 *     node scripts/build-moon.ts maps       fetches heights, the Earth of 25 June 2025, the Milky Way and the stars
 *     node scripts/build-moon.ts ground     lays the maps over one another and digs the small craters
 *     node scripts/build-moon.ts land       draws the ground from the level's eye: colour, slopes, shadows (--rough: small and fast)
 *     node scripts/build-moon.ts dust       where dust lies that can hop, and how high the sunlight goes over it
 *     node scripts/build-moon.ts sky        Milky Way, stars and Earth as the level wants them
 *
 * Run `land dust sky` again whenever the level's `place.ts` moves the viewer, the Earth or the sun. The maps stay in
 * the git-ignored `.cache/moon/`.
 */
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { gunzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import sharp, { type Sharp } from 'sharp';
import { AHEAD, angles, BOUNCES, DAYS, DUST, earthWay, GREAT, HEAVEN, KEYS, keyDay, MARGIN, mapOf, MOST, poleWay, RADIUS, REACH, RIGHT, seen, seenWay, skyWay, SMALL, sunWay, UP, upAt, VIEWS, wayOf, type Way } from '../content/stages/earthlight/place.ts';
import { byte, coded, rooted, said } from './baked-view.ts';
import { HeightMap } from './geotiff.ts';
import { calmed, shaved, dug, Ground, type Level, lot } from './moon-ground.ts';
import { readStars } from './night-sky.ts';
import { ROOT } from './scan.ts';

const CACHE = join(ROOT, '.cache/moon');
const LEVEL = join(ROOT, 'content/stages/earthlight');
const PICTURES = join(LEVEL, 'textures');
const ROUGH = process.argv.includes('--rough') || (workerData as Shared | null)?.rough === true;
const AGENT = { 'user-agent': 'asset-browser/1.0' };
const RAD = Math.PI / 180;
const dot = (a: Way, b: Way): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Way): Way => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

// ---------------------------------------------------------------- the maps

const LOLA = 'https://imbrium.mit.edu/DATA/LOLA_GDR/POLAR/IMG';
/** The map of 20 metres is two gigabytes: only these of its rows are wanted (counted from the north, 60,800 bytes each). */
const ROWS = { from: 15_200 - 3_400, to: 15_200 + 1_200, wide: 30_400 } as const;
const GIBS = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&CRS=EPSG:4326&STYLES=&BBOX=-90,-180,90,180&WIDTH=4096&HEIGHT=2048';
const FILES: Readonly<Record<string, readonly [url: string, range?: string]>> = {
  'ldem-80m.i16': [`${LOLA}/LDEM_80S_80M.IMG`],
  'ldem-20m.i16': [`${LOLA}/LDEM_80S_20M.IMG`, `bytes=${ROWS.from * ROWS.wide * 2}-${ROWS.to * ROWS.wide * 2 - 1}`],
  'amundsen-5m.tif': ['https://pgda.gsfc.nasa.gov/data/LOLA_5mpp/NPB/NPB_final_adj_5mpp_surf.tif'],
  'earth-day.jpg': [`${GIBS}&FORMAT=image/jpeg&LAYERS=VIIRS_NOAA20_CorrectedReflectance_TrueColor&TIME=2025-06-25`],
  'earth-bare.jpg': [`${GIBS}&FORMAT=image/jpeg&LAYERS=BlueMarble_NextGeneration`],
  'earth-night.png': [`${GIBS}&FORMAT=image/png&LAYERS=VIIRS_Black_Marble&TIME=2016-01-01`],
  'milky-way.exr': ['https://svs.gsfc.nasa.gov/vis/a000000/a004800/a004851/milkyway_2020_4k.exr'],
  'bsc5.dat.gz': ['http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz'],
};

async function maps(): Promise<void> {
  mkdirSync(CACHE, { recursive: true });
  for (const [name, [url, range]] of Object.entries(FILES)) {
    const file = join(CACHE, name);
    if (existsSync(file)) continue;
    const answer = await fetch(url, { headers: { ...AGENT, ...(range ? { range } : {}) } });
    if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
    writeFileSync(file, Buffer.from(await answer.arrayBuffer()));
    said(`${name}: ${(statSync(file).size / 1e6).toFixed(0)} MB`);
  }
}

// ---------------------------------------------------------------- the ground

interface Told {
  readonly res: number;
  readonly west: number;
  readonly north: number;
  readonly wide: number;
  readonly high: number;
}
const told = (x: readonly [number, number], y: readonly [number, number], res: number): Told => ({ res, west: x[0], north: y[1], wide: Math.round((x[1] - x[0]) / res), high: Math.round((y[1] - y[0]) / res) });

/** Some rows and columns of a map of whole numbers (half metres), as heights. */
function cut(file: string, wide: number, res: number, firstRow: number, x: readonly [number, number], y: readonly [number, number]): Level {
  const t = told(x, y, res);
  // The middle of column c lies (c + 0.5 - wide / 2) points east of the pole, that of row r (wide / 2 - r - 0.5) north.
  const [c0, r0] = [Math.round(x[0] / res + wide / 2 - 0.5), Math.round(wide / 2 - 0.5 - y[1] / res)];
  const h = new Float32Array(t.wide * t.high);
  const row = Buffer.alloc(t.wide * 2);
  const fd = openSync(file, 'r');
  for (let j = 0; j < t.high; j++) {
    readSync(fd, row, 0, row.length, ((r0 + j - firstRow) * wide + c0) * 2);
    for (let i = 0; i < t.wide; i++) h[j * t.wide + i] = row.readInt16LE(i * 2) * 0.5;
  }
  closeSync(fd);
  return { ...t, west: (c0 + 0.5 - wide / 2) * res, north: (wide / 2 - r0 - 0.5) * res, h };
}

/** From where the viewer looks at it, the finest first. */
const EXTENTS: readonly (readonly [x: readonly [number, number], y: readonly [number, number], res: number])[] = [
  [[169_500, 182_500], [0, 10_500], 2.5],
  [[150_000, 192_000], [-8_000, 28_000], 6],
  [[112_000, 252_000], [-23_000, 67_000], 20],
  [[20_000, 300_000], [-150_000, 300_000], 80],
];

async function ground(): Promise<void> {
  const far = cut(join(CACHE, 'ldem-80m.i16'), 7_600, 80, 0, ...(EXTENTS[3]!.slice(0, 2) as [[number, number], [number, number]]));
  const middle = cut(join(CACHE, 'ldem-20m.i16'), ROWS.wide, 20, ROWS.from, ...(EXTENTS[2]!.slice(0, 2) as [[number, number], [number, number]]));
  said(`the tracks' dashes: ${calmed(middle)} points of the map of 20 m, ${calmed(far)} of that of 80 m; towers: ${shaved(middle, 130, 12)}`);
  const map = await HeightMap.open(((bytes) => async (from: number, to: number) => bytes.subarray(from, to + 1))(readFileSync(join(CACHE, 'amundsen-5m.tif'))));
  const near = await map.window(map.west + (map.wide * map.res) / 2, map.north - (map.high * map.res) / 2, (map.wide * map.res) / 2);
  const fine: Level = { res: near.res, west: near.west + near.res / 2, north: near.north - near.res / 2, wide: near.wide, high: near.high, h: near.h };
  said(`towers in the map of 5 m: ${shaved(fine, 90, 9)} of ${fine.h.length} points`);
  // Both maps come from the same instrument, but the fine one was laid out anew: it lies a little higher or lower.
  const coarse = new Ground([middle, far]);
  let [sum, n] = [0, 0];
  for (let j = 100; j < fine.high; j += 40) for (let i = 100; i < fine.wide; i += 40, n++) sum += fine.h[j * fine.wide + i]! - coarse.at(fine.west + i * fine.res, fine.north - j * fine.res, 20);
  const off = sum / n;
  said(`the map of 5 m lies ${off.toFixed(1)} m off the others`);
  const own = new Ground([fine]);
  /** 1 well inside the fine map, 0 at its edge. */
  const inside = (x: number, y: number): number => {
    const d = Math.min(x - fine.west, fine.west + fine.wide * fine.res - x, fine.north - y, y - fine.north + fine.high * fine.res) - 30;
    return Math.min(1, Math.max(0, d / 900));
  };
  const base = (x: number, y: number): number => {
    const k = inside(x, y);
    const c = k < 1 ? coarse.at(x, y) : 0;
    return k > 0 ? c * (1 - k) + (own.at(x, y) - off) * k : c;
  };
  const save = (name: string, l: Level, bright?: Float32Array): void => {
    const { h, ...rest } = l;
    writeFileSync(join(CACHE, `ground-${name}.f32`), Buffer.from(h.buffer, h.byteOffset, h.byteLength));
    if (bright) writeFileSync(join(CACHE, `bright-${name}.f32`), Buffer.from(bright.buffer, bright.byteOffset, bright.byteLength));
    writeFileSync(join(CACHE, `ground-${name}.json`), JSON.stringify(rest));
  };
  for (const i of [0, 1]) {
    const t = told(...EXTENTS[i]!);
    const l: Level = { ...t, h: new Float32Array(t.wide * t.high) };
    for (let r = 0; r < t.high; r++) for (let c = 0; c < t.wide; c++) l.h[r * t.wide + c] = base(t.west + c * t.res, t.north - r * t.res);
    // What the instrument could not tell, whose tracks lie some thirty metres apart (in the fine map less): craters up to seventy metres wide.
    const bright = dug(l, 5, 90, (x, y, r) => {
      const known = inside(x, y);
      return known > 0.5 ? Math.min(1, Math.max(0, (24 - r) / 14)) : Math.min(1, Math.max(0, (48 - r) / 20));
    });
    save(String(i), l, bright);
    said(`map ${i}: ${t.wide} x ${t.high} points of ${t.res} m`);
  }
  save('2', middle);
  save('3', far);
}

function readGround(shared: boolean): { ground: Ground; bright: Level[]; buffers: SharedArrayBuffer[] } {
  const buffers: SharedArrayBuffer[] = [];
  const read = (name: string): Float32Array => {
    const b = readFileSync(join(CACHE, name));
    const s = new SharedArrayBuffer(b.length);
    new Uint8Array(s).set(b);
    if (shared) buffers.push(s);
    return new Float32Array(s);
  };
  const metas = [0, 1, 2, 3].map((i) => JSON.parse(readFileSync(join(CACHE, `ground-${i}.json`), 'utf8')) as Told);
  const levels = metas.map((m, i) => ({ ...m, h: read(`ground-${i}.f32`) }));
  const bright = [0, 1].map((i) => ({ ...metas[i]!, h: read(`bright-${i}.f32`) }));
  return { ground: new Ground(levels), bright, buffers };
}

// ---------------------------------------------------------------- the land as it is seen

type Name = keyof typeof VIEWS;
const sizeOf = (name: Name): readonly [number, number] => {
  const { wide, high } = VIEWS[name];
  return ROUGH ? [wide / 4, high / 4] : [wide, high];
};
/** The direction one looks at a place of a picture (0..1 across and down): right, up, towards the viewer. */
function lookAt(name: Name, u: number, v: number): Way {
  const { from, to } = VIEWS[name];
  const y = to - v * (to - from);
  if (name === 'ahead') return [(u * 2 - 1) * VIEWS.ahead.side, y, -1];
  const a = (u - 0.5) * 2 * Math.PI;
  return [Math.sin(a), y, -Math.cos(a)];
}

/** What a stripe of a picture keeps: colour and cover, slope, the light of the Earth, the sun's margins, distance; and where each point lies. */
interface Stripe {
  readonly from: number;
  readonly to: number;
  readonly paint: Float32Array;
  readonly cover: Float32Array;
  readonly lean: Float32Array;
  readonly earth: Float32Array;
  readonly open: Float32Array;
  readonly suns: Float32Array;
  readonly bounce: Float32Array;
  readonly far: Float32Array;
}

/** How a ray goes on over the ground from under the eye: places of the map in one direction. */
function pathOf(way: Way): (d: number) => readonly [number, number] {
  const flat = poleWay(unit([way[0], 0, way[2]]));
  return (d) => {
    const a = d / RADIUS;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return mapOf([UP[0] * c + flat[0] * s, UP[1] * c + flat[1] * s, UP[2] * c + flat[2] * s]);
  };
}

const SUNS = Array.from({ length: KEYS }, (_, k) => sunWay(keyDay(k)));
const EARTHWARD = earthWay();

/** The step on the map from a place towards something in the sky, and how steep the way up to it is there. */
function towards(x: number, y: number, w: Way): readonly [dx: number, dy: number, tangent: number] {
  const u = upAt(x, y);
  const s = dot(w, u);
  const t = unit([w[0] - s * u[0], w[1] - s * u[1], w[2] - s * u[2]]);
  // On the map: the difference of two places a kilometre apart.
  const a = 1000 / RADIUS;
  const [p, q] = mapOf([u[0] + t[0] * a, u[1] + t[1] * a, u[2] + t[2] * a]);
  const l = Math.hypot(p - x, q - y);
  return [(p - x) / l, (q - y) / l, s / Math.sqrt(1 - s * s)];
}

/** Straight out of the ground, in the pole's frame; `scale`: over how many metres. */
function normalAt(g: Ground, x: number, y: number, scale: number): Way {
  const e = Math.max(scale, 1);
  const [gx, gy] = [(g.at(x + e, y, e * 0.7) - g.at(x - e, y, e * 0.7)) / (2 * e), (g.at(x, y + e, e * 0.7) - g.at(x, y - e, e * 0.7)) / (2 * e)];
  const u = upAt(x, y);
  const [ex, ey] = [unit([1 - u[0] * u[0], -u[0] * u[1], -u[0] * u[2]]), unit([-u[0] * u[1], 1 - u[1] * u[1], -u[1] * u[2]])];
  return unit([u[0] - gx * ex[0] - gy * ey[0], u[1] - gx * ex[1] - gy * ey[1], u[2] - gx * ex[2] - gy * ey[2]]);
}

/** How bright the sun makes a place of the ground, for the light it throws back: maps of 120 metres for three hours. */
interface Lit {
  readonly res: number;
  readonly west: number;
  readonly north: number;
  readonly wide: number;
  readonly high: number;
  readonly h: Float32Array;
}
const LIT = told([100_000, 250_000], [-40_000, 90_000], 120);

/** A soft noise 0..1 with hills `size` metres wide. */
function cloudy(x: number, y: number, size: number, k: number): number {
  const [c, r] = [x / size, y / size];
  const [i, j] = [Math.floor(c), Math.floor(r)];
  const s = (t: number): number => t * t * (3 - 2 * t);
  const [u, v] = [s(c - i), s(r - j)];
  return (lot(i, j, k) * (1 - u) + lot(i + 1, j, k) * u) * (1 - v) + (lot(i, j + 1, k) * (1 - u) + lot(i + 1, j + 1, k) * u) * v;
}

/** One stripe of columns of a picture. Every point is the mean of three by three. */
function stripe(name: Name, from: number, to: number, g: Ground, bright: readonly Level[], lit: readonly Lit[]): Stripe {
  const [wide, high] = sizeOf(name);
  const many = (to - from) * high;
  const out: Stripe = { from, to, paint: new Float32Array(many), cover: new Float32Array(many), lean: new Float32Array(many * 3), earth: new Float32Array(many), open: new Float32Array(many), suns: new Float32Array(many * KEYS), bounce: new Float32Array(many * 3), far: new Float32Array(many) };
  const FINE = name === 'ahead' ? 3 : 2;
  const rows = high * FINE;
  const view = VIEWS[name];
  const perPoint = (view.to - view.from) / rows;
  const [px, py, pd] = [new Float64Array(rows * FINE), new Float64Array(rows * FINE), new Float64Array(rows * FINE)];
  const across = name === 'ahead' ? (2 * VIEWS.ahead.side) / wide : (2 * Math.PI) / wide;
  for (let i = from; i < to; i++) {
    pd.fill(0);
    for (let a = 0; a < FINE; a++) {
      const way = lookAt(name, (i + (a + 0.5) / FINE) / wide, 0);
      const level = Math.hypot(way[0], way[2]);
      const path = pathOf(way);
      // Up from the bottom of the column: every place that stands higher than all before it is seen.
      let row = rows - 1;
      let [lastD, lastY] = [0, -Infinity];
      const reach = 190_000;
      for (let d = 600; d < reach && row >= 0; d += Math.max(2, d * (ROUGH ? 0.0016 : 0.0005))) {
        const [x, y] = path(d);
        const s = seen(x, y, g.at(x, y, d * across * 0.5));
        const steep = (s[1] / Math.hypot(s[0], s[2])) * level;
        while (row >= 0) {
          const want = view.to - (row + 0.5) * perPoint;
          if (steep < want) break;
          const t = lastY === -Infinity ? 1 : Math.min(1, Math.max(0, (want - lastY) / Math.max(1e-9, steep - lastY)));
          const q = lastD + (d - lastD) * t;
          const [mx, my] = path(q);
          const k = row * FINE + a;
          [px[k], py[k], pd[k]] = [mx, my, q];
          row--;
        }
        [lastD, lastY] = [d, steep];
      }
    }
    for (let j = 0; j < high; j++) {
      const k = (i - from) * high + j;
      let n = 0;
      let [albedo, dist] = [0, 0];
      const lean = [0, 0, 0];
      let best = -1;
      for (let q = 0; q < FINE * FINE; q++) {
        const at = (j * FINE + Math.floor(q / FINE)) * FINE + (q % FINE);
        const d = pd[at]!;
        if (d === 0) continue;
        n++;
        if (best < 0 || q === (FINE * FINE) >> 1) best = at;
        const [x, y] = [px[at]!, py[at]!];
        const foot = Math.max(1.6, d * across * 0.5);
        const normal = normalAt(g, x, y, foot);
        for (let c = 0; c < 3; c++) lean[c]! += normal[c]!;
        // Old ground is dark; where it is steep the dust slides off and fresh stone shows; young craters are bright.
        const steep = 1 - dot(normal, upAt(x, y));
        let young = 0;
        for (const l of bright) {
          const c = Math.round((x - l.west) / l.res);
          const r = Math.round((l.north - y) / l.res);
          if (c >= 0 && r >= 0 && c < l.wide && r < l.high) {
            young = l.h[r * l.wide + c]!;
            break;
          }
        }
        const stains = cloudy(x, y, 5200, 1) * 0.5 + cloudy(x, y, 1100, 2) * 0.3 + cloudy(x, y, 230, 3) * 0.2;
        albedo += 0.145 * (0.84 + 0.32 * stains) * (1 + Math.min(0.75, steep * 5)) + 0.1 * young ** 1.6;
        dist += 1 / d;
      }
      out.cover[k] = n / (FINE * FINE);
      if (n === 0) continue;
      out.paint[k] = albedo / n;
      const normal = unit(lean as unknown as Way);
      out.lean.set([dot(normal, RIGHT), dot(normal, UP), -dot(normal, AHEAD)], k * 3);
      out.far[k] = n / dist;
      const [x, y, d] = [px[best]!, py[best]!, pd[best]!];
      const foot = Math.max(3, d * across * 1.2);
      const h = g.at(x, y, foot * 0.5) + foot * 0.02;
      const [ex, ey, et] = towards(x, y, EARTHWARD);
      const hidden = Math.atan(g.rise(x, y, h, ex, ey, foot)) / RAD;
      // The Earth is two degrees across: its light comes and goes softly.
      out.earth[k] = Math.min(1, Math.max(0, (Math.atan(et) / RAD - hidden) / 2 + 0.5));
      for (let s = 0; s < KEYS; s++) {
        const [dx, dy, t] = towards(x, y, SUNS[s]!);
        const m = Math.atan(t) / RAD - Math.atan(g.rise(x, y, h, dx, dy, foot, 90_000, 1.06)) / RAD;
        out.suns[k * KEYS + s] = Math.min(MARGIN, Math.max(-MARGIN, m));
      }
    }
    // The light from round about: how much of the black sky is open, and what lit slopes throw back. Every fourth row is enough.
    for (let j = 0; j < high; j += 4) {
      const k = (i - from) * high + j;
      const at = (j * FINE + (FINE >> 1)) * FINE + (FINE >> 1);
      let open = 1;
      const thrown = [0, 0, 0];
      if (i % 4 === 0 && pd[at]! > 0) {
        const [x, y, d] = [px[at]!, py[at]!, pd[at]!];
        const foot = Math.max(8, d * across * 3);
        const h = g.at(x, y, foot * 0.5);
        const normal = normalAt(g, x, y, foot);
        const u = upAt(x, y);
        open = 0;
        const ROUNDS = 16;
        for (let a = 0; a < ROUNDS; a++) {
          const phi = ((a + lot(i, j, 5)) / ROUNDS) * 2 * Math.PI;
          const [dx, dy] = [Math.sin(phi), Math.cos(phi)];
          const flat = unit([dx - u[0] * (dx * u[0] + dy * u[1]), dy - u[1] * (dx * u[0] + dy * u[1]), -u[2] * (dx * u[0] + dy * u[1])]);
          const [up, side] = [dot(normal, u), dot(normal, flat)];
          // From the ground itself up to where it hides the sky.
          let horizon = Math.atan2(-side, up);
          for (let r = foot, step = foot; r < 70_000; r += step) {
            const [qx, qy] = [x + dx * r, y + dy * r];
            const e = Math.atan((g.at(qx, qy, step * 0.5) - h) / r - r / (2 * RADIUS));
            if (e > horizon) {
              const mid = (e + horizon) / 2;
              const weight = Math.max(0, up * Math.sin(mid) + side * Math.cos(mid)) * Math.cos(mid) * (e - horizon) * ((2 * Math.PI) / ROUNDS) / Math.PI;
              const [c, w] = [Math.round((qx - LIT.west) / LIT.res), Math.round((LIT.north - qy) / LIT.res)];
              if (c >= 0 && w >= 0 && c < LIT.wide && w < LIT.high) for (let s = 0; s < 3; s++) thrown[s]! += (lit[s]?.h[w * LIT.wide + c] ?? 0) * weight;
              horizon = e;
            }
            step = Math.max(foot, r * 0.14);
          }
          const [e0, e1] = [Math.max(horizon, 0), Math.PI / 2];
          open += ((up * (Math.sin(e1) ** 2 - Math.sin(e0) ** 2)) / 2 + (side * (e1 - e0 + (Math.sin(2 * e1) - Math.sin(2 * e0)) / 2)) / 2) * (2 / ROUNDS);
        }
      }
      for (let q = 0; q < 4 && j + q < high; q++) {
        out.open[k + q] = open;
        out.bounce.set(thrown, (k + q) * 3);
      }
    }
  }
  return out;
}

/** Rows of a map of how bright the sun makes the ground at one of the three hours. */
function litRows(g: Ground, day: number, from: number, to: number): Float32Array {
  const out = new Float32Array((to - from) * LIT.wide);
  const w = sunWay(day);
  for (let j = from; j < to; j++)
    for (let i = 0; i < LIT.wide; i++) {
      const [x, y] = [LIT.west + i * LIT.res, LIT.north - j * LIT.res];
      const h = g.at(x, y, 60);
      const n = normalAt(g, x, y, 60);
      const facing = dot(n, w);
      if (facing <= 0) continue;
      const [dx, dy, t] = towards(x, y, w);
      const free = (Math.atan(t) - Math.atan(g.rise(x, y, h, dx, dy, 120, 90_000, 1.08))) / RAD;
      out[(j - from) * LIT.wide + i] = facing * Math.min(1, Math.max(0, free / 0.53 + 0.5));
    }
  return out;
}

type Job = { readonly kind: 'stripe'; readonly name: Name; readonly from: number; readonly to: number } | { readonly kind: 'lit'; readonly hour: number; readonly from: number; readonly to: number };
interface Shared {
  readonly metas: readonly Told[];
  readonly buffers: readonly SharedArrayBuffer[];
  readonly lit: readonly SharedArrayBuffer[];
  readonly rough: boolean;
}

function work(): void {
  const { metas, buffers, lit } = workerData as Shared;
  const g = new Ground(metas.map((m, i) => ({ ...m, h: new Float32Array(buffers[i]!) })));
  const bright = [0, 1].map((i) => ({ ...metas[i]!, h: new Float32Array(buffers[4 + i]!) }));
  const lights = lit.map((b) => ({ ...LIT, h: new Float32Array(b) }));
  parentPort!.on('message', (job: Job) => {
    if (job.kind === 'lit') lights[job.hour]!.h.set(litRows(g, BOUNCES[job.hour]!, job.from, job.to), job.from * LIT.wide);
    parentPort!.postMessage(job.kind === 'lit' ? null : stripe(job.name, job.from, job.to, g, bright, lights));
  });
}

/** Gives jobs to as many hands as the machine can spare. */
async function shared<T>(workers: readonly Worker[], jobs: Job[], done: (answer: T) => void): Promise<void> {
  await Promise.all(
    workers.map(async (w) => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const mine = job;
        done(await new Promise<T>((yes, no) => {
          w.once('message', yes);
          w.once('error', no);
          w.postMessage(mine);
        }));
        w.removeAllListeners('error');
      }
    }),
  );
}

/** Numbers that go on a little over the edge of what is known, so that no picture darkens where the land ends. */
function carried(v: Float32Array, channels: number, wide: number, high: number, known: (k: number) => boolean): Float32Array {
  const out = Float32Array.from(v);
  for (let i = 0; i < wide; i++) {
    // The sky lies over the land in every column: its first point goes up.
    let j = high - 1;
    while (j >= 0 && known(j * wide + i)) j--;
    for (let q = j; q >= 0; q--) for (let c = 0; c < channels; c++) out[(q * wide + i) * channels + c] = j + 1 < high ? v[((j + 1) * wide + i) * channels + c]! : 0;
  }
  return out;
}

async function land(): Promise<void> {
  const { ground: g, buffers } = readGround(true);
  const litBuffers = BOUNCES.map(() => new SharedArrayBuffer(LIT.wide * LIT.high * 4));
  const metas = g.levels.map(({ h: _, ...m }) => m);
  const hands = Math.max(2, Math.min(12, Number(process.env.HANDS ?? availableParallelism() - 4)));
  const workers = Array.from({ length: hands }, () => new Worker(new URL(import.meta.url), { workerData: { metas, buffers, lit: litBuffers, rough: ROUGH } satisfies Shared }));
  said(`${hands} hands`);
  const rows: Job[] = BOUNCES.flatMap((_, hour) => Array.from({ length: Math.ceil(LIT.high / 40) }, (_n, i) => ({ kind: 'lit' as const, hour, from: i * 40, to: Math.min(LIT.high, (i + 1) * 40) })));
  await shared(workers, rows, () => undefined);
  said('what the sun lights at three hours');
  mkdirSync(PICTURES, { recursive: true });
  for (const name of Object.keys(VIEWS) as Name[]) {
    const [wide, high] = sizeOf(name);
    const all = wide * high;
    const whole = { paint: new Float32Array(all), cover: new Float32Array(all), lean: new Float32Array(all * 3), earth: new Float32Array(all), open: new Float32Array(all), suns: new Float32Array(all * KEYS), bounce: new Float32Array(all * 3), far: new Float32Array(all) };
    const each = 32;
    const jobs: Job[] = Array.from({ length: Math.ceil(wide / each) }, (_, i) => ({ kind: 'stripe' as const, name, from: i * each, to: Math.min(wide, (i + 1) * each) }));
    await shared<Stripe>(workers, jobs, (s) => {
      for (const kind of ['paint', 'cover', 'lean', 'earth', 'open', 'suns', 'bounce', 'far'] as const) {
        const channels = kind === 'lean' || kind === 'bounce' ? 3 : kind === 'suns' ? KEYS : 1;
        for (let i = s.from; i < s.to; i++) for (let j = 0; j < high; j++) for (let c = 0; c < channels; c++) whole[kind][(j * wide + i) * channels + c] = s[kind][((i - s.from) * high + j) * channels + c]!;
      }
    });
    // What was worked out for every fourth column goes to those beside it.
    for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) if (i % 4) {
      const [k, a] = [j * wide + i, j * wide + i - (i % 4)];
      const b = Math.min(wide - 4, i - (i % 4) + 4) + j * wide;
      const t = (i % 4) / 4;
      const pick = whole.far[k]! && Math.abs(Math.log((whole.far[a]! || 1) / whole.far[k]!)) < Math.abs(Math.log((whole.far[b]! || 1) / whole.far[k]!));
      const ok = whole.far[a]! && whole.far[b]! && Math.abs(whole.far[a]! / whole.far[b]! - 1) < 0.15;
      whole.open[k] = ok ? whole.open[a]! * (1 - t) + whole.open[b]! * t : pick ? whole.open[a]! : whole.open[b]!;
      for (let c = 0; c < 3; c++) whole.bounce[k * 3 + c] = ok ? whole.bounce[a * 3 + c]! * (1 - t) + whole.bounce[b * 3 + c]! * t : pick ? whole.bounce[a * 3 + c]! : whole.bounce[b * 3 + c]!;
    }
    said(`${name}: ${wide} x ${high} points looked at`);
    const known = (k: number): boolean => whole.cover[k]! > 0.02;
    const [paint, lean, earth, open, suns, bounce, far] = (['paint', 'lean', 'earth', 'open', 'suns', 'bounce', 'far'] as const).map((k) => carried(whole[k], k === 'lean' || k === 'bounce' ? 3 : k === 'suns' ? KEYS : 1, wide, high, known)) as [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array];
    const write = async (kind: string, value: (k: number, c: number) => number, half = false): Promise<void> => {
      const [w, h] = half ? [wide / 2, high / 2] : [wide, high];
      const b = Buffer.alloc(w * h * 3);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let c = 0; c < 3; c++) {
        const k = j * w + i;
        if (!half) b[k * 3 + c] = value(k, c);
        else {
          const a = (j * 2 * wide + i * 2);
          b[k * 3 + c] = Math.round((value(a, c) + value(a + 1, c) + value(a + wide, c) + value(a + wide + 1, c)) / 4);
        }
      }
      const file = join(PICTURES, `${name}-${kind}.webp`);
      await sharp(b, { raw: { width: w, height: h, channels: 3 } }).webp({ lossless: true, nearLossless: kind !== 'place', quality: kind === 'place' ? 100 : kind.startsWith('sun') ? 20 : 40, effort: 4 }).toFile(file);
      said(`  ${name}-${kind}: ${(statSync(file).size / 1e6).toFixed(2)} MB`);
    };
    // How bright the ground is, how much of the Earth it sees, and what is land at all.
    await write('paint', (k, c) => byte(c === 0 ? rooted(paint[k]!, MOST.paint) : c === 1 ? earth[k]! : whole.cover[k]!));
    // Which way it leans (right, towards the viewer), and how much of the sky is open over it.
    await write('lean', (k, c) => byte(c === 0 ? lean[k * 3]! * 0.5 + 0.5 : c === 1 ? lean[k * 3 + 2]! * 0.5 + 0.5 : open[k]!));
    for (let p = 0; p < KEYS / 3; p++) await write(`sun-${p + 1}`, (k, c) => byte((suns[k * KEYS + p * 3 + c]! / MARGIN) * 0.5 + 0.5));
    await write('bounce', (k, c) => byte(rooted(bounce[k * 3 + c]!, MOST.bounce)), true);
    await write('place', (k, c) => {
      const v = far[k]! > 0 ? coded(far[k]!, REACH) : 65535;
      return c === 0 ? v >> 8 : c === 1 ? v & 255 : 0;
    });
    // For the looks of who builds: how it will look at some hours.
    await proof(name, wide, high, { paint, cover: whole.cover, lean, earth, open, suns, bounce });
  }
  await Promise.all(workers.map((w) => w.terminate()));
}

/** A sheet with the land at a few hours, roughly as the level shows it. */
async function proof(name: Name, wide: number, high: number, w: Readonly<Record<'paint' | 'cover' | 'lean' | 'earth' | 'open' | 'suns' | 'bounce', Float32Array>>): Promise<void> {
  const hours = [0, 2.2, 3.2, 4.4, 6, 8.4];
  const sheets: Buffer[] = [];
  for (const day of hours) {
    const b = Buffer.alloc(wide * high * 3);
    const s = seenWay(sunWay(day));
    const e = seenWay(EARTHWARD);
    const at = ((day - DAYS[0]) / (DAYS[1] - DAYS[0])) * (KEYS - 1);
    const [i0, t] = [Math.min(KEYS - 2, Math.floor(at)), at - Math.min(KEYS - 2, Math.floor(at))];
    for (let k = 0; k < wide * high; k++) {
      if (w.cover[k]! <= 0) continue;
      const n: Way = [w.lean[k * 3]!, w.lean[k * 3 + 1]!, w.lean[k * 3 + 2]!];
      const v = unit(lookAt(name, ((k % wide) + 0.5) / wide, (Math.floor(k / wide) + 0.5) / high).map((q) => -q) as unknown as Way);
      const shade = (l: Way): number => {
        const [a, c] = [dot(n, l), Math.max(0.03, dot(n, v))];
        return a <= 0 ? 0 : (2 * a) / (a + c) * (0.5 + 0.5 * Math.max(0, dot(v, l)) ** 2);
      };
      const m = w.suns[k * KEYS + i0]! * (1 - t) + w.suns[k * KEYS + i0 + 1]! * t;
      const sun = shade(s) * Math.min(1, Math.max(0, m / 0.53 + 0.5));
      const blue = shade(e) * w.earth[k]!;
      const back = w.bounce[k * 3 + (day < 3.6 ? 0 : day < 6.4 ? 1 : 2)]!;
      const p = w.paint[k]! / 0.15;
      const c = [p * (sun * 0.62 + back * 0.5 + blue * 0.05 + w.open[k]! * 0.004), p * (sun * 0.58 + back * 0.47 + blue * 0.1 + w.open[k]! * 0.007), p * (sun * 0.51 + back * 0.43 + blue * 0.21 + w.open[k]! * 0.014)];
      for (let q = 0; q < 3; q++) b[k * 3 + q] = byte(Math.max(0, c[q]!) ** (1 / 2.2) * w.cover[k]!);
    }
    sheets.push(await sharp(b, { raw: { width: wide, height: high, channels: 3 } }).png().toBuffer());
  }
  const show = name === 'ahead' ? 1400 : 2000;
  const tall = Math.round((show * high) / wide);
  const small = await Promise.all(sheets.map((s) => sharp(s).resize(show, tall).toBuffer()));
  const cols = name === 'ahead' ? 2 : 1;
  const file = join(CACHE, `proof-${name}.jpg`);
  await sharp({ create: { width: show * cols, height: tall * Math.ceil(small.length / cols), channels: 3, background: '#000' } }).composite(small.map((input, i) => ({ input, left: (i % cols) * show, top: Math.floor(i / cols) * tall }))).jpeg({ quality: 92 }).toFile(file);
  if (name === 'ahead') await sharp(sheets[4]).jpeg({ quality: 94 }).toFile(join(CACHE, 'proof-day.jpg'));
  said(`look at ${file}`);
}
// ---------------------------------------------------------------- the dust

/** The first ground a look meets: its place on the map, or nothing for the sky. */
function groundAt(g: Ground, side: number, rise: number): readonly [x: number, y: number, h: number] | undefined {
  const path = pathOf([Math.sin(side * RAD), 0, -Math.cos(side * RAD)]);
  for (let d = 600; d < 120_000; d += Math.max(4, d * 0.002)) {
    const [x, y] = path(d);
    const h = g.at(x, y);
    const s = seen(x, y, h);
    if (s[1] / Math.hypot(s[0], s[2]) >= rise) return [x, y, h];
  }
  return undefined;
}

/** How high over a place the sunlight goes at each of the hours (metres). */
const shadowsOver = (g: Ground, x: number, y: number, h: number): number[] =>
  SUNS.map((w) => {
    const [dx, dy, t] = towards(x, y, w);
    return Math.min(30_000, Math.round(g.over(x, y, h, dx, dy, t, 60)));
  });

function dust(): void {
  const { ground: g } = readGround(false);
  const places: number[] = [];
  const shadows: number[] = [];
  const put = (at: readonly [number, number, number]): Way => {
    const s = seen(...at);
    places.push(...s.map(Math.round));
    shadows.push(...shadowsOver(g, ...at));
    return s;
  };
  for (const [side, rise] of [...GREAT, ...SMALL]) {
    const at = groundAt(g, side, rise);
    if (!at) throw new Error(`no ground at ${side}, ${rise}`);
    const s = put(at);
    said(`a stone falls ${side} degrees to the right, ${(Math.hypot(...s) / 1000).toFixed(1)} km away; the shadow over it: ${shadows.slice(-KEYS).join(' ')}`);
  }
  // Dust as evenly over the picture as over the land: neither only at the viewer's feet nor only at the horizon.
  let tries = 0;
  for (let n = 0; n < DUST.most; tries++) {
    const side = (lot(tries, 1, 1) * 2 - 1) * 47;
    const rise = -0.5 + 0.49 * lot(tries, 2, 1);
    const at = groundAt(g, side, rise);
    if (!at) continue;
    const s = seen(...at);
    const d = Math.hypot(...s);
    if (d < DUST.near || d > DUST.far || lot(tries, 3, 1) > (d / DUST.far) ** 0.4) continue;
    put(at);
    n++;
  }
  writeFileSync(join(LEVEL, 'dust.json'), `${JSON.stringify({ places, shadows: shadows.map((v) => Math.round(v / 10)) })}\n`);
  said(`${DUST.most} places where dust lies`);
}

// ---------------------------------------------------------------- the sky

async function sky(): Promise<void> {
  // The stars, brighter than the fifth magnitude and a half: no air takes the faint ones away.
  const list = readStars(gunzipSync(readFileSync(join(CACHE, 'bsc5.dat.gz'))).toString('latin1'), -25)
    .filter((s) => s.mag <= 5.4)
    .map((s) => ({ s, at: skyWay(s.ra, s.dec) }))
    .filter(({ at }) => at[2] > Math.sin(-13 * RAD))
    .sort((a, b) => a.s.mag - b.s.mag);
  const to = (v: number, k: number): number => Math.round(v * k) / k;
  const listed = list.map(({ s, at }) => ({ s, at: angles(seenWay(at)) }));
  said(`${listed.length} stars; ahead: ${listed.filter(({ at }) => Math.abs(at[0]) < 45 && at[1] > 0 && at[1] < 24).slice(0, 16).map(({ s, at }) => `${s.name} ${s.mag} ${at[0].toFixed(0)}/${at[1].toFixed(0)}`).join(', ')}`);

  // The Milky Way (NASA's map of the sky by right ascension, 0 in the middle, growing to the left), turned into the sky over the pole.
  const [mw, mh] = [4096, 2048];
  const raw = spawnSync('ffmpeg', ['-v', 'error', '-i', join(CACHE, 'milky-way.exr'), '-f', 'rawvideo', '-pix_fmt', 'gbrpf32le', '-'], { maxBuffer: 2 ** 30 });
  if (raw.status !== 0) throw new Error(raw.stderr.toString());
  const planes = new Float32Array(raw.stdout.buffer.slice(raw.stdout.byteOffset, raw.stdout.byteOffset + raw.stdout.byteLength));
  const at = (c: number, i: number, j: number): number => planes[[2, 0, 1][c]! * mw * mh + Math.min(mh - 1, Math.max(0, j)) * mw + ((i % mw) + mw) % mw]!;
  const [wide, high] = [HEAVEN.wide, HEAVEN.high];
  // For every direction over the pole, the place in the sky: the inverse of `skyWay`, whose three columns are where the axes go.
  const axes = [skyWay(0, 0), skyWay(90, 0), skyWay(0, 90)];
  const b = Buffer.alloc(wide * high * 3);
  for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) {
    const w = wayOf(((i + 0.5) / wide) * 360, HEAVEN.to - ((j + 0.5) / high) * (HEAVEN.to - HEAVEN.from));
    const [x, y, z] = axes.map((a) => dot(a, w)) as [number, number, number];
    const [ra, dec] = [Math.atan2(y, x) / RAD, Math.asin(Math.min(1, Math.max(-1, z))) / RAD];
    const [u, v] = [(0.5 - ra / 360) * mw - 0.5, (0.5 - dec / 180) * mh - 0.5];
    const [p, q] = [Math.floor(u), Math.floor(v)];
    for (let c = 0; c < 3; c++) {
      const value = (at(c, p, q) * (1 - u + p) + at(c, p + 1, q) * (u - p)) * (1 - v + q) + (at(c, p, q + 1) * (1 - u + p) + at(c, p + 1, q + 1) * (u - p)) * (v - q);
      b[(j * wide + i) * 3 + c] = byte(Math.sqrt(Math.max(0, value) / 1.5));
    }
  }
  const save = async (name: string, picture: Sharp, quality: number): Promise<void> => {
    const file = join(PICTURES, `${name}.webp`);
    await picture.webp({ quality, effort: 5, smartSubsample: true }).toFile(file);
    said(`  ${name}: ${(statSync(file).size / 1e6).toFixed(2)} MB`);
  };
  mkdirSync(PICTURES, { recursive: true });
  // Its grain is thousands of stars too faint for a list. In the picture they become a glow, and as many as one can
  // draw are dealt out over it again, the more the brighter it is there: a river of stars instead of a cloud.
  const grain: number[] = [];
  for (let n = 0; grain.length < HEAVEN.grain * 3; n++) {
    const [i, up] = [Math.floor(lot(n, 1, 7) * wide), Math.asin(Math.sin(-13 * RAD) + lot(n, 2, 7) * (Math.sin(HEAVEN.to * RAD) - Math.sin(-13 * RAD))) / RAD];
    const j = Math.min(high - 1, Math.floor(((HEAVEN.to - up) / (HEAVEN.to - HEAVEN.from)) * high));
    const k = (j * wide + i) * 3;
    const light = ((b[k]! + b[k + 1]! + b[k + 2]!) / 765) ** 2;
    if (lot(n, 3, 7) > light * 2.4) continue;
    const at = angles(seenWay(wayOf(((i + lot(n, 4, 7)) / wide) * 360, up)));
    // How bright it is: most of them barely.
    grain.push(to(at[0], 100), to(at[1], 100), to(lot(n, 5, 7) ** 3, 100));
  }
  writeFileSync(join(LEVEL, 'stars.json'), `${JSON.stringify({ stars: listed.flatMap(({ s, at }) => [to(at[0], 100), to(at[1], 100), s.mag, to(s.bv, 100)]), grain })}\n`);
  await save('milky-way', sharp(b, { raw: { width: wide, height: high, channels: 3 } }).blur(1.2), 88);

  // The Earth of that day. In its south the sun did not rise then, and the satellite saw nothing: there lies the bare map.
  const [ew, eh] = [2048, 1024];
  const [day, bare, night] = await Promise.all(['earth-day.jpg', 'earth-bare.jpg', 'earth-night.png'].map((f) => sharp(join(CACHE, f)).removeAlpha().resize(ew, eh, { kernel: 'lanczos3' }).raw().toBuffer())) as [Buffer, Buffer, Buffer];
  const [light, lamps] = [Buffer.alloc(ew * eh * 3), Buffer.alloc(ew * eh * 3)];
  for (let j = 0; j < eh; j++) for (let i = 0; i < ew; i++) {
    const k = (j * ew + i) * 3;
    const lat = 90 - ((j + 0.5) / eh) * 180;
    const seenThen = Math.min(1, Math.max(0, (lat + 52) / 5)) * (day[k]! + day[k + 1]! + day[k + 2]! > 6 || lat > -40 ? 1 : 0);
    for (let c = 0; c < 3; c++) light[k + c] = Math.round(day[k + c]! * seenThen + (bare[k + c]! * 0.7 + 60) * (1 - seenThen));
    // Of the night only the lamps: the map has the land in a dark blue.
    const lamp = Math.max(0, night[k]! - 0.92 * night[k + 2]! - 3);
    lamps[k] = Math.min(255, lamp * 5);
    lamps[k + 1] = Math.min(255, lamp * 3.6);
    lamps[k + 2] = Math.min(255, lamp * 1.9);
  }
  await save('earth-day', sharp(light, { raw: { width: ew, height: eh, channels: 3 } }), 82);
  await save('earth-night', sharp(lamps, { raw: { width: ew, height: eh, channels: 3 } }).resize(1024, 512), 80);
}

// ---------------------------------------------------------------- what to do

if (!isMainThread) work();
else {
  const steps = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const all: Readonly<Record<string, () => Promise<void> | void>> = { maps, ground, land, dust, sky };
  if (steps.length === 0 || steps.some((s) => !all[s])) console.log('maps, ground, land, dust or sky');
  else for (const s of steps) await all[s]!();
}
