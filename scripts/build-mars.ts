/**
 * Builds the level "Morning on Mars" out of what has really been there: the great canyon out of the heights
 * the U.S. Geological Survey made from photographs taken in orbit, the ground at the viewer's feet out of
 * scans made from the rover's own photographs, and NASA's own models of the rover and its helicopter.
 *
 *   node scripts/build-mars.ts look      a quick view of the canyon, into test-results/mars/
 *   node scripts/build-mars.ts try       a quick view of the ground before the canyon, to choose where the scans stand
 *   node scripts/build-mars.ts land      the canyon as pictures (`reliefDome`): slope, light, distance
 *   node scripts/build-mars.ts ground    the ground: its picture, the way it faces, what stands before the sun, its shape
 *   node scripts/build-mars.ts light     its light alone, once it has been built
 *   node scripts/build-mars.ts stand     how the rover and the helicopter stand on it (`ground` does this too)
 *   node scripts/build-mars.ts rover     Perseverance, and the shade under it
 *   node scripts/build-mars.ts copter    Ingenuity, and the shade under it
 *
 * Heights are fetched once, a window of each map only, and kept in the git-ignored `.cache/relief/`.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Document } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { COPTER, EYE, METRE, NEAR, NIGHT, ROVER, SUN, UP, VIEW, type Standing } from '../content/stages/morning-on-mars/place.ts';
import { at, fieldOf, type Field } from './eruption-shape.ts';
import { HeightMap, heightIn, onServer, type HeightWindow } from './geotiff.ts';
import { buildCraft, INGENUITY, PERSEVERANCE } from './mars-craft.ts';
import { buildGround, type Ground } from './mars-ground.ts';
import { lightOn, type Lit } from './mars-light.ts';
import { bentAway, carriedOut, DEGREE, evened, laidOver, placeAt, planeUnder, seenAt } from './mars-shape.ts';
import { acrossAt, castRelief, landOf, lookAt, STANDS, type Dem, type Land, type Relief, type ReliefPlace } from './relief-cast.ts';
import { ROOT, writeModel } from './scan.ts';

const CACHE = join(ROOT, '.cache', 'relief');
const LOOK = join(ROOT, 'test-results', 'mars');
const LEVEL = join(ROOT, 'content', 'stages', 'morning-on-mars');

// ---------------------------------------------------------------- the canyon

/** All of Mars, a height every 200 m (in degrees: the map is laid out in them). */
const GLOBE = 'https://planetarymaps.usgs.gov/mosaic/Mars/HRSC_MOLA_Blend/Mars_HRSC_MOLA_BlendDEM_Global_200mp_v2.tif';
/** The narrow maps of the canyon round the viewer, a height every 20 m, out of pairs of photographs by the Context Camera. */
const NARROW = [
  'P16_007430_1727_XN_07S083W__P22_009645_1730_XN_07S083W',
  'P07_003949_1738_XN_06S083W__P08_004305_1732_XI_06S083W',
  'K12_058079_1721_XN_07S081W__K14_058725_1720_XN_08S081W',
  'J06_047279_1723_XN_07S081W__J07_047345_1716_XN_08S081W',
  'G02_018928_1717_XN_08S082W__G03_019350_1717_XN_08S082W',
  'F14_041121_1727_XN_07S083W__J09_048136_1728_XN_07S083W',
  'B01_010146_1738_XI_06S082W__B02_010568_1726_XN_07S082W',
] as const;
const narrowUrl = (id: string): string => `https://astrogeo-ard.s3-us-west-2.amazonaws.com/mars/mro/ctx/controlled/usgs/${id}/${id}_dtm.tif`;

/** The squares the land is made of, from fine to coarse: metres to every side of the viewer, metres between two heights. */
const MAPS = [
  { half: 30_000, res: 20, sharp: true },
  { half: 90_000, res: 40, sharp: true },
  { half: 260_000, res: 200, sharp: false },
] as const;

