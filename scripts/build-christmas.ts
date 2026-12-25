/**
 * Builds the models of Christmas Eve out of their downloads:
 *
 *   node scripts/fetch-sketchfab.ts 8869f2de566047a4aa1189ce1be56bd8 winter-cottage --source-only
 *   node scripts/fetch-sketchfab.ts 522f917e745a4cfc89ba12e2d7c88d76 norway-spruce --source-only
 *   node scripts/fetch-sketchfab.ts 52df21b7acba42b5b9ba97d2f228210a christmas-sleigh --source-only
 *   node scripts/fetch-sketchfab.ts 83daad8419594199969362c5a5199235 santa-andrettia --source-only
 *   node scripts/fetch-sketchfab.ts de23837809ab4afa92e73bc3244100d4 christmas-star --source-only
 *   node scripts/fetch-sketchfab.ts d7cccc81d91c41a5aa86be9a2d88ec20 christmas-bauble --source-only
 *   node scripts/build-christmas.ts [cottage] [tree] [sleigh] [trim] [--look <folder>]
 *   node scripts/build-christmas.ts moon --from <lroc_color_poles_1k.jpg or a larger one, from https://svs.gsfc.nasa.gov/4720/>
 *   node scripts/build-christmas.ts snow --from <the unpacked 2K-JPG download of https://ambientcg.com/view?id=Snow010A>
 *
 * cottage: a snowed-in cottage with its stacked firewood and its icicles, scanned from photographs
 *   (CEDET-CIIRC-CVUT, CC BY). Cut out of its hillside with a strip of the yard, without the little
 *   bare tree of which the scan has made lumps (`christmas-shape.ts`), its two pictures put into one.
 *     content/shared/creatures/winter-cottage.glb
 *     content/stages/christmas-eve/cottage-ground.json   heights of the ground round it, in centimetres
 * tree: a Norway spruce of the botanical series "Realistic HD" (PlantCatalog, CC BY), without its dead
 *   wood and without what only its first renderer needed.
 *     content/shared/creatures/norway-spruce.glb
 * sleigh: a sleigh with its lanterns, bells and presents (Phil Gornall, CC BY) and the figure of Santa
 *   Claus who drives it (andrettia, CC BY), sat down in it; all their paint in one picture.
 *     content/shared/creatures/santa-sleigh.glb   the meshes `sleigh` and `santa`; z is the way they
 *         drive, y 0 the snow. `_stuff`: how much of it is metal, and how much it shines by itself.
 *         `_arm`: how far a point goes with his left (1) or his right arm (-1), and with the forearm
 * trim: what hangs in the tree: a gold star for its top (Criistinaa, CC BY) and a glass bauble (Phil
 *   Gornall, CC BY), of the five colours of its set the form alone: the level gives it its colour.
 *     content/shared/creatures/christmas-trim.glb   the meshes `star` (its middle in the origin, a metre
 *         high) and `bauble` (hangs from the origin, a metre across)
 * moon: the side of the moon that looks at the earth, out of the colour map of NASA's CGI Moon Kit.
 *     content/shared/textures/full-moon.webp   north is up; the disc fills the square
 * snow: fresh snow, photographed from above (ambientCG, CC0). Only its shape is kept, no colours: how it
 *   leans (red to the right, green up) and how high it lies (blue).
 *     content/stages/christmas-eve/textures/snow-soft.webp
 */
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Document, NodeIO, type Accessor } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, flatten, join as joinMeshes, prune, simplify, simplifyPrimitive, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { trianglesOf } from './cherry-shape.ts';
import { HIPS, armOf, cottageOf, seated, toHouse, yardGround } from './christmas-shape.ts';
import { PLAIN, ROOT, SCANS, gather, readScan, writeModel } from './scan.ts';

const args = process.argv.slice(2);
const opt = (flag: string, def: string): string => {
  const i = args.indexOf(flag);
  return i >= 0 ? (args[i + 1] ?? def) : def;
};
const wanted = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const LOOK = opt('--look', '');
const MODELS = join(ROOT, 'content/shared/creatures');
const LEVEL = join(ROOT, 'content/stages/christmas-eve');

