import { hourColors, type HourColors } from '@prismfall/sdk';

/**
 * The light of the garden from the hour of the lanterns to a clear spring morning. The lanterns
 * light the tree from below, and the thin moon of the last days before the new one stands over the
 * pagoda. The sun comes up at the same place: it shines through the mist over the pond, then
 * through the blossom. Colours are written as they are to be seen; what is a light is multiplied
 * with what it falls on.
 */

/** Hours, by the daylight the run has earned: night, the blue hour, the first sun, sun through the mist, clear morning. */
export const AT = [0, 0.25, 0.44, 0.72, 1] as const;

const TABLE = {
  /** The sky overhead, half way down, over the trees, and right down behind them. */
  zenith: ['#050a1c', '#0e1d4a', '#2f4a8c', '#3f7cc0', '#1f6cba'],
  upper: ['#0a1434', '#25367a', '#7b7db6', '#86b2e4', '#55a6ea'],
  low: ['#111a40', '#585896', '#f0a4ac', '#f8d2b8', '#aed8f6'],
  base: ['#1c2450', '#86699a', '#ffab7c', '#ffdfae', '#d4e9f4'],
  /** Direct light. */
  sun: ['#ff7a4a', '#ff7a4a', '#ff9a66', '#ffc48e', '#fff0d6'],
  moon: ['#b4c8f4', '#b4c8f4', '#b4c8f4', '#b4c8f4', '#b4c8f4'],
  /** The fire in the lanterns, and what petals make of its light: they are thin and nearly white, and keep their own colour in it. */
  lamp: ['#ff9c4e', '#ff9c4e', '#ff9c4e', '#ff9c4e', '#ff9c4e'],
  blush: ['#ffd9dd', '#ffd9dd', '#ffd9dd', '#ffd9dd', '#ffd9dd'],
  /** The light of the whole sky. */
  sky: ['#26376e', '#4a5c9e', '#9a93c2', '#a6bde0', '#a8d0f2'],
  /** The air in front of what is far away, and the mist that lies over the water. */
  haze: ['#0c1434', '#363f7c', '#9c86bc', '#b4bce0', '#97c4ee'],
  mist: ['#1f2d5e', '#5a5c98', '#cf9fc4', '#f2cfc6', '#cfe6fa'],
  /** Clouds: where the light takes them, and their shaded sides. */
  cloud: ['#232c56', '#746aa0', '#ff9a86', '#ffe0bc', '#ffffff'],
  shade: ['#0a1230', '#2c3468', '#8b78a6', '#b0b2d0', '#bcd4ea'],
  /** What comes up out of the water where one looks down into it. */
  water: ['#02060a', '#06101c', '#0c1c24', '#12302e', '#16402f'],
} as const satisfies Record<string, readonly [string, string, string, string, string]>;
export type HourName = keyof typeof TABLE;

const STRENGTH: Partial<Record<HourName, readonly number[]>> = {
  sun: [0, 0, 1.9, 2.6, 3.0],
  moon: [0.16, 0.1, 0.02, 0, 0],
  lamp: [2.4, 2.0, 1.0, 0.3, 0.04],
  blush: [1, 0.85, 0.42, 0.13, 0.02],
  sky: [0.24, 0.36, 0.54, 0.68, 0.8],
};

/** How much mist lies over the pond and between the trees, by the daylight. */
export const MIST: readonly (readonly [number, number])[] = [[0, 0.34], [0.2, 0.6], [0.46, 1], [0.68, 0.6], [0.84, 0.17], [1, 0.08]];

/** Degrees the sun stands over a level horizon, and to the right of straight ahead. */
export const SUN_UP: readonly (readonly [number, number])[] = [[0, -16], [0.25, -6], [0.36, -1.5], [0.46, 4], [0.7, 12], [0.86, 27], [1, 41]];
export const SUN_AT: readonly (readonly [number, number])[] = [[0, -32], [0.36, -31.4], [0.7, -29.4], [1, -40]];
/** Where the thin moon stands, and as far as how many degrees from its middle its disc reaches. */
export const MOON = { at: -32, up: 12.6, wide: 1.1 } as const;

export function along(course: readonly (readonly [number, number])[], x: number): number {
  let i = 0;
  while (i < course.length - 2 && x > course[i + 1]![0]) i++;
  const [a, b] = [course[i]!, course[i + 1]!];
  const t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
  return a[1] + (b[1] - a[1]) * t;
}

export const hours = (): HourColors<HourName> => hourColors(TABLE, AT, STRENGTH);
