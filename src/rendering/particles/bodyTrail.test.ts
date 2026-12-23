import { Bone, BufferAttribute, BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3, type Node } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { describe, expect, it, vi } from 'vitest';
import { seeded } from '../environments/components/common';
import { PosedPoints, TrailHistory, candidatePoints, createBodyTrail, pickEmitters, swingOf } from './bodyTrail';
import type { SurfaceSampleSet } from './meshSampler';

/** A rod of `n` samples along x, 0 to 1, on two bones: the second one starts half way. */
function rod(n: number): { set: SurfaceSampleSet; root: Mesh; bones: Bone[]; mesh: SkinnedMesh } {
  const a = new Bone();
  const b = new Bone();
  b.position.x = 0.5;
  a.add(b);
  const position = new Float32Array(n * 3);
  const skinIndex = new Uint16Array(n * 4);
  const skinWeight = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    position[i * 3] = x;
    skinIndex[i * 4 + 1] = 1;
    const w = Math.min(1, Math.max(0, (x - 0.4) / 0.2));
    skinWeight[i * 4] = 1 - w;
    skinWeight[i * 4 + 1] = w;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position.slice(), 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute(skinIndex.slice(), 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute(skinWeight.slice(), 4));
  const mesh = new SkinnedMesh(g, new MeshBasicMaterial());
  mesh.add(a);
  mesh.updateMatrixWorld(true);
  mesh.bind(new Skeleton([a, b]));
  const holder = new Mesh();
  holder.add(mesh);
  return { set: { mesh, count: n, position, normal: new Float32Array(n * 3), color: new Float32Array(n * 3).fill(1), seed: new Float32Array(n), skinIndex, skinWeight, morph: null }, root: holder, bones: [a, b], mesh };
}

describe('PosedPoints', () => {
  it('poses points exactly as the renderer skins them, wherever the body stands', () => {
    const { set, root, bones, mesh } = rod(9);
    root.position.set(20, 3, -40);
    root.rotation.y = 0.7;
    root.scale.setScalar(2.5);
    bones[1]!.rotation.z = 1.1;
    bones[0]!.rotation.x = 0.3;
    root.updateMatrixWorld(true);
    const points = new PosedPoints([set], candidatePoints([set], 100));
    expect(points.count).toBe(9);
    const out = new Float32Array(27);
    points.write(out);
    mesh.skeleton.update();
    const v = new Vector3();
    for (let i = 0; i < 9; i++) {
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
      expect(new Vector3().fromArray(out, i * 3).distanceTo(v)).toBeLessThan(1e-4);
    }
  });

  it('follows rigid and morphing meshes too', () => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0]), 3));
    const mesh = new Mesh(g, new MeshBasicMaterial());
    mesh.morphTargetInfluences = [0.5];
    mesh.position.set(0, 5, 0);
    mesh.updateMatrixWorld(true);
    const set: SurfaceSampleSet = { mesh, count: 2, position: new Float32Array([0, 0, 0, 1, 0, 0]), normal: new Float32Array(6), color: new Float32Array(6), seed: new Float32Array(2), skinIndex: null, skinWeight: null, morph: { targets: 1, deltas: new Float32Array([0, 0, 0, 0, 4, 0]) } };
    const out = new Float32Array(6);
    new PosedPoints([set], candidatePoints([set], 10)).write(out);
    expect([...out]).toEqual([0, 5, 0, 1, 7, 0]);
  });
});

