import { hourColors, type HourColors } from '@prismfall/sdk';

/**
 * The light of the storm, from the blackest hour of the night to the morning after it. The sun comes
 * up behind the viewer: it finds the ship and the crests of the sea first, while the storm before
 * them stays dark, and at last the rain shows its bow. Colours are written as they are to be seen;
 * what is a light is multiplied with what it falls on.
 */

/** Hours, by the daylight the run has earned: night, the first grey, the sun at the horizon, a low sun, morning. */
export const AT = [0, 0.26, 0.46, 0.72, 1] as const;

const TABLE = {
  /** Clouds where the light of the whole sky reaches them, and their dark undersides. */
  cloud: ['#3d5088', '#4f5796', '#7d5f86', '#8791ab', '#7f97ad'],
  dark: ['#04060d', '#0e1129', '#2a2140', '#2b3550', '#263b52'],
  /** What the sun does to the clouds it reaches. */
  sunlit: ['#6f93dc', '#6a5fb8', '#f0603a', '#ffb277', '#ffe6c4'],
  /** Clear sky between them. */
  clear: ['#0a1230', '#28336e', '#5a62a8', '#5f9fce', '#57a6d8'],
  /** The rain and the spray in the air, towards the horizon. */
  haze: ['#111d3a', '#272f58', '#7c5a78', '#8895ae', '#7f9db2'],
  /** Direct light of the sun, and the light of the whole sky on what lies under it. */
  sun: ['#ff5a2a', '#ff5a2a', '#ff7a3e', '#ffb566', '#ffe3b4'],
  sky: ['#2b4378', '#4a5796', '#8d7ba4', '#97a9c4', '#a9c2d4'],
  /** The water itself: looked into from above, and where the light comes through a thin crest. */
  deep: ['#01060f', '#04122a', '#0d2440', '#063a4a', '#054a56'],
  crest: ['#07303f', '#0d4260', '#2b6f80', '#1a9c93', '#2cc0a8'],
  /** Lightning, the fire on her mastheads, and her stern lanterns. */
  flash: ['#c3d2ff', '#c3d2ff', '#d6d0ff', '#e2e2ff', '#e2e2ff'],
  fire: ['#7476ff', '#7476ff', '#8480ff', '#9a90ff', '#9a90ff'],
  lamp: ['#ffa53c', '#ffa53c', '#ffa53c', '#ffa53c', '#ffa53c'],
} as const satisfies Record<string, readonly [string, string, string, string, string]>;
export type HourName = keyof typeof TABLE;

const STRENGTH: Partial<Record<HourName, readonly number[]>> = {
  sun: [0, 0, 1.25, 2.3, 2.7],
  sky: [0.58, 0.58, 0.62, 0.74, 0.8],
};

export type Course = readonly (readonly [number, number])[];

/** Degrees the sun stands over a level horizon, behind the viewer. */
export const SUN_UP: Course = [[0, -18], [0.26, -6], [0.42, -0.6], [0.55, 4], [0.74, 12.5], [1, 25]];
/** How far the roof of the storm has drawn away and shows its back: 0 it is overhead .. 1 it stands before the viewer like a wall. */
export const PASSED: Course = [[0, 0], [0.22, 0], [0.62, 1], [1, 1]];
/** How much rain falls where one stands, and how much of the air the rain takes. */
export const RAIN: Course = [[0, 1], [0.3, 0.9], [0.6, 0.32], [0.82, 0.08], [1, 0]];
export const THICK: Course = [[0, 1], [0.3, 0.92], [0.55, 0.66], [1, 0.34]];
/** How much of the storm's lightning is left. */
export const LIGHTNING: Course = [[0, 1], [0.34, 0.9], [0.62, 0.3], [1, 0.12]];
/** How real the ship is: at night the storm can be seen through her. */
export const REAL: Course = [[0, 0.7], [0.3, 0.76], [0.5, 1], [1, 1]];
/** The fire on her mastheads and the light of her lanterns. */
export const FIRE: Course = [[0, 1], [0.34, 0.85], [0.56, 0.16], [0.72, 0], [1, 0]];
export const LAMP: Course = [[0, 1], [0.4, 0.85], [0.7, 0.12], [1, 0]];
/** The bow in the rain. */
export const BOW: Course = [[0, 0], [0.44, 0], [0.62, 0.55], [0.8, 0.9], [1, 1]];

export function along(course: Course, x: number): number {
  let i = 0;
  while (i < course.length - 2 && x > course[i + 1]![0]) i++;
  const [a, b] = [course[i]!, course[i + 1]!];
  const t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
  return a[1] + (b[1] - a[1]) * t;
}

export const hours = (): HourColors<HourName> => hourColors(TABLE, AT, STRENGTH);
