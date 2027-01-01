import { describe, expect, it } from 'vitest';
import { PIECE_TYPES, type Rotation } from '../pieces/pieces';
import { gridOf } from './grid';
import { besideOf, boxOf, cellOf, cornersOf, middleOf, moved, outlineOf, pivotOf, spotOf, type GridKind, type LatticeKind, type Point } from './lattice';

const LATTICES: readonly LatticeKind[] = ['hexagon', 'triangle'];
const KINDS: readonly GridKind[] = ['square', ...LATTICES];
const TURNS: readonly Rotation[] = [0, 1, 2, 3, 4, 5];
const WELL: Readonly<Record<GridKind, number>> = { square: 10, hexagon: 11, triangle: 16 };
const distance = (p: Point, q: Point): number => Math.hypot(p.x - q.x, p.y - q.y);
const middle = (points: readonly Point[]): Point => ({ x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length });

describe('the lattice', () => {
  it('knows the middle of every cell, and the cell of every middle', () => {
    for (const kind of LATTICES) {
      for (let y = 0; y < 6; y++) for (let x = 0; x < WELL[kind]; x++) expect(cellOf(kind, spotOf(kind, x, y)), `${kind} ${x},${y}`).toEqual({ x, y });
    }
  });

  it('puts the points a piece turns around where the lattice has points', () => {
    for (const kind of LATTICES) {
      const step = kind === 'triangle' ? 2 : 1;
      for (let x = 0; x < 8 * step; x += step) {
        const here = pivotOf(kind, x, 4);
        for (const by of [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]] as const) {
          const d = moved(kind, x, by);
          expect(pivotOf(kind, x + d.x, 4 + d.y), `${kind} ${x} ${by}`).toEqual([here[0] + 3 * by[0], here[1] + 3 * by[1]]);
        }
      }
    }
  });

  it('knows who stands beside whom, and is asked the other way round it says the same', () => {
    for (const kind of KINDS) {
      for (let x = 3; x < 8; x++) {
        const near = besideOf(kind, x, 5);
        expect(near.length).toBe(cornersOf(kind, x).length);
        near.forEach((c, side) => {
          expect(besideOf(kind, c.x, c.y)).toContainEqual({ x, y: 5 });
          // The two share the whole side: both of its corners.
          const [a, b] = [middleOf(kind, x, 5), middleOf(kind, c.x, c.y)];
          const corners = (at: Point, cx: number): Point[] => cornersOf(kind, cx).map((p) => ({ x: at.x + p.x, y: at.y + p.y }));
          const mine = [corners(a, x)[side] as Point, corners(a, x)[(side + 1) % near.length] as Point];
          for (const p of mine) expect(Math.min(...corners(b, c.x).map((q) => distance(p, q))), `${kind} ${x} side ${side}`).toBeLessThan(1e-9);
        });
      }
    }
  });

  it('fills the box of the well: no cell reaches out, and the lowest and outermost ones touch its edge', () => {
    for (const kind of KINDS) {
      const rows = 7;
      const box = boxOf(kind, WELL[kind], rows);
      const points: Point[] = [];
      for (let y = 0; y < rows; y++) for (let x = 0; x < WELL[kind]; x++) {
        const at = middleOf(kind, x, y);
        points.push(...cornersOf(kind, x).map((c) => ({ x: at.x + c.x, y: at.y + c.y })));
      }
      expect(Math.min(...points.map((p) => p.x))).toBeCloseTo(0, 9);
      expect(Math.min(...points.map((p) => p.y))).toBeCloseTo(0, 9);
      expect(Math.max(...points.map((p) => p.x))).toBeCloseTo(box.width, 9);
      expect(Math.max(...points.map((p) => p.y))).toBeCloseTo(box.height, 9);
    }
  });

  it('draws one line around the well, open at the top, that follows the shape of the cells', () => {
    const length = (line: readonly Point[]): number => line.slice(1).reduce((s, p, i) => s + distance(p, line[i] as Point), 0);
    for (const kind of KINDS) {
      const rows = 6;
      const { wall, top } = outlineOf(kind, WELL[kind], rows);
      const box = boxOf(kind, WELL[kind], rows);
      // From the right wall down, along the floor, up on the left, and back over the top.
      expect((wall[0] as Point).x, kind).toBeGreaterThan(box.width * 0.9);
      expect((wall[wall.length - 1] as Point).x, kind).toBeLessThan(box.width * 0.1);
      expect(distance(wall[0] as Point, top[top.length - 1] as Point), kind).toBeLessThan(1e-9);
      expect(distance(wall[wall.length - 1] as Point, top[0] as Point), kind).toBeLessThan(1e-9);
      expect(Math.min(...wall.map((p) => p.y))).toBeCloseTo(0, 9);
      const sides = { square: 10 + 2 * 6, hexagon: (11 + 2 * 5 + 10 + 2 * 12) / Math.sqrt(3) - 0, triangle: 8 + 2 * 6 }[kind];
      // Hexagons: the last half cell of each wall belongs to the top.
      if (kind === 'hexagon') expect(length(wall)).toBeGreaterThan(sides * 0.7);
      else expect(length(wall), kind).toBeCloseTo(sides, 6);
    }
    expect(outlineOf('square', 10, 20).wall.length).toBe(4);
    expect(outlineOf('triangle', 16, 14).wall.length).toBe(11);
  });
});

