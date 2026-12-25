import { DataTexture, LinearFilter, RGFormat, UnsignedByteType, Vector3, type BufferGeometry } from 'three/webgpu';
import { MOON, SUN, skyDirection } from './hours';
import { landHeight } from './relief';

/**
 * The shadows of what stands on the sand, worked out once from the real shapes: every triangle is sent
 * down the light onto the ground and leaves its share of shade there. One picture of the ground before
 * the viewer holds them all, the moon's shadows in its first channel and the sun's in its second.
 */

/** The ground the picture covers (x from, z from, width, depth) and its points a unit. */
export const SHADED = { x: -84, z: -112, wide: 190, deep: 108, fine: 4 } as const;

/** A thing that throws shadow: triangles in the world, three numbers a corner. */
export interface Caster {
  readonly geometry: BufferGeometry;
  /** Turns a corner of the geometry into its place in the world. */
  readonly place: (v: Vector3) => Vector3;
}

const [w, h] = [SHADED.wide * SHADED.fine, SHADED.deep * SHADED.fine];

/** The ground's height over the picture, a point a unit: quicker to ask than the land itself. */
function heights(): (x: number, z: number) => number {
  const [nx, nz] = [SHADED.wide + 1, SHADED.deep + 1];
  const known = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) known[j * nx + i] = landHeight(SHADED.x + i, SHADED.z + j);
  return (x, z) => {
    const fx = Math.min(nx - 1.001, Math.max(0, x - SHADED.x));
    const fz = Math.min(nz - 1.001, Math.max(0, z - SHADED.z));
    const [i, j] = [Math.floor(fx), Math.floor(fz)];
    const [a, b] = [fx - i, fz - j];
    const o = j * nx + i;
    return (known[o]! * (1 - a) + known[o + 1]! * a) * (1 - b) + (known[o + nx]! * (1 - a) + known[o + nx + 1]! * a) * b;
  };
}

/** How much of the ground's light things take, point by point, by moonlight and by sunlight (1 and more: all of it). */
export function coverOf(casters: readonly Caster[]): Float32Array[] {
  const { fine } = SHADED;
  const cover = [new Float32Array(w * h), new Float32Array(w * h)];
  if (casters.length === 0) return cover;
  const lights = [skyDirection(...MOON), skyDirection(...SUN)];
  const height = heights();
  const corner = new Vector3();
  for (const { geometry, place } of casters) {
    const pos = geometry.getAttribute('position');
    const index = geometry.getIndex()!;
    const q = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) place(corner.fromBufferAttribute(pos, i)).toArray(q, i * 3);
    for (let t = 0; t + 2 < index.count; t += 3) {
      const [a, b, c] = [index.getX(t) * 3, index.getX(t + 1) * 3, index.getX(t + 2) * 3];
      const ax = q[a]!, ay = q[a + 1]!, az = q[a + 2]!;
      const bx = q[b]! - ax, by = q[b + 1]! - ay, bz = q[b + 2]! - az;
      const cx = q[c]! - ax, cy = q[c + 1]! - ay, cz = q[c + 2]! - az;
      const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
      for (let k = 0; k < 2; k++) {
        const l = lights[k]!;
        // What the triangle takes from the light, spread over the slanting ground, in points of the picture.
        const shade = (Math.abs(nx * l.x + ny * l.y + nz * l.z) / 2 / Math.max(0.05, l.y)) * fine * fine;
        if (shade <= 0) continue;
        const n = Math.min(400, Math.ceil(shade * 1.3));
        const into = cover[k]!;
        for (let i = 0; i < n; i++) {
          // Points strewn evenly over the triangle, always the same.
          let u = (0.5 + i * 0.7548776662) % 1;
          let v = (0.5 + i * 0.5698402909) % 1;
          if (u + v > 1) {
            u = 1 - u;
            v = 1 - v;
          }
          const x = ax + bx * u + cx * v, y = ay + by * u + cy * v, z = az + bz * u + cz * v;
          const down = Math.max(0, y - height(x, z)) / l.y;
          const px = Math.floor((x - l.x * down - SHADED.x) * fine);
          const pz = Math.floor((z - l.z * down - SHADED.z) * fine);
          if (px < 1 || pz < 1 || px >= w - 1 || pz >= h - 1) continue;
          into[pz * w + px]! += shade / n;
        }
      }
    }
  }
  return cover;
}

/** The picture out of what everything together covers. A sun is no point, so the edge of a shadow is soft: small passes along both sides make it so. */
export function shadeMap(covers: readonly (readonly Float32Array[])[]): Uint8Array {
  const soft = [0, 1].map((k) => {
    let now = new Float32Array(w * h);
    for (const c of covers) for (let i = 0; i < now.length; i++) now[i] = Math.min(1, now[i]! + c[k]![i]!);
    for (const reach of [1, w, 1, w]) {
      const next = new Float32Array(now.length);
      for (let i = w; i < now.length - w; i++) next[i] = (now[i - reach]! + now[i]! * 2 + now[i + reach]!) / 4;
      now = next;
    }
    return now;
  });
  const data = new Uint8Array(w * h * 2);
  for (let i = 0; i < w * h; i++) {
    data[i * 2] = Math.round(255 * Math.min(1, soft[0]![i]! * 1.15));
    data[i * 2 + 1] = Math.round(255 * Math.min(1, soft[1]![i]! * 1.15));
  }
  return data;
}

/** An empty picture (nothing throws a shadow yet), to be filled when the things stand. */
export function shadeTexture(): DataTexture {
  const t = new DataTexture(new Uint8Array(w * h * 2), w, h, RGFormat, UnsignedByteType);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}
