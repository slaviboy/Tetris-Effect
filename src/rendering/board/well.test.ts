import { afterEach, describe, expect, it } from 'vitest';
import { MIRROR_SECONDS, TURN_SECONDS, WellMotion, cellSize, cellToWorld, getWell, podX, setWell, wellHalf } from './well';

afterEach(() => setWell({ cols: 10, rows: 20, mirrored: false }));

describe('the shape of the well', () => {
  it('leaves the ordinary well where it always was', () => {
    expect(cellSize({ cols: 10, rows: 20 })).toBe(1);
    expect(wellHalf({ cols: 10, rows: 20 })).toEqual({ x: 5, y: 10 });
    expect(podX({ cols: 10, rows: 20 })).toBeCloseTo(7.6, 9);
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

  it('exchanges the columns in a mirror and nothing else', () => {
    const before = [0, 3, 9].map((x) => cellToWorld(x, 4).toArray());
    setWell({ mirrored: true });
    expect([9, 6, 0].map((x) => cellToWorld(x, 4).toArray())).toEqual(before);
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
