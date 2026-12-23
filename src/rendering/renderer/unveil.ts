import type { Object3D } from 'three/webgpu';

/**
 * Makes everything under `root` count as visible, however it is hidden: by `visible`, by culling, or
 * by a layer mask of 0 (which hides an object and not what hangs under it, as the bodies under a
 * creature's dots are). For compiling shaders ahead: what a renderer skips would compile in the
 * middle of a game. Returns the function that puts everything back as it was.
 */
export function unveil(root: Object3D): () => void {
  const hidden: Object3D[] = [];
  const culled: Object3D[] = [];
  const masked: Object3D[] = [];
  root.traverse((o) => {
    if (!o.visible) {
      o.visible = true;
      hidden.push(o);
    }
    if (o.frustumCulled) {
      o.frustumCulled = false;
      culled.push(o);
    }
    if (o.layers.mask === 0) {
      o.layers.mask = 1;
      masked.push(o);
    }
  });
  return () => {
    for (const o of hidden) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
    for (const o of masked) o.layers.mask = 0;
  };
}
