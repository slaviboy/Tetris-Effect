import { describe, expect, it } from 'vitest';
import { EDGE, LAND_FAR, MARGIN, PERIOD, PIXEL, VIEW } from './country';
import { dotPixels, landDots, packed } from './land';
import { HORIZON, columnWidth, landGrid, meshRows } from './landMesh';
import { num, valueOf } from './maths';

describe('the ground under the dots', () => {
  it('reaches from under the window to the horizon, in rows that grow with the distance', () => {
    for (const count of [130, 176, 220]) {
      const rows = meshRows(count);
      expect(rows.length).toBe(count);
      // It begins behind the board's plane, where the tunnel's wall is drawn, and below the picture.
      expect(rows[0]).toBeGreaterThan(0.7);
      expect(rows[0]).toBeLessThan(1);
      expect(rows[rows.length - 1]! + VIEW).toBeCloseTo(HORIZON, 3);
      for (let i = 1; i < rows.length; i++) expect(rows[i]).toBeGreaterThan(rows[i - 1]!);
      // Where the hills stand no row is wider than their spurs.
      for (let i = 1; i < rows.length; i++) if (rows[i]! < 420) expect(rows[i]! - rows[i - 1]!).toBeLessThan((9 * 220) / count);
    }
  });

  it('ends inside the dome of the sky, at every angle of the picture', () => {
    expect(HORIZON * Math.hypot(1, EDGE)).toBeLessThan(1500 * 1.2);
  });

  it('stands still in the country: its columns come round with it', () => {
    for (const d of [VIEW + 1, 60, 200, 640, HORIZON]) {
      for (const columns of [198, 320]) {
        const w = columnWidth(d, columns);
        expect(Math.abs(PERIOD / w - Math.round(PERIOD / w))).toBeLessThan(1e-9);
        expect(((columns - 2) / 2) * w).toBeGreaterThanOrEqual(EDGE * d + MARGIN - 1e-6);
      }
    }
  });

  it('is one whole sheet', () => {
    const g = landGrid(30, 50);
    const index = g.getIndex()!;
    const corners = g.getAttribute('position');
    expect(index.count).toBe(29 * 49 * 6);
    const used = new Set(index.array);
    expect(used.size).toBe(corners.count);
    expect(Math.max(...used)).toBe(corners.count - 1);
    g.dispose();
  });
});

describe('the dots of the land', () => {
  const COUNT = 60_000;
  const p = { thickest: 110, rows: 0.88, dotSize: 1.2 };
  const { positions, sizes, extra } = landDots(COUNT, p);
  const depths = Array.from({ length: COUNT }, (_, i) => positions[i * 3 + 1]! + VIEW);

  it('lie from close by to the far hills, each on its own stretch of the line', () => {
    for (let i = 0; i < COUNT; i += 7) {
      expect(positions[i * 3]).toBeGreaterThanOrEqual(0);
      expect(positions[i * 3]).toBeLessThan(1);
      expect(depths[i]).toBeGreaterThan(VIEW);
      expect(depths[i]).toBeLessThan(LAND_FAR + VIEW + 1);
      const stretch = 1 / positions[i * 3 + 2]!;
      expect(stretch / 2).toBeGreaterThan(EDGE * depths[i]! + MARGIN);
      expect(sizes[i]).toBeGreaterThan(0);
    }
    const inRows = Array.from({ length: COUNT }, (_, i) => extra[i * 4 + 1]!).filter((x) => x === 1).length;
    expect(inRows / COUNT).toBeCloseTo(p.rows, 1);
  });

  it('look smaller the further away they are, but never too small to see', () => {
    expect(dotPixels(VIEW + 1.2)).toBeCloseTo(7.1, 1);
    for (let d = VIEW + 2; d < 600; d += 11) expect(dotPixels(d)).toBeLessThan(dotPixels(d - 0.8));
    expect(dotPixels(600)).toBeGreaterThan(2.4);
  });

  it('are as thick as the land takes them to be when it leaves some out', () => {
    for (const [from, to] of [[35, 45], [60, 75], [100, 120], [180, 220], [350, 450]] as const) {
      const there = depths.filter((d) => d >= from && d < to).length;
      // The same number again from the formula: dots a pixel, times the pixels of that strip of ground.
      let sum = 0;
      for (let d = from + 0.5; d < to; d++) {
        const rise = 13;
        const wide = (2 * PIXEL * (EDGE * d + MARGIN + 3)) / d;
        sum += valueOf(packed(num(d), num(rise), COUNT, p.thickest)) * wide * ((rise * PIXEL) / (d * d));
      }
      expect(sum / there).toBeGreaterThan(0.93);
      expect(sum / there).toBeLessThan(1.07);
    }
  });
});
