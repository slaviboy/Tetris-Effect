import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three/webgpu';
import type { EnvironmentContext } from '../../../sdk/types';
import { FAR_TREES, TREES, treeKinds, wood, type TreePlace } from './trees';

/** A pack as mountain-firs.glb is one: a tree on each of its feet, the near ones of more triangles. */
function pack(): Group {
  const scene = new Group();
  for (const x of [0, 6, 12, 18, 22, 27, 31, 33, 35]) {
    scene.add(new Mesh(new BoxGeometry(1, 3, 1, 3, 3, 3).translate(x, 1.5, -10), new MeshStandardMaterial()), new Mesh(new BoxGeometry(1, 3, 1).translate(x, 1.5, -20), new MeshStandardMaterial()));
  }
  return scene;
}

async function trees() {
  const held: string[] = [];
  const ctx = {
    assets: {
      url: () => null,
      loadGLTF: (src: string) => (held.push(src), Promise.resolve({ scene: pack() })),
      release: (src: string) => held.splice(held.indexOf(src), 1),
    },
  } as unknown as EnvironmentContext;
  return { kinds: await treeKinds(ctx, ['fir-tall', 'fir-young', 'larch']), held };
}

describe('real trees', () => {
  it('come as a near model, a lighter one and a picture; some as a picture only', async () => {
    const { kinds, held } = await trees();
    expect(kinds.near.map((k) => k.triangles)).toEqual([108, 108, 0]);
    expect(kinds.mid.map((k) => k.triangles)).toEqual([12, 12, 0]);
    expect(kinds.far.map((k) => k.triangles)).toEqual([2, 2, 2]);
    expect(kinds.heights).toEqual([TREES['fir-tall'].height, TREES['fir-young'].height, FAR_TREES.larch.height]);
    // Each picture shows its own cell and stands on the ground.
    const cells = kinds.far.map((k) => k.parts[0]!.geometry.getAttribute('uv').getX(0) * 8);
    expect(cells.map(Math.floor)).toEqual([TREES['fir-tall'].card, TREES['fir-young'].card, FAR_TREES.larch.card]);
    expect(kinds.far[0]!.parts[0]!.geometry.getAttribute('position').getY(0)).toBe(0);
    kinds.dispose();
    expect(held).toHaveLength(0);
  });

  it('stand by their distance: models near by, pictures from where they are small', async () => {
    const { kinds } = await trees();
    const at = (far: number, kind: number): TreePlace => ({ x: 0, y: 0, z: 5 - far, kind, scale: 9 });
    const w = wood(kinds, [at(300, 0), at(20, 0), at(100, 1), at(30, 2)], { from: [0, 5], near: 60, mid: 170, name: 'slope' });
    expect(w.count).toBe(4);
    // One near fir, one lighter one, the far fir and the larch, which has no model, as pictures.
    expect(w.triangles).toBe(108 + 12 + 2 + 2);
    w.setPresence(0.4);
    w.dispose();
    kinds.dispose();
  });
});
