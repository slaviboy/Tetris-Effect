/**
 * Builds what stands and grows in Enchanted Wilderness out of its downloads (its animals are ready:
 * `elk`, `doe` and `bear` in content/shared/creatures):
 *
 *   node scripts/fetch-sketchfab.ts 1a475a11690d4bf5aa1af1850c628fff oak-with-fungi --source-only
 *   node scripts/fetch-sketchfab.ts 86198ed9753a4db880111f9c1f26b6db mossy-trunk --source-only
 *   node scripts/fetch-sketchfab.ts ed1676d3895346379f7dc37b18072f5c mossy-oak-foot --source-only
 *   node scripts/fetch-sketchfab.ts 0e65de5934db4f0eae02835ba7227dcc barn-owl --source-only
 *   node scripts/fetch-sketchfab.ts 9ca8f239deb940f6aee3355e33bb594f fly-agaric --source-only
 *   node scripts/fetch-sketchfab.ts 46a74e2eddb64b0ea5283c09c8704178 fly-agaric-old --source-only
 *   node scripts/fetch-sketchfab.ts 32b824d9e5a7470aafe3a1f47994da8c moonlight-a --source-only
 *   node scripts/fetch-sketchfab.ts c5ea95b7b7b840bd9926acad5fc4d186 moonlight-b --source-only
 *   node scripts/fetch-sketchfab.ts b17b44e11499491e8bbea0bd87ca00fa male-fern-13 --source-only
 *   node scripts/fetch-sketchfab.ts 9e2aeeb8d0894eb19c46ba6619099d09 red-oak-branch --source-only
 *   node scripts/fetch-sketchfab.ts 948bf81a32cd435d8c132282f36a85da oak-litter-29 --source-only
 *   node scripts/fetch-sketchfab.ts eae0bb3a98e341398e0fd88d78f551e5 red-oak-82 --source-only
 *   node scripts/fetch-sketchfab.ts ee723a5fd62442efb56e3c97f4079d85 red-oak-83 --source-only
 *   node scripts/fetch-sketchfab.ts 5d5bb454bf3e47eebeacc8c26954cdf8 red-oak-99 --source-only
 *   node scripts/fetch-sketchfab.ts 5a61bc20e3a64e348c4bbc25f3dc73ce red-oak-94 --source-only
 *   node scripts/fetch-polyhaven-textures.ts leaves_forest_ground --res 2k
 *   node scripts/build-wilderness.ts [trunks|things|caps|fungi|plants|far|tufts|floor] [--moss <folder>] [--look <folder>]
 *
 * Everything goes to content/stages/enchanted-wilderness/. `--look` also writes what one wants to see.
 *
 * trunks: two scanned trunks laid flat (`trunk-shape.ts`): their bark as pictures, and round trunks of
 *     four finenesses out of them, higher than the scans.
 *     textures/bark-<name>.webp          the bark's colour
 *     textures/bark-<name>-facing.webp   which way it faces: right, up, outwards
 *     models/trunks.glb                  `oak-0` (fine) .. `oak-3` (coarse), `moss-0` ..
 * things: models/things.glb: the mossy stump, the owl on its branch, two toadstools, each with one
 *     picture of what one sees of it.
 * caps: six moonlight mushrooms (Omphalotus japonicus) as light shapes, with one picture of all of them
 *     from above and from below: models/caps.glb, textures/caps.webp
 * fungi: where they grow on the stump and the fallen trunk: fungi.json. Run it again whenever one of
 *     the two moves in `place.ts`, and after `trunks` or `things`.
 * plants: models/plants.glb: a fern in three finenesses, a leafy branch of an oak, single leaves for the
 *     ground; textures/fronds.webp, textures/oak-leaves.webp (its rows from green to brown)
 * far: the wood behind, four whole oaks as pictures: textures/far-oaks.webp, far-oaks-facing.webp (right,
 *     up, how much of a point is leaf)
 * tufts: the ferns behind, as pictures: textures/tufts.webp, tufts-facing.webp
 * floor: moss and fallen leaves: textures/floor-moss.webp, floor-leaves.webp and their `-facing`. Needs
 *     `--moss`: the unpacked 1K-JPG download of https://ambientcg.com/view?id=Moss001
 */
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Document, NodeIO, type Accessor } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { weld } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { STUMP, fallenAt, fallenLies, groundAt } from '../content/stages/enchanted-wilderness/place.ts';
import { pieces, trianglesOf, type Soup } from './cherry-shape.ts';
import { ROOT, SCANS, gather, joined, readScan, seeded, simpler, writeModel, type Surface } from './scan.ts';
import { cardOf, runOn, type Bark, type DrawnCard } from './tree-cards.ts';
import { boleOf, grooved, laidFlat, trunkMesh, type Relief } from './trunk-shape.ts';

const args = process.argv.slice(2);
const at = args.indexOf('--look');
const LOOK = at >= 0 ? resolve(args[at + 1] ?? '.') : '';
const mossAt = args.indexOf('--moss');
const MOSS = mossAt >= 0 ? resolve(args[mossAt + 1] ?? '.') : '';
const wanted = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--look' && args[i - 1] !== '--moss');
const LEVEL = join(ROOT, 'content/stages/enchanted-wilderness');
const file = (name: string): string => join(LEVEL, name);
if (LOOK) mkdirSync(LOOK, { recursive: true });

