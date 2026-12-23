import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three/webgpu';
import type { ModelDots } from '@prismfall/sdk';
import { Cave, EYE } from './field';
import { facingPoints, figureParams, footOf, rocking, sharesOf, standing, type FigurePoints, type Place } from './figures';
import slots from './slots.json';

/** The places kept for real models: how a model is stood there, and which of its points are drawn. */
const cave = Cave.now({ seed: 11, lake: -12.5 });
const place = (given: Partial<Place> = {}): Place => figureParams({ src: 'x.glb', places: [{ at: [20, -30], ...given }] }).places[0]!;
const LOW = [-1, -2, -3] as const;
const HIGH = [1, 4, 5] as const;
const corner = (to: ReturnType<typeof standing>, x: number, y: number, z: number): Vector3 => new Vector3(x, y, z).applyMatrix4(to);

/** A ball of points with its surface facing outwards, `r` wide, its foot at the file's zero. */
function ball(count: number, r = 1): ModelDots {
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3).fill(0.5);
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const a = i * 2.39996;
    const s = Math.sqrt(1 - y * y);
    normals.set([s * Math.cos(a), y, s * Math.sin(a)], i * 3);
    positions.set([r * s * Math.cos(a), r * (y + 1), r * s * Math.sin(a)], i * 3);
  }
  return { count, positions, normals, colors, min: [-r, 0, -r], max: [r, 2 * r, r] } as unknown as ModelDots;
}
const none = (): FigurePoints => ({ place: [], facing: [], paint: [], far: [], mirror: [], which: [] });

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

  it('gives each place points by how large it looks', () => {
    const near = place({ at: [20, -10], size: 6 });
    const far = place({ at: [40, -110], size: 6 });
    const shares = sharesOf([far, near]);
    expect(shares[1]).toBe(1);
    const [a, b] = [near, far].map((q) => q.size / Math.hypot(q.at[0] - EYE.x, EYE.z - q.at[1])) as [number, number];
    expect(shares[0]).toBeCloseTo((b / a) ** 2, 6);
  });
});

describe('the points of a model', () => {
  const lake = -12.5;
  const at = place({ on: 'air', at: [20, -30], size: 6 });
  const to = standing(at, -10, [-1, 0, -1], [1, 2, 1]);

  it('are those the player can see, each on its own side of the body', () => {
    const out = none();
    const put = facingPoints(ball(600), to, 3, 10_000, lake, false, out);
    expect(put).toBeGreaterThan(200);
    expect(put).toBeLessThan(400);
    expect(out.far.length).toBe(put);
    for (let i = 0; i < put; i++) {
      const [x, y, z] = [out.place[i * 3]!, out.place[i * 3 + 1]!, out.place[i * 3 + 2]!];
      const [nx, ny, nz] = [out.facing[i * 3]!, out.facing[i * 3 + 1]!, out.facing[i * 3 + 2]!];
      expect(nx * (EYE.x - x) + ny * (EYE.y - y) + nz * (EYE.z - z)).toBeGreaterThan(0);
      expect(out.far[i]).toBeCloseTo(Math.hypot(x - EYE.x, y - EYE.y, z - EYE.z), 4);
      expect(out.which[i]).toBe(3);
      expect(out.mirror[i]).toBe(0);
    }
  });

  it('are never more than asked for', () => {
    const out = none();
    expect(facingPoints(ball(600), to, 0, 50, lake, false, out)).toBe(50);
    expect(out.place.length).toBe(150);
  });

  it('have an image in the lake, which shows the side that is turned down', () => {
    const [real, image] = [none(), none()];
    facingPoints(ball(900), to, 0, 10_000, lake, false, real);
    const put = facingPoints(ball(900), to, 0, 10_000, lake, true, image);
    expect(put).toBeGreaterThan(200);
    const mean = (all: number[]): number => all.filter((_, i) => i % 3 === 1).reduce((a, b) => a + b, 0) / (all.length / 3);
    expect(mean(image.facing)).toBeLessThan(mean(real.facing) - 0.2);
    for (let i = 0; i < put; i++) {
      expect(image.place[i * 3 + 1]).toBeLessThanOrEqual(lake);
      expect(image.mirror[i]).toBeGreaterThan(0);
      expect(image.mirror[i]).toBeLessThan(1);
    }
  });

  it('show nothing of what lies under the water', () => {
    const sunk = standing(at, lake - 3, [-1, 0, -1], [1, 2, 1]);
    for (const mirrored of [false, true]) {
      const out = none();
      const put = facingPoints(ball(900), sunk, 0, 10_000, lake, mirrored, out);
      expect(put).toBeGreaterThan(50);
      for (let i = 0; i < put; i++) expect(mirrored ? 2 * lake - out.place[i * 3 + 1]! : out.place[i * 3 + 1]!).toBeGreaterThanOrEqual(lake);
    }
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

describe('the places kept for models', () => {
  const figures = slots.filter((s) => s.layer.type === 'echoFigures').map((s) => ({ id: s.layer.id, p: figureParams(s.layer.params as unknown as Parameters<typeof figureParams>[0]) }));

  it('lie beside the board, on ground that is there', () => {
    expect(figures.length).toBe(4);
    for (const { id, p } of figures)
      for (const q of p.places) {
        const across = (q.at[0] - EYE.x) / (EYE.z - q.at[1]);
        expect(Math.abs(across), `${id} at ${q.at}`).toBeGreaterThan(0.4);
        expect(Math.abs(across), `${id} at ${q.at}`).toBeLessThan(0.9);
        const foot = footOf(q, cave);
        // On a bank, at the water's edge or on the water; none is drowned, none hangs.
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
