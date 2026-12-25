import { describe, expect, it } from 'vitest';
import { Matrix4, Vector3, type InstancedMesh } from 'three/webgpu';
import { createGroundShadows, groundNormal } from './groundShadow';

const slope = { height: (x: number) => x * 0.5 };

describe('shadows on the ground', () => {
  it('lean over as a body walks on, and at once where it stands somewhere else', () => {
    const bend = { height: (x: number) => (x > 0 ? x : 0) };
    const shadows = createGroundShadows(bend, [{ width: 1, length: 1 }], { strength: 0.5, size: 1 });
    const mesh = shadows.object as InstancedMesh;
    const lean = (): number => {
      const m = new Matrix4();
      mesh.getMatrixAt(0, m);
      return new Vector3(0, 1, 0).transformDirection(m).x;
    };
    shadows.place(0, -2, 0, 0, 0, 1);
    expect(lean()).toBeCloseTo(0);
    shadows.place(0, 1, 1, 0, 0, 1);
    expect(lean()).toBeLessThan(-0.02);
    expect(lean()).toBeGreaterThan(-0.3);
    shadows.place(0, 200, 200, 0, 0, 1);
    expect(lean()).toBeCloseTo(-Math.SQRT1_2);
    shadows.dispose();
  });

  it('lie on the slope they fall on', () => {
    const n = groundNormal(slope, 3, 3, 1, new Vector3());
    expect(n.x).toBeCloseTo(-0.5 / Math.hypot(1, 0.5));
    expect(n.z).toBeCloseTo(0);
    expect(n.length()).toBeCloseTo(1);
    // A body that has no size at all still finds the ground.
    expect(groundNormal(slope, 0, 0, 0, new Vector3()).y).toBeGreaterThan(0.8);
  });

  it('are as large as the body, pale with it, and are gone once it is in the air', () => {
    const shadows = createGroundShadows(slope, [{ width: 2, length: 6 }, { width: 1, length: 1 }], { strength: 0.5, size: 1 });
    const mesh = shadows.object as InstancedMesh;
    const level = (i: number): number => mesh.geometry.getAttribute('shadowLevel').getX(i);
    const size = (i: number): Vector3 => {
      const m = new Matrix4();
      mesh.getMatrixAt(i, m);
      return new Vector3().setFromMatrixScale(m);
    };
    shadows.place(0, 4, 2, 0, 0.3, 1);
    expect(level(0)).toBe(1);
    expect(size(0).x).toBeCloseTo(2);
    expect(size(0).z).toBeCloseTo(6);
    shadows.place(0, 4, 2, 0, 0.3, 0.4);
    expect(level(0)).toBeCloseTo(0.4);
    shadows.place(0, 4, 2, 0, 0.3, 1, 2);
    expect(level(0)).toBeGreaterThan(0);
    expect(level(0)).toBeLessThan(1);
    shadows.place(0, 4, 2, 0, 0.3, 1, 20);
    expect(level(0)).toBe(0);
    expect(size(0).x).toBeCloseTo(0);
    // One that grows takes its shadow with it.
    shadows.place(0, 4, 2, 0, 0.3, 1, 0, 1.5);
    expect(size(0).x).toBeCloseTo(3);
    expect(size(0).z).toBeCloseTo(9);
    // One that is not among them is nobody's.
    expect(() => shadows.place(7, 0, 0, 0, 0, 1)).not.toThrow();
    shadows.dispose();
  });
});
