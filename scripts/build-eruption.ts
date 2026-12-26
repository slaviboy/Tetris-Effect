/**
 * Builds Ember Core's land and lava out of a scan of the real thing: the first morning of the volcano at
 * Geldingadalir in Iceland (20 March 2021), photographed from the Coast Guard's helicopter by the Icelandic
 * Institute of Natural History, laid over the heights of the land as it was before (ArcticDEM) and of the
 * hills round it (IslandsDEM).
 *
 *   node scripts/build-eruption.ts look [name:x,z,up:bearing[:pitch]]…   quick pictures of the view, into test-results/eruption/
 *   node scripts/build-eruption.ts maps land                             the pictures (lava, ground, light) and the mesh of the land round the viewer
 *
 *   node scripts/build-eruption.ts stuff --lava <the unpacked 1K-JPG download of https://ambientcg.com/view?id=Lava005>
 *                                                                        the grain of the ground and the ropes of the crust
 *
 * Needs the scan (`node scripts/fetch-sketchfab.ts ec07c4c86cdd433e95277061d6f38150 geldingadalir-first-morning`);
 * the heights are fetched once, a window of each map only, and kept in the git-ignored `.cache/relief/`.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Document, type Accessor } from '@gltf-transform/core';
import sharp from 'sharp';
import { CAMERA, EYE_HIGH, GROUND, GROUPS, LAVA as LAVA_BOX, SUN, VENTS, VIEW, drawnAt, inWorld, turned } from '../content/stages/ember-core/place.ts';
import { arrival, at, blurred, each, fanOf, fieldOf, filled, fromScan, gathered, heatOf, isSmoke, lightAt, onGrid, onMap, sloped, smooth, wayOf, FLOOR, type Field, type Glow } from './eruption-shape.ts';
import { HeightMap, heightIn, onServer, type HeightWindow } from './geotiff.ts';
import { readScan, ROOT, writeModel } from './scan.ts';

const SCAN = 'geldingadalir-first-morning';
const CACHE = join(ROOT, '.cache', 'relief');
const LOOK = join(ROOT, 'test-results', 'eruption');
const LEVEL = join(ROOT, 'content', 'stages', 'ember-core');

// ---------------------------------------------------------------- heights

/** A window of a map of heights, from the cache if it has been fetched before. */
async function heights(name: string, url: string, east: number, north: number, half: number): Promise<HeightWindow> {
  const file = join(CACHE, `${name}.f32`);
  const facts = join(CACHE, `${name}.json`);
  if (existsSync(file) && existsSync(facts)) {
    const known = JSON.parse(readFileSync(facts, 'utf8')) as Omit<HeightWindow, 'h'> & { url: string };
    if (known.url === url && statSync(file).size === known.wide * known.high * 4) {
      const bytes = readFileSync(file);
      return { ...known, h: new Float32Array(bytes.buffer, bytes.byteOffset, known.wide * known.high) };
    }
  }
  const { h, ...rest } = await (await HeightMap.open(onServer(url))).window(east, north, half);
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, Buffer.from(h.buffer, h.byteOffset, h.byteLength));
  writeFileSync(facts, JSON.stringify({ ...rest, url }));
  console.log(`  fetched ${name}: ${rest.wide} x ${rest.high} heights, ${rest.res} m apart`);
  return { ...rest, h };
}

const ARCTIC = 'https://pgc-opendata-dems.s3.us-west-2.amazonaws.com/arcticdem/mosaics/v4.1/2m/14_52/14_52_1_1_2m_v4.1_dem.tif';

const ICELAND = 'https://ftp.lmi.is/gisdata/raster/IslandsDEMv1.0_10x10m_isn93_zmasl.tif';

/** The land before the eruption, metres over the valley's old floor, at a place of the site: the fine map round the valley, the coarse one beyond. */
async function before(): Promise<(x: number, z: number) => number> {
  const near = await heights('geldingadalir-arctic-2m', ARCTIC, 1_111_466, -2_653_181, 1600);
  const far = await heights('reykjanes-islandsdem-10m', ICELAND, 339_398, 380_266, 14_000);
  // One map counts from the ellipsoid, the other from the sea: how far apart they are, from the ring where both are good.
  const off: number[] = [];
  for (let a = 0; a < 360; a += 3)
    for (let r = 1000; r < 1450; r += 50) {
      const [x, z] = [r * Math.sin((a * Math.PI) / 180), r * Math.cos((a * Math.PI) / 180)];
      off.push(heightIn(near, ...onMap(x, z)) - heightIn(far, ...onGrid(x, z)));
    }
  off.sort((a, b) => a - b);
  const apart = off[off.length >> 1]!;
  console.log(`  the two maps of heights lie ${apart.toFixed(1)} m apart, half of the ring within ${((off[Math.floor(off.length * 0.75)]! - off[Math.floor(off.length * 0.25)]!) / 2).toFixed(2)} m of that`);
  return (x, z) => {
    const r = Math.hypot(x, z);
    const fine = r < 1450 ? heightIn(near, ...onMap(x, z)) : 0;
    if (r < 1150) return fine - FLOOR;
    // The map of the island knows nothing of the sea round it.
    const coarse = (heightIn(far, ...onGrid(x, z)) || 0) + apart;
    return coarse + (fine - coarse) * smooth(1450, 1150, r) - FLOOR;
  };
}

