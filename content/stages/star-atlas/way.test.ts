import { describe, expect, it } from 'vitest';
import { addScaled3, cross3, direction, dot3, length3, normalize3, placeAt, type Vec3 } from './celestial';
import { Way, newPlace, wayAt, wayTime, type Waypoint } from './way';

const POINTS: Waypoint[] = [
  { azimuth: 31.8, elevation: 3, distance: 118, length: 36 },
  { azimuth: 30, elevation: -1, distance: 76, length: 23 },
  { azimuth: 28.9, elevation: -5.5, distance: 53.7, length: 19 },
  { azimuth: 28.4, elevation: -8, distance: 42, length: 17.5 },
  { azimuth: 40.3, elevation: -8, distance: 38.7, length: 17 },
  { azimuth: 54.6, elevation: -3, distance: 46.6, length: 16.5 },
];

/** A way from the lion's place in the sky, on either side. */
function laid(side: -1 | 1, share = 1): Way {
  const way = new Way();
  const heading: Vec3 = normalize3([-0.9 * side, 0.1, -0.43]);
  const up = normalize3(addScaled3([0, 1, 0], heading, -heading[1]));
  way.lay(placeAt(31 * side, 2, 189), heading, up, 51, POINTS, side, 0.5, share);
  return way;
}

describe('the way past the board', () => {
  it('begins where the beast stands, headed as it stands', () => {
    for (const side of [-1, 1] as const) {
      const at = laid(side).at(0, newPlace());
      const start = placeAt(31 * side, 2, 189);
      expect(Math.hypot(at.x - start[0], at.y - start[1], at.z - start[2])).toBeLessThan(0.01);
      expect(at.length).toBeCloseTo(51, 3);
      expect(at.fx * -side).toBeGreaterThan(0.85);
    }
  });

  it('is one unbroken curve: place, size and direction change little from step to step', () => {
    const way = laid(-1);
    const a = newPlace();
    const b = newPlace();
    const step = 0.02;
    way.at(-0.5, a);
    for (let q = -0.5 + step; q < way.total + 0.8; q += step) {
      way.at(q, b);
      const moved = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      // A step along the way is a step in body lengths, whatever the body's size there.
      expect(moved / b.length, `at ${q.toFixed(2)}`).toBeGreaterThan(step * 0.6);
      expect(moved / b.length, `at ${q.toFixed(2)}`).toBeLessThan(step * 1.5);
      expect(Math.abs(b.length - a.length) / b.length).toBeLessThan(0.05);
      // The body turns, it does not snap round.
      expect(a.fx * b.fx + a.fy * b.fy + a.fz * b.fz, `at ${q.toFixed(2)}`).toBeGreaterThan(Math.cos((7 * Math.PI) / 180));
      expect(a.ux * b.ux + a.uy * b.uy + a.uz * b.uz, `at ${q.toFixed(2)}`).toBeGreaterThan(Math.cos((7 * Math.PI) / 180));
      Object.assign(a, b);
    }
  });

  it('gives an upright frame everywhere: up square to the way, and never upside down', () => {
    const way = laid(1);
    const at = newPlace();
    for (let q = 0; q <= way.total; q += 0.1) {
      way.at(q, at);
      const ahead: Vec3 = [at.fx, at.fy, at.fz];
      const up: Vec3 = [at.ux, at.uy, at.uz];
      expect(length3(ahead)).toBeCloseTo(1, 5);
      expect(length3(up)).toBeCloseTo(1, 5);
      expect(dot3(ahead, up)).toBeCloseTo(0, 4);
      expect(length3(cross3(ahead, up))).toBeCloseTo(1, 4);
      expect(at.uy).toBeGreaterThan(0.5);
    }
  });

  it('comes nearer than anything else in the world, and leaves past the viewer', () => {
    const way = laid(-1);
    const at = newPlace();
    let nearest = Infinity;
    for (let q = 0; q <= way.total; q += 0.05) {
      way.at(q, at);
      nearest = Math.min(nearest, Math.hypot(at.x, at.y, at.z));
    }
    expect(nearest).toBeLessThan(42);
    way.at(way.total, at);
    const out = direction(-54.6, -3);
    expect((at.x * out[0] + at.y * out[1] + at.z * out[2]) / Math.hypot(at.x, at.y, at.z)).toBeGreaterThan(0.999);
  });

  it('is cut short for reduced motion: a third of the way at most', () => {
    expect(laid(1, 0.33).total).toBeLessThan(laid(1).total * 0.34);
  });

  it('is run with a soft start and then at an even pace, and every place knows when it is passed', () => {
    let last = -1;
    for (let i = 0; i <= 100; i++) {
      const w = wayAt(i / 100);
      expect(w).toBeGreaterThan(last);
      last = w;
      expect(wayTime(w)).toBeCloseTo(i / 100, 5);
    }
    expect(wayAt(0)).toBe(0);
    expect(wayAt(1)).toBeCloseTo(1, 9);
    expect(wayAt(0.05)).toBeLessThan(0.02);
    expect(wayAt(0.8) - wayAt(0.7)).toBeCloseTo(wayAt(0.6) - wayAt(0.5), 6);
  });
});
