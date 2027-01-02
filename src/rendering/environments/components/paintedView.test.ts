import { describe, expect, it } from 'vitest';
import { metresOf, paintedView } from './paintedView';

const PICTURE = { side: 1, from: -0.42, to: 0.2, wide: 4096, high: 1270 } as const;
const view = paintedView(PICTURE, { eye: [0, 0.54, 31], reach: [20, 60_000] });

/** What `coded` in `scripts/baked-view.ts` writes: the logarithm of a distance in thirteen bits. */
const coded = (metres: number, reach: readonly [number, number]): readonly [number, number] => {
  const v = Math.min(65535, Math.max(0, Math.round((Math.log(metres / reach[0]) / Math.log(reach[1] / reach[0])) * 8191) * 8));
  return [v >> 8, v & 255];
};

describe('a painted view', () => {
  it('reads the distances that the builder wrote', () => {
    for (const metres of [20.5, 60, 97, 412, 2600, 40_000]) expect(metresOf(...coded(metres, [20, 60_000]), [20, 60_000]) / metres).toBeCloseTo(1, 2);
    expect(metresOf(...coded(3, [20, 60_000]), [20, 60_000])).toBe(20);
  });

  it('stands round the eye without a gap, the picture ahead', () => {
    const shape = view.walls(1500);
    const at = shape.getAttribute('position');
    const spot = shape.getAttribute('uv');
    const ahead: number[] = [];
    const corners = new Map<string, number>();
    for (let k = 0; k < at.count; k++) {
      const [x, y, z] = [at.getX(k), at.getY(k), at.getZ(k)];
      if (Math.abs(z + 1500) < 1e-3 && Math.abs(x) <= 1500.001) ahead.push(k);
      if (Math.abs(Math.abs(x) - 1500) < 1e-3 && Math.abs(Math.abs(z) - 1500) < 1e-3) {
        const key = `${Math.round(x)} ${Math.round(y)} ${Math.round(z)}`;
        corners.set(key, (corners.get(key) ?? 0) + 1);
      }
    }
    // Every edge of a wall is the edge of the next one.
    expect([...corners.values()].every((n) => n === 2)).toBe(true);
    expect(corners.size).toBe(4 * 7);
    for (const k of ahead.filter((i) => Math.abs(at.getX(i)) < 1499)) {
      expect(at.getX(k) / 1500).toBeCloseTo((spot.getX(k) * 2 - 1) * PICTURE.side, 5);
      expect(at.getY(k) / 1500).toBeCloseTo(PICTURE.to - spot.getY(k) * (PICTURE.to - PICTURE.from), 5);
    }
    shape.dispose();
  });
});