// ---------------------------------------------------------------- the cottage

/** Width of the cottage's own picture, and how many pixels of the scan make one of it. It is seen from sixty metres. */
const PICTURE = 2048;
const SHRINK = 2;

async function buildCottage(): Promise<void> {
  const { soup, pictures } = readScan('winter-cottage');
  toHouse(soup);
  const piece = trianglesOf(soup, cottageOf(soup));
  console.log(`cottage: ${piece.index.length / 3} of ${soup.index.length / 3} triangles`);
  const { picture, high, uv, patches } = await gather(piece, pictures, PICTURE, SHRINK);
  console.log(`pictures: ${patches} patches in ${PICTURE} x ${high}`);

  const doc = new Document();
  const buffer = doc.createBuffer();
  const accessor = (type: 'SCALAR' | 'VEC2' | 'VEC3', array: Float32Array | Uint32Array): Accessor => doc.createAccessor().setType(type).setArray(array as Float32Array<ArrayBuffer>).setBuffer(buffer);
  const map = doc.createTexture('cottage').setImage(await sharp(picture, { raw: { width: PICTURE, height: high, channels: 3 } }).webp({ quality: 82, effort: 5 }).toBuffer()).setMimeType('image/webp');
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const wall = doc.createMaterial('cottage').setBaseColorTexture(map).setMetallicFactor(0).setRoughnessFactor(1);
  const primitive = doc.createPrimitive().setMaterial(wall).setAttribute('POSITION', accessor('VEC3', piece.position)).setAttribute('NORMAL', accessor('VEC3', piece.normal)).setAttribute('TEXCOORD_0', accessor('VEC2', uv)).setIndices(accessor('SCALAR', piece.index));
  doc.createScene('cottage').addChild(doc.createNode('cottage').setMesh(doc.createMesh('cottage').addPrimitive(primitive)));
  if (LOOK) await sharp(picture, { raw: { width: PICTURE, height: high, channels: 3 } }).jpeg({ quality: 85 }).toFile(join(resolve(LOOK), 'cottage-picture.jpg'));
  // Three centimetres off is less than a pixel from where it is seen.
  await MeshoptSimplifier.ready;
  await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.3, error: 0.0012 }), prune());
  console.log(`simplified: ${doc.getRoot().listMeshes()[0]!.listPrimitives()[0]!.getIndices()!.getCount() / 3} triangles`);
  await writeModel(doc, join(MODELS, 'winter-cottage.glb'));

  const ground = yardGround(piece.position, { x0: -16, x1: 17, z0: -12, z1: 14 });
  const rows = Array.from({ length: ground.nz }, (_, j) => `    ${Array.from(ground.high.slice(j * ground.nx, (j + 1) * ground.nx), (h) => Math.round(h * 100)).join(', ')}`);
  writeFileSync(join(LEVEL, 'cottage-ground.json'), `{\n  "x0": ${ground.x0},\n  "z0": ${ground.z0},\n  "step": ${ground.step},\n  "nx": ${ground.nx},\n  "nz": ${ground.nz},\n  "high": [\n${rows.join(',\n')}\n  ]\n}\n`);
}

// ---------------------------------------------------------------- the spruce

/** The pictures of its twigs are long strips: how wide each may stay (pixels). */
const STRIPS: Readonly<Record<string, number>> = { Picea_fol_1: 128, Picea_fol_2_long: 128, Picea_fol_2: 128, Picea_fol_2_short: 128, Picea_abies_bark_1: 256 };

