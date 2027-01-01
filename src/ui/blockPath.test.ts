import { describe, expect, it } from 'vitest';
import { cornersOf } from '../game/grid/lattice';
import { blockPath, roundedPath } from './blockPath';

/** Every point a path goes through. */
const points = (path: string): { x: number; y: number }[] => [...path.matchAll(/(?:M|L|1 )(-?[\d.]+) (-?[\d.]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));

describe('the outlines of blocks in the menus', () => {
  it('a corner is rounded with an arc of the radius asked for, and begins where that arc touches the side', () => {
    const square = roundedPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], 2);
    expect(square).toBe('M0 2A2 2 0 0 1 2 0L8 0A2 2 0 0 1 10 2L10 8A2 2 0 0 1 8 10L2 10A2 2 0 0 1 0 8Z');
  });

  it('a radius that is too large for a block is as large as fits', () => {
    const square = roundedPath([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }], 50);
    expect(points(square).every((p) => p.x >= 0 && p.x <= 10 && p.y >= 0 && p.y <= 10)).toBe(true);
    expect(square).not.toContain('NaN');
  });

  it('a hexagon and both triangles keep the same distance from every side of their cell', () => {
    for (const [grid, right] of [['hexagon', true], ['triangle', true], ['triangle', false]] as const) {
      const corners = cornersOf(grid, right).map((c) => ({ x: c.x * 20, y: -c.y * 20 }));
      const ends = points(blockPath(grid, right, 20, 1.5, 2));
      expect(ends).toHaveLength(corners.length * 2);
      corners.forEach((a, i) => {
        const b = corners[(i + 1) % corners.length] as typeof a;
        const distance = (p: { x: number; y: number }): number => Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y);
        // The arc of a corner ends on the side that follows it, and the next one begins there.
        expect(distance(ends[i * 2 + 1] as typeof a), `${grid} ${right} side ${i}`).toBeCloseTo(1.5, 2);
        expect(distance(ends[(i * 2 + 2) % ends.length] as typeof a), `${grid} ${right} side ${i}`).toBeCloseTo(1.5, 2);
      });
    }
  });
});
