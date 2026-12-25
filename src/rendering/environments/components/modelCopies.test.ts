import { describe, expect, it } from 'vitest';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3, type InstancedBufferGeometry, type Material } from 'three/webgpu';
import { disposeKinds, modelCopies, modelKinds, packTurn, piecesOf, type CopyPlace } from './modelCopies';

const paint = (name: string): MeshStandardMaterial => Object.assign(new MeshStandardMaterial(), { name });
const box = (w: number, h: number, d: number, x: number, y: number, z: number, material: Material): Mesh => new Mesh(new BoxGeometry(w, h, d).translate(x, y, z), material);
const root = (...meshes: Mesh[]): Group => {
  const g = new Group();
  g.add(...meshes);
  return g;
};
const heights = (g: BufferGeometry): [number, number] => {
  g.computeBoundingBox();
  return [g.boundingBox!.min.y, g.boundingBox!.max.y];
};

describe('taking a model apart', () => {
  it('stands it on its foot and makes it one unit high, wide, or as long as it is', () => {
    const file = root(box(2, 4, 1, 5, 7, -3, paint('bark')));
    const [tall] = modelKinds(file);
    expect(tall!.height).toBeCloseTo(1);
    expect(heights(tall!.parts[0]!.geometry)).toEqual([expect.closeTo(0), expect.closeTo(1)]);
    expect(tall!.radius).toBeCloseTo(Math.hypot(1, 0.5) / 4);
    expect(tall!.triangles).toBe(12);
    expect(modelKinds(file, { unit: 'width' })[0]!.height).toBeCloseTo(2);
    expect(modelKinds(file, { unit: 'metre' })[0]!.height).toBeCloseTo(4);
    expect(heights(modelKinds(file, { origin: 'centre' })[0]!.parts[0]!.geometry)).toEqual([expect.closeTo(-0.5), expect.closeTo(0.5)]);
    expect(heights(modelKinds(file, { origin: 'keep', unit: 'metre' })[0]!.parts[0]!.geometry)).toEqual([expect.closeTo(5), expect.closeTo(9)]);
  });

  it('counts how high and how far out a corner is, whatever the file measures in', () => {
    const shape = modelKinds(root(box(0.02, 0.05, 0.02, 0, 0, 0, paint('leaf'))))[0]!.parts[0]!.geometry.getAttribute('shape');
    for (let i = 0; i < shape.count; i++) {
      expect([0, 1].some((v) => Math.abs(shape.getX(i) - v) < 1e-5)).toBe(true);
      expect(shape.getY(i)).toBeCloseTo(1);
    }
  });

  it('takes only what is asked for, by mesh, material or parent', () => {
    const node = root(box(1, 1, 1, 0, 0, 0, paint('glass')));
    node.name = 'lamp';
    const file = new Group();
    file.add(node, box(3, 3, 3, 0, 0, 0, paint('wall')));
    expect(modelKinds(file)[0]!.parts).toHaveLength(2);
    expect(modelKinds(file, { include: 'GLASS' })[0]!.parts).toHaveLength(1);
    expect(modelKinds(file, { include: '^lamp$' })[0]!.parts[0]!.source.name).toBe('glass');
    expect(() => modelKinds(file, { include: 'roof' })).toThrow(/nothing in the model/);
  });

  it('parts plants that stand in one mesh: every loose frond goes to the foot it comes nearest to', () => {
    const [a, b] = [new BoxGeometry(1, 2, 1).toNonIndexed(), new BoxGeometry(1, 1, 1).translate(10, 0.5, 0).toNonIndexed()];
    const both = new BufferGeometry();
    both.setAttribute('position', new Float32BufferAttribute([...a.getAttribute('position').array, ...b.getAttribute('position').array], 3));
    const file = root(new Mesh(both, paint('fern')));
    const all = Uint32Array.from({ length: both.getAttribute('position').count }, (_, i) => i);
    expect(new Set(piecesOf(Float32Array.from(both.getAttribute('position').array), all)).size).toBe(2);
    const kinds = modelKinds(file, { feet: [[0, 0], [10, 0], [500, 0]], unit: 'metre' });
    expect(kinds.map((k) => k.triangles)).toEqual([12, 12, 0]);
    expect(kinds[0]!.height).toBeCloseTo(2);
    expect(kinds[1]!.height).toBeCloseTo(1);
    expect(kinds[2]!.parts).toHaveLength(0);
    // A file without normals gets them from its triangles.
    const n = kinds[1]!.parts[0]!.geometry.getAttribute('normal');
    for (let i = 0; i < n.count; i++) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1);
  });
});

