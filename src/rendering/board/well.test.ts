import { afterEach, describe, expect, it } from 'vitest';
import { CELL_HEIGHT, ROW_HEIGHT, besideOf, type GridKind } from '../../game/grid/lattice';
import { MIRROR_SECONDS, ROWS_ABOVE, TURN_SECONDS, WellMotion, boardFrame, cellSize, cellToWorld, columnUnder, getWell, holdPlace, isTurned, middleOfCells, nextPlace, setWell, wellBox, wellHalf } from './well';

afterEach(() => setWell({ cols: 10, rows: 20, mirrored: false, grid: 'square', fold: 0 }));

describe('the shape of the well', () => {
  it('leaves the ordinary well where it always was', () => {
    expect(cellSize({ cols: 10, rows: 20 })).toBe(1);
    expect(wellHalf({ cols: 10, rows: 20 })).toEqual({ x: 5, y: 10, cell: 1 });
    const half = { x: 5, y: 10, cell: 1 };
    expect(holdPlace(half, false, 1)).toEqual({ x: -7.6, y: 7.9, scale: 0.7 });
    expect(nextPlace(half, false, 5, 2)).toEqual({ x: 7.6, y: 7.9 - 5.5, scale: 0.7 });
    const { width, height, centre, margin, row } = boardFrame(half, false, 5);
    expect(width).toBeCloseTo(19.2, 9);
    expect([height, centre, margin, row]).toEqual([21.2, 0, 1.1, 0]);
    expect(cellToWorld(0, 0).toArray()).toEqual([-4.5, -9.5, 0]);
    expect(cellToWorld(9, 19).toArray()).toEqual([4.5, 9.5, 0]);
  });

  it('keeps a well of any size inside the same frame', () => {
    for (const [cols, rows] of [[14, 24], [8, 16], [4, 20], [6, 20], [16, 12], [10, 28]] as const) {
      const half = wellHalf({ cols, rows });
      expect(half.y).toBeLessThanOrEqual(10 + 1e-9);
      expect(half.x).toBeLessThanOrEqual(7 + 1e-9);
      const round = wellHalf({ cols, rows }, true);
      expect(round.x).toBe(round.y);
      expect(round.y).toBeLessThan(10.7);
    }
  });

  it('sets the pieces in a row above it on a high screen, none over another or outside the picture', () => {
    for (const [cols, rows, turning] of [[10, 20, false], [4, 20, false], [14, 24, false], [16, 20, false], [8, 16, false], [10, 20, true]] as const) {
      const half = wellHalf({ cols, rows }, turning);
      for (let shown = 0; shown <= 6; shown++) {
        const frame = boardFrame(half, true, shown);
        const places = [holdPlace(half, true, shown), ...Array.from({ length: shown }, (_, i) => nextPlace(half, true, shown, i))];
        // From left to right, each as wide as the longest piece.
        for (let i = 1; i < places.length; i++) {
          const [a, b] = [places[i - 1]!, places[i]!];
          expect(b.x - b.scale * 2, `${cols}x${rows}, ${i} of ${shown}`).toBeGreaterThanOrEqual(a.x + a.scale * 2 - 1e-9);
        }
        for (const p of places) {
          expect(Math.abs(p.x) + p.scale * 2).toBeLessThanOrEqual(frame.width / 2);
          expect(p.y - p.scale).toBeGreaterThan(half.y + 0.5);
          expect(p.y + p.scale).toBeLessThan(half.y + frame.row);
          // Where a new piece comes in, two rows high above the well, nothing stands.
          if (p.y - p.scale < half.y + 2 * half.cell) expect(Math.abs(p.x) - p.scale * 2).toBeGreaterThan(2);
        }
        expect(frame.height / 2 + frame.centre).toBeCloseTo(half.y + frame.row, 9);
        expect(frame.height / 2 - frame.centre).toBeGreaterThan(half.y);
        // Upside down the pieces come in there.
        const turned = boardFrame(half, true, shown, true);
        expect(turned.height / 2 - turned.centre).toBeGreaterThan(half.y + half.cell * 2);
        expect(turned.height / 2 + turned.centre).toBeCloseTo(half.y + frame.row, 9);
      }
    }
    expect(ROWS_ABOVE).toBeGreaterThanOrEqual(2);
  });

  it('exchanges the columns in a mirror and nothing else', () => {
    const before = [0, 3, 9].map((x) => cellToWorld(x, 4).toArray());
    setWell({ mirrored: true });
    expect([9, 6, 0].map((x) => cellToWorld(x, 4).toArray())).toEqual(before);
  });
});