const COS = Math.cos((VIEW.lat * Math.PI) / 180);
/** Metres east and north of the viewer, as the maps have them: in degrees, and in the metres of the narrow maps (whose degrees are all as long as those of the equator). */
const inDegrees = (x: number, y: number): readonly [number, number] => [VIEW.lon + x / COS / DEGREE, VIEW.lat + y / DEGREE];
const onNarrow = (x: number, y: number): readonly [number, number] => {
  const [lon, lat] = inDegrees(x, y);
  return [lon * DEGREE, lat * DEGREE];
};

const kept = (name: string, n: number): Float32Array | undefined => {
  const file = join(CACHE, `${name}.f32`);
  if (!existsSync(file) || statSync(file).size !== n * 4) return undefined;
  const bytes = readFileSync(file);
  return new Float32Array(bytes.buffer, bytes.byteOffset, n);
};
const keep = (name: string, h: Float32Array): void => {
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(join(CACHE, `${name}.f32`), Buffer.from(h.buffer, h.byteOffset, h.byteLength));
};

/** The soft map of a wide piece round the viewer. */
async function globe(): Promise<HeightWindow> {
  const half = 265_000 / DEGREE;
  const map = await HeightMap.open(onServer(GLOBE));
  const side = Math.round((2 * half) / map.res);
  const from = (v: number): number => Math.floor(v / map.res + 1e-6);
  const place = { res: map.res, west: map.west + from(VIEW.lon - half - map.west) * map.res, north: map.north - from(map.north - VIEW.lat - half) * map.res, wide: side, high: side };
  const known = kept('ius-chasma-globe', side * side);
  if (known) return { ...place, h: known };
  const w = await map.window(VIEW.lon, VIEW.lat, half);
  keep('ius-chasma-globe', w.h);
  console.log(`  fetched the soft map: ${w.wide} x ${w.high} heights`);
  return w;
}

/** A sharp map on the squares of one of ours, NaN where it knows nothing; undefined if it does not reach there at all. */
async function strip(map: HeightMap, half: number, res: number): Promise<Float32Array | undefined> {
  const n = Math.round((2 * half) / res);
  const out = new Float32Array(n * n).fill(NaN);
  // In pieces: a window of ninety kilometres to every side would be larger than all the rest together.
  const piece = 22_500;
  let any = false;
  for (let cy = -half + piece; cy < half; cy += 2 * piece)
    for (let cx = -half + piece; cx < half; cx += 2 * piece) {
      const [east, north] = onNarrow(cx, cy);
      const wide = piece / COS + 200;
      if (east + wide < map.west || east - wide > map.west + map.wide * map.res || north - wide > map.north || north + wide < map.north - map.high * map.res) continue;
      const w = await map.window(east, north, wide);
      for (let j = Math.round((half - cy - piece) / res); j < Math.min(n, Math.round((half - cy + piece) / res)); j++)
        for (let i = Math.round((cx - piece + half) / res); i < Math.min(n, Math.round((cx + piece + half) / res)); i++) {
          const h = heightIn(w, ...onNarrow(-half + (i + 0.5) * res, half - (j + 0.5) * res));
          if (h > -9000 && h < 24_000) {
            out[j * n + i] = h;
            any = true;
          }
        }
    }
  return any ? out : undefined;
}

/** The land round the viewer, metres east and north of them, bent the way Mars is round. */
async function canyon(): Promise<Land> {
  const soft = await globe();
  const maps: Dem[] = [];
  for (const { half, res, sharp: fine } of MAPS) {
    const n = Math.round((2 * half) / res);
    const name = `ius-chasma-${half / 1000}km-${res}m-${VIEW.lat}-${VIEW.lon}`;
    let h = kept(name, n * n);
    if (!h) {
      const under = new Float32Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) under[j * n + i] = heightIn(soft, ...inDegrees(-half + (i + 0.5) * res, half - (j + 0.5) * res));
      h = under;
      if (fine) {
        const strips: Float32Array[] = [];
        for (const id of NARROW) {
          const s = await strip(await HeightMap.open(onServer(narrowUrl(id))), half, res);
          if (s) strips.push(s);
          console.log(`  ${id.slice(0, 26)}: ${s ? `${((s.reduce((c, v) => c + (Number.isNaN(v) ? 0 : 1), 0) / s.length) * 100).toFixed(0)} % of the square` : 'not here'}`);
        }
        const laid = laidOver(under, strips, n, res);
        h = laid.h;
        console.log(`  ${half / 1000} km to every side, ${res} m apart: ${(laid.known * 100).toFixed(0)} % known in detail, ${laid.needles} squares of needles cut out`);
      }
      keep(name, h);
    }
    maps.push({ half, res, n, h });
  }
  const land = landOf(maps);
  return { res: land.res, height: (x, y) => land.height(x, y) - bentAway(Math.hypot(x, y)) };
}

