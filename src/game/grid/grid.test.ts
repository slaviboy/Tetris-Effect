import { describe, expect, it } from 'vitest';
import { PIECE_TYPES, type PieceType, type Rotation } from '../pieces/pieces';
import { gridOf, type Grid } from './grid';
import { COLUMN, besideOf, boxOf, cellOf, cornersOf, fitsGround, middleOf, moved, outlineOf, pivotOf, pointsRight, type GridKind, type LatticeKind, type Point } from './lattice';
import { SHORT_BAG } from './latticePieces';

const LATTICES: readonly LatticeKind[] = ['hexagon', 'triangle'];
/** Every kind of well, those of triangles in both ways they can lie. */
const WELLS: readonly { readonly kind: GridKind; readonly width: number; readonly fold: 0 | 1 }[] = [
  { kind: 'square', width: 10, fold: 0 },
  { kind: 'hexagon', width: 11, fold: 0 },
  { kind: 'triangle', width: 8, fold: 0 },
  { kind: 'triangle', width: 8, fold: 1 },
];
/** Every set of pieces there is. */
const SETS: readonly { readonly name: string; readonly kind: LatticeKind; readonly grid: Grid; readonly width: number }[] = [
  { name: 'hexagons', kind: 'hexagon', grid: gridOf('hexagon'), width: 11 },
  { name: 'long triangles', kind: 'triangle', grid: gridOf('triangle', 'long'), width: 8 },
  { name: 'short triangles', kind: 'triangle', grid: gridOf('triangle', 'short'), width: 8 },
];
const TURNS: readonly Rotation[] = [0, 1, 2, 3, 4, 5];
const distance = (p: Point, q: Point): number => Math.hypot(p.x - q.x, p.y - q.y);
const middle = (points: readonly Point[]): Point => ({ x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length });
/** A place for a piece in column `x`. One of triangles has to be at a triangle that points to the left. */
const placeIn = (kind: LatticeKind, x: number, y = 10): Point => ({ x, y: kind === 'triangle' ? y + (x % 2) : y });

