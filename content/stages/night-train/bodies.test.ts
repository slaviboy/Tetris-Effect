import { describe, expect, it } from 'vitest';
import { BoxGeometry, Color, Group, Matrix4, Mesh, MeshStandardNodeMaterial, Vector3, type BufferGeometry } from 'three/webgpu';
import { COACH_OUTLINE, coachBody, unitSurfaces } from './bodies';
import { FAR_TRACK, SEA, onDam } from './country';
import { COACH_BODY } from './express';
import { num, type Num } from './maths';
import { unitDots } from './scenery';

const corners = (g: BufferGeometry): Vector3[] => {
  const p = g.getAttribute('position');
  return Array.from({ length: p.count }, (_, i) => new Vector3().fromBufferAttribute(p, i));
};
const triangles = (g: BufferGeometry): [number, number, number][] => {
  const index = g.index!;
  return Array.from({ length: index.count / 3 }, (_, i) => [index.getX(i * 3), index.getX(i * 3 + 1), index.getX(i * 3 + 2)]);
};

/** A house in the middle of nowhere: two walls of one material, a roof of another, under a turned and enlarged parent. */
function house(): Group {
  const root = new Group();
  const inner = new Group();
  inner.applyMatrix4(new Matrix4().makeRotationZ(-Math.PI / 2).multiply(new Matrix4().makeScale(3, 3, 3)));
  const wall = new MeshStandardNodeMaterial();
  wall.color = new Color(1, 0.5, 0);
  const roof = new MeshStandardNodeMaterial();
  roof.transparent = true;
  for (const [y, material] of [[0, wall], [2, roof], [1, wall]] as const) {
    const m = new Mesh(new BoxGeometry(1, 1, 1), material);
    m.position.set(-y, 7, 0);
    inner.add(m);
  }
  root.add(inner);
  root.position.set(50, 0, 0);
  return root;
}

describe('the surface of a model', () => {
  it('has a piece for each material, in the measure of its dots', () => {
    const root = house();
    const dots = unitDots(root, [], 3000, { seed: 1 });
    const pieces = unitSurfaces(root, dots);
    expect(pieces.map((s) => [s.geometry.getAttribute('position').count, s.cut])).toEqual([[48, false], [24, true]]);
    expect(pieces[0]!.color.g).toBeCloseTo(0.5);
    const all = pieces.flatMap((s) => corners(s.geometry));
    const [low, high] = [Math.min(...all.map((v) => v.y)), Math.max(...all.map((v) => v.y))];
    // Three cubes on top of each other: one unit tall in all, a third of one wide, its foot at 0.
    expect(low).toBeCloseTo(0, 1);
    expect(high).toBeCloseTo(1, 1);
    for (const v of all) expect(Math.max(Math.abs(v.x), Math.abs(v.z))).toBeCloseTo(1 / 6, 1);
    // The dots lie on it.
    for (let i = 0; i < dots.count; i++) {
      const [x, y, z] = [dots.first[i * 3]!, dots.first[i * 3 + 1]!, dots.first[i * 3 + 2]!];
      expect(y).toBeGreaterThan(low - 1e-3);
      expect(y).toBeLessThan(high + 1e-3);
      expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(1 / 6 + 0.01);
    }
    expect(unitSurfaces(root, dots, 'no such mesh')).toEqual([]);
  });

  it('looks outwards after every turn of its parents', () => {
    const root = house();
    for (const { geometry } of unitSurfaces(root, unitDots(root, [], 500, { seed: 1 }))) {
      const [p, n] = [corners(geometry), geometry.getAttribute('normal')];
      for (const t of triangles(geometry)) {
        const face = p[t[1]]!.clone().sub(p[t[0]]!).cross(p[t[2]]!.clone().sub(p[t[0]]!)).normalize();
        const normal = new Vector3().fromBufferAttribute(n, t[0]);
        expect(normal.length()).toBeCloseTo(1, 5);
        expect(face.dot(normal)).toBeGreaterThan(0.99);
      }
    }
  });
});

describe('the dark of a coach', () => {
  const g = coachBody(COACH_BODY);

  it('is as long as its windows need, on wheels, with a round roof', () => {
    const p = corners(g);
    expect(Math.min(...p.map((v) => v.x))).toBe(0);
    expect(Math.max(...p.map((v) => v.x))).toBeCloseTo(COACH_BODY);
    expect(Math.min(...p.map((v) => v.y))).toBe(0);
    // Under the line of frost along its roof, and inside the windows on its wall.
    expect(Math.max(...p.map((v) => v.y))).toBeLessThan(4.25);
    expect(Math.max(...p.map((v) => Math.abs(v.z)))).toBeLessThan(1.5);
    const roof = COACH_OUTLINE.map(([, y]) => y);
    for (let i = 1; i < roof.length; i++) expect(Math.sign(roof[i]! - roof[i - 1]!)).toBe(i <= 4 ? 1 : -1);
  });

  it('looks outwards everywhere', () => {
    const [p, n] = [corners(g), g.getAttribute('normal')];
    p.forEach((v, i) => {
      const normal = new Vector3().fromBufferAttribute(n, i);
      expect(normal.length()).toBeCloseTo(1, 5);
      const out = new Vector3(v.x - COACH_BODY / 2, v.y - 2, v.z);
      if (Math.abs(normal.x) < 0.5 && v.y > 1) expect(out.setX(0).dot(normal)).toBeGreaterThan(0);
      if (Math.abs(normal.x) > 0.5) expect(out.x * normal.x).toBeGreaterThan(0);
    });
    expect(triangles(g).every((t) => t.every((c) => c < p.length))).toBe(true);
  });
});

describe('the dam across the bay', () => {
  it('lies under the far track, over the water, and nowhere else', () => {
    const at = FAR_TRACK.away[5];
    expect(FAR_TRACK.bed[5]).toBeGreaterThan(SEA + 1);
    const dam = (a: number): number => (onDam(num(a)) as Num).value;
    expect([dam(at), dam(at + 4)]).toEqual([1, 1]);
    for (const off of [-9, 9, 40, -40]) expect(dam(at + off)).toBe(0);
  });
});
