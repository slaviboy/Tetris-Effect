import { describe, expect, it } from 'vitest';
import { cornersOf, outlineOf, middleOf, type Point } from '../../game/grid/lattice';
import { gridOf } from '../../game/grid/grid';
import { PIECE_TYPES } from '../../game/pieces/pieces';
import type { Rotation } from '../../game/pieces/pieces';
import { along, edgesAround, rounded } from './outlines';
import { Band, INSIDE, Morph, createBar, createPlate, createSheet } from './lineGeometry';
import { blockCorners, createPrism, createShapeBlock } from './prism';
import { APOTHEM } from '../materials/blockShape';
import { BLOCK_GEOMETRIES } from './blockLibrary';

const LATTICES = ['hexagon', 'triangle'] as const;

/** Twice the area inside a closed line, negative when it goes clockwise. */
const turning = (line: readonly Point[]): number => line.reduce((sum, a, i) => {
  const b = line[(i + 1) % line.length] as Point;
  return sum + a.x * b.y - a.y * b.x;
}, 0);

const inside = (p: Point, line: readonly Point[]): boolean => line.reduce((odd, a, i) => {
  const b = line[(i + 1) % line.length] as Point;
  return a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x ? !odd : odd;
}, false);

describe('lines around cells', () => {
  it('go once around every piece in every position, clockwise, with all its cells inside', () => {
    for (const kind of LATTICES) {
      const grid = gridOf(kind);
      for (const type of PIECE_TYPES) for (let r = 0; r < 6; r++) for (const x of [4, 6]) {
        const cells = grid.cells(type, r as Rotation, undefined, x).map((c) => ({ x: c.x + x, y: c.y + 10 }));
        const lines = edgesAround(kind, cells);
        expect(lines, `${kind} ${type} ${r}`).toHaveLength(1);
        const line = lines[0] as Point[];
        expect(turning(line)).toBeLessThan(0);
        // As large as its cells together: a hexagon one high, or a triangle with a side of one.
        const one = kind === 'hexagon' ? Math.sqrt(3) / 2 : Math.sqrt(3) / 4;
        expect(-turning(line) / 2).toBeCloseTo(one * cells.length, 6);
        for (const c of cells) expect(inside(middleOf(kind, c.x, c.y), line)).toBe(true);
      }
    }
  });

  it('stay apart around cells that only touch in a corner', () => {
    const lines = edgesAround('square', [{ x: 2, y: 2 }, { x: 3, y: 3 }]);
    expect(lines.map((l) => l.length)).toEqual([4, 4]);
  });

  it('keep their distance everywhere when they are drawn beside their line, in every corner', () => {
    for (const kind of LATTICES) {
      const cells = gridOf(kind).cells('T', 0, undefined, 4);
      const [line] = edgesAround(kind, cells) as [Point[]];
      const round = rounded(line, 0.12, true);
      expect(round.points.length).toBeGreaterThan(line.length * 4);
      for (const p of round.points) {
        expect(Math.hypot(p.outX, p.outY)).toBeCloseTo(1, 9);
        // Out is away from the piece, in is into it.
        expect(inside(along(p, 0.02), line) && !inside(along(p, -0.02), line)).toBe(false);
        const far = along(p, 0.05);
        expect(Math.hypot(far.x - p.x, far.y - p.y)).toBeCloseTo(0.05, 9);
      }
    }
  });
});

