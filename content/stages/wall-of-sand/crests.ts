import { seeded } from '@prismfall/sdk';
import { EYE, WIND } from './place';
import { DUNES, alongWind, duneAt, duneRoom, landHeight } from './relief';

/**
 * Where the dunes smoke: the points of their crests before the viewer, from which the wind tears the
 * sand. Found on the land itself, by walking down the wind until the ground falls away.
 */

export interface Crest {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** How high the dune stands there (units): a high crest smokes more. */
  readonly high: number;
}

/** Height a dune adds at a place (units). */
const dune = (x: number, z: number): number => DUNES.height * duneAt(x, z) * duneRoom(x, z);

/** Up to `count` crest points within `reach` units and `wide` degrees to either side of straight ahead. */
export function crests(count: number, reach = 420, wide = 58, seed = 3): Crest[] {
  const rand = seeded(seed);
  const found: Crest[] = [];
  for (let tries = 0; tries < count * 14 && found.length < count; tries++) {
    // Evenly over the picture, not over the land: near dunes are large in it.
    const az = ((rand() * 2 - 1) * wide * Math.PI) / 180;
    const away = 70 * Math.pow(reach / 70, rand());
    let [x, z] = [EYE.x + Math.sin(az) * away, EYE.z - Math.cos(az) * away];
    // Down the wind to the crest: at most one dune further.
    let h = dune(x, z);
    let falls = false;
    for (let i = 0; i < DUNES.length / 1.5 && !falls; i++) {
      const [nx, nz] = [x + WIND.x * 1.5, z + WIND.z * 1.5];
      const next = dune(nx, nz);
      falls = next < h - 0.02;
      if (!falls) [x, z, h] = [nx, nz, next];
    }
    // A dune that only grows flatter at its end has no crest to smoke at.
    if (!falls || h < DUNES.height * 0.28 || landHeight(x + WIND.x * 12, z + WIND.z * 12) > landHeight(x, z) - 0.8) continue;
    found.push({ x, y: landHeight(x, z), z, high: h });
  }
  return found.sort((a, b) => alongWind(a.x, a.z) - alongWind(b.x, b.z));
}
