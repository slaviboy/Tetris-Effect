/**
 * Where everything stands in "The Lost Kingdom": the viewer hangs over a pool in the rainforest and looks due east, to an
 * old gate through which a stream comes, and down over a carved wall. The builders in `scripts/` read these numbers too:
 * run their steps again when they change.
 *
 * The place is put together out of real ones: the arch of Labná, the frieze of Xunantunich, the painted temple of Copán that is
 * called Rosalila, and Copán's stela A and altar Q have never stood beside each other. The sky over it is a real one: Tikal's, in the night of 20 to
 * 21 December 2012, when the calendar of the Maya came round to 13.0.0.0.0.
 *
 * Two spaces: the site (metres: x to the right, y up from the water, z ahead of the viewer), and the place as the viewer
 * sees it (metres from the eye: x right, y up, z towards the viewer).
 */

const RAD = Math.PI / 180;

/** The game's camera. */
export const EYE = [0, 1.0826, 31] as const;

/** How high the viewer hangs over the water. */
export const EYE_HIGH = 3.86;

/**
 * The place stands round the eye this many times as large as life. Together with `EYE_HIGH` it puts the water right under
 * the board's foot, and the board stands over the pool as a stela stands at its shore.
 */
export const SCALE = 2.97;
/** The water's level in the game's world, and how far ahead of the viewer the board stands in it (metres). */
export const WATER_Y = EYE[1] - EYE_HIGH * SCALE;
export const BOARD_AHEAD = EYE[2] / SCALE;

/** From the site to metres from the eye. */
export const seen = (x: number, y: number, z: number): readonly [x: number, y: number, z: number] => [x, y - EYE_HIGH, -z];

/** The viewer looks due east (degrees from the north by way of the east). */
export const BEARING = 90;
/** A bearing as degrees to the right of straight ahead, -180..180. */
export const sideOf = (compass: number): number => ((((compass - BEARING) % 360) + 540) % 360) - 180;

/** Tikal, on earth. */
export const EARTH = { lat: 17.222, lon: -89.6237 } as const;

/**
 * The pictures, all like photographs: `side` as wide to the left and right as things are far away, from one rise to
 * another (metres up for a metre ahead). `NEAR` holds what stands close by, `FAR` is whole behind it, the bed of the pool
 * included, so that nothing tears when the view sways; it goes on far below what the eye sees, because water bends the sight down. `MIRROR` is drawn from the eye's own reflection under the water,
 * as if the water were a window.
 */
export const FAR = { side: 1, from: -0.62, to: 0.38, wide: 4096, high: 2048 } as const;
export const NEAR = { side: 1, from: -0.45, to: 0.38, wide: 4096, high: 1700 } as const;
export const MIRROR = { side: 1, from: -0.05, to: 0.75, wide: 2048, high: 820 } as const;
/** The light that hangs in the mist before the far picture, half as fine as that. */
export const AIR = { wide: 2048, high: 1024 } as const;
/** The distances they can tell (metres; kept as logarithms). */
export const REACH = [4, 400] as const;
/** The brightest light each kind of picture can tell. */
export const MOST = { open: 2, sun: 3, own: 4, air: 0.25 } as const;

/** The night: its clock counts on over midnight (hours, in Guatemala); a run begins at `clock`. */
export const NIGHT = { year: 2012, month: 12, day: 20, clock: 21.5, zone: -6 } as const;

/**
 * What went over that sky: hour of the clock, bearing, height (degrees). The half moon goes down behind the viewer; Venus,
 * the morning star, goes up through the gate, and the sun of the winter solstice after it.
 */
