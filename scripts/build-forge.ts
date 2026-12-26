/**
 * Builds Ember Foundry's forge out of its scans: a timber barn for a hall, and in it the machines of a
 * Swedish forge as a museum has scanned them, all lit by nothing but their own fires.
 *
 *   node scripts/fetch-sketchfab.ts c2d7164e11544537b68a46e1afd1e9bf flint-barn --source-only
 *   node scripts/fetch-sketchfab.ts 826ae4cfad1f4db3a9d0eafc5c034dd1 ramnas-steam-hammer --source-only
 *   node scripts/fetch-sketchfab.ts 28239e956b5c430c8069d851df86ee18 stromsberg-furnace --source-only
 *   node scripts/fetch-sketchfab.ts 78683c34ef394476a5d7cd4c79e4aae0 iron-smelt-cart --source-only
 *   node scripts/build-forge.ts [hall] [hammer] [furnace] [cart] [light] [models] [stuff] [--look <folder>]
 *
 * Every step keeps what it made in `.cache/forge/`, so that a later one need not begin at the beginning:
 *
 * hall: the inside of the barn as far as it is seen from where the viewer stands. The daylight in which
 *   it was photographed is taken out of its colours.
 * hammer, furnace, cart: a million triangles each, of which the front is kept and made light; what they
 *   lose of their shape goes into a picture of the way their surface looks.
 * light: how much of each fire, of the sky in the door and of the sun on the floor arrives at every corner
 *   of all that, with its shadows and once thrown back (`light.ts`). It works in several threads.
 * models: all of it in one file for the level, and a small picture of how far the light gets that comes in
 *   by the great door: the shadow of the hammer, in the smoke and on the floor.
 * stuff: the grain of burnt ground and of old timber out of two free photographs, for what lies so close to
 *   the viewer that the scan's own picture grows soft.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { Document, type Accessor } from '@gltf-transform/core';
import { EXTTextureWebP } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { pieces, trianglesOf, type Soup } from './cherry-shape.ts';
import { DOOR, EYE, GROUPS, POSTS, SHADOW, SHEET, SUN_WAY, GRAIN, type Point } from '../content/stages/ember-foundry/place.ts';
import { BARN, EYES, MACHINES, evenedOut, greyed, heart, inPicture, inSight, lampsOf, pressed, seenFrom, smoothed, squared, stand, stored, surfaceIn, withoutScraps, type Machine } from './forge-shape.ts';
import { Rays, bounced, direct, together, type Mesh } from './light.ts';
import { ROOT, SCANS, gather, readScan, writeModel } from './scan.ts';

const args = process.argv.slice(2);
const opt = (flag: string, def: string): string => {
  const i = args.indexOf(flag);
  return i >= 0 ? (args[i + 1] ?? def) : def;
};
const wanted = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const LOOK = opt('--look', '');
const KEEP = join(ROOT, '.cache/forge');
const began = Date.now();
const say = (text: string): void => console.log(`${((Date.now() - began) / 1000).toFixed(0).padStart(4)} s  ${text}`);

// ---------------------------------------------------------------- what a step hands on to the next

interface Part {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly uv: Float32Array;
  readonly index: Uint32Array;
}

function keep(name: string, part: Part): void {
  mkdirSync(KEEP, { recursive: true });
  const { position, normal, uv, index } = part;
  writeFileSync(join(KEEP, `${name}.json`), JSON.stringify({ corners: position.length / 3, triangles: index.length / 3 }));
  writeFileSync(join(KEEP, `${name}.bin`), Buffer.concat([position, normal, uv, index].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))));
}

export function kept(name: string): Part {
  const file = join(KEEP, `${name}.json`);
  if (!existsSync(file)) throw new Error(`build "${name}" first`);
  const { corners, triangles } = JSON.parse(readFileSync(file, 'utf8')) as { corners: number; triangles: number };
  const data = readFileSync(join(KEEP, `${name}.bin`));
  const all = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  return { position: new Float32Array(all, 0, corners * 3), normal: new Float32Array(all, corners * 12, corners * 3), uv: new Float32Array(all, corners * 24, corners * 2), index: new Uint32Array(all, corners * 32, triangles * 3) };
}

/** The same surface with fewer triangles, nowhere further off than `error` metres; with only the corners it needs. */
async function simpler(mesh: Soup, triangles: number, error: number): Promise<Soup> {
  await MeshoptSimplifier.ready;
  const [index] = MeshoptSimplifier.simplify(mesh.index, mesh.position, 3, triangles * 3, error, ['ErrorAbsolute']);
  return trianglesOf({ ...mesh, index, picture: new Uint8Array(index.length / 3) }, Array.from({ length: index.length / 3 }, (_, t) => t));
}

