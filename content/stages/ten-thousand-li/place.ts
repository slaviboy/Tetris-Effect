/**
 * Where everything stands in "Ten Thousand Li": the viewer hangs in the air beside a watchtower of the Great
 * Wall at Wulonggou, in the mountains of Laiyuan in Hebei, and looks north-north-east along it, to where it
 * climbs the next ridge. `scripts/build-watch.ts` reads these numbers too: run its steps again when they change.
 *
 * Two spaces: the map of the scan (metres east and north of its middle, metres above the sea), and the place
 * as the viewer sees it (metres from the eye: x right, y up, z towards the viewer).
 */

const RAD = Math.PI / 180;

/** The game's camera. */
export const EYE = [0, 0.54, 31] as const;

/** Where the middle of the scan lies on earth: found by laying its hills over the map of heights. */
export const EARTH = { lat: 39.482434, lon: 114.928025 } as const;

/** The viewer's eye on the scan's map, and the bearing of straight ahead (degrees from the north by way of the east). */
export const VIEWER = { east: -35, north: -35, high: 1004.5 } as const;
export const BEARING = 20.5;

const [SIN, COS] = [Math.sin(BEARING * RAD), Math.cos(BEARING * RAD)];

/** Twice the earth's radius, a little more for the air that bends the light along it. */
export const ROUND = 2 * 6_371_000 * 1.15;

/** From the map to the place as the viewer sees it. */
export function seen(east: number, north: number, high: number): readonly [x: number, y: number, z: number] {
  const [e, n] = [east - VIEWER.east, north - VIEWER.north];
  return [e * COS - n * SIN, high - VIEWER.high - (e * e + n * n) / ROUND, -(e * SIN + n * COS)];
}

/** A direction on the map (degrees from the north by way of the east) as degrees to the right of straight ahead, -180..180. */
export const sideOf = (compass: number): number => ((((compass - BEARING) % 360) + 540) % 360) - 180;

/**
 * The pictures: one ahead, like a photograph, `side` as wide to the left and right as it is far away; and the rest of
 * the circle as a band round the viewer. `from` and `to` are the rises they reach: metres up for a metre ahead.
 */
export const FRONT = { side: 1, from: -0.5, to: 0.25, wide: 4096, high: 1536 } as const;
export const RING = { from: -0.6, to: 0.4, wide: 3072, high: 384 } as const;
/** The distances they can tell (metres; kept as logarithms). */
export const REACH = [8, 60_000] as const;
/** How much light the brightest point of a picture of light stands for; they are kept as square roots, finer where it is dark. */
export const MOST = { open: 2, sun: 2.5, fire: 12 } as const;

/** Where the sun stands whose light the pictures hold: degrees to the right of straight ahead, and over the horizon. */
export const SUNS = [[80, 2.5], [87, 9], [104, 24]] as const;
/** And the moon: behind the viewer's left shoulder. */
export const MOON = [-150, 38] as const;

/** The near watchtower: the middle of its foot and the height of its roof. */
export const TOWER = { east: -37.7, north: 25.8, foot: 1001.5, roof: 1014.5 } as const;
