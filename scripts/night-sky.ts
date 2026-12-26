/**
 * Which stars stood where: the sky over a place of the earth on a night of long ago. The axis of the earth
 * goes round like a spinning top's once in 26,000 years, so that all stars have moved since against the
 * horizon; here is the arithmetic for it (Meeus, "Astronomical Algorithms": Julian days, sidereal time and
 * precession by the angles of 1976, good to a tenth of a degree over two thousand years), and a reader for the
 * Bright Star Catalogue (Hoffleit and Warren, 5th edition).
 */

const RAD = Math.PI / 180;
type V3 = readonly [number, number, number];

/** The day of a date in the calendar of Julius Caesar, as astronomers count them; `hour` in the time of Greenwich. */
export function julianDay(year: number, month: number, day: number, hour = 0): number {
  const [y, m] = month > 2 ? [year, month] : [year - 1, month + 12];
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + hour / 24 - 1524.5;
}

/** How far the sky has turned over a place (degrees): the right ascension that stands in the south. */
export function siderealTime(day: number, lon: number): number {
  const t = (day - 2451545) / 36525;
  const g = 280.46061837 + 360.98564736629 * (day - 2451545) + 0.000387933 * t * t - (t * t * t) / 38710000;
  return (((g + lon) % 360) + 360) % 360;
}

type M3 = readonly [V3, V3, V3];
const times = (m: M3, v: V3): V3 => [m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2], m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2], m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2]];
const back = (m: M3, v: V3): V3 => [m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2], m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2], m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2]];

/** Turns a direction of the sky of the year 2000 into the same of another day. */
export function precession(day: number): M3 {
  const t = (day - 2451545) / 36525;
  const seconds = (a: number, b: number, c: number): number => ((a * t + b * t * t + c * t * t * t) / 3600) * RAD;
  const [zeta, z, theta] = [seconds(2306.2181, 0.30188, 0.017998), seconds(2306.2181, 1.09468, 0.018203), seconds(2004.3109, -0.42665, -0.041833)];
  const [cz, sz, cZ, sZ, ct, st] = [Math.cos(zeta), Math.sin(zeta), Math.cos(z), Math.sin(z), Math.cos(theta), Math.sin(theta)];
  return [
    [cz * ct * cZ - sz * sZ, -sz * ct * cZ - cz * sZ, -st * cZ],
    [cz * ct * sZ + sz * cZ, -sz * ct * sZ + cz * cZ, -st * sZ],
    [cz * st, -sz * st, ct],
  ];
}

const way = (ra: number, dec: number): V3 => [Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD)];
const angles = (v: V3): readonly [number, number] => [(((Math.atan2(v[1], v[0]) / RAD) % 360) + 360) % 360, Math.asin(Math.min(1, Math.max(-1, v[2]))) / RAD];

/** Between the sky of the year 2000, in which maps and catalogues are drawn, and that of another day: right ascension and declination, degrees. */
export function ofToday(day: number): { readonly there: (ra: number, dec: number) => readonly [number, number]; readonly back: (ra: number, dec: number) => readonly [number, number] } {
  const m = precession(day);
  return { there: (ra, dec) => angles(times(m, way(ra, dec))), back: (ra, dec) => angles(back(m, way(ra, dec))) };
}

/** Which place of the sky (right ascension and declination, of the day itself) stands in a direction, when `time` stands in the south (degrees). */
export function placeOf(o: { readonly lat: number; readonly time: number }, azimuth: number, height: number): readonly [ra: number, dec: number] {
  const [cl, sl, c] = [Math.cos(o.lat * RAD), Math.sin(o.lat * RAD), Math.cos(height * RAD)];
  const [east, north, up] = [Math.sin(azimuth * RAD) * c, Math.cos(azimuth * RAD) * c, Math.sin(height * RAD)];
  const [south, high] = [cl * up - sl * north, cl * north + sl * up];
  return [(((o.time - Math.atan2(-east, south) / RAD) % 360) + 360) % 360, Math.asin(Math.min(1, Math.max(-1, high))) / RAD];
}

export interface NightSky {
  /** Where a star of the year 2000 stands: degrees from the north by way of the east, and degrees over the horizon. */
  stands(ra: number, dec: number): readonly [azimuth: number, height: number];
  /** Which place of the sky of the year 2000 one sees in a direction. */
  seen(azimuth: number, height: number): readonly [ra: number, dec: number];
}

export function nightSky(o: { readonly lat: number; readonly lon: number; readonly day: number }): NightSky {
  const turned = precession(o.day);
  const time = siderealTime(o.day, o.lon) * RAD;
  const [cl, sl, ct, st] = [Math.cos(o.lat * RAD), Math.sin(o.lat * RAD), Math.cos(time), Math.sin(time)];
  // Rows: towards the east, the north, and up, in the axes of the sky of that day.
  const place: M3 = [[-st, ct, 0], [-sl * ct, -sl * st, cl], [cl * ct, cl * st, sl]];
  return {
    stands(ra, dec) {
      const [east, north, up] = times(place, times(turned, way(ra, dec)));
      return [(((Math.atan2(east, north) / RAD) % 360) + 360) % 360, Math.asin(Math.min(1, Math.max(-1, up))) / RAD];
    },
    seen(azimuth, height) {
      const c = Math.cos(height * RAD);
      return angles(back(turned, back(place, [Math.sin(azimuth * RAD) * c, Math.cos(azimuth * RAD) * c, Math.sin(height * RAD)])));
    },
  };
}

export interface Star {
  readonly name: string;
  /** Degrees, for the year 2000. */
  readonly ra: number;
  readonly dec: number;
  /** Its brightness as it is seen (magnitudes: the smaller, the brighter), and its colour: -0.3 blue .. 1.8 red. */
  readonly mag: number;
  readonly bv: number;
}

/** The stars of the Bright Star Catalogue: one line of fixed columns for each. `years`: how long before 2000; they have moved a little since. */
export function readStars(text: string, years = 0): Star[] {
  const out: Star[] = [];
  for (const line of text.split('\n')) {
    const num = (from: number, to: number): number => {
      const s = line.slice(from - 1, to).trim();
      return s === '' ? NaN : Number(s);
    };
    const [h, m, s, dd, dm, ds, mag, bv, pr, pd] = [num(76, 77), num(78, 79), num(80, 83), num(85, 86), num(87, 88), num(89, 90), num(103, 107), num(110, 114), num(149, 154), num(155, 160)];
    if ([h, m, s, dd, dm, ds, mag].some(Number.isNaN)) continue;
    const sign = line[83] === '-' ? -1 : 1;
    const dec = sign * (dd! + dm! / 60 + ds! / 3600);
    out.push({
      name: line.slice(4, 14).trim(),
      ra: (h! + m! / 60 + s! / 3600) * 15 - ((pr || 0) * years) / 3600 / Math.cos(dec * RAD),
      dec: dec - ((pd || 0) * years) / 3600,
      mag: mag!,
      bv: Number.isNaN(bv) ? 0.5 : bv!,
    });
  }
  return out;
}
