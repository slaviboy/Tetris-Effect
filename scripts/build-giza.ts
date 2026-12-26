/**
 * Builds the level "Ozymandias" out of scans of what stands in Egypt: the pyramid of Menkaure (PolarNick239),
 * the colossus of Ramesses II at Memphis (Daniel Pett) and a sphinx (Vitbak).
 *
 *   node scripts/build-giza.ts pyramid   its two walls that the viewer sees, without the sky on their edges and the sun they were photographed in
 *   node scripts/build-giza.ts king      the colossus, set upright, with how much of the sky each place of him sees
 *   node scripts/build-giza.ts sphinx    the sphinx, the same way
 *   node scripts/build-giza.ts sand      the ripples the wind combs into sand, as slopes, out of a photographed surface (ambientCG)
 *   node scripts/build-giza.ts stars     the Milky Way (NASA's Deep Star Maps) and the stars (Yale's catalogue) by their place in the sky, so that it can turn (Blender)
 *
 * `content/stages/ozymandias/place.ts` says what stands where.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import sharp from 'sharp';
import { GIZA, HEADING, KING, KING_SAND, PYRAMID, SPHINX, UP, WHEEL, type Standing } from '../content/stages/ozymandias/place.ts';
import type { Soup } from './cherry-shape.ts';
import { faces, seenBy, used } from './city-shape.ts';
import { halfRoom, openTo } from './craft-shape.ts';
import { gilded, isSky, onWall, softened, wallOf, type Wall } from './giza-shape.ts';
import { Rays } from './light.ts';
import { mended, wider } from './mars-mend.ts';
import { carriedOut, draw, sharesAt, sheetOf } from './mars-shape.ts';
import { ofToday, placeOf, readStars } from './night-sky.ts';
import { gather, joined, modelOf, readScan, ROOT, simpler, writeModel } from './scan.ts';

const LEVEL = join(ROOT, 'content', 'stages', 'ozymandias');
const LOOK = join(ROOT, 'test-results', 'giza');

const toLight = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toPicture = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
const LIGHT = Float32Array.from({ length: 256 }, (_, i) => toLight(i / 255));

/** A picture of a scan, made smaller, as light (not picture values). */
async function painting(file: string, size: number): Promise<{ readonly size: number; readonly rgb: Uint8Array }> {
  const rgb = await sharp(file, { limitInputPixels: false }).removeAlpha().resize(size, size, { kernel: 'lanczos3' }).raw().toBuffer();
  return { size, rgb };
}
/** Its colour (0..255) at a place of it, evened between the four points round it. */
function colourAt(p: { readonly size: number; readonly rgb: Uint8Array }, u: number, v: number, out: number[]): void {
  const [x, y] = [Math.min(p.size - 1.001, Math.max(0, u * p.size - 0.5)), Math.min(p.size - 1.001, Math.max(0, v * p.size - 0.5))];
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [a, b] = [x - i, y - j];
  for (let c = 0; c < 3; c++) {
    const at = (di: number, dj: number): number => p.rgb[((j + dj) * p.size + i + di) * 3 + c]!;
    out[c] = (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
  }
}

// ---------------------------------------------------------------- the pyramid

/** Metres to one unit of the scan, and the middle of the pyramid's foot in it: its walls measured, and set beside how long they are in Giza. */
const SCAN = { metre: 1.335, middle: [-27.43, 9, 4.6] } as const;
/** The two walls that are seen, by what they are called in the model, and how steep they are. */
const WALLS: readonly { readonly name: string; readonly wall: Wall }[] = [
  { name: 'left', wall: wallOf(0, -1, 51.2, PYRAMID.half) },
  { name: 'right', wall: wallOf(-1, 0, 51.6, PYRAMID.half) },
];
/** The picture of a wall: points, metres to each side of its middle, metres along the slope from its foot. */
const SHEET = { wide: 2048, high: 1536, side: 59, from: -4.5, to: 84 } as const;
/** What the stone looks like in even light (share of the light it sends back). */
const STONE = [0.5, 0.385, 0.262] as const;

async function pyramid(): Promise<void> {
  const { soup: raw, pictures } = readScan('menkaure-pyramid');
  for (let i = 0; i < raw.position.length; i++) raw.position[i] = (raw.position[i]! - SCAN.middle[i % 3]!) * SCAN.metre;
  const photo = await painting(pictures[0]!, 4096);
  const sides = [...WALLS.map((w) => w.wall), wallOf(0, 1, 52.4, PYRAMID.half), wallOf(1, 0, 52.8, PYRAMID.half)];
  /** Which wall a place belongs to: the one it lies furthest out on. */
  const of = (x: number, z: number): number => sides.reduce((best, w, k) => (x * w.out[0] + z * w.out[1] > x * sides[best]!.out[0] + z * sides[best]!.out[1] ? k : best), 0);
  const doc = modelOf();
  const picture = Buffer.alloc(SHEET.wide * SHEET.high * WALLS.length * 3);
  for (const [k, { name, wall }] of WALLS.entries()) {
    // Its own faces, and those that lean over the edge from the wall that is not seen.
    const own = faces(raw, (x, _y, z) => {
      const side = of(x, z);
      if (side === k) return true;
      if (side < 2) return false;
      const w = sides[side]!;
      return x * w.out[0] + z * w.out[1] - (x * wall.out[0] + z * wall.out[1]) < 2.2;
    });
    const place = (x: number, y: number, z: number): readonly [number, number, number] => {
      const [right, up, out] = onWall(wall, x, y, z);
      return [((right + SHEET.side) / (2 * SHEET.side)) * SHEET.wide, ((SHEET.to - up) / (SHEET.to - SHEET.from)) * SHEET.high, out];
    };
    const corner = new Float32Array(own.position.length);
    for (let i = 0; i < corner.length; i += 3) corner.set(place(own.position[i]!, own.position[i + 1]!, own.position[i + 2]!), i);
    const sheet = sheetOf(SHEET.wide, SHEET.high, true);
    draw(sheet, corner, own.index);
    // The colour of every point, and which of them saw the sky.
    const n = SHEET.wide * SHEET.high;
    const [light, normal, far, sky] = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n).fill(Infinity), new Uint8Array(n)];
    const share = new Float64Array(3);
    const c = [0, 0, 0];
    for (let o = 0; o < n; o++) {
      if (sheet.face[o]! < 0) continue;
      sharesAt(sheet, corner, own.index, o, false, share);
      let [u, v] = [0, 0];
      for (let q = 0; q < 3; q++) {
        const i = own.index[sheet.face[o]! * 3 + q]!;
        u += own.uv[i * 2]! * share[q]!;
        v += own.uv[i * 2 + 1]! * share[q]!;
      }
      colourAt(photo, u, v, c);
      far[o] = 1;
      if (isSky(c[0]!, c[1]!, c[2]!)) sky[o] = 1;
      for (let q = 0; q < 3; q++) light[o * 3 + q] = LIGHT[Math.round(c[q]!)]!;
    }
    const blind = wider(sky, SHEET.wide, SHEET.high, 4);
    for (let o = 0; o < n; o++) if (far[o] === Infinity) blind[o] = 0;
    console.log(`${name}: ${own.index.length / 3} faces, ${((100 * sky.reduce((a, b) => a + b, 0)) / far.filter((d) => d < Infinity).length).toFixed(1)} % of its picture is sky`);
    mended({ wide: SHEET.wide, high: SHEET.high, light, normal, far }, blind);
    // The sun of that day lay on one wall and not on the other: what is even over some metres is the light, not the stone.
    const known = Uint8Array.from(far, (d) => (d < Infinity ? 1 : 0));
    const reach = Math.round((5 / (2 * SHEET.side)) * SHEET.wide);
    const even = softened(softened(light, 3, known, SHEET.wide, SHEET.high, reach), 3, known, SHEET.wide, SHEET.high, reach);
    for (let o = 0; o < n; o++) if (known[o]) for (let q = 0; q < 3; q++) light[o * 3 + q] = (light[o * 3 + q]! / Math.max(0.02, even[o * 3 + q]!)) ** 0.92 * STONE[q]!;
    // Beyond the edge the colour goes on, for the smaller copies of the picture; and what nothing could mend takes what is nearest.
    const from = carriedOut(Float32Array.from(far, (d, o) => (d < Infinity && light[o * 3 + 2]! < light[o * 3]! * 0.8 ? o : NaN)), SHEET.wide, SHEET.high).v;
    for (let o = 0; o < n; o++) for (let q = 0; q < 3; q++) picture[(k * n + o) * 3 + q] = toPicture(light[from[o]! * 3 + q]!);
    // The wall itself, with its places in the new picture.
    const whole = joined(own, false);
    const uv = new Float32Array(whole.uv.length);
    for (let i = 0; i < uv.length / 2; i++) {
      const [x, y] = place(whole.position[i * 3]!, whole.position[i * 3 + 1]!, whole.position[i * 3 + 2]!);
      uv.set([x / SHEET.wide, (y + k * SHEET.high) / (SHEET.high * WALLS.length)], i * 2);
    }
    const less = await simpler({ ...whole, uv }, Math.min(60_000, whole.index.length / 3), 0.01, [0.35, 0]);
    console.log(`${name}: ${less.index.length / 3} faces are left, ${(less.off * 100).toFixed(2)} % off`);
    doc.put(name, { ...less, picture: new Uint8Array(less.index.length / 3) } satisfies Soup, 'stone');
  }
  const image = sharp(picture, { raw: { width: SHEET.wide, height: SHEET.high * WALLS.length, channels: 3 } });
  await image.clone().webp({ quality: 86, effort: 6 }).toFile(join(LEVEL, 'textures', 'pyramid.webp'));
  await image.clone().jpeg({ quality: 88 }).toFile(join(LOOK, 'pyramid.jpg'));
  await writeModel(doc.doc, join(LEVEL, 'models', 'pyramid.glb'));
}

