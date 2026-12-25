import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, type Material, type Vector3 } from 'three/webgpu';
import { EYE } from './place';

/** Reins and traces: thin straps between points that move, turned towards the viewer. */
export interface Straps {
  readonly mesh: Mesh;
  /** Begins the straps of a frame. */
  begin(): void;
  /** A strap from `a` to `b` that hangs down by `sag` metres in its middle. */
  span(a: Vector3, b: Vector3, sag: number): void;
  end(): void;
}

/** Pieces of one strap. */
const PIECES = 7;

export function strapsOf(most: number, wide: number, material: Material): Straps {
  const position = new Float32Array(most * (PIECES + 1) * 2 * 3);
  const index: number[] = [];
  for (let s = 0; s < most; s++)
    for (let i = 0; i < PIECES; i++) {
      const o = (s * (PIECES + 1) + i) * 2;
      index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
  const geometry = new BufferGeometry();
  const at = new BufferAttribute(position, 3);
  at.setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', at);
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(position.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setIndex(index);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.name = 'straps';
  let count = 0;
  return {
    mesh,
    begin() {
      count = 0;
    },
    span(a, b, sag) {
      if (count >= most) return;
      const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
      for (let i = 0; i <= PIECES; i++) {
        const t = i / PIECES;
        const [x, y, z] = [a.x + dx * t, a.y + dy * t - sag * 4 * t * (1 - t), a.z + dz * t];
        const [ex, ey, ez] = [EYE.x - x, EYE.y - y, EYE.z - z];
        // Across the strap and across the line of sight; never thinner than a pixel.
        const slope = dy - sag * 4 * (1 - 2 * t);
        const [cx, cy, cz] = [slope * ez - dz * ey, dz * ex - dx * ez, dx * ey - slope * ex];
        const half = (Math.max(wide, Math.hypot(ex, ey, ez) / 1500) / 2) / Math.max(1e-6, Math.hypot(cx, cy, cz));
        const o = (count * (PIECES + 1) + i) * 6;
        position.set([x + cx * half, y + cy * half, z + cz * half, x - cx * half, y - cy * half, z - cz * half], o);
      }
      count++;
    },
    end() {
      geometry.setDrawRange(0, count * PIECES * 6);
      at.needsUpdate = true;
    },
  };
}