export const MOON_PATH = [
  [21.5, 263.2, 44.5],
  [22.5, 268.6, 30.5],
  [23.5, 273.0, 16.6],
  [24.5, 277.3, 2.8],
  [24.8, 278.6, -1.4],
] as const;
export const VENUS_PATH = [
  [28.5, 110.4, -2.9],
  [29, 112.6, 3.8],
  [29.25, 113.9, 7.1],
  [29.5, 115.2, 10.3],
  [30, 118.2, 16.7],
  [30.5, 121.7, 22.9],
  [31, 125.9, 28.9],
] as const;
export const SUN_PATH = [
  [28, 107.2, -33],
  [29, 109.4, -19.4],
  [29.5, 110.9, -12.7],
  [30, 112.7, -6.1],
  [30.4, 114.3, -0.8],
  [30.75, 115.9, 3.7],
  [31, 117.2, 6.9],
  [31.5, 120, 13.2],
  [32, 123.4, 19.3],
  [33, 131.9, 30.7],
  [34, 144, 40.3],
  [35, 160.7, 47],
  [36, 181.1, 49.3],
  [37, 201.2, 46.5],
  [38, 217.4, 39.4],
  [39, 229.3, 30.5],
] as const;

/**
 * The lights the pictures are drawn in (bearing and height): the moon behind the viewer; the sun as it stands in the gate,
 * which only the misty air shows; the sun of the morning, which comes through the trees on the right; and that of the afternoon,
 * which goes over the carvings from the side.
 */
export const MOONLIGHT = [263, 44] as const;
export const SUNS = { gate: [116.2, 4.4], morning: [141, 38.6], late: [227.5, 32.6] } as const;
/** Where the sky is brightest before sunrise. */
export const DAWN = 114.6;

/** The gate: where the middle of its opening stands, its floor, and how wide and high the opening is. */
export const GATE = { x: 16.6, z: 34.6, floor: 6.25, wide: 2.7, high: 4.5 } as const;
/** The carved wall under it: its foot in the water, and the edge the stream falls over. */
export const WALL = { from: 4.3, to: 27, foot: 25, lip: 29.6, high: 5.2 } as const;

/** The painted temple on its hill over the wood: the middle of its floor, which way it looks, and how many of its scan's metres are a metre. */
export const TEMPLE = { x: -21, y: 6.95, z: 49, facing: 3, size: 1.12 } as const;

/** The stela on the left bank and the altar before it (degrees to the right of towards the viewer). */
export const STELA = { x: -9.2, z: 14.6, facing: 24, tall: 3.7 } as const;
/**
 * The altar's top, where the jaguar lives: its middle and its height. It is altar Q, with the sixteen kings of Copán round it. In a
 * crypt beside the real one lay the bones of more than a dozen big cats, many of them jaguars.
 */
export const JAGUAR = { x: -6.7, y: 1.22, z: 12.7, facing: 62 } as const;

/** The pool's shore, all the way round: [x, z], the water inside. */
export const SHORE: readonly (readonly [x: number, z: number])[] = [
  [-3.4, 2], [-3.9, 7], [-4.5, 10], [-5.2, 12.2], [-6.4, 14.4], [-8.3, 17.2], [-9.8, 20.4], [-10.2, 23.8], [-8.8, 27.4], [-5.6, 30.2],
  [-1.6, 30.9], [2, 29.2], [4.2, 26.2], [5.2, 25.2], [27.2, 25.2], [27.4, 22.6], [24, 19.4], [19.2, 17], [15.2, 14.6], [11, 13.2], [7.9, 11.9], [6.3, 10.6], [5.9, 9.2], [6.2, 6.6], [6.6, 2],
];

/** The part of the water whose waves are worked out: its left and near corner, how wide and how long it is, and into how many cells it is cut. */
export const POOL = { x: -11, z: 7.6, wide: 39, long: 23.2, across: 1024, along: 608 } as const;
/** The deepest the map of the pool can tell (metres). */
export const DEEPEST = 4;
/** What of each colour a metre of this water takes away: limestone water, blue-green where it is deep. */
export const ABSORBS = [0.46, 0.082, 0.07] as const;

/** The fall: so many ways of a drop over the real stones, from left to right, a place every so many seconds; and the corner of the site and the size of the box they run through (metres). */
export const FALL = { ways: 640, places: 112, every: 1 / 30, from: [6, -0.5, 20], size: [18, 7.5, 13] } as const;

/** A direction to something in the sky as the viewer has it: degrees to the right of straight ahead and over the horizon. */
export function towards(side: number, up: number): readonly [x: number, y: number, z: number] {
  const [a, e] = [side * RAD, up * RAD];
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}