// ---------------------------------------------------------------- the scan from above

/** What the scan shows from above: its colour (three numbers a square), its height, NaN where it has nothing. */
export interface Above {
  readonly field: Field;
  readonly rgb: Uint8Array;
}

/** Lays the scan out from above: for every square of a map the highest surface over it, and its photograph there. */
async function fromAbove(boxes: readonly Field[]): Promise<Above[]> {
  const { soup, pictures } = readScan(SCAN);
  const p = soup.position;
  for (let i = 0; i < p.length; i += 3) p.set(fromScan(p[i]!, p[i + 1]!, p[i + 2]!), i);
  const out = boxes.map((b) => ({ field: { ...b, v: new Float32Array(b.wide * b.high).fill(NaN) }, rgb: new Uint8Array(b.wide * b.high * 3) }));
  for (const [n, file] of pictures.entries()) {
    const full = sharp(file, { limitInputPixels: false });
    const size = (await full.metadata()).width!;
    const raw = await full.removeAlpha().raw().toBuffer();
    const texel = (u: number, v: number, c: number): number => raw[(Math.min(size - 1, Math.max(0, v)) * size + Math.min(size - 1, Math.max(0, u))) * 3 + c]!;
    for (const { field: f, rgb } of out) {
      // Squares wider than a texel of the photograph take the middle of several.
      const spread = Math.max(1, Math.round(f.step / 0.09));
      for (let t = 0; t < soup.picture.length; t++) {
        if (soup.picture[t] !== n) continue;
        const [a, b, c] = [soup.index[t * 3]!, soup.index[t * 3 + 1]!, soup.index[t * 3 + 2]!];
        const [xa, xb, xc] = [(p[a * 3]! - f.x0) / f.step - 0.5, (p[b * 3]! - f.x0) / f.step - 0.5, (p[c * 3]! - f.x0) / f.step - 0.5];
        const [za, zb, zc] = [(p[a * 3 + 2]! - f.z0) / f.step - 0.5, (p[b * 3 + 2]! - f.z0) / f.step - 0.5, (p[c * 3 + 2]! - f.z0) / f.step - 0.5];
        const area = (xb - xa) * (zc - za) - (xc - xa) * (zb - za);
        if (Math.abs(area) < 1e-9) continue;
        const [i0, i1] = [Math.max(0, Math.ceil(Math.min(xa, xb, xc))), Math.min(f.wide - 1, Math.floor(Math.max(xa, xb, xc)))];
        const [j0, j1] = [Math.max(0, Math.ceil(Math.min(za, zb, zc))), Math.min(f.high - 1, Math.floor(Math.max(za, zb, zc)))];
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const wb = ((i - xa) * (zc - za) - (xc - xa) * (j - za)) / area;
            const wc = ((xb - xa) * (j - za) - (i - xa) * (zb - za)) / area;
            const wa = 1 - wb - wc;
            if (wa < -1e-4 || wb < -1e-4 || wc < -1e-4) continue;
            const y = wa * p[a * 3 + 1]! + wb * p[b * 3 + 1]! + wc * p[c * 3 + 1]!;
            const k = j * f.wide + i;
            if (y <= f.v[k]!) continue;
            f.v[k] = y;
            const u = (wa * soup.uv[a * 2]! + wb * soup.uv[b * 2]! + wc * soup.uv[c * 2]!) * size - 0.5;
            const v = (wa * soup.uv[a * 2 + 1]! + wb * soup.uv[b * 2 + 1]! + wc * soup.uv[c * 2 + 1]!) * size - 0.5;
            if (spread === 1) {
              const [x, y0] = [Math.floor(u), Math.floor(v)];
              const [fx, fy] = [u - x, v - y0];
              for (let q = 0; q < 3; q++) rgb[k * 3 + q] = Math.round((texel(x, y0, q) * (1 - fx) + texel(x + 1, y0, q) * fx) * (1 - fy) + (texel(x, y0 + 1, q) * (1 - fx) + texel(x + 1, y0 + 1, q) * fx) * fy);
            } else {
              const from = [Math.round(u - (spread - 1) / 2), Math.round(v - (spread - 1) / 2)] as const;
              for (let q = 0; q < 3; q++) {
                let sum = 0;
                for (let d = 0; d < spread; d++) for (let e = 0; e < spread; e++) sum += texel(from[0] + e, from[1] + d, q);
                rgb[k * 3 + q] = Math.round(sum / spread ** 2);
              }
            }
          }
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- the lava

/** The whole scan, and the part of it whose glowing rivers are seen: outer corners and squares in metres. */
const WHOLE = fieldOf(-290, -350, 0.5, 1320, 1500);
const LAVA = fieldOf(LAVA_BOX.x0, LAVA_BOX.z0, LAVA_BOX.wide / 3072, 3072, 2304);
/** Where the lava comes out: the vents one sees, and one more at the foot of the ridge, out of the picture on the left. */
const SPRINGS: readonly (readonly [number, number])[] = [...VENTS.map((v) => [v.x, v.z] as const), [122, -61.6]];

/** The smoke blew away over the far side of the fissure: what is as pale as smoke on this side of it is crust in the light of the morning. */
const LEE = 124;
/** Which squares of the scan show smoke, or nothing. */
function smokeOn({ field: f, rgb }: Above): Uint8Array {
  const out = new Uint8Array(f.v.length);
  for (let j = 0, k = 0; j < f.high; j++)
    for (let i = 0; i < f.wide; i++, k++) out[k] = Number.isNaN(f.v[k]!) || (f.x0 + (i + 0.5) * f.step > LEE && isSmoke(rgb[k * 3]!, rgb[k * 3 + 1]!, rgb[k * 3 + 2]!)) ? 1 : 0;
  return out;
}

/** How thick the new lava lies on the old land: the scan's heights less those before, where it is lava and no smoke; 0 elsewhere. */
function lavaOn(old: (x: number, z: number) => number, whole: Above): Field {
  const f = whole.field;
  const n = f.v.length;
  const smoke = smokeOn(whole);
  const thick = each({ ...f, v: new Float32Array(n) }, (x, z, k) => (Number.isNaN(f.v[k]!) ? NaN : f.v[k]! - old(x, z)));
  // One piece from the middle of the field: what else differs is the rim of the scan and its smoke.
  const soft = blurred({ ...thick, v: thick.v.map((v, k) => (smoke[k] ? NaN : v)) }, 2);
  const mine = new Uint8Array(n);
  const start = Math.floor((-40 - f.z0) / f.step) * f.wide + Math.floor((-60 - f.x0) / f.step);
  const queue = [start];
  mine[start] = 1;
  while (queue.length > 0) {
    const k = queue.pop()!;
    for (const d of [1, -1, f.wide, -f.wide]) {
      const m = k + d;
      if (m < 0 || m >= n || mine[m] || smoke[m] || !(soft.v[m]! > 0.6)) continue;
      mine[m] = 1;
      queue.push(m);
    }
  }
  const lava = { ...f, v: thick.v.map((v, k) => (mine[k] ? Math.max(0, v) : 0)) };
  // The far side of the cone, which the smoke hides: it falls off as loose rock does.
  return sloped(lava, smoke, 0.62);
}

// ---------------------------------------------------------------- quick pictures

interface Eye {
  readonly name: string;
  readonly x: number;
  readonly z: number;
  /** Metres over the ground. */
  readonly up: number;
  /** Degrees from -z (the scan's north) to the right. */
  readonly bearing: number;
  readonly pitch: number;
}

/** What the lava's heat looks like by night: what a camera makes of hot rock, red full first, then green, blue only in the white of the vents. */
const fire = (h: number): readonly [number, number, number] => {
  const e = 26 * h ** 3.4;
  return [1.1 * (1 - Math.exp(-e * 1.15)), 1 - Math.exp(-e * 0.105), 0.8 * (1 - Math.exp(-e * 0.011))];
};

async function draw(eye: Eye, land: (x: number, z: number) => number, heat: Field, ground: Above, light: Field[], file: string): Promise<void> {
  const [W, H] = [1290, 540];
  const K = H / 2 / Math.tan((21 * Math.PI) / 180);
  const ey = land(eye.x, eye.z) + eye.up;
  const [b, q] = [(eye.bearing * Math.PI) / 180, (-eye.pitch * Math.PI) / 180];
  const rgb = Buffer.alloc(W * H * 3);
  const F = [Math.sin(b) * Math.cos(q), Math.sin(q), -Math.cos(b) * Math.cos(q)];
  const R = [Math.cos(b), 0, Math.sin(b)];
  const U = [-Math.sin(b) * Math.sin(q), Math.cos(q), Math.cos(b) * Math.sin(q)];
  const step = ground.field.step;
  for (let px = 0; px < W; px++) {
    // Up a column of the picture the ground gets further away: every ray begins where the one under it has ended.
    let t = 2;
    for (let py = H - 1; py >= 0; py--) {
      const [sx, sy] = [(px + 0.5 - W / 2) / K, (H / 2 - py - 0.5) / K];
      const d = [F[0]! + R[0]! * sx + U[0]! * sy, F[1]! + U[1]! * sy, F[2]! + R[2]! * sx + U[2]! * sy];
      let hit = false;
      t = Math.max(2, t * 0.97);
      while (t < 6000) {
        const over = ey + d[1]! * t - land(eye.x + d[0]! * t, eye.z + d[2]! * t);
        if (over < 0.002 * t) {
          hit = true;
          break;
        }
        t += Math.max(0.0015 * t, over * 0.45);
      }
      const o = (py * W + px) * 3;
      if (!hit) {
        for (; py >= 0; py--) rgb.set([10, 11, 22], (py * W + px) * 3);
        break;
      }
      const [x, z] = [eye.x + d[0]! * t, eye.z + d[2]! * t];
      const inside = x > heat.x0 && z > heat.z0 && x < heat.x0 + heat.wide * heat.step && z < heat.z0 + heat.high * heat.step;
      const h = inside ? at(heat, x, z) : 0;
      const [i, j] = [Math.floor((x - ground.field.x0) / step), Math.floor((z - ground.field.z0) / step)];
      const known = i >= 0 && j >= 0 && i < ground.field.wide && j < ground.field.high && !Number.isNaN(ground.field.v[j * ground.field.wide + i]!);
      const g = known ? [0, 1, 2].map((c) => (ground.rgb[(j * ground.field.wide + i) * 3 + c]! / 255) ** 2.2) : [0.03, 0.028, 0.026];
      const e = light.reduce((sum, l) => sum + at(l, x, z), 0);
      const lit = fire(h);
      for (let c = 0; c < 3; c++) rgb[o + c] = Math.round(255 * Math.min(1, Math.max(0, lit[c]! + Math.min(0.16, g[c]!) * ([1, 0.24, 0.05][c]! * e * 9 + 0.05))) ** (1 / 2.2));
    }
  }
  // Where the board stands.
  const half = Math.tan((9.2 * Math.PI) / 180) * K;
  for (let y = 0; y < H; y += 2) for (const x of [Math.round(W / 2 - half), Math.round(W / 2 + half)]) rgb.set([90, 200, 255], (y * W + x) * 3);
  await sharp(rgb, { raw: { width: W, height: H, channels: 3 } }).jpeg({ quality: 90 }).toFile(file);
  console.log(`  ${eye.name}: eye ${ey.toFixed(1)} m over the old floor, ${Math.hypot(VENTS[2].x - eye.x, VENTS[2].z - eye.z).toFixed(0)} m from the highest vent`);
}

// ---------------------------------------------------------------- the pictures

/** Everything the pictures and the mesh are made of: the land with the lava on it, how hot it is, and what shines. */
interface Site {
  readonly whole: Above;
  readonly lava: Field;
  readonly land: (x: number, z: number) => number;
  readonly heat: Field;
  /** 0 at the vents .. 1 where the lava gets to last, and the way it runs. */
  readonly time: Field;
  readonly way: { readonly x: Field; readonly z: Field };
  readonly glows: readonly Glow[];
}

/** Metres a square of the picture that says how the lava runs. */
const FLOW = 0.6;
const CELL = 7;

async function site(old: (x: number, z: number) => number): Promise<{ readonly site: Site; readonly ground: Above }> {
  const groundBox = fieldOf(GROUND.x0, GROUND.z0, GROUND.size / 2048, 2048, 2048);
  const [whole, photo, ground] = (await fromAbove([WHOLE, LAVA, groundBox])) as [Above, Above, Above];
  const lava = lavaOn(old, whole);
  // Where it is ground and no lava, the scan knows the small bumps better than the map does.
  const smoke = smokeOn(whole);
  const own = blurred({ ...lava, v: whole.field.v.map((_, k) => (lava.v[k]! > 0 || smoke[k] ? 0 : 1)) }, 3);
  const bumps = each({ ...lava, v: new Float32Array(lava.v.length) }, (x, z, k) => {
    const [mine, h] = [own.v[k]!, whole.field.v[k]!];
    if (Number.isNaN(h) || mine <= 0) return 0;
    const off = h - old(x, z);
    return Math.max(-0.8, Math.min(0.8, off)) * smooth(0.6, 1, mine) * smooth(1.6, 0.8, Math.abs(off));
  });
  const known = lava.x0 + 1;
  const land = (x: number, z: number): number => old(x, z) + (x > known && z > lava.z0 + 1 && x < lava.x0 + lava.wide * lava.step - 1 && z < lava.z0 + lava.high * lava.step - 1 ? at(lava, x, z) + at(bumps, x, z) : 0);

  const covered = blurred({ ...lava, v: lava.v.map((v) => (v > 0.25 ? 1 : 0)) }, 1.2);
  const heat: Field = { ...LAVA, v: new Float32Array(LAVA.v.length) };
  each(heat, (x, z, k) => heatOf(photo.rgb[k * 3]!, photo.rgb[k * 3 + 1]!, photo.rgb[k * 3 + 2]!) * smooth(0.25, 0.7, at(covered, x, z)));

  // How it runs: fast where it is hot, a crawl under the crust.
  const flow = fieldOf(LAVA.x0, LAVA.z0, FLOW, Math.round(LAVA_BOX.wide / FLOW), Math.round(LAVA_BOX.high / FLOW));
  const soft = blurred(heat, 0.9);
  const speed = each({ ...flow, v: new Float32Array(flow.v.length) }, (x, z) => (at(covered, x, z) < 0.3 ? 0 : 0.05 + 2.2 * at(soft, x, z) ** 2));
  const time = arrival(speed, SPRINGS);
  const hot = [...time.v].filter((v, k) => Number.isFinite(v) && speed.v[k]! > 0.12).sort((a, b) => a - b);
  const last = hot[Math.floor(hot.length * 0.985)]!;
  const way = wayOf(time, 1.6);
  const share = { ...time, v: time.v.map((v) => (Number.isFinite(v) ? Math.min(1, v / last) : 1)) };

  const coarse = each({ ...flow, v: new Float32Array(flow.v.length) }, (x, z) => at(soft, x, z));
  const glows = gathered(coarse, land, CELL, (x) => (x > 66 ? 0 : x > -45 ? 1 : 2));
  for (const v of VENTS) for (const h of [1.5, 4, 8, 13]) glows.push({ x: v.x, y: land(v.x, v.z) + h, z: v.z, power: 34, group: 0, flat: false });
  return { site: { whole, lava, land, heat, time: share, way, glows }, ground };
}

/** The land as numbers on a grid of `step` metres, for lines of sight that ask it a thousand million times. */
function quick(land: (x: number, z: number) => number, x0: number, z0: number, side: number, step: number): (x: number, z: number) => number {
  const n = Math.round(side / step);
  const f = each(fieldOf(x0, z0, step, n, n), land);
  return (x, z) => f.v[Math.min(n - 1, Math.max(0, ((z - z0) / step) | 0)) * n + Math.min(n - 1, Math.max(0, ((x - x0) / step) | 0))]!;
}

/** The slope of the land at a place of the site: the way its surface faces, in the world. */
function facing(land: (x: number, z: number) => number, x: number, z: number, d: number): readonly [number, number, number] {
  const [sx, sz] = [(land(x - d, z) - land(x + d, z)) / (2 * d), (land(x, z - d) - land(x, z + d)) / (2 * d)];
  const [wx, wz] = turned(sx, sz);
  const n = Math.hypot(wx, 1, wz);
  return [wx / n, 1 / n, wz / n];
}

/** Degrees the land stands over the horizon towards the sun, as seen from a place: below that the sun does not reach it. */
const [SUN_X, SUN_Z] = [Math.sin(((VIEW.bearing + SUN) * Math.PI) / 180), -Math.cos(((VIEW.bearing + SUN) * Math.PI) / 180)];
function risen(land: (x: number, z: number) => number, x: number, y: number, z: number, step: number): number {
  let most = 0;
  // `land` knows one height for every square of `step` metres: seen from inside such a square its neighbours would stand like walls.
  const from = Math.max(y, land(x, z) + 0.3);
  for (let r = step * 2; r < 1500; r *= 1.12) most = Math.max(most, (land(x + SUN_X * r, z + SUN_Z * r) - from) / r);
  return (Math.atan(most) * 180) / Math.PI;
}

/** Pale discs along the far rim of the photographs, reflections in the window of the helicopter: where they lie (metres), and how large they are. */
const WINDOW: readonly (readonly [x: number, z: number, r: number])[] = [[-64, 317, 23], [-43, 335, 20], [32, 357, 31], [-4, 368, 24], [-127, 280, 20], [-222, 170, 25]];

/** Spots and patches from a metre to a hill's size, about 1 on the average: what no photograph shows is not smooth either. */
export function mottled(x: number, z: number): number {
  let sum = 0;
  for (const [size, much] of [[31, 0.4], [11, 0.4], [3.7, 0.42], [1.3, 0.4]] as const) {
    const [u, v] = [x / size, z / size];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const chance = (a: number, b: number): number => {
      const s = Math.sin(a * 127.1 + b * 311.7 + size * 74.7) * 43758.5453;
      return s - Math.floor(s);
    };
    const [a, b] = [smooth(0, 1, u - i), smooth(0, 1, v - j)];
    sum += much * ((chance(i, j) * (1 - a) + chance(i + 1, j) * a) * (1 - b) + (chance(i, j + 1) * (1 - a) + chance(i + 1, j + 1) * a) * b - 0.5);
  }
  return Math.exp(sum);
}

/** What the picture of light and the corners of the land keep: roots, so that the dark half has as many steps as the bright one. */
export interface Light {
  readonly full: readonly number[];
}

/** The light of every group on a surface, out of the vectors `lightAt` gives. */
const litBy = (v: Float32Array, n: readonly [number, number, number]): readonly number[] => GROUPS.map((_, g) => {
  const [wx, wz] = turned(v[g * 3]!, v[g * 3 + 2]!);
  // A little of it comes from beside its main direction.
  return Math.max(0, wx * n[0] + v[g * 3 + 1]! * n[1] + wz * n[2]) * 0.86 + Math.hypot(wx, v[g * 3 + 1]!, wz) * 0.1;
});

const toByte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));

async function maps(s: Site, ground: Above): Promise<void> {
  const out = join(LEVEL, 'textures');
  mkdirSync(out, { recursive: true });
  const wrote = (name: string): void => console.log(`  ${name}: ${Math.round(statSync(join(out, name)).size / 1024)} KB`);

  // ---- The heat
  const grey = Buffer.from(Uint8Array.from(s.heat.v, toByte).buffer);
  await sharp(grey, { raw: { width: s.heat.wide, height: s.heat.high, channels: 1 } }).webp({ quality: 84, effort: 5 }).toFile(join(out, 'heat.webp'));
  wrote('heat.webp');

  // ---- How it runs: the way in red and green, when it gets there in blue
  const n = s.time.v.length;
  const run = Buffer.alloc(n * 3);
  for (let k = 0; k < n; k++) run.set([toByte(s.way.x.v[k]! / 2 + 0.5), toByte(s.way.z.v[k]! / 2 + 0.5), toByte(s.time.v[k]!)], k * 3);
  await sharp(run, { raw: { width: s.time.wide, height: s.time.high, channels: 3 } }).png({ compressionLevel: 9 }).toFile(join(out, 'flow.png'));
  wrote('flow.png');

  // ---- The ground without glow and smoke
  const g = ground.field;
  const size = g.wide * g.high;
  const some = new Uint8Array(size);
  const channels = [0, 1, 2].map(() => new Float32Array(size));
  const is = { ...s.lava, v: s.lava.v.map((v) => (v > 0.25 ? 1 : 0)) };
  const [covered, round] = [blurred(is, 1), blurred(is, 9)];
  const thick = each({ ...g, v: new Float32Array(size) }, (x, z) => at(covered, x, z)).v;
  const close = each({ ...g, v: new Float32Array(size) }, (x, z) => at(round, x, z)).v;
  const lee = each({ ...g, v: new Float32Array(size) }, (x) => (x > LEE - 6 ? 1 : 0)).v;
  for (let k = 0; k < size; k++) {
    const [r, gr, b] = [ground.rgb[k * 3]!, ground.rgb[k * 3 + 1]!, ground.rgb[k * 3 + 2]!];
    if (Number.isNaN(g.v[k]!) || (lee[k] && isSmoke(r, gr, b))) continue;
    // Red light on crust, ground and smoke: near the lava only what is as grey as rock is its own colour.
    if (close[k]! > 0.004 && (r > b * (thick[k]! > 0.3 ? 1.12 : 1.5) || heatOf(r, gr, b) > 0.05 || r + gr + b > 380)) continue;
    if (lee[k] && close[k]! > 0.002 && (r + gr + b) / 3 > 62) continue;
    const [x, z] = [g.x0 + ((k % g.wide) + 0.5) * g.step, g.z0 + (Math.floor(k / g.wide) + 0.5) * g.step];
    if (WINDOW.some(([a, c, q]) => (x - a) ** 2 + (z - c) ** 2 < q * q)) continue;
    some[k] = 1;
    [r, gr, b].forEach((v, c) => (channels[c]![k] = (v / 255) ** 2.2));
  }
  const whole = filled(channels, some, g.wide, g.high);
  const picture = Buffer.alloc(size * 3);
  for (let k = 0; k < size; k++) {
    // Dawn is blue; and it was still dim. Where the photographs show nothing (or only smoke and glow), it gets spots of its own.
    const own = some[k] ? 1 : mottled(g.x0 + ((k % g.wide) + 0.5) * g.step, g.z0 + (Math.floor(k / g.wide) + 0.5) * g.step);
    let [r, gr, b] = [whole[0]![k]! * 2.35 * own, whole[1]![k]! * 2.3 * own, whole[2]![k]! * 1.95 * own];
    // The crust itself is as black as a new road.
    const crust = smooth(0.06, 0.4, thick[k]!);
    const lum = 0.012 + ((r + gr + b) / 3) * 0.3;
    [r, gr, b] = [r + (lum * 0.98 - r) * crust, gr + (lum - gr) * crust, b + (lum * 1.08 - b) * crust];
    picture.set([r, gr, b].map((v) => toByte(Math.min(1, v) ** (1 / 2.2))), k * 3);
  }
  await sharp(picture, { raw: { width: g.wide, height: g.high, channels: 3 } }).webp({ quality: 84, effort: 5 }).toFile(join(out, 'ground.webp'));
  wrote('ground.webp');

  // ---- Its slopes, and where the sun does not reach
  const shape = fieldOf(GROUND.x0, GROUND.z0, GROUND.size / 1024, 1024, 1024);
  const wide = quick(s.land, -1400, -1400, 2800, 2);
  const slopes = Buffer.alloc(1024 * 1024 * 3);
  const faces = new Float32Array(1024 * 1024 * 3);
  each(shape, (x, z, k) => {
    const face = facing(s.land, x, z, 0.5);
    faces.set(face, k * 3);
    slopes.set([toByte(face[0] / 2 + 0.5), toByte(face[2] / 2 + 0.5), toByte(risen(wide, x, s.land(x, z) + 0.3, z, 2) / 45)], k * 3);
    return 0;
  });
  await sharp(slopes, { raw: { width: 1024, height: 1024, channels: 3 } }).webp({ lossless: true, nearLossless: true, quality: 40, effort: 5 }).toFile(join(out, 'shape.webp'));
  wrote('shape.webp');

  // ---- The light of the lava
  const near = quick(s.land, GROUND.x0, GROUND.z0, GROUND.size, 1);
  const cells = 256;
  const step = GROUND.size / cells;
  const vectors = Array.from({ length: GROUPS.length * 3 }, () => fieldOf(GROUND.x0, GROUND.z0, step, cells, cells));
  const v = new Float32Array(GROUPS.length * 3);
  each(fieldOf(GROUND.x0, GROUND.z0, step, cells, cells), (x, z, k) => {
    lightAt(x, s.land(x, z) + 0.6, z, s.glows, near, v);
    vectors.forEach((f, c) => (f.v[k] = v[c]!));
    return 0;
  });
  const light = GROUPS.map(() => new Float32Array(1024 * 1024));
  each(fieldOf(GROUND.x0, GROUND.z0, GROUND.size / 1024, 1024, 1024), (x, z, k) => {
    vectors.forEach((f, c) => (v[c] = at(f, x, z)));
    litBy(v, [faces[k * 3]!, faces[k * 3 + 1]!, faces[k * 3 + 2]!]).forEach((e, q) => (light[q]![k] = e));
    return 0;
  });
  const full = light.map((l) => l.slice().sort()[Math.floor(l.length * 0.996)]!);
  const shown = Buffer.alloc(1024 * 1024 * 3);
  for (let k = 0; k < 1024 * 1024; k++) shown.set(light.map((l, q) => toByte(Math.sqrt(Math.min(1, l[k]! / full[q]!)))), k * 3);
  await sharp(shown, { raw: { width: 1024, height: 1024, channels: 3 } }).webp({ quality: 88, effort: 5, smartSubsample: true }).toFile(join(out, 'light.webp'));
  wrote('light.webp');
  writeFileSync(join(LEVEL, 'light.json'), `${JSON.stringify({ full: full.map((e) => Number(e.toPrecision(4))) } satisfies Light)}\n`);
}

// ---------------------------------------------------------------- the mesh

/** Metres to where the land ends: the last hills, and the sea behind them. */
const FAR = 11_000;
/** The largest error the mesh may have, as seen by the viewer: about half a pixel of a large screen. */
const ERROR = 0.00042;

/** What grows and lies on the hills beyond the photographs: bare gravel on the slopes, moss in the hollows (linear). */
function hillColour(land: (x: number, z: number) => number, x: number, z: number): readonly [number, number, number] {
  const n = facing(land, x, z, 12);
  const steep = smooth(0.985, 0.9, n[1]);
  const high = smooth(20, 90, land(x, z));
  const patch = 0.5 + 0.25 * Math.sin(x * 0.013 + Math.sin(z * 0.009) * 2) + 0.25 * Math.sin(z * 0.017 + Math.sin(x * 0.006) * 3);
  const moss = Math.max(0, (1 - steep) * (0.35 + 0.65 * patch) * (1 - 0.45 * high));
  const [rock, green] = [[0.115, 0.096, 0.083], [0.108, 0.112, 0.062]] as const;
  return [0, 1, 2].map((c) => rock[c]! + (green[c]! - rock[c]!) * moss) as unknown as readonly [number, number, number];
}

/** A number with 14 bits of its own: what lies far away need not be as exact as what lies near. */
function rounded(v: number): number {
  if (v === 0) return 0;
  const unit = 2 ** (Math.floor(Math.log2(Math.abs(v))) - 13);
  return Math.round(v / unit) * unit;
}

async function mesh(s: Site): Promise<void> {
  const eye = [VIEW.x, EYE_HIGH, VIEW.z] as const;
  const fan = fanOf(s.land, { eye, ahead: (VIEW.bearing * Math.PI) / 180, front: (58 * Math.PI) / 180, share: 0.74, near: 1.2, far: FAR, error: ERROR });
  const n = fan.position.length / 3;
  const { full } = JSON.parse(readFileSync(join(LEVEL, 'light.json'), 'utf8')) as Light;
  const position = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const colour = new Uint8Array(n * 4);
  const light = new Uint8Array(n * 4);
  const near = quick(s.land, -700, -700, 1400, 2);
  const wide = quick(s.land, -FAR, -FAR, 2 * FAR, 12);
  const v = new Float32Array(GROUPS.length * 3);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [fan.position[i * 3]!, fan.position[i * 3 + 1]!, fan.position[i * 3 + 2]!];
    const r = Math.hypot(x - VIEW.x, z - VIEW.z);
    const there = inWorld(x, y, z);
    const far = Math.hypot(there[0] - CAMERA[0], there[1] - CAMERA[1], there[2] - CAMERA[2]);
    const nearer = drawnAt(far) / far;
    position.set(there.map((v, c) => rounded(CAMERA[c]! + (v - CAMERA[c]!) * nearer)), i * 3);
    // A slope as wide as what the eye makes out there.
    const face = facing(s.land, x, z, Math.max(0.6, r * 0.004));
    normal.set(face, i * 3);
    // Beyond the reach of the photographs the corners carry it all.
    if (r < 900) lightAt(x, y + 0.6, z, s.glows, near, v);
    else v.fill(0);
    light.set([...litBy(v, face).map((e, g) => toByte(Math.sqrt(Math.min(1, e / full[g]!)))), toByte((r < 600 ? risen(near, x, y + 0.4, z, 2) : risen(wide, x, y + 0.4, z, 12)) / 45)], i * 4);
    colour.set([...hillColour(s.land, x, z).map((c) => toByte(c ** (1 / 2.2))), 255], i * 4);
  }
  const doc = new Document();
  const buffer = doc.createBuffer();
  const accessor = (type: 'SCALAR' | 'VEC3' | 'VEC4', array: Float32Array | Uint32Array | Uint8Array): Accessor => doc.createAccessor().setType(type).setArray(array as Float32Array<ArrayBuffer>).setBuffer(buffer);
  const primitive = doc.createPrimitive().setMaterial(doc.createMaterial('land')).setAttribute('POSITION', accessor('VEC3', position)).setAttribute('NORMAL', accessor('VEC3', normal));
  primitive.setAttribute('_LIGHT', accessor('VEC4', light).setNormalized(true)).setAttribute('_GROUND', accessor('VEC4', colour).setNormalized(true)).setIndices(accessor('SCALAR', fan.index));
  doc.createScene('eruption').addChild(doc.createNode('land').setMesh(doc.createMesh('land').addPrimitive(primitive)));
  // The corners keep their places: a whole landscape in 14 bits would put steps of a metre under the viewer's feet.
  await writeModel(doc, join(LEVEL, 'models/land.glb'), /^(NORMAL|_)/);
  console.log(`  the land: ${fan.index.length / 3} triangles, ${n} corners`);
}