/** What `castRelief` is asked for: the picture is a little finer than the screen, and all of it lies where the player looks. */
const RELIEF: ReliefPlace = {
  name: 'ius-chasma',
  lat: VIEW.lat,
  lon: VIEW.lon,
  maps: [],
  eye: { east: 0, north: 0, up: UP },
  bearing: VIEW.bearing,
  picture: { width: 5120, height: 800, front: 60, share: 0.86, from: -0.05, to: 0.43 },
  sun: SUN,
  moon: NIGHT,
  near: 70,
  far: 200_000,
};

async function land(): Promise<void> {
  const { width, height, pictures, facts } = castRelief(await canyon(), RELIEF, (part) => process.stdout.write(`\r  ${(part * 100).toFixed(0)} %  `));
  mkdirSync(join(LEVEL, 'textures'), { recursive: true });
  let bytes = 0;
  // Twenty metres lie between two heights: the shadows of small cliffs would have straight edges and corners.
  const far = (k: number): number => pictures.place[k * 3]! * 256 + pictures.place[k * 3 + 1]!;
  const isLand = (k: number): boolean => pictures.shape[k * 3 + 2]! > 64;
  const soft = evened(pictures.light, 3, [width, height], 5, (a, b) => isLand(a) && isLand(b) && Math.abs(far(a) - far(b)) < 1200);
  for (const [name, rgb] of Object.entries({ ...pictures, light: soft })) {
    const file = join(LEVEL, 'textures', `relief-${name}.webp`);
    // Three numbers a point that have nothing to do with one another: no codec may mix them as it mixes colours.
    await sharp(rgb, { raw: { width, height, channels: 3 } }).webp({ lossless: true, nearLossless: name !== 'place', quality: name === 'place' ? 100 : 40, effort: 5 }).toFile(file);
    bytes += statSync(file).size;
  }
  writeFileSync(join(LEVEL, 'textures', 'relief.json'), `${JSON.stringify(facts, null, 2)}\n`);
  console.log(`\r  the canyon: ${width} x ${height}, ${(bytes / 1e6).toFixed(1)} MB, the viewer's eye at ${facts.eye.toFixed(0)} m`);
}

async function look(): Promise<void> {
  mkdirSync(LOOK, { recursive: true });
  const real = await canyon();
  for (const [name, rise] of [['low', 9], ['high', 38]] as const) {
    const { data, width, height } = lookAt(real, RELIEF, 1920, rise);
    await sharp(data, { raw: { width, height, channels: 3 } }).jpeg({ quality: 88 }).toFile(join(LOOK, `canyon-${name}.jpg`));
  }
  console.log('  test-results/mars/canyon-*.jpg');
}

// ---------------------------------------------------------------- the ground at the viewer's feet

