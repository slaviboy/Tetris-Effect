import { describe, expect, it } from 'vitest';
import { seeded } from '@prismfall/sdk';
import {
  ARCS,
  CALM,
  COMPLETE,
  DEG,
  EYE,
  GAIN,
  ICE_RED,
  ICE_VIOLET,
  PRIMARIES,
  altitudeOf,
  arcAt,
  aroundLight,
  azimuthFrom,
  azimuthOf,
  bend,
  czaAltitude,
  direction,
  display,
  dot3,
  haloIntensity,
  iceIndex,
  inPicture,
  lensed,
  levels,
  makeLens,
  minDeviation,
  openness,
  sundogAzimuth,
  trace,
  unlensed,
  type Arc,
  type ArcLevels,
  type Rgb,
} from './optics';

/** The display with one arc alone. */
const only = (arc: Arc): ArcLevels => ({ ...levels(0), [arc]: { steady: 1, extra: 0, unfold: 0 } });
const sum = (c: Rgb): number => c[0] + c[1] + c[2];
/** The place where `f` is largest between `from` and `to`. */
function peakOf(f: (x: number) => number, from: number, to: number, step = 0.01): number {
  let best = from;
  let most = -Infinity;
  for (let x = from; x <= to; x += step) {
    const y = f(x);
    if (y > most) {
      most = y;
      best = x;
    }
  }
  return best;
}

describe('ice', () => {
  it('bends light by at least 22 degrees through its 60 degree wedge and 46 through its right angle, red least', () => {
    expect(minDeviation(60, ICE_RED)).toBeCloseTo(21.54, 1);
    expect(minDeviation(60, ICE_VIOLET)).toBeCloseTo(22.37, 1);
    expect(minDeviation(90, iceIndex(0.4))).toBeGreaterThan(45);
    expect(minDeviation(90, iceIndex(0.4))).toBeLessThan(47);
    for (const wedge of [60, 90]) expect(minDeviation(wedge, ICE_VIOLET)).toBeGreaterThan(minDeviation(wedge, ICE_RED) + 0.5);
  });

  it('sends no ray inside the halo, whatever way a crystal lies', () => {
    const rand = seeded(3);
    const light = direction(0, 4);
    const out: [number, number, number] = [0, 0, 0];
    let through = 0;
    let least = 180;
    for (let i = 0; i < 40_000; i++) {
      // Any two faces 120 degrees apart about any axis: a wedge of 60 degrees.
      const [a, b, c] = [rand() * 2 * Math.PI, Math.acos(2 * rand() - 1), rand() * 2 * Math.PI];
      const axis = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)] as const;
      const s = Math.hypot(axis[0], axis[2]) || 1;
      const u = [axis[2] / s, 0, -axis[0] / s] as const;
      const v = [axis[1] * u[2], axis[2] * u[0] - axis[0] * u[2], -axis[1] * u[0]] as const;
      const face = (t: number): [number, number, number] => [0, 1, 2].map((k) => u[k]! * Math.cos(t) + v[k]! * Math.sin(t)) as [number, number, number];
      if (!trace(light, face(c), face(c + (2 * Math.PI) / 3), ICE_RED, out)) continue;
      through++;
      expect(Math.hypot(...out)).toBeCloseTo(1, 5);
      least = Math.min(least, Math.acos(Math.min(1, dot3(out, light))) / DEG);
    }
    expect(through).toBeGreaterThan(3000);
    expect(least).toBeGreaterThan(minDeviation(60, ICE_RED) - 1e-3);
    // And the smallest angle is reached: that is what makes a ring of it.
    expect(least).toBeLessThan(minDeviation(60, ICE_RED) + 0.4);
  });
});

describe('the 22 degree halo', () => {
  const halo = (angle: number, position = -60): number => haloIntensity(angle, 4, position, only('halo22'));

  it('is dark inside, sharp at its inner edge and fades outward', () => {
    expect(halo(20.5)).toBe(0);
    expect(halo(22.6)).toBeGreaterThan(0.25);
    // From nothing to its brightest in about a degree, then slowly down.
    const top = peakOf(halo, 20, 40);
    expect(top).toBeGreaterThan(21.6);
    expect(top).toBeLessThan(23);
    for (let a = 23.5; a < 44; a += 0.5) expect(halo(a + 0.5)).toBeLessThan(halo(a));
    expect(halo(30)).toBeLessThan(halo(top) * 0.35);
  });

  it('is red at the inner edge and blue outside', () => {
    const light = direction(0, 4);
    const at = (angle: number): Rgb => display(aroundLight(light, angle, -50), light, only('halo22'));
    const inner = at(21.65);
    expect(inner[0]).toBeGreaterThan(inner[1]);
    expect(inner[1]).toBeGreaterThan(inner[2]);
    const outer = at(23.4);
    expect(outer[2]).toBeGreaterThan(outer[1]);
    expect(outer[1]).toBeGreaterThan(outer[0]);
  });

  it('is the same all the way round', () => {
    for (const position of [0, 45, 90, 180, 270]) expect(halo(22.8, position)).toBeCloseTo(halo(22.8), 6);
  });
});