/** The colour of a picture at every corner of a mesh, linear: the mean of the few pixels round it. */
async function coloursOf(piece: Soup, files: readonly string[], size = 1024): Promise<Float32Array> {
  const pictures = await Promise.all(files.map((f) => sharp(f, { limitInputPixels: false }).resize(size, size, { kernel: 'cubic' }).removeAlpha().raw().toBuffer()));
  const out = new Float32Array(piece.position.length);
  for (let t = 0; t < piece.index.length; t += 3) {
    const picture = pictures[piece.picture[t / 3]!]!;
    for (let e = 0; e < 3; e++) {
      const i = piece.index[t + e]!;
      const [x, y] = [Math.min(size - 1, Math.floor(piece.uv[i * 2]! * size)), Math.min(size - 1, Math.floor(piece.uv[i * 2 + 1]! * size))];
      for (let c = 0; c < 3; c++) out[i * 3 + c] = (picture[(y * size + x) * 3 + c]! / 255) ** 2.2;
    }
  }
  return out;
}

// ---------------------------------------------------------------- the hall

/** Width of the hall's picture (pixels), and how many pixels of the scan make one of it. */
const HALL = { wide: 4096, shrink: 1 } as const;

async function buildHall(): Promise<void> {
  const { soup: scan, pictures } = readScan('flint-barn');
  stand(scan, BARN);
  const whole = withoutScraps(scan, pieces(scan.position, scan.index));
  const soup = trianglesOf(scan, whole);
  say(`the barn: ${scan.index.length / 3} triangles, ${scan.index.length / 3 - whole.length} of them scraps in the air; ${POSTS.map((post) => squared(soup, post)).join(' and ')} corners of its posts squared, ${pressed(soup, SHEET)} of a folded sheet pressed flat`);
  const rays = new Rays(soup);
  say('a tree of boxes over it');
  // All of it throws shadows and light, not only what is seen.
  keep('hall-shade', await simpler(soup, 110_000, 0.06));
  const seen = seenFrom(soup, rays, EYES).filter((t) => inSight(soup, t));
  const piece = trianglesOf(soup, seen);
  say(`to be seen from ${EYE.join(', ')}: ${seen.length} triangles, ${piece.position.length / 3} corners`);

  // The daylight comes out of its colours, and the blue sheets lose theirs.
  const colour = await coloursOf(piece, pictures);
  for (let i = 0; i < colour.length; i += 3) colour.set(greyed(colour[i]!, colour[i + 1]!, colour[i + 2]!), i);
  const by = evenedOut(piece, colour, 1.2);
  say('evened out');
  const { picture, high, uv, patches } = await gather(piece, pictures, HALL.wide, HALL.shrink);
  say(`its picture: ${patches} patches in ${HALL.wide} x ${high}`);
  const LESS = 4;
  const [w, h] = [HALL.wide / LESS, high / LESS];
  const map = inPicture(uv, piece.index, by, 3, w, h, 1);
  for (let y = 0; y < high; y++) {
    // Even between the coarser pixels.
    const [v, fy] = split((y + 0.5) / LESS - 0.5, h);
    for (let x = 0; x < HALL.wide; x++) {
      const [u, fx] = split((x + 0.5) / LESS - 0.5, w);
      const at = (y * HALL.wide + x) * 3;
      const lin = greyed((picture[at]! / 255) ** 2.2, (picture[at + 1]! / 255) ** 2.2, (picture[at + 2]! / 255) ** 2.2);
      for (let c = 0; c < 3; c++) {
        const [a, b, d, e] = [map[(v * w + u) * 3 + c]!, map[(v * w + u + 1) * 3 + c]!, map[((v + 1) * w + u) * 3 + c]!, map[((v + 1) * w + u + 1) * 3 + c]!];
        const f = (a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy;
        picture[at + c] = Math.round(Math.min(1, lin[c]! * f) ** (1 / 2.2) * 255);
      }
    }
  }
  say('painted');
  // The hearts of the two torn posts, in the colour that most of the post has.
  const parts: (Mesh & { readonly uv: Float32Array })[] = [{ position: piece.position, normal: piece.normal, index: piece.index, uv }];
  for (const post of POSTS) {
    const on = Array.from({ length: uv.length / 2 }, (_, i) => i).filter((i) => boxed(piece.position, i, [[post.x - 0.3, 1.2, post.z - 0.3], [post.x + 0.3, 3, post.z + 0.3]]));
    const light = (i: number): number => colour[i * 3]! * by[i * 3]! + colour[i * 3 + 1]! * by[i * 3 + 1]!;
    on.sort((a, b) => light(a) - light(b));
    const i = on[on.length >> 1]!;
    parts.push(heart(post, [uv[i * 2]!, uv[i * 2 + 1]!], 5.2));
  }
  const all = together(parts);
  keep('hall', { position: all.position, normal: all.normal, uv: Float32Array.from(parts.flatMap((p) => Array.from(p.uv))), index: all.index });
  await sharp(picture, { raw: { width: HALL.wide, height: high, channels: 3 } }).webp({ quality: 84, effort: 4 }).toFile(join(KEEP, 'hall.webp'));
  if (LOOK) await sharp(picture, { raw: { width: HALL.wide, height: high, channels: 3 } }).resize(2048).jpeg({ quality: 85 }).toFile(join(resolve(LOOK), 'hall-picture.jpg'));
  say('kept');
}

/** The pixel before a place and how far on to the next one it is. */
function split(at: number, size: number): readonly [number, number] {
  const a = Math.min(size - 2, Math.max(0, Math.floor(at)));
  return [a, Math.min(1, Math.max(0, at - a))];
}

// ---------------------------------------------------------------- the machines

/** For each picture of a scan's colours the one of its relief. */
function reliefsOf(name: string): readonly (string | undefined)[] {
  const dir = join(SCANS, name, 'gltf');
  const json = JSON.parse(readFileSync(join(dir, 'scene.gltf'), 'utf8')) as {
    readonly images: readonly { readonly uri: string }[];
    readonly textures: readonly { readonly source: number }[];
    readonly materials: readonly { readonly pbrMetallicRoughness?: { readonly baseColorTexture?: { readonly index: number } }; readonly normalTexture?: { readonly index: number } }[];
  };
  const out: (string | undefined)[] = json.images.map(() => undefined);
  for (const m of json.materials) {
    const [colour, relief] = [m.pbrMetallicRoughness?.baseColorTexture, m.normalTexture];
    if (colour && relief) out[json.textures[colour.index]!.source] = join(dir, json.images[json.textures[relief.index]!.source]!.uri);
  }
  return out;
}

/** Copies of pictures that all have the same size; an empty one where there is none. */
async function sameSize(files: readonly (string | undefined)[], used: ReadonlySet<number>, size: number, name: string, empty: string): Promise<string[]> {
  const out: string[] = [];
  for (const [i, file] of files.entries()) {
    const to = join(KEEP, `${name}-${i}.png`);
    const image = file && used.has(i) ? sharp(file, { limitInputPixels: false }).removeAlpha().resize(size, size, { kernel: 'cubic' }) : sharp({ create: { width: size, height: size, channels: 3, background: empty } });
    await image.png({ compressionLevel: 1 }).toFile(to);
    out.push(to);
  }
  return out;
}

const boxed = (p: Float32Array, i: number, [low, high]: readonly [Point, Point]): boolean => [0, 1, 2].every((c) => p[i * 3 + c]! >= low[c]! && p[i * 3 + c]! <= high[c]!);

async function buildMachine(name: string, m: Machine): Promise<void> {
  const { soup, pictures, material, materials } = readScan(m.scan);
  say(`${name}: ${soup.index.length / 3} triangles`);
  const corner = (t: number, e: number): number => soup.index[t * 3 + e]!;
  const all = Array.from({ length: soup.index.length / 3 }, (_, t) => t);
  for (const [part, of] of Object.entries(m.parts)) {
    // The scan's own space, in which the boxes are given; a triangle belongs where all its corners are.
    const which = all.filter((t) => {
      const kind = materials[material[t]!]!;
      if (of.materials && !of.materials.some((k) => kind.startsWith(k))) return false;
      if (of.inside && ![0, 1, 2].every((e) => of.inside!.some((box) => boxed(soup.position, corner(t, e), box)))) return false;
      if (of.outside && [0, 1, 2].every((e) => of.outside!.some((box) => boxed(soup.position, corner(t, e), box)))) return false;
      // The ground it was scanned on.
      return of.ground === undefined || ![0, 1, 2].every((e) => soup.position[corner(t, e) * 3 + 1]! < of.ground! && soup.normal[corner(t, e) * 3 + 1]! > 0.75);
    });
    const whole = trianglesOf(soup, which);
    stand(whole, m.stand);
    const shade = await simpler(whole, Math.min(of.triangles, 40_000), 0.02);
    keep(`${name}-${part}-shade`, shade);
    say(`  ${part}: ${which.length} triangles, for its shadow ${shade.index.length / 3}`);
    const seen = seenFrom(whole, new Rays(shade), EYES.slice(0, 5), 0.02, 0.07).filter((t) => inSight(whole, t));
    const piece = trianglesOf(whole, seen);
    say(`  to be seen: ${seen.length}`);
    const used = new Set(piece.picture);
    const colours = await sameSize(pictures, used, m.size, `${name}-colour`, '#808080');
    const reliefs = await sameSize(reliefsOf(m.scan), used, m.size, `${name}-relief`, '#8080ff');
    const { picture, high, uv, patches } = await gather(piece, colours, of.wide, m.shrink);
    const relief = await gather(piece, reliefs, of.wide, m.shrink);
    say(`  its picture: ${patches} patches in ${of.wide} x ${high}`);
    const surface = surfaceIn(piece, uv, relief.picture, of.wide, high);
    const light = await simpler({ ...piece, uv }, of.triangles, m.error);
    say(`  made light: ${light.index.length / 3} triangles, ${light.position.length / 3} corners`);
    keep(`${name}-${part}`, light);
    const raw = { raw: { width: of.wide, height: high, channels: 3 as const } };
    await sharp(picture, raw).webp({ quality: 84, effort: 4 }).toFile(join(KEEP, `${name}-${part}.webp`));
    await sharp(surface, raw).webp({ quality: 88, effort: 4 }).toFile(join(KEEP, `${name}-${part}-surface.webp`));
    if (LOOK) for (const [what, data] of [['colour', picture], ['surface', surface]] as const) await sharp(data, raw).resize(1024).jpeg({ quality: 85 }).toFile(join(resolve(LOOK), `${name}-${part}-${what}.jpg`));
  }
}

// ---------------------------------------------------------------- the light

/** What a thread is asked for: the light on some corners. */
interface Task {
  /** Light straight from the lamps; the same with the sun, roughly, for what is thrown back of it; and that. */
  readonly kind: 'direct' | 'rough' | 'bounced';
  readonly position: Float32Array;
  readonly normal: Float32Array;
}
interface Scene {
  readonly mesh: Mesh;
  /** Only for light that is thrown back. */
  readonly light?: Float32Array;
  readonly albedo?: Float32Array;
}
const NONE = new Uint32Array(0);
const RAYS = { direct: { fire: 14, sky: 4 }, rough: { fire: 3, sky: 1 }, back: 64 } as const;

/** Whether the light of the sun reaches a place: the way back to it is free, and leads out through the door. */
function sunAt(rays: Rays, x: number, y: number, z: number): number {
  const [dx, dy, dz] = SUN_WAY;
  const t = (x - DOOR.x) / dx;
  if (t <= 0) return x < DOOR.x ? 1 : 0;
  const [py, pz] = [y - dy * t, z - dz * t];
  if (py < DOOR.y0 || py > DOOR.y1 || pz < DOOR.z0 || pz > DOOR.z1) return 0;
  return rays.blocked(x, y, z, -dx, -dy, -dz, t) ? 0 : 1;
}

function work(scene: Scene, rays: Rays, task: Task): Float32Array {
  const mesh: Mesh = { position: task.position, normal: task.normal, index: NONE };
  const groups = GROUPS.length;
  if (task.kind === 'bounced') return bounced(mesh, { mesh: scene.mesh, rays, light: scene.light!, albedo: scene.albedo! }, { groups, rays: RAYS.back, far: 40 });
  const lamps = lampsOf();
  const out = direct(mesh, rays, lamps.filter((l) => !l.facing), { groups, rays: RAYS[task.kind].fire });
  const sky = direct(mesh, rays, lamps.filter((l) => l.facing), { groups, rays: RAYS[task.kind].sky });
  for (let i = 0; i < out.length; i++) out[i] = out[i]! + sky[i]!;
  if (task.kind === 'rough') {
    const of = GROUPS.indexOf('sun');
    const { position: p, normal: n } = mesh;
    for (let i = 0; i < p.length / 3; i++) {
      const cos = -(n[i * 3]! * SUN_WAY[0] + n[i * 3 + 1]! * SUN_WAY[1] + n[i * 3 + 2]! * SUN_WAY[2]);
      if (cos > 0) out[i * groups + of] = cos * sunAt(rays, p[i * 3]! + n[i * 3]! * 0.02, p[i * 3 + 1]! + n[i * 3 + 1]! * 0.02, p[i * 3 + 2]! + n[i * 3 + 2]! * 0.02);
    }
  }
  return out;
}

/** The light on all corners of a mesh, worked out by several threads that each take every so many corners. */
async function lit(scene: Scene, mesh: Pick<Mesh, 'position' | 'normal'>, kind: Task['kind']): Promise<Float32Array> {
  const corners = mesh.position.length / 3;
  const groups = GROUPS.length;
  const threads = Math.max(1, Math.min(6, Math.floor(availableParallelism() / 4)));
  const out = new Float32Array(corners * groups);
  await Promise.all(
    Array.from({ length: threads }, async (_, k) => {
      const mine = Array.from({ length: Math.ceil((corners - k) / threads) }, (_, i) => k + i * threads);
      const pick = (from: Float32Array): Float32Array => Float32Array.from({ length: mine.length * 3 }, (_, i) => from[mine[Math.floor(i / 3)]! * 3 + (i % 3)]!);
      const task: Task = { kind, position: pick(mesh.position), normal: pick(mesh.normal) };
      const found = await new Promise<Float32Array>((done, fail) => {
        const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { scene, task } });
        worker.once('message', done);
        worker.once('error', fail);
      });
      mine.forEach((i, at) => out.set(found.subarray(at * groups, (at + 1) * groups), i * groups));
    }),
  );
  return out;
}

