/**
 * Builds the level "Eternal City": two banks of the Tiber out of one large model of a Roman temple district
 * (Shahriar Shahrabi's "Rome River Side"), whose pictures have to lose the sunlight they were painted with
 * before another sun can rise over them, and gets the light of torches, altars and moon worked out into it.
 *
 *   node scripts/build-city.ts bare      the model's pictures without the light they were painted with (Blender, three minutes)
 *   node scripts/build-city.ts cut       the parts of the city, set down on both banks, with one picture for all that is seen of them
 *   node scripts/build-city.ts light     what every fire, the moon and the sky throw on them (Blender)
 *   node scripts/build-city.ts arches    a piece of the aqueduct (Sereib's "Medieval Multi-Story Arch Bridge"), with its light (Blender)
 *   node scripts/build-city.ts galley    the ship (jaromir.ternavskiy's "Quadrireme"), one of her oars, and her ropes as lines (Blender)
 *   node scripts/build-city.ts trees     a cypress (ElectroNick) and an umbrella pine (rhcreations), thinned out, with the light that reaches each leaf
 *   node scripts/build-city.ts stars     the Milky Way (NASA's Deep Star Maps) and the bright stars (Yale's catalogue) as they stood over Rome on a night of the year 204 (Blender)
 *   node scripts/build-city.ts shore     the far shore: the Janiculum out of a map of heights (TINITALY), with small pictures of the trees and the houses
 *
 * `place.ts` of the level says what stands where; run `cut light` again when it changes. What the steps hand on
 * to each other lies in the git-ignored `.cache/city/`. Blender is found by the environment variable `BLENDER`,
 * or where it installs itself on Windows.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Vector3 } from 'three';
import { ARCH_SUNS, ARCHES, BEYOND, BOWL, FIRES, GALLEY, HOUSES, LANTERNS, laid, MODEL, MOON, NIGHT, POSTS, QUAY, RIGHT, ROUND, SHORE, SIGNALS, sunSide, towardsSky, UP, type Fires, type Laying } from '../content/stages/eternal-city/place.ts';
import type { Soup } from './cherry-shape.ts';
import { cutAt, faces, filled, heap, newPlaces, repainted, roomsFor, seenBy, used, type Painting, type Room } from './city-shape.ts';
import { shore, trees } from './city-trees.ts';
import { joined, modelOf, readScan, ROOT, writeModel } from './scan.ts';
import { julianDay, nightSky, readStars } from './night-sky.ts';
import { ropesOf, type P3 } from './ship-ropes.ts';

const CACHE = join(ROOT, '.cache', 'city');
const LEVEL = join(ROOT, 'content', 'stages', 'eternal-city');
const LOOK = join(ROOT, 'test-results', 'city');
const BLENDER = process.env.BLENDER ?? 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe';

/** The pictures of the model: the city itself, and the people and things in it. */
const PICTURES = [{ name: 'city', size: 8192 }, { name: 'things', size: 1024 }] as const;
/** The new picture of what is seen: points in width and height, and those round each patch. */
const WIDE = 4096;
const GAP = 2;

