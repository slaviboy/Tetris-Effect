import { describe, expect, it } from 'vitest';
import { LAST_STABLE, SHADOW, beaming, impact, impactAround, lensed, magnified, seen, shift } from './optics';

const DEG = Math.PI / 180;
const TILT = 63 * DEG;

/** What light has under the root of its orbit equation at u = 1/r, for the impact parameter b. */
const under = (b: number, u: number): number => 1 / (b * b) - u * u * (1 - u);

/** 1/r at the nearest point of light that comes past the hole at b (it exists outside the shadow). */
function turning(b: number): number {
  let [lo, hi] = [1e-6, 2 / 3];
  for (let i = 0; i < 80; i++) {
    const m = (lo + hi) / 2;
    if (under(b, m) > 0) lo = m;
    else hi = m;
  }
  return lo;
}

/** The exact angle light turns through between radius R and far away: straight out, or in past its nearest point first. */
function exactTurn(b: number, R: number, dips: boolean): number {
  const steps = 6000;
  const top = dips || b > SHADOW ? turning(b) : 0;
  const outTo = (u1: number): number => {
    let sum = 0;
    for (let i = 0; i < steps; i++) {
      // Even steps in the arc towards the nearest point: there the integrand grows without end.
      const s = (i + 0.5) / steps;
      const arc = top > 0 ? Math.asin(Math.min(1, u1 / top)) : 1;
      const u = top > 0 ? top * Math.sin(s * arc) : u1 * s;
      const du = top > 0 ? (top * Math.cos(s * arc) * arc) / steps : u1 / steps;
      sum += du / Math.sqrt(Math.max(1e-14, under(b, u)));
    }
    return sum;
  };
  return dips ? 2 * outTo(top) - outTo(1 / R) : outTo(1 / R);
}

describe('light near the hole', () => {
  it('goes straight far away: the image stands where the thing stands', () => {
    for (const psi of [10, 60, 90, 130, 170]) {
      const b = impact(1e6, Math.cos(psi * DEG));
      expect(b / (1e6 * Math.sin(psi * DEG))).toBeCloseTo(1, 3);
    }
  });

  it('casts a shadow of the critical impact parameter', () => {
    // Light that leaves radius r at a right angle has this impact parameter; the least of them is the edge of the shadow.
    const least = Math.min(...Array.from({ length: 2000 }, (_, i) => 1.05 + i * 0.002).map((r) => r / Math.sqrt(1 - 1 / r)));
    expect(SHADOW).toBeCloseTo(least, 5);
    expect(SHADOW).toBeCloseTo(2.598, 3);
  });

  it('is bent as the exact integral bends it, to a thousandth', () => {
    for (const R of [LAST_STABLE, 4.5, 6, 9]) {
      for (const alpha of [15, 40, 65, 85]) {
        const b = (R * Math.sin(alpha * DEG)) / Math.sqrt(1 - 1 / R);
        expect(impact(R, Math.cos(exactTurn(b, R, false))) / b).toBeCloseTo(1, 2.7);
      }
    }
  });

  it('is still right to a few hundredths for what stands behind the hole', () => {
    for (const R of [LAST_STABLE, 4.5, 6, 9]) {
      const most = R / Math.sqrt(1 - 1 / R);
      for (const b of [0.9 * most, 0.75 * most, 0.6 * most]) {
        if (b < SHADOW * 1.05) continue;
        const psi = exactTurn(b, R, true);
        // The disc's far side stands at most at 90 degrees plus its tilt.
        if (psi > Math.PI / 2 + TILT) continue;
        expect(Math.abs(impact(R, Math.cos(psi)) / b - 1)).toBeLessThan(0.04);
      }
    }
  });

  it('shows the far side of the disc above the shadow, where without the hole it would lie behind it', () => {
    for (const r of [3, 4, 6, 9]) {
      const far = seen(r, Math.PI / 2, 0, TILT);
      expect(far.toward).toBeLessThan(0);
      expect(far.y).toBeGreaterThan(SHADOW);
      expect(far.y).toBeGreaterThan(r * Math.cos(TILT) * 1.05);
      const near = seen(r, -Math.PI / 2, 0, TILT);
      expect(near.toward).toBeGreaterThan(0);
      expect(near.y).toBeLessThan(0);
      // The near side is hardly bent: it is in front of the hole.
      expect(-near.y / (r * Math.cos(TILT))).toBeLessThan(1.25);
    }
    // The near inner edge passes over the shadow's lower half.
    expect(-seen(3, -Math.PI / 2, 0, TILT).y).toBeLessThan(SHADOW);
  });

  it('keeps the rings of the disc in order all round: none crosses its neighbour', () => {
    for (let phi = 0; phi < 360; phi += 5) {
      const b = [3, 3.5, 4, 5, 6, 7.5, 9].map((r) => seen(r, phi * DEG, 0, TILT).b);
      for (let i = 1; i < b.length; i++) expect(b[i]).toBeGreaterThan(b[i - 1] as number);
    }
  });

  it('goes round the other side for the second image: a thin line about the shadow', () => {
    for (const r of [3, 5, 9]) {
      let last = SHADOW;
      for (const psi of [27, 60, 90, 120, 153]) {
        const b = impactAround(r, psi * DEG);
        expect(b).toBeGreaterThan(last);
        expect(b).toBeLessThan(SHADOW * 1.32);
        last = b;
      }
      // Light that has turned nearly the whole way round: the closer to the shadow, the better the logarithm.
      for (const [psi, within] of [
        [30, 5],
        [90, 10],
      ] as const) {
        expect(Math.abs(exactTurn(impactAround(r, psi * DEG), r, true) / DEG - (360 - psi))).toBeLessThan(within);
      }
    }
  });
});