async function buildTree(): Promise<void> {
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(join(SCANS, 'norway-spruce/gltf/scene.gltf'));
  const root = doc.getRoot();
  // What the wood of the saw cuts, the dead twigs and the stubs show is hidden in its crown.
  for (const mesh of root.listMeshes())
    for (const p of mesh.listPrimitives()) {
      const name = p.getMaterial()?.getName() ?? '';
      if (/trunk_cut|brch_dead|brch_cut/.test(name)) p.dispose();
      // Its dying twigs are as green as the others here: it is winter, and they carry snow.
      else if (/_dying$/.test(name)) p.setMaterial(root.listMaterials().find((m) => m.getName() === name.replace(/_dying$/, '')) ?? p.getMaterial());
    }
  await MeshoptSimplifier.ready;
  for (const m of root.listMaterials()) {
    m.setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null).setMetallicFactor(0).setRoughnessFactor(1).setDoubleSided(true);
    const wide = STRIPS[m.getName()];
    const picture = m.getBaseColorTexture();
    if (/fol/.test(m.getName())) m.setAlphaMode('MASK').setAlphaCutoff(0.4);
    if (!wide || !picture?.getImage()) continue;
    const { width = 1, height = 1 } = await sharp(picture.getImage()!).metadata();
    const image = await sharp(picture.getImage()!).resize(wide, Math.round((height * wide) / width), { kernel: 'lanczos3', fit: 'fill' }).webp({ quality: 84, alphaQuality: 90, effort: 6, exact: true }).toBuffer();
    picture.setImage(image).setMimeType('image/webp');
  }
  doc.createExtension(EXTTextureWebP).setRequired(true);
  await doc.transform(prune(), dedup(), flatten(), joinMeshes({ keepNamed: false }), weld());
  // Its branches are round to the millimetre; from forty metres they are lines.
  for (const mesh of root.listMeshes())
    for (const p of mesh.listPrimitives()) {
      const name = p.getMaterial()?.getName() ?? '';
      if (/branch|bark/.test(name)) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: 0.22, error: 0.002 });
      console.log(`  ${name}: ${p.getIndices()!.getCount() / 3} triangles`);
    }
  await doc.transform(prune());
  await writeModel(doc, join(MODELS, 'norway-spruce.glb'));
}

// ---------------------------------------------------------------- the sleigh and who sits in it

/** The sleigh was made for giants: its seat is higher than a table. */
const SMALLER = 0.65;
/** The middle of its runners in the file, and the height of their soles. */
const SLEIGH = { x: 0.86, y: -0.83, z: 1.88 } as const;
/** Where he sits: his hips, in metres over the snow and before the middle of the sleigh. */
const SEAT = { y: 0.9, z: -0.36 } as const;

/** Where the paint of each material goes in the picture they share (x, y, size), how much of it is metal and how much it shines. */
const PAINT = { wide: 2048, high: 1536 } as const;
const CELLS: Readonly<Record<string, readonly [x: number, y: number, wide: number, high: number, metal: number, glow: number]>> = {
  sleigh_body: [0, 0, 1024, 1024, 0, 0],
  Santa_ClausSanta_Claus: [1024, 0, 1024, 1024, 0, 0],
  trim: [0, 1024, 512, 512, 1, 0],
  Backseat: [512, 1024, 512, 512, 0, 0],
  seat: [1024, 1024, 256, 256, 0, 0],
  bells: [1280, 1024, 256, 256, 1, 0],
  Material_59: [1536, 1024, 256, 256, 1, 0],
  holly: [1792, 1024, 256, 128, 0, 0],
  Material_60: [1792, 1024, 256, 128, 0, 0],
  Material_58: [1792, 1152, 64, 64, 0, 0],
  backrail: [1856, 1152, 64, 64, 1, 0],
  buttons: [1920, 1152, 64, 64, 1, 0],
  Material_46: [1984, 1152, 64, 64, 0, 1],
  Material_239: [1024, 1280, 128, 128, 0.4, 0],
  Material_240: [1152, 1280, 128, 128, 0, 0],
  Material_241: [1280, 1280, 128, 128, 0, 0],
  Material_242: [1408, 1280, 128, 128, 0, 0],
  Material_243: [1536, 1280, 128, 128, 0, 0],
  Material_244: [1664, 1280, 128, 128, 0.4, 0],
};
/** Pixels at a cell's edge that repeat it, so that no neighbour shines in. */
const RIM = 3;

