import { describe, expect, it } from 'vitest';
import { netOf, piecesOf, ropeOf, ropesOf, straightened, type Mesh, type P3 } from './ship-ropes.ts';

/** A tube of `sides` sides round a line, closed at its ends or not, as a modelled rope is. */
function tube(line: readonly P3[], radius: number, sides = 6): Mesh {
  const position: number[] = [];
  const index: number[] = [];
  line.forEach((p, i) => {
    const [a, b] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!];
    const way = b.map((v, k) => v - a[k]!);
    const long = Math.hypot(...way) || 1;
    const t = way.map((v) => v / long) as [number, number, number];
    const helper: [number, number, number] = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const cross = (u: number[], v: number[]): [number, number, number] => [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const side = cross(t, helper);
    const l = Math.hypot(...side);
    const u = side.map((v) => v / l);
    const w = cross(t, u);
    for (let s = 0; s < sides; s++) {
      const turn = (s / sides) * 2 * Math.PI;
      position.push(...p.map((v, k) => v + (u[k]! * Math.cos(turn) + w[k]! * Math.sin(turn)) * radius));
    }
    if (i > 0) for (let s = 0; s < sides; s++) {
      const [c, d, e, f] = [(i - 1) * sides + s, (i - 1) * sides + ((s + 1) % sides), i * sides + s, i * sides + ((s + 1) % sides)];
      index.push(c, d, e, d, f, e);
    }
  });
  return { position: Float32Array.from(position), index: Uint32Array.from(index) };
}

const joined = (...meshes: Mesh[]): Mesh => {
  let base = 0;
  const index = meshes.flatMap((m) => {
    const own = [...m.index].map((i) => i + base);
    base += m.position.length / 3;
    return own;
  });
  return { position: Float32Array.from(meshes.flatMap((m) => [...m.position])), index: Uint32Array.from(index) };
};

/** A block of a metre: no rope. */
const block = (x: number): Mesh => ({
  position: Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [x + (i & 1), (i >> 1) & 1, (i >> 2) & 1])),
  index: Uint32Array.of(0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3),
});

const length = (line: readonly P3[]): number => line.slice(1).reduce((s, q, i) => s + Math.hypot(...q.map((v, k) => v - line[i]![k]!)), 0);

describe('the ropes of a ship', () => {
  const slack: P3[] = Array.from({ length: 21 }, (_, i) => [i * 0.5, 5 - Math.sin((i / 20) * Math.PI) * 0.8, 0]);

  it('are found in a mesh and leave everything else as it is', () => {
    const mesh = joined(tube(slack, 0.02), block(20), tube([[0, 0, 3], [0, 4, 3], [0, 8, 3]], 0.015));
    expect(piecesOf(mesh)).toHaveLength(3);
    const { ropes, rest } = ropesOf(mesh);
    expect(ropes).toHaveLength(2);
    expect(rest).toHaveLength(36);
    const loose = ropes.find((r) => r.line[0]![2] < 1.5)!;
    expect(length(loose.line)).toBeCloseTo(length(slack), 0);
    // It hangs where it hung.
    expect(Math.min(...loose.line.map((p) => p[1]))).toBeCloseTo(4.2, 1);
    expect(loose.thick).toBeGreaterThan(0.025);
    expect(loose.thick).toBeLessThan(0.05);
    // A rope that is drawn tight needs its two ends alone.
    expect(ropes.find((r) => r !== loose)!.line).toHaveLength(2);
  });

  it('are no ropes when they are rings or blocks', () => {
    const ring = tube(Array.from({ length: 25 }, (_, i) => [Math.cos((i / 24) * 2 * Math.PI), Math.sin((i / 24) * 2 * Math.PI), 0] as P3), 0.03);
    expect(ropeOf(ring, piecesOf(ring)[0]!)).toBeNull();
    const cube = block(0);
    expect(ropeOf(cube, piecesOf(cube)[0]!)).toBeNull();
    expect(netOf(cube, piecesOf(cube)[0]!)).toBeNull();
  });

  it('come out of a net knot by knot', () => {
    // A ladder of rope: rings of corners where its ropes cross, and tubes between them.
    const [wide, high] = [3, 6];
    const position: number[] = [];
    const index: number[] = [];
    const knot = (i: number, j: number): number => (j * wide + i) * 6;
    for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) for (const [dx, dy, dz] of [[0.015, 0, 0], [-0.015, 0, 0], [0, 0.015, 0], [0, -0.015, 0], [0, 0, 0.015], [0, 0, -0.015]] as const) position.push(i * 0.5 + dx, j * 0.4 + dy, dz);
    const strip = (a: number, b: number): void => {
      for (const [p, q] of [[4, 5], [2, 3], [0, 1]] as const) index.push(a + p, b + p, b + q, a + p, b + q, a + q);
    };
    for (let j = 0; j < high; j++) for (let i = 0; i < wide; i++) {
      // A knot holds together.
      index.push(knot(i, j), knot(i, j) + 2, knot(i, j) + 4, knot(i, j) + 1, knot(i, j) + 3, knot(i, j) + 5, knot(i, j), knot(i, j) + 3, knot(i, j) + 4, knot(i, j) + 1, knot(i, j) + 2, knot(i, j) + 5);
      if (i + 1 < wide) strip(knot(i, j), knot(i + 1, j));
      if (j + 1 < high) strip(knot(i, j), knot(i, j + 1));
    }
    const mesh = { position: Float32Array.from(position), index: Uint32Array.from(index) };
    const pieces = piecesOf(mesh);
    expect(pieces).toHaveLength(1);
    const ropes = netOf(mesh, pieces[0]!)!;
    // Three ropes up and six rungs across, each in one line from end to end.
    expect(ropes).toHaveLength(9);
    expect(ropes.filter((r) => Math.abs(length(r.line) - 2) < 0.01)).toHaveLength(3);
    expect(ropes.filter((r) => Math.abs(length(r.line) - 1) < 0.01)).toHaveLength(6);
  });

  it('keep only the points that they need', () => {
    expect(straightened([[0, 0, 0], [1, 0.001, 0], [2, 0, 0], [3, 0, 0]], 0.01)).toEqual([[0, 0, 0], [3, 0, 0]]);
    const bent = straightened([[0, 0, 0], [1, 0, 0], [2, 1, 0], [3, 2, 0]], 0.01);
    expect(bent).toEqual([[0, 0, 0], [1, 0, 0], [3, 2, 0]]);
    expect(straightened([[0, 0, 0], [1, 1, 1]], 0.01)).toHaveLength(2);
  });
});