describe('the edge of the well', () => {
  const WELLS = [['hexagon', 11, 20, 0], ['triangle', 8, 28, 0], ['triangle', 8, 28, 1], ['triangle', 7, 9, 1]] as const;

  it('is a saw at the sides of a honeycomb, and straight beside triangles with a zigzag below', () => {
    const at = (kind: (typeof LATTICES)[number], cols: number, rows: number): { sides: number; floor: number } => {
      const { wall } = outlineOf(kind, cols, rows);
      const low = Math.min(...wall.map((p) => p.y));
      return { sides: wall.filter((p) => p.y > low + 1.1).length, floor: wall.filter((p) => p.y <= low + 1.1).length };
    };
    const honeycomb = at('hexagon', 11, 20);
    expect(honeycomb.sides).toBeGreaterThan(70);
    const triangles = at('triangle', 8, 28);
    // The two upper ends of straight walls, and nothing between them and the floor.
    expect(triangles.sides).toBe(2);
    expect(triangles.floor).toBe(9);
  });

  it('becomes a bar with faces all around, and a plate that fills it', () => {
    for (const [kind, cols, rows, fold] of WELLS) {
      const { wall, top } = outlineOf(kind, cols, rows, fold);
      const line = rounded(wall, 0.14, false, 0.05);
      const bar = createBar(line, { near: 0.05, far: 0.125, back: 0.16, front: 0.24 });
      const at = bar.getAttribute('position');
      for (const v of at.array) expect(Number.isFinite(v)).toBe(true);
      // Nothing of it reaches into the cells.
      const edge = [...wall, ...top.slice(1, -1)];
      for (let i = 0; i < at.count; i++) expect(inside({ x: at.getX(i), y: at.getY(i) }, edge)).toBe(false);
      const plates = [createPlate(edge, 12, 24), ...(kind === 'triangle' ? [createSheet(wall.slice(1, -1).reverse(), top, 12, 24)] : [])];
      for (const plate of plates) {
        const points = plate.getAttribute('position');
        const index = plate.index as NonNullable<typeof plate.index>;
        let area = 0;
        for (let i = 0; i < index.count; i += 3) {
          const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
          area += ((points.getX(b) - points.getX(a)) * (points.getY(c) - points.getY(a)) - (points.getY(b) - points.getY(a)) * (points.getX(c) - points.getX(a))) / 2;
        }
        // The walls of triangles go on beside a last row that is lower there: no glass is needed between them.
        const beside = kind === 'triangle' ? 0.5 * (wall[0]!.y - top[top.length - 1]!.y + wall[wall.length - 1]!.y - top[0]!.y) * (Math.sqrt(3) / 2) : 0;
        expect(area + (plate === plates[0] ? 0 : beside), `${kind} ${fold}`).toBeCloseTo(-turning(edge) / 2, 4);
        plate.dispose();
      }
      bar.dispose();
    }
  });

  it('of triangles folds over without a break: flat halfway, and then as if it had been made that way', () => {
    const made = (fold: number): readonly [ReturnType<typeof createBar>, ReturnType<typeof createSheet>] => {
      const { wall, top } = outlineOf('triangle', 8, 28, fold);
      return [createBar(rounded(wall, 0.14, false, 0.05), { near: 0.05, far: 0.125, back: 0.16, front: 0.24 }), createSheet(wall.slice(1, -1).reverse(), top, 12, 24)];
    };
    const floorOf = (g: ReturnType<typeof createBar>): number[] => {
      const at = g.getAttribute('position');
      return Array.from({ length: at.count }, (_, i) => at.getY(i)).filter((y) => y < 3);
    };
    made(1).forEach((other, i) => {
      const end = { position: Array.from(other.getAttribute('position').array), normal: Array.from(other.getAttribute('normal').array) };
      const morph = new Morph(made(0)[i] as ReturnType<typeof createBar>, other);
      const spread = (): number => Math.max(...floorOf(morph.geometry)) - Math.min(...floorOf(morph.geometry));
      expect(spread()).toBeGreaterThanOrEqual(0.5);
      morph.set(0.5);
      // What is left of a bar is how thick it is.
      expect(spread()).toBeLessThan(i === 0 ? 0.3 : 1e-6);
      morph.set(1);
      expect(spread()).toBeGreaterThanOrEqual(0.5);
      for (const name of ['position', 'normal'] as const) {
        const now = morph.geometry.getAttribute(name).array;
        expect(Math.max(...end[name].map((v, k) => Math.abs(v - (now[k] as number)))), name).toBeLessThan(1e-6);
      }
      morph.geometry.dispose();
    });
  });
});

