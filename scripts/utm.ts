/**
 * Where a place of the earth lies in the grid that most maps of heights use (UTM, WGS 84): Snyder's series,
 * good to a hand's breadth inside a zone and to a few metres in the next one.
 */

export interface GridPlace {
  readonly east: number;
  readonly north: number;
  /** Degrees by which the grid's north lies to the right of true north there. */
  readonly turned: number;
}

const RAD = Math.PI / 180;

/** Degrees north and east; `zone`: 1..60, each six degrees wide. The northern half of the earth. */
export function utm(lat: number, lon: number, zone = Math.floor((lon + 180) / 6) + 1): GridPlace {
  const [a, flat, scale] = [6378137, 1 / 298.257223563, 0.9996];
  const e2 = flat * (2 - flat);
  const [p, l] = [lat * RAD, (lon - (zone * 6 - 183)) * RAD];
  const [s, c] = [Math.sin(p), Math.cos(p)];
  const n = a / Math.sqrt(1 - e2 * s * s);
  const t = (s / c) ** 2;
  const ep = e2 / (1 - e2);
  const k = ep * c * c;
  const q = c * l;
  const along = a * ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * p - ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * p) + ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * p) - ((35 * e2 ** 3) / 3072) * Math.sin(6 * p));
  return {
    east: 500_000 + scale * n * (q + ((1 - t + k) * q ** 3) / 6 + ((5 - 18 * t + t * t + 72 * k - 58 * ep) * q ** 5) / 120),
    north: scale * (along + n * (s / c) * (q ** 2 / 2 + ((5 - t + 9 * k + 4 * k * k) * q ** 4) / 24 + ((61 - 58 * t + t * t + 600 * k - 330 * ep) * q ** 6) / 720)),
    turned: Math.atan(Math.tan(l) * s) / RAD,
  };
}
