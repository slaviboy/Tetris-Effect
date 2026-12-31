/**
 * What the builders of models out of scans share (`build-cherry.ts`, `build-christmas.ts`): reading a
 * downloaded scan as one heap of triangles, gathering the patches of its pictures that a cut-out piece
 * still needs, and writing the piece as a small model.
 */
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { type Accessor, Document, type Material, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { packPatches, type Soup } from './cherry-shape.ts';

export const ROOT = resolve(import.meta.dirname, '..');
export const SCANS = join(ROOT, 'assets/external/sketchfab');

/** A generator of numbers 0..1 that always gives the same ones. */
export const seeded = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// ---------------------------------------------------------------- reading a scan

interface GltfJson {
  readonly scene?: number;
  readonly scenes: readonly { readonly nodes: readonly number[] }[];
  readonly nodes: readonly { readonly name?: string; readonly matrix?: number[]; readonly translation?: number[]; readonly rotation?: number[]; readonly scale?: number[]; readonly mesh?: number; readonly children?: readonly number[] }[];
  readonly meshes: readonly { readonly primitives: readonly { readonly attributes: Readonly<Record<string, number>>; readonly indices: number; readonly material: number }[] }[];
  readonly materials: readonly {
    readonly name: string;
    readonly pbrMetallicRoughness?: { readonly baseColorTexture?: { readonly index: number } };
    readonly extensions?: { readonly KHR_materials_pbrSpecularGlossiness?: { readonly diffuseTexture?: { readonly index: number } } };
  }[];
  readonly textures: readonly { readonly source: number }[];
  readonly images?: readonly { readonly uri: string }[];
  readonly accessors: readonly { readonly bufferView: number; readonly byteOffset?: number; readonly componentType: number; readonly count: number; readonly type: string }[];
  readonly bufferViews: readonly { readonly buffer: number; readonly byteOffset?: number; readonly byteStride?: number }[];
  readonly buffers: readonly { readonly uri: string }[];
}

/** What `Soup.picture` says of a triangle without a picture. */
export const PLAIN = 255;

/**
 * All triangles of a scan, moved by `shift`, with the files of its pictures; and of which material each of them is. A name that ends
 * in `.gltf` is a file under `assets/external`, where things may stand beside each other: `only` chooses among them by their names.
 */
export function readScan(name: string, shift = new Vector3(), only: (thing: string) => boolean = () => true): { readonly soup: Soup; readonly pictures: readonly string[]; readonly material: Uint8Array; readonly materials: readonly string[] } {
  const whole = name.endsWith('.gltf');
  const file = whole ? join(ROOT, 'assets/external', name) : join(SCANS, name, 'gltf', 'scene.gltf');
  const dir = dirname(file);
  const json = JSON.parse(readFileSync(file, 'utf8')) as GltfJson;
  const buffers = json.buffers.map((b) => readFileSync(join(dir, b.uri)));
  const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3 };
  const read = (i: number): Float32Array | Uint32Array => {
    const a = json.accessors[i]!;
    const view = json.bufferViews[a.bufferView]!;
    const data = buffers[view.buffer]!;
    const n = SIZE[a.type]!;
    const bytes = a.componentType === 5123 ? 2 : 4;
    const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const stride = view.byteStride ?? bytes * n;
    const out = a.componentType === 5126 ? new Float32Array(a.count * n) : new Uint32Array(a.count * n);
    for (let k = 0; k < a.count; k++)
      for (let c = 0; c < n; c++) {
        const at = start + k * stride + c * bytes;
        out[k * n + c] = a.componentType === 5126 ? data.readFloatLE(at) : bytes === 2 ? data.readUInt16LE(at) : data.readUInt32LE(at);
      }
    return out;
  };
  const parts: { position: Float32Array; normal: Float32Array; uv: Float32Array; index: Uint32Array; picture: number; material: number }[] = [];
  const v = new Vector3();
  const walk = (i: number, above: Matrix4): void => {
    const node = json.nodes[i]!;
    const own = node.matrix ? new Matrix4().fromArray(node.matrix) : whole ? new Matrix4().compose(new Vector3(...(node.translation ?? [0, 0, 0])), new Quaternion(...(node.rotation ?? [0, 0, 0, 1])), new Vector3(...(node.scale ?? [1, 1, 1]))) : undefined;
    const m = own ? above.clone().multiply(own) : above;
    if (node.mesh !== undefined && only(node.name ?? ''))
      for (const p of json.meshes[node.mesh]!.primitives) {
        // The line of a scale bar has no faces.
        if (p.attributes.NORMAL === undefined || p.attributes.TEXCOORD_0 === undefined) continue;
        const position = read(p.attributes.POSITION!) as Float32Array;
        const normal = read(p.attributes.NORMAL!) as Float32Array;
        for (let k = 0; k < position.length; k += 3) {
          v.fromArray(position, k).applyMatrix4(m).add(shift).toArray(position, k);
          v.fromArray(normal, k).transformDirection(m).toArray(normal, k);
        }
        // Every picture of a scan has a square of its own to lay its corners out in: back into the first one.
        const uv = read(p.attributes.TEXCOORD_0!) as Float32Array;
        for (const c of [0, 1]) {
          let sum = 0;
          for (let k = c; k < uv.length; k += 2) sum += uv[k]!;
          const tile = Math.floor(sum / (uv.length / 2));
          for (let k = c; k < uv.length; k += 2) uv[k] = Math.min(1, Math.max(0, uv[k]! - tile));
        }
        const m0 = json.materials[p.material]!;
        const map = m0.pbrMetallicRoughness?.baseColorTexture ?? m0.extensions?.KHR_materials_pbrSpecularGlossiness?.diffuseTexture;
        parts.push({ position, normal, uv, index: read(p.indices) as Uint32Array, picture: map ? json.textures[map.index]!.source : PLAIN, material: p.material });
      }
    for (const c of node.children ?? []) walk(c, m);
  };
  for (const root of json.scenes[json.scene ?? 0]!.nodes) walk(root, new Matrix4());
  const [corners, triangles] = [parts.reduce((n, p) => n + p.position.length / 3, 0), parts.reduce((n, p) => n + p.index.length / 3, 0)];
  const soup: Soup = { position: new Float32Array(corners * 3), normal: new Float32Array(corners * 3), uv: new Float32Array(corners * 2), index: new Uint32Array(triangles * 3), picture: new Uint8Array(triangles) };
  const material = new Uint8Array(triangles);
  let [at, t] = [0, 0];
  for (const p of parts) {
    soup.position.set(p.position, at * 3);
    soup.normal.set(p.normal, at * 3);
    soup.uv.set(p.uv, at * 2);
    soup.index.set(p.index.map((i) => i + at), t * 3);
    soup.picture.fill(p.picture, t, t + p.index.length / 3);
    material.fill(p.material, t, t + p.index.length / 3);
    at += p.position.length / 3;
    t += p.index.length / 3;
  }
  return { soup, pictures: (json.images ?? []).map((image) => join(dir, image.uri)), material, materials: json.materials.map((m) => m.name) };
}