describe('the colour of moving gas', () => {
  it('is bluer where it comes towards us, on the left, and redder on the right', () => {
    for (const r of [4, 5, 7, 9]) {
      const left = seen(r, Math.PI, 0, TILT);
      const right = seen(r, 0, 0, TILT);
      expect(left.x).toBeLessThan(0);
      expect(shift(r, left.x, Math.sin(TILT))).toBeGreaterThan(1);
      expect(shift(r, right.x, Math.sin(TILT))).toBeLessThan(0.86);
    }
  });

  it('is reddened by gravity alone where it moves across the line of sight, less the further out', () => {
    let last = 0;
    for (const r of [3, 4, 6, 12, 100]) {
      const g = shift(r, 0, 1);
      expect(g).toBeCloseTo(Math.sqrt(1 - 1.5 / r), 9);
      expect(g).toBeGreaterThan(last);
      last = g;
    }
    // Seen from its own axis the disc has no side that comes towards us.
    expect(shift(5, -5, 0)).toBeCloseTo(shift(5, 5, 0), 9);
  });

  it('goes with the shift and is held back at both ends', () => {
    expect(beaming(1, 2, 0.75)).toBeCloseTo(1, 9);
    let last = -1;
    for (let g = 0; g <= 2; g += 0.05) {
      const v = beaming(g, 2, 0.75);
      expect(v).toBeGreaterThan(last);
      expect(v).toBeLessThan(1.75 / 0.75);
      last = v;
    }
    // The bright side of the inner disc against the dim one: a clear difference, not a white-out.
    const ratio = beaming(1.25, 2, 0.75) / beaming(0.6, 2, 0.75);
    expect(ratio).toBeGreaterThan(1.8);
    expect(ratio).toBeLessThan(5);
  });
});

describe('the stars behind it', () => {
  it('are pushed outwards, never cross, and never stand inside the ring', () => {
    let last = 0;
    for (let beta = 0; beta < 12; beta += 0.1) {
      const at = lensed(beta, 2.95);
      expect(at).toBeGreaterThanOrEqual(2.95);
      expect(at).toBeGreaterThan(last);
      expect(at).toBeGreaterThan(beta);
      last = at;
    }
    expect(lensed(300, 2.95) / 300).toBeCloseTo(1, 3);
  });

  it('brighten as they near the ring and are themselves again far from it', () => {
    expect(magnified(0.3, 2.95)).toBeGreaterThan(3);
    expect(magnified(3, 2.95)).toBeGreaterThan(1.2);
    expect(magnified(20, 2.95)).toBeCloseTo(1, 2);
  });
});
