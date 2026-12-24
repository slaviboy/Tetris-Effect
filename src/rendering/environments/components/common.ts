import { Color, Vector3, type Node } from 'three/webgpu';
import { mix, uniform } from 'three/tsl';
import { z } from 'zod';
import { environmentUniforms } from '../../shaders/environmentUniforms';

/** "#rrggbb" colour parameter (sRGB in manifests, converted to linear for shaders). */
export const zColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const zVec3 = z.tuple([z.number(), z.number(), z.number()]);

export function linear(hex: string, scale = 1): Vector3 {
  const c = new Color(hex).convertSRGBToLinear();
  return new Vector3(c.r * scale, c.g * scale, c.b * scale);
}

export const colorUniform = (hex: string, scale = 1) => uniform(linear(hex, scale));
export const floatUniform = (v: number) => uniform(v);

/**
 * A world's own distance haze: the colour things fade into, and how quickly (as the terrain's `haze`).
 * `night` (since SDK 1.10) is that colour at night, before the host's night grade. Without it the
 * grade alone darkens the day's colour, and the hills of a pale haze stand grey before a dark sky.
 */
export const zHaze = z.object({ color: zColor, density: z.number().positive().max(0.1), night: zColor.optional() });

/**
 * The colour of a haze in the shaders. It is read as the scene fog's colour is (not through
 * `colorUniform`), so that the same two values give the same picture as the fog did.
 */
export function hazeColor(haze: z.infer<typeof zHaze>): Node<'vec3'> {
  const day = uniform(new Color(haze.color)) as unknown as Node<'vec3'>;
  if (!haze.night) return day;
  return mix(uniform(new Color(haze.night)) as unknown as Node<'vec3'>, day, environmentUniforms.daylight) as unknown as Node<'vec3'>;
}

/** Deterministic pseudo-random sequence for procedural placement (stable layouts per stage). */
export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Particle counts scale with quality: detail level × user density. */
export function scaledCount(base: number, detail: 'low' | 'medium' | 'high' | 'ultra', density: number): number {
  const d = detail === 'low' ? 0.35 : detail === 'medium' ? 0.65 : detail === 'high' ? 1 : 1.4;
  return Math.max(0, Math.round(base * d * density));
}