describe('the band of a landing outline', () => {
  it('takes lines until it is full, and begins anew', () => {
    const band = new Band(100, -0.2, 0.04);
    expect(band.empty).toBe(true);
    const line = rounded((edgesAround('hexagon', [{ x: 2, y: 2 }]) as [Point[]])[0], 0.15, true);
    band.add(line, 1);
    band.commit();
    expect(band.empty).toBe(false);
    expect(band.geometry.drawRange.count).toBe(line.points.length * 6);
    const across = band.geometry.getAttribute('across');
    expect([across.getX(0), across.getX(1), across.getY(0)].map((v) => Math.round(v * 1000) / 1000)).toEqual([-0.2, 0.04, 1]);
    for (let i = 0; i < 5; i++) band.add(line, 1);
    band.commit();
    expect(band.geometry.drawRange.count).toBeLessThanOrEqual(100 * 6);
    band.clear();
    expect(band.empty).toBe(true);
    band.geometry.dispose();
  });

  it('can be filled, cell by cell, beside the lines of the same band', () => {
    const band = new Band(40, -0.2, 0.04);
    for (const kind of LATTICES) {
      band.clear();
      const corners = cornersOf(kind).map((p) => ({ x: p.x + 3, y: p.y + 1 }));
      band.fill(corners, 0.4);
      band.add(rounded((edgesAround(kind, [{ x: 2, y: 2 }]) as [Point[]])[0], 0.15, true), 1);
      band.commit();
      const across = band.geometry.getAttribute('across');
      const at = band.geometry.getAttribute('position');
      const index = band.geometry.getIndex()!;
      // Triangles that cover the cell exactly, marked as its inside.
      let area = 0;
      for (let i = 0; i < (corners.length - 2) * 3; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => index.getX(i + k)) as [number, number, number];
        for (const k of [a, b, c]) expect([across.getX(k), Math.round(across.getY(k) * 100) / 100], kind).toEqual([INSIDE, 0.4]);
        area += Math.abs((at.getX(b) - at.getX(a)) * (at.getY(c) - at.getY(a)) - (at.getY(b) - at.getY(a)) * (at.getX(c) - at.getX(a))) / 2;
      }
      expect(area, kind).toBeCloseTo(Math.abs(turning(corners)) / 2, 5);
      // The line that follows does not touch its corners.
      expect(index.getX((corners.length - 2) * 3), kind).toBeGreaterThanOrEqual(corners.length);
    }
    // Where there is no room left it is left out.
    band.clear();
    for (let i = 0; i < 60; i++) band.fill(cornersOf('triangle'), 1);
    band.commit();
    expect(band.geometry.drawRange.count).toBe(20 * 3);
    band.geometry.dispose();
  });
});

describe('blocks that are no cubes', () => {
  it('fill their cell but for the gap to the next, as deep as a cube, and are closed', () => {
    for (const kind of LATTICES) {
      const g = createShapeBlock(kind, 'soft');
      const at = g.getAttribute('position');
      const normal = g.getAttribute('normal');
      const corners = blockCorners(kind);
      const sides = corners.map((a, i) => {
        const b = corners[(i + 1) % corners.length] as Point;
        const length = Math.hypot(b.x - a.x, b.y - a.y);
        return { x: (b.y - a.y) / length, y: -(b.x - a.x) / length };
      });
      let [deep, wide] = [0, 0];
      for (let i = 0; i < at.count; i++) {
        deep = Math.max(deep, Math.abs(at.getZ(i)));
        for (const n of sides) wide = Math.max(wide, n.x * at.getX(i) + n.y * at.getY(i));
        expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 5);
      }
      expect(deep).toBeCloseTo(0.47, 6);
      expect(wide, kind).toBeCloseTo(APOTHEM[kind], 6);
      // Every face looks away from the middle: the triangles go round the right way.
      const index = g.index as NonNullable<typeof g.index>;
      let volume = 0;
      for (let i = 0; i < index.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => index.getX(i + k)).map((v) => [at.getX(v), at.getY(v), at.getZ(v)] as const) as [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
        const out = a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
        expect(out, kind).toBeGreaterThan(-1e-9);
        volume += out / 6;
      }
      const full = Math.abs(turning(corners) / 2) * 0.94;
      expect(volume).toBeLessThan(full);
      expect(volume).toBeGreaterThan(full * 0.9);
      g.dispose();
    }
  });

  it('exist for every block design', () => {
    for (const kind of LATTICES) for (const design of BLOCK_GEOMETRIES) {
      const g = createShapeBlock(kind, design);
      for (const v of g.getAttribute('position').array) expect(Number.isFinite(v)).toBe(true);
      expect(g.boundingSphere?.radius ?? 0).toBeGreaterThan(0.3);
      g.dispose();
    }
  });

  it('can be cut flat instead of round', () => {
    const g = createPrism(blockCorners('hexagon'), { radius: 0.07, steps: 1, depth: 1, flat: true });
    expect(g.index).toBeNull();
    g.dispose();
  });
});
