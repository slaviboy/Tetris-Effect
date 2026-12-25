import { EYE, ICE } from './place';

/** Where the glacier's front stands: pieces of one scan, each with its face towards the viewer. */
export interface Piece {
  /** Degrees to the right of straight ahead to the middle of its face, and metres to it. */
  readonly azimuth: number;
  readonly far: number;
  /** Metres a unit of the scan is long here, and degrees its face is turned away from the viewer. */
  readonly scale: number;
  readonly turn: number;
}

/** The scan's own measures (units): how far its face lies before its middle, how wide and how high it is. */
export const SCAN = { face: 300, wide: 800, high: 160 } as const;

/** The front from left to right. It stands further back behind the board, where the gorge goes on, and comes forward under the great wall on the right. */
export const FRONT: readonly Piece[] = [
  { azimuth: 27, far: 470, scale: 0.44, turn: 8 },
  { azimuth: -31, far: 590, scale: 0.4, turn: -12 },
  { azimuth: -9, far: 790, scale: 0.42, turn: 6 },
  { azimuth: 9, far: 860, scale: 0.42, turn: -10 },
  { azimuth: 57, far: 520, scale: 0.36, turn: 20 },
  { azimuth: -58, far: 560, scale: 0.34, turn: -24 },
];

const RAD = Math.PI / 180;

/** The middle and the turn of a piece, in the level's own space. */
export function placeOf(p: Piece): { x: number; z: number; yaw: number } {
  const [sin, cos] = [Math.sin(p.azimuth * RAD), Math.cos(p.azimuth * RAD)];
  const yaw = -(p.azimuth + p.turn) * RAD;
  // The face lies before the middle, along the scan's own z.
  return { x: EYE.x + sin * p.far - Math.sin(yaw) * SCAN.face * p.scale, z: EYE.z - cos * p.far - Math.cos(yaw) * SCAN.face * p.scale, yaw };
}

/** The iceberg that the lake has frozen in: metres from the viewer, its size, how much higher it is drawn than it was, and about how far it reaches. */
export const BERG = { azimuth: 28, far: 118, scale: 1.05, tall: 1.75, yaw: 2.72, half: 24 } as const;
export const bergAt = (): { x: number; z: number } => ({ x: EYE.x + Math.sin(BERG.azimuth * RAD) * BERG.far, z: EYE.z - Math.cos(BERG.azimuth * RAD) * BERG.far });

/** The ice lies level. */
export const groundAt = (): number => ICE;