describe('the sundogs', () => {
  const at = (azimuth: number, elevation: number, altitude: number): number => sum(display(direction(azimuth, elevation), direction(0, altitude), only('dogs')));

  it('stand left and right alike, at the height of the light', () => {
    for (const altitude of [2, 4.6, 12]) {
      for (const az of [21, 22.3, 24, 30]) expect(at(-az, altitude + 0.4, altitude)).toBeCloseTo(at(az, altitude + 0.4, altitude), 9);
      const az = peakOf((x) => at(x, altitude, altitude), 20, 30);
      expect(peakOf((e) => at(az, e, altitude), altitude - 4, altitude + 4)).toBeCloseTo(altitude, 1);
    }
  });

  it('move outward as the light climbs', () => {
    expect(sundogAzimuth(0, iceIndex(0.4))).toBeCloseTo(minDeviation(60, iceIndex(0.4)), 6);
    let before = 0;
    for (const altitude of [0, 5, 10, 20, 30]) {
      const az = sundogAzimuth(altitude, iceIndex(0.4));
      expect(az).toBeGreaterThan(before);
      before = az;
    }
    expect(sundogAzimuth(25, iceIndex(0.4)) - sundogAzimuth(0, iceIndex(0.4))).toBeGreaterThan(1.5);
  });

  it('are red towards the light and trail a white tail away from it', () => {
    const light = direction(0, 4);
    const c = (az: number): Rgb => display(direction(az, 4), light, only('dogs'));
    const red = c(minDeviation(60, ICE_RED) + 0.25);
    expect(red[0]).toBeGreaterThan(red[2] * 1.4);
    expect(sum(c(19))).toBe(0);
    const tail = c(29);
    expect(sum(tail)).toBeGreaterThan(0.1);
    expect(Math.max(...tail) / Math.min(...tail)).toBeLessThan(1.25);
  });
});

describe('the other arcs', () => {
  it('draws a white line through the light and both sundogs', () => {
    const light = direction(0, 5);
    for (const az of [-60, -35, 35, 60]) {
      const on = display(direction(az, 5), light, only('circle'));
      expect(on[0]).toBeCloseTo(on[1], 9);
      expect(on[1]).toBeCloseTo(on[2], 9);
      expect(on[0]).toBeGreaterThan(sum(display(direction(az, 7), light, only('circle'))) * 5);
    }
  });

  it('stands the pillar over and under the light', () => {
    const light = direction(0, 4);
    for (const e of [-2, 1, 8, 12]) expect(sum(display(direction(0, e), light, only('pillar')))).toBeGreaterThan(sum(display(direction(3, e), light, only('pillar'))) * 10 + 1e-4);
  });

  it('sets the tangent arcs on the top and the bottom of the ring, where they touch it', () => {
    const light = direction(0, 4);
    const top = peakOf((a) => sum(display(aroundLight(light, a, 90), light, only('tangent'))), 18, 34);
    expect(top).toBeGreaterThan(21.4);
    expect(top).toBeLessThan(23);
    // From there they curve away from it: at the ring's sides nothing of them is on it.
    expect(sum(display(aroundLight(light, 22.4, 5), light, only('tangent')))).toBeLessThan(sum(display(aroundLight(light, 22.4, 90), light, only('tangent'))) * 0.2);
  });

  it('puts the circumzenithal arc high above a low light, red below, and lets it go when the light is high', () => {
    for (const altitude of [3, 10, 22]) {
      const e = czaAltitude(altitude, iceIndex(0.4));
      expect(e - altitude).toBeGreaterThan(45);
      expect(e).toBeLessThan(90);
      expect(czaAltitude(altitude, ICE_RED)).toBeLessThan(czaAltitude(altitude, ICE_VIOLET));
    }
    // It touches the 46 degree halo when the light stands at 22 degrees.
    expect(czaAltitude(22, iceIndex(0.4)) - 22).toBeCloseTo(minDeviation(90, iceIndex(0.4)), 0);
    expect(czaAltitude(40, iceIndex(0.4))).toBeNaN();
  });

  it('stays bounded in every direction, for every light, and is nowhere negative', () => {
    const rand = seeded(9);
    const most = ARCS.reduce((s, a) => s + GAIN[a], 0);
    for (let i = 0; i < 6000; i++) {
      const light = direction(0, 1 + 30 * rand());
      const c = display(direction(rand() * 360, Math.asin(2 * rand() - 1) / DEG), light, COMPLETE, 1 + 3 * rand());
      for (const x of c) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(most);
      }
    }
  });
});

