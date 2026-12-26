import { hourColors, type HourColors } from '@prismfall/sdk';

/**
 * The light of the drowned wood, from the full moon in the mist to a golden morning. The mist is what
 * one sees of the light: bright towards the moon, later towards the sun, which comes up at the same
 * place, and deep blue away from them. Colours are written as they are to be seen; what is a light is
 * multiplied with what it falls on.
 */

/** Hours, by the daylight the run has earned: night, the first grey, the sun behind the mist, sun through the wood, clear morning. */
export const AT = [0, 0.26, 0.46, 0.72, 1] as const;

const TABLE = {
  /** The mist away from the light, and what the moon or the sun adds to it far round themselves and close by. */
  mist: ['#0a1830', '#1d2856', '#444a86', '#4c78ac', '#5096cc'],
  halo: ['#3f6ea8', '#6a58a8', '#f0683e', '#ff9a40', '#ffc06a'],
  /** Where the two meet: blue and gold laid into each other would be grey. */
  between: ['#2d517f', '#4f4586', '#b65b6b', '#d18d76', '#e8a97c'],
  heart: ['#cfe2ff', '#c9a6dc', '#ff9a6a', '#ffc470', '#ffe6a8'],
  /** The sky over the mist: overhead, and half way down. */
  zenith: ['#030a1c', '#0f1b48', '#33478e', '#3b77bd', '#1f6cba'],
  upper: ['#0a1a38', '#2b3472', '#7a74ae', '#8fb0d6', '#6fb2e8'],
  /** Direct light. */
  sun: ['#ff7a3c', '#ff7a3c', '#ff8a4e', '#ffb468', '#ffe2ae'],
  moon: ['#bcd4ff', '#bcd4ff', '#bcd4ff', '#bcd4ff', '#bcd4ff'],
  /** The light of the mist and the whole sky on what stands in it. */
  sky: ['#1d3a6a', '#3e4684', '#8a7fb4', '#a0b6d4', '#a8ccec'],
  /** The small lights over the water. */
  lamp: ['#ffab4a', '#ffab4a', '#ffab4a', '#ffab4a', '#ffab4a'],
  /** What comes up out of the water where one looks down into it: it has stood among roots for years. */
  water: ['#01040a', '#050a14', '#0e1218', '#1a1a14', '#20241a'],
} as const satisfies Record<string, readonly [string, string, string, string, string]>;
export type HourName = keyof typeof TABLE;

const STRENGTH: Partial<Record<HourName, readonly number[]>> = {
  sun: [0, 0, 1.5, 2.6, 3.1],
  moon: [1.15, 0.6, 0.12, 0, 0],
  lamp: [1.6, 1.4, 0.8, 0.2, 0],
  sky: [0.5, 0.55, 0.7, 0.8, 0.85],
};

/** How thick the mist is, by the daylight: it is thickest when the sun comes, and gives the wood free in the morning. */
export const MIST: readonly (readonly [number, number])[] = [[0, 1], [0.28, 1.08], [0.46, 1.1], [0.72, 0.72], [1, 0.36]];

/** Degrees the sun stands over a level horizon, and to the right of straight ahead. */
export const SUN_UP: readonly (readonly [number, number])[] = [[0, -14], [0.26, -5], [0.38, -0.5], [0.5, 4.5], [0.72, 10], [1, 17]];
export const SUN_AT: readonly (readonly [number, number])[] = [[0, 24], [0.38, 24], [0.72, 25], [1, 28]];

export function along(course: readonly (readonly [number, number])[], x: number): number {
  let i = 0;
  while (i < course.length - 2 && x > course[i + 1]![0]) i++;
  const [a, b] = [course[i]!, course[i + 1]!];
  const t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
  return a[1] + (b[1] - a[1]) * t;
}

export const hours = (): HourColors<HourName> => hourColors(TABLE, AT, STRENGTH);
