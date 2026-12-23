import type { Constellation, Star } from './catalogue';

/**
 * The geometry of the sky, in plain numbers (no three.js), so that the tests can hold it to account.
 *
 * Two spaces meet here. The equatorial frame of the catalogue: x towards right ascension 0h, y towards
 * 6h, z towards the celestial north pole. And sky space, in which everything overhead is placed: the
 * world's own directions (x to the right, y up, z towards the viewer) measured from the viewer's eye.
 * Seen from inside the sphere with north up, east lies to the LEFT; the plates below keep that, which
 * is what makes them the sky and not its mirror image.
 *
 * A constellation is shown as a rigid plate: its stars stay on a sphere of their own, which is turned
 * as a whole, enlarged as a whole and set down at an azimuth, an elevation and a distance from the
 * viewer. Measured from the sphere's own centre, every angle between two stars is still the angle in
 * the catalogue, to the last digit the computer has.
 */

export type Vec3 = readonly [number, number, number];

const RAD = Math.PI / 180;

/** Where the stage camera stands in the world: 30.4 units from the board, 3 degrees below it (the manifest's camera pitch). */
export const EYE: Vec3 = [0, -1.59, 30.33];

export const dot3 = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length3 = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const normalize3 = (a: Vec3): Vec3 => {
  const l = length3(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** a + b * s. */
export const addScaled3 = (a: Vec3, b: Vec3, s: number): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

/** Unit vector of a place on the sky in the equatorial frame. */
export function equatorial(raDeg: number, decDeg: number): Vec3 {
  const a = raDeg * RAD;
  const d = decDeg * RAD;
  return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
}

/** Angle between two directions in degrees (exact for small angles too). */
export function angleBetween(a: Vec3, b: Vec3): number {
  return Math.atan2(length3(cross3(a, b)), dot3(a, b)) / RAD;
}

export const separation = (a: Star, b: Star): number => angleBetween(equatorial(a.ra, a.dec), equatorial(b.ra, b.dec));

/** World direction at `azimuth` degrees to the right of the view axis and `elevation` degrees up. */
export function direction(azimuth: number, elevation: number): Vec3 {
  const a = azimuth * RAD;
  const e = elevation * RAD;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}

/** The point `distance` units from the eye in that direction. */
export const placeAt = (azimuth: number, elevation: number, distance: number): Vec3 => addScaled3([0, 0, 0], direction(azimuth, elevation), distance);

/** Azimuth, elevation (degrees) and distance of a place in sky space as the eye sees it. */
export function seen(p: Vec3): { azimuth: number; elevation: number; distance: number } {
  return { azimuth: Math.atan2(p[0], -p[2]) / RAD, elevation: Math.atan2(p[1], Math.hypot(p[0], p[2])) / RAD, distance: length3(p) };
}

/** The middle of the picture: from the eye to the middle of the board. */
export const VIEW_AXIS: Vec3 = normalize3([-EYE[0], -EYE[1], -EYE[2]]);

/** Degrees between a place in sky space and the middle of the picture. */
export const offAxis = (p: Vec3): number => angleBetween(p, VIEW_AXIS);

/** How a constellation is brought into view. */
export interface Placement {
  /** Where its middle stands: degrees right of the view axis and above the horizontal. */
  readonly azimuth: number;
  readonly elevation: number;
  /** Degrees the plate is turned anticlockwise from north-up. */
  readonly roll: number;
  /** Apparent degrees for one true degree of sky. */
  readonly scale: number;
  /** Units from the eye. */
  readonly distance: number;
}

/** A constellation's rigid plate in sky space. */
export interface Plate {
  /** The constellation's middle in the equatorial frame. */
  readonly centre: Vec3;
  /** Local east, north and outward at the middle (equatorial frame, right-handed). */
  readonly east: Vec3;
  readonly north: Vec3;
  /** Where the middle stands, and the directions that west, north and outward become. */
  readonly origin: Vec3;
  readonly right: Vec3;
  readonly up: Vec3;
  readonly out: Vec3;
  /** Radius of the plate's own celestial sphere in world units. */
  readonly radius: number;
}

/** The middle of a constellation: the mean direction of its stars. */
export function constellationCentre(c: Constellation): Vec3 {
  let sum: Vec3 = [0, 0, 0];
  for (const s of c.stars) sum = addScaled3(sum, equatorial(s.ra, s.dec), 1);
  return normalize3(sum);
}

export function plateOf(c: Constellation, p: Placement): Plate {
  const centre = constellationCentre(c);
  const east = normalize3([-centre[1], centre[0], 0]);
  const north = cross3(centre, east);
  const out = direction(p.azimuth, p.elevation);
  const a = p.azimuth * RAD;
  const right0: Vec3 = [Math.cos(a), 0, Math.sin(a)];
  const up0 = cross3(right0, out);
  const c0 = Math.cos(p.roll * RAD);
  const s0 = Math.sin(p.roll * RAD);
  const right: Vec3 = [right0[0] * c0 + up0[0] * s0, right0[1] * c0 + up0[1] * s0, right0[2] * c0 + up0[2] * s0];
  const up: Vec3 = [up0[0] * c0 - right0[0] * s0, up0[1] * c0 - right0[1] * s0, up0[2] * c0 - right0[2] * s0];
  return { centre, east, north, origin: placeAt(p.azimuth, p.elevation, p.distance), right, up, out, radius: p.scale * p.distance };
}

/** A direction of the equatorial frame on the plate, in sky space. */
export function onPlate(plate: Plate, v: Vec3): Vec3 {
  const d: Vec3 = [v[0] - plate.centre[0], v[1] - plate.centre[1], v[2] - plate.centre[2]];
  const west = -dot3(d, plate.east) * plate.radius;
  const north = dot3(d, plate.north) * plate.radius;
  const outward = dot3(d, plate.centre) * plate.radius;
  return addScaled3(addScaled3(addScaled3(plate.origin, plate.right, west), plate.up, north), plate.out, outward);
}

export const starOnPlate = (plate: Plate, s: Star): Vec3 => onPlate(plate, equatorial(s.ra, s.dec));

/** A place in the plate's own flat coordinates: right, up and towards the viewer, in units from its middle. */
export function plateCoordinates(plate: Plate, p: Vec3): Vec3 {
  const d: Vec3 = [p[0] - plate.origin[0], p[1] - plate.origin[1], p[2] - plate.origin[2]];
  return [dot3(d, plate.right), dot3(d, plate.up), -dot3(d, plate.out)];
}

/** The centre of the plate's own sphere (the angles between its stars are true as seen from here). */
export const plateSphereCentre = (plate: Plate): Vec3 => addScaled3(plate.origin, plate.out, -plate.radius);

/**
 * The colour of a star from its B-V index, linear RGB with the largest channel at 1: Ballesteros'
 * formula for the temperature, then the colour of a black body, a little more saturated than the eye
 * sees at night (as in every good photograph of the sky).
 */
export function starColor(colorIndex: number, saturation = 1.45): Vec3 {
  const t = 4600 * (1 / (0.92 * colorIndex + 1.7) + 1 / (0.92 * colorIndex + 0.62));
  const k = Math.min(400, Math.max(10, t / 100));
  const channel = (v: number): number => Math.min(1, Math.max(0, v / 255)) ** 2.2;
  const r = channel(k <= 66 ? 255 : 329.698727446 * (k - 60) ** -0.1332047592);
  const g = channel(k <= 66 ? 99.4708025861 * Math.log(k) - 161.1195681661 : 288.1221695283 * (k - 60) ** -0.0755148492);
  const b = channel(k >= 66 ? 255 : k <= 19 ? 0 : 138.5177312231 * Math.log(k - 10) - 305.0447927307);
  const mean = (r + g + b) / 3;
  const push = (v: number): number => Math.max(0, mean + (v - mean) * saturation);
  const top = Math.max(push(r), push(g), push(b), 1e-6);
  return [push(r) / top, push(g) / top, push(b) / top];
}

/** Light of a star compared with one of magnitude 3 (Pogson: five magnitudes are a factor of 100), softened as a film softens it. */
export const starLight = (magnitude: number, softness = 0.6): number => 10 ** (-0.4 * softness * (magnitude - 3));

/** Smoothstep on the CPU, the same curve as in the shaders. */
export function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