/** What the game's camera would see, in simple light: the ground before the canyon and a sky. To choose where things stand. */
async function view(g: Ground, r: Relief, file: string, [width, height] = [1920, 810], light = [SUN, 12] as readonly [number, number]): Promise<void> {
  const out = Buffer.alloc(width * height * 3);
  const tall = Math.tan((21 * Math.PI) / 180);
  const [cp, sp] = [Math.cos(Math.PI / 180), Math.sin(Math.PI / 180)];
  const [a, e] = light.map((v) => (v * Math.PI) / 180) as [number, number];
  const sun = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)] as const;
  const f = r.facts;
  const linear = (v: number): number => (v / 255) ** 2.2;
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const [px, py] = [(((i + 0.5) / width) * 2 - 1) * tall * (width / height), (1 - ((j + 0.5) / height) * 2) * tall];
      const [x, y, z] = [px, py * cp - sp, -cp - py * sp];
      const flat = Math.hypot(x, z);
      const rise = y / flat;
      const toSun = Math.max(0, (x * sun[0] + y * sun[1] + z * sun[2]) / Math.hypot(x, y, z));
      const glow = toSun ** 60 * 0.75 + toSun ** 8 * 0.16;
      const sky = [0.3 + glow * 0.75, 0.235 + glow * 0.95, 0.18 + glow * 1.15].map((v) => v * (1.05 - Math.min(0.5, Math.max(0, rise)) * 0.8));
      const c = [...sky];
      const u = Math.floor(acrossAt((Math.atan2(x, -z) * 180) / Math.PI, f.front, f.share) * r.width);
      const v = Math.floor(((f.to - rise) / (f.to - f.from)) * r.height);
      if (v >= 0 && v < r.height && r.pictures.shape[(v * r.width + u) * 3 + 2]! > 64) {
        const o = (v * r.width + u) * 3;
        const [nx, nz] = [r.pictures.shape[o]! / 127.5 - 1, r.pictures.shape[o + 1]! / 127.5 - 1];
        const ny = Math.sqrt(Math.max(0, 1 - nx * nx - nz * nz));
        const free = Math.min(1, Math.max(0, light[1] - (STANDS[0] + (r.pictures.light[o]! / 255) * (STANDS[1] - STANDS[0])) + 0.5));
        const lit = 0.55 * (r.pictures.light[o + 2]! / 255) + 2.2 * Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]) * free;
        const far = f.reach[0] * Math.exp((((r.pictures.place[o]! << 8) + r.pictures.place[o + 1]!) / 65535) * Math.log(f.reach[1] / f.reach[0]));
        const haze = 1 - Math.exp(-far / 26_000);
        [0.2, 0.105, 0.06].forEach((al, q) => (c[q] = al * lit * (1 - haze) + sky[q]! * 0.85 * haze));
      }
      const [gu, gv] = seenAt(g.frame, x / flat, rise, z / flat);
      if (gu >= 0 && gu < g.frame.width && gv >= 0 && gv < g.frame.height) {
        const k = Math.floor(gv) * g.frame.width + Math.floor(gu);
        const [nx, ny, nz] = [g.normal[k * 3]! / 127, g.normal[k * 3 + 1]! / 127, g.normal[k * 3 + 2]! / 127];
        const lit = 0.6 * (0.6 + 0.4 * ny) + 2 * Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]);
        [0, 1, 2].forEach((q) => (c[q] = c[q]! * (1 - g.solid[k]!) + linear(g.rgb[k * 3 + q]!) * lit * [1, 0.84, 0.7][q]! * g.solid[k]!));
      }
      for (let q = 0; q < 3; q++) out[(j * width + i) * 3 + q] = Math.round(255 * Math.min(1, Math.max(0, c[q]!)) ** (1 / 2.2));
    }
  mkdirSync(LOOK, { recursive: true });
  await sharp(out, { raw: { width, height, channels: 3 } }).jpeg({ quality: 88 }).toFile(join(LOOK, file));
  console.log(`  test-results/mars/${file}`);
}

async function attempt(): Promise<void> {
  const g = await buildGround({ frame: { ...NEAR, width: NEAR.width / 2, height: NEAR.height / 2 }, fine: [1, 2], shrink: 2 });
  await view(g, castRelief(await canyon(), { ...RELIEF, picture: { ...RELIEF.picture, width: 2560, height: 400 } }, undefined, 1), 'try.jpg');
  const [, wide] = g.heights as [never, Ground['heights'][number]];
  const low = Buffer.from(wide.v.map((v) => Math.min(255, Math.max(0, (v + 3) * 28))));
  await sharp(low, { raw: { width: wide.wide, height: wide.high, channels: 1 } }).png().toFile(join(LOOK, 'try-heights.png'));
}

