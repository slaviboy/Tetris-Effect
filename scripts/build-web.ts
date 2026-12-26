/**
 * Builds what stands in The Web out of its downloads, all of them scans of real animals and plants by
 * ffish.asia and floraZia.com (CC0):
 *
 *   node scripts/fetch-sketchfab.ts d05e362c140247ce8a766d55d7b2846c wasp-spider --source-only
 *   node scripts/fetch-sketchfab.ts c08288875ebe4d339421f02f70f0c58f japanese-thistle --source-only
 *   node scripts/fetch-sketchfab.ts c666d60498944b48a5cfff026f19244a kitsune-thistle --source-only
 *   node scripts/fetch-sketchfab.ts 32cb8755d8604d2bb78670c6e8654541 giant-foxtail --source-only
 *   node scripts/fetch-sketchfab.ts eabfb3f6997b46018a5666ea98604162 yellow-foxtail --source-only
 *   node scripts/fetch-sketchfab.ts c6b6129b93324ffdb027a6a9e5a62d74 quaking-grass --source-only
 *   node scripts/fetch-sketchfab.ts 99f88f1b9a6b4313bc2380addee29791 silver-grass --source-only
 *   node scripts/build-web.ts [spider] [thistle] [meadow] [--look <folder>]
 *
 * spider: the wasp spider with joints in her legs (`spider-rig.ts`), so that she can walk her web.
 *     content/stages/the-web/models/spider.glb    metres, as she was scanned: head towards -x, back up
 * thistle: the thistle that stands in focus, with a third of its triangles.
 *     content/stages/the-web/models/thistle.glb   centimetres, its cut stem at the origin
 * meadow: all plants as a lens draws them that is not focused on them (`tree-cards.ts`, then spread
 *     over the disc of its aperture), three times: a little behind the web, further off, far away.
 *     content/stages/the-web/textures/meadow.webp          colour, and how much of each point is covered
 *     content/stages/the-web/textures/meadow-facing.webp   which way it faces there: right, up, towards the viewer
 *     content/stages/the-web/meadow.json                   where each plant is in them
 */
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Document, type Accessor, type Node as GltfNode } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Matrix4 } from 'three';
import type { Soup } from './cherry-shape.ts';
import { ROOT, readScan, writeModel } from './scan.ts';
import { rigOf, skinOf, type P3, type Rig } from './spider-rig.ts';
import { cardOf, runOn, type Bark, type Card, type Tree } from './tree-cards.ts';

const args = process.argv.slice(2);
const at = args.indexOf('--look');
const LOOK = at >= 0 ? resolve(args[at + 1] ?? '.') : '';
const wanted = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--look');
const all = wanted.length === 0;
const LEVEL = join(ROOT, 'content/stages/the-web');
if (LOOK) mkdirSync(LOOK, { recursive: true });

/** A scan without the cube of colours its makers put beside everything they scan. */
function scanOf(name: string, only?: RegExp): { readonly soup: Soup; readonly index: Uint32Array; readonly picture: Uint8Array; readonly pictures: readonly string[] } {
  const { soup, pictures, material, materials } = readScan(name);
  const [index, picture]: [number[], number[]] = [[], []];
  for (let t = 0; t < material.length; t++) {
    const own = materials[material[t]!]!;
    if (/^Material\b/.test(own) || (only && !only.test(own))) continue;
    index.push(soup.index[t * 3]!, soup.index[t * 3 + 1]!, soup.index[t * 3 + 2]!);
    picture.push(soup.picture[t]!);
  }
  return { soup, index: Uint32Array.from(index), picture: Uint8Array.from(picture), pictures };
}

/** A model whose colours are in its corners. `tint`: as the picture has them, 0..255. */
interface Painted {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly tint: Float32Array;
  readonly index: Uint32Array;
}

/**
 * The pictures of these scans are cut into tens of thousands of scraps, a few triangles each: made
 * smaller, their edges would run into each other. But the scans have a corner for every point one
 * sees of them, so the colours go into the corners: what the picture shows round each of them.
 */
