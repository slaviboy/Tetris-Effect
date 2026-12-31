/**
 * Where everything stands in "Earthlight": the viewer hangs two kilometres over the floor of Amundsen, a crater five
 * and a half degrees from the south pole of the Moon, and looks past its central mountains to the northern rim, over
 * which the Earth stands. `scripts/build-moon.ts` reads these numbers too: run its steps again when they change.
 *
 * Three spaces. The map: metres on NASA's polar maps (stereographic, x towards 90 degrees east, y towards 0), heights
 * over a sphere of 1,737,400 metres. The pole's frame: x and y as on the map, z up out of the south pole. And the place
 * as the viewer sees it, in metres from the eye: x right, y up, z towards the viewer.
 */

const RAD = Math.PI / 180;
export type Way = readonly [number, number, number];

/** The game's camera. */
export const EYE = [0, 0.54, 31] as const;
/** The Moon's radius (metres). */
export const RADIUS = 1_737_400;

/** The viewer's eye on the map, its height there, and the way it looks: degrees from the direction of the Earth's side (0 degrees of longitude), to the east. */
export const VIEWER = { x: 178_200, y: -300, high: -1_420 } as const;
export const LOOK = -23;

const dot = (a: Way, b: Way): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Way, b: Way): Way => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Way): Way => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Straight up out of a place of the map, in the pole's frame. */
export function upAt(x: number, y: number): Way {
  const r2 = (x * x + y * y) / (4 * RADIUS * RADIUS);
  return [x / RADIUS / (1 + r2), y / RADIUS / (1 + r2), (1 - r2) / (1 + r2)];
}
/** The place of the map under a direction from the middle of the Moon. */
export const mapOf = (u: Way): readonly [x: number, y: number] => [(2 * RADIUS * u[0]) / (1 + u[2]), (2 * RADIUS * u[1]) / (1 + u[2])];

/** A direction in the pole's frame: `lon` degrees of longitude over whose meridian it stands, `up` degrees over the pole's horizon. */
export const wayOf = (lon: number, up: number): Way => [Math.sin(lon * RAD) * Math.cos(up * RAD), Math.cos(lon * RAD) * Math.cos(up * RAD), Math.sin(up * RAD)];

/** The viewer's own up, ahead and right, in the pole's frame. */
export const UP = upAt(VIEWER.x, VIEWER.y);
export const AHEAD: Way = (() => {
  const w = wayOf(LOOK, 0);
  const k = dot(w, UP);
  return unit([w[0] - k * UP[0], w[1] - k * UP[1], w[2] - k * UP[2]]);
})();
export const RIGHT = cross(AHEAD, UP);

/** A direction of the pole's frame as the viewer sees it. */
export const seenWay = (w: Way): Way => [dot(w, RIGHT), dot(w, UP), -dot(w, AHEAD)];
/** And back. */
export const poleWay = (v: Way): Way => [0, 1, 2].map((i) => v[0] * RIGHT[i]! + v[1] * UP[i]! - v[2] * AHEAD[i]!) as unknown as Way;

/** From the map to the place as the viewer sees it. */
export function seen(x: number, y: number, high: number): Way {
  const u = upAt(x, y);
  const [r, e] = [RADIUS + high, RADIUS + VIEWER.high];
  return seenWay([u[0] * r - UP[0] * e, u[1] * r - UP[1] * e, u[2] * r - UP[2] * e]);
}

/** Degrees to the right of straight ahead and over the horizon. */
export const angles = (v: Way): readonly [side: number, up: number] => [Math.atan2(v[0], -v[2]) / RAD, Math.asin(Math.min(1, Math.max(-1, v[1] / Math.hypot(...v)))) / RAD];

/**
 * The time of this level, in days since noon of 25 June 2025 (Greenwich), when the Earth was full in this sky. By JPL's
 * ephemeris the sun stood over longitude 183.14 then and goes round by 12.2 degrees a day, one and a half degrees under
 * the pole's horizon; the stars turn by 13.18 degrees a day.
 */
export const SUN = { lon: 183.14, aDay: 12.2, up: -1.48 } as const;
export const STARS_A_DAY = 13.18;
/** When a run begins, and when it is over. */
export const DAYS = [-0.2, 8.6] as const;
/** The sun climbs a little higher towards the end than it did in that week: as high as it does there half a year later. */
export const sunLift = (day: number): number => {
  const t = Math.min(1, Math.max(0, (day - 2.6) / 4));
  return 2.8 * t * t * (3 - 2 * t);
};
export const sunLon = (day: number): number => SUN.lon - SUN.aDay * day;
/** Towards the sun, in the pole's frame and as the viewer sees it. */
export const sunWay = (day: number): Way => wayOf(sunLon(day), SUN.up + sunLift(day));

