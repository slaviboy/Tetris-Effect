import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat } from 'three/webgpu';
import { texture, vec2 } from 'three/tsl';
import type { Terraces } from './terraces';
import { as, type F, type V3 } from './valley';

/**
 * The height of the hillside as a small picture, for what has to know in the shader how far it hangs
 * over the ground: a large soft dot that is cut by a bank shows the bank's edge as a straight line in
 * the mist, so the mist thins out to nothing where it touches the land.
 */
export const GROUND_MAP = { west: -252, east: 252, far: -300, near: 24, columns: 252, rows: 162 } as const;

/** Smooth height of the hillside in the middle of every cell of the map, row by row from far to near. */
export function sampleGround(land: Terraces): Float32Array {
  const { west, east, far, near, columns, rows } = GROUND_MAP;
  const out = new Float32Array(columns * rows);
  for (let j = 0; j < rows; j++) {
    const z = far + ((j + 0.5) / rows) * (near - far);
    for (let i = 0; i < columns; i++) out[j * columns + i] = land.smooth(west + ((i + 0.5) / columns) * (east - west), z);
  }
  return out;
}

/** What the shader reads from the map at a place: straight between the four cells round it. */
export function groundAt(map: Float32Array, x: number, z: number): number {
  const { west, east, far, near, columns, rows } = GROUND_MAP;
  const u = Math.min(columns - 1, Math.max(0, ((x - west) / (east - west)) * columns - 0.5));
  const v = Math.min(rows - 1, Math.max(0, ((z - far) / (near - far)) * rows - 0.5));
  const i = Math.min(columns - 2, Math.floor(u));
  const j = Math.min(rows - 2, Math.floor(v));
  const at = (a: number, b: number): number => map[(j + b) * columns + i + a] as number;
  const fu = u - i;
  const fv = v - j;
  return (at(0, 0) * (1 - fu) + at(1, 0) * fu) * (1 - fv) + (at(0, 1) * (1 - fu) + at(1, 1) * fu) * fv;
}

/** The map for the shaders. */
export function groundMap(land: Terraces): { height(at: V3): F; dispose(): void } {
  const { west, east, far, near, columns, rows } = GROUND_MAP;
  const heights = sampleGround(land);
  const half = new Uint16Array(heights.length);
  for (let i = 0; i < heights.length; i++) half[i] = DataUtils.toHalfFloat(heights[i] as number);
  const map = new DataTexture(half, columns, rows, RedFormat, HalfFloatType);
  map.minFilter = LinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return {
    height: (at) => as<F>(texture(map, vec2(at.x.sub(west).div(east - west), at.z.sub(far).div(near - far))).x),
    dispose: () => map.dispose(),
  };
}
