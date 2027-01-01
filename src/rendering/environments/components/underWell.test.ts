import { describe, expect, it } from 'vitest';
import { Mesh, MeshBasicNodeMaterial, PlaneGeometry, type BufferGeometry, type NodeMaterial } from 'three/webgpu';
import { BEFORE_WELL, partBeforeWell, underWell } from './underWell';

const EYE = [0, 1.5, 31] as const;
/** Level ground a metre over the floor of the well, in squares of one unit. */
const ground = (): BufferGeometry => new PlaneGeometry(80, 80, 80, 80).rotateX(-Math.PI / 2).translate(0, -9, 0);

const corners = (shape: BufferGeometry, part: readonly number[]): readonly { x: number; z: number }[] => {
  const at = shape.getAttribute('position');
  return part.map((i) => ({ x: at.getX(i), z: at.getZ(i) }));
};

describe('ground before the well', () => {
  it('is everything that could hide the widest well, and nothing far beside or behind it', () => {
    const shape = ground();
    const { before, rest } = partBeforeWell(shape, EYE);
    expect(before.length + rest.length).toBe(shape.getIndex()!.count);
    expect(before.length % 3).toBe(0);

    // Between the viewer and any point of a well seven units to each side, as deep as its blocks.
    const triangles = (part: readonly number[]): string[] => Array.from({ length: part.length / 3 }, (_, k) => part.slice(k * 3, k * 3 + 3).join());
    const free = new Set(triangles(before));
    const hides = triangles(rest).filter((t) =>
      corners(shape, t.split(',').map(Number)).some(({ x, z }) => z > -1 && z < EYE[2] && Math.abs(x) <= (7 / EYE[2]) * (EYE[2] - z)));
    expect(hides).toEqual([]);
    expect(free.size).toBe(before.length / 3);

    for (const { x, z } of corners(shape, before)) {
      expect(z).toBeGreaterThan(BEFORE_WELL.back - 1.01);
      expect(Math.abs(x)).toBeLessThan(11);
    }
  });

  it('comes farthest first, as nothing else says which of it is nearer', () => {
    const shape = ground();
    const { before } = partBeforeWell(shape, EYE);
    const far = Array.from({ length: before.length / 3 }, (_, k) => corners(shape, before.slice(k * 3, k * 3 + 3)).reduce((sum, p) => sum + Math.hypot(p.x, p.z - EYE[2]), 0));
    expect(far).toEqual([...far].sort((a, b) => b - a));
    // The same for a shape whose corners are not shared.
    expect(partBeforeWell(shape.toNonIndexed(), EYE).before.length).toBe(before.length);
  });

  it('is drawn with a copy of the material that hides nothing, and the rest as it was', () => {
    const material = new MeshBasicNodeMaterial();
    material.userData.ownNight = true;
    const shape = ground();
    const mesh = new Mesh<BufferGeometry, NodeMaterial>(shape, material);
    const foot = underWell(mesh, EYE);
    const [usual, behind] = mesh.material as unknown as readonly NodeMaterial[];
    expect(usual).toBe(material);
    expect(material.depthWrite).toBe(true);
    expect(material.vertexNode).toBeNull();
    expect(behind!.depthWrite).toBe(false);
    expect(behind!.transparent).toBe(true);
    expect(behind!.vertexNode).not.toBeNull();
    expect(behind!.userData).toEqual({ ownNight: true });

    const { before, rest } = partBeforeWell(shape, EYE);
    expect(mesh.geometry.groups).toEqual([
      { start: 0, count: rest.length, materialIndex: 0 },
      { start: rest.length, count: before.length, materialIndex: 1 },
    ]);
    expect([...mesh.geometry.getIndex()!.array]).toEqual([...rest, ...before]);
    // A model's own shape is shared with whoever loads it next: it stays as it is.
    expect(shape.groups).toEqual([]);
    expect(mesh.geometry.getAttribute('position')).toBe(shape.getAttribute('position'));
    foot.dispose();
  });
});
