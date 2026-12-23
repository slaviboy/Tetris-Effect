/**
 * How far one sees in every direction of the picture: a small map of distances, made from the
 * survey itself. Points of light hide nothing that lies behind them, so whatever moves through the
 * cave asks this map whether rock stands before it, and a bat passes behind a column and comes out
 * on its other side. Pure TypeScript; the shaders read the same map (`seenFrom` in shared.ts).
 */
import { EYE, FAR } from './field';
import type { Scan } from './scan';

export interface Sight {
  readonly width: number;
  readonly height: number;
  /** The picture it covers, as tangents from the eye: to each side, down and up. */
  readonly side: number;
  readonly down: number;
  readonly up: number;
  /** Distance to the rock in each direction, row by row from the bottom left. */
  readonly far: Float32Array;
}

/** How much further than the rock the map knows a thing may be and still be seen: it was measured at points, not everywhere. */
export const SLACK = 1.2;

/** Neighbouring gaps are closed this often before a direction counts as open. */
const CLOSE = 4;

/**
 * Makes the map from the points of a survey: of all that lie in one square of the picture the
 * nearest counts, so that an edge hides what is behind it to its very outline. A square without a
 * point takes the furthest of its neighbours; what is still empty then is the dark of a gallery.
 */
export function sightOf(scan: Pick<Scan, 'count' | 'place' | 'far'>, picture: { readonly side: number; readonly down: number; readonly up: number }, width = 256, height = 112): Sight {
  const { side, down, up } = picture;
  let far = new Float32Array(width * height);
  for (let i = 0; i < scan.count; i++) {
    const depth = EYE.z - scan.place[i * 3 + 2]!;
    if (depth < 1) continue;
    const h = Math.floor((((scan.place[i * 3]! - EYE.x) / depth + side) / (2 * side)) * width);
    const k = Math.floor((((scan.place[i * 3 + 1]! - EYE.y) / depth + down) / (up + down)) * height);
    if (h < 0 || k < 0 || h >= width || k >= height) continue;
    const at = k * width + h;
    const d = scan.far[i]!;
    if (far[at] === 0 || d < far[at]!) far[at] = d;
  }
  for (let turn = 0; turn < CLOSE; turn++) {
    const next = far.slice();
    let gaps = 0;
    for (let k = 0; k < height; k++) {
      for (let h = 0; h < width; h++) {
        const at = k * width + h;
        if (far[at] !== 0) continue;
        gaps++;
        next[at] = Math.max(h > 0 ? far[at - 1]! : 0, h + 1 < width ? far[at + 1]! : 0, k > 0 ? far[at - width]! : 0, k + 1 < height ? far[at + width]! : 0);
      }
    }
    far = next;
    if (gaps === 0) break;
  }
  for (let at = 0; at < far.length; at++) if (far[at] === 0) far[at] = 2 * FAR;
  return { width, height, side, down, up, far };
}

/** Whether a thing at a place can be seen from the eye. */
export function sees(s: Sight, x: number, y: number, z: number): boolean {
  const depth = Math.max(0.5, EYE.z - z);
  const h = Math.max(0, Math.min(s.width - 1, Math.floor((((x - EYE.x) / depth + s.side) / (2 * s.side)) * s.width)));
  const k = Math.max(0, Math.min(s.height - 1, Math.floor((((y - EYE.y) / depth + s.down) / (s.up + s.down)) * s.height)));
  return Math.hypot(x - EYE.x, y - EYE.y, z - EYE.z) <= s.far[k * s.width + h]! + SLACK;
}
