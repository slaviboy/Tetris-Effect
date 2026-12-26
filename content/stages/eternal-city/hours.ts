import { hourColors, type HourColors } from '@prismfall/sdk';

/**
 * The light over the river from the middle of the night to a clear morning. The sun comes up behind the
 * viewer's left shoulder, so what stands before them is the other side of the dawn: first the blue shadow of
 * the earth over the horizon with a rose band on it, then the sun on the highest roofs, and it climbs down
 * the columns. Colours are written as they are to be seen; what is a light is multiplied with what it falls on.
 */

/** Hours, by the daylight the run has earned: night, the blue hour, the first sun, morning, day. */
export const AT = [0, 0.26, 0.46, 0.66, 1] as const;

const TABLE = {
  /** The sky overhead, half way down, over the roofs, and right down at the horizon. */
  zenith: ['#050a1e', '#182c66', '#3c64a4', '#3a78c2', '#2f70c0'],
  upper: ['#0b1838', '#3c5896', '#86a4cc', '#7cb0e0', '#6caae4'],
  low: ['#1b2f5c', '#b48aa8', '#ecc4b4', '#c6dcea', '#b4d6f0'],
  base: ['#33476e', '#7080ae', '#d8b6b8', '#f0e4d2', '#dcebf4'],
  /** What the side of the sunrise adds to it. */
  glow: ['#3a4a7a', '#f0a070', '#ffd090', '#fff0cc', '#fff8e4'],
  /** Direct light: the sun's, and the moon's. */
  sun: ['#ff9a50', '#ff9a50', '#ffb878', '#ffdcae', '#fff0d8'],
  moon: ['#9cb8ff', '#a4b8f4', '#a4b8f4', '#a4b8f4', '#a4b8f4'],
  /** The light of the whole sky, and what the sunlit ground and river throw back. */
  sky: ['#3d58b4', '#6f82c4', '#a8b2d8', '#a8c8f0', '#a8ccf6'],
  bounce: ['#202848', '#5c4c5c', '#c08c68', '#e0b890', '#ecd0a8'],
  /** The air between: before the aqueduct and the hills. */
  haze: ['#182a50', '#7c88b8', '#d0b8c0', '#c8d8e6', '#c0d8ec'],
  /** The river itself, where one looks down into it. */
  water: ['#04090c', '#0c1a20', '#1c342e', '#2f4a38', '#365440'],
  /** High thin clouds: where the light takes them. */
  cloud: ['#2c4068', '#e8a0a0', '#ffd0b0', '#fff4e4', '#ffffff'],
} as const satisfies Record<string, readonly [string, string, string, string, string]>;
export type HourName = keyof typeof TABLE;

const STRENGTH: Partial<Record<HourName, readonly number[]>> = {
  glow: [0, 0.5, 0.75, 0.5, 0.25],
  sun: [0, 0, 1.7, 2.5, 2.9],
  moon: [0.17, 0.1, 0, 0, 0],
  sky: [0.13, 0.26, 0.42, 0.56, 0.62],
  bounce: [0.03, 0.06, 0.16, 0.28, 0.34],
  cloud: [0.6, 0.9, 1, 1, 1],
};

/** Degrees the sun stands over the horizon, by the daylight. */
export const SUN_UP: readonly (readonly [number, number])[] = [[0, -18], [0.2, -10], [0.36, -2], [0.42, 1], [0.5, 6], [0.62, 13], [0.8, 21], [1, 28]];
/** How strongly the fires of the night burn: they are put out as the sun comes. The fire in the round temple is not. */
export const FIRES_BURN: readonly (readonly [number, number])[] = [[0, 1], [0.34, 1], [0.5, 0.55], [0.62, 0]];
/** How thick the mist on the river is, by the daylight. */
export const MIST: readonly (readonly [number, number])[] = [[0, 0.25], [0.26, 0.7], [0.46, 1], [0.66, 0.45], [0.9, 0.08], [1, 0]];

export function along(course: readonly (readonly [number, number])[], x: number): number {
  let i = 0;
  while (i < course.length - 2 && x > course[i + 1]![0]) i++;
  const [a, b] = [course[i]!, course[i + 1]!];
  const t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
  return a[1] + (b[1] - a[1]) * t;
}

export const hours = (): HourColors<HourName> => hourColors(TABLE, AT, STRENGTH);
