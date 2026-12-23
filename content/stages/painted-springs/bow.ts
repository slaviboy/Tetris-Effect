import { DEG, EYE, skyDirection } from './basin';

/**
 * The rainbow in a geyser's spray, from the optics of a water drop. Sunlight that enters a round
 * drop, is mirrored once inside and leaves again is concentrated at one angle from the point
 * opposite the sun, and the angle depends on how strongly water bends each colour: about 42 degrees
 * for red and 41 for blue. So a drop shows red, green or blue by nothing but where it is, and a
 * bow stands wherever there are drops at that angle. The shader (`bowNode`, nodes.ts) asks every
 * dot of spray for its angle and uses the numbers worked out here.
 */

/** Refractive index of water for the light of each channel (at 650, 532 and 450 nm), and for violet, which the eye sees as blue with some red. */
export const WATER = { red: 1.3312, green: 1.3357, blue: 1.3404, violet: 1.3435 } as const;

/**
 * Angle from the antisolar point, degrees, at which light of refractive index `n` leaves a drop
 * most concentrated after `mirrored` reflections inside it: 1 the primary bow, 2 the secondary.
 */
export function bowAngle(n: number, mirrored: 1 | 2 = 1): number {
  // The ray that is turned least (or most): cos² i = (n² − 1) / (k (k + 2)).
  const i = Math.acos(Math.sqrt((n * n - 1) / (mirrored * (mirrored + 2))));
  const r = Math.asin(Math.sin(i) / n);
  const turned = 2 * (i - r) + mirrored * (Math.PI - 2 * r);
  return mirrored === 1 ? (Math.PI - turned) / DEG : (turned - Math.PI) / DEG;
}

export const PRIMARY = { red: bowAngle(WATER.red), green: bowAngle(WATER.green), blue: bowAngle(WATER.blue), violet: bowAngle(WATER.violet) } as const;
export const SECONDARY = { red: bowAngle(WATER.red, 2), green: bowAngle(WATER.green, 2), blue: bowAngle(WATER.blue, 2), violet: bowAngle(WATER.violet, 2) } as const;

/** The sun is half a degree wide and drops as fine as spray blur the bow a little more: how far each band spreads (degrees), so that yellow stands between red and green; and the secondary is fainter. */
export const BOW = { soft: 0.42, second: 0.34, secondSoft: 0.6 } as const;

const band = (angle: number, at: number, soft: number): number => Math.exp(-(((angle - at) / soft) ** 2));

/** The colour a drop shows at an angle from the antisolar point (linear RGB, 1 at the middle of a band). */
export function bowColor(angle: number): [number, number, number] {
  const violet = band(angle, PRIMARY.violet, BOW.soft);
  const violet2 = band(angle, SECONDARY.violet, BOW.secondSoft);
  return [
    band(angle, PRIMARY.red, BOW.soft) + 0.32 * violet + BOW.second * (band(angle, SECONDARY.red, BOW.secondSoft) + 0.32 * violet2),
    band(angle, PRIMARY.green, BOW.soft) + BOW.second * band(angle, SECONDARY.green, BOW.secondSoft),
    band(angle, PRIMARY.blue, BOW.soft) + 0.75 * violet + BOW.second * (band(angle, SECONDARY.blue, BOW.secondSoft) + 0.75 * violet2),
  ];
}

/** Angle in degrees between the line from the eye to a point and the point opposite the light. */
export function bowAngleAt(x: number, y: number, z: number, lightDirection: { x: number; y: number; z: number }): number {
  const dx = x - EYE.x;
  const dy = y - EYE.y;
  const dz = z - EYE.z;
  const d = Math.hypot(dx, dy, dz) || 1;
  const c = -(dx * lightDirection.x + dy * lightDirection.y + dz * lightDirection.z) / d;
  return Math.acos(Math.min(1, Math.max(-1, c))) / DEG;
}

/**
 * Elevation at which the primary bow stands over an azimuth (degrees), for a light at an azimuth and
 * elevation: the upper of the two crossings, or null where the bow does not reach.
 */
export function bowElevation(azimuth: number, light: readonly [number, number], radius: number = PRIMARY.green): number | null {
  const opposite = skyDirection(light[0] + 180, -light[1]);
  let best: number | null = null;
  let previous = Number.NaN;
  for (let e = -60; e <= 60; e += 0.05) {
    const d = skyDirection(azimuth, e);
    const angle = Math.acos(d.x * opposite.x + d.y * opposite.y + d.z * opposite.z) / DEG;
    if ((previous - radius) * (angle - radius) <= 0) best = e;
    previous = angle;
  }
  return best;
}
