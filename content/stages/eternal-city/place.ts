/**
 * Where everything stands in "Eternal City": two banks of the Tiber, put together out of the parts of one
 * large model of a Roman temple district (Shahriar Shahrabi, "Rome River Side"), an aqueduct behind them and
 * a galley between. `scripts/build-city.ts` reads these numbers too: run `cut light` again whenever a bank, an
 * eye, a fire or a tree moves, and `arches` when the aqueduct does.
 *
 * Three spaces: the model's own (metres as it was built, x right, z towards its river), the place itself
 * (metres; the viewer's eye is over 0,0, y counts from the surface of the river, what is ahead has a negative
 * z), and the world of the game, in which a metre is `METRE` units.
 */

/** The game's camera. */
export const EYE = [0, 0.54, 31] as const;
/** Units of the world to a metre: so many that the board hangs over the water and does not stand in it. */
export const METRE = 3;
/** The viewer's eye, metres over the river. */
export const UP = 4.08;
/** Metres to one unit of the model, measured on its people; and how high its zero lies over the river. */
export const MODEL = { metre: 77, over: 1.08 } as const;

/** From the place (metres) into the world. */
export const inWorld = (x: number, y: number, z: number): readonly [number, number, number] => [EYE[0] + x * METRE, EYE[1] + (y - UP) * METRE, EYE[2] + z * METRE];
/** The river's surface in the world. */
export const WATER = EYE[1] - UP * METRE;

const RAD = Math.PI / 180;

/** How a part of the model is set down: the place `pivot` of its own comes to lie at `at`, turned to the left by `turn` degrees. */
export interface Laying {
  readonly pivot: readonly [x: number, z: number];
  readonly at: readonly [x: number, z: number];
  readonly turn: number;
}
/** From the model's own metres into the place. */
export function laid(l: Laying, x: number, z: number): readonly [x: number, z: number] {
  const [c, s] = [Math.cos(l.turn * RAD), Math.sin(l.turn * RAD)];
  const [dx, dz] = [x - l.pivot[0], z - l.pivot[1]];
  return [l.at[0] + c * dx + s * dz, l.at[1] - s * dx + c * dz];
}
/** So many degrees to the right of straight ahead, and so many metres away. */
export const seenAt = (degrees: number, far: number): readonly [x: number, z: number] => [Math.sin(degrees * RAD) * far, -Math.cos(degrees * RAD) * far];

/** The edge of the quay in the model, its posts (every four metres), how high they are, and how high a flame in the bowl on one of them burns. */
export const QUAY = { edge: 20.3, posts: 20, every: 4, top: 1.95, flame: 2.38 } as const;
/** A bowl of fire stands on each of them: how large, beside those of the temples. */
export const BOWL = 0.5;

/** The right bank: the temple of Jupiter with its stair, and the hall beside it. */
export const RIGHT: Laying = { pivot: [7, QUAY.edge], at: seenAt(10.3, 37.2), turn: -44 };
/** The left bank: a row of houses with stalls before them. */
export const HOUSES: Laying = { pivot: [-12.3, QUAY.edge], at: seenAt(-18, 52), turn: 40 };
/** The round temple steps forward, so that it stands over the houses: its middle comes to lie where this place of theirs is. */
export const ROUND: Laying = { pivot: [-21, -21], at: laid(HOUSES, -14.8, -11.7), turn: 40 };
/** The quay goes on beyond the houses: the same stretch of it once more, on the far side of its end. */
export const BEYOND: Laying = { pivot: [-12.2, QUAY.edge], at: laid(HOUSES, -34.2, QUAY.edge), turn: 40 };

// ---------------------------------------------------------------- fire

/** What burns: together with others of its kind it is lit, flares up and goes out. */
export type Fires = 'quay' | 'stalls' | 'altars' | 'jove' | 'vesta';
export interface Fire {
  readonly kind: Fires;
  /** Metres. */
  readonly at: readonly [x: number, y: number, z: number];
  /** How tall its flame is (metres), and how much light it gives (a torch on the quay is 1). */
  readonly tall: number;
  readonly power: number;
  /** Which bank it is on: -1 left, 1 right; and how far along the quay from the middle of the river outwards (metres), for what runs from fire to fire. */
  readonly bank: -1 | 1;
  readonly along: number;
}