async function painted(name: string): Promise<Painted> {
  const { soup, index, picture, pictures } = scanOf(name);
  const skin = skinOf(soup, index);
  const n = skin.at.length / 3;
  const [normal, tint, weight] = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n)];
  const sheets = new Map<number, { readonly data: Uint8Array; readonly wide: number; readonly high: number }>();
  for (const k of new Set(picture)) {
    const { data, info } = await sharp(pictures[k]!, { limitInputPixels: false }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    sheets.set(k, { data, wide: info.width, high: info.height });
  }
  const own = new Uint32Array(index.length);
  for (let t = 0; t < index.length; t += 3) {
    const sheet = sheets.get(picture[t / 3]!)!;
    const corners = [index[t]!, index[t + 1]!, index[t + 2]!] as const;
    const at3 = corners.map((i) => skin.of[i]!);
    own.set(at3, t);
    const side = (a: number, b: number): readonly [number, number, number] => [0, 1, 2].map((c) => skin.at[at3[b]! * 3 + c]! - skin.at[at3[a]! * 3 + c]!) as unknown as readonly [number, number, number];
    const [p, q] = [side(0, 1), side(0, 2)];
    const area = Math.hypot(p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]) + 1e-15;
    for (let k = 0; k < 3; k++) {
      const v = at3[k]!;
      for (let c = 0; c < 3; c++) normal[v * 3 + c]! += soup.normal[corners[k]! * 3 + c]! * area;
      // Three points inside the triangle, near this corner.
      for (const [near, a, b] of [[0.8, 0.1, 0.1], [0.55, 0.35, 0.1], [0.55, 0.1, 0.35]] as const) {
        const mix = (c: number): number => soup.uv[corners[k]! * 2 + c]! * near + soup.uv[corners[(k + 1) % 3]! * 2 + c]! * a + soup.uv[corners[(k + 2) % 3]! * 2 + c]! * b;
        const spot = (Math.min(sheet.high - 1, Math.max(0, Math.floor(mix(1) * sheet.high))) * sheet.wide + Math.min(sheet.wide - 1, Math.max(0, Math.floor(mix(0) * sheet.wide)))) * 3;
        for (let c = 0; c < 3; c++) tint[v * 3 + c]! += (sheet.data[spot + c]! * area) / 3;
      }
      weight[v]! += area;
    }
  }
  for (let i = 0; i < n; i++) {
    const long = Math.hypot(normal[i * 3]!, normal[i * 3 + 1]!, normal[i * 3 + 2]!) || 1;
    for (let c = 0; c < 3; c++) {
      normal[i * 3 + c]! /= long;
      tint[i * 3 + c]! /= weight[i]!;
    }
  }
  return { position: skin.at, normal, tint, index: own };
}

/** The same shape with so many triangles; the corners it still uses are numbered anew (`from`: which they were). */
async function lighter(m: Painted, triangles: number, most: number): Promise<Painted & { readonly from: Uint32Array }> {
  await MeshoptSimplifier.ready;
  const n = m.position.length / 3;
  const beside = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) [beside[i * 6 + c], beside[i * 6 + 3 + c]] = [m.normal[i * 3 + c]!, m.tint[i * 3 + c]! / 255];
  const [less, off] = MeshoptSimplifier.simplifyWithAttributes(m.index, m.position, 3, beside, 6, [0.15, 0.15, 0.15, 0.7, 0.7, 0.7], null, triangles * 3, most, []);
  const to = new Map<number, number>();
  const from: number[] = [];
  const index = less.map((i) => {
    let j = to.get(i);
    if (j === undefined) {
      to.set(i, (j = from.length));
      from.push(i);
    }
    return j;
  });
  console.log(`  ${m.index.length / 3} triangles -> ${index.length / 3}, ${n} corners -> ${from.length}, off by ${(off * 100).toFixed(2)} % of its size`);
  const kept = Uint32Array.from(from);
  return { position: pick(m.position, kept, 3), normal: pick(m.normal, kept, 3), tint: pick(m.tint, kept, 3), index, from: kept };
}

const pick = (of: Float32Array, from: Uint32Array, wide: number): Float32Array => {
  const out = new Float32Array(from.length * wide);
  from.forEach((i, k) => out.set(of.subarray(i * wide, i * wide + wide), k * wide));
  return out;
};