describe('the lattice', () => {
  it('knows the cell of every middle', () => {
    for (const kind of LATTICES) {
      const origin = middleOf(kind, 0, 0);
      for (let y = 0; y < 6; y++) for (let x = 0; x < 9; x++) {
        // From its middle back to thirds of a step. The first triangle's own middle is two of them beside its tip.
        const at = middleOf(kind, x, y);
        const b = Math.round(((at.x - origin.x) / COLUMN) * 3) + (kind === 'triangle' ? 2 : 0);
        const a = Math.round((at.y - origin.y) * 3 - b / 2);
        expect(cellOf(kind, [a, b]), `${kind} ${x},${y}`).toEqual({ x, y });
      }
    }
  });

  it('puts the points a piece turns around where the lattice has points', () => {
    for (const kind of LATTICES) {
      for (let x = 0; x < 8; x++) {
        const at = placeIn(kind, x, 4);
        const here = pivotOf(kind, at.x, at.y);
        for (const by of [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]] as const) {
          const d = moved(kind, x, by);
          expect(pivotOf(kind, at.x + d.x, at.y + d.y), `${kind} ${x} ${by}`).toEqual([here[0] + 3 * by[0], here[1] + 3 * by[1]]);
        }
      }
    }
  });

  it('knows who stands beside whom, and is asked the other way round it says the same', () => {
    for (const { kind, fold } of WELLS) {
      const corners = (c: Point): Point[] => {
        const at = middleOf(kind, c.x, c.y, fold);
        return cornersOf(kind, pointsRight(c.x, c.y, fold)).map((p) => ({ x: at.x + p.x, y: at.y + p.y }));
      };
      for (let x = 3; x < 8; x++) {
        const near = besideOf(kind, x, 5, fold);
        const mine = corners({ x, y: 5 });
        expect(near.length).toBe(mine.length);
        near.forEach((c, side) => {
          expect(besideOf(kind, c.x, c.y, fold)).toContainEqual({ x, y: 5 });
          // The two share the whole side: both of its corners.
          for (const p of [mine[side] as Point, mine[(side + 1) % near.length] as Point]) expect(Math.min(...corners(c).map((q) => distance(p, q))), `${kind} ${fold} ${x} side ${side}`).toBeLessThan(1e-9);
        });
      }
    }
  });

  it('fills the box of the well: no cell reaches out, and the outermost ones touch its edge', () => {
    for (const { kind, width, fold } of WELLS) {
      const rows = 8;
      const box = boxOf(kind, width, rows);
      const points: Point[] = [];
      for (let y = 0; y < rows; y++) for (let x = 0; x < width; x++) {
        const at = middleOf(kind, x, y, fold);
        points.push(...cornersOf(kind, pointsRight(x, y, fold)).map((c) => ({ x: at.x + c.x, y: at.y + c.y })));
      }
      expect(Math.min(...points.map((p) => p.x))).toBeCloseTo(0, 9);
      expect(Math.min(...points.map((p) => p.y))).toBeCloseTo(0, 9);
      expect(Math.max(...points.map((p) => p.x))).toBeCloseTo(box.width, 9);
      expect(Math.max(...points.map((p) => p.y))).toBeCloseTo(box.height, 9);
    }
  });

  it('draws one line around the well, open at the top, that follows the shape of the cells', () => {
    /** How high a line that goes across is at `x`. */
    const heightAt = (line: readonly Point[], x: number): number => {
      const i = line.findIndex((p, k) => {
        const before = line[k - 1] ?? p;
        return Math.abs(p.x - before.x) > 1e-9 && Math.min(p.x, before.x) <= x && Math.max(p.x, before.x) >= x;
      });
      const [p, q] = [line[i - 1] as Point, line[i] as Point];
      return p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x);
    };
    for (const { kind, width, fold } of WELLS) {
      for (const rows of [6, 7]) {
        const { wall, top } = outlineOf(kind, width, rows, fold);
        const box = boxOf(kind, width, rows);
        // From the right wall down, along the floor, up on the left, and back over the top.
        expect((wall[0] as Point).x, kind).toBeGreaterThan(box.width * 0.9);
        expect((wall[wall.length - 1] as Point).x, kind).toBeLessThan(box.width * 0.1);
        expect(Math.min(...wall.map((p) => p.y))).toBeCloseTo(0, 9);
        // The walls of triangles always end at the same height; the last row may end half a cell lower there.
        for (const [end, last] of [[wall[0], top[top.length - 1]], [wall[wall.length - 1], top[0]]] as const) {
          expect((end as Point).x - (last as Point).x, kind).toBeCloseTo(0, 9);
          expect((end as Point).y - (last as Point).y, `${kind} ${fold}`).toBeCloseTo(kind === 'triangle' && (fold + rows) % 2 === 1 ? 0.5 : 0, 9);
        }
        // It goes right under the cells of the first row and right over those of the last.
        const gap = kind === 'triangle' ? 1 / 3 : 0.5;
        for (let x = 0; x < width; x++) {
          const [low, high] = [middleOf(kind, x, 0, fold), middleOf(kind, x, rows - 1, fold)];
          expect(low.y - heightAt(wall, low.x), `${kind} ${fold} ${x}`).toBeCloseTo(gap, 6);
          expect(heightAt(top, high.x) - high.y, `${kind} ${fold} ${x}`).toBeCloseTo(gap, 6);
        }
      }
    }
    expect(outlineOf('square', 10, 20).wall.length).toBe(4);
    // On its way from one fold to the other the floor of triangles has as many points, each halfway when it is halfway.
    const [from, to, half] = [0, 1, 0.5].map((fold) => outlineOf('triangle', 8, 28, fold).wall) as [readonly Point[], readonly Point[], readonly Point[]];
    expect([from.length, to.length, half.length]).toEqual([11, 11, 11]);
    half.forEach((p, i) => expect(distance(p, middle([from[i] as Point, to[i] as Point]))).toBeLessThan(1e-9));
  });

  it('keeps the shape of what comes down by one row when a well of triangles folds', () => {
    for (const fold of [0, 1]) for (const [x, y] of [[0, 3], [1, 3], [1, 4], [5, 9]] as const) {
      expect(pointsRight(x, y - 1, 1 - fold)).toBe(pointsRight(x, y, fold));
      const before = middleOf('triangle', x, y, fold);
      expect(middleOf('triangle', x, y - 1, 1 - fold)).toEqual({ x: before.x, y: before.y - 0.5 });
      // What stays in its row turns round, about the middle of its column.
      expect(pointsRight(x, y, 1 - fold)).toBe(!pointsRight(x, y, fold));
      const after = middleOf('triangle', x, y, 1 - fold);
      expect(after.y).toBe(before.y);
      expect((after.x + before.x) / 2).toBeCloseTo((x + 0.5) * COLUMN, 9);
    }
  });
});

