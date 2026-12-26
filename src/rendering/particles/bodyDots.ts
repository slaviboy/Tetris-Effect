import { BufferAttribute, Vector3, type Mesh, type Node, type Object3D, type SkinnedMesh } from 'three/webgpu';
import { attribute, fract, length, mix, smoothstep, varying, vec2, vec3 } from 'three/tsl';

/**
 * Dots that sit on the surface of a body and move with it: the other look of the setting "Animals and
 * objects" for a level that draws an animated model with a material of its own.
 */

/**
 * Notes for each corner of a mesh where it is while the body stands as its file has it, in the units of
 * `root` (the attribute `rest`): patterns and dots stay on it by that, however it moves.
 */
export function restOf(mesh: Mesh, root: Object3D): Float32Array {
  root.updateWorldMatrix(true, false);
  // Not `updateWorldMatrix`: only this one tells a skinned mesh where it stands itself.
  root.updateMatrixWorld(true);
  const at = mesh.geometry.getAttribute('position');
  const out = new Float32Array(at.count * 3);
  const back = root.matrixWorld.clone().invert();
  const v = new Vector3();
  const skinned = (mesh as SkinnedMesh).isSkinnedMesh ? (mesh as SkinnedMesh) : null;
  skinned?.skeleton.update();
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    skinned?.applyBoneTransform(i, v);
    v.applyMatrix4(mesh.matrixWorld).applyMatrix4(back).toArray(out, i * 3);
  }
  mesh.geometry.setAttribute('rest', new BufferAttribute(out, 3));
  return out;
}

/** 1 inside a dot, 0 between them, for the opacity of a material with an `alphaTest`: `many` dots to a unit of `rest` (see `restOf`). */
export function bodyDots(many: number): Node<'float'> {
  const p = varying(vec3(attribute<'vec3'>('rest', 'vec3')).mul(many));
  const n = varying(vec3(attribute<'vec3'>('normal', 'vec3')).abs());
  // Looked at from the side the surface faces most.
  const flat = vec2(mix(p.x, p.z, smoothstep(0.49, 0.51, n.x)), mix(p.y, p.z, smoothstep(0.7, 0.72, n.y)));
  return smoothstep(0.44, 0.36, length(fract(flat).sub(0.5))) as Node<'float'>;
}
