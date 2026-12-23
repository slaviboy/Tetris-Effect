import { Vector3, type Object3D } from 'three/webgpu';
import type { SurfaceSampleSet } from './meshSampler';
import { poseSamples } from './modelDots';

/**
 * Where along the body every sample sits (since SDK 1.10): 0 at the front, 1 at the back, measured
 * along `forward` (in `root`'s space) in the pose the model is in, for light that runs from a
 * creature's head to its tail. The outermost hundredth at either end does not count: one stray
 * whisker would otherwise shorten the scale for the whole body. One array per set.
 *
 * Without a `forward` the longer horizontal side of the body is taken (its front is then a guess).
 */
export function alongBody(root: Object3D, sets: readonly SurfaceSampleSet[], forward?: Vector3 | null): Float32Array[] {
  const posed = poseSamples(root, sets);
  const axis = new Vector3();
  if (forward && forward.lengthSq() > 1e-12) axis.copy(forward).normalize();
  else axis.set(posed.max[0] - posed.min[0] > posed.max[2] - posed.min[2] ? 1 : 0, 0, posed.max[0] - posed.min[0] > posed.max[2] - posed.min[2] ? 0 : 1);
  const reach = new Float32Array(posed.count);
  for (let i = 0; i < posed.count; i++) reach[i] = (posed.positions[i * 3] as number) * axis.x + (posed.positions[i * 3 + 1] as number) * axis.y + (posed.positions[i * 3 + 2] as number) * axis.z;
  const sorted = reach.slice().sort();
  const at = (share: number): number => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(share * (sorted.length - 1))))] ?? 0;
  const front = at(0.99);
  const span = Math.max(1e-9, front - at(0.01));
  let from = 0;
  return sets.map((s) => {
    const out = new Float32Array(s.count);
    for (let i = 0; i < s.count; i++) out[i] = Math.min(1, Math.max(0, (front - (reach[from + i] as number)) / span));
    from += s.count;
    return out;
  });
}
