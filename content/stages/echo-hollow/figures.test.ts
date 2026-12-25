import { describe, expect, it } from 'vitest';
import { BoxGeometry, BufferGeometry, Group, Mesh, SkinnedMesh, SphereGeometry, Vector3 } from 'three/webgpu';
import { Cave, EYE } from './field';
import { bodyOf, figureParams, paintOf } from './figures';
import { footOf, rocking, standing, type Place } from './placing';
import stage from './stage.json';

/** The places of the real models: how a model is stood there, and what is taken from its file. */
const cave = Cave.now({ seed: 11, lake: -12.5 });
const place = (given: Partial<Place> = {}): Place => figureParams({ src: 'x.glb', places: [{ at: [20, -30], ...given }] }).places[0]!;
const LOW = [-1, -2, -3] as const;
const HIGH = [1, 4, 5] as const;
const corner = (to: ReturnType<typeof standing>, x: number, y: number, z: number): Vector3 => new Vector3(x, y, z).applyMatrix4(to);

describe('a model in the cave', () => {
  it('stands on what it is told to: rock, water, or nothing', () => {
    expect(footOf(place({ on: 'rock', at: [28.8, -9.6] }), cave)).toBeCloseTo(cave.floor(28.8, -9.6), 6);
    expect(footOf(place({ on: 'rock', lift: -0.4 }), cave)).toBeCloseTo(cave.floor(20, -30) - 0.4, 6);
    expect(footOf(place({ on: 'water', lift: -0.6 }), cave)).toBeCloseTo(-13.1, 6);
    expect(footOf(place({ on: 'air', lift: 7 }), cave)).toBe(7);
  });

  it('has its foot down, its middle over the place and its longest side as long as asked, whatever units the file is in', () => {
    for (const unit of [1, 100]) {
      const [low, high] = [LOW.map((v) => v * unit), HIGH.map((v) => v * unit)] as unknown as [[number, number, number], [number, number, number]];
      const to = standing(place({ size: 4 }), -9, low, high);
      const [a, b] = [corner(to, ...low), corner(to, ...high)];
      expect(a.y).toBeCloseTo(-9, 5);
      expect((a.x + b.x) / 2).toBeCloseTo(20, 5);
      expect((a.z + b.z) / 2).toBeCloseTo(-30, 5);
      // The longest side here is the depth.
      expect(b.z - a.z).toBeCloseTo(4, 5);
      expect(b.y - a.y).toBeCloseTo(3, 5);
    }
  });

  it('turns about its foot', () => {
    const foot = new Vector3(20, -9, -30);
    for (const turn of [[0, 0, 0], [90, 0, 0], [30, 12, -8]] as [number, number, number][]) {
      const to = standing(place({ size: 4, turn }), -9, LOW, HIGH);
      expect(corner(to, 0, -2, 1).distanceTo(foot), `${turn}`).toBeLessThan(1e-5);
    }
    // A quarter turn puts what looked at the player (+z) to the right (+x).
    const nose = corner(standing(place({ size: 4, turn: [90, 0, 0] }), -9, LOW, HIGH), 0, -2, 5);
    expect(nose.x).toBeCloseTo(22, 5);
    expect(nose.z).toBeCloseTo(-30, 5);
  });
});

describe('what is taken from the file', () => {
  it('is all its parts in one body, each where the file puts it', () => {
    const scene = new Group();
    scene.position.set(50, 0, 0);
    const [box, ball] = [new Mesh(new BoxGeometry(2, 2, 2)), new Mesh(new SphereGeometry(1, 12, 8))];
    box.position.set(0, 3, 0);
    const arm = new Group();
    arm.rotation.y = Math.PI / 2;
    arm.scale.setScalar(2);
    ball.position.set(0, 0, 4);
    arm.add(ball);
    scene.add(box, arm);
    const body = bodyOf(scene);
    const corners = box.geometry.attributes.position!.count + ball.geometry.attributes.position!.count;
    expect(body.positions.length).toBe(3 * corners);
    expect(body.normals.length).toBe(3 * corners);
    expect(body.index.length).toBe(box.geometry.index!.count + ball.geometry.index!.count);
    expect(Math.max(...body.index)).toBe(corners - 1);
    // The scene's own place in the world does not count; what is inside it does: the ball is at x = 8, twice as large.
    const first = box.geometry.attributes.position!.count;
    const xs = Array.from(body.positions.slice(3 * first)).filter((_, i) => i % 3 === 0);
    expect(Math.min(...xs)).toBeCloseTo(6, 1);
    expect(Math.max(...xs)).toBeCloseTo(10, 1);
    for (let i = 0; i < corners; i++) expect(Math.hypot(body.normals[i * 3]!, body.normals[i * 3 + 1]!, body.normals[i * 3 + 2]!)).toBeCloseTo(1, 5);
    // A part that has bones moves: it is not a thing of this layer.
    scene.add(new SkinnedMesh(new BoxGeometry(1, 1, 1)));
    expect(bodyOf(scene).index.length).toBe(body.index.length);
  });

  it('may come without a list of triangles, and without saying which way it faces', () => {
    const cube = new BoxGeometry(1, 1, 1);
    for (const from of [cube, cube.toNonIndexed()]) {
      const body = bodyOf(new Mesh(new BufferGeometry().setAttribute('position', from.attributes.position!).setIndex(from.index)));
      expect(body.index.length).toBe(36);
      // Each corner lies on the side it faces: a cube's flat faces, not the mean of three.
      for (const i of body.index) {
        const [n, p] = [body.normals, body.positions].map((a) => a.slice(i * 3, i * 3 + 3)) as [Float32Array, Float32Array];
        expect(n[0]! * p[0]! + n[1]! * p[1]! + n[2]! * p[2]!).toBeCloseTo(0.5, 5);
        expect(Math.max(...n.map(Math.abs))).toBeCloseTo(1, 5);
      }
    }
  });

  it('is its colour, looked up beside each point', () => {
    // Red on the left, blue on the right.
    const n = 400;
    const positions = Float32Array.from({ length: 3 * n }, (_, i) => (i % 3 === 0 ? (2 * Math.floor(i / 3)) / n - 1 : ((i * 7) % 10) / 10));
    const colors = Float32Array.from({ length: 3 * n }, (_, i) => (i % 3 === 1 ? 0 : positions[i - (i % 3)]! < 0 === (i % 3 === 0) ? 1 : 0));
    const paint = paintOf({ count: n, positions, colors, min: [-1, 0, 0], max: [1, 1, 1] } as unknown as Parameters<typeof paintOf>[0]);
    expect(paint(-0.6, 0.5, 0.5)).toEqual([1, 0, 0]);
    expect(paint(0.6, 0.5, 0.5)).toEqual([0, 0, 1]);
    // Far from any of it: grey.
    expect(paint(9, 9, 9)).toEqual([0.5, 0.5, 0.5]);
  });
});

