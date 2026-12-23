/**
 * How large a model is and what it can do, as it stands in its file: height, length and width in the
 * pose of a clip, the height of its lowest point, meshes, triangles, clips.
 *
 *   node docs/handoff/painted-springs/size.mjs content/shared/creatures/elk.glb [clip]
 *
 * A rigged model has to be posed first: the numbers in the file itself say nothing about it. The
 * height goes to place.mjs as --tall, length and width into BODY in slots.test.ts.
 */
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import process from 'node:process';
import { AnimationMixer, Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const [file, wanted] = process.argv.slice(2);
if (!file) {
  console.error('usage: node docs/handoff/painted-springs/size.mjs <file.glb> [clip]');
  process.exit(2);
}

/** The file without its materials and pictures, which need a browser. */
function bare(bytes) {
  const long = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + long).toString());
  const rest = bytes.subarray(20 + long);
  for (const mesh of json.meshes) for (const part of mesh.primitives) delete part.material;
  for (const key of ['images', 'textures', 'samplers', 'materials']) delete json[key];
  const looks = /texture|webp|material/i;
  json.extensionsRequired = (json.extensionsRequired ?? []).filter((e) => !looks.test(e));
  json.extensionsUsed = (json.extensionsUsed ?? []).filter((e) => !looks.test(e));
  let text = JSON.stringify(json);
  while (Buffer.byteLength(text) % 4) text += ' ';
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + Buffer.byteLength(text) + rest.length, 8);
  head.writeUInt32LE(Buffer.byteLength(text), 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const all = Buffer.concat([head, Buffer.from(text), rest]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}

// The loader looks for a browser's `self`.
globalThis.self = globalThis;
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const { scene, animations } = await loader.parseAsync(bare(readFileSync(file)), '');
const clip = animations.find((a) => a.name === wanted) ?? animations[0];
if (wanted && clip?.name !== wanted) console.log(`no clip "${wanted}"; posed in ${clip ? `"${clip.name}"` : 'its rest pose'}`);
if (clip) {
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(clip).play();
  mixer.update(0.01);
}
scene.updateMatrixWorld(true);

const box = new Box3();
const v = new Vector3();
let meshes = 0;
let triangles = 0;
scene.traverse((o) => {
  if (!o.isMesh) return;
  meshes++;
  const { position } = o.geometry.attributes;
  triangles += (o.geometry.index?.count ?? position.count) / 3;
  if (o.isSkinnedMesh) o.skeleton.update();
  for (let i = 0; i < position.count; i += 5) {
    v.fromBufferAttribute(position, i);
    if (o.isSkinnedMesh) o.applyBoneTransform(i, v);
    box.expandByPoint(v.applyMatrix4(o.matrixWorld));
  }
});
const size = box.getSize(new Vector3());
console.log(basename(file));
console.log(`  tall ${size.y.toFixed(3)}, long ${Math.max(size.x, size.z).toFixed(3)}, wide ${Math.min(size.x, size.z).toFixed(3)}, lowest point ${box.min.y.toFixed(3)}`);
console.log(`  ${meshes} ${meshes === 1 ? 'mesh' : 'meshes'}, ${Math.round(triangles).toLocaleString('en')} triangles`);
console.log(`  clips: ${animations.map((a) => `${a.name} ${a.duration.toFixed(1)} s`).join(', ') || 'none'}`);
