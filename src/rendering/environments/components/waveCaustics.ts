import type { Node } from 'three/webgpu';
import { abs, float, mx_noise_float, sin, vec3 } from 'three/tsl';

/**
 * The light a rippling water surface throws on what lies under it, at the world position `wp`:
 * 0 between the threads of light, about 1 to 2 on them (may dip a little below 0 beside a thread;
 * clamp the product). `scale` sets the size of the pattern (0.17 = wavelengths as written below,
 * larger = finer), `speed` its pace. The terrain's `waves` caustics and the `model` layer's
 * `caustics` both call this, so a reef and the sand around it are lit by the same water.
 */
export function waveCaustics(wp: Node<'vec3'>, time: Node<'float'>, scale: number, speed: number): Node<'float'> {
  // Light focused by a rippling surface. The surface is a sum of travelling waves; refraction
  // moves each ray sideways in proportion to the surface's slope, so the light reaching the
  // ground is thinned or gathered by how much that map stretches area: 1 / |det(I + H)|, with
  // H the surface's second derivatives (scaled by the depth). Where the determinant passes
  // through zero the light piles up into the bright curved threads of a real caustic. Two
  // such sheets at different sizes are laid over each other, as wind ripples ride on swell.
  const ct = time.mul(speed);
  // No swell is a perfect train of straight crests: the ground coordinates are bent a little by
  // slow noise first, so the threads wander instead of lining up in rows.
  const bend = (scale / 0.17) * 0.05;
  const bent = vec3(
    wp.x.add(mx_noise_float(vec3(wp.x.mul(bend), wp.z.mul(bend), ct.mul(0.13))).mul(5.5)),
    0,
    wp.z.add(mx_noise_float(vec3(wp.z.mul(bend), wp.x.mul(bend), ct.mul(0.11).add(9))).mul(5.5)),
  );
  const sheet = (size: number, shift: number, drift: number): Node<'float'> => {
    const k0 = (2 * Math.PI * (scale / 0.17)) / size;
    // [direction (degrees), wavelength (world units at scale 0.17), curvature amplitude, pace]
    const waves: [number, number, number, number][] = [
      [12, 5.1, 0.36, 1.0],
      [77, 7.3, 0.33, 0.8],
      [141, 3.9, 0.28, 1.3],
      [198, 9.6, 0.27, 0.7],
      [256, 4.6, 0.25, 1.15],
      [318, 12, 0.2, 0.6],
      [44, 6.1, 0.3, 0.9],
      [109, 8.4, 0.26, 0.75],
      [171, 5.6, 0.24, 1.05],
    ];
    let hxx: Node<'float'> = float(0);
    let hzz: Node<'float'> = float(0);
    let hxz: Node<'float'> = float(0);
    for (const [deg, wavelength, amp, pace] of waves) {
      const a = ((deg + shift) * Math.PI) / 180;
      const k = k0 / wavelength;
      const cx = Math.cos(a);
      const cz = Math.sin(a);
      const wave = sin(bent.x.mul(cx * k).add(bent.z.mul(cz * k)).sub(ct.mul(pace * drift * Math.sqrt(k) * 2.2)).add(deg * 0.37)).mul(amp);
      hxx = hxx.sub(wave.mul(cx * cx));
      hzz = hzz.sub(wave.mul(cz * cz));
      hxz = hxz.sub(wave.mul(cx * cz));
    }
    return abs(hxx.add(1).mul(hzz.add(1)).sub(hxz.mul(hxz)));
  };
  const swell = sheet(1, 0, 1);
  const ripple = sheet(0.4, 31, 1.4);
  // Where the map folds (the determinant near zero) the light is a thin bright thread; around
  // it lies a softer pool of gathered light. Between the threads nothing is added (the pool
  // term dips below zero there, which only narrows the pools: the sum is clamped below).
  const thread = (det: Node<'float'>, eps: number): Node<'float'> => float(1).div(det.add(eps)) as Node<'float'>;
  const sharp = thread(swell, 0.07).mul(0.085).sub(0.07).clamp(0, 1.3).add(thread(ripple, 0.09).mul(0.05).sub(0.04).clamp(0, 0.7));
  const pool = thread(swell, 0.4).sub(0.75).mul(0.34).clamp(-0.1, 0.6);
  return sharp.add(pool) as Node<'float'>;
}