/** What of the light that falls on it a thing throws back: old brick and wood, and black iron. */
const ALBEDO = { hall: 0.3, iron: 0.14 } as const;

async function buildLight(): Promise<void> {
  const parts = Object.entries(MACHINES).flatMap(([name, m]) => Object.keys(m.parts).map((part) => `${name}-${part}`));
  const shades = ['hall', ...parts].map((name) => ({ name, ...kept(`${name}-shade`) }));
  // The glowing things do not stand in their own light.
  const solid = shades.filter((s) => s.name !== 'cart-lump');
  const mesh = together(solid);
  const albedo = new Float32Array(mesh.position.length / 3);
  mesh.from.forEach((at, i) => albedo.fill(solid[i]!.name === 'hall' ? ALBEDO.hall : ALBEDO.iron, at, mesh.from[i + 1] ?? albedo.length));
  say(`light: ${mesh.index.length / 3} triangles throw shadows`);
  const plain: Scene = { mesh: { position: mesh.position, normal: mesh.normal, index: mesh.index } };
  const first = await lit(plain, mesh, 'rough');
  say('the light that falls on them');
  const scene: Scene = { ...plain, light: first, albedo };
  for (const name of ['hall', ...parts.filter((p) => p !== 'cart-lump')]) {
    const part = kept(name);
    const [straight, back] = [await lit(plain, part, 'direct'), await lit(scene, part, 'bounced')];
    const soft = smoothed(part, back, GROUPS.length, 3);
    const fine = smoothed(part, straight, GROUPS.length, 1);
    for (let i = 0; i < soft.length; i++) soft[i] = soft[i]! + fine[i]!;
    writeFileSync(join(KEEP, `${name}.light`), Buffer.from(soft.buffer));
    say(`  ${name}: ${part.position.length / 3} corners`);
  }
}

