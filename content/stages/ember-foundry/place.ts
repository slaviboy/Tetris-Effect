/**
 * Where everything stands in Ember Foundry's forge, in the hall's own space: metres, y 0 the floor, z along
 * the hall towards the viewer, x to the right. The tool that builds the hall out of its scans
 * (scripts/build-forge.ts) and the level's shaders both read it here.
 */
export type Point = readonly [number, number, number];

/** Where the viewer stands in the hall, and the point they look at. */
export const EYE: Point = [2.06, 2.5, 11.55];
export const TOWARDS: Point = [0.62, 2, -2.37];

/** The world's camera, and how many of the world's units a metre of the hall is. */
export const CAMERA: Point = [0, 1.08, 31];
export const METRE = 4.8;
/** The way the viewer looks in the hall, about the upright: in the world it is straight ahead. */
export const HEADING = Math.atan2(TOWARDS[0] - EYE[0], EYE[2] - TOWARDS[2]);
const [COS, SIN] = [Math.cos(HEADING), Math.sin(HEADING)];

/** A place of the hall in the world, and the way back. */
export function toWorld([x, y, z]: Point): Point {
  const [dx, dz] = [x - EYE[0], z - EYE[2]];
  return [CAMERA[0] + (dx * COS + dz * SIN) * METRE, CAMERA[1] + (y - EYE[1]) * METRE, CAMERA[2] + (dz * COS - dx * SIN) * METRE];
}
export function toHall([x, y, z]: Point): Point {
  const [dx, dz] = [(x - CAMERA[0]) / METRE, (z - CAMERA[2]) / METRE];
  return [EYE[0] + dx * COS - dz * SIN, EYE[1] + (y - CAMERA[1]) / METRE, EYE[2] + dz * COS + dx * SIN];
}
export const FLOOR = toWorld([0, 0, 0])[1];

/** The great door in the left wall: how far left it is, and from where to where it is open. */
export const DOOR = { x: -5.6, y0: 0, y1: 4, z0: -0.78, z1: 4.31 } as const;

/** The way the light of the sun and of the moon goes: in through the door, past the hammer, towards the viewer. */
export const SUN_WAY: Point = (() => {
  const [x, y, z] = [0.74, -0.34, 0.58];
  const long = Math.hypot(x, y, z);
  return [x / long, y / long, z / long];
})();

/** The picture of how far that light gets before it meets something (textures/door-shadow.png): its pixels, and the metres its brightest one stands for. */
export const SHADOW = { wide: 320, high: 256, far: 16 } as const;

/** textures/close.webp: how many times brighter than its surroundings its white is. */
export const GRAIN = 2.1;

/** How a machine is put into the hall: made larger, turned about the upright (radians), then moved. */
export interface Stand {
  readonly scale: number;
  readonly turn: number;
  readonly at: Point;
}
const degrees = (d: number): number => (d * Math.PI) / 180;
export const HAMMER: Stand = { scale: 1.15, turn: degrees(20), at: [-2.3, 0, 3] };
export const FURNACE: Stand = { scale: 1, turn: degrees(-90), at: [16.2, -13.29, -3.6] };
export const CART: Stand = { scale: 1.4, turn: degrees(170), at: [3.12, 0, 3.6] };

/** A place of a machine's scan, in the hall. */
export function placed({ scale, turn, at }: Stand, [x, y, z]: Point): Point {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return [(x * c + z * s) * scale + at[0], y * scale + at[1], (z * c - x * s) * scale + at[2]];
}

/** An upright post: the middle of it, half its width and depth, and from which height to which it stands free. */
export interface Post {
  readonly x: number;
  readonly z: number;
  readonly wide: number;
  readonly deep: number;
  readonly low: number;
  readonly high: number;
}
/** The two posts closest to the viewer. Whoever scanned the barn did not walk round them: their far sides are torn, and the builder draws them out straight. */
export const POSTS: readonly Post[] = [
  { x: -2.925, z: 5.43, wide: 0.2, deep: 0.225, low: 0.95, high: 5.2 },
  { x: 4.87, z: 5.38, wide: 0.19, deep: 0.17, low: 0.95, high: 3.25 },
];

/** A sheet lay in folds on the barn's floor where the hammer stands now, from corner to corner of it: the builder presses it flat, and the hall's material gives it the colour of the earth. */
export const SHEET: readonly [Point, Point] = [[-2.55, -0.2, 1.1], [-0.45, 0.45, 5.35]];

/**
 * What gives light in the hall, in groups that the level makes stronger and weaker one by one: the iron on
 * the anvil; the furnace, from its near end to its far one; the sky in the open door; the sun or the moon,
 * of which only what the floor throws back is counted here (`SUN_WAY`); and the lump on the cart.
 */
export const GROUPS = ['iron', 'fire1', 'fire2', 'fire3', 'fire4', 'sky', 'sun', 'lump'] as const;
export type Group = (typeof GROUPS)[number];

/** On the anvil, on the cart, and along the inside of the furnace. */
export const IRON_AT = placed(HAMMER, [0, 0.38, 0]);
export const LUMP_AT: Point = placed(CART, [0, 0.6, 0]);
export const FIRES: readonly Point[] = [5.15, 4, 1.9, 0.6].map((x) => placed(FURNACE, [x, 14.25, 10.75]));

/** How far the ram is lifted at the top of its stroke (metres of the hall). */
export const STROKE = 0.42;
