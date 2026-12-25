import { Noise2 } from '@prismfall/sdk';
import { EYE, PLAIN, WIND } from './place';
import { clamp01, smooth } from './storm';

/**
 * The lie of the land in plain numbers: a plain of hard sand, dunes that the wind of this storm has
 * made (long backs towards it, steep faces away from it), and what it has piled up behind the wreck.
 */

/** The wreck on the right: where its middle lies, which way its nose points (degrees, 0 towards the far horizon, 90 to the right), how long it is. */
export const WRECK = { x: 40, z: -60, yaw: 122, length: 36 } as const;
/** The palms on the left. */
export const GROVE = { x: -37, z: -36, reach: 26 } as const;

const wide = new Noise2(23);
const fine = new Noise2(61);

/** Along the wind and across it. */
export const alongWind = (x: number, z: number): number => x * WIND.x + z * WIND.z;
export const acrossWind = (x: number, z: number): number => z * WIND.x - x * WIND.z;

/** Units from one dune to the next, their height, and the share of that way that their long back takes. */
export const DUNES = { length: 96, height: 7.6, back: 0.86 } as const;

/** A dune's outline over its length, 0..1: a long rise, a crest, a steep fall. */
export function duneShape(t: number): number {
  const x = t - Math.floor(t);
  if (x < DUNES.back) return smooth(0, 1, x / DUNES.back) ** 1.15;
  return 1 - smooth(0, 1, (x - DUNES.back) / (1 - DUNES.back));
}

/** How high the dunes stand at a place, 0..1 of their height. */
export function duneAt(x: number, z: number): number {
  const a = alongWind(x, z);
  const c = acrossWind(x, z);
  const s = a / DUNES.length + 0.62 * wide.fbm(c / 105, a / 210, 2);
  const row = Math.floor(s);
  // Every dune is as wide as its own noise lets it be: some are long walls, some single crescents.
  const much = smooth(-0.24, 0.36, wide.get(c / 84 + row * 7.31, row * 3.17));
  return duneShape(s) * much;
}

/** Where dunes may stand: not in the plain before the board, not on the wreck or among the palms. */
export function duneRoom(x: number, z: number): number {
  const ahead = Math.max(1, EYE.z - z);
  const away = Math.hypot(x - EYE.x, z - EYE.z);
  const side = Math.abs(x) / ahead;
  const beside = Math.max(smooth(0.3, 0.72, side), 0.55 * smooth(230, 420, away));
  const near = smooth(74, 150, away);
  const wreck = smooth(20, 52, Math.hypot(x - WRECK.x, z - WRECK.z));
  const grove = smooth(18, 50, Math.hypot(x - GROVE.x, z - GROVE.z));
  return beside * near * wreck * grove;
}

const bump = (d: number, r: number): number => Math.exp(-((d / r) ** 2));

/** What the wreck does to the sand: it lies banked up against the hull in its lee and runs out there in a long tongue, and before the hull the wind has dug it away. */
export function wreckDrift(x: number, z: number): number {
  const a = (WRECK.yaw * Math.PI) / 180;
  const [dx, dz] = [x - WRECK.x, z - WRECK.z];
  const along = dx * Math.sin(a) - dz * Math.cos(a);
  // Across the hull, more than nothing on the side the wind goes to.
  const side = Math.sign(WIND.x * Math.cos(a) + WIND.z * Math.sin(a)) * (dx * Math.cos(a) + dz * Math.sin(a));
  const hull = 1 - smooth(0.36, 0.62, Math.abs(along) / WRECK.length);
  const bank = side < 3 ? bump(side - 3, 4.5) : 0.75 * bump(side - 3, 7) + 0.25 * (1 - clamp01((side - 3) / 40)) ** 2;
  return hull * (2.1 * bank - 0.8 * bump(side + 8, 4.5));
}

/** Height of the ground at a place. */
export function landHeight(x: number, z: number): number {
  const a = alongWind(x, z);
  const c = acrossWind(x, z);
  let h = PLAIN + 0.9 * wide.fbm(x / 74, z / 74, 2) + 0.16 * fine.get(a / 7.5, c / 16);
  h += DUNES.height * duneAt(x, z) * duneRoom(x, z);
  h += wreckDrift(x, z);
  // Each hummock under the palms is what their roots have held.
  h += 1.25 * bump(Math.hypot(x - GROVE.x, (z - GROVE.z) * 1.2), 19);
  return h;
}
