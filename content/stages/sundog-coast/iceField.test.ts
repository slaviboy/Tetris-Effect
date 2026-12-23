import { describe, expect, it } from 'vitest';
import { seeded } from '@prismfall/sdk';
import { ICE_DEFAULTS, IceField, onIce, windAt } from './iceField';
import { buildIce } from './ice';
import { CALM, EYE, direction, openness } from './optics';

const field = new IceField();
const base = field.o.base;

describe('the leads', () => {
  it('hold water along their middles, and none lies before or behind the board', () => {
    const at: [number, number, number] = [0, 0, 0];
    for (let k = 0; k < field.channels.length; k++) {
      for (let t = 0.1; t < 0.9; t += 0.05) {
        field.along(k, t, at);
        // A crack may close here and there; a lead does not.
        if (at[2] > 2) expect(field.lead(at[0], at[1])).toBeLessThan(0);
      }
    }
    expect(field.lead(0, 0)).toBeGreaterThan(8);
    expect(field.lead(0, -60)).toBeGreaterThan(8);
  });

  it('keep the ice level and low at the water, and the water flat', () => {
    const rand = seeded(5);
    let wet = 0;
    for (let i = 0; i < 6000; i++) {
      const x = (rand() - 0.5) * 240;
      const z = 20 - rand() * 220;
      const lead = field.lead(x, z);
      const h = field.height(x, z);
      if (lead <= 0) {
        wet++;
        expect(h).toBe(base);
      } else if (lead < 1.5) expect(h).toBeLessThan(base + 0.35);
      expect(h).toBeGreaterThan(base - 0.3);
    }
    expect(wet).toBeGreaterThan(200);
  });

  it('have ragged edges without gaps: on the ice the distance to them never jumps, not even where two leads meet', () => {
    for (let z = -20; z > -120; z -= 3.7) {
      let before = field.lead(-90, z);
      for (let x = -90; x < 0; x += 0.05) {
        const now = field.lead(x, z);
        // Out on the water one bank's line gives way to the other's; there it only has to be water.
        if (Math.max(now, before) > 0 && Math.min(now, before) < 4) expect(Math.abs(now - before)).toBeLessThan(0.6);
        before = now;
      }
    }
  });
});

describe('the snow', () => {
  it('lies smooth and low in front of and behind the board', () => {
    for (let x = -10; x <= 10; x += 1) for (let z = 20; z > -160; z -= 2) expect(field.height(x, z)).toBeLessThan(base + 0.6);
  });

  it('is carved beside it, everywhere between nothing and one tongue high', () => {
    const rand = seeded(8);
    let most = 0;
    for (let i = 0; i < 8000; i++) {
      const c = field.carving((rand() - 0.5) * 300, 20 - rand() * 200);
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(1.01);
      most = Math.max(most, c);
    }
    expect(most).toBeGreaterThan(0.6);
  });

  it('heaps up along the pressure ridges, whose shadows fall towards the player', () => {
    ICE_DEFAULTS.ridges.forEach((r) => {
      let top = 0;
      let shade = 0;
      let behind = 0;
      for (let t = 0.2; t < 0.8; t += 0.01) {
        const x = r.from[0] + (r.to[0] - r.from[0]) * t;
        const z = r.from[1] + (r.to[1] - r.from[1]) * t;
        for (let d = -r.width; d <= r.width; d += r.width / 6) top = Math.max(top, field.ridge(x, z + d));
        shade = Math.max(shade, field.shadow(x, z + r.width));
        behind = Math.max(behind, field.shadow(x, z - r.width * 4));
      }
      expect(top).toBeGreaterThan(r.height * 0.6);
      expect(top).toBeLessThan(r.height * 2.2);
      expect(shade).toBeGreaterThan(0.5);
      // The light stands beyond the ridge: that side is lit (unless another ridge stands further out).
      if (r.from[1] < -300) expect(behind).toBe(0);
    });
  });
});

describe('the wind', () => {
  it('comes at the player and parts, the same to both sides, and never blows inward', () => {
    const a: [number, number] = [0, 0];
    const b: [number, number] = [0, 0];
    for (const x of [0, 1, 4, 11, 12, 13, 60]) {
      windAt(x, 30, a);
      windAt(-x, 30, b);
      expect(Math.hypot(a[0], a[1])).toBeCloseTo(1, 9);
      expect(b[0]).toBeCloseTo(-a[0], 9);
      expect(b[1]).toBeCloseTo(a[1], 9);
      expect(a[0]).toBeGreaterThanOrEqual(0);
      expect(a[1]).toBeGreaterThan(0.8);
    }
    expect(windAt(40, 30, a)[0]).toBeCloseTo(0.5, 9);
  });
});

describe('the ground', () => {
  it('is met where one looks', () => {
    const spot: [number, number] = [0, 0];
    for (const az of [-38, -20, 5, 30]) {
      for (const below of [3, 8, 20]) {
        onIce(az, below, base, spot);
        const d = [spot[0] - EYE[0], base - EYE[1], spot[1] - EYE[2]] as const;
        const l = Math.hypot(...d);
        const v = direction(az, -below);
        for (let i = 0; i < 3; i++) expect(d[i]! / l).toBeCloseTo(v[i]!, 6);
      }
    }
  });

  it('is one closed mesh with upright normals, water marked where the field says so', () => {
    const g = buildIce(field, { far: 900, edge: 0.4, share: 0.3 });
    let r = g.next();
    while (!r.done) r = g.next();
    const m = r.value;
    const n = m.positions.length / 3;
    for (let i = 0; i < n; i++) {
      expect(Number.isFinite(m.positions[i * 3 + 1]!)).toBe(true);
      expect(m.normals[i * 3 + 1]!).toBeGreaterThan(0);
      expect(Math.hypot(m.normals[i * 3]!, m.normals[i * 3 + 1]!, m.normals[i * 3 + 2]!)).toBeCloseTo(1, 3);
      if (m.ice[i * 4]! < 0) expect(m.positions[i * 3 + 1]).toBeCloseTo(base, 5);
    }
    let last = 0;
    for (const i of m.index) last = Math.max(last, i);
    expect(last).toBe(n - 1);
    expect(m.index.length % 3).toBe(0);
  });

  it('shows both leads beside the board, not behind it', () => {
    // Along the line of sight under each sundog the ice gives way to water; under the board it does not.
    const spot: [number, number] = [0, 0];
    const wet = (az: number): number => {
      let n = 0;
      for (let below = 5; below < 20; below += 0.25) {
        onIce(az, below, base, spot);
        if (field.lead(spot[0], spot[1]) < 0) n++;
      }
      return n;
    };
    let left = 0;
    let right = 0;
    for (let az = 20; az < 34; az += 0.5) {
      left += wet(-az);
      right += wet(az);
    }
    expect(left).toBeGreaterThan(120);
    expect(right).toBeGreaterThan(60);
    for (let az = -12; az <= 12; az += 1) expect(wet(az)).toBe(0);
    expect(openness(direction(-24, -10), CALM)).toBe(1);
  });
});
