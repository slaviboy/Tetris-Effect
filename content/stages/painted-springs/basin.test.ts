import { describe, expect, it } from 'vitest';
import { basinSchema, bearing, calm, createBasin, DEG, EYE, project, streamAngle, type Pool } from './basin';

const params = basinSchema.parse({});
const basin = createBasin(params);
const { mound } = basin;
/** The owner's screen and the usual one. */
const WIDE = 2560 / 1080;
const USUAL = 16 / 9;

const directions = (from: number, to: number, step: number): number[] => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => (from + i * step) * DEG);
/** The water's edge of a pool, all the way round. */
const shore = (q: Pool, rho = 1): { x: number; z: number }[] => directions(0, 355, 5).map((a) => ({ x: q.x + Math.cos(a) * q.radius * rho, z: q.z + Math.sin(a) * q.radius * rho }));
/** The largest amount by which the ground hides a place from the eye (0 or less: it is in plain view). */
function hidden(x: number, y: number, z: number): number {
  let most = -Infinity;
  for (let i = 1; i < 240; i++) {
    const t = (i / 240) * 0.985;
    const ray = EYE.y + (y - EYE.y) * t;
    most = Math.max(most, basin.height(EYE.x + (x - EYE.x) * t, EYE.z + (z - EYE.z) * t) - ray);
  }
  return most;
}

describe('the travertine hill', () => {
  it('steps down from its summit: every step lower than the last and further out', () => {
    for (let k = 1; k < mound.steps.length; k++) {
      const [level, edge] = mound.steps[k]!;
      const [above, before] = mound.steps[k - 1]!;
      expect(level).toBeLessThan(above);
      expect(edge).toBeGreaterThan(before);
    }
  });

  it('keeps room for a fall between any lip and the next, for all their scallops', () => {
    let least = Infinity;
    for (const a of directions(-130, 130, 0.5)) for (let k = 1; k < mound.steps.length; k++) least = Math.min(least, mound.lip(k, a) - mound.lip(k - 1, a) - mound.riser);
    expect(least).toBeGreaterThan(0);
  });

  it('never climbs again on the way down, but for the low rim that holds each pool', () => {
    let climb = 0;
    for (const a of directions(-125, 125, 2.5)) {
      let low = Infinity;
      for (let r = 0.5; r < 220; r += 0.2) {
        const h = mound.level(r, a);
        if (h === -Infinity) break;
        climb = Math.max(climb, h - low);
        low = Math.min(low, h);
      }
    }
    expect(climb).toBeLessThanOrEqual(mound.lipHeight + 1e-6);
  });

  it('lets a stream run from the summit to the foot in one piece', () => {
    for (const s of mound.rivulets) {
      let before = streamAngle(s, 4);
      for (let r = 4.5; r < 150; r += 0.5) {
        const angle = streamAngle(s, r);
        // It winds, the more the lower it gets, but never turns along the slope (half a unit down here).
        expect(Math.abs(angle - before) * r).toBeLessThan(0.85);
        expect(mound.wet(r, angle)).toBeGreaterThan(s.strength * 0.99);
        before = angle;
      }
    }
    for (const a of directions(-120, 120, 1)) {
      const w = mound.wet(80, a);
      expect(w).toBeGreaterThanOrEqual(0);
      expect(w).toBeLessThanOrEqual(1);
    }
  });

  it('is hottest at the top and cooler with every fall', () => {
    for (let k = 1; k < mound.steps.length; k++) expect(mound.heat(k)).toBeLessThan(mound.heat(k - 1));
    expect(mound.heat(0)).toBeLessThanOrEqual(1);
    expect(mound.heat(mound.steps.length - 1)).toBeGreaterThan(0.1);
  });

  it('finds the way back from its own measure to the world', () => {
    for (const [r, a] of [[12, 0.3], [70, -1.1], [140, 0.9]] as const) {
      const w = mound.world(r, a);
      const p = mound.polar(w.x, w.z);
      expect(p.r).toBeCloseTo(r, 6);
      expect(p.angle).toBeCloseTo(a, 6);
    }
  });
});

describe('the ground', () => {
  /** The largest change of height between two places a little apart, along a line; and the same looked at fifty times closer, where it is largest. */
  function along([x0, z0, x1, z1]: readonly [number, number, number, number]): { step: number; close: number } {
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.05);
    const at = (i: number): number => basin.height(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n);
    let step = 0;
    let where = 0;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(at(i + 1) - at(i));
      if (d > step) [step, where] = [d, i];
    }
    let close = 0;
    for (let k = 0; k < 50; k++) close = Math.max(close, Math.abs(at(where + (k + 1) / 50) - at(where + k / 50)));
    return { step, close };
  }

  it('can be walked on: the plain, its pools and the cones have no steps', () => {
    for (const line of [[-160, -60, -10, -60], [-160, -118, -10, -118], [-94.7, -20, -94.7, -200], [-300, -380, -20, -330]] as const) expect(along(line).step).toBeLessThan(0.04);
  });

  it('has no cracks, not even where a lip turns sharply: every fall is a slope when seen closely', () => {
    for (const line of [[0, -60, 140, -60], [0, -118, 150, -118], [60, -10, 60, -180], [20, -20, 118, -128]] as const) {
      const { step, close } = along(line);
      expect(step).toBeLessThan(1);
      expect(close).toBeLessThan(0.08);
    }
  });

  it('lies well below the board, and nowhere between the viewer and the board stands in the way', () => {
    for (let x = -14; x <= 14; x += 2) for (let z = 6; z >= -60; z -= 2) expect(basin.height(x, z)).toBeLessThan(-16);
    for (let z = 28; z > 0; z -= 2) expect(basin.height(0, z)).toBeLessThan(EYE.y - 12);
  });

  it('is level round every pool, on the plain and on the slope of the plateau', () => {
    // The near pool lies on a step of the hill (below).
    for (const q of basin.pools.filter((c) => c.id !== 'near')) for (const p of shore(q, 1.5)) expect(Math.abs(basin.height(p.x, p.z) - q.level), q.id).toBeLessThan(0.3);
    // One lies on the slope, on a terrace of its own.
    expect(Math.max(...basin.pools.map((q) => (q.id === 'near' ? -99 : q.level)))).toBeGreaterThan(params.floor + 5);
  });

  it('ends in a low ridge all round, under the sky', () => {
    for (let azimuth = -42; azimuth <= 42; azimuth += 3) {
      let top = -90;
      for (let d = 330; d < 900; d += 10) top = Math.max(top, Math.atan2(basin.height(EYE.x + d * Math.sin(azimuth * DEG), EYE.z - d * Math.cos(azimuth * DEG)) - EYE.y, d) / DEG);
      expect(top).toBeGreaterThan(0.3);
      expect(top).toBeLessThan(6);
    }
  });
});

