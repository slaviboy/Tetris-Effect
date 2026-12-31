/**
 * Where everything stands in "Folded Sky": the viewer hangs in the air over Crater Lake in Oregon, half a kilometre
 * above the water, and looks west-south-west past Wizard Island to the western rim. `scripts/build-crater.ts` reads
 * these numbers too: run its steps again when they change.
 *
 * Two spaces: the map (metres east and north of the middle of the lake, metres above the sea), and the place as the
 * viewer sees it (metres from the eye: x right, y up, z towards the viewer).
 */

const RAD = Math.PI / 180;

/** The game's camera. */
export const EYE = [0, 0.54, 31] as const;

/** The middle of the lake on earth and in the grid of the survey's maps (UTM 10 north, metres), which is turned a little against the true north. */
export const EARTH = { lat: 42.9425, lon: -122.108 } as const;
export const GRID = { east: 572_773, north: 4_754_815, turned: 0.608 } as const;
/** The water's level when it was measured (metres above the sea). */
export const LAKE = 1882.5;

/** The viewer's eye on the map, and the bearing of straight ahead (degrees from the north by way of the east). */
export const OVER = 520;
export const VIEWER = { east: -1527, north: 904, high: LAKE + OVER } as const;
export const BEARING = 256;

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
 * The pictures of the land: one ahead, like a photograph, `side` as wide to the left and right as it is far away; and
 * the whole circle as a band round the viewer. `from` and `to` are the rises they reach: metres up for a metre ahead.
 * And both once more as the lake mirrors them: seen from the eye's own image, as deep under the water as it is over it.
 */
export const VIEWS = {
  ahead: { side: 1, from: -0.46, to: 0.04, wide: 4096, high: 1024 },
  around: { from: -0.5, to: 0.06, wide: 4096, high: 384 },
  below: { side: 1, from: 0.06, to: 0.46, wide: 2560, high: 512 },
  under: { from: 0.04, to: 0.5, wide: 2048, high: 184 },
} as const;
/** The distances they can tell (metres; kept as logarithms). */
export const REACH = [800, 90_000] as const;
/** How much light the brightest point of a picture of light stands for; they are kept as square roots, finer where it is dark. */
export const MOST = { open: 2, sun: 2.5 } as const;

/** Where sun and moon stand whose light the pictures hold (degrees to the right of straight ahead, and over the horizon): as they did on the morning of 28 October 2023. */
export const SUNS = [[-147, 0.9], [-144.5, 3.5], [-138.5, 9], [-124, 20]] as const;
export const MOONS = [[14.5, 16.5], [25, 5.5]] as const;
/** When the run begins there (Pacific daylight time), and on which day: for the stars. */
export const NIGHT = { year: 2023, month: 10, day: 28, clock: 5.6 } as const;
