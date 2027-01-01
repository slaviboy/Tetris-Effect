import { abs, clamp, dot, float, fract, max, min, mix, sin, smoothstep, step, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** What the block surfaces share: their inputs and outputs, and the measures of a block's faces. */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;

export interface SurfaceInputs {
  /** Position in the block's own geometry space (about ±0.47). */
  readonly p: V3;
  /** Coordinates on the face this point belongs to, whatever the shape of the block (`faceUV` for a cube). */
  readonly faceAt: V2;
  /** Distance from the border of that face (`borderDistance` for a cube). */
  readonly border: F;
  /** The size of a pixel on the block: lines thinner than that dim instead of breaking up (`fineLine`). */
  readonly pixel: F;
  /** Position in the well: it runs on from block to block, for patterns that do as well. */
  readonly at: V3;
  /** Stable per-cell offset (different blocks get different patterns). */
  readonly seed: V3;
  /**
   * Per-cell key that is constant across the whole block. `seed` rounds half-unit cell centres, so
   * it can flip between neighbouring values from pixel to pixel; hashes of fine detail use this.
   */
  readonly cell: V3;
  /** Piece colour (linear). */
  readonly base: V3;
  /** View alignment (1 facing the camera). */
  readonly ndv: F;
  /** Bevel edge mask (1 on edges). */
  readonly edge: F;
  readonly time: F;
  /** Music energy for living details (0..1, already scaled by reactivity). */
  readonly music: F;
  /**
   * How full of light the block is: 1 while it falls and at the moment it locks, draining away
   * over the next seconds; a landing nearby lifts it for a moment, above 1 for the piece itself
   * (brighter than full). Surfaces that hold light use it; the others ignore it.
   */
  readonly lit: F;
}

export interface SurfaceOutputs {
  readonly albedo: V3;
  readonly emissive: V3;
  readonly roughness: F | null;
  /** Clear coat per point (0..1), for surfaces that are glossy only in places; absent = the preset's value everywhere. */
  readonly clearcoat?: F;
  /** Strength of the mirror reflection per point (0..1); absent = full everywhere. */
  readonly specular?: F;
}

export const cast = <T>(n: unknown): T => n as T;
/** Half a block, a little less than half a cell. */
export const HALF = 0.47;
export const LUMA = vec3(0.2126, 0.7152, 0.0722);

/** Coordinates on the block face this point belongs to (the axis of its largest component). */
export function faceUV(p: V3): V2 {
  const a = abs(p);
  const onZ = step(max(a.x, a.y), a.z);
  const onY = step(max(a.x, a.z), a.y).mul(onZ.oneMinus());
  return cast<V2>(mix(mix(p.yz, p.xz, onY), p.xy, onZ));
}

/** Distance from the face border (0 on the block's edges, HALF at a face centre). */
export function borderDistance(p: V3): F {
  const a = abs(p);
  const m1 = max(a.x, max(a.y, a.z));
  const mn = min(a.x, min(a.y, a.z));
  return cast<F>(float(HALF).sub(a.x.add(a.y).add(a.z).sub(m1).sub(mn)));
}

/**
 * A line of half width `w` at distance `dist`, filtered to the pixel footprint `px`: thinner than
 * a pixel, it dims instead of breaking up, so fine engraving softens to a sheen at a distance.
 */
export function fineLine(dist: F, w: number, px: F): F {
  const hw = max(px.mul(0.5), float(w));
  return cast<F>(smoothstep(hw.add(px.mul(0.5)), hw.sub(px.mul(0.5)), dist).mul(float(w).div(hw)));
}

/** A number between 0 and 1 out of three others, the same every time. */
export function hash(v: V3): F {
  return cast<F>(fract(sin(dot(v, vec3(12.9898, 78.233, 37.719))).mul(43758.5453)));
}

/**
 * A colour heated, not washed out: its hue moves towards its brighter neighbour (blue to cyan, red
 * to orange, green to lime), with only a little white in it. The colour of a block's light where it
 * is strongest.
 */
export function heated(base: V3): V3 {
  const mx = max(base.x, max(base.y, base.z));
  const mn = min(base.x, min(base.y, base.z));
  const mid = base.x.add(base.y).add(base.z).sub(mx).sub(mn);
  const share = clamp(base.sub(mn).div(max(mid.sub(mn), 0.001)), 0, 1);
  return cast<V3>(base.add(vec3(mx, mx, mx).sub(base).mul(share.mul(0.5).add(0.14))));
}
