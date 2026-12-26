/**
 * Where the level is: the floor of Ius Chasma, in the greatest canyon of the solar system (Valles Marineris,
 * Mars), a little before sunrise. `scripts/build-mars.ts` reads these numbers too: run `land` again when the
 * viewer or the sun moves, `ground` when a site of the foreground does.
 *
 * Two spaces: the place itself, in metres from the ground under the viewer's feet (x right, y up, z towards
 * the viewer, so that what is ahead has a negative z), and the world of the game, in which a metre is `METRE` units.
 */

/** The game's camera: what lies near is painted as it is seen from here. */
export const EYE = [0, 0.54, 31] as const;
/** Units of the world to a metre. */
export const METRE = 5.5;
/** The viewer's eye, metres over the ground: where the cameras on the rover's mast are as well. */
export const UP = 2.1;

/** The place on Mars, degrees north and east; the compass bearing of straight ahead. */
export const VIEW = { lat: -7.205, lon: -82.612, bearing: 106 } as const;

/** Degrees to the right of straight ahead where the sun comes up. This near the equator it climbs almost straight. */
export const SUN = -18;
/** The side the cold light of the night comes from. */
export const NIGHT = -84;

/** The picture of the near ground: the degrees to each side, and the rises (height over distance) it goes from and to. */
export const NEAR = { width: 5120, height: 1536, side: 60, from: -0.47, to: 0.27 } as const;

/** From the place (metres) into the world. */
export const inWorld = (x: number, y: number, z: number): readonly [number, number, number] => [EYE[0] + x * METRE, EYE[1] + (y - UP) * METRE, EYE[2] + z * METRE];
/** The way back. */
export const onSite = (x: number, y: number, z: number): readonly [number, number, number] => [(x - EYE[0]) / METRE, (y - EYE[1]) / METRE + UP, (z - EYE[2]) / METRE];

/** Something that stands on the ground: where (metres), how far it is turned to its left (degrees; 0 looks at the viewer), the places of its feet in its own metres, and how deep they have sunk in. */
export interface Standing {
  readonly x: number;
  readonly z: number;
  readonly turn: number;
  readonly feet: readonly (readonly [x: number, z: number])[];
  readonly sinks: number;
}
/** The rover, beside its own tracks, and its helicopter. */
export const ROVER: Standing = { x: 4.1, z: -9.5, turn: -40, feet: [[-1.2, 1.1], [1.2, 1.1], [-1.2, -0.05], [1.2, -0.05], [-1.2, -1.17], [1.2, -1.17]], sinks: 0.02 };
export const COPTER: Standing = { x: -3.2, z: -8.5, turn: 20, feet: [[-0.31, 0.31], [0.31, 0.31], [-0.31, -0.31], [0.31, -0.31]], sinks: 0.005 };

/** The cliff at the left: whatever flies there must be so `high` over the ground (metres) from `crest` metres before the viewer on, and climbs up to that on the way from `foot`. */
export const CLIFF = { foot: 11.3, crest: 13.7, high: 5.3 } as const;
export const overCliff = (z: number): number => CLIFF.high * Math.min(1, Math.max(0, (-z - CLIFF.foot) / (CLIFF.crest - CLIFF.foot)));

/** The way the wind blows over the ground (right, towards the viewer): across the ripples. */
export const WIND = [0.55, 0.835] as const;
