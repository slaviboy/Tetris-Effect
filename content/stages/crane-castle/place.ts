/**
 * Where everything stands in "Crane Castle": the viewer hangs over the garden east of the keep of Tsuruga Castle in Aizu
 * and looks due west, over cherry trees in blossom, to its white walls. The builders in `scripts/` read these numbers too:
 * run their steps again when they change.
 *
 * Two spaces: the map of the castle's scan (metres: `east` and `north` of its middle, `high` over its ground), and the
 * place as the viewer sees it (metres from the eye: x right, y up, z towards the viewer).
 */

const RAD = Math.PI / 180;

/** The game's camera. */
export const EYE = [0, 0.54, 31] as const;

/** Where the keep stands on earth, and how high its ground lies over the sea. */
export const EARTH = { lat: 37.4877, lon: 139.9298, high: 226 } as const;

/** The viewer's eye on the scan's map, and the bearing of straight ahead (degrees from the north by way of the east). */
export const VIEWER = { east: 62, north: -14, high: 11 } as const;
export const BEARING = 270;

const [SIN, COS] = [Math.sin(BEARING * RAD), Math.cos(BEARING * RAD)];

/** Twice the earth's radius, a little more for the air that bends the light along it. */
export const ROUND = 2 * 6_371_000 * 1.15;

/** From the map to the place as the viewer sees it. */
export function seen(east: number, north: number, high: number): readonly [x: number, y: number, z: number] {
  const [e, n] = [east - VIEWER.east, north - VIEWER.north];
  return [e * COS - n * SIN, high - VIEWER.high - (e * e + n * n) / ROUND, -(e * SIN + n * COS)];
}

/**
 * The place stands round the eye twice as large as life: then the roof the ninja run on is behind the blocks, as the eye
 * expects of a background, and everything moves half as much when the view sways.
 */
export const SCALE = 2;

/** A direction on the map (degrees from the north by way of the east) as degrees to the right of straight ahead, -180..180. */
export const sideOf = (compass: number): number => ((((compass - BEARING) % 360) + 540) % 360) - 180;

/**
 * The two pictures, both like photographs: `side` as wide to the left and right as things are far away, from one rise to
 * another (metres up for a metre ahead). `NEAR` holds the roof on the left, the great wall's corner and the guard on it;
 * `FAR` is whole behind them, so that nothing tears when the view sways.
 */
export const FAR = { side: 1, from: -0.42, to: 0.4, wide: 4096, high: 1680 } as const;
export const NEAR = { side: 1, from: -0.42, to: 0.119, wide: 4096, high: 1104 } as const;
/** The distances they can tell (metres; kept as logarithms). */
export const REACH = [6, 60_000] as const;
/** The brightest light each kind of picture can tell. */
export const MOST = { open: 2, sun: 2, fire: 4 } as const;

/**
 * The night of 12 to 13 April 2025, when the full moon of the cherry blossom went down behind the castle: the hour in Japan,
 * degrees to the right of straight ahead, degrees over the horizon. The sun came up behind the viewer at 5:13. A run begins at `clock`.
 */
export const NIGHT = { year: 2025, month: 4, day: 13, clock: 4.25 } as const;
export const MOON_PATH = [
  [3.5, -26.7, 15.4],
  [4, -21.7, 10],
  [4.25, -19.4, 7.2],
  [4.5, -17.1, 4.5],
  [4.75, -14.9, 1.6],
  [5, -12.7, -1.2],
] as const;
/** The moon the picture is lit by, and two suns: just risen, and in the middle of the morning. Bearing and height. */
export const MOONLIGHT = [249, 10] as const;
export const SUNS = [
  [82, 4.5],
  [103, 31],
] as const;

/** The roof the ninja run on: the south end of the long gallery once more, turned over and set down close to the viewer. */
export const RIDGE = {
  /** Its middle line, and how high a sole touches it. */
  east: 42,
  high: 11,
  /** Where it comes into view, and where it ends. */
  from: -40,
  to: -20.4,
} as const;

/** The top of the garden wall before the keep, which the ninja reach next: they leap over the gap in it, before the lit wall of the porch. */
export const PARAPET = { east: 9.8, high: 13.45, from: -14, to: 11.3 } as const;

/**
 * The corner of the great wall: where its edges meet, how high its top is and how wide, and by how much it is turned
 * against the scan's map (degrees to the right: so much that its south side is hidden from the viewer).
 */
export const CORNER = { east: 53.6, north: -12.2, high: 8.3, wide: 4.8, turn: 13 } as const;
/** The guard and his fire on it (`facing`: the way he looks, as a bearing). */
export const GUARD = { east: 52.2, north: -9.4, facing: 140, tall: 1.72 } as const;
export const FIRE = { east: 52.7, north: -11.2, tall: 0.95 } as const;
