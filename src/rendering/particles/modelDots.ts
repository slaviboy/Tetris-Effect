import { Matrix4, SkinnedMesh, Vector3, type Mesh, type Object3D } from 'three/webgpu';
import { seeded } from '../environments/components/common';
import { canvasTexelReader, sampleModel, type SurfaceSampleSet, type TexelReader } from './meshSampler';

/** Dots on a model's surface as it stands, in the space of its root. */
export interface ModelDots {
  readonly count: number;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  /** Linear RGB of the surface at each dot. */
  readonly colors: Float32Array;
  /** Extent of the dots, to scale and place them by. */
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
}

/**
 * Samples `count` dots off the real surface of a loaded model, in the pose it is in (since SDK
 * 1.10), for a cloud that a world animates itself (`dotCloud`): a constellation's figure, a swarm
 * whose thousands of butterflies are one scanned insect. An animated creature belongs to the
 * `model` layer, whose dots follow its skeleton.
 *
 * Positions are in `root`'s own space, metres as the model has them; pose the model first (an
 * `AnimationMixer` at the wanted time) for anything but its rest pose.
 */
export function sampleModelDots(root: Object3D, count: number, seed = 1, include?: (mesh: Mesh) => boolean, readTexels: TexelReader | null = canvasTexelReader): ModelDots {
  const sets = sampleModel(root, count, seeded(seed), readTexels, include);
  return poseSamples(root, sets);
}

/** The samples of a model where its pose puts them, in `root`'s space. */
export function poseSamples(root: Object3D, sets: readonly SurfaceSampleSet[]): ModelDots {
  root.updateWorldMatrix(true, true);
  const n = sets.reduce((sum, s) => sum + s.count, 0);
  const positions = new Float32Array(n * 3);
  const normals = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  const min = [Infinity, Infinity, Infinity] as [number, number, number];
  const max = [-Infinity, -Infinity, -Infinity] as [number, number, number];
  const toRoot = root.matrixWorld.clone().invert();
  const joint = new Matrix4();
  const blend = new Matrix4();
  const place = new Matrix4();
  const p = new Vector3();
  const q = new Vector3();
  let at = 0;
  for (const set of sets) {
    const mesh = set.mesh;
    const toRootFromMesh = toRoot.clone().multiply(mesh.matrixWorld);
    const skin = mesh instanceof SkinnedMesh && set.skinIndex && set.skinWeight ? mesh : null;
    for (let i = 0; i < set.count; i++) {
      place.copy(toRootFromMesh);
      if (skin) {
        // The usual four-joint blend: bindMatrixInverse · Σ w · (joint · its rest inverse) · bindMatrix.
        blend.elements.fill(0);
        for (let k = 0; k < 4; k++) {
          const w = set.skinWeight![i * 4 + k] as number;
          if (w <= 0) continue;
          const j = set.skinIndex![i * 4 + k] as number;
          joint.multiplyMatrices(skin.skeleton.bones[j]!.matrixWorld, skin.skeleton.boneInverses[j]!);
          for (let e = 0; e < 16; e++) blend.elements[e] = (blend.elements[e] as number) + (joint.elements[e] as number) * w;
        }
        place.multiply(skin.bindMatrixInverse).multiply(blend).multiply(skin.bindMatrix);
      }
      p.fromArray(set.position, i * 3);
      // The normal as the difference of two moved points: right for turns and even scales, which is all a model's pose holds.
      q.fromArray(set.normal, i * 3).multiplyScalar(1e-3).add(p).applyMatrix4(place);
      p.applyMatrix4(place);
      q.sub(p).normalize();
      p.toArray(positions, at * 3);
      q.toArray(normals, at * 3);
      colors.set(set.color.subarray(i * 3, i * 3 + 3), at * 3);
      for (let c = 0; c < 3; c++) {
        const v = positions[at * 3 + c] as number;
        if (v < (min[c] as number)) min[c] = v;
        if (v > (max[c] as number)) max[c] = v;
      }
      at++;
    }
  }
  return { count: n, positions, normals, colors, min: n ? min : [0, 0, 0], max: n ? max : [0, 0, 0] };
}