describe('a well of hexagons or triangles', () => {
  const WELLS = [['hexagon', 11, 20], ['triangle', 8, 28]] as const;

  it('is as large on the screen as the ordinary one, and a block as large as a square block', () => {
    for (const [grid, cols, rows] of WELLS) {
      const half = wellHalf({ cols, rows, grid });
      expect(half.y, grid).toBeCloseTo(10, 9);
      expect(half.x, grid).toBeGreaterThan(4.5);
      expect(half.x, grid).toBeLessThan(5.2);
      // Rims, landings and dust are measured in the unit of the well: it has to stay what it is for squares.
      expect(cellSize({ cols, rows, grid }), grid).toBeGreaterThan(0.95);
      expect(cellSize({ cols, rows, grid }), grid).toBeLessThanOrEqual(1);
      expect(half.cell, grid).toBeCloseTo(CELL_HEIGHT[grid] * cellSize({ cols, rows, grid }), 9);
    }
  });

  it('puts every cell inside its box, and neighbours side by side', () => {
    for (const [grid, cols, rows, fold] of [...WELLS.map((w) => [...w, 0] as const), ['triangle', 8, 28, 1] as const]) {
      setWell({ cols, rows, grid, fold });
      const { width, height } = wellBox();
      const gap = { hexagon: 1, triangle: (CELL_HEIGHT.triangle * Math.sqrt(3)) / 3 }[grid];
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const at = cellToWorld(x, y).clone();
          expect(Math.abs(at.x)).toBeLessThan(width / 2);
          expect(Math.abs(at.y)).toBeLessThan(height / 2);
          for (const c of besideOf(grid, x, y, fold)) expect(at.distanceTo(cellToWorld(c.x, c.y)), `${grid} ${x},${y}`).toBeCloseTo(gap, 9);
        }
      }
      // The next row is as much higher, whatever the column.
      for (const x of [0, 1, 2, 3]) expect(cellToWorld(x, 5).y - cellToWorld(x, 4).y).toBeCloseTo(ROW_HEIGHT[grid], 9);
    }
  });

  it('finds the column under a point, from wall to wall', () => {
    for (const [grid, cols, rows] of [['square', 10, 20], ...WELLS] as readonly (readonly [GridKind, number, number])[]) {
      for (const mirrored of [false, true]) {
        setWell({ cols, rows, grid, mirrored });
        // Two triangles of a column have their middles on both sides of its own.
        for (let x = 0; x < cols; x++) expect(columnUnder(middleOfCells([{ x, y: 3 }, { x, y: 4 }]).x), `${grid} ${x}`).toBeCloseTo(x + 0.5, 9);
      }
    }
  });

  it('runs along a row from one wall to the other', () => {
    for (const [grid, cols, rows] of WELLS) {
      setWell({ cols, rows, grid });
      const { width } = wellBox();
      expect(cellToWorld(-0.5, 4).x, grid).toBeLessThan(-width / 2 + 0.2);
      expect(cellToWorld(cols - 0.5, 4).x, grid).toBeGreaterThan(width / 2 - 0.2);
      // It passes through the cells: close to the middle of each, never as far away as the next row.
      for (let x = 0; x < cols; x++) expect(cellToWorld(x + 0.001, 4).distanceTo(cellToWorld(x, 4)), `${grid} ${x}`).toBeLessThan(0.45);
    }
  });

  it('turns the triangles round that point to the left, and the others in a mirror', () => {
    const turned = (y: number): string => [0, 1, 2, 3].map((x) => (isTurned(x, y) ? '<' : '>')).join('');
    setWell({ cols: 8, rows: 28, grid: 'triangle' });
    expect([turned(0), turned(1)]).toEqual(['<><>', '><><']);
    setWell({ fold: 1 });
    expect([turned(0), turned(1)]).toEqual(['><><', '<><>']);
    setWell({ fold: 0, mirrored: true });
    expect([turned(0), turned(1)]).toEqual(['><><', '<><>']);
    setWell({ cols: 11, rows: 20, grid: 'hexagon', mirrored: false });
    expect([turned(0), turned(1)]).toEqual(['>>>>', '>>>>']);
  });

  it('of triangles lies the other way after a fold: what was half a cell higher stands where it did', () => {
    setWell({ cols: 8, rows: 28, grid: 'triangle', fold: 0 });
    const before = [0, 3, 6, 7].map((x) => cellToWorld(x, 5).clone());
    setWell({ fold: 1 });
    before.forEach((at, i) => {
      const now = cellToWorld([0, 3, 6, 7][i] as number, 4);
      expect(now.x).toBeCloseTo(at.x, 9);
      expect(at.y - now.y).toBeCloseTo(ROW_HEIGHT.triangle, 9);
    });
  });
});