describe('an arc unfolding', () => {
  it('goes from its steady light to all of it, from one end to the other', () => {
    const level = { steady: 0.4, extra: 1, unfold: 0 };
    for (const along of [0, 0.5, 1]) expect(arcAt(level, along)).toBe(0.4);
    level.unfold = 0.5;
    expect(arcAt(level, 0)).toBeGreaterThan(1.3);
    expect(arcAt(level, 1)).toBe(0.4);
    level.unfold = 1;
    for (const along of [0, 0.5, 1]) expect(arcAt(level, along)).toBeCloseTo(1.4, 9);
  });

  it('runs along it as a bright front that is never more than two thirds above what it leaves', () => {
    let most = 0;
    for (let u = 0; u <= 1; u += 0.01) most = Math.max(most, arcAt({ steady: 0, extra: 1, unfold: u }, 0.4));
    expect(most).toBeGreaterThan(1.2);
    expect(most).toBeLessThan(1.67);
  });
});

describe('the lens', () => {
  const lens = makeLens(33.5);

  it('is true for the ring and the sundogs and brings the great ring into the picture', () => {
    for (const a of [0, 10, 22, 24]) expect(lensed(a, lens)).toBe(a);
    expect(lensed(minDeviation(90, iceIndex(0.45)), lens)).toBeCloseTo(33.5, 6);
    expect(makeLens(46).scale).toBeCloseTo(1, 1);
  });

  it('closes up smoothly, never folds, and can be undone', () => {
    let before = -1;
    for (let a = 0; a <= 120; a += 0.5) {
      const shown = lensed(a, lens);
      expect(shown).toBeGreaterThan(before);
      expect(unlensed(shown, lens)).toBeCloseTo(a, 6);
      before = shown;
    }
  });

  it('keeps a direction the same way round the light', () => {
    const light = direction(0, 4);
    const out: [number, number, number] = [0, 0, 0];
    bend(aroundLight(light, 46, 30), light, lens, out);
    expect(Math.hypot(...out)).toBeCloseTo(1, 6);
    const expected = aroundLight(light, lensed(46, lens), 30);
    for (let i = 0; i < 3; i++) expect(out[i]).toBeCloseTo(expected[i]!, 6);
  });
});

describe('the quiet middle', () => {
  it('leaves the board and its boxes alone', () => {
    for (let x = -7.6; x <= 7.6; x += 0.2) {
      for (let y = -10.5; y <= 10.5; y += 0.5) {
        const d = [x - EYE[0], y - EYE[1], -EYE[2]] as const;
        const l = Math.hypot(...d);
        // Nothing within the twelve degrees they fill, and next to nothing just outside.
        expect(openness([d[0] / l, d[1] / l, d[2] / l], CALM)).toBeLessThan(Math.abs(x) < 6.6 ? 1e-6 : 0.16);
      }
    }
  });

  it('lets both sundogs and the lower sides of the ring stand in the open, inside a 16:9 picture', () => {
    for (const altitude of [3.2, 4.6]) {
      const light = direction(0, altitude);
      for (const side of [-1, 1]) {
        const dog = direction(side * (sundogAzimuth(altitude, iceIndex(PRIMARIES[1])) + 0.6), altitude);
        expect(openness(dog)).toBeGreaterThan(0.97);
        expect(inPicture(dog, 16 / 9)).toBe(true);
        const low = aroundLight(light, 22.6, side > 0 ? -40 : -140);
        expect(Math.abs(azimuthFrom(low, light))).toBeGreaterThan(15);
        expect(openness(low)).toBeGreaterThan(0.3);
        expect(inPicture(low, 16 / 9)).toBe(true);
      }
    }
  });

  it('measures directions the way it makes them', () => {
    const rand = seeded(21);
    for (let i = 0; i < 200; i++) {
      const az = (rand() - 0.5) * 350;
      const e = (rand() - 0.5) * 170;
      const v = direction(az, e);
      expect(azimuthOf(v)).toBeCloseTo(az, 6);
      expect(altitudeOf(v)).toBeCloseTo(e, 6);
    }
  });
});
