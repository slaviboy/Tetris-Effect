import { describe, expect, it } from 'vitest';
import { CURRENTS_MAX, currentsAt } from './currents';

const at = (x: number, y: number, z: number, t: number) => currentsAt(x, y, z, t, { x: 0, y: 0, z: 0 });

describe('currents', () => {
  it('has no sources or sinks: dots carried by it neither gather nor thin out', () => {
    const h = 1e-4;
    for (let i = 0; i < 200; i++) {
      const [x, y, z, t] = [i * 0.37, (i * 1.13) % 9, -i * 0.71, i * 0.9];
      const div =
        (at(x + h, y, z, t).x - at(x - h, y, z, t).x + (at(x, y + h, z, t).y - at(x, y - h, z, t).y) + (at(x, y, z + h, t).z - at(x, y, z - h, t).z)) / (2 * h);
      expect(Math.abs(div)).toBeLessThan(1e-6);
    }
  });

  it('stays within its bound and is about nothing on average', () => {
    let peak = 0;
    const mean = [0, 0, 0];
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const v = at((i * 0.6180339) % 97, (i * 0.7548776) % 89, (i * 0.5698402) % 83, i * 0.01);
      peak = Math.max(peak, Math.hypot(v.x, v.y, v.z));
      mean[0]! += v.x / n;
      mean[1]! += v.y / n;
      mean[2]! += v.z / n;
    }
    expect(peak).toBeLessThanOrEqual(CURRENTS_MAX);
    expect(peak).toBeGreaterThan(0.6);
    for (const m of mean) expect(Math.abs(m)).toBeLessThan(0.03);
  });

  it('moves neighbours together and strangers apart', () => {
    // Two dots a twentieth of an eddy apart share their motion; five eddies apart they do not.
    let close = 0;
    let far = 0;
    let own = 0;
    for (let i = 0; i < 500; i++) {
      const a = at(i * 1.7, i * 0.3, i * 2.9, 5);
      const b = at(i * 1.7 + 0.05, i * 0.3, i * 2.9, 5);
      const c = at(i * 1.7 + 5, i * 0.3 + 5, i * 2.9, 5);
      own += a.x * a.x + a.y * a.y + a.z * a.z;
      close += a.x * b.x + a.y * b.y + a.z * b.z;
      far += a.x * c.x + a.y * c.y + a.z * c.z;
    }
    expect(close / own).toBeGreaterThan(0.95);
    expect(Math.abs(far / own)).toBeLessThan(0.5);
  });

  it('turns over with time without jumping', () => {
    const a = at(3, 1, 2, 10);
    const b = at(3, 1, 2, 10 + 1 / 60);
    expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.02);
    const c = at(3, 1, 2, 18);
    expect(Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z)).toBeGreaterThan(0.1);
  });
});