const toByte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));

/** Keeps what the light needs, so that it can be worked out again without the ground (`light`). */
function keepLit(g: Lit): void {
  const parts = [g.normal, g.far, g.solid, ...g.heights.map((h) => h.v)];
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(join(CACHE, 'mars-ground-seen.bin'), Buffer.concat(parts.map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))));
  writeFileSync(join(CACHE, 'mars-ground-seen.json'), JSON.stringify({ frame: g.frame, heights: g.heights.map(({ x0, z0, step, wide, high }) => ({ x0, z0, step, wide, high })) }));
}
function keptLit(): Lit {
  const { frame, heights } = JSON.parse(readFileSync(join(CACHE, 'mars-ground-seen.json'), 'utf8')) as { frame: Ground['frame']; heights: Omit<Field, 'v'>[] };
  const file = readFileSync(join(CACHE, 'mars-ground-seen.bin'));
  const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  const n = frame.width * frame.height;
  let at0 = n * 3;
  const floats = (many: number): Float32Array => {
    const own = new Float32Array(bytes.slice(at0, at0 + many * 4));
    at0 += many * 4;
    return own;
  };
  return { frame, normal: new Int8Array(bytes, 0, n * 3), far: floats(n), solid: floats(n), heights: heights.map((h) => ({ ...h, v: floats(h.wide * h.high) })) };
}

const LOSSLESS = { lossless: true, nearLossless: true, quality: 40, effort: 5 } as const;

/** The light alone, once `ground` has been built. */
async function light(g: Lit = keptLit()): Promise<void> {
  const { data, width, height } = lightOn(g);
  await sharp(data, { raw: { width, height, channels: 3 } }).webp(LOSSLESS).toFile(join(LEVEL, 'textures/ground-light.webp'));
}

/** The shape of the ground as the eye sees it: a sheet over every second point of the picture, drawn out to its distance, with as few faces as it needs. */
async function shapeOf(g: Ground, faces: number): Promise<{ readonly position: Float32Array<ArrayBuffer>; readonly index: Uint32Array<ArrayBuffer> }> {
  const { frame } = g;
  const [W, H] = [frame.width / 2, frame.height / 2];
  const near = new Float32Array(W * H).fill(NaN);
  for (let k = 0; k < W * H; k++) {
    let best = Infinity;
    for (const o of [0, 1, frame.width, frame.width + 1].map((q) => Math.floor(k / W) * 2 * frame.width + (k % W) * 2 + q)) if (g.solid[o]! > 0.02) best = Math.min(best, g.far[o]!);
    if (best < Infinity) near[k] = best;
  }
  const out = carriedOut(near, W, H);
  const has = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < W && j < H && out.far[j * W + i]! < 3;
  // A corner lies between four of those points and takes the nearest: so the edge of a stone belongs to the stone.
  const [cw, ch] = [W + 1, H + 1];
  const far = new Float32Array(cw * ch).fill(NaN);
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      let best = Infinity;
      for (const [a, b] of [[i, j], [i - 1, j], [i, j - 1], [i - 1, j - 1]] as const) if (has(a, b)) best = Math.min(best, out.v[b * W + a]!);
      if (best < Infinity) far[j * cw + i] = best;
    }
  const half = { ...frame, width: W, height: H };
  // Measured as the eye does: directions, and the logarithm of the distance, which counts for less beyond the reach of the rover's shadow.
  const warped = new Float32Array(cw * ch * 3);
  for (let k = 0; k < cw * ch; k++) {
    const d = far[k]!;
    if (Number.isNaN(d)) continue;
    warped.set([(((k % cw) / W) * 2 - 1) * frame.side * (Math.PI / 180), (Math.floor(k / cw) / H) * (frame.to - frame.from), Math.log(Math.min(d, 18)) + 0.15 * Math.log(Math.max(d, 18) / 18)], k * 3);
  }
  const index: number[] = [];
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      if (!has(i, j)) continue;
      const [a, b, c, d] = [j * cw + i, j * cw + i + 1, (j + 1) * cw + i, (j + 1) * cw + i + 1];
      // The diagonal that bends less.
      if (Math.abs(warped[a * 3 + 2]! - warped[d * 3 + 2]!) < Math.abs(warped[b * 3 + 2]! - warped[c * 3 + 2]!)) index.push(a, c, d, a, d, b);
      else index.push(a, c, b, b, c, d);
    }
  await MeshoptSimplifier.ready;
  const [kept, error] = MeshoptSimplifier.simplify(Uint32Array.from(index), warped, 3, faces * 3, 0.004, ['ErrorAbsolute']);
  const fresh = new Map<number, number>();
  for (const i of kept) if (!fresh.has(i)) fresh.set(i, fresh.size);
  const position = new Float32Array(fresh.size * 3);
  for (const [i, k] of fresh) {
    const [x, y, z] = placeAt(half, i % cw, Math.floor(i / cw), far[i]!);
    position.set([EYE[0] + x * METRE, EYE[1] + y * METRE, EYE[2] + z * METRE], k * 3);
  }
  console.log(`  its shape: ${(index.length / 3e6).toFixed(1)} million faces, ${Math.round(kept.length / 3)} are enough (to ${(error * 100).toFixed(2)} % of the distance)`);
  return { position, index: Uint32Array.from(kept, (i) => fresh.get(i)!) };
}