// ---------------------------------------------------------------- the king and the sphinx

const RAD = Math.PI / 180;

interface Statue {
  readonly name: string;
  readonly scan: string;
  readonly stands: Standing;
  /** The place in the scan that becomes the middle of its foot, and how far its head has to come forward for it to stand upright (degrees). */
  readonly foot: readonly [number, number, number];
  readonly lean: number;
  /** Faces of what is seen, and of the plain body that throws the shadow. */
  readonly faces: number;
  readonly shadow: number;
  /** Its new picture: points wide, and how many times smaller than in the scan. */
  readonly wide: number;
  readonly shrink: number;
  /** How high the sand lies about it by day (metres of its own), and how far away something of it still stands before the sky. */
  readonly sand: number;
  readonly reach: number;
  /** Where gold was, 0..1. */
  readonly gold?: (x: number, y: number, z: number) => number;
}
const STATUES = {
  king: { name: 'king', scan: 'ramesses-memphis', stands: KING, foot: [-0.15, -6.82, 0.2], lean: 12, faces: 200_000, shadow: 9000, wide: 3072, shrink: 2, sand: KING_SAND, reach: 7, gold: gilded },
  sphinx: { name: 'sphinx', scan: 'stone-sphinx', stands: SPHINX, foot: [0.045, 0.4333, -0.1], lean: 0, faces: 70_000, shadow: 5000, wide: 2048, shrink: 4, sand: 0, reach: 1 },
} as const satisfies Record<string, Statue>;