const fire = (l: Laying, kind: Fires, [x, y, z]: readonly [number, number, number], tall: number, power: number): Fire => {
  const [px, pz] = laid(l, x, z);
  const right = l === RIGHT;
  return { kind, at: [px, y + MODEL.over, pz], tall, power, bank: right ? 1 : -1, along: right ? x + 3 : l === BEYOND ? 21.9 - 12.2 - x : -12.3 - x };
};
/** The posts of a stretch of the quay, where they stand along it in the model. */
const row = (from: number, to: number): readonly number[] => Array.from({ length: Math.round((to - from) / QUAY.every) + 1 }, (_, i) => from + i * QUAY.every);
export const POSTS = { right: row(-3, 33), houses: row(-33.2, -13.2), beyond: row(-29.2, -17.2) } as const;
const torches = (l: Laying, posts: readonly number[]): Fire[] => posts.map((x) => fire(l, 'quay', [x, QUAY.flame, QUAY.posts], 0.62, 1));

/** Every fire of the city. */
export const FIRES: readonly Fire[] = [
  // One on every post of the quay.
  ...torches(RIGHT, POSTS.right),
  ...torches(HOUSES, POSTS.houses),
  ...torches(BEYOND, POSTS.beyond),
  // A lamp under every awning.
  ...([[6, 13], [16, 13], [24, 14.5]] as const).map(([x, z]) => fire(RIGHT, 'stalls', [x, 2.65, z], 0.2, 0.7)),
  ...([[-28.5, 14], [-23.5, 14], [-18.5, 14]] as const).map(([x, z]) => fire(HOUSES, 'stalls', [x, 2.65, z], 0.2, 0.7)),
  // The great baskets of fire on the terraces of both temples.
  ...([[14.3, 8.85, -9.6], [-0.5, 8.85, -9.6]] as const).map((at) => fire(RIGHT, 'altars', at, 1.2, 3.4)),
  ...([[-29.2, 5.75, -8.9], [-11.3, 5.75, -10.95]] as const).map((at) => fire(ROUND, 'altars', at, 1.2, 3.4)),
  // The light in the great temple, and the fire in the round one, which must never go out.
  fire(RIGHT, 'jove', [7, 13.4, -20], 0, 10),
  fire(ROUND, 'vesta', [-21, 9.6, -21], 2.2, 34),
];

/** Windows of the houses in which a lamp burns: the middle of each pane, how bright it is, and by which daylight it is put out. All of them look out over the quay. */
export interface Lit {
  readonly at: readonly [x: number, y: number, z: number];
  readonly bright: number;
  readonly out: number;
}
export const PANE = { wide: 0.6, high: 0.95 } as const;
export const WINDOWS: readonly Lit[] = ([[-21.5, 6.02, 0.9, 0.4], [-18.22, 6.12, 0.55, 0.2], [-16.57, 6.05, 1, 0.34], [-13.58, 6.05, 0.7, 0.27]] as const).map(([x, y, bright, out]) => {
  const [px, pz] = laid(HOUSES, x, 12.42);
  return { at: [px, y + MODEL.over, pz], bright, out };
});

// ---------------------------------------------------------------- the sky's light

/** Where the moon stands, out of sight behind the viewer's left shoulder (degrees to the right of straight ahead, and over the horizon). */
export const MOON = { azimuth: -122, height: 27 } as const;
/** The sun rises behind the viewer's left shoulder, and goes forward as it climbs: the side it comes from at so many degrees over the horizon. */
export const SUN = { azimuth: -112, forward: 0.9 } as const;
export const sunSide = (height: number): number => SUN.azimuth + SUN.forward * Math.max(0, height);
/** Towards a light of the sky: right, up, towards the viewer. */
export const towardsSky = (azimuth: number, height: number): readonly [number, number, number] => [Math.sin(azimuth * RAD) * Math.cos(height * RAD), Math.sin(height * RAD), -Math.cos(azimuth * RAD) * Math.cos(height * RAD)];

/**
 * The stars are those of a night of the year 204, when the games of the centuries were held here: the last of
 * May, some two hours before midnight, as one saw them looking south (the hour in the sun's own time). `side`
 * and `up`: how much of the sky the picture of the Milky Way has, degrees to each side and over the horizon.
 */
export const NIGHT = { year: 204, month: 5, day: 31, hour: 21.7, side: 48, up: 34 } as const;

// ---------------------------------------------------------------- the aqueduct

