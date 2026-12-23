import { describe, expect, it } from 'vitest';
import { DEG } from './basin';
import { bandDistance, springsSky } from './sky';

const { band } = springsSky.schema.parse({}).stars;
/** The highest elevation the picture shows, degrees. */
const TOP = 16;

describe('the Milky Way', () => {
  it('runs along its line, through the open sky on one side of the board', () => {
    expect(bandDistance(band.azimuth, band.elevation, band)).toBe(0);
    for (const s of [-12, -5, 6, 14]) expect(bandDistance(band.azimuth + s * Math.cos(band.slope * DEG), band.elevation + s * Math.sin(band.slope * DEG), band)).toBeCloseTo(0, 6);
    expect(Math.abs(band.azimuth)).toBeGreaterThan(20);
    expect(Math.abs(band.azimuth)).toBeLessThan(40);
    expect(band.elevation).toBeGreaterThan(3);
    expect(band.elevation).toBeLessThan(TOP);
  });

  it('has left the picture before it comes to the board', () => {
    for (let azimuth = -13; azimuth <= 13; azimuth++) for (let e = 0; e <= TOP; e += 2) expect(bandDistance(azimuth, e, band)).toBeGreaterThan(1);
  });

  it('is measured in half widths, the same on both sides', () => {
    const across = (d: number): number => bandDistance(band.azimuth - d * band.width * Math.sin(band.slope * DEG), band.elevation + d * band.width * Math.cos(band.slope * DEG), band);
    expect(across(1)).toBeCloseTo(1, 6);
    expect(across(-1)).toBeCloseTo(1, 6);
    expect(across(2.5)).toBeCloseTo(2.5, 6);
  });
});