async function statue(s: Statue): Promise<void> {
  const { soup: raw, pictures } = readScan(s.scan);
  const [c, d] = [Math.cos(s.lean * RAD), Math.sin(s.lean * RAD)];
  const upright = (v: Float32Array, from: readonly number[]): void => {
    for (let i = 0; i < v.length; i += 3) {
      const [y, z] = [v[i + 1]! - from[1]!, v[i + 2]! - from[2]!];
      v.set([v[i]! - from[0]!, y * c - z * d, z * c + y * d], i);
    }
  };
  upright(raw.position, s.foot);
  upright(raw.normal, [0, 0, 0]);
  const whole = joined(raw);
  // What of it can be seen at all from where the viewer is, who leans and turns a little.
  const [tc, ts] = [Math.cos(s.stands.turn * RAD) * s.stands.size, Math.sin(s.stands.turn * RAD) * s.stands.size];
  const there = new Float32Array(whole.position.length);
  for (let i = 0; i < there.length; i += 3) {
    const [x, y, z] = [whole.position[i]!, whole.position[i + 1]!, whole.position[i + 2]!];
    there.set([s.stands.at[0] + x * tc + z * ts, s.stands.foot + y * s.stands.size, s.stands.at[1] + z * tc - x * ts], i);
  }
  const eyes = [[0, UP, 0], [1.4, UP + 0.5, 0], [-1.4, UP + 0.5, 0], [0.8, UP - 0.8, 0], [-0.8, UP + 1.4, 0]] as const;
  const seen = seenBy(there, whole.index, eyes, { side: 1.1, low: -0.4, high: 0.5, wide: 6144, tall: 2800 });
  const front = used(faces(whole, (_x, _y, _z, t) => seen[t] === 1));
  const less = await simpler(front, Math.min(s.faces, front.index.length / 3), 0.01, [0.3, 0.5]);
  // A face keeps the picture of the corner it was made from.
  const of = new Uint8Array(front.position.length / 3);
  for (let i = 0; i < front.index.length; i++) of[front.index[i]!] = front.picture[Math.floor(i / 3)]!;
  const soup: Soup = { ...less, picture: Uint8Array.from({ length: less.index.length / 3 }, (_, t) => of[less.from[less.index[t * 3]!]!]!) };
  console.log(`${s.name}: ${whole.index.length / 3} faces, ${front.index.length / 3} of them are seen, ${less.index.length / 3} are left (${(less.off * 100).toFixed(2)} % off)`);
  const { picture, high, uv, patches } = await gather(soup, pictures.slice(0, s.name === 'sphinx' ? 1 : undefined), s.wide, s.shrink);
  // Where it was gilded, point for point; the picture carries it as what is not there (its colours have to stay).
  const points = s.wide * high;
  const rgba = Buffer.alloc(points * 4, 255);
  for (let o = 0; o < points; o++) for (let q = 0; q < 3; q++) rgba[o * 4 + q] = picture[o * 3 + q]!;
  if (s.gold) {
    const sheet = sheetOf(s.wide, high, true);
    const corner = new Float32Array((uv.length / 2) * 3);
    for (let i = 0; i < uv.length / 2; i++) corner.set([uv[i * 2]! * s.wide, uv[i * 2 + 1]! * high, 1], i * 3);
    draw(sheet, corner, soup.index);
    const share = new Float64Array(3);
    const mask = new Float32Array(points).fill(NaN);
    for (let o = 0; o < points; o++) {
      if (sheet.face[o]! < 0) continue;
      sharesAt(sheet, corner, soup.index, o, false, share);
      const at = [0, 0, 0];
      for (let q = 0; q < 3; q++) for (let k = 0; k < 3; k++) at[k]! += soup.position[soup.index[sheet.face[o]! * 3 + q]! * 3 + k]! * share[q]!;
      mask[o] = s.gold(at[0]!, at[1]!, at[2]!);
    }
    const on = carriedOut(mask, s.wide, high);
    for (let o = 0; o < points; o++) if (on.far[o]! < 4) rgba[o * 4 + 3] = Math.round(255 - 127 * on.v[o]!);
  }
  const image = sharp(rgba, { raw: { width: s.wide, height: high, channels: 4 } });
  await image.clone().webp({ quality: 88, alphaQuality: 90, effort: 6, smartSubsample: true }).toFile(join(LEVEL, 'textures', `${s.name}.webp`));
  await image.clone().removeAlpha().jpeg({ quality: 88 }).toFile(join(LOOK, `${s.name}.jpg`));
  console.log(`${s.name}: ${patches} patches in a picture of ${s.wide} x ${high} points`);
  // The body that throws the shadow, and that stands in the way of the sky.
  const body = await simpler(joined(whole, false), s.shadow, 0.05, [0, 0]);
  // For the rays the sand lies at 0.
  const rays = new Rays({ position: whole.position.map((v, i) => (i % 3 === 1 ? v - s.sand : v)), index: whole.index });
  const many = halfRoom(56);
  const out = new Float64Array(2);
  const open = new Float32Array((soup.position.length / 3) * 2);
  const off = 0.004 / s.stands.size;
  for (let i = 0; i < open.length / 2; i++) {
    const [p, n] = [soup.position.subarray(i * 3, i * 3 + 3), soup.normal.subarray(i * 3, i * 3 + 3)];
    openTo(rays, [p[0]! + n[0]! * off, Math.max(off, p[1]! + n[1]! * off - s.sand), p[2]! + n[2]! * off], [n[0]!, n[1]!, n[2]!], many, () => 1, out, s.reach);
    open.set([out[0]!, out[1]!], i * 2);
  }
  const model = modelOf();
  model.put(s.name, { ...soup, uv }, 'stone');
  model.put('shadow', { ...body, picture: new Uint8Array(body.index.length / 3) }, 'none', 'shape');
  const [doc, buffer] = [model.doc, model.doc.getRoot().listBuffers()[0]!];
  doc.getRoot().listMeshes().find((m) => m.getName() === s.name)!.listPrimitives()[0]!.setAttribute('_OPEN', doc.createAccessor().setType('VEC2').setArray(open).setBuffer(buffer));
  await writeModel(doc, join(LEVEL, 'models', `${s.name}.glb`));
}

