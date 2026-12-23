/**
 * The valley: where the river runs, how the ground lies, where the volcanoes stand and how all of it
 * sits in the picture. Pure numbers and no imports, so that the land's mesh, the herds' feet, the
 * ferns, the mist and the tests read one and the same place. The two lines of it that shaders need
 * (the river's middle and its half width) are written once more in TSL in `shared.ts`, from the same
 * parameters.
 *
 * Angles are degrees as the player sees them: azimuth from the middle of the board (right is
 * positive), elevation from the eye's horizon. Distances are world units, about three to the metre
 * near the board and two in the distance, where the plain is drawn together a little.
 */

export const DEG = Math.PI / 180;

/** The player's eye (camera pitch 2 degrees, 31 units from the board). */
export const EYE = { x: 0, y: 1.1, z: 31 } as const;

/** Nothing bright, busy or fast comes nearer to the view axis than this (degrees). */
export const CALM_CONE = 20;

/** The way the wind blows over the valley (unit vector on the ground plane): from the right of the picture to the left, a little towards the player. */
export const WIND = { x: -0.94, z: 0.34 } as const;

export interface Spot {
  readonly x: number;
  readonly z: number;
}

/** The point of the ground plan seen at `azimuth`, `distance` units away. */
export function spotAt(azimuth: number, distance: number): Spot {
  return { x: EYE.x + Math.sin(azimuth * DEG) * distance, z: EYE.z - Math.cos(azimuth * DEG) * distance };
}

export const azimuthOf = (x: number, z: number): number => Math.atan2(x - EYE.x, EYE.z - z) / DEG;
export const distanceOf = (x: number, z: number): number => Math.hypot(x - EYE.x, z - EYE.z);

/** Unit direction of a view angle. */
export function direction(azimuth: number, elevation: number): [number, number, number] {
  const a = azimuth * DEG;
  const e = elevation * DEG;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}

