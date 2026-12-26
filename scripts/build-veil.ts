/**
 * Builds the drowned wood of The Veil out of its downloads:
 *
 *   node scripts/fetch-sketchfab.ts d3423847cd3a4c50a538140e94b119ce dead-oak-16m --source-only
 *   node scripts/fetch-sketchfab.ts 286556fc0fea4d6e94d65e8e82385963 dead-oak-12m --source-only
 *   node scripts/fetch-sketchfab.ts ee8ae23ae8f242ec837f6094542b86d3 dead-oak-9m --source-only
 *   node scripts/fetch-sketchfab.ts 3bab3a855b4846f7b6248c6641d63c63 dead-poplar-25m --source-only
 *   node scripts/fetch-sketchfab.ts 2efd9b92d38a4d06954b9bb1e27ad720 dead-poplar-slim --source-only
 *   node scripts/fetch-sketchfab.ts 3af42ffb38504b03b884402b6a78098f dead-poplar-snag --source-only
 *   node scripts/build-veil.ts [trees] [cards] [--look <folder>]
 *
 * Six dead or leafless trees of the botanical series "Realistic HD" (PlantCatalog, CC BY): three red
 * oaks, two black poplars and the stump of one with its roots.
 *
 * trees: those that stand close by, as models with a tenth to a third of their triangles.
 *     content/stages/the-veil/models/trees.glb   one mesh a tree, by name; metres, the trunk at the
 *         origin, y 0 the ground its roots go into
 * cards: all of them as pictures, for the wood behind (`tree-cards.ts`).
 *     content/stages/the-veil/textures/wood.webp          the wood's colour, and how much of each point it covers
 *     content/stages/the-veil/textures/wood-facing.webp   which way it faces there: right, up, towards the viewer
 *     content/stages/the-veil/wood.json                   where each tree is in them
 */
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Document, NodeIO, type Accessor, type Node as GltfNode } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { prune, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { ROOT, SCANS, writeModel } from './scan.ts';
import { cardOf, type Bark, type Card, type Tree } from './tree-cards.ts';

const args = process.argv.slice(2);
const at = args.indexOf('--look');
const LOOK = at >= 0 ? resolve(args[at + 1] ?? '.') : '';
const wanted = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--look');
const LEVEL = join(ROOT, 'content/stages/the-veil');

/** The pictures of wood the models near by have: file, and its size there (points). */
const BARKS = {
  oak: { from: 'dead-oak-16m/gltf/textures/Quercus_rub_dead_br_baseColor.png', wide: 512, high: 4096 },
  poplar: { from: 'dead-poplar-25m/gltf/textures/Pop_nigra_dead_br_02_baseColor.png', wide: 512, high: 4096 },
  bark: { from: 'dead-poplar-slim/gltf/textures/Pop_nigra_bark_01_baseColor.png', wide: 128, high: 4096 },
  twig: { from: 'dead-poplar-slim/gltf/textures/Pop_nigra_twig_03_baseColor.png', wide: 128, high: 1024 },
} as const;
type BarkName = keyof typeof BARKS;
const WOODS = Object.keys(BARKS) as BarkName[];

interface Source {
  readonly name: string;
  readonly from: string;
  /** Triangles of the model near by (0: it only stands further off). */
  readonly near: number;
  /** Its place in the picture (x, y, width, height in points), how many of them a metre is, and from which side it is drawn. */
  readonly card: readonly [x: number, y: number, wide: number, high: number];
  readonly scale: number;
  readonly turn: number;
}
/** The size of the pictures. */
const SHEET = { wide: 2048, high: 1024 } as const;
const TREES: readonly Source[] = [
  { name: 'poplar', from: 'dead-poplar-25m', near: 52000, card: [0, 0, 768, 1024], scale: 40, turn: 0.5 },
  { name: 'slim', from: 'dead-poplar-slim', near: 0, card: [768, 0, 512, 1024], scale: 41, turn: 0 },
  { name: 'oak-old', from: 'dead-oak-16m', near: 42000, card: [1280, 0, 640, 640], scale: 42, turn: 0 },
  { name: 'oak-young', from: 'dead-oak-9m', near: 18000, card: [1280, 640, 256, 384], scale: 44, turn: 0 },
  { name: 'oak', from: 'dead-oak-12m', near: 28000, card: [1536, 640, 384, 384], scale: 35, turn: 0 },
  { name: 'snag', from: 'dead-poplar-snag', near: 26000, card: [1920, 0, 128, 96], scale: 16, turn: 0 },
];

/** Which of the pictures a material of the downloads has. The faces of cut branches get the wood round them. */
const woodOf = (material: string): number => WOODS.indexOf(/Quercus/.test(material) ? 'oak' : /bark/.test(material) ? 'bark' : /twig/.test(material) ? 'twig' : 'poplar');

async function readTree(from: string): Promise<Tree> {
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(join(SCANS, from, 'gltf/scene.gltf'));
  const parts: { p: Float32Array; n: Float32Array; t: Float32Array; i: Uint32Array; wood: number }[] = [];
  const walk = (node: GltfNode): void => {
    const m = node.getWorldMatrix();
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const [pos, nor, tex] = (['POSITION', 'NORMAL', 'TEXCOORD_0'] as const).map((name) => primitive.getAttribute(name)!);
      const count = pos!.getCount();
      const [p, n, t] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 2)];
      const v = [0, 0, 0];
      for (let i = 0; i < count; i++) {
        pos!.getElement(i, v);
        for (let c = 0; c < 3; c++) p[i * 3 + c] = m[c]! * v[0]! + m[c + 4]! * v[1]! + m[c + 8]! * v[2]! + m[c + 12]!;
        nor!.getElement(i, v);
        const turned = [0, 1, 2].map((c) => m[c]! * v[0]! + m[c + 4]! * v[1]! + m[c + 8]! * v[2]!);
        const long = Math.hypot(...turned) || 1;
        for (let c = 0; c < 3; c++) n[i * 3 + c] = turned[c]! / long;
        tex!.getElement(i, v);
        t.set([v[0]!, v[1]!], i * 2);
      }
      parts.push({ p, n, t, i: Uint32Array.from(primitive.getIndices()!.getArray()!), wood: woodOf(primitive.getMaterial()!.getName()) });
    }
    node.listChildren().forEach(walk);
  };
  doc.getRoot().listScenes()[0]!.listChildren().forEach(walk);
  const [corners, triangles] = [parts.reduce((s, q) => s + q.p.length / 3, 0), parts.reduce((s, q) => s + q.i.length / 3, 0)];
  const tree: Tree = { position: new Float32Array(corners * 3), normal: new Float32Array(corners * 3), uv: new Float32Array(corners * 2), index: new Uint32Array(triangles * 3), wood: new Uint8Array(triangles) };
  let [c, t] = [0, 0];
  for (const q of parts) {
    tree.position.set(q.p, c * 3);
    tree.normal.set(q.n, c * 3);
    tree.uv.set(q.t, c * 2);
    tree.index.set(q.i.map((i) => i + c), t * 3);
    tree.wood.fill(q.wood, t, t + q.i.length / 3);
    c += q.p.length / 3;
    t += q.i.length / 3;
  }
  return tree;
}

