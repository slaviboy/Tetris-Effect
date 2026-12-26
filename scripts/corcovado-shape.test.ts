import { describe, expect, it } from 'vitest';
import { along, awayFrom, creased, ears, finer, holds, inside, readStl, terrace, turned, type Place, type Point, type Shape } from './corcovado-shape.ts';

type Three = readonly [number, number, number];
const minus = (a: Three, b: Three): Three => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Three, b: Three): Three => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The faces of a list of loose ones: their corners, and their normal as long as twice their area. */
const facesOf = (list: ArrayLike<number>): { at: readonly [Three, Three, Three]; n: Three }[] =>
  Array.from({ length: list.length / 9 }, (_, t) => {
    const p = (k: number): Three => [list[t * 9 + k * 3]!, list[t * 9 + k * 3 + 1]!, list[t * 9 + k * 3 + 2]!];
    const at = [p(0), p(1), p(2)] as const;
    return { at, n: cross(minus(at[1], at[0]), minus(at[2], at[0])) };
  });
const areaOf = (s: Shape): number => facesOf(Array.from(s.index).flatMap((i) => [...s.position.subarray(i * 3, i * 3 + 3)])).reduce((sum, f) => sum + Math.hypot(...f.n) / 2, 0);

/** A cube of one metre as loose faces, looking outwards. */
const CUBE = (() => {
  const c = (x: number, y: number, z: number): Three => [x, y, z];
  const quad = (a: Three, b: Three, d: Three, e: Three): number[] => [...a, ...b, ...d, ...a, ...d, ...e];
  return [
    ...quad(c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1)),
    ...quad(c(1, 0, 0), c(0, 0, 0), c(0, 1, 0), c(1, 1, 0)),
    ...quad(c(1, 0, 1), c(1, 0, 0), c(1, 1, 0), c(1, 1, 1)),
    ...quad(c(0, 0, 0), c(0, 0, 1), c(0, 1, 1), c(0, 1, 0)),
    ...quad(c(0, 1, 1), c(1, 1, 1), c(1, 1, 0), c(0, 1, 0)),
    ...quad(c(0, 0, 0), c(1, 0, 0), c(1, 0, 1), c(0, 0, 1)),
  ];
})();

describe('a model made for a printer', () => {
  it('is read from its letters', () => {
    const text = 'solid x\n facet normal 0 0 1\n outer loop\n vertex 0 0 0\n vertex 1.5e1 0 0\n vertex 0 -2 0.25\n endloop\n endfacet\nendsolid x';
    expect([...readStl(text)]).toEqual([0, 0, 0, 15, 0, 0, 0, -2, 0.25]);
    expect(() => readStl('binary rubbish')).toThrow('no STL file');
  });

  it('keeps the edges of a cube sharp, and makes them round when it is told to', () => {
    const sharp = creased(CUBE, 1e-3, (40 * Math.PI) / 180);
    expect(sharp.position.length / 3).toBe(24);
    expect(sharp.index).toHaveLength(36);
    const round = creased(CUBE, 1e-3, Math.PI);
    expect(round.position.length / 3).toBe(8);
    // Where three faces meet the round corner looks away from the middle.
    for (let i = 0; i < 8; i++) {
      const [p, n] = [round.position.subarray(i * 3, i * 3 + 3), round.normal.subarray(i * 3, i * 3 + 3)];
      expect((p[0]! - 0.5) * n[0]! + (p[1]! - 0.5) * n[1]! + (p[2]! - 0.5) * n[2]!).toBeGreaterThan(0.6);
    }
    // Corners a little apart are one, and a face that has shrunk to a line is gone.
    expect(creased([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1e-6, 0, 0, 0, 1, 0], 1e-3, 1).index).toHaveLength(3);
  });

  it('gets corners enough to keep light in them, and stays the same surface', () => {
    const cube = creased(CUBE, 1e-3, 0.7);
    const small = finer(cube, 0.3);
    expect(small.index.length).toBeGreaterThan(cube.index.length * 8);
    expect(areaOf(small)).toBeCloseTo(6, 4);
    for (let t = 0; t < small.index.length; t += 3) {
      const at = [0, 1, 2].map((k) => [...small.position.subarray(small.index[t + k]! * 3, small.index[t + k]! * 3 + 3)] as unknown as Three);
      for (let k = 0; k < 3; k++) expect(Math.hypot(...minus(at[k]!, at[(k + 1) % 3]!))).toBeLessThanOrEqual(0.3 + 1e-6);
    }
    for (let i = 0; i < small.normal.length; i += 3) expect(Math.hypot(small.normal[i]!, small.normal[i + 1]!, small.normal[i + 2]!)).toBeCloseTo(1, 5);
  });
});