async function buildSleigh(): Promise<void> {
  const sheet = Buffer.alloc(PAINT.wide * PAINT.high * 4, 0);
  const doc = new Document();
  const buffer = doc.createBuffer();
  const accessor = (type: 'SCALAR' | 'VEC2' | 'VEC3', array: Float32Array | Uint32Array): Accessor => doc.createAccessor().setType(type).setArray(array as Float32Array<ArrayBuffer>).setBuffer(buffer);
  const map = doc.createTexture('paint');
  const paint = doc.createMaterial('paint').setBaseColorTexture(map).setAlphaMode('MASK').setAlphaCutoff(0.4).setMetallicFactor(0).setRoughnessFactor(0.6);
  const scene = doc.createScene('sleigh');
  for (const [name, file] of [['sleigh', 'christmas-sleigh'], ['santa', 'santa-andrettia']] as const) {
    const { soup, pictures, material, materials } = readScan(file);
    // Without his staff, which he does not need for driving.
    const which = Array.from({ length: material.length }, (_, t) => t).filter((t) => materials[material[t]!]! in CELLS);
    // The picture each material has.
    const drawn = new Set<string>();
    for (const t of which) {
      const kind = materials[material[t]!]!;
      if (drawn.has(kind)) continue;
      drawn.add(kind);
      const [x, y, wide, high] = CELLS[kind]!;
      const [w, h] = [wide - 2 * RIM, high - 2 * RIM];
      const at = soup.picture[t]!;
      const cell = at === PLAIN ? sharp({ create: { width: w, height: h, channels: 4, background: '#ffe9b0' } }) : sharp(pictures[at]!).resize(w, h, { fit: 'fill' });
      const raw = await cell.ensureAlpha().toColourspace('srgb').extend({ top: RIM, bottom: RIM, left: RIM, right: RIM, extendWith: 'copy' }).raw().toBuffer();
      for (let v = 0; v < high; v++) raw.copy(sheet, ((y + v) * PAINT.wide + x) * 4, v * wide * 4, (v + 1) * wide * 4);
    }
    // Every triangle gets corners of its own material.
    const piece = trianglesOf(soup, which);
    const corners = piece.position.length / 3;
    const kindOf = new Int16Array(corners).fill(-1);
    which.forEach((t, k) => {
      for (let e = 0; e < 3; e++) kindOf[piece.index[k * 3 + e]!] = material[t]!;
    });
    const [uv, stuff, arm] = [new Float32Array(corners * 2), new Float32Array(corners * 2), new Float32Array(corners * 2)];
    const { position: p, normal: n } = piece;
    for (let i = 0; i < corners; i++) {
      const [x, y, wide, high, metal, glow] = CELLS[materials[kindOf[i]!]!]!;
      const inside = (v: number, size: number): number => RIM + Math.min(1, Math.max(0, v)) * (size - 2 * RIM);
      uv.set([(x + inside(piece.uv[i * 2]!, wide)) / PAINT.wide, (y + inside(piece.uv[i * 2 + 1]!, high)) / PAINT.high], i * 2);
      stuff.set([metal, glow], i * 2);
      if (name === 'sleigh') {
        p.set([-(p[i * 3 + 2]! - SLEIGH.z) * SMALLER, (p[i * 3 + 1]! - SLEIGH.y) * SMALLER, (p[i * 3]! - SLEIGH.x) * SMALLER], i * 3);
        n.set([-n[i * 3 + 2]!, n[i * 3 + 1]!, n[i * 3]!], i * 3);
      } else {
        for (let c = 0; c < 3; c++) p[i * 3 + c]! /= 100;
        arm.set(armOf(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!), i * 2);
      }
    }
    if (name === 'santa') seated(p, n);
    const primitive = doc.createPrimitive().setMaterial(paint).setAttribute('POSITION', accessor('VEC3', p)).setAttribute('NORMAL', accessor('VEC3', n)).setAttribute('TEXCOORD_0', accessor('VEC2', uv)).setAttribute('_STUFF', accessor('VEC2', stuff)).setIndices(accessor('SCALAR', piece.index));
    if (name === 'santa') primitive.setAttribute('_ARM', accessor('VEC2', arm));
    const node = doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive));
    if (name === 'santa') node.setTranslation([0, SEAT.y - HIPS, SEAT.z]);
    scene.addChild(node);
  }
  map.setImage(await sharp(sheet, { raw: { width: PAINT.wide, height: PAINT.high, channels: 4 } }).webp({ quality: 84, alphaQuality: 90, effort: 5, exact: true }).toBuffer()).setMimeType('image/webp');
  doc.createExtension(EXTTextureWebP).setRequired(true);
  if (LOOK) await sharp(sheet, { raw: { width: PAINT.wide, height: PAINT.high, channels: 4 } }).removeAlpha().jpeg({ quality: 85 }).toFile(join(resolve(LOOK), 'sleigh-paint.jpg'));
  await MeshoptSimplifier.ready;
  await doc.transform(weld());
  for (const mesh of doc.getRoot().listMeshes())
    for (const p of mesh.listPrimitives()) {
      if (mesh.getName() === 'sleigh') simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: 0.36, error: 0.0016 });
      console.log(`  ${mesh.getName()}: ${p.getIndices()!.getCount() / 3} triangles`);
    }
  await doc.transform(prune({ keepAttributes: true }));
  await writeModel(doc, join(MODELS, 'santa-sleigh.glb'));
}