async function ground(): Promise<void> {
  const g = await buildGround();
  const { width: W, height: H } = g.frame;
  mkdirSync(join(LEVEL, 'textures'), { recursive: true });
  const size = (name: string): string => `${name}: ${(statSync(join(LEVEL, name)).size / 1e6).toFixed(1)} MB`;
  // The colour, and how solid the ground is there. Where there is none the picture goes on with the nearest colour: a coarser picture of it would else have a dark rim.
  const seen = carriedOut(Float32Array.from(g.solid, (v, k) => (v > 0.1 ? k : NaN)), W, H).v;
  const rgba = Buffer.alloc(W * H * 4);
  for (let k = 0; k < W * H; k++) {
    const o = Number.isNaN(seen[k]!) ? 0 : seen[k]!;
    rgba.set([g.rgb[o * 3]!, g.rgb[o * 3 + 1]!, g.rgb[o * 3 + 2]!, Math.max(1, toByte(g.solid[k]!))], k * 4);
  }
  await sharp(rgba, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 86, alphaQuality: 90, effort: 5, smartSubsample: true }).toFile(join(LEVEL, 'textures/ground-color.webp'));
  // The way it faces, half as fine.
  const [w, h] = [W / 2, H / 2];
  const lean = Buffer.alloc(w * h * 3, 128);
  for (let k = 0; k < w * h; k++) {
    const four = [0, 1, W, W + 1].map((q) => Math.floor(k / w) * 2 * W + (k % w) * 2 + q).filter((o) => g.solid[o]! > 0.02);
    if (!four.length) continue;
    const n = [0, 1, 2].map((q) => four.reduce((s, o) => s + g.normal[o * 3 + q]!, 0));
    const long = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
    lean.set(n.map((v) => toByte((v / long) * 0.5 + 0.5)), k * 3);
  }
  await sharp(lean, { raw: { width: w, height: h, channels: 3 } }).webp(LOSSLESS).toFile(join(LEVEL, 'textures/ground-lean.webp'));
  keepLit(g);
  await light(g);
  console.log(`  ${['textures/ground-color.webp', 'textures/ground-lean.webp', 'textures/ground-light.webp'].map(size).join(', ')}`);
  const shape = await shapeOf(g, 150_000);
  const doc = new Document();
  const buffer = doc.createBuffer();
  const primitive = doc.createPrimitive().setMaterial(doc.createMaterial('ground')).setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(shape.position).setBuffer(buffer)).setIndices(doc.createAccessor().setType('SCALAR').setArray(shape.index).setBuffer(buffer));
  doc.createScene('ground').addChild(doc.createNode('ground').setMesh(doc.createMesh('ground').addPrimitive(primitive)));
  // The corners keep their places: fourteen bits over the whole of it would put steps of five millimetres under the rover's wheels.
  await writeModel(doc, join(LEVEL, 'models/ground.glb'), /^none$/);
  // The heights round the viewer, for what stands and walks there.
  const [, all] = g.heights as [never, Ground['heights'][number]];
  const heights = Buffer.alloc(all.wide * all.high * 2);
  all.v.forEach((v, k) => heights.writeUInt16LE(Math.round(Math.min(65_535, Math.max(0, (v + 8) * 2000))), k * 2));
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(join(CACHE, 'mars-ground-heights.u16'), heights);
  writeFileSync(join(CACHE, 'mars-ground-heights.json'), JSON.stringify({ x0: all.x0, z0: all.z0, step: all.step, wide: all.wide, high: all.high, low: -8, per: 2000 }));
  stand();
  await view(g, castRelief(await canyon(), { ...RELIEF, picture: { ...RELIEF.picture, width: 2560, height: 400 } }, undefined, 1), 'ground.jpg', [2560, 1080]);
}

