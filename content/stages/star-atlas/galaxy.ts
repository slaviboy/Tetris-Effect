import { Noise2 } from '@prismfall/sdk';
import { addScaled3, cross3, direction, dot3, normalize3, smooth, type Vec3 } from './celestial';

/**
 * What fills the sky around the constellations, as plain numbers: how thick the Milky Way is in a
 * direction, and a field of stars with the counts of the real sky (about three times as many for
 * every step in magnitude) and its colours.
 */

/** Where the Milky Way lies in the picture: its bright middle, and a second place it runs through. */
export interface GalaxyPlace {
  readonly centre: readonly [azimuth: number, elevation: number];
  readonly through: readonly [azimuth: number, elevation: number];
}

/** Its own axes in sky space: towards the bright middle, along the band, and to its north side. */
export interface GalaxyFrame {
  readonly centre: Vec3;
  readonly along: Vec3;
  readonly north: Vec3;
}

export function galaxyFrame(p: GalaxyPlace): GalaxyFrame {
  const centre = direction(...p.centre);
  const north = normalize3(cross3(centre, direction(...p.through)));
  return { centre, north, along: normalize3(cross3(north, centre)) };
}

/** Longitude along the band from its middle, and latitude off it, degrees. */
export function galactic(f: GalaxyFrame, d: Vec3): { l: number; b: number } {
  const v = normalize3(d);
  return { l: (Math.atan2(dot3(v, f.along), dot3(v, f.centre)) * 180) / Math.PI, b: (Math.asin(Math.min(1, Math.max(-1, dot3(v, f.north)))) * 180) / Math.PI };
}

/** The direction of a longitude and latitude of the band, in sky space. */
export function fromGalactic(f: GalaxyFrame, l: number, b: number): Vec3 {
  const a = (l * Math.PI) / 180;
  const e = (b * Math.PI) / 180;
  const flat = addScaled3(addScaled3([0, 0, 0], f.centre, Math.cos(a) * Math.cos(e)), f.along, Math.sin(a) * Math.cos(e));
  return addScaled3(flat, f.north, Math.sin(e));
}

/** The Milky Way: a band that swells at its middle, with star clouds, and dust that splits it lengthwise. */
export class Galaxy {
  private readonly noise: Noise2;

  constructor(seed: number) {
    this.noise = new Noise2(seed);
  }

  /** The bulge: 1 at the middle of the band, fading out along it. */
  bulge(l: number): number {
    return Math.exp(-((l / 15) ** 2));
  }

  /** Half width of the band in degrees. */
  width(l: number): number {
    return 3.1 + 2.7 * this.bulge(l) + 0.7 * this.noise.fbm(l * 0.06 + 11, 3.3, 2);
  }

  /** Light of the band alone, without its dust, 0..1. */
  glow(l: number, b: number): number {
    // The band wanders a little; its middle line is not a ruler's.
    const off = (b - 0.9 * this.noise.fbm(l * 0.045, 7.1, 2)) / this.width(l);
    return Math.exp(-(off * off)) * (0.5 + 0.5 * this.bulge(l));
  }

  /** The dust in front of it, 0 clear .. 1 dark: the Great Rift along the band, and torn clouds beside it. */
  dust(l: number, b: number): number {
    const n = this.noise;
    // The rift opens at the middle and splits the band for a third of the sky, now thick, now thin.
    const line = 0.5 + 1.5 * n.fbm(l * 0.07 + 40, 1.7, 3);
    const thick = (0.7 + 1.1 * Math.max(0, 0.5 + n.fbm(l * 0.12 + 5, 9.2, 2))) * smooth(-14, 2, l) * (1 - smooth(38, 62, l));
    const wisp = 0.9 * n.fbm(l * 0.42, b * 0.42 + 21, 3);
    const rift = 1 - smooth(0.35, 1.1, Math.abs(b - line + wisp) / Math.max(0.05, thick));
    const cloud = smooth(0.12, 0.5, n.fbm(l * 0.17 + 71, b * 0.3 + 13, 4)) * 0.75;
    return Math.min(1, Math.max(thick > 0.05 ? rift : 0, cloud));
  }

  /** How thick the star dust is there, 0..1. */
  at(l: number, b: number): number {
    const g = this.glow(l, b);
    if (g < 0.004) return 0;
    const clouds = 0.62 + 0.75 * this.noise.fbm(l * 0.2 + 3, b * 0.32 + 5, 4);
    return Math.max(0, Math.min(1, g * clouds * (1 - 0.9 * this.dust(l, b))));
  }
}

/** Stars brighter than `magnitude`, of `count` up to the `limit`: three times fewer for each step. */
export const starsBrighterThan = (magnitude: number, count: number, limit: number): number => count * 3 ** (Math.min(magnitude, limit) - limit);

/** The magnitude below which the share `u` (0..1) of the stars up to `limit` lies: the count above, turned round. */
export const magnitudeAt = (u: number, limit: number): number => limit + Math.log(Math.max(1e-12, u)) / Math.log(3);

/**
 * A star's colour index by chance: mostly white to yellow, a fifth blue, a fifth orange, few red. The
 * brightest are more often hot (blue) or giant (orange) than the many faint ones.
 */
export function colorIndexAt(u: number, v: number, magnitude: number): number {
  const bright = 1 - smooth(3, 7, magnitude);
  if (u < 0.2 + 0.12 * bright) return -0.22 + 0.24 * v;
  if (u < 0.52) return 0.05 + 0.4 * v;
  if (u < 0.78 - 0.1 * bright) return 0.45 + 0.4 * v;
  if (u < 0.96) return 0.9 + 0.4 * v;
  return 1.35 + 0.35 * v;
}