describe('the motion of the well', () => {
  const run = (m: WellMotion, from: number, seconds: number, turned: boolean, turning = false, angle = (_t: number): number => 0): { flips: number; most: number } => {
    let flips = 0;
    let most = 0;
    let last = m.z;
    for (let t = from; t <= from + seconds; t += 1 / 60) {
      if (m.update(t, 1 / 60, turned, turning, angle(t - from))) flips++;
      most = Math.max(most, Math.abs(m.z - last));
      last = m.z;
    }
    return { flips, most };
  };

  it('turns over smoothly and stands exactly upside down in the end', () => {
    const m = new WellMotion();
    m.reset(false, false, false);
    m.turn(true, 10, false);
    const { most } = run(m, 10, TURN_SECONDS + 0.1, true);
    expect(m.z).toBe(Math.PI);
    // Never more than a few degrees from one picture to the next.
    expect(most).toBeLessThan(0.14);
    m.turn(false, 12, false);
    run(m, 12, TURN_SECONDS / 2, false);
    expect(m.z).toBeGreaterThan(Math.PI);
    run(m, 12 + TURN_SECONDS / 2, TURN_SECONDS, false);
    expect(m.z).toBe(0);
  });

  it('is the other way up at once when gravity flips', () => {
    const m = new WellMotion();
    m.reset(false, false, false);
    m.snap(true);
    m.update(5, 1 / 60, true, false, 0);
    expect(m.z).toBe(Math.PI);
  });

  it('exchanges the columns when the well is seen edge on, once', () => {
    const m = new WellMotion();
    m.reset(false, false, false);
    m.mirror(true, 3, false);
    let at = 0;
    for (let t = 3; t < 3 + MIRROR_SECONDS + 0.1; t += 1 / 60) if (m.update(t, 1 / 60, false, false, 0)) at = Math.abs(m.y);
    expect(at).toBeGreaterThan(1.2);
    expect(getWell().mirrored).toBe(true);
    expect(m.y).toBe(0);
  });

  it('goes round with the engine and comes to rest without a jump', () => {
    const m = new WellMotion();
    m.reset(false, false, false);
    const { most } = run(m, 0, 4, false, true, (t) => t / 90);
    expect(most).toBeLessThan(0.05);
    expect(m.size).toBeCloseTo(0.9, 2);
    const rest = run(m, 4, 1.5, false);
    expect(rest.most).toBeLessThan(0.05);
    expect(m.z).toBe(0);
    expect(m.size).toBe(1);
  });

  it('does it at once for whoever wants less motion', () => {
    const m = new WellMotion();
    m.reset(false, false, false);
    m.turn(true, 1, true);
    m.mirror(true, 1, true);
    expect(m.update(1, 1 / 60, true, false, 0)).toBe(true);
    expect([m.z, m.y]).toEqual([Math.PI, 0]);
  });
});
