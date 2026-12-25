import { hourColors, type HourColors } from '@prismfall/sdk';

/**
 * The light of the gorge from the polar night to its short clear day. The moon stands at the left and
 * rakes over the granite; the aurora hangs over the gap. The sun comes up where the gorge opens, beside
 * the dark dome on the left: its first light takes the top of the great wall on the right, then it
 * stands low over the far ridges and shines through the ice from behind. Colours are written as they
 * are to be seen; what is a light is multiplied with what it falls on.
 */

/** Hours, by the daylight the run has earned: polar night, the blue hour, first sun on the wall, sun through the ice, clear day. */
export const AT = [0, 0.26, 0.44, 0.64, 1] as const;

const TABLE = {
  /** The sky overhead, half way down, over the ridges, and right down at the horizon. */
  zenith: ['#020714', '#0a1c4c', '#23478f', '#2c69b6', '#1f66b8'],
  upper: ['#04101f', '#1f3b7c', '#5a7fc4', '#6aa6de', '#4794d8'],
  low: ['#081c30', '#5b78b0', '#c79ab8', '#f0c8a6', '#9ccbec'],
  base: ['#0a2236', '#7a88b4', '#f2a48e', '#ffdcae', '#c4e2f2'],
  /** Direct light. */
  sun: ['#ff5226', '#ff5226', '#ff6a3a', '#ffae66', '#ffedd2'],
  moon: ['#a4c2f6', '#a4c2f6', '#a4c2f6', '#a4c2f6', '#a4c2f6'],
  /** The light of the whole sky. */
  sky: ['#1a3a68', '#3d5c9e', '#7f93cc', '#8fb4e6', '#9accf4'],
  /** The air in front of what is far away, and the thin mist that lies on the ice. */
  haze: ['#0a2038', '#2d4680', '#7684ba', '#93aeda', '#84b8e4'],
  mist: ['#1c3c5e', '#4f6ca6', '#b49cc0', '#ffdcb6', '#eaf5fb'],
  /** Clouds: where the light takes them, and their shaded sides. */
  cloud: ['#2c4a6e', '#7078a8', '#ff9c84', '#ffdab2', '#ffffff'],
  shade: ['#0a1a2e', '#273a6c', '#7479aa', '#a4b0d0', '#b0cbe4'],
  /** The clear ice where one looks down into it, and the light that has gone through ice. */
  deep: ['#021019', '#06203a', '#0b3350', '#0c4866', '#0b5876'],
  through: ['#1c7cb8', '#2c84d2', '#50a6e4', '#44b2ee', '#38b0f2'],
} as const satisfies Record<string, readonly [string, string, string, string, string]>;
export type HourName = keyof typeof TABLE;

const STRENGTH: Partial<Record<HourName, readonly number[]>> = {
  sun: [0, 0, 1.6, 1.8, 1.9],
  moon: [0.6, 0.34, 0.05, 0, 0],
  sky: [0.15, 0.24, 0.32, 0.4, 0.46],
  mist: [0.7, 0.8, 0.9, 0.95, 0.95],
};

/** How much mist lies on the ice, and how much of a scarf hangs along the walls, by the daylight. */
export const MIST: readonly (readonly [number, number])[] = [[0, 0.3], [0.2, 0.6], [0.5, 1], [0.7, 0.8], [1, 0.25]];
export const SCARF: readonly (readonly [number, number])[] = [[0, 0.5], [0.25, 0.7], [0.55, 1], [0.74, 0.7], [0.92, 0.15]];

/** Degrees the sun and the moon stand over a level horizon, by the daylight. */
export const SUN_UP: readonly (readonly [number, number])[] = [[0, -16], [0.26, -6], [0.38, -1.5], [0.5, 3], [0.62, 7.2], [0.76, 9.6], [1, 13]];
export const MOON_UP = 32;

/** How strong the aurora stands in the sky, by the daylight. */
export const AURORA: readonly (readonly [number, number])[] = [[0, 1], [0.14, 1], [0.27, 0.42], [0.38, 0]];

export function along(course: readonly (readonly [number, number])[], x: number): number {
  let i = 0;
  while (i < course.length - 2 && x > course[i + 1]![0]) i++;
  const [a, b] = [course[i]!, course[i + 1]!];
  const t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
  return a[1] + (b[1] - a[1]) * t;
}

export const hours = (): HourColors<HourName> => hourColors(TABLE, AT, STRENGTH);
