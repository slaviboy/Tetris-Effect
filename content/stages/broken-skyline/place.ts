/**
 * Where everything stands in "Broken Skyline": the viewer stands high up in a gutted tower and looks out over a bombed city,
 * down into a square, and along a boulevard to the broken skyline behind which the bombs go off. The builder
 * (`scripts/build-skyline.ts`) reads these numbers too: run its steps again when they change.
 *
 * The place is told in metres from the eye: x right, y ahead, z up. In the level the same metres are units of the game,
 * with y up and -z ahead (`toWorld`).
 */

const RAD = Math.PI / 180;

/** The game's camera. */
export const EYE = [0, 0.54, 31] as const;

/** How high the viewer stands over the streets. */
export const HIGH = 24;

/** From metres seen from the eye to the game's space. */
export const toWorld = (x: number, y: number, z: number): readonly [x: number, y: number, z: number] => [EYE[0] + x, EYE[1] + z, EYE[2] - y];

/** A way from the eye: degrees to the right of straight ahead and over the horizon, as x, y, z of the game. */
export function direction(side: number, up: number): readonly [x: number, y: number, z: number] {
  const [a, e] = [side * RAD, up * RAD];
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}

/**
 * The picture of the city, like a photograph: `side` as wide to the left and right as things are far away, from one rise
 * to another (metres up for a metre ahead).
 */
export const CITY = { side: 1, from: -0.42, to: 0.2, wide: 4096, high: 1270 } as const;
/** What wet ground mirrors, and the light that hangs in the air: half as fine. The first ends at the horizon. */
export const WET = { side: 1, from: -0.42, to: 0.02, wide: 2048, high: 450 } as const;
export const AIR = { side: 1, from: -0.42, to: 0.4, wide: 2048, high: 840 } as const;
/** The clouds over it, from just under the horizon to over the edge of the picture. */
export const SKY = { side: 1, from: -0.02, to: 0.42, wide: 2048, high: 450 } as const;
/** The distances it can tell (metres; kept as logarithms). */
export const REACH = [20, 60_000] as const;
/**
 * The brightest light each kind of picture can tell. What is lit: by the open sky, by what burns and by the sun, and by the
 * bombs; then light in the air, in the streets' mirror and on the clouds.
 */
export const MOST = { open: 2, sun: 4, bomb: 3, air: 0.5, wet: 4, deck: 4, bolt: 20 } as const;

/** Two decks of cloud: how high over the eye each hangs (metres). The high one lies behind the bombs, the low one comes with the rain. */
export const DECKS = { high: 4600, storm: 1000 } as const;

/**
 * The simulated pictures (`scripts/fluid.ts`), one beside the other on a sheet. `wide`, `high`: points of one of them;
 * `across` and `low`: how wide it is and where its foot lies, as shares of its box's height; `way`: how far a point goes at
 * most until the next picture (share of a picture); `steps`: how long they take, in steps of the simulation, and `early`
 * how much closer together the first ones are.
 */
export interface Sheet {
  readonly columns: number;
  readonly rows: number;
  readonly frames: number;
  readonly round?: boolean;
  readonly wide: number;
  readonly high: number;
  readonly across: number;
  readonly low: number;
  readonly way: number;
  readonly steps: number;
  readonly early: number;
}
export const SHEETS = {
  great: { columns: 8, rows: 6, frames: 48, wide: 512, high: 576, across: 0.857, low: -0.012, way: 0.05, steps: 430, early: 1.5 },
  other: { columns: 8, rows: 5, frames: 40, wide: 384, high: 432, across: 0.857, low: -0.012, way: 0.05, steps: 400, early: 1.5 },
  column: { columns: 8, rows: 6, frames: 48, round: true, wide: 320, high: 384, across: 0.8326, low: -0.004, way: 0.03, steps: 288, early: 1 },
  flames: { columns: 8, rows: 8, frames: 64, round: true, wide: 240, high: 200, across: 1.14, low: -0.004, way: 0.08, steps: 256, early: 1 },
} as const satisfies Readonly<Record<string, Sheet>>;
/** The brightest the sheets can tell: their own fire (kept as its fourth root) and light that falls on them (its root). */
export const BURNS = { fire: 16, flames: 0.5, lit: 2.5 } as const;

/**
 * Where the bombs go off: degrees to the right of straight ahead, and how far away (metres). Their light is drawn from
 * three heights of the ball of fire as it rises (degrees over the horizon), each as wide as it is then.
 */
export const BOMBS = {
  left: { side: -27, far: 11_500 },
  right: { side: 27.5, far: 13_000 },
  heights: [
    { up: 1.6, wide: 3 },
    { up: 6, wide: 4.5 },
    { up: 11.5, wide: 7 },
  ],
} as const;

/** The sun in its smoke: high, and close to the skyline (degrees to the right, over the horizon). It goes down to the right. */
export const SUNS = [
  { side: 20.5, up: 9 },
  { side: 23, up: 2.6 },
] as const;

/** Where the sky glows by itself: over the fires beyond the horizon, after the sun and before it (degrees to the right). */
export const GLOW = 9;

/** A fire in the ruins: its place (metres from the eye, the flames' foot) and how large it is (1: a room). */
export interface Fire {
  readonly at: readonly [x: number, y: number, z: number];
  readonly size: number;
}

/** What burns: to the left and to the right, near ones first. */
export const FIRES: { readonly left: readonly Fire[]; readonly right: readonly Fire[] } = {
  left: [
    { at: [-62, 92, -19], size: 1.6 },
    { at: [-44, 101, -13], size: 1.3 },
    { at: [-36, 78, -23.4], size: 0.7 },
    { at: [-45, 150, -22], size: 1.5 },
    { at: [-92, 176, -15], size: 2.2 },
    { at: [-96, 264, -18], size: 2.6 },
    { at: [-236, 372, -14], size: 4 },
    { at: [-205, 520, -12], size: 5 },
  ],
  right: [
    { at: [55, 90, -11], size: 1.4 },
    { at: [33, 76, -23.4], size: 0.8 },
    { at: [47, 130, -21], size: 1.5 },
    { at: [104, 158, -16], size: 2.2 },
    { at: [93, 236, -17], size: 2.4 },
    { at: [212, 330, -14], size: 4 },
    { at: [226, 560, -12], size: 5 },
  ],
};
