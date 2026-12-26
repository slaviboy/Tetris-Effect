import { hourColors, type HourColors } from '@prismfall/sdk';

/**
 * The light over the sand, and how far time has gone back. A run begins on a clear night with the moon at the left;
 * the viewer looks to the west, so that the morning shows the other side of a sunrise: the shadow of the earth sinks
 * as a blue band, rose over it. The first sun strikes the tip of the pyramid, then creeps down to the sand. Colours
 * are written as they are to be seen; what is a light is multiplied with what it falls on.
 */

/** Hours, by the daylight the run has earned: night, the blue hour, first light on the tip, sunrise, morning. */
export const AT = [0, 0.26, 0.46, 0.66, 1] as const;

const TABLE = {
  /** The sky overhead, half way down, low, and right down at the horizon. */
  zenith: ['#050a22', '#17225a', '#33589e', '#2a69c0', '#2466c6'],
  upper: ['#0a1840', '#3a4a8c', '#8596c8', '#6ba4e0', '#5a9ee6'],
  low: ['#143060', '#b4809e', '#eeb29c', '#c0d6ea', '#a9cdee'],
  base: ['#1f4680', '#5c74a8', '#bfa2b2', '#f4deba', '#eee0c4'],
  /** Direct light. */
  sun: ['#ff9a50', '#ff9a50', '#ffa860', '#ffcc8a', '#ffe6c0'],
  moon: ['#86abff', '#94b2ff', '#b0c2f4', '#b8c8f0', '#b8c8f0'],
  /** The light of the whole sky, and what the lit sand throws back. */
  sky: ['#3f66cc', '#8a84cc', '#c6a8c4', '#a6bae4', '#9cc2f4'],
  bounce: ['#a4b0d0', '#8a8498', '#b48c66', '#e8b476', '#ecc084'],
  /** The dust in the air before what is far away. */
  haze: ['#18305e', '#8084ac', '#d2aea2', '#ecd8ba', '#e4dcc8'],
} as const satisfies Record<string, readonly [string, string, string, string, string]>;
export type HourName = keyof typeof TABLE;

const STRENGTH: Partial<Record<HourName, readonly number[]>> = {
  sun: [0, 0, 1.5, 2.5, 2.9],
  moon: [2.1, 1.15, 0.14, 0, 0],
  sky: [0.4, 0.78, 1.02, 0.78, 0.62],
  bounce: [0.36, 0.36, 0.42, 0.44, 0.46],
};

type Course = readonly (readonly [number, number])[];
/** Degrees the sun stands over the horizon, by the daylight. */
export const SUN_UP: Course = [[0, -20], [0.2, -9], [0.34, -3], [0.42, 0], [0.5, 2], [0.6, 5], [0.75, 12], [1, 26]];
/** How far the sky has turned back (degrees of `WHEEL.back`), by the daylight: time runs back all night. */
export const TURNED: Course = [[0, 0], [0.42, 1]];
/** How much of the sand that the wind has heaped up still lies there. */
export const HEAPED: Course = [[0, 1], [0.05, 1], [0.45, 0.56], [0.88, 0.04], [0.96, 0]];
/** How far up the white casing has come back on the pyramids (share of their height), and how much of the king's gold. */
export const CASED: Course = [[0, 0], [0.08, 0.05], [0.42, 0.44], [0.75, 0.86], [0.9, 1]];
export const GILDED: Course = [[0, 0], [0.24, 0], [0.86, 1]];
/** How much more light comes from the eastern half of the sky than from the western one: nearly all of it before sunrise. */
export const EASTERN: Course = [[0, 0], [0.12, 0], [0.32, 1.05], [0.5, 1], [0.75, 0.35], [1, 0.16]];
/** How many stars are still seen. */
export const STARLIT: Course = [[0, 1], [0.1, 1], [0.42, 0]];

export function along(course: Course, x: number): number {
  let i = 0;
  while (i < course.length - 2 && x > course[i + 1]![0]) i++;
  const [a, b] = [course[i]!, course[i + 1]!];
  const t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
  return a[1] + (b[1] - a[1]) * t;
}

export const hours = (): HourColors<HourName> => hourColors(TABLE, AT, STRENGTH);