/** An outline with a bay in it, against the clock. */
const BAY: Point[] = [[0, 0], [10, 0], [10, 8], [6, 8], [6, 3], [4, 3], [4, 8], [0, 8]];

describe('an outline', () => {
  it('knows which way it runs, what it holds and how far off a place is', () => {
    expect(turned(BAY) / 2).toBeCloseTo(80 - 10, 9);
    expect(turned([...BAY].reverse())).toBeLessThan(0);
    expect(holds(BAY, 1, 5)).toBe(true);
    expect(holds(BAY, 5, 5)).toBe(false);
    expect(awayFrom(BAY, 1, 5)).toBe(0);
    expect(awayFrom(BAY, 5, 7)).toBeCloseTo(1, 9);
    expect(awayFrom(BAY, 13, 12)).toBeCloseTo(5, 9);
  });

  it('is walked along from its first corner', () => {
    expect(along(BAY, 7, -2)).toBeCloseTo(7, 9);
    expect(along(BAY, 12, 4)).toBeCloseTo(14, 9);
    expect(along([...BAY], 0, 0)).toBe(0);
  });

  it('is drawn further in on every side, whichever way it runs', () => {
    for (const o of [BAY, [...BAY].reverse()]) {
      const small = inside(o, 0.5);
      const at = o.findIndex((p) => p[0] === 10 && p[1] === 0);
      expect(small[at]![0]).toBeCloseTo(9.5, 9);
      expect(small[at]![1]).toBeCloseTo(0.5, 9);
      for (const p of small) expect(holds(BAY, p[0], p[1])).toBe(true);
      for (const p of inside(o, -0.5)) expect(holds(BAY, p[0], p[1])).toBe(false);
    }
  });

  it('is cut into triangles that cover it once', () => {
    for (const o of [BAY, [...BAY].reverse()]) {
      const cut = ears(o);
      expect(cut).toHaveLength((o.length - 2) * 3);
      let area = 0;
      for (let i = 0; i < cut.length; i += 3) {
        const [a, b, c] = [o[cut[i]!]!, o[cut[i + 1]!]!, o[cut[i + 2]!]!];
        const twice = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
        // Every one against the clock, so that all of them look up.
        expect(twice).toBeGreaterThan(0);
        area += twice / 2;
        expect(holds(BAY, (a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3)).toBe(true);
      }
      expect(area).toBeCloseTo(70, 9);
    }
  });
});

describe('a terrace', () => {
  // Where it stands on the city's map, counted in metres from the equator and from a line far in the west.
  const [EAST, NORTH] = [683_479.6, 7_460_685.2];
  const outline: Point[] = BAY.map(([x, y]) => [EAST + x, NORTH + y]);
  const about = { outline, floor: 701, parapet: { high: 1.05, thick: 0.3 }, coping: { over: 0.06, high: 0.12 }, foot: () => 690 } as const;
  const local = (p: Three): Place => [p[0] - EAST, p[1] - NORTH, p[2]];

  it('has a floor as large as its plan, looking up', () => {
    const floor = facesOf(terrace(about).floor);
    expect(floor.reduce((s, f) => s + f.n[2] / 2, 0)).toBeCloseTo(70, 3);
    for (const f of floor) {
      expect(f.n[2]).toBeGreaterThan(0);
      for (const p of f.at) expect(p[2]).toBe(701);
    }
  });

  it('has a parapet as thin as it was asked for, far out on the map as well', () => {
    const { walls, coping } = terrace(about);
    // Along the southern side: the outer face at 0, the inner one three tenths of a metre in, to the millimetre.
    const south = facesOf(walls).filter((f) => f.at.every((p) => local(p)[1] < 1 && local(p)[1] > -1) && Math.abs(f.n[1]) > Math.abs(f.n[0]));
    const [outer, inner] = [south.filter((f) => f.n[1] < 0), south.filter((f) => f.n[1] > 0)];
    expect(outer.length).toBeGreaterThan(0);
    expect(inner.length).toBeGreaterThan(0);
    for (const f of outer) for (const p of f.at) expect(Math.abs(local(p)[1])).toBeLessThan(1e-3);
    for (const f of inner) for (const p of f.at) expect(Math.abs(local(p)[1] - 0.3)).toBeLessThan(1e-3);
    // The slab lies on it: from where the wall ends to its top, wider on both sides.
    const high = facesOf(coping).flatMap((f) => f.at.map((p) => p[2]));
    expect(Math.min(...high)).toBeCloseTo(701 + 1.05 - 0.12, 6);
    expect(Math.max(...high)).toBeCloseTo(701 + 1.05, 6);
    const wide = facesOf(coping).flatMap((f) => f.at.map((p) => local(p)[1]));
    expect(Math.min(...wide)).toBeCloseTo(-0.06, 3);
    expect(Math.max(...facesOf(walls).flatMap((f) => f.at.map((p) => p[2])))).toBeCloseTo(701 + 1.05 - 0.12, 6);
  });

  it('shows its outer walls to whoever stands outside, from below the ground up', () => {
    for (const o of [outline, [...outline].reverse()]) {
      const { walls } = terrace({ ...about, outline: o });
      const down = facesOf(walls).filter((f) => f.at.some((p) => p[2] === 690));
      // Two faces on each of its eight sides.
      expect(down).toHaveLength(16);
      for (const f of down) {
        const m = [0, 1].map((k) => (f.at[0][k]! + f.at[1][k]! + f.at[2][k]!) / 3) as [number, number];
        const long = Math.hypot(...f.n);
        // A step outwards from it leads out of the plan.
        expect(holds(outline, m[0] + (f.n[0] / long) * 0.05, m[1] + (f.n[1] / long) * 0.05)).toBe(false);
        expect(holds(outline, m[0] - (f.n[0] / long) * 0.05, m[1] - (f.n[1] / long) * 0.05)).toBe(true);
      }
    }
  });

  it('leaves out the parapet where one walks on, and closes its ends', () => {
    const closed = terrace(about);
    for (const o of [outline, [...outline].reverse()]) {
      // The side of the plan along its southern edge, wherever the outline begins.
      const side = o.findIndex((p, i) => p[1] === NORTH && o[(i + 1) % o.length]![1] === NORTH);
      const opened = terrace({ ...about, outline: o, open: [side] });
      const south = facesOf(opened.walls).filter((f) => f.at.every((p) => Math.abs(local(p)[1]) < 0.01));
      for (const f of south) for (const p of f.at) expect(p[2]).toBeLessThanOrEqual(701);
      // Over that side there is no slab.
      expect(facesOf(opened.coping).some((f) => f.at.every((p) => Math.abs(local(p)[1]) < 0.4) && f.at.some((p) => local(p)[0] > 2 && local(p)[0] < 8))).toBe(false);
      expect(opened.coping.length).toBeLessThan(closed.coping.length);
    }
  });
});
