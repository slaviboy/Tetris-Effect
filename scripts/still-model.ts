/**
 * Makes light, still copies of an animated model, for flocks and swarms whose movement is worked out
 * in a shader: a bat, a bird or a fish in its pose at rest, with fewer triangles.
 *
 *   node scripts/still-model.ts bat --triangles 4000,420 [--as bat-still] [--texture 512] [--clip Fly --at 0.3]
 *
 * It reads content/shared/creatures/<name>.glb (which came with its source and licence through
 * fetch-sketchfab.ts) and writes <name>-still.glb beside it, with one node for each number of
 * triangles: `near`, `middle`, `far`. The licence row of the original names the copy as well.
 * `--clip` and `--at` (seconds) take the pose out of an animation instead of the one at rest.
 */
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { type Animation, Document, type Material, type Node, NodeIO, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { copyToDocument, quantize, reorder, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three';

const ROOT = resolve(import.meta.dirname, '..');
const opt = (flag: string, def: string): string => {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? (process.argv[i + 1] ?? def) : def;
};
const name = process.argv[2];
if (!name || name.startsWith('--')) {
  console.error('usage: node scripts/still-model.ts <name> --triangles 4000,420 [--as <name>] [--texture 512] [--clip <name> --at <seconds>]');
  process.exit(1);
}
const target = opt('--as', `${name}-still`);
const wanted = opt('--triangles', '2000').split(',').map(Number);
const NAMES = ['near', 'middle', 'far'] as const;
const file = (n: string): string => resolve(ROOT, 'content/shared/creatures', `${n}.glb`);

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const source = await io.read(file(name));

/** Puts the skeleton into the pose a clip has at a moment. */
function pose(clip: Animation, at: number): void {
  for (const channel of clip.listChannels()) {
    const node = channel.getTargetNode();
    const sampler = channel.getSampler();
    const times = sampler?.getInput()?.getArray();
    const values = sampler?.getOutput();
    if (!node || !times || !values) continue;
    let k = 0;
    while (k < times.length - 2 && times[k + 1]! <= at) k++;
    const cubic = sampler!.getInterpolation() === 'CUBICSPLINE';
    const pick = (i: number): number[] => values.getElement(cubic ? i * 3 + 1 : i, []);
    const a = pick(k);
    const b = pick(Math.min(k + 1, times.length - 1));
    const t = Math.max(0, Math.min(1, (at - times[k]!) / Math.max(1e-6, (times[k + 1] ?? times[k]! + 1) - times[k]!)));
    if (channel.getTargetPath() === 'rotation') node.setRotation(new Quaternion().fromArray(a).slerp(new Quaternion().fromArray(b), t).toArray() as [number, number, number, number]);
    else {
      const v = a.map((x, i) => x + (b[i]! - x) * t) as [number, number, number];
      if (channel.getTargetPath() === 'translation') node.setTranslation(v);
      else if (channel.getTargetPath() === 'scale') node.setScale(v);
    }
  }
}
const clipName = opt('--clip', '');
if (clipName) {
  const clip = source.getRoot().listAnimations().find((a) => a.getName().includes(clipName));
  if (!clip) throw new Error(`no clip named ${clipName}: ${source.getRoot().listAnimations().map((a) => a.getName()).join(', ')}`);
  pose(clip, Number(opt('--at', '0')));
}

interface Body {
  readonly material: Material | null;
  readonly positions: number[];
  readonly normals: number[];
  readonly uvs: number[];
  readonly index: number[];
}

/** A part as the skeleton holds it, in the file's own space. */
function posed(node: Node, prim: Primitive): Body {
  const position = prim.getAttribute('POSITION')!;
  const normal = prim.getAttribute('NORMAL');
  const uv = prim.getAttribute('TEXCOORD_0');
  const skin = node.getSkin();
  const joints = prim.getAttribute('JOINTS_0');
  const weights = prim.getAttribute('WEIGHTS_0');
  const own = new Matrix4().fromArray(node.getWorldMatrix());
  const bones = skin?.listJoints().map((j, i) => new Matrix4().fromArray(j.getWorldMatrix()).multiply(new Matrix4().fromArray(skin.getInverseBindMatrices()!.getElement(i, []))));
  const out: Body = { material: prim.getMaterial(), positions: [], normals: [], uvs: [], index: [] };
  const v = new Vector3();
  for (let i = 0; i < position.getCount(); i++) {
    const m = new Matrix4();
    if (bones && joints && weights) {
      m.elements.fill(0);
      const [j, w] = [joints.getElement(i, []), weights.getElement(i, [])];
      const total = w.reduce((a, b) => a + b, 0) || 1;
      j.forEach((bone, k) => bones[bone]!.elements.forEach((e, n) => (m.elements[n]! += (e * w[k]!) / total)));
    } else m.copy(own);
    out.positions.push(...v.fromArray(position.getElement(i, [])).applyMatrix4(m).toArray());
    out.normals.push(...(normal ? v.fromArray(normal.getElement(i, [])).applyMatrix3(new Matrix3().getNormalMatrix(m)).normalize().toArray() : [0, 1, 0]));
    if (uv) out.uvs.push(...uv.getElement(i, []));
    else out.uvs.push(0, 0);
  }
  const list = prim.getIndices();
  for (let i = 0; i < (list ? list.getCount() : position.getCount()); i++) out.index.push(list ? list.getScalar(i) : i);
  return out;
}

const bodies: Body[] = [];
source.getRoot().listNodes().forEach((node) => node.getMesh()?.listPrimitives().forEach((prim) => bodies.push(posed(node, prim))));
const all = bodies.reduce((n, b) => n + b.index.length / 3, 0);

const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene(target);
const materials = new Map<Material, Material>();
for (const b of bodies) if (b.material && !materials.has(b.material)) materials.set(b.material, copyToDocument(doc, source, [b.material]).get(b.material) as Material);
wanted.forEach((triangles, level) => {
  const mesh = doc.createMesh(NAMES[level]!);
  let kept = 0;
  for (const b of bodies) {
    const target1 = Math.max(4, Math.round((b.index.length / 3) * Math.min(1, triangles / all))) * 3;
    const [positions, normals, uvs] = [Float32Array.from(b.positions), Float32Array.from(b.normals), Float32Array.from(b.uvs)];
    const attributes = Float32Array.from({ length: (positions.length / 3) * 5 }, (_, i) => (i % 5 < 3 ? normals[Math.floor(i / 5) * 3 + (i % 5)]! : uvs[Math.floor(i / 5) * 2 + (i % 5) - 3]!));
    let [index] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(b.index), positions, 3, attributes, 5, [0.2, 0.2, 0.2, 0.5, 0.5], null, target1, 0.2, ['Permissive']);
    // Seams of the picture can hold it back: then without them.
    if (index.length > target1 * 1.4) [index] = MeshoptSimplifier.simplifySloppy(Uint32Array.from(b.index), positions, 3, null, target1, 0.3);
    if (index.length === 0) continue;
    const [remap, count] = MeshoptSimplifier.compactMesh(index);
    const pack = (from: Float32Array, size: number): Float32Array<ArrayBuffer> => {
      const to = new Float32Array(count * size);
      remap.forEach((n, i) => {
        if (n !== 0xffffffff) to.set(from.subarray(i * size, i * size + size), n * size);
      });
      return to;
    };
    kept += index.length / 3;
    const accessor = (array: Float32Array<ArrayBuffer>, type: 'VEC2' | 'VEC3') => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    mesh.addPrimitive(
      doc
        .createPrimitive()
        .setMaterial(b.material ? (materials.get(b.material) ?? null) : null)
        .setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(index)).setBuffer(buffer))
        .setAttribute('POSITION', accessor(pack(positions, 3), 'VEC3'))
        .setAttribute('NORMAL', accessor(pack(normals, 3), 'VEC3'))
        .setAttribute('TEXCOORD_0', accessor(pack(uvs, 2), 'VEC2')),
    );
  }
  scene.addChild(doc.createNode(NAMES[level]!).setMesh(mesh));
  console.log(`${NAMES[level]}: ${kept} triangles of ${all}`);
});
doc.createExtension(KHRMeshQuantization).setRequired(true);
const size = Number(opt('--texture', '512'));
await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 84 }), reorder({ encoder: MeshoptEncoder, target: 'performance' }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(file(target), doc);
console.log(`content/shared/creatures/${target}.glb: ${(statSync(file(target)).size / 1024).toFixed(0)} KB`);