// ---------------------------------------------------------------- the sand

/** The photographed surface: 1.5 m of ripples; how steep the steepest slope is that its picture can hold; points of the two pictures: slopes along the wind, and across it. */
const RIPPLES = { surface: 'Ground055S', steep: 1.1, along: 1536, across: 768 } as const;

async function sand(): Promise<void> {
  const file = join(ROOT, 'assets', 'external', 'ambientcg', RIPPLES.surface, `${RIPPLES.surface}_2K-JPG_NormalGL.jpg`);
  if (!existsSync(file)) throw new Error(`${file} is missing: download it from https://ambientcg.com/get?file=${RIPPLES.surface}_2K-JPG.zip`);
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (const [name, c, size] of [['ripples', 1, RIPPLES.along], ['ripples-across', 0, RIPPLES.across]] as const) {
    const slope = Buffer.alloc(info.width * info.height);
    for (let i = 0; i < slope.length; i++) {
      const up = Math.max(0.2, data[i * 3 + 2]! / 127.5 - 1);
      slope[i] = Math.round(255 * Math.min(1, Math.max(0, ((data[i * 3 + c]! / 127.5 - 1) / up / RIPPLES.steep) * 0.5 + 0.5)));
    }
    const kept = await sharp(slope, { raw: { width: info.width, height: info.height, channels: 1 } }).resize(size, size, { kernel: 'lanczos3' }).webp({ quality: 88, effort: 6 }).toFile(join(LEVEL, 'textures', `${name}.webp`));
    console.log(`${name}.webp: ${size} x ${size}, ${Math.round(kept.size / 1024)} KB`);
  }
}

