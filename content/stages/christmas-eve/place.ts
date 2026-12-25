import type { ReliefFacts } from '@prismfall/sdk';
import facts from './textures/relief.json';

/**
 * Where everything stands, in the world's own units (a unit is a metre). The viewer stands on a low
 * knoll over the valley of the North Fork of the Koyukuk in Alaska and looks north through the Gates
 * of the Arctic: Frigid Crags at the left, Boreal Mountain at the right.
 */

/** What the terrain tool has written down about the land (scripts/build-relief.ts). */
export const FACTS = facts as unknown as ReliefFacts;
export const EYE = { x: 0, y: 1.5, z: 31 } as const;
/** Metres the viewer's eye is over the floor of the valley, and the floor in the world and over the sea. */
export const OVER = 18;
export const FLOOR = EYE.y - OVER;
export const FLOOR_HIGH = FACTS.eye - OVER;

const RAD = Math.PI / 180;

export interface Spot {
  readonly x: number;
  readonly z: number;
}

/** A place so many degrees to the right of straight ahead, so many metres from the viewer. */
export const placed = (degrees: number, far: number): Spot => ({ x: EYE.x + Math.sin(degrees * RAD) * far, z: EYE.z - Math.cos(degrees * RAD) * far });
export const farOf = (p: Spot): number => Math.hypot(p.x - EYE.x, p.z - EYE.z);
/** Degrees to the right of straight ahead. */
export const sideAt = (p: Spot): number => Math.atan2(p.x - EYE.x, EYE.z - p.z) / RAD;

/** The Christmas tree: a Norway spruce twenty metres tall. */
export const TREE = { ...placed(-26.6, 43), high: 20, yaw: 0.6 } as const;

/** The cottage: the middle of the house, how much smaller than its scan it is, and which way its yard looks (0: to the viewer). */
export const COTTAGE = { ...placed(26.2, 66), size: 0.8, yaw: -72 * RAD, foot: -11 } as const;
const [COS, SIN] = [Math.cos(COTTAGE.yaw), Math.sin(COTTAGE.yaw)];

/** A place in the house's own space (metres of the scan: x along its ridge, z towards its yard). */
export function toCottage(p: Spot): Spot {
  const [x, z] = [(p.x - COTTAGE.x) / COTTAGE.size, (p.z - COTTAGE.z) / COTTAGE.size];
  return { x: x * COS - z * SIN, z: x * SIN + z * COS };
}
/** The way back, with a height over the house's own ground. */
export function fromCottage(x: number, y: number, z: number): readonly [number, number, number] {
  return [COTTAGE.x + (x * COS + z * SIN) * COTTAGE.size, COTTAGE.foot + y * COTTAGE.size, COTTAGE.z + (z * COS - x * SIN) * COTTAGE.size];
}
/** A direction of the house's own space in the world. */
export const turnedOut = (x: number, z: number): Spot => ({ x: x * COS + z * SIN, z: z * COS - x * SIN });

/** Where the sleigh stands before the cottage, and which way it looks (0: to the viewer, 90: to the right). */
export const PARKED = { ...placed(16.5, 38), heading: 54 * RAD } as const;