// ---------------------------------------------------------------- free surfaces

/** The grain of the ground under the viewer, out of two free scans of surfaces (Poly Haven, CC0): stones, cracks, and which way the stones lean; and the ropes of the crust, out of a made surface of ambientCG (CC0). */
async function stuff(): Promise<void> {
  const size = 1024;
  const from = (file: string) => sharp(join(ROOT, 'assets/external/polyhaven', file)).resize(size, size);
  /** A picture without its large patches: each point against what lies round it. The picture repeats, so its other side is what lies beyond its edge. */
  const even = async (file: string, round: number): Promise<Float32Array> => {
    const own = await from(file).greyscale().raw().toBuffer();
    const soft = await sharp(await from(file).extend({ top: 128, bottom: 128, left: 128, right: 128, extendWith: 'repeat' }).png().toBuffer()).blur(round).extract({ left: 128, top: 128, width: size, height: size }).greyscale().raw().toBuffer();
    return Float32Array.from(own, (v, i) => (v + 4) / (soft[i]! + 4));
  };
  const [stones, rock] = [await even('dry_ground_rocks/dry_ground_rocks_diffuse_1k.jpg', 24), await even('rock_boulder_cracked/rock_boulder_cracked_diffuse_1k.jpg', 20)];
  const lean = await from('dry_ground_rocks/dry_ground_rocks_nor_gl_1k.jpg').removeAlpha().raw().toBuffer();
  const lava = process.argv[process.argv.indexOf('--lava') + 1];
  if (!process.argv.includes('--lava') || !lava) throw new Error('--lava <folder>: the unpacked 1K-JPG download of https://ambientcg.com/view?id=Lava005');
  // The ropes of the crust: how early each point of them would glow, every value as often as any other.
  const glow = await sharp(join(lava, 'Lava005_1K-JPG_Emission.jpg')).resize(size, size).removeAlpha().raw().toBuffer();
  const fire = Float32Array.from({ length: size * size }, (_, i) => glow[i * 3]! + glow[i * 3 + 1]! * 0.7 + glow[i * 3 + 2]! * 0.3 + (i % 97) * 1e-3);
  const order = Uint32Array.from(fire, (_, i) => i).sort((a, b) => fire[a]! - fire[b]!);
  const ropes = Buffer.alloc(size * size);
  order.forEach((i, k) => (ropes[i] = Math.round((k / (size * size - 1)) * 255)));
  await sharp(ropes, { raw: { width: size, height: size, channels: 1 } }).webp({ quality: 82, effort: 5 }).toFile(join(LEVEL, 'textures/ropes.webp'));
  console.log(`  ropes.webp: ${Math.round(statSync(join(LEVEL, 'textures/ropes.webp')).size / 1024)} KB`);
  const record = join(ROOT, 'assets/external/ambientcg/Lava005');
  mkdirSync(record, { recursive: true });
  writeFileSync(join(record, 'source.json'), `${JSON.stringify({ name: 'Lava005', title: 'Lava 005', author: 'Lennart Demes (ambientCG)', license: 'CC0-1.0', page: 'https://ambientcg.com/view?id=Lava005', download: 'https://ambientcg.com/get?file=Lava005_1K-JPG.zip', usedIn: 'content/stages/ember-core/textures/ropes.webp (scripts/build-eruption.ts stuff)' }, null, 2)}\n`);
  const out = Buffer.alloc(size * size * 3);
  for (let i = 0; i < size * size; i++) out.set([toByte(stones[i]! * 0.55), toByte(smooth(0.9, 0.5, rock[i]!)), lean[i * 3 + 1]!], i * 3);
  await sharp(out, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: 88, effort: 5, smartSubsample: true }).toFile(join(LEVEL, 'textures/close.webp'));
  console.log(`  close.webp: ${Math.round(statSync(join(LEVEL, 'textures/close.webp')).size / 1024)} KB`);
}