type Numbers = Float32Array | Uint32Array | Uint8Array;
const accessors =
  (doc: Document) =>
  (type: 'SCALAR' | 'VEC3' | 'VEC4' | 'MAT4', array: Numbers, normalized = false): Accessor =>
    doc.createAccessor().setType(type).setArray(array as Float32Array<ArrayBuffer>).setNormalized(normalized).setBuffer(doc.getRoot().listBuffers()[0] ?? doc.createBuffer());

/** A painted model as a mesh of a file; `_TINT` are its colours, as they are to be seen. */
function meshOf(doc: Document, name: string, m: Painted): ReturnType<Document['createPrimitive']> {
  const accessor = accessors(doc);
  const primitive = doc
    .createPrimitive()
    .setMaterial(doc.createMaterial(name).setRoughnessFactor(0.7).setMetallicFactor(0).setDoubleSided(true))
    .setIndices(accessor('SCALAR', m.index))
    .setAttribute('POSITION', accessor('VEC3', m.position))
    .setAttribute('NORMAL', accessor('VEC3', m.normal))
    .setAttribute('_TINT', accessor('VEC3', Uint8Array.from(m.tint, (v) => Math.round(Math.min(255, Math.max(0, v)))), true));
  return primitive;
}

async function buildSpider(): Promise<Rig> {
  const whole = await painted('wasp-spider');
  const rig = rigOf({ position: whole.position }, whole.index);
  const mm = (p: P3): string => p.map((v) => (v * 1000).toFixed(1)).join(' ');
  console.log(`wasp-spider: waist at ${mm(rig.waist)} mm`);
  for (const l of rig.legs) console.log(`  ${l.name}: ${l.joints.map(mm).join(' | ')}; pieces ${l.joints.slice(1).map((q, i) => (Math.hypot(q[0] - l.joints[i]![0], q[1] - l.joints[i]![1], q[2] - l.joints[i]![2]) * 1000).toFixed(1)).join(' ')}`);
  const less = await lighter(whole, 110000, 0.003);

  const doc = new Document();
  const accessor = accessors(doc);
  // The bones stand unturned where the joints are: whatever turns them later turns them from this pose.
  const where = new Map<string, P3>([['body', [-0.0045, 0.004, 0]], ['abdomen', rig.waist]]);
  const parent = new Map<string, string>();
  for (const l of rig.legs) {
    const names = ['thigh', 'shin', 'foot', 'toe', 'tip'].map((part) => `${l.name}-${part}`);
    names.forEach((name, k) => {
      where.set(name, l.joints[k]!);
      if (k > 0) parent.set(name, names[k - 1]!);
    });
  }
  const nodes = new Map<string, GltfNode>();
  for (const [name, p] of where) {
    const over = name === 'body' ? undefined : (parent.get(name) ?? 'body');
    const o = over ? where.get(over)! : ([0, 0, 0] as const);
    const node = doc.createNode(name).setTranslation([p[0] - o[0], p[1] - o[1], p[2] - o[2]]);
    nodes.set(name, node);
    if (over) nodes.get(over)!.addChild(node);
  }
  const skin = doc.createSkin('spider').setSkeleton(nodes.get('body')!);
  const back = new Float32Array(rig.bones.length * 16);
  rig.bones.forEach((name, k) => {
    skin.addJoint(nodes.get(name)!);
    const p = where.get(name)!;
    back.set(new Matrix4().makeTranslation(-p[0], -p[1], -p[2]).elements, k * 16);
  });
  skin.setInverseBindMatrices(accessor('MAT4', back));
  const [bones, shares] = [new Uint8Array(less.from.length * 4), new Uint8Array(less.from.length * 4)];
  less.from.forEach((i, k) => {
    bones.set(rig.bone.subarray(i * 4, i * 4 + 4), k * 4);
    // In 255ths that still add up to a whole.
    const own = Array.from(rig.weight.subarray(i * 4, i * 4 + 4), (w) => Math.round(w * 255));
    own[own.indexOf(Math.max(...own))]! += 255 - own.reduce((s, w) => s + w, 0);
    shares.set(own, k * 4);
  });
  const primitive = meshOf(doc, 'spider', less).setAttribute('JOINTS_0', accessor('VEC4', bones)).setAttribute('WEIGHTS_0', accessor('VEC4', shares, true));
  const mesh = doc.createNode('spider').setMesh(doc.createMesh('spider').addPrimitive(primitive)).setSkin(skin);
  doc.createScene('spider').addChild(nodes.get('body')!).addChild(mesh);
  await writeModel(doc, join(LEVEL, 'models/spider.glb'), /^(POSITION|NORMAL)$/);
  return rig;
}