type Numbers = Float32Array | Uint32Array | Uint8Array;
const accessors =
  (doc: Document) =>
  (type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4', array: Numbers): Accessor =>
    doc
      .createAccessor()
      .setType(type)
      .setArray(array as Float32Array<ArrayBuffer>)
      .setBuffer(doc.getRoot().listBuffers()[0] ?? doc.createBuffer());

/** The pictures of a scan, small enough to be held together. */
const picturesOf = (files: readonly string[], most: number): Promise<Bark[]> =>
  Promise.all(
    files.map(async (name) => {
      const { data, info } = await sharp(name, { limitInputPixels: false }).resize(most, most, { fit: 'inside', withoutEnlargement: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      return { data, wide: info.width, high: info.height };
    }),
  );

/** Writes a picture's colour, or the way its surface faces. */
async function writeCard(card: DrawnCard, name: string, what: 'colour' | 'facing', quality: number): Promise<void> {
  const px = Buffer.alloc(card.wide * card.high * 3);
  const from = what === 'colour' ? card.colour : card.facing;
  for (let i = 0; i < px.length; i++) px[i] = Math.round(255 * Math.min(1, Math.max(0, what === 'colour' ? from[i]! : from[i]! * 0.5 + 0.5)));
  mkdirSync(dirname(file(name)), { recursive: true });
  const raw = { raw: { width: card.wide, height: card.high, channels: 3 as const } };
  await sharp(px, raw).webp({ quality, effort: 6, smartSubsample: true }).toFile(file(name));
  console.log(`${file(name)}: ${card.wide} x ${card.high}, ${Math.round(statSync(file(name)).size / 1024)} KB`);
  if (LOOK) await sharp(px, raw).jpeg({ quality: 88 }).toFile(join(LOOK, name.replace(/.*\//, '').replace('.webp', '.jpg')));
}

// ---------------------------------------------------------------- trunks

/** The label's size (points). */
const LABEL = { wide: 1024, high: 2048 } as const;
/** `from`, `to`: the heights in the scan between which it is only a trunk; `inside`: a point in its middle; `reach`: how far its bark is from there at most. `high`: how high the trunk goes on. */
const TRUNKS = [
  { name: 'oak', scan: 'oak-with-fungi', from: -0.12, to: 4.74, inside: { x: 0, z: 0, high: 2 }, reach: 0.72, high: 12.5, low: 0.42 },
  { name: 'moss', scan: 'mossy-trunk', from: -0.62, to: 2.5, inside: { x: 0.68, z: -0.06, high: 0.5 }, reach: 0.52, high: 11, low: 0.62 },
] as const;
/** Corners round the trunk and rows over the scan's height, from close by to far off. */
const FINE = [
  [84, 116],
  [40, 48],
  [20, 18],
  [9, 6],
] as const;

async function buildTrunks(): Promise<void> {
  const doc = new Document();
  const accessor = accessors(doc);
  const scene = doc.createScene('trunks');
  const material = doc.createMaterial('bark');
  for (const t of TRUNKS) {
    const { soup, pictures } = readScan(t.scan);
    const bole = boleOf(soup, t.from, t.to, t.inside, t.reach);
    // As wide a label as the trunk is round at breast height, so that the bark is not drawn out.
    const high = t.to - t.from;
    const scale = LABEL.high / high;
    const around = LABEL.wide / (2 * Math.PI * scale);
    const flat = laidFlat(soup, bole, around, t.reach);
    const card = cardOf(flat, await picturesOf(pictures.slice(0, 1), 8192), { ...LABEL, scale, fine: 2 });
    const bare = card.cover.reduce((n, c) => n + (c < 0.5 ? 1 : 0), 0) / card.cover.length;
    let [thick, rows] = [0, 0];
    for (let i = 0; i < card.out.length; i += 97) [thick, rows] = [thick + card.out[i]!, rows + 1];
    console.log(`${t.name}: ${flat.index.length / 3} triangles laid flat, ${((thick / rows) * 200).toFixed(0)} cm thick, ${(bare * 100).toFixed(2)} % of it bare`);
    await writeCard(card, `textures/bark-${t.name}.webp`, 'colour', 80);
    await writeCard({ ...card, facing: grooved(card, 0.55) }, `textures/bark-${t.name}-facing.webp`, 'facing', 80);
    const relief: Relief = { wide: card.wide, high: card.high, out: card.out };
    // The trunk stands on its own middle.
    const [x0, z0] = [bole.mid[0]!, bole.mid[1]!];
    for (let i = 0; i < bole.mid.length; i += 2) [bole.mid[i], bole.mid[i + 1]] = [bole.mid[i]! - x0, bole.mid[i + 1]! - z0];
    FINE.forEach(([round, along], k) => {
      const m = trunkMesh(relief, bole, { around: round, along, high: t.high, deep: 0.35, taper: 0.035, low: t.low });
      const primitive = doc
        .createPrimitive()
        .setMaterial(material)
        .setAttribute('POSITION', accessor('VEC3', m.position))
        .setAttribute('NORMAL', accessor('VEC3', m.normal))
        .setAttribute('TEXCOORD_0', accessor('VEC2', m.uv))
        .setAttribute('_FLIP', accessor('SCALAR', m.flip))
        .setIndices(accessor('SCALAR', m.index));
      scene.addChild(doc.createNode(`${t.name}-${k}`).setMesh(doc.createMesh(`${t.name}-${k}`).addPrimitive(primitive)));
      console.log(`  ${t.name}-${k}: ${m.index.length / 3} triangles`);
    });
  }
  await writeModel(doc, file('models/trunks.glb'));
}

// ---------------------------------------------------------------- pieces of scans

type Primitive = ReturnType<Document['createPrimitive']>;
type Material = ReturnType<Document['createMaterial']>;

function primitiveOf(doc: Document, material: Material, m: Surface, more: Readonly<Record<string, readonly ['SCALAR' | 'VEC2' | 'VEC3' | 'VEC4', Numbers]>> = {}): Primitive {
  const accessor = accessors(doc);
  const out = doc.createPrimitive().setMaterial(material).setAttribute('POSITION', accessor('VEC3', m.position)).setAttribute('NORMAL', accessor('VEC3', m.normal)).setAttribute('TEXCOORD_0', accessor('VEC2', m.uv)).setIndices(accessor('SCALAR', m.index));
  for (const [name, [type, array]] of Object.entries(more)) out.setAttribute(name, accessor(type, array));
  return out;
}

/** Adds a thing with one or several surfaces to a file. */
const thing = (doc: Document, name: string, parts: readonly Primitive[]): void => {
  const mesh = doc.createMesh(name);
  for (const part of parts) mesh.addPrimitive(part);
  (doc.getRoot().listScenes()[0] ?? doc.createScene('things')).addChild(doc.createNode(name).setMesh(mesh));
};

/** Moves, turns and sizes a surface: `size` times, then `turn` radians about the upright, after its `from` has become the origin. */
function placed(m: Surface, from: readonly [number, number, number], size: number, turn = 0): Surface {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const [position, normal] = [new Float32Array(m.position.length), new Float32Array(m.normal.length)];
  for (let i = 0; i < position.length; i += 3) {
    const [x, y, z] = [0, 1, 2].map((k) => (m.position[i + k]! - from[k]!) * size) as [number, number, number];
    position.set([x * c + z * s, y, z * c - x * s], i);
    const [nx, ny, nz] = [m.normal[i]!, m.normal[i + 1]!, m.normal[i + 2]!];
    normal.set([nx * c + nz * s, ny, nz * c - nx * s], i);
  }
  return { ...m, position, normal };
}

/** The triangles of a scan whose middle passes `keep`, in the scan's own units. */
function kept(soup: Soup, keep: (x: number, y: number, z: number) => boolean): number[] {
  const which: number[] = [];
  const p = soup.position;
  for (let t = 0; t < soup.index.length / 3; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => soup.index[t * 3 + k]! * 3) as [number, number, number];
    if (keep((p[a]! + p[b]! + p[c]!) / 3, (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3, (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3)) which.push(t);
  }
  return which;
}

interface Cut {
  readonly name: string;
  readonly scan: string;
  readonly keep: (x: number, y: number, z: number) => boolean;
  readonly triangles: number;
  /** Width of its picture (points), and how many of the scan's make one of it. */
  readonly wide: number;
  readonly shrink: number;
  /** What becomes the origin, and how many metres a unit of the scan is. */
  readonly from: readonly [number, number, number];
  readonly metre: number;
}
const THINGS: readonly Cut[] = [
  // The mossy stump with the tree that has grown beside it.
  { name: 'stump', scan: 'mossy-oak-foot', keep: (x, y, z) => Math.hypot(x - 1, z - 1) < 7.6 || y > 2.5, triangles: 15000, wide: 2048, shrink: 4, from: [1, -1.6, 1], metre: 0.0949 },
  // The owl on its branch, without the round of wood it is mounted on.
  { name: 'owl', scan: 'barn-owl', keep: (_x, y) => y > 0.088, triangles: 16000, wide: 2048, shrink: 4, from: [0, 0.088, 0], metre: 1 },
  // Two toadstools, a fresh one out of its leaf mould and an old one with its cap turned up.
  { name: 'agaric', scan: 'fly-agaric', keep: (x, y, z) => y > -0.03 || (y > -0.054 && Math.hypot(x - 0.02, z - 0.006) < 0.019), triangles: 1700, wide: 512, shrink: 6, from: [0.02, -0.05, 0.006], metre: 1 },
  { name: 'agaric-old', scan: 'fly-agaric-old', keep: (_x, y) => y > 0.1, triangles: 2200, wide: 512, shrink: 8, from: [-0.09, 0.75, 0], metre: 0.025 },
];

async function buildThings(): Promise<void> {
  const doc = new Document();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  for (const cut of THINGS) {
    const { soup, pictures } = readScan(cut.scan);
    const whole = joined(soup);
    const piece = trianglesOf(whole, kept(whole, cut.keep));
    const { picture, high, uv, patches } = await gather(piece, pictures.slice(0, 1), cut.wide, cut.shrink);
    const less = await simpler({ ...piece, uv }, cut.triangles, 0.01, [0.1, 0.6]);
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    const own = placed(less, cut.from, cut.metre);
    for (let i = 0; i < own.position.length; i++) [box[i % 3], box[(i % 3) + 3]] = [Math.min(box[i % 3]!, own.position[i]!), Math.max(box[(i % 3) + 3]!, own.position[i]!)];
    console.log(`${cut.name}: ${piece.index.length / 3} of ${soup.index.length / 3} triangles -> ${less.index.length / 3}, off by ${(less.off * 100).toFixed(2)} %, ${patches} patches in ${cut.wide} x ${high}, box ${box.map((v) => v.toFixed(2)).join(' ')} m`);
    const image = await sharp(picture, { raw: { width: cut.wide, height: high, channels: 3 } }).webp({ quality: 80, effort: 6, smartSubsample: true }).toBuffer();
    if (LOOK) await sharp(picture, { raw: { width: cut.wide, height: high, channels: 3 } }).jpeg({ quality: 85 }).toFile(join(LOOK, `${cut.name}.jpg`));
    const map = doc.createTexture(cut.name).setImage(image).setMimeType('image/webp');
    thing(doc, cut.name, [primitiveOf(doc, doc.createMaterial(cut.name).setBaseColorTexture(map).setMetallicFactor(0).setRoughnessFactor(1), own)]);
    console.log(`  picture ${Math.round(image.length / 1024)} KB`);
  }
  await writeModel(doc, file('models/things.glb'));
}

// ---------------------------------------------------------------- moonlight mushrooms

/** The six caps: scan and material. All of them hang on a trunk by their back (towards -z), gills down. */
const CAPS = [
  ['moonlight-a', 'QS1598-W02-1-1'],
  ['moonlight-a', 'QS1598-W02-2-1'],
  ['moonlight-a', 'QS1598-W02-3-1'],
  ['moonlight-b', 'QS1598-W02-4-1'],
  ['moonlight-b', 'QS1598-W02-5-1'],
  ['moonlight-b', 'QS1598-W02-6-1'],
] as const;
/** Size of a cap's picture from above and from below (points), and how many a metre is. */
const CAP = { cell: 256, scale: 1400 } as const;

async function buildCaps(): Promise<void> {
  const doc = new Document();
  const material = doc.createMaterial('cap');
  const [wide, high] = [CAP.cell * CAPS.length, CAP.cell * 2];
  const paint = Buffer.alloc(wide * high * 3);
  for (const [k, [scan, name]] of CAPS.entries()) {
    const { soup, pictures, material: of, materials } = readScan(scan);
    const which: number[] = [];
    for (let i = 0; i < of.length; i++) if (materials[of[i]!] === name) which.push(i);
    const cap = trianglesOf(soup, which);
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < cap.position.length; i++) [box[i % 3], box[(i % 3) + 3]] = [Math.min(box[i % 3]!, cap.position[i]!), Math.max(box[(i % 3) + 3]!, cap.position[i]!)];
    // Its stem: the middle of what is furthest back.
    let [sx, sy, n] = [0, 0, 0];
    for (let i = 0; i < cap.position.length; i += 3)
      if (cap.position[i + 2]! < box[2]! + 0.006) [sx, sy, n] = [sx + cap.position[i]!, sy + cap.position[i + 1]!, n + 1];
    const from = [sx / n, sy / n, box[2]! + 0.004] as const;
    const mid = [(box[0]! + box[3]!) / 2, 0, (box[2]! + box[5]!) / 2] as const;
    const sheet = await sharp(pictures[cap.picture[0]!]!, { limitInputPixels: false }).resize(4096, 4096).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const bark: Bark = { data: sheet.data, wide: sheet.info.width, high: sheet.info.height };
    for (const side of [1, -1] as const) {
      const [position, normal] = [new Float32Array(cap.position.length), new Float32Array(cap.normal.length)];
      for (let i = 0; i < position.length; i += 3) {
        // From above one looks down with the stem on top, from below up with the stem at the foot.
        position.set([cap.position[i]! - mid[0], -(cap.position[i + 2]! - mid[2]) * side, cap.position[i + 1]! * side], i);
        normal.set([cap.normal[i]!, -cap.normal[i + 2]! * side, cap.normal[i + 1]! * side], i);
      }
      const card = cardOf({ position, normal, uv: cap.uv, index: cap.index, wood: new Uint8Array(cap.index.length / 3) }, [bark], { wide: CAP.cell, high: CAP.cell, scale: CAP.scale, below: CAP.cell / 2 / CAP.scale, fine: 3 });
      const [x0, y0] = [k * CAP.cell, side > 0 ? 0 : CAP.cell];
      for (let v = 0; v < CAP.cell; v++) for (let u = 0; u < CAP.cell; u++) for (let c = 0; c < 3; c++) paint[((y0 + v) * wide + x0 + u) * 3 + c] = Math.round(255 * Math.min(1, card.colour[(v * CAP.cell + u) * 3 + c]!));
    }
    const skin = joined(cap, false);
    // Its picture is laid on from above and from below, whichever a triangle looks to.
    const less = await simpler({ ...skin, uv: new Float32Array(skin.uv.length) }, 620, 0.05, [0.12, 0]);
    const triangles = less.index.length / 3;
    const [position, normal, uv] = [new Float32Array(triangles * 9), new Float32Array(triangles * 9), new Float32Array(triangles * 6)];
    for (let i = 0; i < triangles; i++) {
      const corners = [0, 1, 2].map((e) => less.index[i * 3 + e]! * 3);
      const [a, b, c] = corners as [number, number, number];
      const p = less.position;
      const up = (p[b + 2]! - p[a + 2]!) * (p[c]! - p[a]!) - (p[b]! - p[a]!) * (p[c + 2]! - p[a + 2]!);
      const side = up >= 0 ? 1 : -1;
      corners.forEach((q, e) => {
        position.set([p[q]! - from[0], p[q + 1]! - from[1], p[q + 2]! - from[2]], (i * 3 + e) * 3);
        normal.set(less.normal.subarray(q, q + 3), (i * 3 + e) * 3);
        const [u, v] = [0.5 + ((p[q]! - mid[0]) * CAP.scale) / CAP.cell, 0.5 + ((p[q + 2]! - mid[2]) * side * CAP.scale) / CAP.cell];
        uv.set([(k + Math.min(0.99, Math.max(0.01, u))) / CAPS.length, (Math.min(0.99, Math.max(0.01, v)) + (side > 0 ? 0 : 1)) / 2], (i * 3 + e) * 2);
      });
    }
    thing(doc, `cap-${k}`, [primitiveOf(doc, material, { position, normal, uv, index: Uint32Array.from({ length: triangles * 3 }, (_, i) => i) })]);
    console.log(`cap-${k}: ${which.length} triangles -> ${triangles}, ${((box[3]! - box[0]!) * 100).toFixed(1)} cm wide, ${((box[5]! - box[2]!) * 100).toFixed(1)} cm deep`);
  }
  await doc.transform(weld());
  await writeModel(doc, file('models/caps.glb'));
  await writePicture(paint, wide, high, 3, 'textures/caps.webp', 86);
}

// ---------------------------------------------------------------- where the mushrooms grow

/** A thing of a built file, as it stands in the wood: `x` right, `y` up, `z` towards the viewer, metres from the ground under the viewer's eye. */
async function standing(name: string, thingName: string, stand: (x: number, y: number, z: number) => readonly number[]): Promise<Surface> {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(file(name));
  const node = doc.getRoot().listNodes().find((n) => n.getName() === thingName);
  const primitive = node?.getMesh()?.listPrimitives()[0];
  if (!node || !primitive) throw new Error(`${name} has no ${thingName}: build it first`);
  const m = node.getWorldMatrix();
  const p = primitive.getAttribute('POSITION')!;
  const own = [0, 0, 0];
  const position = new Float32Array(p.getCount() * 3);
  for (let i = 0; i < p.getCount(); i++) {
    p.getElement(i, own);
    const at = [0, 1, 2].map((c) => m[c]! * own[0]! + m[4 + c]! * own[1]! + m[8 + c]! * own[2]! + m[12 + c]!) as [number, number, number];
    position.set(stand(...at), i * 3);
  }
  const index = Uint32Array.from(primitive.getIndices()!.getArray()!);
  // Which way it faces, out of its triangles: broad ones count for more.
  const normal = new Float32Array(position.length);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3];
    const [u, v] = [[0, 1, 2].map((k) => position[b + k]! - position[a + k]!), [0, 1, 2].map((k) => position[c + k]! - position[a + k]!)] as [number[], number[]];
    const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    for (const q of [a, b, c]) for (let k = 0; k < 3; k++) normal[q + k]! += n[k]!;
  }
  for (let i = 0; i < normal.length; i += 3) {
    const n = Math.hypot(normal[i]!, normal[i + 1]!, normal[i + 2]!) || 1;
    for (let k = 0; k < 3; k++) normal[i + k]! /= n;
  }
  return { position, normal, uv: new Float32Array((position.length / 3) * 2), index };
}

/** Clumps of them, as one sees them: how far to the right of the middle and how high (metres), how many, how far they spread to the sides and up, and how large the largest are. */
type Clump = readonly [right: number, high: number, many: number, wide: number, tall: number, size: number];
/** On the leaning trunk one looks up at their gills; on the stump and the fallen trunk down on their caps. */
const CLUMPS: Readonly<Record<'stump' | 'fallen', readonly Clump[]>> = {
  stump: [
    [-0.2, 2.02, 10, 0.23, 0.3, 1.75],
    [-0.36, 2.96, 9, 0.21, 0.27, 1.6],
    [-0.3, 2.52, 2, 0.12, 0.07, 0.8],
    [0.0, 0.82, 9, 0.24, 0.2, 1.45],
    [0.5, 0.6, 5, 0.1, 0.13, 1.1],
  ],
  fallen: [
    [-0.14, 0.27, 7, 0.17, 0.13, 1.35],
    [0.26, 0.24, 6, 0.15, 0.11, 1.15],
  ],
};
/** Half as wide as one of them is (metres, at size 1). */
const CAP_HALF = 0.062;

async function buildFungi(): Promise<void> {
  const [c, s] = [Math.cos(STUMP.yaw), Math.sin(STUMP.yaw)];
  const lies = fallenLies();
  const hosts = {
    stump: { at: STUMP, m: await standing('models/things.glb', 'stump', (x, y, z) => [STUMP.x + (x * c + z * s) * STUMP.size, groundAt(STUMP.x, STUMP.ahead) + y * STUMP.size, -STUMP.ahead + (z * c - x * s) * STUMP.size]) },
    fallen: { at: { x: -1.65, ahead: fallenAt(-1.65) }, m: await standing('models/trunks.glb', 'moss-0', (x, y, z) => [0, 1, 2].map((k) => lies.foot[k]! + lies.axes[0]![k]! * x + lies.axes[1]![k]! * y + lies.axes[2]![k]! * z)) },
  };
  const rnd = seeded(12);
  const seats: Record<string, number[][]> = {};
  const [wide, high, scale] = [1100, 1000, 230];
  for (const [name, { at, m }] of Object.entries(hosts)) {
    // As it is seen from the viewer's place, without perspective: how far out its bark lies there, and which way it faces.
    const turn = -Math.atan2(at.x, at.ahead);
    const own = placed(m, [at.x, 0, -at.ahead], 1);
    const card = cardOf({ position: own.position, normal: own.normal, uv: own.uv, index: own.index, wood: new Uint8Array(own.index.length / 3) }, [{ data: Uint8Array.of(120, 110, 100), wide: 1, high: 1 }], { wide, high, scale, below: 0.3, turn: -turn, fine: 2 });
    if (LOOK) await sharp(Buffer.from(card.facing.map((v) => v * 127 + 128)), { raw: { width: wide, height: high, channels: 3 } }).jpeg().toFile(join(LOOK, `host-${name}.jpg`));
    const out: number[][] = [];
    for (const [right, up, many, wideOut, tall, size] of CLUMPS[name as 'stump' | 'fallen']) {
      // The largest stand in the middle; round them they get smaller, and none grows through another.
      const clump: { readonly r: number; readonly h: number; readonly size: number }[] = [];
      for (let tries = 0; clump.length < many && tries < 900; tries++) {
        const [a, d] = [rnd() * 2 * Math.PI, clump.length === 0 ? 0 : Math.sqrt(rnd())];
        const [r, h] = [right + Math.cos(a) * d * wideOut, up + Math.sin(a) * d * tall];
        const own = size * (1 - 0.5 * d) * (0.72 + 0.36 * rnd());
        // They stand over each other like tiles: close above one another, not beside.
        if (clump.some((q) => Math.hypot((q.r - r) / ((q.size + own) * CAP_HALF * 0.86), (q.h - h) / ((q.size + own) * CAP_HALF * 0.62)) < 1)) continue;
        const [u, v] = [Math.round(wide / 2 + r * scale), Math.round(high - (h + 0.3) * scale)];
        const i = v * wide + u;
        if (u < 2 || v < 2 || u >= wide - 2 || v >= high - 2 || card.cover[i]! < 0.9) continue;
        clump.push({ r, h, size: own });
        const z = card.out[i]!;
        // Out of the bark, level: seen from the viewer's place, then turned back into the wood.
        const face = Math.atan2(card.facing[i * 3]!, Math.max(0.15, card.facing[i * 3 + 2]!)) + (rnd() - 0.5) * 0.45;
        const [ct, st] = [Math.cos(turn), Math.sin(turn)];
        const place = [at.x + r * ct + z * st, h, -(-at.ahead + z * ct - r * st)];
        out.push([...place, face + turn, own, Math.floor(rnd() * CAPS.length)].map((w) => Math.round(w * 1000) / 1000));
      }
      if (clump.length < many) console.log(`  ${name}: ${clump.length} of ${many} found room at ${right} ${up}`);
    }
    seats[name] = out;
    console.log(`${name}: ${out.length} mushrooms`);
  }
  writeFileSync(file('fungi.json'), `{\n${Object.entries(seats).map(([name, all]) => `  "${name}": [\n${all.map((seat) => `    [${seat.join(', ')}]`).join(',\n')}\n  ]`).join(',\n')}\n}\n`);
}

// ---------------------------------------------------------------- pictures with holes

async function writePicture(px: Buffer, wide: number, high: number, channels: 3 | 4, name: string, quality: number): Promise<void> {
  mkdirSync(dirname(file(name)), { recursive: true });
  const raw = { raw: { width: wide, height: high, channels } };
  await sharp(px, raw).webp({ quality, alphaQuality: 90, effort: 6, exact: true, smartSubsample: true }).toFile(file(name));
  console.log(`${file(name)}: ${wide} x ${high}, ${Math.round(statSync(file(name)).size / 1024)} KB`);
  if (LOOK) {
    const look = sharp(px, raw);
    await (channels === 4 ? sharp({ create: { width: wide, height: high, channels: 3, background: '#4a5ea0' } }).composite([{ input: await look.png().toBuffer() }]) : look).jpeg({ quality: 88 }).toFile(join(LOOK, name.replace(/.*\//, '').replace('.webp', '.jpg')));
  }
}

/** Puts pictures with holes into the cells of one; what is empty takes the colour of what is beside it, so that no rim shows where it gets small. */
async function sheetOf(cells: readonly { readonly from: string; readonly x: number; readonly y: number; readonly wide: number; readonly high: number }[], wide: number, high: number): Promise<Buffer> {
  const out = Buffer.alloc(wide * high * 4);
  for (const cell of cells) {
    const px = await sharp(cell.from, { limitInputPixels: false }).ensureAlpha().resize(cell.wide, cell.high, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer();
    const n = cell.wide * cell.high;
    const [colour, there] = [new Float32Array(n * 3), new Uint8Array(n)];
    for (let i = 0; i < n; i++) {
      there[i] = px[i * 4 + 3]! > 100 ? 1 : 0;
      for (let c = 0; c < 3; c++) colour[i * 3 + c] = px[i * 4 + c]!;
    }
    runOn(colour, there, cell.wide, cell.high, 24);
    for (let i = 0; i < n; i++) {
      const to = ((cell.y + Math.floor(i / cell.wide)) * wide + cell.x + (i % cell.wide)) * 4;
      for (let c = 0; c < 3; c++) out[to + c] = Math.round(Math.min(255, Math.max(0, colour[i * 3 + c]!)));
      out[to + 3] = px[i * 4 + 3]!;
    }
  }
  return out;
}

// ---------------------------------------------------------------- ferns and leaves

const FERN = 'male-fern-13';
/** The fern's pictures: where each goes in the one for all (points). Its scales, its buds and the stub under the ground stay away. */
const FRONDS = { wide: 2048, high: 1536 } as const;
const FROND: Readonly<Record<string, readonly [x: number, y: number, wide: number, high: number, picture?: string]>> = {
  Dryopteris_lf_left_2: [0, 0, 1024, 512],
  Dryopteris_lf_right_2: [1024, 0, 1024, 512],
  Dryopteris_lf_left_3: [0, 512, 1024, 512],
  Dryopteris_lf_left_5: [1024, 512, 1024, 512],
  Dryopteris_lf_left_6: [1024, 512, 1024, 512, 'Dryopteris_lf_left_5'],
  Dryopteris_lf_right_5: [0, 1024, 1024, 512],
  Dryopteris_lf_right_6: [0, 1024, 1024, 512, 'Dryopteris_lf_right_5'],
  Dryopteris_stalk: [1056, 1040, 64, 480],
  Dryopteris_stalk_1: [1152, 1040, 64, 480],
};

/** The triangles of some of a plant's materials, their places in the picture moved into its cells. */
function leafy(scan: string, cells: Readonly<Record<string, readonly [number, number, number, number, string?]>>, wide: number, high: number, only: RegExp): Surface {
  const { soup, material, materials } = readScan(scan);
  const which = kept(soup, () => true).filter((t) => materials[material[t]!]! in cells && only.test(materials[material[t]!]!));
  const kinds = Uint8Array.from(which, (t) => material[t]!);
  const piece = trianglesOf(soup, which);
  const uv = new Float32Array(piece.uv.length);
  const done = new Uint8Array(uv.length / 2);
  for (let t = 0; t < kinds.length; t++) {
    const [x, y, w, h] = cells[materials[kinds[t]!]!]!;
    for (let e = 0; e < 3; e++) {
      const i = piece.index[t * 3 + e]!;
      if (done[i]) continue;
      done[i] = 1;
      uv.set([(x + Math.min(0.998, Math.max(0.002, piece.uv[i * 2]!)) * w) / wide, (y + Math.min(0.998, Math.max(0.002, piece.uv[i * 2 + 1]!)) * h) / high], i * 2);
    }
  }
  return joined({ ...piece, uv });
}

const OAK_LEAVES = ['c', 'e', 'f', 'g', 'h', 'i'] as const;
/** The oak's leaves, from green over gold and red to brown: a row of four for each. */
const LEAVES = { wide: 768, row: 384 } as const;
const leafPicture = (stage: string): string => join(SCANS, stage === 'c' ? 'red-oak-94' : 'red-oak-82', 'gltf/textures', `Quercus_rub_leaf_01${stage}_baseColor.png`);

/** The single leaves of a branch or a heap of them. Each knows where its stalk begins and has a number of its own; its colour is the level's to choose. */
function leavesOf(scan: string): { readonly surface: Surface; readonly leaf: Float32Array } {
  const { soup, material, materials } = readScan(scan);
  const which = kept(soup, () => true).filter((t) => /_leaf_/.test(materials[material[t]!]!));
  const m = joined(trianglesOf(soup, which));
  const n = m.position.length / 3;
  const piece = pieces(m.position, m.index);
  const leaf = new Float32Array(n * 4);
  const root = new Map<number, { v: number; at: readonly [number, number, number]; own: number }>();
  const rnd = seeded(5);
  for (let i = 0; i < n; i++) {
    const known = root.get(piece[i]!);
    // Its stalk is at the picture's upper edge.
    if (!known || m.uv[i * 2 + 1]! < known.v) root.set(piece[i]!, { v: m.uv[i * 2 + 1]!, at: [m.position[i * 3]!, m.position[i * 3 + 1]!, m.position[i * 3 + 2]!], own: known?.own ?? rnd() });
  }
  for (let i = 0; i < n; i++) {
    const r = root.get(piece[i]!)!;
    leaf.set([...r.at, r.own], i * 4);
  }
  console.log(`${scan}: ${root.size} leaves of ${(m.index.length / 3 / root.size).toFixed(1)} triangles`);
  return { surface: { ...m, uv: Float32Array.from(m.uv, (v, i) => (i % 2 ? Math.min(0.995, Math.max(0.005, v)) : v)) }, leaf };
}

async function buildPlants(): Promise<void> {
  const doc = new Document();
  const [frond, leaf, wood] = ['frond', 'leaf', 'twig'].map((name) => doc.createMaterial(name)) as [Material, Material, Material];
  // ---- The fern, as it stands close by, a little further off, and far away.
  const green = leafy(FERN, FROND, FRONDS.wide, FRONDS.high, /_lf_/);
  const stalk = leafy(FERN, FROND, FRONDS.wide, FRONDS.high, /_stalk/);
  for (const [k, leaves, stalks] of [
    [0, 5200, 900],
    [1, 1700, 260],
    [2, 620, 60],
  ] as const) {
    const [a, b] = [await simpler(green, leaves, 0.03, [0.05, 1.5]), await simpler(stalk, stalks, 0.03, [0.02, 0.05])];
    thing(doc, `fern-${k}`, [primitiveOf(doc, frond, a), primitiveOf(doc, frond, b)]);
    console.log(`fern-${k}: ${green.index.length / 3} -> ${a.index.length / 3} triangles of leaves (off by ${(a.off * 100).toFixed(2)} %), ${stalk.index.length / 3} -> ${b.index.length / 3} of stalks`);
  }
  // ---- A leafy branch of an oak, and leaves on the ground.
  const branch = leavesOf('red-oak-branch');
  const twigs = leafy('red-oak-branch', { Quercus_rub_bark: [0, 0, 1, 1], Quercus_rub_twig_01: [0, 0, 1, 1], Quercus_rub_twig_02: [0, 0, 1, 1] }, 1, 1, /bark|twig/);
  const bare = await simpler(twigs, 2200, 0.02, [0.02, 0]);
  console.log(`branch: ${twigs.index.length / 3} -> ${bare.index.length / 3} triangles of twigs`);
  // It hangs from where it was cut off.
  const base: readonly [number, number, number] = [-0.02, 1.07, 0];
  const hung = (own: { readonly surface: Surface; readonly leaf: Float32Array }, from: readonly [number, number, number]): Primitive => primitiveOf(doc, leaf, placed(own.surface, from, 1), { _LEAF: ['VEC4', own.leaf.map((v, i) => (i % 4 < 3 ? v - from[i % 4]! : v))] });
  thing(doc, 'branch', [hung(branch, base), primitiveOf(doc, wood, placed(bare, base, 1))]);
  thing(doc, 'litter', [hung(leavesOf('oak-litter-29'), [0, 0, 0])]);
  await writeModel(doc, file('models/plants.glb'), /^(POSITION|NORMAL|TEXCOORD_0)$/);
  // ---- Their pictures.
  const of = (scan: string, name: string): string => join(SCANS, scan, 'gltf/textures', `${name}_baseColor.png`);
  const fronds = Object.entries(FROND).filter(([, cell]) => !cell[4]).map(([name, [x, y, wide, high]]) => ({ from: of(FERN, name), x, y, wide, high }));
  await writePicture(await sheetOf(fronds, FRONDS.wide, FRONDS.high), FRONDS.wide, FRONDS.high, 4, 'textures/fronds.webp', 82);
  const rows = OAK_LEAVES.map((stage, k) => ({ from: leafPicture(stage), x: 0, y: k * LEAVES.row, wide: LEAVES.wide, high: LEAVES.row }));
  await writePicture(await sheetOf(rows, LEAVES.wide, LEAVES.row * rows.length), LEAVES.wide, LEAVES.row * rows.length, 4, 'textures/oak-leaves.webp', 82);
}

// ---------------------------------------------------------------- pictures of whole plants

/** The pictures of a scan whose leaves are cut out of theirs. */
const cutOut = (files: readonly string[], most: number): Promise<Bark[]> =>
  Promise.all(
    files.map(async (name) => {
      const { data, info } = await sharp(name, { limitInputPixels: false }).ensureAlpha().resize(most, most, { fit: 'inside', withoutEnlargement: true }).raw().toBuffer({ resolveWithObject: true });
      const n = info.width * info.height;
      const [rgb, there] = [new Uint8Array(n * 3), new Uint8Array(n)];
      let holes = 0;
      for (let i = 0; i < n; i++) {
        for (let c = 0; c < 3; c++) rgb[i * 3 + c] = data[i * 4 + c]!;
        there[i] = data[i * 4 + 3]!;
        if (there[i]! < 128) holes++;
      }
      return { data: rgb, wide: info.width, high: info.height, ...(holes > n * 0.02 ? { there } : {}) };
    }),
  );

interface Cell {
  readonly card: DrawnCard;
  readonly x: number;
  readonly y: number;
  /** Whether a point is a leaf (light shines through it) or wood, 0..1. */
  readonly leaf?: Float32Array;
}

/** Writes drawn plants side by side: their colour and how much of a point they cover, and which way they face (right, up) with how much of it is leaf. */
async function writeCells(cells: readonly Cell[], wide: number, high: number, name: string, quality: number): Promise<void> {
  const [paint, facing] = [Buffer.alloc(wide * high * 4), Buffer.alloc(wide * high * 3)];
  for (const { card, x, y, leaf } of cells)
    for (let v = 0; v < card.high; v++)
      for (let u = 0; u < card.wide; u++) {
        const [from, to] = [v * card.wide + u, (y + v) * wide + x + u];
        for (let c = 0; c < 3; c++) paint[to * 4 + c] = Math.round(255 * Math.min(1, card.colour[from * 3 + c]!));
        // Never quite nothing: a picture forgets the colour of what cannot be seen, and the rim would go black.
        paint[to * 4 + 3] = Math.max(1, Math.round(255 * card.cover[from]!));
        for (let c = 0; c < 2; c++) facing[to * 3 + c] = Math.round(127.5 + 127.5 * card.facing[from * 3 + c]!);
        facing[to * 3 + 2] = Math.round(255 * (leaf ? leaf[from]! : 1));
      }
  await writePicture(paint, wide, high, 4, `textures/${name}.webp`, quality);
  await writePicture(facing, wide, high, 3, `textures/${name}-facing.webp`, quality);
}

/** The wood behind: whole oaks that have grown up among others, their crowns high. Points a metre, and the size of a cell. */
const FAR = { scale: 66, wide: 704, high: 1024, below: 0.4 } as const;
/** `gold`: which leaves it has instead of its own, for an oak that has begun to turn. */
const OAKS: readonly { readonly scan: string; readonly turn: number; readonly gold?: Readonly<Record<string, string>> }[] = [
  { scan: 'red-oak-94', turn: 0 },
  { scan: 'red-oak-82', turn: 0.9, gold: { f: 'd', g: 'e', h: 'd', i: 'c' } },
  { scan: 'red-oak-99', turn: 2.2, gold: { f: 'd', g: 'd', h: 'e', i: 'c' } },
  { scan: 'red-oak-83', turn: 4 },
];

async function buildFar(): Promise<void> {
  const cells: Cell[] = [];
  for (const [k, oak] of OAKS.entries()) {
    const { soup, pictures, material, materials } = readScan(oak.scan);
    // The foot of its trunk is the origin.
    let [fx, fz, n, low, top] = [0, 0, 0, Infinity, -Infinity];
    const p = soup.position;
    for (let i = 1; i < p.length; i += 3) [low, top] = [Math.min(low, p[i]!), Math.max(top, p[i]!)];
    for (let t = 0; t < material.length; t++) {
      if (!/bark/.test(materials[material[t]!]!)) continue;
      const i = soup.index[t * 3]! * 3;
      if (p[i + 1]! > Math.max(low, 0) + 0.5) continue;
      [fx, fz, n] = [fx + p[i]!, fz + p[i + 2]!, n + 1];
    }
    const position = p.map((v, i) => v - [fx / n, 0, fz / n][i % 3]!);
    const files = pictures.map((name) => {
      const stage = /leaf_01([a-z])_base/.exec(name)?.[1];
      const other = stage && oak.gold?.[stage];
      if (!other) return name;
      const swapped = name.replace(`leaf_01${stage}_base`, `leaf_01${other}_base`);
      return other === 'c' ? leafPicture('c') : swapped;
    });
    const barks = await cutOut(files, 512);
    const card = cardOf({ position, normal: soup.normal, uv: soup.uv, index: soup.index, wood: Uint8Array.from(soup.picture) }, barks, { wide: FAR.wide, high: FAR.high, scale: FAR.scale, below: FAR.below, turn: oak.turn, fine: 3 });
    // What is leaf is green or gold, what is wood is grey.
    const leaf = new Float32Array(card.cover.length);
    for (let i = 0; i < leaf.length; i++) {
      const [r, g, b] = [card.colour[i * 3]!, card.colour[i * 3 + 1]!, card.colour[i * 3 + 2]!];
      leaf[i] = Math.min(1, Math.max(0, ((Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(0.02, Math.max(r, g, b)) - 0.42) / 0.2));
    }
    cells.push({ card, x: k * FAR.wide, y: 0, leaf });
    const covered = card.cover.reduce((s, v) => s + v, 0) / card.cover.length;
    console.log(`${oak.scan}: ${soup.index.length / 3} triangles, foot at ${(fx / n).toFixed(2)} ${(fz / n).toFixed(2)}, from ${low.toFixed(2)} to ${top.toFixed(1)} m, covers ${(covered * 100).toFixed(0)} %`);
  }
  await writeCells(cells, FAR.wide * OAKS.length, FAR.high, 'far-oaks', 80);
}

/** Ferns that stand further off than a model is worth: size of a cell, points a metre, and from which side each is seen. */
const TUFT = { wide: 384, high: 256, scale: 300, below: 0.05 } as const;
const TUFTS = [0, 1.3, 2.7, 4.4] as const;
async function buildTufts(): Promise<void> {
  const { soup, pictures, material, materials } = readScan(FERN);
  const barks = await cutOut(pictures, 1024);
  const cells: Cell[] = [];
  for (const [k, turn] of TUFTS.entries()) {
    // Two are green, two keep the withered fronds of last year at their foot.
    const which = kept(soup, () => true).filter((t) => (k % 2 ? /_lf_|_stalk/ : /_lf_(left|right)_2|_stalk/).test(materials[material[t]!]!));
    const m = trianglesOf(soup, which);
    // Seen a little from above, as one looks at what stands in a wood.
    const [c, s] = [Math.cos(0.16), Math.sin(0.16)];
    const [ct, st] = [Math.cos(turn), Math.sin(turn)];
    const tilted = (a: Float32Array): Float32Array => {
      const out = new Float32Array(a.length);
      for (let i = 0; i < a.length; i += 3) {
        const [x, y, z] = [a[i]! * ct + a[i + 2]! * st, a[i + 1]!, a[i + 2]! * ct - a[i]! * st];
        out.set([x, y * c - z * s, y * s + z * c], i);
      }
      return out;
    };
    const card = cardOf({ position: tilted(m.position), normal: tilted(m.normal), uv: m.uv, index: m.index, wood: Uint8Array.from(m.picture) }, barks, { wide: TUFT.wide, high: TUFT.high, scale: TUFT.scale, below: TUFT.below + 0.08, fine: 4 });
    cells.push({ card, x: k * TUFT.wide, y: 0 });
  }
  await writeCells(cells, TUFT.wide * TUFTS.length, TUFT.high, 'tufts', 84);
}

// ---------------------------------------------------------------- the forest floor

/** Two photographs of forest floors, moss and fallen leaves: colour, and which way it faces with how high it lies. */
async function buildFloor(): Promise<void> {
  if (!MOSS) throw new Error('--moss <folder>: the unpacked 1K-JPG download of https://ambientcg.com/view?id=Moss001');
  const leaves = (what: string): string => join(ROOT, 'assets/external/polyhaven/leaves_forest_ground', `leaves_forest_ground_${what}_2k.jpg`);
  const moss = (what: string): string => join(MOSS, `Moss001_1K-JPG_${what}.jpg`);
  const FLOORS = [
    { name: 'moss', colour: moss('Color'), normal: moss('NormalGL'), high: moss('Displacement') },
    { name: 'leaves', colour: leaves('diffuse'), normal: leaves('nor_gl'), high: leaves('arm') },
  ];
  const record = join(ROOT, 'assets/external/ambientcg/Moss001');
  mkdirSync(record, { recursive: true });
  writeFileSync(join(record, 'source.json'), `${JSON.stringify({ name: 'Moss001', title: 'Moss 001', author: 'Lennart Demes (ambientCG)', license: 'CC0-1.0', page: 'https://ambientcg.com/view?id=Moss001', download: 'https://ambientcg.com/get?file=Moss001_1K-JPG.zip', usedIn: 'content/stages/enchanted-wilderness/textures/floor-moss.webp, floor-moss-facing.webp (scripts/build-wilderness.ts floor)' }, null, 2)}\n`);
  const size = 1024;
  for (const floor of FLOORS) {
    const [colour, normal, high] = await Promise.all([floor.colour, floor.normal, floor.high].map((name) => sharp(name).resize(size, size).removeAlpha().toColourspace('srgb').raw().toBuffer())) as [Buffer, Buffer, Buffer];
    const facing = Buffer.alloc(size * size * 3);
    for (let i = 0; i < size * size; i++) {
      facing[i * 3] = normal[i * 3]!;
      facing[i * 3 + 1] = normal[i * 3 + 1]!;
      facing[i * 3 + 2] = high[i * 3]!;
    }
    await writePicture(colour, size, size, 3, `textures/floor-${floor.name}.webp`, 82);
    await writePicture(facing, size, size, 3, `textures/floor-${floor.name}-facing.webp`, 82);
  }
}

if (import.meta.main) {
  const all = wanted.length === 0;
  if (all || wanted.includes('trunks')) await buildTrunks();
  if (all || wanted.includes('things')) await buildThings();
  if (all || wanted.includes('caps')) await buildCaps();
  if (all || wanted.includes('fungi')) await buildFungi();
  if (all || wanted.includes('plants')) await buildPlants();
  if (all || wanted.includes('far')) await buildFar();
  if (all || wanted.includes('tufts')) await buildTufts();
  if ((all && MOSS) || wanted.includes('floor')) await buildFloor();
}