// ---------------------------------------------------------------- the commands

const [command, ...rest] = process.argv.slice(2);
const wanted = [command, ...rest];
const started = Date.now();
if (wanted.includes('stuff')) await stuff();
const old = await before();

if (command === 'look') {
  const { site: s } = await site(old);
  const near = quick(s.land, -400, -400, 1000, 2);
  const v = new Float32Array(GROUPS.length * 3);
  const light = each(fieldOf(-300, -300, 6, 120, 120), (x, z) => {
    lightAt(x, s.land(x, z) + 0.5, z, s.glows, near, v, 10);
    return litBy(v, facing(s.land, x, z, 2)).reduce((a, b) => a + b, 0);
  });
  mkdirSync(LOOK, { recursive: true });
  for (const w of rest) {
    const [name, place, turn, tilt] = w.split(':') as [string, string, string, string | undefined];
    const [x, z, up] = place.split(',').map(Number) as [number, number, number];
    await draw({ name, x, z, up, bearing: Number(turn), pitch: Number(tilt ?? 2) }, s.land, s.heat, s.whole, [light], join(LOOK, `${name}.jpg`));
  }
} else if (wanted.some((w) => w === 'maps' || w === 'land')) {
  const { site: s, ground } = await site(old);
  console.log(`  the viewer's eye: ${(s.land(VIEW.x, VIEW.z) + VIEW.up).toFixed(2)} m over the old floor (place.ts says ${EYE_HIGH})`);
  console.log(`  ${s.glows.length} pieces of glowing lava; the vents stand ${VENTS.map((e) => s.land(e.x, e.z).toFixed(1)).join(', ')} m over the old floor`);
  if (wanted.includes('maps')) await maps(s, ground);
  if (wanted.includes('land')) await mesh(s);
} else if (!wanted.includes('stuff')) {
  console.error('node scripts/build-eruption.ts look|maps|land|stuff');
  process.exit(1);
}
console.log(`${((Date.now() - started) / 1000).toFixed(0)} s, ${(process.memoryUsage().rss / 1e6).toFixed(0)} MB`);