/**
 * Joins the corners that lie in the same place, and with `pictures` only those that also show the same
 * point of the picture: many scans give every triangle three corners of its own, and nothing can be
 * made simpler that does not hang together. The joined corner faces the way they face together.
 */
export function joined(soup: Soup, pictures = true): Soup {
  const n = soup.position.length / 3;
  const low = [Infinity, Infinity, Infinity];
  let wide = 0;
  for (let i = 0; i < n * 3; i++) low[i % 3] = Math.min(low[i % 3]!, soup.position[i]!);
  for (let i = 0; i < n * 3; i++) wide = Math.max(wide, soup.position[i]! - low[i % 3]!);
  const size = pictures ? 5 : 3;
  const keys = new Int32Array(n * size);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) keys[i * size + c] = Math.round(((soup.position[i * 3 + c]! - low[c]!) / wide) * 4e6);
    if (pictures) for (let c = 0; c < 2; c++) keys[i * size + 3 + c] = Math.round(soup.uv[i * 2 + c]! * 65536);
  }
  let room = 1024;
  while (room < n * 2) room *= 2;
  const table = new Int32Array(room).fill(-1);
  const to = new Int32Array(n);
  const first: number[] = [];
  for (let i = 0; i < n; i++) {
    let h = 2166136261;
    for (let c = 0; c < size; c++) h = Math.imul(h ^ keys[i * size + c]!, 16777619) ^ (h >>> 13);
    let at = (h ^ (h >>> 16)) & (room - 1);
    for (;;) {
      const j = table[at]!;
      if (j < 0) {
        table[at] = i;
        to[i] = first.length;
        first.push(i);
        break;
      }
      let same = true;
      for (let c = 0; c < size && same; c++) same = keys[i * size + c] === keys[j * size + c];
      if (same) {
        to[i] = to[j]!;
        break;
      }
      at = (at + 1) & (room - 1);
    }
  }
  const [position, normal, uv] = [new Float32Array(first.length * 3), new Float32Array(first.length * 3), new Float32Array(first.length * 2)];
  first.forEach((i, k) => {
    position.set(soup.position.subarray(i * 3, i * 3 + 3), k * 3);
    uv.set(soup.uv.subarray(i * 2, i * 2 + 2), k * 2);
  });
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) normal[to[i]! * 3 + c]! += soup.normal[i * 3 + c]!;
  for (let i = 0; i < normal.length; i += 3) {
    const long = Math.hypot(normal[i]!, normal[i + 1]!, normal[i + 2]!) || 1;
    for (let c = 0; c < 3; c++) normal[i + c]! /= long;
  }
  return { position, normal, uv, index: soup.index.map((i) => to[i]!), picture: soup.picture };
}

/** What a small model needs of a surface. */
export interface Surface {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  readonly uv: Float32Array;
  readonly index: Uint32Array;
}

/**
 * The same surface with about `triangles` of them, and never further off than `most` of its size. `hold`
 * is how much the way it faces and its place in the picture count beside its shape.
 */