/** Degrees between a point and the view axis. */
export function offAxis(x: number, y: number, z: number): number {
  return Math.atan2(Math.hypot(x - EYE.x, y - EYE.y), EYE.z - z) / DEG;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (v: number): number => {
  const c = clamp01(v);
  return c * c * (3 - 2 * c);
};
/** `smoothstep` as the shaders have it. */
export const ramp = (from: number, to: number, v: number): number => smooth((v - from) / (to - from));

export interface RiverParams {
  /** The line the river winds about (x), how far it swings to either side and the length of a full bend (units along z). */
  readonly middle: number;
  readonly swing: number;
  readonly wavelength: number;
  /** How long it dwells in the right-hand reach before it turns away (0: an even sine; up to about 0.25). */
  readonly dwell: number;
  /** Where (z) the river lies furthest to the right: the reach that mirrors the comet. */
  readonly bend: number;
  /** Width of the water, and how much it varies along its course (share). */
  readonly width: number;
  readonly vary: number;
  /** Height of the water's surface, its depth in the middle and the width of the sloping bank. */
  readonly level: number;
  readonly depth: number;
  readonly bank: number;
}

export interface VolcanoParams {
  readonly azimuth: number;
  readonly distance: number;
  readonly height: number;
  readonly radius: number;
  /** Radius of the crater as a share of the cone's (0: a rounded summit). */
  readonly crater: number;
}

export interface LandParams {
  /** Height of the plain. */
  readonly base: number;
  /** Height of its broad swells and of its small unevenness. */
  readonly relief: readonly [number, number];
  /** The low hills all round the horizon: their distance, their height and how uneven they are. */
  readonly hills: { readonly distance: number; readonly height: number; readonly vary: number };
}

export const DEFAULT_RIVER: RiverParams = { middle: -22, swing: 57, wavelength: 330, dwell: 0.18, bend: -20, width: 28, vary: 0.14, level: -13.7, depth: 2.4, bank: 5 };

export const DEFAULT_LAND: LandParams = { base: -12.3, relief: [1.5, 0.7], hills: { distance: 560, height: 15, vary: 0.6 } };

export const DEFAULT_VOLCANOES: readonly VolcanoParams[] = [
  { azimuth: -29, distance: 640, height: 92, radius: 250, crater: 0.055 },
  { azimuth: -47, distance: 720, height: 60, radius: 190, crater: 0.05 },
  { azimuth: -13.5, distance: 760, height: 46, radius: 150, crater: 0 },
  { azimuth: 18, distance: 780, height: 50, radius: 170, crater: 0.06 },
  { azimuth: 34.5, distance: 700, height: 70, radius: 215, crater: 0.06 },
  { azimuth: 49, distance: 740, height: 52, radius: 160, crater: 0 },
];

/** Noise the ground is roughened with (the SDK's `Noise2`, or anything shaped like it). */
export interface GroundNoise {
  fbm(x: number, y: number, octaves: number): number;
}

export interface Valley {
  readonly river: RiverParams;
  readonly land: LandParams;
  readonly volcanoes: readonly VolcanoParams[];
  /** The middle of the river (x) at `z`, how steeply it runs sideways there, and half its width. */
  centre(z: number): number;
  slope(z: number): number;
  half(z: number): number;
  /** Units from the water's edge: negative in the water, positive on land. */
  shore(x: number, z: number): number;
  /** Height of the ground (the river's bed under the water). */
  height(x: number, z: number): number;
  /** Share of mountain in the ground there: 0 on the plain, 1 on a summit. */
  mountain(x: number, z: number): number;
}

/** The river ends in the haze at about this distance: beyond it the plain closes over it. */
const RIVER_END = [360, 430] as const;

/**
 * Wander of the river about its bend, so that it is no pure sine: amplitude, units per turn, phase.
 * Mirrored in the shader (`riverShore` in shared.ts).
 */
export const WANDER = { reach: 3.2, length: 83, phase: 1.1 } as const;
/** Along the river its width swells and narrows over this many units. */
export const NARROWS = { length: 97, phase: 0.6 } as const;

const TURN = Math.PI * 2;
/** How hollow the volcanoes' flanks are (1: a straight cone). */
const CONCAVE = 2.5;

export function createValley(river: RiverParams = DEFAULT_RIVER, land: LandParams = DEFAULT_LAND, volcanoes: readonly VolcanoParams[] = DEFAULT_VOLCANOES, noise?: GroundNoise): Valley {
  const k = TURN / river.wavelength;
  const h = river.dwell;
  const centre = (z: number): number => {
    const a = (z - river.bend) * k;
    return river.middle + river.swing * (Math.cos(a) - h * Math.cos(2 * a) + h) + WANDER.reach * Math.sin((z / WANDER.length) * TURN + WANDER.phase);
  };
  const slope = (z: number): number => {
    const a = (z - river.bend) * k;
    return -river.swing * k * (Math.sin(a) - 2 * h * Math.sin(2 * a)) + ((WANDER.reach * TURN) / WANDER.length) * Math.cos((z / WANDER.length) * TURN + WANDER.phase);
  };
  const half = (z: number): number => (river.width / 2) * (1 + river.vary * Math.sin((z / NARROWS.length) * TURN + NARROWS.phase));
  const shore = (x: number, z: number): number => {
    const s = slope(z);
    // First order in the bend's curvature, which is slight: the sideways gap turned to the river's own direction.
    return Math.abs(x - centre(z)) / Math.sqrt(1 + s * s) - half(z);
  };
  const cones = volcanoes.map((v) => ({ ...v, ...spotAt(v.azimuth, v.distance) }));
  const fbm = (x: number, y: number, o: number): number => (noise ? noise.fbm(x, y, o) : 0);

  const mountains = (x: number, z: number, r: number): number => {
    if (r < land.hills.distance - 260) return 0;
    const az = Math.atan2(x - EYE.x, EYE.z - z);
    // A ring of low hills in front of the sky; its height wanders with the bearing.
    const uneven = 1 - land.hills.vary * (0.5 + 0.5 * Math.sin(az * 5.3 + 1.9) * Math.cos(az * 11.7 + 0.4)) + 0.35 * fbm(az * 9, 3.3, 3);
    const across = (r - land.hills.distance) / 150;
    let h = land.hills.height * Math.max(0, uneven) * Math.exp(-across * across);
    for (const c of cones) {
      const dx = x - c.x;
      const dz = z - c.z;
      const q = Math.hypot(dx, dz) / c.radius;
      if (q >= 1) continue;
      // A stratovolcano: concave flanks, steepest at the rim, scored by gullies that run down from it.
      const flank = Math.pow(1 - q, CONCAVE);
      const around = Math.atan2(dz, dx);
      const gullies = 1 + 0.13 * Math.min(1, q * 3) * (1 - q) * (Math.sin(around * 17 + 2.1 * Math.sin(q * 9)) * 0.6 + fbm(around * 4.2 + c.azimuth, q * 3, 3));
      let cone = c.height * flank * gullies;
      if (c.crater > 0 && q < c.crater) {
        const rim = c.height * Math.pow(1 - c.crater, CONCAVE);
        const bowl = q / c.crater;
        cone = rim * (0.8 + 0.2 * bowl * bowl) + 0.6 * Math.sin(around * 5 + c.azimuth);
      }
      // The higher of the two, rounded where they meet.
      const gap = Math.abs(cone - h);
      h = Math.max(cone, h) + Math.max(0, 6 - gap) * Math.max(0, 6 - gap) * 0.02;
    }
    return h;
  };

  const height = (x: number, z: number): number => {
    const r = distanceOf(x, z);
    // Level under and around the board, uneven further out.
    const open = ramp(12, 60, Math.hypot(x, z));
    let ground = land.base + (land.relief[0] * fbm(x / 150 + 4.7, z / 150, 3) + land.relief[1] * fbm(x / 34, z / 34 + 9.1, 3)) * (0.25 + 0.75 * open);
    ground += 5 * ramp(330, 620, r) + mountains(x, z, r);
    const edge = shore(x, z) + 90 * ramp(RIVER_END[0], RIVER_END[1], r);
    if (edge <= 0) return river.level - river.depth * smooth(Math.min(1, -edge / (half(z) * 0.75)));
    // The plain never dips under the water's surface, or the river would show where it does not run.
    const plain = Math.max(ground, river.level + 0.55);
    return river.level + (plain - river.level) * smooth(edge / river.bank);
  };

  return {
    river,
    land,
    volcanoes,
    centre,
    slope,
    half,
    shore: (x, z) => shore(x, z) + 90 * ramp(RIVER_END[0], RIVER_END[1], distanceOf(x, z)),
    height,
    mountain: (x, z) => {
      const r = distanceOf(x, z);
      return clamp01(mountains(x, z, r) / 40);
    },
  };
}

/**
 * Where the picture of a point in the sky lies on still water: the eye ray to the point, turned
 * down, meets the surface at the returned place, `distance` units away along the ray. Null for a
 * point at or below the horizon.
 */
export function mirroredOn(level: number, azimuth: number, elevation: number): (Spot & { readonly distance: number }) | null {
  if (elevation <= 0.05) return null;
  const drop = EYE.y - level;
  const ground = drop / Math.tan(elevation * DEG);
  const s = spotAt(azimuth, ground);
  return { ...s, distance: drop / Math.sin(elevation * DEG) };
}