/** A box round a tree, for the log. */
function boxOf(tree: Tree): string {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tree.position.length; i++) {
    const [v, k] = [tree.position[i]!, i % 3];
    if (v < box[k]!) box[k] = v;
    if (v > box[k + 3]!) box[k + 3] = v;
  }
  return box.map((v) => v.toFixed(1)).join(' ');
}

async function buildTrees(trees: ReadonlyMap<string, Tree>): Promise<void> {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const accessor = (type: 'SCALAR' | 'VEC2' | 'VEC3', array: Float32Array | Uint32Array): Accessor => doc.createAccessor().setType(type).setArray(array as Float32Array<ArrayBuffer>).setBuffer(buffer);
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const scene = doc.createScene('trees');
  const materials = new Map<number, ReturnType<Document['createMaterial']>>();
  await MeshoptSimplifier.ready;
  for (const source of TREES) {
    if (source.near === 0) continue;
    const tree = trees.get(source.name)!;
    const mesh = doc.createMesh(source.name);
    for (const wood of new Set(tree.wood)) {
      const own: number[] = [];
      for (let t = 0; t < tree.wood.length; t++) if (tree.wood[t] === wood) own.push(tree.index[t * 3]!, tree.index[t * 3 + 1]!, tree.index[t * 3 + 2]!);
      // Its branches are round to the millimetre: fewer sides, and none of the bends that nobody sees.
      const [index] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(own), tree.position, 3, tree.normal, 3, [0.25, 0.25, 0.25], null, Math.round((source.near * 3 * own.length) / tree.index.length / 3) * 3, 0.01, ['LockBorder']);
      const fresh = new Map<number, number>();
      for (const i of index) if (!fresh.has(i)) fresh.set(i, fresh.size);
      const [p, n, uv] = [new Float32Array(fresh.size * 3), new Float32Array(fresh.size * 3), new Float32Array(fresh.size * 2)];
      for (const [from, to] of fresh) {
        p.set(tree.position.subarray(from * 3, from * 3 + 3), to * 3);
        n.set(tree.normal.subarray(from * 3, from * 3 + 3), to * 3);
        uv.set(tree.uv.subarray(from * 2, from * 2 + 2), to * 2);
      }
      if (!materials.has(wood)) {
        const name = WOODS[wood]!;
        const { from, wide, high } = BARKS[name];
        const picture = await sharp(join(SCANS, from)).removeAlpha().resize(wide, high, { fit: 'fill', kernel: 'lanczos3' }).webp({ quality: 78, effort: 6 }).toBuffer();
        materials.set(wood, doc.createMaterial(name).setBaseColorTexture(doc.createTexture(name).setImage(picture).setMimeType('image/webp')).setMetallicFactor(0).setRoughnessFactor(1).setDoubleSided(true));
      }
      mesh.addPrimitive(doc.createPrimitive().setMaterial(materials.get(wood)!).setAttribute('POSITION', accessor('VEC3', p)).setAttribute('NORMAL', accessor('VEC3', n)).setAttribute('TEXCOORD_0', accessor('VEC2', uv)).setIndices(accessor('SCALAR', index.map((i) => fresh.get(i)!))));
      console.log(`  ${source.name}, ${WOODS[wood]!}: ${own.length / 3} -> ${index.length / 3} triangles`);
    }
    scene.addChild(doc.createNode(source.name).setMesh(mesh));
  }
  await doc.transform(weld(), prune());
  await writeModel(doc, join(LEVEL, 'models/trees.glb'));
}