// ---------------------------------------------------------------- what hangs in the tree

async function buildTrim(): Promise<void> {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const accessor = (type: 'VEC3' | 'SCALAR', array: Float32Array | Uint32Array): Accessor => doc.createAccessor().setType(type).setArray(array as Float32Array<ArrayBuffer>).setBuffer(buffer);
  const scene = doc.createScene('trim');
  await MeshoptSimplifier.ready;
  for (const [name, file, keep, most] of [
    ['star', 'christmas-star', /./, 2636],
    ['bauble', 'christmas-bauble', /^(material|clasp)$/, 420],
  ] as const) {
    const { soup, material, materials } = readScan(file);
    let which = Array.from({ length: material.length }, (_, t) => t).filter((t) => keep.test(materials[material[t]!]!));
    // The set has five of them side by side: the first one.
    if (name === 'bauble') {
      const middle = (t: number): number => (soup.position[soup.index[t * 3]! * 3]! + soup.position[soup.index[t * 3 + 1]! * 3]! + soup.position[soup.index[t * 3 + 2]! * 3]!) / 3;
      const least = which.reduce((m, t) => Math.min(m, middle(t)), Infinity);
      const wide = soup.position.reduce((m, v, i) => (i % 3 === 1 ? Math.max(m, v) : m), -Infinity) - soup.position.reduce((m, v, i) => (i % 3 === 1 ? Math.min(m, v) : m), Infinity);
      which = which.filter((t) => middle(t) < least + wide);
    }
    const piece = trianglesOf(soup, which);
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < piece.position.length; i++) [box[i % 3], box[(i % 3) + 3]] = [Math.min(box[i % 3]!, piece.position[i]!), Math.max(box[(i % 3) + 3]!, piece.position[i]!)];
    const [w, h] = [box[3]! - box[0]!, box[4]! - box[1]!];
    // The star stands on its middle, the bauble hangs from its loop.
    const unit = 1 / (name === 'star' ? h : w);
    const from = [(box[0]! + box[3]!) / 2, name === 'star' ? (box[1]! + box[4]!) / 2 : box[4]!, (box[2]! + box[5]!) / 2];
    const position = piece.position.map((v, i) => (v - from[i % 3]!) * unit);
    const primitive = doc.createPrimitive().setMaterial(doc.createMaterial(name)).setAttribute('POSITION', accessor('VEC3', position)).setAttribute('NORMAL', accessor('VEC3', piece.normal)).setIndices(accessor('SCALAR', piece.index));
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive)));
    const before = piece.index.length / 3;
    await doc.transform(weld());
    if (before > most) simplifyPrimitive(primitive, { simplifier: MeshoptSimplifier, ratio: most / before, error: 0.02 });
    console.log(`  ${name}: ${before} -> ${primitive.getIndices()!.getCount() / 3} triangles, ${w.toFixed(2)} x ${h.toFixed(2)} in the file`);
  }
  await writeModel(doc, join(MODELS, 'christmas-trim.glb'));
}

// ---------------------------------------------------------------- the moon

const DISC = 512;

