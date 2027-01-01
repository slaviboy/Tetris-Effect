import { describe, expect, it } from 'vitest';
import { PIECE_TYPES, type Rotation } from '../pieces/pieces';
import { gridOf, type Grid } from './grid';
import { besideOf, boxOf, cellOf, cornersOf, fitsGround, middleOf, moved, outlineOf, pivotOf, spotOf, under, type GridKind, type LatticeKind, type Point } from './lattice';
import { STRIP_BAG } from './latticePieces';

const LATTICES: readonly LatticeKind[] = ['hexagon', 'triangle'];
const KINDS: readonly GridKind[] = ['square', ...LATTICES];
/** Every set of pieces there is, and how wide its well is. */
const SETS: readonly { readonly name: string; readonly kind: LatticeKind; readonly grid: Grid; readonly width: number }[] = [
  { name: 'hexagons', kind: 'hexagon', grid: gridOf('hexagon'), width: 11 },
  { name: 'triangles', kind: 'triangle', grid: gridOf('triangle'), width: 16 },
  { name: 'strips of triangles', kind: 'triangle', grid: gridOf('triangle', 'strips'), width: 12 },
];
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
    for (const { name, kind, grid } of SETS) {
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
        expect(reached.size, `${name} ${type} ${r}`).toBe(cells.length);
      }
    }
  });

  it('keep their shape when they go to the side, turn or fall', () => {
    const shape = (kind: LatticeKind, cells: readonly { x: number; y: number }[], x: number): string => {
      const points = cells.map((c) => middleOf(kind, x + c.x, 9 + c.y));
      return points.flatMap((p, i) => points.slice(i + 1).map((q) => distance(p, q).toFixed(3))).sort().join(' ');
    };
    for (const { name, kind, grid } of SETS) {
      for (const type of PIECE_TYPES) {
        const first = shape(kind, grid.cells(type, 0, undefined, 4 * grid.perColumn), 4 * grid.perColumn);
        for (const r of TURNS) for (const column of [2, 3, 4, 5]) expect(shape(kind, grid.cells(type, r, undefined, column * grid.perColumn), column * grid.perColumn), `${name} ${type} ${r}`).toBe(first);
      }
    }
  });

  it('turn by a sixth each time, around a middle that stays where it is', () => {
    for (const { name, kind, grid } of SETS) {
      for (const type of PIECE_TYPES) {
        const x = 4 * grid.perColumn;
        const at = (r: number): Point => middle(grid.cells(type, (r % 6) as Rotation, undefined, x).map((c) => middleOf(kind, x + c.x, 9 + c.y)));
        for (const r of TURNS) expect(distance(at(r), at(r + 1)), `${name} ${type} ${r}`).toBeLessThan(0.62);
      }
    }
  });

  it('come as mirrored pairs where tetrominoes do', () => {
    // The strips have one pair, which comes in over the same column: turned, each goes its own way.
    for (const { name, kind, grid } of SETS.filter((s) => !s.grid.set)) {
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
        expect(look('L', back, true), `${name} J ${r}`).toBe(look('J', r, false));
        // Hexagons have a bend and a clover there instead of a pair.
        if (kind === 'triangle') expect(look('Z', back, true), `${name} S ${r}`).toBe(look('S', r, false));
      }
    }
  });

  it('come in around the middle column, just above the well and no higher than two rows', () => {
    for (const { name, kind, grid, width } of SETS) {
      for (const type of PIECE_TYPES) {
        const at = grid.start(type, undefined, width, 20);
        const cells = grid.cells(type, 0, undefined, at.x);
        const rows = cells.map((c) => at.y + c.y);
        // Six triangles in a strip are three rows high, and so are five or a pair of fours that begin in the middle of a row: they come in with their foot in the well.
        const high = grid.set ? type === 'I' || type === 'Z' : kind === 'triangle' && (type === 'J' || type === 'L');
        expect(Math.min(...rows), `${name} ${type}`).toBe(high ? 19 : 20);
        expect(Math.max(...rows), `${name} ${type}`).toBeLessThanOrEqual(21);
        const where = middle(cells.map((c) => middleOf(kind, at.x + c.x, at.y + c.y)));
        expect(Math.abs(where.x - boxOf(kind, width, 20).width / 2), `${name} ${type}`).toBeLessThan(grid.set ? 0.6 : 0.5);
      }
    }
  });
});

