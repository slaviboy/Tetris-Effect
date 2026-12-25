import { landHeight } from './relief';

/** The palms: where each stands, which model it is, how it is turned and how high it grows. */
export interface Palm {
  readonly kind: 'tall' | 'leaning';
  readonly x: number;
  readonly z: number;
  /** Degrees about its own axis; the leaning one leans towards +x at 0. */
  readonly yaw: number;
  /** Units a metre of the model. */
  readonly scale: number;
}

export const PALMS: readonly Palm[] = [
  { kind: 'leaning', x: -22, z: -27, yaw: 196, scale: 1.36 },
  { kind: 'tall', x: -40.5, z: -43, yaw: 40, scale: 1.44 },
  { kind: 'tall', x: -62, z: -88, yaw: 170, scale: 1.3 },
  { kind: 'leaning', x: -64, z: -55, yaw: 172, scale: 1.25 },
  { kind: 'tall', x: -80, z: -62, yaw: 290, scale: 1.34 },
];

/** Where the crown sits in each model (metres from the foot), and how long its fronds are. */
export const CROWN = {
  tall: { x: 0, y: 14.2, z: 0, reach: 4.1 },
  leaning: { x: 3.95, y: 9.3, z: 0, reach: 3.9 },
} as const;

/** Files of the two. */
export const FILES = { tall: '/content/shared/creatures/date-palm-tall.glb', leaning: '/content/shared/creatures/date-palm-leaning.glb' } as const;

/** Where a palm's crown is, seen from its foot (units). */
export function crownOf(p: Palm): { x: number; y: number; z: number; reach: number } {
  const c = CROWN[p.kind];
  const a = (p.yaw * Math.PI) / 180;
  return { x: (c.x * Math.cos(a) + c.z * Math.sin(a)) * p.scale, y: c.y * p.scale, z: (c.z * Math.cos(a) - c.x * Math.sin(a)) * p.scale, reach: c.reach * p.scale };
}

/** Where a palm's foot is: a little under the sand. */
export const footOf = (p: Palm): readonly [number, number, number] => [p.x, landHeight(p.x, p.z) - 0.25, p.z];
