/**
 * Where everything stands in "Open Arms": the viewer hangs in the air beside the summit of Corcovado, before the
 * statue of Christ and to its left, and looks past it to the south: over the lagoon and Ipanema out to sea.
 * `scripts/build-rio.ts` reads these numbers too: run its steps again when the numbers of that thing change.
 *
 * Three spaces: the city's own map (metres east and north, SIRGAS 2000 / UTM 23 south, and metres above the
 * sea), the place as the viewer sees it (metres from the eye: x right, y up, z towards the viewer), and the
 * world of the game, in which the summit stands in its true size and the city is a picture round the viewer.
 */

const RAD = Math.PI / 180;

/** The game's camera. */
export const EYE = [0, 0.54, 31] as const;

/** The statue: the middle of its pedestal on the city's map, the floor it stands on (metres above the sea), which way it looks (degrees from the north by way of the east), and how tall it is with its pedestal. */
export const STATUE = { east: 683_479.6, north: 7_460_685.2, floor: 701, faces: 82.5, tall: 38 } as const;

/** The viewer's eye: how far from the statue and in which direction of the compass, metres above the sea; and the bearing of straight ahead. */
export const VIEWER = { from: 44, away: 92, high: 720 } as const;
export const BEARING = 200;
export const EYE_EAST = STATUE.east + Math.sin(VIEWER.from * RAD) * VIEWER.away;
export const EYE_NORTH = STATUE.north + Math.cos(VIEWER.from * RAD) * VIEWER.away;

const [SIN, COS] = [Math.sin(BEARING * RAD), Math.cos(BEARING * RAD)];

/** Twice the earth's radius, a little more for the air that bends the light along it. */
const ROUND = 2 * 6_371_000 * 1.15;

/** From the map to the place as the viewer sees it. */
export function seen(east: number, north: number, high: number): readonly [x: number, y: number, z: number] {
  const [e, n] = [east - EYE_EAST, north - EYE_NORTH];
  return [e * COS - n * SIN, high - VIEWER.high - (e * e + n * n) / ROUND, -(e * SIN + n * COS)];
}

/** A direction on the map (degrees from the north by way of the east) as degrees to the right of straight ahead, -180..180. */
export const sideOf = (compass: number): number => ((((compass - BEARING) % 360) + 540) % 360) - 180;

/**
 * The pictures of the city. The one ahead is flat, like a photograph: across, and up and down, in parts of the
 * distance straight ahead. The rest of the circle is a coarse ring (degrees across, height over distance up).
 */
export const FRONT = { wide: 4096, high: 1024, side: 1.02, from: -0.46, to: 0.06 } as const;
export const RING = { wide: 2048, high: 256, from: -0.6, to: 0.1 } as const;
/** Metres from the eye to where the city's picture begins; what is nearer is the summit, which really stands there. */
export const NEAR = 200;
/** How far away a point of the city is: the logarithm between these two distances, in two bytes. */
export const REACH = [150, 60_000] as const;
/** Shadows are kept as the height of the sun (degrees) from which on it reaches a point: from this to that. */
export const STANDS = [-2, 48] as const;

/** The first of January: where the sun comes up out of the sea (degrees from the north by way of the east). It rises steeply there; the little that it moves sideways meanwhile is left out. */
export const SUNRISE = 111;
export const SUN_SIDE = sideOf(SUNRISE);