describe('what floats', () => {
  const bob = figureParams({ src: 'x.glb', places: [{ at: [0, 0] }] }).bob;

  it('rocks slowly, by a degree or two, and never the same way twice', () => {
    let [most, rise, fastest] = [0, 0, 0];
    let last = rocking(0, 25, -30, bob, 1);
    for (let t = 1 / 60; t < 120; t += 1 / 60) {
      const now = rocking(t, 25, -30, bob, 1);
      most = Math.max(most, Math.abs(now.roll), Math.abs(now.pitch));
      rise = Math.max(rise, Math.abs(now.lift));
      fastest = Math.max(fastest, Math.abs(now.roll - last.roll) * 60);
      last = now;
    }
    expect((most * 180) / Math.PI).toBeCloseTo(bob.lean, 1);
    expect(rise).toBeCloseTo(bob.height, 2);
    expect((fastest * 180) / Math.PI).toBeLessThan(3);
    const [a, b] = [rocking(0, 25, -30, bob, 1), rocking(bob.seconds, 25, -30, bob, 1)];
    expect(Math.abs(a.pitch - b.pitch) + Math.abs(a.lift - b.lift)).toBeGreaterThan(0.01);
  });

  it('lies nearly still under reduced motion', () => {
    const [full, calm] = [rocking(2, 25, -30, bob, 1), rocking(2, 25, -30, bob, 0.3)];
    expect(calm.roll).toBeCloseTo(full.roll * 0.3, 9);
    expect(calm.lift).toBeCloseTo(full.lift * 0.3, 9);
    const still = rocking(9, 1, 2, bob, 0);
    expect(Math.abs(still.roll) + Math.abs(still.pitch) + Math.abs(still.lift)).toBe(0);
  });
});

describe('the places of the models', () => {
  const figures = stage.environment.layers.filter((l) => l.type === 'echoFigures').map((l) => ({ id: l.id, p: figureParams(l.params as unknown as Parameters<typeof figureParams>[0]) }));

  it('lie beside the board, on ground that is there', () => {
    expect(figures.length).toBe(4);
    for (const { id, p } of figures)
      for (const q of p.places) {
        const across = (q.at[0] - EYE.x) / (EYE.z - q.at[1]);
        expect(Math.abs(across), `${id} at ${q.at}`).toBeGreaterThan(0.4);
        expect(Math.abs(across), `${id} at ${q.at}`).toBeLessThan(0.9);
        // On a bank, at the water's edge or on the water; none is drowned, none hangs. Flowstone stands on a wedge that is sunk into the ground.
        const foot = q.on === 'rock' ? Math.max(footOf(q, cave), cave.floor(...q.at)) : footOf(q, cave);
        expect(foot, `${id} at ${q.at}`).toBeGreaterThan(cave.lake - 0.7);
        expect(foot, `${id} at ${q.at}`).toBeLessThan(cave.lake + 6);
        // And there is air over it. Flowstone clings to the rock it runs down: there the air is before it.
        const [dx, dz] = [EYE.x - q.at[0], EYE.z - q.at[1]].map((v) => (v / Math.hypot(EYE.x - q.at[0], EYE.z - q.at[1])) * (id === 'flowstone' ? q.size * 0.3 : 0)) as [number, number];
        expect(cave.air(q.at[0] + dx, foot + q.size * (id === 'flowstone' ? 0.35 : 0.7), q.at[1] + dz), `${id} at ${q.at}`).toBeGreaterThan(0.5);
      }
  });

  it('are apart from each other', () => {
    const all = figures.flatMap(({ id, p }) => p.places.map((q) => ({ id, q })));
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) expect(Math.hypot(a.q.at[0] - b.q.at[0], a.q.at[1] - b.q.at[1]), `${a.id} and ${b.id}`).toBeGreaterThan((a.q.size + b.q.size) * 0.3);
  });
});
