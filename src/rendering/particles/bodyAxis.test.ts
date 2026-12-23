import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three/webgpu';
import { seeded } from '../environments/components/common';
import { alongBody } from './bodyAxis';
import { sampleModel } from './meshSampler';

/** A body six long (along z) and a head of its own at one end of it. */
function animal(): { root: Group; body: Mesh; head: Mesh } {
  const root = new Group();
  const body = new Mesh(new BoxGeometry(1, 1, 6), new MeshBasicMaterial());
  const head = new Mesh(new BoxGeometry(0.8, 0.8, 0.8), new MeshBasicMaterial());
  head.position.set(0, 0.4, 3.4);
  root.add(body, head);
  root.updateMatrixWorld(true);
  return { root, body, head };
}

describe('places along a body', () => {
  it('run from 0 at the front to 1 at the back, one array per set', () => {
    const { root, head } = animal();
    const sets = sampleModel(root, 1200, seeded(3), null);
    const along = alongBody(root, sets, new Vector3(0, 0, 1));
    expect(along.map((a) => a.length)).toEqual(sets.map((s) => s.count));
    const ofHead = along[sets.findIndex((s) => s.mesh === head)]!;
    expect(Math.max(...ofHead)).toBeLessThan(0.16);
    sets.forEach((set, k) => {
      for (let i = 0; i < set.count; i++) {
        const z = (set.position[i * 3 + 2] as number) + (set.mesh === head ? 3.4 : 0);
        // The body reaches from 3.8 to -3.
        expect(along[k]![i]).toBeCloseTo(Math.min(1, Math.max(0, (3.8 - z) / 6.8)), 1);
      }
    });
  });

  it('turn round with the heading, and take the longer side when there is none', () => {
    const { root } = animal();
    const sets = sampleModel(root, 600, seeded(4), null);
    const forward = alongBody(root, sets, new Vector3(0, 0, 1))[0]!;
    const back = alongBody(root, sets, new Vector3(0, 0, -1))[0]!;
    for (let i = 0; i < 100; i++) expect(forward[i]! + back[i]!).toBeCloseTo(1, 1);
    const guessed = alongBody(root, sets)[0]!;
    for (let i = 0; i < 100; i++) expect(guessed[i]).toBeCloseTo(forward[i]!, 5);
  });

  it('do not let one stray point shorten the scale', () => {
    const { root, body } = animal();
    const sets = sampleModel(root, 800, seeded(5), null);
    const plain = alongBody(root, sets, new Vector3(0, 0, 1));
    const k = sets.findIndex((s) => s.mesh === body);
    // A whisker far ahead of everything.
    sets[k]!.position[2] = 40;
    const again = alongBody(root, sets, new Vector3(0, 0, 1));
    expect(again[k]![0]).toBe(0);
    for (let i = 1; i < 200; i++) expect(again[k]![i]).toBeCloseTo(plain[k]![i]!, 1);
  });
});