export async function simpler(m: Surface, triangles: number, most: number, hold: readonly [facing: number, picture: number] = [0.2, 1]): Promise<Surface & { readonly from: Uint32Array; readonly off: number }> {
  await MeshoptSimplifier.ready;
  const n = m.position.length / 3;
  const beside = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) {
    beside.set(m.normal.subarray(i * 3, i * 3 + 3), i * 5);
    beside.set(m.uv.subarray(i * 2, i * 2 + 2), i * 5 + 3);
  }
  const [index, off] = MeshoptSimplifier.simplifyWithAttributes(m.index, m.position, 3, beside, 5, [hold[0], hold[0], hold[0], hold[1], hold[1]], null, triangles * 3, most, []);
  const fresh = new Map<number, number>();
  for (const i of index) if (!fresh.has(i)) fresh.set(i, fresh.size);
  const [position, normal, uv, from] = [new Float32Array(fresh.size * 3), new Float32Array(fresh.size * 3), new Float32Array(fresh.size * 2), new Uint32Array(fresh.size)];
  for (const [i, k] of fresh) {
    position.set(m.position.subarray(i * 3, i * 3 + 3), k * 3);
    normal.set(m.normal.subarray(i * 3, i * 3 + 3), k * 3);
    uv.set(m.uv.subarray(i * 2, i * 2 + 2), k * 2);
    from[k] = i;
  }
  return { position, normal, uv, index: index.map((i) => fresh.get(i)!), from, off };
}

// ---------------------------------------------------------------- its pictures

/**
 * The patches of a scan's pictures that some of its triangles need, in one picture `wide` pixels wide,
 * each `shrink` times smaller than it was; and the triangles' corners in it.
 */
export async function gather(piece: Soup, files: readonly string[], wide: number, shrink: number): Promise<{ readonly picture: Buffer; readonly high: number; readonly uv: Float32Array; readonly patches: number }> {
  const size = (await sharp(files[0]!).metadata()).width!;
  const packed = packPatches(piece, size, wide, shrink);
  const high = Math.ceil(packed.high / 256) * 256;
  const picture = Buffer.alloc(wide * high * 3, 60);
  for (const [n, file] of files.entries()) {
    const patches = packed.patches.filter((p) => p.picture === n);
    if (patches.length === 0) continue;
    const raw = await sharp(file, { limitInputPixels: false }).removeAlpha().raw().toBuffer();
    for (const p of patches)
      for (let v = 0; v < p.high; v++)
        for (let u = 0; u < p.wide; u++)
          for (let c = 0; c < 3; c++) {
            let sum = 0;
            for (let b = 0; b < shrink; b++) for (let a = 0; a < shrink; a++) sum += raw[(Math.min(size - 1, Math.max(0, p.y + v * shrink + b)) * size + Math.min(size - 1, Math.max(0, p.x + u * shrink + a))) * 3 + c]!;
            picture[((p.toY + v) * wide + p.toX + u) * 3 + c] = Math.round(sum / shrink ** 2);
          }
  }
  const uv = new Float32Array(piece.uv.length);
  for (let i = 0; i < uv.length; i += 2) {
    const p = packed.patches[packed.of[i / 2]!]!;
    uv[i] = ((piece.uv[i]! * size - p.x) / shrink + p.toX) / wide;
    uv[i + 1] = ((piece.uv[i + 1]! * size - p.y) / shrink + p.toY) / high;
  }
  return { picture, high, uv, patches: packed.patches.length };
}

// ---------------------------------------------------------------- writing

/** A model being put together out of heaps of triangles, one node for each; `shape`: only where it is. */
export function modelOf(): { readonly doc: Document; put(name: string, soup: Soup, material: string, shape?: 'shape'): void } {
  const doc = new Document();
  const [buffer, scene] = [doc.createBuffer(), doc.createScene()];
  const materials = new Map<string, Material>();
  const values = (type: 'SCALAR' | 'VEC2' | 'VEC3', array: Float32Array | Uint32Array): Accessor => doc.createAccessor().setType(type).setArray(array as Float32Array<ArrayBuffer>).setBuffer(buffer);
  return {
    doc,
    put(name, s, material, shape) {
      const paint = materials.get(material) ?? materials.set(material, doc.createMaterial(material)).get(material)!;
      const mesh = doc.createPrimitive().setIndices(values('SCALAR', s.index)).setMaterial(paint).setAttribute('POSITION', values('VEC3', s.position));
      if (!shape) mesh.setAttribute('NORMAL', values('VEC3', s.normal)).setAttribute('TEXCOORD_0', values('VEC2', s.uv));
      scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(mesh)));
    },
  };
}

/** Packs a model's numbers and writes it. `packed`: only the attributes of these names are given fewer bits (all, if left out). */
export async function writeModel(doc: Document, file: string, packed?: RegExp): Promise<void> {
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 14, quantizeGeneric: 10, ...(packed ? { pattern: packed } : {}) }));
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  mkdirSync(dirname(file), { recursive: true });
  await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(file, doc);
  console.log(`${file}: ${Math.round(statSync(file).size / 1024)} KB`);
}