describe('emitters', () => {
  it('come from what swings most, but not only from there', () => {
    const { set, root, bones } = rod(400);
    const points = candidatePoints([set], 400);
    const swing = swingOf(new PosedPoints([set], points), (cycle) => {
      bones[1]!.rotation.z = Math.sin(cycle * Math.PI * 2) * 0.8;
      root.updateMatrixWorld(true);
    });
    expect(Math.max(...swing)).toBeCloseTo(1, 5);
    expect(swing[10]).toBeLessThan(0.02);
    const chosen = pickEmitters(swing, 60, seeded(3));
    expect(new Set(chosen).size).toBe(60);
    const outer = chosen.filter((i) => i > 200).length;
    expect(outer).toBeGreaterThan(40);
    expect(outer).toBeLessThan(60);
  });

  it('of a body that never moves are its outermost points', () => {
    const { set, root } = rod(101);
    root.updateMatrixWorld(true);
    const swing = swingOf(new PosedPoints([set], candidatePoints([set], 101)), () => undefined);
    expect(swing[0]).toBeCloseTo(1, 1);
    expect(swing[50]).toBeLessThan(0.05);
    expect(swing[100]).toBeCloseTo(1, 1);
  });

  it('are spread over every part of a model', () => {
    const a = rod(300).set;
    const b = rod(100).set;
    const points = candidatePoints([a, b], 40);
    expect(points.filter((p) => p.set === 0)).toHaveLength(30);
    expect(points.filter((p) => p.set === 1)).toHaveLength(10);
  });
});

describe('TrailHistory', () => {
  const at = new Vector3();
  /** One point that swims along x at `speed`, waving, seen at `fps`. */
  const swim = (h: TrailHistory, from: number, to: number, fps: number, speed = 4): void => {
    const now = new Float32Array(3);
    for (let i = 0; i <= Math.round((to - from) * fps); i++) {
      const t = from + i / fps;
      now.set([t * speed, Math.sin(t * 3), 0]);
      h.push(t, now, 1);
    }
  };

  it('remembers where a point really was, not where its speed would put it', () => {
    for (const fps of [30, 60, 144]) {
      const h = new TrailHistory(1, 1.2, [0.2, 1], 5);
      swim(h, 100, 103, fps);
      for (const ago of [0.1, 0.4, 0.8, 1.15]) {
        const t = 103 - ago;
        const light = h.at(0, t, at);
        // Within what the body travels in one row and one frame.
        expect(Math.abs(at.x - t * 4)).toBeLessThan(4 * (h.step + 1 / fps));
        expect(Math.abs(at.y - Math.sin(t * 3))).toBeLessThan(3 * (h.step + 1 / fps));
        expect(light).toBeGreaterThan(0.99);
      }
    }
  });

  it('keeps a shed dot where it is while the body swims on', () => {
    const h = new TrailHistory(1, 1.5, [0.2, 1], 5);
    swim(h, 0, 2, 60);
    h.at(0, 1.6, at);
    const x = at.x;
    swim(h, 2 + 1 / 60, 2.8, 60);
    h.at(0, 1.6, at);
    expect(at.x).toBeCloseTo(x, 3);
  });

  it('draws nothing across a jump to another place, and is lit again after it', () => {
    const h = new TrailHistory(1, 1, [0.1, 0.5], 3);
    const now = new Float32Array(3);
    for (let i = 0; i <= 120; i++) {
      const t = i / 60;
      now.set([t * 2 + (t > 1.5 ? 300 : 0), 0, 0]);
      h.push(t, now, 1);
    }
    let dark = 0;
    for (let t = 1.1; t < 1.95; t += 0.005) {
      const light = h.at(0, t, at);
      if (light < 0.5) dark++;
      // Whatever has light stands on the path before or after, never between the two.
      else expect(at.x < 4 || at.x > 300).toBe(true);
    }
    expect(dark).toBeGreaterThan(0);
    expect(dark).toBeLessThan(25);
    expect(h.at(0, 1.9, at)).toBeGreaterThan(0.9);
  });

  it('does not light a body at rest', () => {
    const h = new TrailHistory(1, 1, [0.4, 2], 3);
    for (let i = 0; i <= 90; i++) h.push(i / 60, new Float32Array([1, 2, 3]), 1);
    expect(h.at(0, 1, at)).toBe(0);
  });

  it('starts clean when the clock goes back, and leaves a stall dark', () => {
    const h = new TrailHistory(1, 1, [0.1, 0.5], 50);
    swim(h, 10, 12, 60);
    h.push(5, new Float32Array([0, 0, 0]), 1);
    expect(h.headTime).toBe(5);
    expect([...h.data].filter((v) => v !== 0)).toHaveLength(0);
    swim(h, 5, 6, 60);
    const before = h.at(0, 5.9, at);
    // Two seconds without a frame: longer than the history.
    h.push(8, new Float32Array([32, 0, 0]), 1);
    expect(before).toBeGreaterThan(0.9);
    expect(h.at(0, 7.5, at)).toBe(0);
    expect(h.headTime).toBeLessThanOrEqual(8);
    expect(8 - h.headTime).toBeLessThan(h.step + 1e-6);
  });

  it('has room for the whole life of a dot, whatever its length', () => {
    for (const seconds of [0.3, 0.8, 1.5, 4]) {
      const h = new TrailHistory(3, seconds, [0, 1], 1);
      expect((h.rows - 2) * h.step).toBeGreaterThanOrEqual(seconds);
      expect(h.rows).toBeLessThan(64);
    }
  });
});