async function buildMoon(from: string): Promise<void> {
  const { data, info } = await sharp(from).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (u: number, v: number, c: number): number => {
    const [x, y] = [u * info.width - 0.5, Math.min(info.height - 1.001, Math.max(0, v * info.height - 0.5))];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const p = (a: number, b: number): number => data[(b * info.width + ((a + info.width) % info.width)) * info.channels + c]!;
    return (p(i, j) * (1 - x + i) + p(i + 1, j) * (x - i)) * (1 - y + j) + (p(i, j + 1) * (1 - x + i) + p(i + 1, j + 1) * (x - i)) * (y - j);
  };
  const out = Buffer.alloc(DISC * DISC * 3);
  for (let y = 0; y < DISC; y++)
    for (let x = 0; x < DISC; x++) {
      let [a, b] = [((x + 0.5) / DISC) * 2 - 1, 1 - ((y + 0.5) / DISC) * 2];
      // What lies beyond the edge repeats it, so that a small picture of it has no dark rim.
      const r = Math.hypot(a, b);
      if (r > 0.995) [a, b] = [(a / r) * 0.995, (b / r) * 0.995];
      const [lat, lon] = [Math.asin(b), Math.atan2(a, Math.sqrt(Math.max(0, 1 - a * a - b * b)))];
      for (let c = 0; c < 3; c++) out[(y * DISC + x) * 3 + c] = Math.round(at(lon / (2 * Math.PI) + 0.5, 0.5 - lat / Math.PI, c));
    }
  const file = join(ROOT, 'content/shared/textures/full-moon.webp');
  await sharp(out, { raw: { width: DISC, height: DISC, channels: 3 } }).webp({ quality: 88, effort: 6 }).toFile(file);
  console.log(`${file}: ${DISC} x ${DISC}, ${Math.round(statSync(file).size / 1024)} KB`);
  if (LOOK) await sharp(out, { raw: { width: DISC, height: DISC, channels: 3 } }).jpeg({ quality: 88 }).toFile(join(resolve(LOOK), 'moon.jpg'));
}

// ---------------------------------------------------------------- the snow

async function buildSnow(from: string): Promise<void> {
  const size = 1024;
  const raw = async (map: string): Promise<Buffer> => sharp(join(from, `Snow010A_2K-JPG_${map}.jpg`)).resize(size, size).removeAlpha().toColourspace('srgb').raw().toBuffer();
  const [normal, height] = await Promise.all([raw('NormalGL'), raw('Displacement')]);
  const step = height.length / (size * size);
  const out = Buffer.alloc(size * size * 3);
  for (let i = 0; i < size * size; i++) out.set([normal[i * 3]!, normal[i * 3 + 1]!, height[i * step]!], i * 3);
  const file = join(LEVEL, 'textures/snow-soft.webp');
  // Three numbers that have nothing to do with one another: no codec may mix them as it mixes colours.
  await sharp(out, { raw: { width: size, height: size, channels: 3 } }).webp({ lossless: true, nearLossless: true, quality: 30, effort: 5 }).toFile(file);
  let [low, high] = [255, 0];
  for (let i = 2; i < out.length; i += 3) [low, high] = [Math.min(low, out[i]!), Math.max(high, out[i]!)];
  console.log(`${file}: ${size} x ${size}, heights ${low}..${high}, ${Math.round(statSync(file).size / 1024)} KB`);
}

if (import.meta.main) {
  if (LOOK) mkdirSync(resolve(LOOK), { recursive: true });
  mkdirSync(LEVEL, { recursive: true });
  if (wanted.length === 0 || wanted.includes('cottage')) await buildCottage();
  if (wanted.length === 0 || wanted.includes('tree')) await buildTree();
  if (wanted.length === 0 || wanted.includes('sleigh')) await buildSleigh();
  if (wanted.length === 0 || wanted.includes('trim')) await buildTrim();
  if (wanted.includes('moon')) await buildMoon(resolve(opt('--from', 'lroc_color_poles_1k.jpg')));
  if (wanted.includes('snow')) await buildSnow(resolve(opt('--from', 'Snow010A')));
}