const blender = (step: string): void => {
  const run = spawnSync(BLENDER, ['-b', '-Y', '--factory-startup', '-P', join(ROOT, 'scripts', 'bake_city.py'), '--', step, CACHE], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const told = `${run.stdout}${run.stderr}`.split('\n').filter((l) => /mean|written|light by|Error|error/.test(l) && !/CUEW/.test(l));
  console.log(told.join('\n'));
  if (run.status !== 0 || /Traceback/.test(`${run.stdout}${run.stderr}`)) throw new Error(`Blender did not finish "${step}":\n${`${run.stdout}${run.stderr}`.slice(-3000)}`);
};

// ---------------------------------------------------------------- the parts

/** Some of the model, in its own metres, set down in the place. */
function setDown(soup: Soup, l: Laying): Soup {
  const [position, normal] = [new Float32Array(soup.position.length), new Float32Array(soup.normal.length)];
  const flat: Laying = { pivot: [0, 0], at: [0, 0], turn: l.turn };
  for (let i = 0; i < position.length; i += 3) {
    const [x, z] = laid(l, soup.position[i]!, soup.position[i + 2]!);
    const [nx, nz] = laid(flat, soup.normal[i]!, soup.normal[i + 2]!);
    position.set([x, soup.position[i + 1]! + MODEL.over, z], i);
    normal.set([nx, soup.normal[i + 1]!, nz], i);
  }
  return { ...soup, position, normal };
}

interface Box { readonly x: readonly [number, number]; readonly z: readonly [number, number] }
/** What lies between two lines each way: the ground and the walls cut along them, people and things whole. */
function part(soup: Soup, { x, z }: Box): Soup {
  const walls = faces(soup, (_x, _y, _z, t) => soup.picture[t] === 0);
  const things = faces(soup, (_x, _y, _z, t) => soup.picture[t] === 1);
  const cut = cutAt(cutAt(cutAt(cutAt(walls, 0, x[0], 1), 0, x[1], -1), 2, z[0], 1), 2, z[1], -1);
  return heap([cut, faces(things, (a, _b, c) => a > x[0] && a < x[1] && c > z[0] && c < z[1])]).soup;
}

/** The foot of one of the bowls of fire before the round temple, in the model's metres. */
const BOWL_AT = [-11.3, 5, -10.95] as const;
/** Something of the model once more, smaller, on another place. */
const stood = (soup: Soup, from: readonly [number, number, number], size: number, to: readonly [number, number, number]): Soup => ({ ...soup, position: soup.position.map((v, i) => (v - from[i % 3]!) * size + to[i % 3]!) });

/** The parts of the city as they stand in the level, by name. The boats are by themselves: they rise and fall. */
function parts(): { readonly name: string; readonly soup: Soup }[] {
  const { soup: raw, materials, material } = readScan('rome-river-side');
  for (let i = 0; i < raw.position.length; i++) raw.position[i]! *= MODEL.metre;
  const wanted = materials.map((m) => /main|Attach/.test(m));
  // Its flames, its water and the balls that stand for trees go; so do the gate with the bridge before it, the fountain, and the bank on this side.
  const isBoat = (x: number, y: number, z: number): boolean => y < 3.4 && ((x > 11.3 && x < 21.4 && z > 22.35 && z < 26.2) || (x > -27.8 && x < -20.3 && z > 20.75 && z < 23.2));
  const kept = joined(faces(raw, (x, y, z, t) => {
    if (!wanted[material[t]!]) return false;
    if (isBoat(x, y, z)) return y > -1.35;
    if (z > 22.35 || y < -1.6) return false;
    if (x > -13.4 && x < -2.6 && z > 11.9 && z < 15.7 && y > 0.25) return false;
    if (x > -10.6 && x < -5.2 && z > 15.7) return false;
    return Math.hypot(x + 4, z + 1) > 5.8 || y < 0.12;
  }));
  // Which boat, and which water: level faces under the quay, and the curled rim of it, which lies in a band as thin as a hand.
  const corner = (s: Soup, t: number, k: number): number => s.index[t * 3 + k]! * 3 + 1;
  const level = (t: number, s: Soup): boolean => [0, 1, 2].every((k) => Math.abs(s.normal[corner(s, t, k)]!) > 0.9);
  const rim = (t: number, s: Soup): boolean => [0, 1, 2].every((k) => Math.abs(s.position[corner(s, t, k)]! + 0.98) < 0.09);
  const land = faces(kept, (x, y, z, t) => !isBoat(x, y, z) && !rim(t, kept) && !(y < -0.7 && level(t, kept)));
  const boats = faces(kept, (x, y, z, t) => isBoat(x, y, z) && !rim(t, kept) && !(y < -0.95 && level(t, kept)));
  // A bowl of fire like those before the round temple, smaller, for every post of the quay.
  const bowl = faces(land, (x, y, z) => y > BOWL_AT[1] - 0.02 && y < BOWL_AT[1] + 1 && Math.hypot(x - BOWL_AT[0], z - BOWL_AT[2]) < 0.78);
  const lit = (soup: Soup, posts: readonly number[]): Soup => heap([soup, ...posts.map((x) => stood(bowl, BOWL_AT, BOWL, [x, QUAY.top, QUAY.posts]))]).soup;
  return [
    { name: 'right', soup: setDown(lit(part(land, { x: [-3.2, 33.9], z: [-60, 22.35] }), POSTS.right), RIGHT) },
    { name: 'houses', soup: setDown(lit(part(land, { x: [-34, -12.2], z: [-0.5, 22.35] }), POSTS.houses), HOUSES) },
    { name: 'round', soup: setDown(part(land, { x: [-32.4, -6.4], z: [-31.5, -5.2] }), ROUND) },
    { name: 'beyond', soup: setDown(lit(part(land, { x: [-33.9, -12.4], z: [16.3, 21] }), POSTS.beyond), BEYOND) },
    { name: 'boat-right', soup: setDown(faces(boats, (x) => x > 0), RIGHT) },
    { name: 'boat-left', soup: setDown(faces(boats, (x) => x < 0), HOUSES) },
  ];
}

// ---------------------------------------------------------------- cut

/** Eyes round the viewer's, who leans and turns a little; and the same under the water, where the mirror looks from. */
const EYES = ([[0, 0, 0], [1.4, 0.3, 0], [-1.4, 0.3, 0], [0.7, -0.5, -1.2], [-0.7, 0.9, 0.8]] as const).flatMap(([x, y, z]) => [[x, UP + y, z], [x, -(UP + y), z]] as [number, number, number][]);
const SEES = { side: 1.08, low: -0.42, high: 0.62, wide: 4800, tall: 2312 } as const;

const paintingOf = ({ name, size }: (typeof PICTURES)[number]): Painting => {
  const [rgb, own] = [join(CACHE, `${name}-${size}.rgb`), join(CACHE, `${name}-${size}.own`)];
  if (!existsSync(rgb)) throw new Error(`${rgb} is missing: run "node scripts/build-city.ts bare" first`);
  return { size, rgb: readFileSync(rgb), own: readFileSync(own) };
};

async function cut(): Promise<void> {
  const all = parts();
  const { soup, from } = heap(all.map((p) => p.soup));
  console.log(`${soup.picture.length} faces in all: ${all.map((p) => `${p.name} ${p.soup.picture.length}`).join(', ')}`);
  const seen = seenBy(soup.position, soup.index, EYES, SEES);
  const names = all.map((p) => p.name);
  const count = names.map((name, k) => `${name} ${from.reduce((n, f, t) => n + (f === k && seen[t] ? 1 : 0), 0)}`);
  console.log(`seen from the river or in its mirror: ${seen.reduce((a, b) => a + b, 0)}: ${count.join(', ')}`);
  const shown = names.map((_, k) => faces(soup, (_x, _y, _z, t) => from[t] === k && seen[t] === 1));
  const { soup: one, from: of } = heap(shown);
  // As many points a metre as the picture on the screen has there, on a screen 1080 points high.
  const fine = (quality: number) => (x: number, y: number, z: number): number => (1407 * quality) / Math.hypot(x, y - UP, z);
  const sizes = PICTURES.map((p) => p.size);
  let [low, high] = [0.3, 1.6];
  for (let i = 0; i < 9; i++) {
    const middle = (low + high) / 2;
    if (roomsFor(one, sizes, WIDE, GAP, fine(middle)).high <= WIDE) low = middle;
    else high = middle;
  }
  const packed = roomsFor(one, sizes, WIDE, GAP, fine(low));
  console.log(`${packed.rooms.length} patches in ${WIDE} x ${packed.high}, ${low.toFixed(2)} points to one of the screen; ${packed.rooms.filter((r) => r.scale === 1).length} keep their size`);
  const { rgb } = repainted(one, PICTURES.map(paintingOf), packed, WIDE, WIDE);
  mkdirSync(join(LEVEL, 'textures'), { recursive: true });
  await sharp(Buffer.from(rgb.buffer), { raw: { width: WIDE, height: WIDE, channels: 3 } }).webp({ quality: 88, smartSubsample: true, effort: 5 }).toFile(join(LEVEL, 'textures', 'city.webp'));
  const places = newPlaces(one, sizes, packed);
  const uv = places.map((v) => v / WIDE);
  // For Blender and for the last step: what is seen, part by part, and what is not but stands in the light.
  const raw = modelOf();
  names.forEach((name, k) => raw.put(name, faces({ ...one, uv }, (_x, _y, _z, t) => of[t] === k), 'seen'));
  raw.put('hidden', used(faces(soup, (_x, _y, _z, t) => seen[t] === 0)), 'hidden');
  await new NodeIO().write(join(CACHE, 'city-raw.glb'), raw.doc);
  writeFileSync(join(CACHE, 'rooms.json'), JSON.stringify({ wide: WIDE, rooms: packed.rooms }));
  await model(names.map((name, k) => ({ name, soup: faces({ ...one, uv }, (_x, _y, _z, t) => of[t] === k) })), all.map((p) => p.soup));
  console.log('written', join(CACHE, 'city-raw.glb'));
}

/** The model of the level: every part of the city, and one plain shape of everything that stands in the sun. */
async function model(shown: readonly { readonly name: string; readonly soup: Soup }[], all: readonly Soup[]): Promise<void> {
  const { doc, put } = modelOf();
  for (const { name, soup } of shown) put(name, joined(soup), 'city');
  await MeshoptSimplifier.ready;
  // What throws a shadow need not be fine: a hand's breadth is a point of the picture at that distance.
  const whole = joined(heap(all).soup, false);
  const [index, off] = MeshoptSimplifier.simplify(whole.index, whole.position, 3, 60_000 * 3, 0.0009, ['Prune']);
  put('casters', used({ ...whole, index, picture: new Uint8Array(index.length / 3) }), 'shade', 'shape');
  console.log(`casters: ${index.length / 3} of ${whole.index.length / 3} faces, off by ${off.toFixed(5)} of its size`);
  await writeModel(doc, join(LEVEL, 'models', 'city.glb'));
}

// ---------------------------------------------------------------- light

/** What is lit by itself: which fires, and how many rays a point gets. */
const LIGHTS = [
  { name: 'moon', rays: 96 },
  { name: 'sky', rays: 128 },
  { name: 'quay', rays: 192 },
  { name: 'inside', rays: 192 },
  { name: 'altars', rays: 160 },
  { name: 'vesta', rays: 256 },
] as const;
type LightName = (typeof LIGHTS)[number]['name'];
/** The fires that share a light: the stalls and the great temple are so far apart that the level can tell them by their height. */
const SHARES: Record<Fires, LightName> = { quay: 'quay', stalls: 'inside', jove: 'inside', altars: 'altars', vesta: 'vesta' };
/** The new pictures of light: three kinds in each, half as fine as the picture of the city. */
const LIGHT = WIDE / 2;

const half = (bits: number): number => {
  const [e, m] = [(bits >> 10) & 31, bits & 1023];
  return (bits & 0x8000 ? -1 : 1) * (e === 0 ? m * 2 ** -24 : e === 31 ? 0 : (1 + m / 1024) * 2 ** (e - 15));
};

async function light(): Promise<void> {
  const groups = LIGHTS.map(({ name, rays }) => {
    if (name === 'sky') return { name, rays, kind: 'sky' };
    if (name === 'moon') return { name, rays, kind: 'far', way: towardsSky(MOON.azimuth, MOON.height), wide: 1.2 };
    return { name, rays, kind: 'lamps', lamps: FIRES.filter((f) => SHARES[f.kind] === name).map((f) => [f.at[0], f.at[1] + f.tall * 0.4, f.at[2], f.power, f.kind === 'vesta' ? 1 : f.kind === 'jove' ? 0.8 : f.kind === 'stalls' ? 0.15 : 0.28]) };
  });
  writeFileSync(join(CACHE, 'lamps.json'), JSON.stringify({ size: WIDE, groups }));
  blender('light');
  const own = readFileSync(join(CACHE, 'light.own'));
  const { rooms } = JSON.parse(readFileSync(join(CACHE, 'rooms.json'), 'utf8')) as { rooms: Room[] };
  const table = Float32Array.from({ length: 65536 }, (_, i) => half(i));
  const most: number[] = [];
  const maps = LIGHTS.map(({ name }) => {
    const raw = readFileSync(join(CACHE, `light-${name}.f16`));
    const v = Float32Array.from(new Uint16Array(raw.buffer, raw.byteOffset, raw.length / 2), (b) => table[b]!);
    filled(v, 1, own, WIDE, rooms, (_r, out) => void (v[out] = 0));
    // The brightest points lie right under a flame: they may burn out.
    const sample = v.filter((x, i) => own[i] === 1 && x > 0).sort();
    const top = name === 'moon' || name === 'sky' ? 1 : sample[Math.floor(sample.length * 0.997)]!;
    most.push(top);
    const out = new Uint8Array(LIGHT * LIGHT);
    for (let y = 0; y < LIGHT; y++)
      for (let x = 0; x < LIGHT; x++) {
        const o = y * 2 * WIDE + x * 2;
        out[y * LIGHT + x] = Math.round(255 * Math.sqrt(Math.min(1, (v[o]! + v[o + 1]! + v[o + WIDE]! + v[o + WIDE + 1]!) / 4 / top)));
      }
    console.log(`${name}: up to ${top.toFixed(3)}`);
    return out;
  });
  for (const [k, name] of ['light-a', 'light-b'].entries()) {
    const px = Buffer.alloc(LIGHT * LIGHT * 3);
    for (let i = 0; i < LIGHT * LIGHT; i++) for (let c = 0; c < 3; c++) px[i * 3 + c] = maps[k * 3 + c]![i]!;
    const info = await sharp(px, { raw: { width: LIGHT, height: LIGHT, channels: 3 } }).webp({ nearLossless: true, quality: 60, effort: 5 }).toFile(join(LEVEL, 'textures', `${name}.webp`));
    console.log(`${name}.webp: ${Math.round(info.size / 1024)} KB`);
  }
  writeFileSync(join(LEVEL, 'textures', 'light.json'), `${JSON.stringify(Object.fromEntries(LIGHTS.map(({ name }, k) => [name, Number(most[k]!.toPrecision(4))])))}\n`);
}

// ---------------------------------------------------------------- the aqueduct

/** What its light is made of: the sun at three heights in one picture, the sky, the moon and the signal fires in the other. */
const ARCH_LIGHTS = ['low', 'middle', 'high', 'sky', 'moon', 'fires'] as const;
const ARCH = { size: 1024, from: 12, faces: 5200 } as const;
/** The piers of its three rows and their capitals, whose stones are only shells: the middle, half the width and half the depth, from where to where. */
const CORES = [
  ...[12, 24, 36].flatMap((x) => [[x, 1.24, 1.84, -6.3, 0.3], [x, 1.56, 2.33, -0.33, 0.66]]),
  ...[6, 12, 18, 24, 30, 36, 42].flatMap((x) => [[x, 0.68, 1.37, 5.8, 9.2], [x, 0.85, 1.62, 8.87, 9.35]]),
  ...Array.from({ length: 15 }, (_, i) => 3 + i * 3).flatMap((x) => [[x, 0.42, 1.18, 11.8, 13.6], [x, 0.5, 1.31, 13.42, 13.67]]),
];
/** Where its model ends below, in its own units. */
const FOOT = -5.98;

const far = (height: number, azimuth: number) => ({ kind: 'far', way: towardsSky(azimuth, height), wide: 0.8, rays: 48 });

/** The colours and the light of something that Blender has made, as three pictures of the level: `name`, `name-a` with the first three lights, `name-b` with the others. What a full point of each means goes into `name.json`. */
async function pictures(name: string, n: number): Promise<void> {
  await sharp(readFileSync(join(CACHE, `${name}-${n}.rgb`)), { raw: { width: n, height: n, channels: 3 } }).webp({ quality: 86, smartSubsample: true, effort: 5 }).toFile(join(LEVEL, 'textures', `${name}.webp`));
  const table = Float32Array.from({ length: 65536 }, (_, i) => half(i));
  const tops: Record<string, number> = {};
  const maps = ARCH_LIGHTS.map((light) => {
    const raw = readFileSync(join(CACHE, `${name}-${light}.f16`));
    const v = Float32Array.from(new Uint16Array(raw.buffer, raw.byteOffset, raw.length / 2), (b) => table[b]!);
    const lit = v.filter((x) => x > 0).sort();
    const top = light === 'fires' ? lit[Math.floor(lit.length * 0.995)]! : 1;
    tops[light] = Number(top.toPrecision(4));
    return Uint8Array.from(v, (x) => Math.round(255 * Math.sqrt(Math.min(1, x / top))));
  });
  for (const [k, part] of ['a', 'b'].entries()) {
    const px = Buffer.alloc(n * n * 3);
    for (let i = 0; i < n * n; i++) for (let c = 0; c < 3; c++) px[i * 3 + c] = maps[k * 3 + c]![i]!;
    const info = await sharp(px, { raw: { width: n, height: n, channels: 3 } }).webp({ quality: 88, smartSubsample: true, effort: 5 }).toFile(join(LEVEL, 'textures', `${name}-${part}.webp`));
    console.log(`${name}-${part}.webp: ${Math.round(info.size / 1024)} KB`);
  }
  writeFileSync(join(LEVEL, 'textures', `${name}.json`), `${JSON.stringify(tops)}\n`);
}

async function arches(): Promise<void> {
  const [low, high] = [ARCH.from, ARCH.from + ARCHES.piece];
  const signals = Array.from({ length: 9 }, (_, i) => [(i - 3) * SIGNALS.every, SIGNALS.up + FOOT * ARCHES.size + 1.2, 0, SIGNALS.power, 0.8]);
  writeFileSync(join(CACHE, 'arches.json'), JSON.stringify({
    size: ARCH.size, voxel: 0.1, open: 'stone_lime_03', cores: CORES, faces: ARCH.faces, piece: [low, high], foot: FOOT, scale: ARCHES.size, turn: ARCHES.turn,
    groups: [
      ...ARCH_SUNS.map((h, k) => ({ name: ARCH_LIGHTS[k], ...far(h, sunSide(h)) })),
      { name: 'sky', kind: 'sky', rays: 96 },
      { name: 'moon', ...far(MOON.height, MOON.azimuth) },
      { name: 'fires', kind: 'lamps', rays: 128, lamps: signals },
    ],
  }));
  blender('arches');
  await pictures('arches', ARCH.size);
  const doc = await new NodeIO().read(join(CACHE, 'arches-raw.glb'));
  const faces_ = doc.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((t, q) => t + q.getIndices()!.getCount() / 3, 0), 0);
  console.log(`a piece of the aqueduct: ${faces_} faces`);
  await writeModel(doc, join(LEVEL, 'models', 'arches.glb'));
}