describe('what the picture shows', () => {
  const great = basin.pools[0]!;
  const near = basin.pools[1]!;

  it('has the great spring whole on the left, a wide ellipse seen from above', () => {
    const seen = shore(great).map((p) => project(p.x, great.level, p.z, WIDE));
    const xs = seen.map((p) => p.x);
    const ys = seen.map((p) => p.y);
    expect(Math.min(...xs)).toBeGreaterThan(-1);
    expect(Math.min(...ys)).toBeGreaterThan(-1);
    expect(Math.max(...ys)).toBeLessThan(0);
    const width = ((Math.max(...xs) - Math.min(...xs)) / 2) * 2560;
    const height = ((Math.max(...ys) - Math.min(...ys)) / 2) * 1080;
    // Large, and open enough to be read as round.
    expect(width).toBeGreaterThan(640);
    expect(width / height).toBeGreaterThan(1.8);
    expect(width / height).toBeLessThan(4.5);
  });

  it('has a second pool nearer on the other side, on a step of the hill', () => {
    expect(great.x).toBeLessThan(0);
    expect(near.x).toBeGreaterThan(0);
    expect(bearing(near.x, near.z).depth).toBeLessThan(bearing(great.x, great.z).depth);
    expect(mound.steps.some(([y]) => Math.abs(y - near.level) < 1e-6)).toBe(true);
    for (const p of shore(near, 0.98)) expect(Math.abs(basin.height(p.x, p.z) - near.level)).toBeLessThan(0.3);
    for (const aspect of [WIDE, USUAL]) {
      const at = project(near.x, near.level, near.z, aspect);
      expect(Math.abs(at.x)).toBeLessThan(1);
      expect(Math.abs(at.y)).toBeLessThan(1);
    }
  });

  it('hides no pool behind the land', () => {
    for (const q of basin.pools) expect(hidden(q.x, q.level + 0.3, q.z), q.id).toBeLessThan(0.05);
  });

  it('keeps the brightest water and every vent away from the board', () => {
    for (const q of [great, near]) for (const p of shore(q, 0.5)) expect(Math.abs(bearing(p.x, p.z).azimuth), q.id).toBeGreaterThan(18);
    for (const v of basin.vents) {
      const { azimuth } = bearing(v.x, v.z);
      expect(Math.abs(azimuth), v.id).toBeGreaterThan(18);
      expect(Math.abs(azimuth), v.id).toBeLessThan(40);
    }
    // Vents on both sides, of different heights, and one that stands above them all.
    expect(basin.vents.some((v) => v.x < 0) && basin.vents.some((v) => v.x > 0)).toBe(true);
    const heights = basin.vents.map((v) => v.height).sort((a, b) => a - b);
    for (let i = 1; i < heights.length; i++) expect(heights[i]! / heights[i - 1]!).toBeGreaterThan(1.1);
    expect(heights[heights.length - 1]! / heights[heights.length - 2]!).toBeGreaterThan(1.4);
  });

  it('gives the middle of the picture little light and the sides all of it', () => {
    expect(calm(0)).toBe(0);
    expect(calm(8)).toBe(0);
    expect(calm(-8)).toBe(0);
    expect(calm(14)).toBeLessThan(0.3);
    expect(calm(25)).toBe(1);
    for (let a = 0; a < 40; a++) expect(calm(a + 1)).toBeGreaterThanOrEqual(calm(a));
    expect(calm(-19)).toBe(calm(19));
  });

  it('knows where the board stands in it', () => {
    for (const aspect of [WIDE, USUAL])
      for (const [x, y] of [[-5, -10], [5, 10]] as const) {
        const p = project(x, y, 0, aspect);
        expect(Math.abs(p.x)).toBeLessThan(1);
        expect(Math.abs(p.y)).toBeLessThan(1);
        expect(Math.sign(p.x)).toBe(Math.sign(x));
        expect(Math.sign(p.y)).toBe(Math.sign(y));
      }
  });

  it('is the same land for the same seed, and another for another', () => {
    const again = createBasin(basinSchema.parse({}));
    const other = createBasin(basinSchema.parse({ seed: params.seed + 1 }));
    let differs = 0;
    for (let x = -90; x <= 90; x += 9) {
      expect(again.height(x, -140)).toBe(basin.height(x, -140));
      differs = Math.max(differs, Math.abs(other.height(x, -140) - basin.height(x, -140)));
    }
    expect(differs).toBeGreaterThan(0.1);
  });
});