describe('createBodyTrail', () => {
  it('draws all bodies of a layer in one cloud and lets go of everything', () => {
    const one = rod(50);
    const two = rod(50);
    two.root.position.x = 30;
    one.root.updateMatrixWorld(true);
    two.root.updateMatrixWorld(true);
    const bodies = [
      { sets: [one.set], level: 1 },
      { sets: [two.set], level: 0 },
    ];
    const emitters = [48, 49].map((index) => ({ set: 0, index }));
    const trail = createBodyTrail(bodies, emitters, { count: 20, seconds: 1, spread: 0.5, rise: 0, speeds: [0.1, 1], size: 0.1, color: [1, 1, 1], bloom: 0.2, twinkle: 0.4, bodySize: 1, seed: 1 }, uniform(0) as unknown as Node<'float'>);
    expect((trail.object as unknown as { count: number }).count).toBe(40);
    for (let i = 0; i < 60; i++) {
      one.root.position.y = i / 10;
      one.root.updateMatrixWorld(true);
      trail.update(i / 60);
    }
    trail.setPresence(0);
    expect(trail.object.visible).toBe(false);
    trail.dispose();
  });

  it('costs nothing while its creatures wait for their call, and starts dark when one comes', () => {
    const body = rod(50);
    body.root.updateMatrixWorld(true);
    const bodies = [{ sets: [body.set], level: 0 }];
    const spy = vi.spyOn(PosedPoints.prototype, 'write');
    const push = vi.spyOn(TrailHistory.prototype, 'push');
    const trail = createBodyTrail(bodies, [{ set: 0, index: 49 }], { count: 10, seconds: 0.5, spread: 0.5, rise: 0, speeds: [0.1, 1], size: 0.1, color: [1, 1, 1], bloom: 0.2, twinkle: 0.4, bodySize: 1, seed: 1 }, uniform(0) as unknown as Node<'float'>);
    let t = 0;
    const run = (seconds: number, level: number): void => {
      bodies[0]!.level = level;
      for (const end = t + seconds; t < end; t += 1 / 60) {
        body.root.position.y = t * 3;
        body.root.updateMatrixWorld(true);
        trail.update(t);
      }
    };
    run(3, 0);
    expect(spy).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    run(1, 1);
    expect(spy).toHaveBeenCalled();
    // It has left: what hangs in the air still has its time, and then the tape rests.
    run(2, 0);
    spy.mockClear();
    push.mockClear();
    run(1, 0);
    expect(spy).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    // The place it comes back to is not joined to the one it left (one frame).
    run(0.01, 1);
    const history = push.mock.contexts[0] as TrailHistory;
    expect(Math.max(...history.data.filter((_, i) => i % 4 === 3))).toBe(0);
    run(0.5, 1);
    expect(Math.max(...history.data.filter((_, i) => i % 4 === 3))).toBeGreaterThan(0.5);
    spy.mockRestore();
    push.mockRestore();
    trail.dispose();
  });
});