describe('pieces of hexagons and triangles', () => {
  it('hang together, whatever way they are turned and in every column', () => {
    for (const kind of LATTICES) {
      const grid = gridOf(kind);
      for (const type of PIECE_TYPES) for (const r of TURNS) for (const column of [3, 4]) {
        const x = column * grid.perColumn;
        const cells = grid.cells(type, r, undefined, x).map((c) => ({ x: x + c.x, y: 5 + c.y }));
        const reached = new Set([0]);
        for (let again = true; again; ) {
          again = false;
          cells.forEach((c, i) => {
            if (reached.has(i)) return;
            if (besideOf(kind, c.x, c.y).some((n) => cells.some((o, k) => reached.has(k) && o.x === n.x && o.y === n.y))) again = Boolean(reached.add(i));
          });
        }
        expect(reached.size, `${kind} ${type} ${r}`).toBe(cells.length);
      }
    }
  });

  it('keep their shape when they go to the side, turn or fall', () => {
    const shape = (kind: LatticeKind, cells: readonly { x: number; y: number }[], x: number): string => {
      const points = cells.map((c) => middleOf(kind, x + c.x, 9 + c.y));
      return points.flatMap((p, i) => points.slice(i + 1).map((q) => distance(p, q).toFixed(3))).sort().join(' ');
    };
    for (const kind of LATTICES) {
      const grid = gridOf(kind);
      for (const type of PIECE_TYPES) {
        const first = shape(kind, grid.cells(type, 0, undefined, 4 * grid.perColumn), 4 * grid.perColumn);
        for (const r of TURNS) for (const column of [2, 3, 4, 5]) expect(shape(kind, grid.cells(type, r, undefined, column * grid.perColumn), column * grid.perColumn), `${kind} ${type} ${r}`).toBe(first);
      }
    }
  });

  it('turn by a sixth each time, around a middle that stays where it is', () => {
    for (const kind of LATTICES) {
      const grid = gridOf(kind);
      for (const type of PIECE_TYPES) {
        const x = 4 * grid.perColumn;
        const at = (r: number): Point => middle(grid.cells(type, (r % 6) as Rotation, undefined, x).map((c) => middleOf(kind, x + c.x, 9 + c.y)));
        for (const r of TURNS) expect(distance(at(r), at(r + 1)), `${kind} ${type} ${r}`).toBeLessThan(0.62);
      }
    }
  });

  it('come as mirrored pairs where tetrominoes do', () => {
    for (const kind of LATTICES) {
      const grid = gridOf(kind);
      const x = 4 * grid.perColumn;
      const wall = 8 * grid.perColumn;
      const width = boxOf(kind, kind === 'hexagon' ? 9 : wall, 12).width;
      const look = (type: 'S' | 'Z' | 'J' | 'L', r: Rotation, mirrored: boolean): string =>
        grid
          .cells(type, r, undefined, x)
          .map((c) => middleOf(kind, x + c.x, 6 + c.y))
          .map((p) => `${(mirrored ? width - p.x : p.x).toFixed(3)},${p.y.toFixed(3)}`)
          .sort()
          .join(' ');
      for (const r of TURNS) {
        const back = ((6 - r) % 6) as Rotation;
        expect(look('L', back, true), `${kind} J ${r}`).toBe(look('J', r, false));
        // Hexagons have a bend and a clover there instead of a pair.
        if (kind === 'triangle') expect(look('Z', back, true), `${kind} S ${r}`).toBe(look('S', r, false));
      }
    }
  });

  it('come in around the middle column, just above the well and no higher than two rows', () => {
    for (const kind of LATTICES) {
      const grid = gridOf(kind);
      const width = WELL[kind];
      for (const type of PIECE_TYPES) {
        const at = grid.start(type, undefined, width, 20);
        const cells = grid.cells(type, 0, undefined, at.x);
        const rows = cells.map((c) => at.y + c.y);
        // A strip of six triangles is three rows high: it begins with its foot in the well.
        expect(Math.min(...rows), `${kind} ${type}`).toBe(kind === 'triangle' && (type === 'J' || type === 'L') ? 19 : 20);
        expect(Math.max(...rows), `${kind} ${type}`).toBeLessThanOrEqual(21);
        const where = middle(cells.map((c) => middleOf(kind, at.x + c.x, at.y + c.y)));
        expect(Math.abs(where.x - boxOf(kind, width, 20).width / 2), `${kind} ${type}`).toBeLessThan(0.5);
      }
    }
  });
});

