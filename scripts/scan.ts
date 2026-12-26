/**
 * What the builders of models out of scans share (`build-cherry.ts`, `build-christmas.ts`): reading a
 * downloaded scan as one heap of triangles, gathering the patches of its pictures that a cut-out piece
 * still needs, and writing the piece as a small model.
 */
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { type Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { Matrix4, Vector3 } from 'three';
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
  readonly nodes: readonly { readonly matrix?: number[]; readonly mesh?: number; readonly children?: readonly number[] }[];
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

/** All triangles of a scan, moved by `shift`, with the files of its pictures; and of which material each of them is. */
export function readScan(name: string, shift = new Vector3()): { readonly soup: Soup; readonly pictures: readonly string[]; readonly material: Uint8Array; readonly materials: readonly string[] } {
  const dir = join(SCANS, name, 'gltf');
  const json = JSON.parse(readFileSync(join(dir, 'scene.gltf'), 'utf8')) as GltfJson;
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
    const m = node.matrix ? above.clone().multiply(new Matrix4().fromArray(node.matrix)) : above;
    if (node.mesh !== undefined)
      for (const p of json.meshes[node.mesh]!.primitives) {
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

/** Packs a model's numbers and writes it. `packed`: only the attributes of these names are given fewer bits (all, if left out). */
export async function writeModel(doc: Document, file: string, packed?: RegExp): Promise<void> {
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 14, quantizeGeneric: 10, ...(packed ? { pattern: packed } : {}) }));
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  mkdirSync(dirname(file), { recursive: true });
  await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(file, doc);
  console.log(`${file}: ${Math.round(statSync(file).size / 1024)} KB`);
}
