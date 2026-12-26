import { Bone, BufferAttribute, BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, Skeleton, SkinnedMesh, Uint16BufferAttribute } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { restOf } from './bodyDots';

describe('where a body’s corners are at rest', () => {
  it('is in the units of its root, however the root stands in the world', () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(Float32Array.from([1, 0, 0, 0, 2, 0]), 3));
    const mesh = new Mesh(geometry);
    const arm = new Group();
    arm.position.set(0, 1, 0);
    arm.scale.setScalar(0.5);
    arm.add(mesh);
    const root = new Group();
    root.add(arm);
    root.position.set(30, 4, -7);
    root.rotation.y = 1;
    root.scale.setScalar(11);
    const rest = restOf(mesh, root);
    [0.5, 1, 0, 0, 2, 0].forEach((v, i) => expect(rest[i]).toBeCloseTo(v, 5));
    expect(geometry.getAttribute('rest').itemSize).toBe(3);
  });

  it('knows the scale a skinned one was modelled in', () => {
    // As in many files: the skeleton stands in centimetres under a small group, the mesh beside it.
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([0, 150, 0], 3));
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute([0, 0, 0, 0], 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute([1, 0, 0, 0], 4));
    const bone = new Bone();
    const small = new Group();
    small.scale.setScalar(0.01);
    const mesh = new SkinnedMesh(geometry);
    small.add(bone, mesh);
    const root = new Group();
    root.add(small);
    // What a file says of its skin: from its own centimetres straight to the bone's.
    mesh.bind(new Skeleton([bone], [new Matrix4()]), new Matrix4());
    const rest = restOf(mesh, root);
    [0, 1.5, 0].forEach((v, i) => expect(rest[i]).toBeCloseTo(v, 5));
  });

  it('follows the bones of a skinned one', () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, 1, 0], 3));
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute([0, 0, 0, 0, 1, 0, 0, 0], 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0], 4));
    const [low, high] = [new Bone(), new Bone()];
    low.add(high);
    const mesh = new SkinnedMesh(geometry);
    const root = new Group();
    root.add(low, mesh);
    root.updateWorldMatrix(true, true);
    mesh.bind(new Skeleton([low, high]));
    high.position.set(0, 3, 0);
    const rest = restOf(mesh, root);
    [0, 0, 0, 0, 4, 0].forEach((v, i) => expect(rest[i]).toBeCloseTo(v, 5));
  });
});
