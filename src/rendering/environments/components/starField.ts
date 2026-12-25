import { Vector3 } from 'three/webgpu';
import { seeded } from './common';

/**
 * Stars as they are (SDK 1.13): a few bright ones and many faint, white, blue and a few of them warm,
 * thicker along the Milky Way. Positions, sizes and colours for a `dotCloud`.
 */

export interface StarFieldOptions {
  readonly seed?: number;
  /** The pole of the Milky Way: degrees to the right of straight ahead and up. The band stands at a right angle to it. */
  readonly pole?: { readonly azimuth: number; readonly up: number };
  /** Share of the stars that stand within so many degrees to each side of straight ahead, where the player looks. */
  readonly ahead?: { readonly degrees: number; readonly share: number };
  /** How far away they are drawn, and about how large a point of the picture is there. */
  readonly far?: number;
}

const RAD = Math.PI / 180;

export function starField(count: number, o: StarFieldOptions = {}): { positions: Float32Array; sizes: Float32Array; colors: Float32Array } {
  const { seed = 23, pole: axis = { azimuth: 128, up: 32 }, ahead = { degrees: 58, share: 0.78 }, far = 1600 } = o;
  const rnd = seeded(seed);
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const dir = new Vector3();
  const at = (azimuth: number, up: number, out: Vector3): Vector3 => out.set(Math.sin(azimuth * RAD) * Math.cos(up * RAD), Math.sin(up * RAD), -Math.cos(azimuth * RAD) * Math.cos(up * RAD));
  const pole = at(axis.azimuth, axis.up, new Vector3()).normalize();
  const px = far / 1410;
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 40; k++) {
      at(rnd() < ahead.share ? (rnd() * 2 - 1) * ahead.degrees : rnd() * 360, Math.asin(rnd() * 0.98 + 0.02) / RAD, dir);
      const off = dir.dot(pole);
      if (rnd() < 0.24 + 0.76 * Math.exp(-((off / 0.17) ** 2))) break;
    }
    dir.multiplyScalar(far).toArray(positions, i * 3);
    const bright = rnd() ** 6;
    const l = 0.15 + 1.75 * bright;
    const warm = rnd();
    const tint: readonly [number, number, number] = warm < 0.16 ? [1, 0.78, 0.56] : warm < 0.55 ? [0.95, 0.96, 1] : [0.68, 0.8, 1];
    colors.set([tint[0] * l, tint[1] * l, tint[2] * l], i * 3);
    sizes[i] = px * (1.45 + 2.9 * bright);
  }
  return { positions, sizes, colors };
}