/** The heights of the ground that `ground` has kept. */
function keptHeights(): Field {
  const { x0, z0, step, wide, high, low, per } = JSON.parse(readFileSync(join(CACHE, 'mars-ground-heights.json'), 'utf8')) as { x0: number; z0: number; step: number; wide: number; high: number; low: number; per: number };
  const bytes = readFileSync(join(CACHE, 'mars-ground-heights.u16'));
  const f = fieldOf(x0, z0, step, wide, high);
  for (let k = 0; k < f.v.length; k++) f.v[k] = bytes.readUInt16LE(k * 2) / per + low;
  return f;
}

/** Writes down how the rover and the helicopter stand: the height of the ground under their middle, and how it leans to the right and towards the viewer. */
function stand(): void {
  const f = keptHeights();
  const of = (s: Standing): { high: number; lean: [number, number] } => {
    const a = (s.turn * Math.PI) / 180;
    const feet = s.feet.map(([x, z]) => [x * Math.cos(a) + z * Math.sin(a), z * Math.cos(a) - x * Math.sin(a)] as const);
    const { high, lean, off } = planeUnder(feet.map(([x, z]) => [x, at(f, s.x + x, s.z + z), z] as const));
    console.log(`  the ground under it is ${(off * 100).toFixed(1)} cm uneven, at most`);
    return { high: Number((high - s.sinks).toFixed(4)), lean: [Number(lean[0].toFixed(4)), Number(lean[1].toFixed(4))] };
  };
  writeFileSync(join(LEVEL, 'stands.json'), `${JSON.stringify({ rover: of(ROVER), copter: of(COPTER) }, null, 2)}\n`);
}

// ---------------------------------------------------------------- the command

const rover = (): Promise<void> => buildCraft(PERSEVERANCE, join(LEVEL, 'models/rover.glb'), join(LEVEL, 'textures/rover-shade.webp'));
const copter = (): Promise<void> => buildCraft(INGENUITY, join(LEVEL, 'models/copter.glb'), join(LEVEL, 'textures/copter-shade.webp'));

const COMMANDS = { look, try: attempt, land, ground, light: async () => light(), stand: async () => stand(), rover, copter } as const;
const wanted = process.argv.slice(2);
if (wanted.length === 0 || wanted.some((w) => !(w in COMMANDS))) {
  console.error(`node scripts/build-mars.ts ${Object.keys(COMMANDS).join('|')} …`);
  process.exit(1);
}
for (const w of wanted as (keyof typeof COMMANDS)[]) {
  const started = Date.now();
  console.log(w);
  await COMMANDS[w]();
  console.log(`  ${((Date.now() - started) / 1000).toFixed(0)} s`);
}