describe('pieces of hexagons and triangles', () => {
  it('hang together, whatever way they are turned and in every column', () => {
    for (const { name, kind, grid } of SETS) {
      for (const type of PIECE_TYPES) for (const r of TURNS) for (const column of [3, 4]) {
        const at = placeIn(kind, column);
        const cells = grid.cells(type, r, undefined, at.x).map((c) => ({ x: at.x + c.x, y: at.y + c.y }));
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
    for (const { name, kind, grid } of SETS) {
      const shape = (type: PieceType, r: Rotation, x: number, fold = 0): string => {
        const at = placeIn(kind, x);
        const points = grid.cells(type, r, undefined, at.x).map((c) => middleOf(kind, at.x + c.x, at.y + fold + c.y, fold));
        return points.flatMap((p, i) => points.slice(i + 1).map((q) => distance(p, q).toFixed(3))).sort().join(' ');
      };
      for (const type of PIECE_TYPES) {
        const first = shape(type, 0, 4);
        for (const r of TURNS) for (const column of [2, 3, 4, 5]) expect(shape(type, r, column), `${name} ${type} ${r}`).toBe(first);
        // And in a well of triangles that lies the other way.
        if (kind === 'triangle') for (const column of [3, 4]) expect(shape(type, 1, column, 1), `${name} ${type}`).toBe(first);
      }
    }
  });

  it('turn by a sixth each time, around a middle that stays where it is', () => {
    for (const { name, kind, grid } of SETS) {
      for (const type of PIECE_TYPES) {
        const { x, y } = placeIn(kind, 4);
        const at = (r: number): Point => middle(grid.cells(type, (r % 6) as Rotation, undefined, x).map((c) => middleOf(kind, x + c.x, y + c.y)));
        for (const r of TURNS) expect(distance(at(r), at(r + 1)), `${name} ${type} ${r}`).toBeLessThan(0.62);
      }
    }
  });

  it('come as mirrored pairs where tetrominoes do', () => {
    // The short ones have one pair, which comes in over the same column: turned, each goes its own way.
    for (const { name, kind, grid } of SETS.filter((s) => s.grid.set !== 'short')) {
      const at = placeIn(kind, 4);
      const width = boxOf(kind, kind === 'hexagon' ? 9 : 8, 12).width;
      const look = (type: 'S' | 'Z' | 'J' | 'L', r: Rotation, mirrored: boolean): string =>
        grid
          .cells(type, r, undefined, at.x)
          .map((c) => middleOf(kind, at.x + c.x, at.y + c.y))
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

  it('come in around the middle column and just above the well, all of them where they can be seen', () => {
    for (const { name, kind, grid, width } of SETS) for (const fold of kind === 'triangle' ? [0, 1] : [0]) {
      for (const type of PIECE_TYPES) {
        const at = grid.start(type, undefined, width, 20, fold);
        const cells = grid.cells(type, 0, undefined, at.x);
        const rows = cells.map((c) => at.y + c.y);
        const [low, high] = [Math.min(...rows), Math.max(...rows)];
        const of = `${name} ${type} ${fold}`;
        if (kind === 'triangle') {
          // Its place is at a triangle that points to the left.
          expect(pointsRight(at.x, at.y, fold), of).toBe(false);
          // Above the well is room for two triangles, four rows. What does not get into it begins with its foot in the well.
          expect(high, of).toBeLessThanOrEqual(23);
          expect(low, of).toBeGreaterThanOrEqual(high - low > 2 ? 18 : 20);
          expect(low, of).toBeLessThanOrEqual(21);
        } else expect([low, high <= 21], of).toEqual([20, true]);
        const where = middle(cells.map((c) => middleOf(kind, at.x + c.x, at.y + c.y, fold)));
        expect(Math.abs(where.x - boxOf(kind, width, 20).width / 2), of).toBeLessThan(grid.set === 'short' ? 0.6 : 0.5);
      }
    }
  });
});

describe('short strips of triangles', () => {
  const grid = gridOf('triangle', 'short');
  const columnsOf = (type: PieceType, r: Rotation, x: number): number[] => [...new Set(grid.cells(type, r, undefined, x).map((c) => x + c.x))].sort();

  it('are one to five triangles in a straight line, and the three comes twice', () => {
    const sizes = SHORT_BAG.map((type) => grid.cells(type, 0, undefined, 6).length);
    expect([...sizes].sort()).toEqual([1, 2, 3, 3, 4, 4, 5]);
    expect(grid.blocks).toBeCloseTo(sizes.reduce((a, b) => a + b, 0) / sizes.length, 9);
    for (const type of SHORT_BAG) {
      // In a strip nobody has more than two neighbours, and their middles go along one line in small steps to both sides of it.
      const at = grid.cells(type, 0, undefined, 6).map((c) => middleOf('triangle', 6 + c.x, 10 + c.y)).sort((p, q) => p.y - q.y);
      at.slice(2).forEach((p, i) => expect(distance(p, at[i] as Point), type).toBeCloseTo(1, 9));
    }
  });

  it('come in upright, all over the same column, and stand in one again after half a turn', () => {
    for (const type of SHORT_BAG) {
      const { x } = grid.start(type, undefined, 8, 28);
      expect(columnsOf(type, 0, x), type).toEqual([3]);
      expect(columnsOf(type, 3, x).length, type).toBe(1);
      // In between they lie across two columns or three, but for a single one.
      for (const r of [1, 2, 4, 5] as const) expect(columnsOf(type, r, x).length, `${type} ${r}`).toBeLessThanOrEqual(3);
    }
  });

  it('put their other end down after half a turn: every one can stand on both kinds of slope', () => {
    const foot = (type: PieceType, r: Rotation): boolean => {
      const lowest = grid.cells(type, r, undefined, 6).reduce((a, b) => (a.y < b.y ? a : b));
      return pointsRight(6 + lowest.x, 10 + lowest.y);
    };
    for (const type of ['J', 'T', 'I'] as const) expect(foot(type, 3), type).toBe(!foot(type, 0));
    // Strips of two and four are the same again; of the two fours one fits each slope, and the two fits both.
    expect(foot('S', 0)).toBe(!foot('Z', 0));
    expect(foot('O', 1)).toBe(!foot('O', 0));
  });

  it('fit the ground or do not: the cell under every one of theirs has to be taken', () => {
    const filled = new Set(['1,0', '0,0']);
    const isFilled = (x: number, y: number): boolean => filled.has(`${x},${y}`);
    expect(fitsGround([{ x: 1, y: 1 }, { x: 1, y: 2 }], isFilled)).toBe(true);
    expect(fitsGround([{ x: 0, y: 2 }], isFilled)).toBe(false);
    expect(fitsGround([{ x: 2, y: 0 }], isFilled)).toBe(true);
    expect(fitsGround([{ x: 3, y: 1 }], isFilled)).toBe(false);
  });
});

describe('ways to go', () => {
  it('lead one column to the side and half a cell up or down, along the row first', () => {
    for (const { name, kind, grid } of SETS) {
      // In a well of triangles that lies the other way odd columns have even rows.
      for (const x of [3, 4]) for (const y of kind === 'triangle' ? [10, 11] : [10]) for (const dir of [-1, 1]) {
        const ways = grid.aside('T', 0, undefined, x, y, dir);
        expect(ways.map((w) => w.dx), name).toEqual([dir, dir]);
        // Rows of triangles are half as high: there a step along the row is one down or one up, and then one up or one down.
        const along = kind === 'triangle' ? (y % 2 === 0 ? [-1, 1] : [1, -1]) : x % 2 === 0 ? [0, -1] : [0, 1];
        expect(ways.map((w) => w.dy), `${name} ${x},${y}`).toEqual(along);
        // There and back again is where it was.
        const way = ways[0]!;
        const back = grid.aside('T', 0, undefined, x + way.dx, y + way.dy, -dir)[0]!;
        expect([back.dx + way.dx, back.dy + way.dy], name).toEqual([0, 0]);
      }
    }
  });

  it('let triangles through only where what they pass over is free as well', () => {
    const grid = gridOf('triangle');
    expect(grid.fall).toBe(2);
    // Three stand in a column. Once they have fallen they take three cells, and they have passed the one over those.
    const rows = grid.cells('T', 0, undefined, 8).map((c) => c.y);
    expect(rows).toEqual([-1, 0, 1]);
    expect([...new Set(grid.below('T', 0, undefined, 8).map((c) => c.y))].sort((a, b) => a - b)).toEqual([-1, 0, 1, 2]);
    // To the side each passes over the one it shares a side with both before and after.
    const own = grid.cells('J', 0, undefined, 8)[0]!;
    for (const way of grid.aside('J', 0, undefined, 8, 10, 1)) {
      expect(way.cells.length).toBe(2);
      const [to, over] = way.cells.map((c) => ({ x: 8 + way.dx + c.x, y: 10 + way.dy + c.y })) as [Point, Point];
      for (const end of [{ x: 8 + own.x, y: 10 + own.y }, to]) expect(besideOf('triangle', end.x, end.y)).toContainEqual(over);
    }
    expect([gridOf('hexagon').fall, gridOf('hexagon').below('T', 0, undefined, 5).length]).toEqual([1, 4]);
  });
});