// ---------------------------------------------------------------- the galley

const SHIP = { name: 'quadrireme', size: 1024, sail: 'Material.003', banner: 'Material.002', oars: /^Cube\.0(1\d|2\d|3[0-5])$/ } as const;

/** Her own metres out of her model's units: bow towards -x, the water at 0, even about z = 0. */
const shipMetres = (p: readonly number[]): P3 => [p[0]! * GALLEY.metre, (p[1]! - GALLEY.water) * GALLEY.metre, (p[2]! - GALLEY.middle) * GALLEY.metre];

async function galley(): Promise<void> {
  writeFileSync(join(CACHE, 'galley.json'), JSON.stringify({
    size: SHIP.size, without: '^Cube\\.0(1\\d|2\\d|3[0-5])_|zierCurve', scale: GALLEY.metre, middle: [0, -GALLEY.middle], water: GALLEY.water, turn: GALLEY.turn,
    groups: [
      ...ARCH_SUNS.map((h, k) => ({ name: ARCH_LIGHTS[k], ...far(h, sunSide(h)) })),
      { name: 'sky', kind: 'sky', rays: 128 },
      { name: 'moon', ...far(MOON.height, MOON.azimuth) },
      { name: 'fires', kind: 'lamps', rays: 160, lamps: LANTERNS.map(([x, y, z, power]) => [x, y, z, power, 0.15]) },
    ],
  }));
  blender('galley');
  await pictures('galley', SHIP.size);

  const { doc, put } = modelOf();
  // Hull and sails, as Blender hands them back: one part for each of her old materials.
  const raw = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(join(CACHE, 'galley-raw.glb'));
  const groups = new Map<string, Soup[]>();
  for (const q of raw.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
    const floats = (name: string): Float32Array => Float32Array.from(q.getAttribute(name)!.getArray()!);
    const index = Uint32Array.from(q.getIndices()!.getArray()!);
    const material = q.getMaterial()?.getName() ?? '';
    const name = material === SHIP.sail ? 'sail' : material === SHIP.banner ? 'banner' : 'hull';
    (groups.get(name) ?? groups.set(name, []).get(name)!).push({ position: floats('POSITION'), normal: floats('NORMAL'), uv: floats('TEXCOORD_0'), index, picture: new Uint8Array(index.length / 3) });
  }
  for (const [name, soups] of groups) {
    const s = joined(heap(soups).soup);
    put(name, s, 'galley');
    console.log(`${name}: ${s.index.length / 3} faces`);
  }

  // Her oars: all alike. One of them, lying along +x from where it goes through her side, and where they all do.
  const model = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(join(ROOT, 'assets', 'external', 'sketchfab', SHIP.name, 'gltf', 'scene.gltf'));
  const oars: number[][] = [];
  let one: Soup | undefined;
  const ropes: number[][] = [];
  for (const node of model.getRoot().listNodes()) {
    const q = node.getMesh()?.listPrimitives()[0];
    if (!q) continue;
    const m = node.getWorldMatrix();
    const from = q.getAttribute('POSITION')!;
    const corners = Array.from({ length: from.getCount() }, (_, i) => {
      const v = from.getElement(i, []) as number[];
      return shipMetres([0, 1, 2].map((r) => m[r]! * v[0]! + m[4 + r]! * v[1]! + m[8 + r]! * v[2]! + m[12 + r]!));
    });
    const index = Uint32Array.from(q.getIndices()!.getArray()!);
    if (/zierCurve/.test(node.getMesh()!.getName())) {
      const { ropes: found, rest } = ropesOf({ position: Float32Array.from(corners.flat()), index }, 0.2, 0.3);
      console.log(`${found.length} ropes, ${rest.length / 3} faces that are none`);
      const cm = (v: number): number => Math.round(v * 100);
      for (const r of found) if (r.line.length > 1) ropes.push([Math.round(r.thick * 1000), ...r.line.flatMap((p) => p.map(cm))]);
    }
    if (!SHIP.oars.test(node.getParentNode()?.getName() ?? '')) continue;
    for (const side of [1, -1]) {
      const mine = corners.map((c, i) => ({ c, i })).filter(({ c }) => c[2] * side > 0).sort((a, b) => (a.c[2] - b.c[2]) * side);
      const middle = (l: typeof mine): P3 => [0, 1, 2].map((k) => l.reduce((s, { c }) => s + c[k]!, 0) / l.length) as unknown as P3;
      const [inner, outer] = [middle(mine.slice(0, 12)), middle(mine.slice(-8))];
      oars.push([...inner, side]);
      if (one || side < 0) continue;
      const d = new Vector3(...outer).sub(new Vector3(...inner)).normalize();
      // Its blade is broad along the ship: that stays its breadth.
      const broad = new Vector3(1, 0, 0).addScaledVector(d, -d.x).normalize();
      const flat = new Vector3().crossVectors(broad, d);
      const own = new Set(mine.map(({ i }) => i));
      const triangles = Array.from({ length: index.length / 3 }, (_, t) => [index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!]).filter((t) => t.every((i) => own.has(i)));
      const normals = q.getAttribute('NORMAL')!;
      const turned = (v: Vector3): number[] => [v.dot(d), v.dot(flat), v.dot(broad)];
      one = {
        position: Float32Array.from(corners.flatMap((c) => turned(new Vector3(...c).sub(new Vector3(...inner))))),
        normal: Float32Array.from(corners.flatMap((_, i) => {
          const v = normals.getElement(i, []) as number[];
          return turned(new Vector3(...([0, 1, 2].map((r) => m[r]! * v[0]! + m[4 + r]! * v[1]! + m[8 + r]! * v[2]!) as [number, number, number])).normalize());
        })),
        uv: new Float32Array(corners.length * 2),
        index: Uint32Array.from(triangles.flat()),
        picture: new Uint8Array(triangles.length),
      };
    }
  }
  if (!one) throw new Error('no oars in the model');
  put('oar', joined(used(one)), 'galley');
  const mm = (v: number): number => Math.round(v * 1000) / 1000;
  writeFileSync(join(LEVEL, 'rig.json'), `${JSON.stringify({ oars: oars.map((o) => o.map(mm)), ropes })}\n`);
  console.log(`${oars.length} oars, ${ropes.length} ropes in ${ropes.reduce((s, r) => s + (r.length - 1) / 3 - 1, 0)} pieces`);
  await writeModel(doc, join(LEVEL, 'models', 'galley.glb'));
}

