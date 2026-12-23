import type { Constellation } from './catalogue';
import { addScaled3, cross3, plateCoordinates, starOnPlate, type Plate, type Vec3 } from './celestial';

/**
 * Setting a beast into its stars, the way the old charts describe them: "the bright star at the
 * heart", "the one at the tip of the tail". The manifest names a few stars and where on the body each
 * belongs; here the body is turned, enlarged and moved as a whole (never stretched, never mirrored)
 * until those places lie as near to their stars as they can, by least squares.
 *
 * Places on the body are shares of its length: forward from its middle (-0.5 the tail, 0.5 the nose)
 * and up from the ground, or to its right for a bird seen from below.
 */

export interface Landmark {
  readonly star: string;
  readonly at: readonly [number, number];
}

/**
 * Which side of the body the viewer sees: facing right or left in profile, or from below or above
 * (a bird on spread wings).
 */
export type BodyView = 'right' | 'left' | 'below' | 'above';

export interface Fit {
  /** World units for one of the body's own units. */
  readonly scale: number;
  /** Place of the body's origin in sky space, and the directions of its forward, up and right. */
  readonly origin: Vec3;
  readonly forward: Vec3;
  readonly up: Vec3;
  readonly side: Vec3;
  /** Mean distance between the landmarks and their stars, in body lengths. */
  readonly miss: number;
}

export function fitBody(plate: Plate, c: Constellation, landmarks: readonly Landmark[], view: BodyView, bodyLength: number): Fit {
  // Seen from the left or from above, one body axis runs the other way across the page. That is a
  // half turn of the body in space, not a mirror image.
  const flipForward = view === 'left' ? -1 : 1;
  const flipSecond = view === 'above' ? -1 : 1;
  const pairs = landmarks.map((l) => {
    const star = c.stars.find((s) => s.name === l.star);
    if (!star) throw new Error(`${c.name} has no star "${l.star}"`);
    const p = plateCoordinates(plate, starOnPlate(plate, star));
    return { qx: l.at[0] * bodyLength * flipForward, qy: l.at[1] * bodyLength * flipSecond, px: p[0], py: p[1], depth: p[2] };
  });
  const n = Math.max(1, pairs.length);
  const mean = (f: (p: (typeof pairs)[number]) => number): number => pairs.reduce((s, p) => s + f(p), 0) / n;
  const mqx = mean((p) => p.qx);
  const mqy = mean((p) => p.qy);
  const mpx = mean((p) => p.px);
  const mpy = mean((p) => p.py);
  // Complex numbers: p = a q + b, a holds the turn and the enlargement.
  let re = 0;
  let im = 0;
  let size = 0;
  for (const p of pairs) {
    const x = p.qx - mqx;
    const y = p.qy - mqy;
    const u = p.px - mpx;
    const v = p.py - mpy;
    re += x * u + y * v;
    im += x * v - y * u;
    size += x * x + y * y;
  }
  const ar = size > 0 ? re / size : plate.radius / bodyLength;
  const ai = size > 0 ? im / size : 0;
  const scale = Math.max(1e-9, Math.hypot(ar, ai));
  const cos = ar / scale;
  const sin = ai / scale;
  const bx = mpx - (ar * mqx - ai * mqy);
  const by = mpy - (ai * mqx + ar * mqy);
  const miss = mean((p) => Math.hypot(ar * p.qx - ai * p.qy + bx - p.px, ai * p.qx + ar * p.qy + by - p.py)) / (scale * bodyLength);

  const across = (x: number, y: number): Vec3 => addScaled3(addScaled3([0, 0, 0], plate.right, x), plate.up, y);
  const forward = across(cos * flipForward, sin * flipForward);
  const second = across(-sin * flipSecond, cos * flipSecond);
  const profile = view === 'right' || view === 'left';
  const up = profile ? second : cross3(second, forward);
  const side = profile ? cross3(forward, second) : second;
  const origin = addScaled3(addScaled3(plate.origin, across(bx, by), 1), plate.out, -mean((p) => p.depth));
  return { scale, origin, forward, up, side, miss };
}

/** A place on the body (its own units: forward, up, right) in sky space. */
export function onBody(fit: Fit, p: Vec3): Vec3 {
  return addScaled3(addScaled3(addScaled3(fit.origin, fit.forward, p[0] * fit.scale), fit.up, p[1] * fit.scale), fit.side, p[2] * fit.scale);
}
