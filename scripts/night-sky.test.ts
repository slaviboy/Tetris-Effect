import { describe, expect, it } from 'vitest';
import { julianDay, nightSky, ofToday, placeOf, precession, readStars, siderealTime } from './night-sky.ts';

describe('the sky of long ago', () => {
  it('counts days in the calendar of Caesar', () => {
    // Meeus' examples, and noon of the first of January 2000, which was the 19th of December then.
    expect(julianDay(333, 1, 27, 12)).toBe(1842713);
    expect(julianDay(837, 4, 10, 7.2)).toBeCloseTo(2026871.8, 6);
    expect(julianDay(1999, 12, 19, 12)).toBe(2451545);
  });

  it('knows which stars stand in the south', () => {
    // 10 April 1987, 19:21 in Greenwich (Meeus): 8 h 34 min 57 s.
    expect(siderealTime(2446896.30625, 0)).toBeCloseTo(128.7378734, 4);
    expect(siderealTime(2446896.30625, 15)).toBeCloseTo(143.7378734, 4);
  });

  it('turns the sky with the axis of the earth', () => {
    const [x, y, z] = precession(2451545);
    expect([x[0], y[1], z[2]].every((v) => Math.abs(v - 1) < 1e-12)).toBe(true);
    // Hipparchus' pole star was none: today's stood eleven degrees from the pole in the year 204.
    const then = nightSky({ lat: 90, lon: 0, day: julianDay(204, 6, 1) });
    const height = then.stands(37.9546, 89.2641)[1];
    expect(90 - height).toBeGreaterThan(9);
    expect(90 - height).toBeLessThan(12);
    // Spica stood north of the sky's equator when the pyramids were built; it was by watching her that Hipparchus found the change: about 12 degrees in 1,800 years along her way.
    const spica = nightSky({ lat: 0, lon: 0, day: julianDay(204, 6, 1) });
    const [ra, dec] = [201.298, -11.161];
    const [az, up] = spica.stands(ra, dec);
    expect(spica.seen(az, up)[0]).toBeCloseTo(ra, 6);
    expect(spica.seen(az, up)[1]).toBeCloseTo(dec, 6);
  });

  it('keeps the pole as high as the place lies north, and what stands in the south in the south', () => {
    const rome = nightSky({ lat: 41.9, lon: 12.46, day: 2451545 });
    const [north, up] = rome.stands(0, 90);
    expect(up).toBeCloseTo(41.9, 6);
    expect(Math.min(north, 360 - north)).toBeLessThan(1e-3);
    const [south, high] = rome.stands(siderealTime(2451545, 12.46), -20);
    expect(south).toBeCloseTo(180, 6);
    expect(high).toBeCloseTo(90 - 41.9 - 20, 6);
    // Six hours later a star is in the west.
    expect(rome.stands(siderealTime(2451545, 12.46) - 90, 0)[0]).toBeCloseTo(270, 6);
  });

  it('goes from the sky of the year 2000 to that of another day, and back', () => {
    const today = ofToday(julianDay(2026, 12, 13));
    const [ra, dec] = today.there(101.287, -16.716);
    // In 27 years Sirius has gone on by about a third of a degree.
    expect(ra - 101.287).toBeGreaterThan(0.2);
    expect(ra - 101.287).toBeLessThan(0.4);
    const home = today.back(ra, dec);
    expect(home[0]).toBeCloseTo(101.287, 9);
    expect(home[1]).toBeCloseTo(-16.716, 9);
  });

  it('tells which place of the sky stands in a direction', () => {
    const giza = { lat: 29.97, time: 80 };
    // In the south, as high as the equator stands there, is the equator itself, at the hour that stands in the south.
    const [ra, dec] = placeOf(giza, 180, 90 - 29.97);
    expect(ra).toBeCloseTo(80, 6);
    expect(dec).toBeCloseTo(0, 6);
    expect(placeOf(giza, 0, 29.97)[1]).toBeCloseTo(90, 4);
    // What sets due west has stood in the south six hours ago.
    const [west, flat] = placeOf(giza, 270, 0);
    expect(west).toBeCloseTo(350, 6);
    expect(flat).toBeCloseTo(0, 6);
  });

  it('reads the catalogue by its columns', () => {
    const line = ' '.repeat(197).split('');
    const write = (from: number, text: string): void => [...text].forEach((c, i) => (line[from - 1 + i] = c));
    write(1, '6134');
    write(5, '21Alp Sco ');
    write(76, '162924.4');
    write(84, '-262555');
    write(103, ' 0.96');
    write(110, ' 1.83');
    write(149, '-0.010');
    write(155, '-0.020');
    const [antares, none] = readStars(`${line.join('')}\n${' '.repeat(197)}\n`);
    expect(none).toBeUndefined();
    expect(antares).toMatchObject({ name: '21Alp Sco', mag: 0.96, bv: 1.83 });
    expect(antares!.ra).toBeCloseTo(247.3517, 3);
    expect(antares!.dec).toBeCloseTo(-26.4319, 3);
    expect(readStars(line.join(''), 1800)[0]!.dec).toBeCloseTo(-26.4319 + 0.01, 3);
  });
});