// ---------------------------------------------------------------- the stars

const STARS = {
  way: { file: 'milkyway_2020_8k.exr', from: 'https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004800/a004851/milkyway_2020_8k.exr' },
  list: { file: 'bsc5.dat.gz', from: 'http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz' },
  /** Points of the picture to a degree, and the faintest star that is drawn by itself. */
  fine: 16,
  faintest: 6.6,
} as const;

async function stars(): Promise<void> {
  const kept = (o: { readonly file: string; readonly from: string }): string => {
    const file = join(CACHE, 'stars', o.file);
    if (!existsSync(file)) throw new Error(`${file} is missing: download it from ${o.from}`);
    return file;
  };
  const sky = nightSky({ lat: SHORE.lat, lon: SHORE.lon, day: julianDay(NIGHT.year, NIGHT.month, NIGHT.day, NIGHT.hour - SHORE.lon / 15) });
  const [wide, high] = [NIGHT.side * 2 * STARS.fine, NIGHT.up * STARS.fine];
  // Where on the map each point of the picture lies: its middle is 0 h, and the hours grow to the left.
  const spots = new Float32Array(wide * high * 2);
  const box = [1, 1, 0, 0];
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
    const [ra, dec] = sky.seen(SHORE.heading + ((x + 0.5) / wide) * 2 * NIGHT.side - NIGHT.side, (1 - (y + 0.5) / high) * NIGHT.up);
    const spot = [(((0.5 - ra / 360) % 1) + 1) % 1, 0.5 - dec / 180];
    spots.set(spot, (y * wide + x) * 2);
    for (const c of [0, 1]) {
      box[c] = Math.min(box[c]!, spot[c]!);
      box[2 + c] = Math.max(box[2 + c]!, spot[c]!);
    }
  }
  writeFileSync(join(CACHE, 'stars.json'), JSON.stringify({ file: kept(STARS.way), window: box.map((v, i) => Math.min(1, Math.max(0, v + (i < 2 ? -0.002 : 0.002)))) }));
  blender('stars');
  const map = JSON.parse(readFileSync(join(CACHE, 'stars-size.json'), 'utf8')) as Record<'wide' | 'high' | 'x' | 'y' | 'across' | 'down', number>;
  const raw = readFileSync(join(CACHE, 'stars.f16'));
  const table = Float32Array.from({ length: 65536 }, (_, i) => half(i));
  const px = new Uint16Array(raw.buffer, raw.byteOffset, raw.length / 2);
  const read = (x: number, y: number, c: number): number => table[px[(Math.min(map.down - 1, Math.max(0, y)) * map.across + Math.min(map.across - 1, Math.max(0, x))) * 3 + c]!]!;
  const light = new Float32Array(wide * high * 3);
  for (let i = 0; i < wide * high; i++) {
    const [u, v] = [spots[i * 2]! * map.wide - 0.5 - map.x, spots[i * 2 + 1]! * map.high - 0.5 - map.y];
    const [a, b] = [Math.floor(u), Math.floor(v)];
    for (let c = 0; c < 3; c++) light[i * 3 + c] = (read(a, b, c) * (1 - u + a) + read(a + 1, b, c) * (u - a)) * (1 - v + b) + (read(a, b + 1, c) * (1 - u + a) + read(a + 1, b + 1, c) * (u - a)) * (v - b);
  }
  const top = light.slice().sort()[Math.floor(light.length * 0.999)]!;
  const out = Uint8Array.from(light, (x) => Math.round(255 * Math.sqrt(Math.min(1, x / top))));
  const info = await sharp(out, { raw: { width: wide, height: high, channels: 3 } }).webp({ quality: 82, smartSubsample: true, effort: 6 }).toFile(join(LEVEL, 'textures', 'milky-way.webp'));
  console.log(`milky-way.webp: ${wide} x ${high}, ${Math.round(info.size / 1024)} KB, brightest ${top.toFixed(4)}`);
  const list = readStars(gunzipSync(readFileSync(kept(STARS.list))).toString('latin1'), 2000 - NIGHT.year)
    .filter((s) => s.mag <= STARS.faintest)
    .map((s) => ({ s, at: sky.stands(s.ra, s.dec) }))
    .map(({ s, at: [azimuth, up] }) => [((azimuth - SHORE.heading + 540) % 360) - 180, up, s.mag, s.bv, s.name] as const)
    .filter(([side, up]) => Math.abs(side) < NIGHT.side + 4 && up > 0 && up < NIGHT.up + 2)
    .sort((p, q) => p[2] - q[2]);
  writeFileSync(join(LEVEL, 'stars.json'), `${JSON.stringify(list.flatMap(([side, up, mag, bv]) => [Number(side.toFixed(2)), Number(up.toFixed(2)), Number(mag.toFixed(1)), Number(bv.toFixed(1))]))}\n`);
  console.log(`${list.length} stars; the brightest: ${list.slice(0, 12).map(([side, up, mag, , name]) => `${name} ${side.toFixed(0)}/${up.toFixed(0)} (${mag})`).join(', ')}`);
}

// ---------------------------------------------------------------- what to do

for (const step of process.argv.slice(2).length > 0 ? process.argv.slice(2) : ['cut', 'light']) {
  console.log(`--- ${step}`);
  mkdirSync(CACHE, { recursive: true });
  mkdirSync(LOOK, { recursive: true });
  if (step === 'bare') blender('bare');
  else if (step === 'cut') await cut();
  else if (step === 'light') await light();
  else if (step === 'arches') await arches();
  else if (step === 'galley') await galley();
  else if (step === 'trees') await trees(LEVEL);
  else if (step === 'stars') await stars();
  else if (step === 'shore') await shore(LEVEL, CACHE, parts(), PICTURES.map(paintingOf));
  else throw new Error(`no step "${step}"`);
}
