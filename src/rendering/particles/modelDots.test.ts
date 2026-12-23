import { describe, expect, it } from 'vitest';
import { Bone, BoxGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute } from 'three/webgpu';
import { sampleModelDots } from './modelDots';

describe('dots sampled off a model', () => {
  it('lie on its surface, in the space of its root', () => {
    const root = new Group();
    root.position.set(100, 0, 0); // the root's own place is not part of the figure
    const box = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial());
    box.position.set(0, 5, 0);
    box.scale.setScalar(2);
    root.add(box);
    const dots = sampleModelDots(root, 500, 3, undefined, null);
    expect(dots.count).toBe(500);
    for (let i = 0; i < 500; i++) {
      const [x, y, z] = [dots.positions[i * 3]!, dots.positions[i * 3 + 1]! - 5, dots.positions[i * 3 + 2]!];
      // Every dot is on one face of the four-unit box.
      expect(Math.max(Math.abs(x), Math.abs(y), Math.abs(z))).toBeCloseTo(2, 4);
      expect(Math.hypot(dots.normals[i * 3]!, dots.normals[i * 3 + 1]!, dots.normals[i * 3 + 2]!)).toBeCloseTo(1, 4);
    }
    expect(dots.min[1]).toBeCloseTo(3, 4);
    expect(dots.max[1]).toBeCloseTo(7, 4);
  });

  it('follow the pose of a skinned model', () => {
    const g = new BoxGeometry(1, 1, 1);
    const n = g.getAttribute('position').count;
    g.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(n * 4), 4));
    g.setAttribute('skinWeight', new Float32BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)), 4));
    const bone = new Bone();
    const root = new Group();
    const body = new SkinnedMesh(g, new MeshBasicMaterial());
    body.add(bone);
    root.add(body);
    body.bind(new Skeleton([bone]));
    // The one joint lifts three units and turns a quarter round the vertical.
    bone.position.y = 3;
    bone.rotation.y = Math.PI / 2;
    const dots = sampleModelDots(root, 300, 5, undefined, null);
    expect(dots.min[1]).toBeCloseTo(2.5, 2);
    expect(dots.max[1]).toBeCloseTo(3.5, 2);
    for (let i = 0; i < 300; i++) {
      const p = [dots.positions[i * 3]!, dots.positions[i * 3 + 1]! - 3, dots.positions[i * 3 + 2]!];
      expect(Math.max(...p.map(Math.abs))).toBeCloseTo(0.5, 4);
    }
  });

  it('are the same dots for the same seed', () => {
    const make = (seed: number) => {
      const root = new Group();
      root.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial()));
      return [...sampleModelDots(root, 20, seed, undefined, null).positions];
    };
    expect(make(1)).toEqual(make(1));
    expect(make(1)).not.toEqual(make(2));
  });

  it('gives an empty figure for a model with nothing to draw', () => {
    const dots = sampleModelDots(new Group(), 100, 1, undefined, null);
    expect(dots.count).toBe(0);
    expect(dots.min).toEqual([0, 0, 0]);
  });
});