// ---------------------------------------------------------------- what the level gets

const LEVEL = join(ROOT, 'content/stages/ember-foundry');

async function buildModels(): Promise<void> {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const accessor = (type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4', array: Float32Array | Uint32Array | Uint8Array): Accessor => doc.createAccessor().setType(type).setArray(array as Float32Array<ArrayBuffer>).setBuffer(buffer);
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const scene = doc.createScene('forge');
  const picture = (name: string) => doc.createTexture(name).setImage(readFileSync(join(KEEP, `${name}.webp`))).setMimeType('image/webp');
  const parts = Object.entries(MACHINES).flatMap(([name, m]) => Object.keys(m.parts).map((part) => `${name}-${part}`));
  for (const name of ['hall', ...parts]) {
    const { position, normal, uv, index } = kept(name);
    const material = doc.createMaterial(name).setBaseColorTexture(picture(name)).setMetallicFactor(0).setRoughnessFactor(1);
    // Which way the surface looks, in the hall's own space: the level reads it as it is.
    if (existsSync(join(KEEP, `${name}-surface.webp`))) material.setNormalTexture(picture(`${name}-surface`));
    const primitive = doc.createPrimitive().setMaterial(material).setAttribute('POSITION', accessor('VEC3', position)).setAttribute('NORMAL', accessor('VEC3', normal)).setAttribute('TEXCOORD_0', accessor('VEC2', uv)).setIndices(accessor('SCALAR', index));
    const mesh = doc.createMesh(name).addPrimitive(primitive);
    const file = join(KEEP, `${name}.light`);
    if (existsSync(file)) {
      const data = readFileSync(file);
      const { full, share } = stored(new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)), GROUPS.length);
      for (const half of [0, 1]) {
        const bytes = Uint8Array.from({ length: (position.length / 3) * 4 }, (_, i) => Math.round(share[Math.floor(i / 4) * GROUPS.length + half * 4 + (i % 4)]! * 255));
        primitive.setAttribute(`_LIT${half}`, accessor('VEC4', bytes).setNormalized(true));
      }
      mesh.setExtras({ full: full.map((v) => Number(v.toPrecision(4))) });
    }
    scene.addChild(doc.createNode(name).setMesh(mesh));
    say(`${name}: ${index.length / 3} triangles`);
  }
  await writeModel(doc, join(LEVEL, 'models/forge.glb'));

  // How far the light from the door gets, in 16 bits (red the high ones): for every place of the door, along its way.
  const shades = ['hall', ...parts.filter((p) => p !== 'cart-lump')].map((name) => kept(`${name}-shade`));
  const rays = new Rays(together(shades));
  const { wide, high, far } = SHADOW;
  const data = Buffer.alloc(wide * high * 3);
  for (let row = 0; row < high; row++)
    for (let x = 0; x < wide; x++) {
      const [y, z] = [DOOR.y1 - ((row + 0.5) / high) * (DOOR.y1 - DOOR.y0), DOOR.z0 + ((x + 0.5) / wide) * (DOOR.z1 - DOOR.z0)];
      const t = Math.round((Math.min(far, rays.nearest(DOOR.x + 0.02, y, z, ...SUN_WAY, far) + 0.02) / far) * 65535);
      data.set([t >> 8, t & 255, 0], (row * wide + x) * 3);
    }
  await sharp(data, { raw: { width: wide, height: high, channels: 3 } }).png({ compressionLevel: 9 }).toFile(join(LEVEL, 'textures/door-shadow.png'));
  if (LOOK) await sharp(Buffer.from(data.filter((_, i) => i % 3 === 0)), { raw: { width: wide, height: high, channels: 1 } }).png().toFile(join(resolve(LOOK), 'door-shadow.png'));
  say('the shadow of what stands in the door');
}

