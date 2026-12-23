import { describe, expect, it } from 'vitest';
import { CONSTELLATIONS, constellationById, sexagesimal, starByName } from './catalogue';
import { separation } from './celestial';

const apart = (a: string, b: string): number => separation(starByName(a), starByName(b));

describe('star catalogue', () => {
  it('reads hours and degrees with minutes and seconds, below the equator too', () => {
    expect(sexagesimal('12 30 00')).toBe(12.5);
    expect(sexagesimal('+61 45 03')).toBeCloseTo(61.7508, 4);
    // The sign belongs to the whole number even when its first part is zero.
    expect(sexagesimal('-00 30 00')).toBe(-0.5);
  });

  it('gives every star a possible place, brightness and colour', () => {
    for (const c of CONSTELLATIONS) {
      expect(c.stars.length, c.name).toBeGreaterThanOrEqual(4);
      for (const s of c.stars) {
        expect(s.ra, s.name).toBeGreaterThanOrEqual(0);
        expect(s.ra, s.name).toBeLessThan(360);
        expect(Math.abs(s.dec), s.name).toBeLessThan(90);
        expect(s.magnitude, s.name).toBeGreaterThan(-1.6);
        expect(s.magnitude, s.name).toBeLessThan(6.5);
        expect(s.colorIndex, s.name).toBeGreaterThan(-0.4);
        expect(s.colorIndex, s.name).toBeLessThan(2.2);
      }
      expect(new Set(c.stars.map((s) => s.name)).size, c.name).toBe(c.stars.length);
    }
    expect(new Set(CONSTELLATIONS.map((c) => c.id)).size).toBe(CONSTELLATIONS.length);
  });

  it('places the stars as far from each other as they are in the sky', () => {
    // Separations known independently of the table, degrees.
    expect(apart('Dubhe', 'Merak')).toBeCloseTo(5.37, 1);
    expect(apart('Altair', 'Tarazed')).toBeCloseTo(2.07, 1);
    expect(apart('Regulus', 'Denebola')).toBeCloseTo(24.6, 1);
    expect(apart('Betelgeuse', 'Rigel')).toBeCloseTo(18.6, 1);
    expect(apart('Dubhe', 'Alkaid')).toBeCloseTo(25.7, 1);
    expect(apart('Alnitak', 'Mintaka')).toBeCloseTo(2.73, 1);
    expect(apart('Markab', 'Scheat')).toBeCloseTo(12.9, 1);
    expect(apart('Sirius', 'Betelgeuse')).toBeCloseTo(27.1, 1);
    expect(apart('Vega', 'Altair')).toBeCloseTo(34.2, 1);
  });

  it('keeps each constellation within its own part of the sky', () => {
    for (const c of CONSTELLATIONS) {
      const first = c.stars[0];
      if (!first) continue;
      for (const s of c.stars) expect(separation(first, s), `${c.name}: ${s.name}`).toBeLessThan(48);
    }
  });

  it('draws every line between stars it knows, and reaches every star', () => {
    for (const c of CONSTELLATIONS) {
      const names = new Set(c.stars.map((s) => s.name));
      const met = new Set<string>();
      for (const stroke of c.strokes) {
        expect(stroke.length, c.name).toBeGreaterThanOrEqual(2);
        stroke.forEach((name, i) => {
          expect(names.has(name), `${c.name}: ${name}`).toBe(true);
          if (i > 0) expect(name, c.name).not.toBe(stroke[i - 1]);
          met.add(name);
        });
      }
      expect([...names].filter((n) => !met.has(n)), c.name).toEqual([]);
    }
  });

  it('has the main stars at the magnitudes everybody knows', () => {
    expect(starByName('Sirius').magnitude).toBeLessThan(-1.4);
    expect(starByName('Vega').magnitude).toBeCloseTo(0, 1);
    expect(starByName('Altair').magnitude).toBeCloseTo(0.8, 1);
    // Betelgeuse is red, Rigel blue-white.
    expect(starByName('Betelgeuse').colorIndex).toBeGreaterThan(1.4);
    expect(starByName('Rigel').colorIndex).toBeLessThan(0.1);
    expect(constellationById('leo').name).toBe('Leo');
    expect(() => constellationById('nowhere')).toThrow();
  });
});