// ---------------------------------------------------------------- the thistle in focus

async function buildThistle(): Promise<void> {
  console.log('japanese-thistle:');
  const less = await lighter(await painted('japanese-thistle'), 150000, 0.004);
  // The cut stem stands at the origin.
  let foot = Infinity;
  for (let i = 1; i < less.position.length; i += 3) foot = Math.min(foot, less.position[i]!);
  let [x, z, n] = [0, 0, 0];
  for (let i = 0; i < less.position.length; i += 3) {
    if (less.position[i + 1]! > foot + 0.3) continue;
    x += less.position[i]!;
    z += less.position[i + 2]!;
    n++;
  }
  const position = less.position.map((v, i) => v - [x / n, foot, z / n][i % 3]!);
  const doc = new Document();
  const primitive = meshOf(doc, 'thistle', { ...less, position });
  doc.createScene('thistle').addChild(doc.createNode('thistle').setMesh(doc.createMesh('thistle').addPrimitive(primitive)));
  await writeModel(doc, join(LEVEL, 'models/thistle.glb'), /^(POSITION|NORMAL)$/);
}

// ---------------------------------------------------------------- the meadow out of focus

interface Plant {
  readonly name: string;
  readonly from: string;
  readonly only?: RegExp;
  /** How many centimetres one of the scan's units is: some are written in metres, one flower was scanned enlarged. */
  readonly cm: number;
  /** From which side it is drawn (degrees), and what of it (centimetres): its middle, its lower edge, how wide, how high. */
  readonly turn: number;
  readonly cut: readonly [middle: number, foot: number, wide: number, high: number];
}
const PLANTS: readonly Plant[] = [
  { name: 'thistle', from: 'japanese-thistle', cm: 1, turn: 90, cut: [0.7, -6.2, 9.4, 11.4] },
  { name: 'thistle-side', from: 'japanese-thistle', cm: 1, turn: 0, cut: [-0.2, -6.2, 8, 11.4] },
  { name: 'kitsune', from: 'kitsune-thistle', only: /W01-1-1/, cm: 100, turn: 0, cut: [10, -20, 19.6, 50.4] },
  { name: 'bloom', from: 'kitsune-thistle', only: /W01-2-1/, cm: 25, turn: 0, cut: [-2.2, -4.3, 2.2, 8.7] },
  { name: 'foxtail', from: 'giant-foxtail', cm: 100, turn: 0, cut: [-4.4, -16.6, 12.8, 31.6] },
  { name: 'foxtail-leaves', from: 'giant-foxtail', cm: 100, turn: 90, cut: [0.9, -16.6, 23.4, 31.6] },
  { name: 'foxtail-straight', from: 'yellow-foxtail', cm: 100, turn: 0, cut: [-2.6, -13.1, 7, 29.6] },
  { name: 'quaking', from: 'quaking-grass', cm: 100, turn: 0, cut: [0.4, -10, 9.8, 33.4] },
  { name: 'plume', from: 'silver-grass', only: /flower2/, cm: 100, turn: 0, cut: [-6.4, -10, 11.4, 37] },
  { name: 'plume-narrow', from: 'silver-grass', only: /flower1/, cm: 100, turn: 0, cut: [2.7, -10, 4.4, 37] },
  { name: 'blade', from: 'silver-grass', only: /leaf/, cm: 100, turn: 0, cut: [-11.8, -25.6, 19.6, 32.2] },
];
/** How far off: points a centimetre in the picture, and how wide the lens spreads a point there (centimetres). */
const BLURS = [
  { name: 'near', scale: 15, blur: 0.27 },
  { name: 'mid', scale: 6.6, blur: 0.74 },
  { name: 'far', scale: 3, blur: 1.85 },
] as const;
const SHEET = { wide: 2048, high: 1024, gap: 3 } as const;