/** The twin of `turned`, the shader's own: a quaternion whose length is the root of the size. */
function turnedBy(q: Quaternion, v: Vector3): Vector3 {
  const u = new Vector3(q.x, q.y, q.z);
  return v
    .clone()
    .multiplyScalar(q.w * q.w - u.dot(u))
    .addScaledVector(u, 2 * u.dot(v))
    .addScaledVector(u.clone().cross(v), 2 * q.w);
}

describe('standing copies', () => {
  it('packs turn, lean and size into four numbers that do what three.js does', () => {
    const v = new Vector3(0.3, -1.2, 2);
    const lean = [0.4, 1, -0.2] as const;
    for (const place of [{}, { yaw: 1.1 }, { yaw: -2, scale: 3.5 }, { up: lean, scale: 0.2, yaw: 0.7 }] as Partial<CopyPlace>[]) {
      const wanted = v.clone().applyAxisAngle(new Vector3(0, 1, 0), place.yaw ?? 0);
      if (place.up) wanted.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(...place.up).normalize()));
      wanted.multiplyScalar(place.scale ?? 1);
      expect(turnedBy(packTurn({ x: 0, y: 0, z: 0, ...place }), v).distanceTo(wanted)).toBeLessThan(1e-5);
    }
    const any = new Quaternion(0.1, -0.5, 0.2, 0.7).normalize();
    expect(turnedBy(packTurn({ x: 0, y: 0, z: 0, turn: any }), v).distanceTo(v.clone().applyQuaternion(any))).toBeLessThan(1e-5);
  });

  it('draws one mesh for each material, in as many copies as there are places, and lets go of what is its own', () => {
    const [tree] = modelKinds(root(box(1, 1, 1, 0, 0, 0, paint('bark')), box(2, 1, 2, 0, 1, 0, paint('needles'))));
    const places = [{ x: 1, y: 2, z: 3 }, { x: 4, y: 5, z: 6, chance: 0.25, data: [1, 2, 3, 4] as const }];
    const wood = modelCopies([{ kind: tree!, places }, { kind: tree!, places: [] }], { name: 'wood' });
    expect(wood.count).toBe(2);
    expect(wood.triangles).toBe(48);
    expect(wood.object.children).toHaveLength(2);
    const g = (wood.object.children[0] as Mesh).geometry as InstancedBufferGeometry;
    expect(g.instanceCount).toBe(2);
    expect([...g.getAttribute('copyFoot').array].slice(4, 8)).toEqual([4, 5, 6, 0.25]);
    expect([...g.getAttribute('copyData').array].slice(4)).toEqual([1, 2, 3, 4]);
    // The kind's own triangles are shared, and stay until the kind goes.
    let kept = 0;
    for (const p of tree!.parts) p.geometry.addEventListener('dispose', () => kept++);
    wood.dispose();
    expect(kept).toBe(0);
    disposeKinds([tree!]);
    expect(kept).toBe(2);
  });

  it('gives each copy a number that stays its own however many others there are', () => {
    const [stone] = modelKinds(root(box(1, 1, 1, 0, 0, 0, paint('stone'))));
    const at = { x: 7, y: 0, z: -4 };
    const chance = (places: CopyPlace[], i: number): number => ((modelCopies([{ kind: stone!, places }]).object.children[0] as Mesh).geometry.getAttribute('copyFoot').array as Float32Array)[i * 4 + 3]!;
    const own = chance([at], 0);
    expect(own).toBeGreaterThanOrEqual(0);
    expect(own).toBeLessThan(1);
    expect(chance([{ x: 1, y: 1, z: 1 }, at], 1)).toBe(own);
  });

  it('lets a level put, move and count them while it runs', () => {
    const [stone] = modelKinds(root(box(1, 1, 1, 0, 0, 0, paint('stone'))));
    const field = modelCopies([{ kind: stone!, places: [], room: 3 }]);
    const mesh = field.object.children[0] as Mesh;
    const g = mesh.geometry as InstancedBufferGeometry;
    const [stand] = field.stands;
    expect(stand!.room).toBe(3);
    expect(mesh.visible).toBe(false);
    stand!.set(0, { x: 1, y: 0, z: 0 });
    stand!.set(1, { x: 2, y: 0, z: 0, scale: 4 });
    stand!.show(2);
    expect(mesh.visible).toBe(true);
    expect(g.instanceCount).toBe(2);
    stand!.move(1, 0);
    expect(g.getAttribute('copyFoot').array[0]).toBe(2);
    expect(g.getAttribute('copyTurn').array[3]).toBeCloseTo(2);
    stand!.show(99);
    expect(g.instanceCount).toBe(3);
    stand!.show(0);
    expect(mesh.visible).toBe(false);
  });
});
