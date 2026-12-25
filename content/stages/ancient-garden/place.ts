/**
 * Where everything in the garden is, in metres from the place on the pond under the viewer's eye:
 * `x` to the right, `ahead` away from the viewer, heights over the water.
 */

/** Units of the game's world a metre. */
export const SCALE = 4.5;
export const EYE = { x: 0, y: 1.5, z: 31 } as const;
/** How high over the water one looks from (metres), and the water's level in the world. */
export const OVER = 3;
export const POND = EYE.y - OVER * SCALE;

export interface Spot {
  readonly x: number;
  readonly ahead: number;
}

/** The old cherry's trunk, and how high over the water it stands. It is turned to whoever sits at the pond. */
export const TREE = { x: 18.2, ahead: 30, foot: 3 } as const;
export const TURN = Math.atan2(-TREE.x, TREE.ahead);

/** The five-storied pagoda far behind the pond: forty-three metres, like the one it is a model of. */
export const PAGODA = { x: -68.5, ahead: 140, high: 43, yaw: 0.62 } as const;

/** Stone lanterns: how tall (metres), and which way their paper window looks. */
export interface Lantern extends Spot {
  readonly tall: number;
  readonly yaw: number;
  /** How bright its light is, and as far as how many metres it reaches. */
  readonly power: number;
  readonly reach: number;
}

const [COS, SIN] = [Math.cos(TURN), Math.sin(TURN)];

/** A place in the tree's own space (metres from its foot: to the right of who stands before it, and towards the viewer). */
export function fromTree(x: number, z: number): Spot {
  return { x: TREE.x + x * COS + z * SIN, ahead: TREE.ahead - (z * COS - x * SIN) };
}
/** The way back. */
export function toTree(p: Spot): { readonly x: number; readonly z: number } {
  const [x, z] = [p.x - TREE.x, TREE.ahead - p.ahead];
  return { x: x * COS - z * SIN, z: x * SIN + z * COS };
}

export const LANTERNS: readonly Lantern[] = [
  { x: -9.4, ahead: 16.6, tall: 2.5, yaw: 0.5, power: 1, reach: 2.6 },
  { ...fromTree(-5.6, 6.1), tall: 2.7, yaw: 0.1, power: 1.5, reach: 4.6 },
  { ...fromTree(4.2, 3.4), tall: 2.7, yaw: -0.5, power: 1.25, reach: 4.6 },
];

/** Metres to the world's own units. */
export const worldOf = (x: number, ahead: number, high: number): readonly [number, number, number] => [EYE.x + x * SCALE, POND + high * SCALE, EYE.z - ahead * SCALE];