/** What a lens makes of a picture that is not in its focus: every point spread over a disc. The colours are weighed with how much of the point is covered. */
function outOfFocus(card: Card, radius: number): Card {
  const { wide, high } = card;
  const r = Math.ceil(radius);
  const disc: (readonly [x: number, y: number, w: number])[] = [];
  let whole = 0;
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      const w = Math.min(1, Math.max(0, radius + 0.5 - Math.hypot(x, y)));
      if (w > 0) disc.push([x, y, w]);
      whole += w;
    }
  const [colour, facing, cover, known] = [new Float32Array(wide * high * 3), new Float32Array(wide * high * 3), new Float32Array(wide * high), new Uint8Array(wide * high)];
  for (let v = 0; v < high; v++)
    for (let u = 0; u < wide; u++) {
      const k = card.cover[v * wide + u]!;
      if (k <= 0) continue;
      const from = (v * wide + u) * 3;
      for (const [x, y, w] of disc) {
        const [a, b] = [u + x, v + y];
        if (a < 0 || b < 0 || a >= wide || b >= high) continue;
        const to = b * wide + a;
        const share = (k * w) / whole;
        cover[to]! += share;
        for (let c = 0; c < 3; c++) {
          colour[to * 3 + c]! += card.colour[from + c]! * share;
          facing[to * 3 + c]! += card.facing[from + c]! * share;
        }
      }
    }
  for (let i = 0; i < cover.length; i++) {
    if (cover[i]! < 1e-4) continue;
    known[i] = 1;
    for (let c = 0; c < 3; c++) {
      colour[i * 3 + c]! /= cover[i]!;
      facing[i * 3 + c]! /= cover[i]!;
    }
  }
  runOn(colour, known, wide, high, 12);
  runOn(facing, known, wide, high, 12);
  return { wide, high, colour, facing, cover };
}

/** Half as wide and half as high. */
function halved(card: Card): Card {
  const [wide, high] = [Math.floor(card.wide / 2), Math.floor(card.high / 2)];
  const half = (from: Float32Array, n: number): Float32Array => {
    const out = new Float32Array(wide * high * n);
    for (let v = 0; v < high; v++)
      for (let u = 0; u < wide; u++)
        for (let c = 0; c < n; c++) {
          const at4 = (a: number, b: number): number => from[((v * 2 + b) * card.wide + u * 2 + a) * n + c]!;
          out[(v * wide + u) * n + c] = (at4(0, 0) + at4(1, 0) + at4(0, 1) + at4(1, 1)) / 4;
        }
    return out;
  };
  return { wide, high, colour: half(card.colour, 3), facing: half(card.facing, 3), cover: half(card.cover, 1) };
}