describe('ways to go', () => {
  it('lead one column to the side and half a cell up or down, along the row first', () => {
    for (const kind of LATTICES) {
      const grid = gridOf(kind);
      for (const column of [3, 4]) for (const dir of [-1, 1]) {
        const x = column * grid.perColumn;
        const ways = grid.aside('T', 0, undefined, x, dir);
        expect(ways.map((w) => w.dx)).toEqual([dir * grid.perColumn, dir * grid.perColumn]);
        expect(ways[0]?.dy).toBe(0);
        expect(Math.abs(ways[1]?.dy ?? 0)).toBe(1);
        // There and back again is where it was.
        const back = grid.aside('T', 0, undefined, x + dir * grid.perColumn, -dir);
        expect(back[0]?.dy).toBe(0);
      }
    }
  });

  it('let triangles through only where what they pass over is free as well', () => {
    const grid = gridOf('triangle');
    const own = grid.cells('T', 0, undefined, 8);
    // Three cells arrive and three are passed; some of those may be the same.
    const below = grid.below('T', 0, undefined, 8);
    expect(own.length).toBe(3);
    expect(below.length).toBe(6);
    // A single ▷ that falls passes the ◁ below it in its column.
    const falling = own.find((c) => (c.x & 1) === 0) as { x: number; y: number };
    const column = (8 + falling.x) >> 1;
    const between = besideOf('triangle', 8 + falling.x, 9 + falling.y).find((n) => n.x >> 1 === column && middleOf('triangle', n.x, n.y).y < middleOf('triangle', 8 + falling.x, 9 + falling.y).y);
    expect(between).toBeDefined();
    expect(below.map((c) => `${8 + c.x},${8 + c.y}`)).toContain(`${between?.x},${between?.y}`);
    expect(gridOf('hexagon').below('T', 0, undefined, 5).length).toBe(4);
  });
});
