import { ClampToEdgeWrapping, DataTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat } from 'three/webgpu';
import { overLake } from './land';

/** The ground round the lake's near shores as a picture of heights over its surface, so that the water knows how deep it is. */
export const DEPTHS = { x: -260, z: -190, wide: 560, deep: 190, step: 1.5 } as const;

export function depthPicture(): DataTexture {
  const [w, h] = [Math.ceil(DEPTHS.wide / DEPTHS.step), Math.ceil(DEPTHS.deep / DEPTHS.step)];
  const data = new Uint16Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] = DataUtils.toHalfFloat(overLake(DEPTHS.x + (i + 0.5) * DEPTHS.step, DEPTHS.z + (j + 0.5) * DEPTHS.step));
  const t = new DataTexture(data, w, h, RedFormat, HalfFloatType);
  t.magFilter = t.minFilter = LinearFilter;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}