async function buildCards(trees: ReadonlyMap<string, Tree>): Promise<void> {
  // An eighth of their width: in the picture a trunk is a few dozen points wide.
  const barks: Bark[] = await Promise.all(
    WOODS.map(async (name) => {
      const { data, info } = await sharp(join(SCANS, BARKS[name].from)).removeAlpha().resize(BARKS[name].wide / 4, BARKS[name].high / 4, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
      return { data, wide: info.width, high: info.height };
    }),
  );
  const paint = Buffer.alloc(SHEET.wide * SHEET.high * 4);
  const facing = Buffer.alloc(SHEET.wide * SHEET.high * 3, 128);
  const table: Record<string, { x: number; y: number; wide: number; high: number; scale: number; below: number }> = {};
  for (const source of TREES) {
    const [x, y, wide, high] = source.card;
    const below = 2 / source.scale;
    const card: Card = cardOf(trees.get(source.name)!, barks, { wide, high, scale: source.scale, turn: source.turn, below });
    let [sum, cut] = [0, 0];
    for (let v = 0; v < high; v++)
      for (let u = 0; u < wide; u++) {
        const [from, to] = [v * wide + u, (y + v) * SHEET.wide + x + u];
        for (let c = 0; c < 3; c++) {
          paint[to * 4 + c] = Math.round(Math.min(1, card.colour[from * 3 + c]!) * 255);
          facing[to * 3 + c] = Math.round((card.facing[from * 3 + c]! * 0.5 + 0.5) * 255);
        }
        paint[to * 4 + 3] = Math.round(card.cover[from]! * 255);
        sum += card.cover[from]!;
        if ((u < 2 || u > wide - 3 || v < 2) && card.cover[from]! > 0) cut++;
      }
    console.log(`  ${source.name}: ${wide} x ${high}, ${((100 * sum) / wide / high).toFixed(1)} % covered${cut ? `, ${cut} points at the edge of its cell` : ''}`);
    table[source.name] = { x: x / SHEET.wide, y: y / SHEET.high, wide: wide / SHEET.wide, high: high / SHEET.high, scale: Number((wide / source.scale).toFixed(3)), below: Number(below.toFixed(4)) };
  }
  const file = (name: string): string => join(LEVEL, 'textures', name);
  mkdirSync(dirname(file('x')), { recursive: true });
  await sharp(paint, { raw: { width: SHEET.wide, height: SHEET.high, channels: 4 } }).webp({ quality: 82, alphaQuality: 92, effort: 6, exact: true }).toFile(file('wood.webp'));
  await sharp(facing, { raw: { width: SHEET.wide, height: SHEET.high, channels: 3 } }).webp({ quality: 86, effort: 6 }).toFile(file('wood-facing.webp'));
  for (const name of ['wood.webp', 'wood-facing.webp']) console.log(`${file(name)}: ${Math.round(statSync(file(name)).size / 1024)} KB`);
  const rows = Object.entries(table).map(([name, c]) => `  "${name}": { "x": ${c.x}, "y": ${c.y}, "wide": ${c.wide}, "high": ${c.high}, "metres": ${c.scale}, "below": ${c.below} }`);
  writeFileSync(join(LEVEL, 'wood.json'), `{\n${rows.join(',\n')}\n}\n`);
  if (LOOK) {
    mkdirSync(LOOK, { recursive: true });
    await sharp({ create: { width: SHEET.wide, height: SHEET.high, channels: 3, background: '#b8c4d4' } }).composite([{ input: paint, raw: { width: SHEET.wide, height: SHEET.high, channels: 4 } }]).jpeg({ quality: 88 }).toFile(join(LOOK, 'wood.jpg'));
    await sharp(facing, { raw: { width: SHEET.wide, height: SHEET.high, channels: 3 } }).jpeg({ quality: 88 }).toFile(join(LOOK, 'wood-facing.jpg'));
  }
}

if (import.meta.main) {
  const all = wanted.length === 0;
  const need = TREES.filter((s) => all || wanted.includes('cards') || s.near > 0);
  const trees = new Map<string, Tree>();
  for (const s of need) {
    const tree = await readTree(s.from);
    trees.set(s.name, tree);
    console.log(`${s.name}: ${tree.index.length / 3} triangles, box ${boxOf(tree)}`);
  }
  if (all || wanted.includes('trees')) await buildTrees(trees);
  if (all || wanted.includes('cards')) await buildCards(trees);
}