/** The free pictures (Poly Haven, CC0). */
const STUFF = ['burned_ground_01/burned_ground_01_diff_1k.jpg', 'rough_wood/rough_wood_diffuse_2k.jpg'] as const;

async function buildStuff(): Promise<void> {
  const size = 1024;
  const out = Buffer.alloc(size * size * 3);
  for (const [c, file] of STUFF.entries()) {
    const picture = sharp(join(ROOT, 'assets/external/polyhaven', file)).resize(size, size).greyscale();
    // Its surroundings: the picture repeats, so it is blurred with its own other side round it.
    const round = await sharp(await picture.clone().extend({ top: 128, bottom: 128, left: 128, right: 128, extendWith: 'repeat' }).png().toBuffer()).blur(26).extract({ left: 128, top: 128, width: size, height: size }).greyscale().raw().toBuffer();
    const own = await picture.raw().toBuffer();
    for (let i = 0; i < size * size; i++) out[i * 3 + c] = Math.round(Math.min(1, ((own[i]! + 4) / (round[i]! + 4)) ** 1.5 / GRAIN) * 255);
  }
  await sharp(out, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: 86, effort: 5 }).toFile(join(LEVEL, 'textures/close.webp'));
  say('the grain of ground and timber');
}

if (!isMainThread) {
  const { scene, task } = workerData as { scene: Scene; task: Task };
  const found = work(scene, new Rays(scene.mesh), task);
  parentPort!.postMessage(found, [found.buffer as ArrayBuffer]);
}

if (isMainThread && wanted.includes('hall')) await buildHall();
if (isMainThread) for (const [name, machine] of Object.entries(MACHINES)) if (wanted.includes(name)) await buildMachine(name, machine);
if (isMainThread && wanted.includes('light')) await buildLight();
if (isMainThread && wanted.includes('models')) await buildModels();
if (isMainThread && wanted.includes('stuff')) await buildStuff();