/** It runs away to the right: where its first pier stands (metres), the way it goes, the length of a piece (two of its great arches), how much larger it is than its model, and how many pieces there are. */
export const ARCHES = { x: -330, z: -270, turn: 22, size: 2.6, piece: 24, many: 17, foot: -0.6 } as const;
/** The heights of the sun for which its light is worked out (degrees): between them the level mixes. */
export const ARCH_SUNS = [3, 11, 25] as const;
/** Fires for signals stand on it over every pier, so high over its foot (metres, as it stands in the level). */
export const SIGNALS = { up: 57.9, every: 31.2, power: 26 } as const;
/** How many of them there are, and the place of number `k` (metres). */
export const SIGNAL_FIRES = 2 * ARCHES.many + 1;
export const signalPlace = (k: number): readonly [x: number, y: number, z: number] => {
  const way = k * SIGNALS.every;
  return [ARCHES.x + way * Math.cos(ARCHES.turn * RAD), ARCHES.foot + SIGNALS.up, ARCHES.z - way * Math.sin(ARCHES.turn * RAD)];
};
/** The place of its piece number `i`. */
export const archAt = (i: number): readonly [x: number, z: number] => [ARCHES.x + i * ARCHES.piece * ARCHES.size * Math.cos(ARCHES.turn * RAD), ARCHES.z - i * ARCHES.piece * ARCHES.size * Math.sin(ARCHES.turn * RAD)];

// ---------------------------------------------------------------- the far shore

/**
 * Beyond the aqueduct the river bends, and the land rises to the Janiculum. Its heights are the real ones
 * (TINITALY), as one sees them looking south from the field of Mars, where the games of the centuries were
 * held. `river`: how high over the sea the water lies there; `behind`: how far behind the aqueduct the shore
 * begins; `reach` and `wood`: how far the land goes, and what stands on it (all metres; `side` in degrees).
 */
export const SHORE = { lat: 41.9005, lon: 12.464, heading: 180, river: 17, behind: 95, reach: 3000, wood: 1700, side: 47, columns: 240, rows: 44 } as const;
/** How far away it begins, so many degrees to the right of straight ahead (metres). */
export const shoreAt = (degrees: number): number => {
  const [a, slope] = [degrees * RAD, 1 / Math.tan(ARCHES.turn * RAD)];
  return (ARCHES.x + ARCHES.z * slope) / (Math.sin(a) - Math.cos(a) * slope) + SHORE.behind;
};

// ---------------------------------------------------------------- the galley

/**
 * A quadrireme, thirty-eight metres long. In her model's own units: how high the river stands on her, the line
 * she is even about (z), and metres to a unit. She lies turned by `turn` degrees all the time, so her bow
 * points to the right and away; `rest` is where she lies while she waits (metres).
 */
export const GALLEY = { water: 38.5, middle: -15.4, metre: 38 / 285.7, turn: 215, rest: [-28.8, -123.3] } as const;
/** From her own metres (bow towards -x, water at 0) into the place, when she has rowed `way` metres on from where she rests. */
export function aboard(x: number, y: number, z: number, way = 0): readonly [x: number, y: number, z: number] {
  const [c, s] = [Math.cos(GALLEY.turn * RAD), Math.sin(GALLEY.turn * RAD)];
  return [GALLEY.rest[0] + c * (x - way) + s * z, y, GALLEY.rest[1] - s * (x - way) + c * z];
}
/** Her lights: two bowls of fire on her deck behind the sail, a lantern at the bow, and the great one at her stern (her own metres), with their light. */
export const LANTERNS = [[8.4, 3.5, 1.7, 9], [8.4, 3.5, -1.7, 9], [-10, 7, 0, 5], [16.6, 8.2, 0, 7]] as const;

// ---------------------------------------------------------------- trees

export interface Planted {
  readonly kind: 'cypress' | 'pine';
  readonly at: readonly [x: number, y: number, z: number];
  /** How much larger than its model, and how far turned (degrees). */
  readonly size: number;
  readonly turn: number;
}
const planted = (kind: Planted['kind'], l: Laying, x: number, y: number, z: number, size: number, turn: number): Planted => {
  const [px, pz] = laid(l, x, z);
  return { kind, at: [px, y + MODEL.over, pz], size, turn };
};
/** Cypresses on the terrace of the great temple, umbrella pines behind the hall and beside the houses. */
export const TREES: readonly Planted[] = [
  planted('cypress', RIGHT, -0.5, 8, -13, 1.7, 200),
  planted('cypress', RIGHT, 15.5, 8, -12, 1.9, 10),
  planted('cypress', RIGHT, 17.5, 8, -16, 2.2, 80),
  { kind: 'pine', at: [63.5, 14, -77], size: 1.9, turn: 40 },
  { kind: 'pine', at: [-58.5, 6, -72], size: 1.6, turn: 160 },
];