describe('short strips of triangles', () => {
  const grid = gridOf('triangle', 'strips');
  const columnsOf = (type: (typeof PIECE_TYPES)[number], r: Rotation, x: number): number[] => [...new Set(grid.cells(type, r, undefined, x).map((c) => Math.floor((x + c.x) / 2)))].sort();

  it('are one to five triangles in a straight line, and the three comes twice', () => {
    const sizes = STRIP_BAG.map((type) => grid.cells(type, 0, undefined, 6).length);
    expect([...sizes].sort()).toEqual([1, 2, 3, 3, 4, 4, 5]);
    expect(grid.blocks).toBeCloseTo(sizes.reduce((a, b) => a + b, 0) / sizes.length, 9);
    for (const type of STRIP_BAG) {
      // In a strip nobody has more than two neighbours, and their middles go along one line in small steps to both sides of it.
      const at = grid.cells(type, 0, undefined, 6).map((c) => middleOf('triangle', 6 + c.x, 9 + c.y)).sort((p, q) => p.y - q.y);
      at.slice(2).forEach((p, i) => expect(distance(p, at[i] as Point), type).toBeCloseTo(1, 9));
    }
  });

  it('come in upright, all over the same column, and stand in one again after half a turn', () => {
    for (const type of STRIP_BAG) {
      const { x } = grid.start(type, undefined, 12, 13);
      expect(columnsOf(type, 0, x), type).toEqual([2]);
      expect(columnsOf(type, 3, x).length, type).toBe(1);
      // In between they lie across two columns or three, but for a single one.
      for (const r of [1, 2, 4, 5] as const) expect(columnsOf(type, r, x).length, `${type} ${r}`).toBeLessThanOrEqual(3);
    }
  });

  it('put their other end down after half a turn: every one can stand on both kinds of slope', () => {
    const foot = (type: (typeof PIECE_TYPES)[number], r: Rotation): boolean => {
      const cells = grid.cells(type, r, undefined, 6);
      const lowest = cells.reduce((a, b) => (middleOf('triangle', 6 + a.x, 9 + a.y).y < middleOf('triangle', 6 + b.x, 9 + b.y).y ? a : b));
      return Math.abs(lowest.x % 2) === 0;
    };
    for (const type of ['J', 'T', 'I'] as const) expect(foot(type, 3), type).toBe(!foot(type, 0));
    // Strips of two and four are the same again; of the two fours one fits each slope, and the two fits both.
    expect(foot('S', 0)).toBe(!foot('Z', 0));
    expect(foot('O', 1)).toBe(!foot('O', 0));
  });

  it('fit the ground or do not: a cell under every one of theirs has to be taken', () => {
    // ▷ is the upper one in column 0, which slopes down to the right, and the lower one in column 1.
    expect([under('triangle', { x: 0, y: 4 }), under('triangle', { x: 1, y: 4 }), under('triangle', { x: 2, y: 4 }), under('triangle', { x: 3, y: 4 })]).toEqual([{ x: 1, y: 4 }, { x: 0, y: 3 }, { x: 3, y: 3 }, { x: 2, y: 4 }]);
    expect(under('hexagon', { x: 3, y: 4 })).toEqual({ x: 3, y: 3 });
    const filled = new Set(['1,0', '0,0']);
    const isFilled = (x: number, y: number): boolean => filled.has(`${x},${y}`);
    expect(fitsGround('triangle', [{ x: 1, y: 1 }, { x: 0, y: 1 }], isFilled)).toBe(true);
    expect(fitsGround('triangle', [{ x: 0, y: 1 }], isFilled)).toBe(false);
    expect(fitsGround('triangle', [{ x: 2, y: 0 }], isFilled)).toBe(true);
    expect(fitsGround('triangle', [{ x: 3, y: 0 }], isFilled)).toBe(false);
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
