import { BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, type BufferGeometry, type Mesh, type Object3D } from 'three/webgpu';
import { attribute, cos, sin, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { v3, v4, type F, type V3 } from './air';
import { EYE, FLOOR, SCALE, groundAt } from './place';

/** One of a file's things as a single shape, in its own metres. */
export function shapeOf(root: Object3D, name: string): BufferGeometry {
  root.updateWorldMatrix(true, true);
  const parts: BufferGeometry[] = [];
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || (o.name !== name && o.parent?.name !== name)) return;
    const from = mesh.geometry;
    const own = from.clone();
    // Written small in the file: read as they are meant.
    for (const [key, a] of Object.entries(from.attributes)) {
      const out = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(i, c);
      own.setAttribute(key, new BufferAttribute(out, a.itemSize));
    }
    own.applyMatrix4(mesh.matrixWorld);
    parts.push(own);
  });
  if (parts.length === 0) throw new Error(`the file has no ${name}`);
  const all = parts.length === 1 ? parts[0]! : mergeGeometries(parts);
  if (!all) throw new Error(`the parts of ${name} do not fit together`);
  return all;
}

/** Copies of a shape that stand on the ground: where, turned how, how large, and two numbers of their own. */
export function standing(shape: BufferGeometry, all: readonly { readonly x: number; readonly ahead: number; readonly yaw: number; readonly size: number; readonly chance: number; readonly gold?: number; readonly high?: number }[]): InstancedBufferGeometry {
  const out = new InstancedBufferGeometry();
  for (const [name, a] of Object.entries(shape.attributes)) out.setAttribute(name, a as BufferAttribute);
  out.setIndex(shape.index);
  const [foot, own] = [new Float32Array(all.length * 4), new Float32Array(all.length * 4)];
  all.forEach((q, i) => {
    foot.set([EYE.x + q.x * SCALE, FLOOR + (groundAt(q.x, q.ahead) + (q.high ?? 0)) * SCALE, EYE.z - q.ahead * SCALE, q.yaw], i * 4);
    own.set([q.size, q.chance, q.gold ?? 0, 0], i * 4);
  });
  out.setAttribute('standFoot', new InstancedBufferAttribute(foot, 4));
  out.setAttribute('standOwn', new InstancedBufferAttribute(own, 4));
  out.instanceCount = all.length;
  return out;
}
export const footOf = () => v4(attribute<'vec4'>('standFoot', 'vec4'));
export const ownOf = () => v4(attribute<'vec4'>('standOwn', 'vec4'));
/** Turns a way of the shape as its copy stands. */
export const turnedBy = (v: V3, yaw: F): V3 => v3(vec3(v.x.mul(cos(yaw)).add(v.z.mul(sin(yaw))), v.y, v.z.mul(cos(yaw)).sub(v.x.mul(sin(yaw)))));