/** The Earth over the northern rim: where it stood that day. Its slow nodding by six degrees in a fortnight is left out, and it is drawn larger than it is (2 degrees across). */
export const EARTH = { lon: 4, up: 6.2 } as const;
export const earthWay = (): Way => wayOf(EARTH.lon, EARTH.up);

/** The hours of which the pictures know how far the sun is over or under what hides it, at every point: three to a picture. */
export const KEYS = 15;
export const keyDay = (k: number): number => DAYS[0] + ((DAYS[1] - DAYS[0]) * k) / (KEYS - 1);
/** How many degrees over and under that edge they can tell. */
export const MARGIN = 3.2;
/** The hours of the three pictures of light that is thrown back by lit slopes. */
export const BOUNCES = [2.6, 4.6, 8.2] as const;

/**
 * The pictures of the land: one ahead, like a photograph, `side` as wide to the left and right as it is far away; and
 * the whole circle as a band round the viewer. `from` and `to` are the rises they reach: metres up for a metre ahead.
 */
export const VIEWS = {
  ahead: { side: 1, from: -0.46, to: 0.1025, wide: 4096, high: 1152 },
  around: { from: -1.5, to: 0.14, wide: 3072, high: 768 },
} as const;
/** The distances they can tell (metres; kept as logarithms). */
export const REACH = [1_000, 200_000] as const;
/** What the brightest point of the pictures stands for: how bright the ground itself is, and the light thrown back (they are kept as square roots). */
export const MOST = { paint: 0.36, bounce: 0.5 } as const;

// ---------------------------------------------------------------- the sky

/** The ecliptic's slant against the equator, how far the longitudes have moved since the year 2000, and where the sun stood in them at the noon this level counts from. */
const SLANT = 23.439 * RAD;
const MOVED = 0.356;
const SUN_THEN = 94.18;
/** The Moon's north pole leans by 1.54 degrees from that of the ecliptic, in 2025 towards this longitude. */
const LEAN = { by: 1.543, to: 82.2 } as const;

/** A direction by longitude and latitude on the ecliptic. */
const onEcliptic = (lon: number, lat: number): Way => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
const NORTH = onEcliptic(LEAN.to, 90 - LEAN.by);
const FIRST = unit([1 - NORTH[0] * NORTH[0], -NORTH[0] * NORTH[1], -NORTH[0] * NORTH[2]]);
const SECOND = cross(NORTH, FIRST);
const turnOf = (e: Way): number => Math.atan2(dot(e, SECOND), dot(e, FIRST)) / RAD;
/** What brings the longitudes of the sky onto those of the map, at the noon this level counts from. */
const OFF = SUN.lon - turnOf(onEcliptic(SUN_THEN, 0));

/** Where a place of the sky (right ascension and declination, degrees, for the year 2000) stood over the pole at that noon, in the pole's frame. */
export function skyWay(ra: number, dec: number): Way {
  const [a, d] = [ra * RAD, dec * RAD];
  const [x, y, z] = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
  const [v, w] = [y * Math.cos(SLANT) + z * Math.sin(SLANT), z * Math.cos(SLANT) - y * Math.sin(SLANT)];
  const e = onEcliptic(Math.atan2(v, x) / RAD + MOVED, Math.asin(Math.min(1, Math.max(-1, w))) / RAD);
  return wayOf(turnOf(e) + OFF, -Math.asin(Math.min(1, Math.max(-1, dot(e, NORTH)))) / RAD);
}

/** The picture of the Milky Way goes round the pole's sky, from under its horizon almost to overhead (degrees); `grain`: how many of its faint stars are drawn one by one. */
export const HEAVEN = { from: -22, to: 82, wide: 4096, high: 1184, grain: 14_000 } as const;

/** The camera sees no further than some two kilometres: what flies about out there is drawn so much nearer and smaller, which looks the same from the eye. */
export const CLOSER = 0.07;

/** Dust hops at so many places; how high the shadow lies over each is known for every one of the `KEYS`. */
export const DUST = { most: 2600, near: 2_600, far: 27_000 } as const;
/** Where stones of the sky fall: large ones for four lines (degrees to the right of straight ahead, up for a metre ahead), small ones for fewer. All beside the board. */
export const GREAT = [[25, -0.115], [-31, -0.2], [33, -0.17]] as const;
export const SMALL = [[17, -0.24], [-19, -0.29], [29, -0.29], [-28, -0.115], [36, -0.1], [-36, -0.27], [21, -0.1], [-23, -0.36], [38, -0.33], [-39, -0.17]] as const;