// ---------------------------------------------------------------- the stars

const CACHE = join(ROOT, '.cache', 'giza');
const STARS = {
  /** Both are kept beside those of Eternal City, which uses them too. */
  way: { file: 'milkyway_2020_8k.exr', from: 'https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004800/a004851/milkyway_2020_8k.exr' },
  list: { file: 'bsc5.dat.gz', from: 'http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz' },
  /** Points of the picture to a degree; the faintest star that is drawn by itself where the viewer looks, and elsewhere. */
  fine: 12,
  faintest: 6.4,
  elsewhere: 4.2,
  /** What of the sky one sees from here at one time: degrees to both sides, and up. */
  side: 47,
  up: 36,
} as const;

async function stars(): Promise<void> {
  const kept = (o: { readonly file: string; readonly from: string }): string => {
    const file = join(ROOT, '.cache', 'city', 'stars', o.file);
    if (!existsSync(file)) throw new Error(`${file} is missing: download it from ${o.from}`);
    return file;
  };
  // The part of the sky that comes by while it turns back: hours (as degrees, eastwards) and height over the equator.
  const middle = WHEEL.from - WHEEL.back / 2 - 90;
  const beside = (ra: number): number => ((((ra - middle + 180) % 360) + 360) % 360) - 180;
  const window = [Infinity, Infinity, -Infinity, -Infinity];
  for (let turned = WHEEL.from - WHEEL.back - 8; turned <= WHEEL.from + 1; turned++)
    for (let side = -STARS.side; side <= STARS.side; side += 2)
      for (let up = -1; up <= STARS.up; up += 1) {
        const [ra, dec] = placeOf({ lat: GIZA.lat, time: turned }, HEADING + side, up);
        for (const [k, v] of [beside(ra), dec].entries()) {
          window[k] = Math.min(window[k]!, v);
          window[k + 2] = Math.max(window[k + 2]!, v);
        }
      }
  const [west, south, east, north] = window.map((v, k) => (k < 2 ? Math.floor(v) - 1 : Math.ceil(v) + 1)) as [number, number, number, number];
  const [wide, high] = [(east - west) * STARS.fine, (north - south) * STARS.fine];
  // NASA's map has its middle at 0 h, and the hours grow to the left. The axis of the earth has moved a little since the year 2000 it is drawn for.
  const spots = new Float32Array(wide * high * 2);
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
    const [ra, dec] = ofToday(TONIGHT).back(middle + west + (x + 0.5) / STARS.fine, north - (y + 0.5) / STARS.fine);
    spots.set([(((0.5 - ra / 360) % 1) + 1) % 1, 0.5 - dec / 180], (y * wide + x) * 2);
  }
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(join(CACHE, 'stars.json'), JSON.stringify({ file: kept(STARS.way), window: [0, 0, 1, 1] }));
  const run = spawnSync(process.env.BLENDER ?? 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe', ['-b', '--factory-startup', '-Y', '-P', join(ROOT, 'scripts', 'bake_city.py'), '--', 'stars', CACHE], { encoding: 'utf8' });
  if (run.status !== 0 || !run.stdout.includes('written stars')) throw new Error(`Blender: ${run.stdout}${run.stderr}`);
  const map = JSON.parse(readFileSync(join(CACHE, 'stars-size.json'), 'utf8')) as Record<'wide' | 'high', number>;
  const raw = readFileSync(join(CACHE, 'stars.f16'));
  const table = Float32Array.from({ length: 65536 }, (_, i) => half(i));
  const px = new Uint16Array(raw.buffer, raw.byteOffset, raw.length / 2);
  const read = (x: number, y: number, c: number): number => table[px[(Math.min(map.high - 1, Math.max(0, y)) * map.wide + ((x + map.wide) % map.wide)) * 3 + c]!]!;
  const light = new Float32Array(wide * high * 3);
  for (let i = 0; i < wide * high; i++) {
    const [u, v] = [spots[i * 2]! * map.wide - 0.5, spots[i * 2 + 1]! * map.high - 0.5];
    const [a, b] = [Math.floor(u), Math.floor(v)];
    for (let c = 0; c < 3; c++) light[i * 3 + c] = (read(a, b, c) * (1 - u + a) + read(a + 1, b, c) * (u - a)) * (1 - v + b) + (read(a, b + 1, c) * (1 - u + a) + read(a + 1, b + 1, c) * (u - a)) * (v - b);
  }
  const top = light.slice().sort()[Math.floor(light.length * 0.999)]!;
  const out = Uint8Array.from(light, (x) => Math.round(255 * Math.sqrt(Math.min(1, x / top))));
  // Its faintest stars would lie over all of the sky like the grain of a film: only the glow of them all together stays.
  const info = await sharp(out, { raw: { width: wide, height: high, channels: 3 } }).median(7).blur(1.1).webp({ quality: 74, smartSubsample: true, effort: 6 }).toFile(join(LEVEL, 'textures', 'milky-way.webp'));
  console.log(`milky-way.webp: ${wide} x ${high}, ${Math.round(info.size / 1024)} KB, brightest ${top.toFixed(4)}`);
  const list = readStars(gunzipSync(readFileSync(kept(STARS.list))).toString('latin1'), -27)
    .map((s) => ({ s, at: ofToday(TONIGHT).there(s.ra, s.dec) }))
    .filter(({ s, at: [ra, dec] }) => {
      return s.mag <= (beside(ra) > west && beside(ra) < east && dec > south && dec < north ? STARS.faintest : STARS.elsewhere);
    })
    .sort((p, q) => p.s.mag - q.s.mag);
  const numbers = list.flatMap(({ s, at: [ra, dec] }) => [Number(ra.toFixed(2)), Number(dec.toFixed(2)), Number(s.mag.toFixed(1)), Number(s.bv.toFixed(1))]);
  writeFileSync(join(LEVEL, 'stars.json'), `${JSON.stringify({ window: [middle + west, south, middle + east, north], stars: numbers })}\n`);
  console.log(`${list.length} stars; the brightest: ${list.slice(0, 8).map(({ s, at }) => `${s.name} ${at[0].toFixed(0)}/${at[1].toFixed(0)}`).join(', ')}`);
}

/** The evening of 26 December 2026, as astronomers count the days. */
const TONIGHT = 2461401.2;
/** A number of 16 bits, as Blender writes them, as an ordinary one. */
const half = (bits: number): number => {
  const [e, m] = [(bits >> 10) & 31, bits & 1023];
  return (bits & 0x8000 ? -1 : 1) * (e === 0 ? m * 2 ** -24 : e === 31 ? 0 : (1 + m / 1024) * 2 ** (e - 15));
};

// ----------------------------------------------------------------

const steps: Record<string, () => Promise<void>> = { pyramid, king: () => statue(STATUES.king), sphinx: () => statue(STATUES.sphinx), sand, stars };
for (const step of process.argv.slice(2)) {
  if (!steps[step]) throw new Error(`Unknown step "${step}": ${Object.keys(steps).join(', ')}`);
  await steps[step]();
}
