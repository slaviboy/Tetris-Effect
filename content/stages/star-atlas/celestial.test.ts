import { describe, expect, it } from 'vitest';
import { CONSTELLATIONS, constellationById, starByName } from './catalogue';
import {
  EYE,
  VIEW_AXIS,
  addScaled3,
  angleBetween,
  cross3,
  direction,
  dot3,
  equatorial,
  length3,
  offAxis,
  placeAt,
  plateCoordinates,
  plateOf,
  plateSphereCentre,
  seen,
  separation,
  starColor,
  starLight,
  starOnPlate,
  type Placement,
  type Vec3,
} from './celestial';

const PLACES: Placement[] = [
  { azimuth: -26.5, elevation: 7.5, roll: 4, scale: 0.29, distance: 300 },
  { azimuth: 31, elevation: 1.8, roll: -12, scale: 0.2, distance: 300 },
  { azimuth: 27, elevation: 14, roll: 180, scale: 1.2, distance: 150 },
];

describe('a constellation as a rigid plate', () => {
  it('keeps every angle between its stars to a hundredth of a degree', () => {
    for (const c of CONSTELLATIONS) {
      for (const p of PLACES) {
        const plate = plateOf(c, p);
        const middle = plateSphereCentre(plate);
        const from = c.stars.map((s) => addScaled3(starOnPlate(plate, s), middle, -1));
        c.stars.forEach((a, i) =>
          c.stars.forEach((b, k) => {
            if (k <= i) return;
            expect(Math.abs(angleBetween(from[i] as Vec3, from[k] as Vec3) - separation(a, b)), `${c.name}: ${a.name} to ${b.name}`).toBeLessThan(0.01);
          }),
        );
        // All of them on one sphere: enlarged as a whole, not stretched.
        for (const v of from) expect(length3(v)).toBeCloseTo(plate.radius, 6);
      }
    }
  });

  it('turns it, but never mirrors it: north up, east to the left', () => {
    for (const p of PLACES) {
      const plate = plateOf(constellationById('orion'), { ...p, roll: 0 });
      // The plate's axes are right-handed as the catalogue's are.
      expect(dot3(cross3(plate.right, plate.up), plate.out)).toBeCloseTo(-1, 9);
      const at = (name: string): Vec3 => plateCoordinates(plate, starOnPlate(plate, starByName(name)));
      // Betelgeuse stands north-east of Rigel: above it, and to its left.
      expect(at('Betelgeuse')[1]).toBeGreaterThan(at('Rigel')[1]);
      expect(at('Betelgeuse')[0]).toBeLessThan(at('Rigel')[0]);
    }
  });

  it('stands where it is told, at the size it is told', () => {
    const c = constellationById('ursa-major');
    const plate = plateOf(c, { azimuth: -28, elevation: 12, roll: 0, scale: 0.21, distance: 300 });
    const at = seen(plate.origin);
    expect(at.azimuth).toBeCloseTo(-28, 6);
    expect(at.elevation).toBeCloseTo(12, 6);
    expect(at.distance).toBeCloseTo(300, 6);
    const dubhe = starByName('Dubhe');
    const alkaid = starByName('Alkaid');
    expect(angleBetween(starOnPlate(plate, dubhe), starOnPlate(plate, alkaid)) / separation(dubhe, alkaid)).toBeCloseTo(0.21, 1);
  });
});

describe('the viewer', () => {
  it('measures places as the eye sees them', () => {
    expect(seen(placeAt(-31, 12, 170))).toEqual({ azimuth: expect.closeTo(-31, 6) as number, elevation: expect.closeTo(12, 6) as number, distance: expect.closeTo(170, 6) as number });
    expect(offAxis(VIEW_AXIS)).toBeCloseTo(0, 5);
    // The board stands in the middle of the picture, the horizon a little below it.
    expect(offAxis(addScaled3([0, 0, 0], EYE, -1))).toBeCloseTo(0, 5);
    expect(seen(VIEW_AXIS).elevation).toBeCloseTo(3, 1);
    expect(direction(0, 0)[2]).toBeCloseTo(-1, 9);
    expect(length3(equatorial(123, -45))).toBeCloseTo(1, 9);
  });
});

describe('star light', () => {
  it('runs from blue through white to red with the colour index', () => {
    const blue = starColor(-0.25);
    const sun = starColor(0.65);
    const red = starColor(1.7);
    expect(blue[2]).toBeGreaterThan(blue[0]);
    expect(red[0]).toBeGreaterThan(red[2] * 2);
    expect(sun[0] - sun[2]).toBeLessThan(red[0] - red[2]);
    for (const c of [blue, sun, red]) {
      expect(Math.max(...c)).toBeCloseTo(1, 6);
      expect(Math.min(...c)).toBeGreaterThanOrEqual(0);
    }
  });

  it('gives a brighter star more light', () => {
    expect(starLight(0)).toBeGreaterThan(starLight(2));
    expect(starLight(3)).toBeCloseTo(1, 9);
    // As measured, five magnitudes are a factor of a hundred.
    expect(starLight(-2, 1) / starLight(3, 1)).toBeCloseTo(100, 6);
  });
});