async function buildMeadow(): Promise<void> {
  const barks = new Map<string, Bark>();
  const cells: { readonly plant: Plant; readonly blur: (typeof BLURS)[number]; readonly card: Card; x: number; y: number }[] = [];
  for (const plant of PLANTS) {
    const { soup, index, picture, pictures } = scanOf(plant.from, plant.only);
    for (const p of pictures) {
      if (barks.has(p)) continue;
      const { data, info } = await sharp(p).removeAlpha().resize(1024, 1024, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
      barks.set(p, { data, wide: info.width, high: info.height });
    }
    const [middle, foot, wide, high] = plant.cut;
    // Turned here, so that the cut is measured in what one sees.
    const [cos, sin] = [Math.cos((plant.turn * Math.PI) / 180), Math.sin((plant.turn * Math.PI) / 180)];
    const turned = (from: Float32Array, scale: number, x0: number, y0: number): Float32Array => {
      const out = new Float32Array(from.length);
      for (let i = 0; i < from.length; i += 3) {
        const [x, y, z] = [from[i]! * scale, from[i + 1]! * scale, from[i + 2]! * scale];
        out[i] = x * cos + z * sin - x0;
        out[i + 1] = y - y0;
        out[i + 2] = z * cos - x * sin;
      }
      return out;
    };
    const tree: Tree = { position: turned(soup.position, plant.cm, middle, foot), normal: turned(soup.normal, 1, 0, 0), uv: soup.uv, index, wood: picture };
    for (const blur of BLURS) {
      const scale = blur.scale * 2;
      // Room round it for what the lens spreads.
      const edge = blur.blur;
      const card = cardOf(tree, pictures.map((p) => barks.get(p)!), { wide: Math.ceil((wide + edge * 2) * blur.scale) * 2, high: Math.ceil((high + edge) * blur.scale) * 2, scale, fine: blur.name === 'near' ? 3 : 5 });
      cells.push({ plant, blur, card: halved(outOfFocus(card, (blur.blur / 2) * scale)), x: 0, y: 0 });
    }
  }
  // Shelf by shelf, the highest first.
  let [x, y, shelf] = [0, 0, 0];
  for (const c of [...cells].sort((a, b) => b.card.high - a.card.high)) {
    if (x + c.card.wide > SHEET.wide) [x, y, shelf] = [0, y + shelf + SHEET.gap, 0];
    [c.x, c.y] = [x, y];
    x += c.card.wide + SHEET.gap;
    shelf = Math.max(shelf, c.card.high);
  }
  if (y + shelf > SHEET.high) throw new Error(`the sheet is too small: ${y + shelf} points high`);
  const paint = Buffer.alloc(SHEET.wide * SHEET.high * 4);
  const facing = Buffer.alloc(SHEET.wide * SHEET.high * 3, 128);
  const rows: string[] = [];
  for (const { plant, blur, card, x: x0, y: y0 } of cells) {
    let sum = 0;
    for (let v = 0; v < card.high; v++)
      for (let u = 0; u < card.wide; u++) {
        const [from, to] = [v * card.wide + u, (y0 + v) * SHEET.wide + x0 + u];
        for (let c = 0; c < 3; c++) {
          paint[to * 4 + c] = Math.round(Math.min(1, card.colour[from * 3 + c]!) * 255);
          facing[to * 3 + c] = Math.round((card.facing[from * 3 + c]! * 0.5 + 0.5) * 255);
        }
        paint[to * 4 + 3] = Math.round(Math.min(1, card.cover[from]!) * 255);
        sum += card.cover[from]!;
      }
    const [across, up] = [card.wide / blur.scale, card.high / blur.scale];
    console.log(`  ${plant.name}, ${blur.name}: ${card.wide} x ${card.high} at ${x0}, ${y0}; ${((100 * sum) / card.wide / card.high).toFixed(1)} % covered`);
    rows.push(`  "${plant.name}:${blur.name}": { "x": ${x0 / SHEET.wide}, "y": ${y0 / SHEET.high}, "wide": ${card.wide / SHEET.wide}, "high": ${card.high / SHEET.high}, "across": ${across.toFixed(2)}, "up": ${up.toFixed(2)} }`);
  }
  const file = (name: string): string => join(LEVEL, 'textures', name);
  mkdirSync(dirname(file('x')), { recursive: true });
  await sharp(paint, { raw: { width: SHEET.wide, height: SHEET.high, channels: 4 } }).webp({ quality: 88, alphaQuality: 95, effort: 6, exact: true }).toFile(file('meadow.webp'));
  await sharp(facing, { raw: { width: SHEET.wide, height: SHEET.high, channels: 3 } }).webp({ quality: 86, effort: 6 }).toFile(file('meadow-facing.webp'));
  for (const name of ['meadow.webp', 'meadow-facing.webp']) console.log(`${file(name)}: ${Math.round(statSync(file(name)).size / 1024)} KB`);
  writeFileSync(join(LEVEL, 'meadow.json'), `{\n${rows.join(',\n')}\n}\n`);
  if (LOOK) await sharp({ create: { width: SHEET.wide, height: SHEET.high, channels: 3, background: '#20184a' } }).composite([{ input: paint, raw: { width: SHEET.wide, height: SHEET.high, channels: 4 } }]).jpeg({ quality: 88 }).toFile(join(LOOK, 'meadow.jpg'));
}

if (all || wanted.includes('spider')) await buildSpider();
if (all || wanted.includes('thistle')) await buildThistle();
if (all || wanted.includes('meadow')) await buildMeadow();
