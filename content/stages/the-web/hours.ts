import { hourColors, type HourColors } from '@prismfall/sdk';

/**
 * The light of the meadow, from a violet night under a moon the lens cannot hold to a green and
 * golden morning. Colours are written as they are to be seen; what is a light is multiplied with
 * what it falls on.
 */

/** Hours, by the daylight the run has earned: night, the first light, the red before the sun, the sun in the dew, clear morning. */
export const AT = [0, 0.3, 0.5, 0.74, 1] as const;

const TABLE = {
  /** Behind the meadow: overhead, over the grass, and down between its stems. */
  high: ['#060519', '#1a185c', '#3b2f86', '#3f62b4', '#2f86bf'],
  low: ['#17134a', '#5c3492', '#c24a7c', '#e08a36', '#9fb83a'],
  ground: ['#030310', '#0b0a28', '#1b1030', '#1e2a10', '#1f3d10'],
  /** Round the light, where that meets the rest, and the light itself. */
  halo: ['#5a62e8', '#b06ae0', '#ff7446', '#ffa630', '#ffd050'],
  between: ['#2d2a90', '#7f4fbc', '#dd5c66', '#ea9440', '#d2c044'],
  heart: ['#e2e5ff', '#ffd2f4', '#ffd39a', '#ffe9a8', '#fff3c4'],
  /** Direct light: the moon's and the sun's, both from behind the web. */
  sun: ['#ff7a3c', '#ff7a3c', '#ff8a4e', '#ffb75c', '#ffdf9a'],
  moon: ['#a9b2ff', '#a9b2ff', '#c0b0ff', '#c0b0ff', '#c0b0ff'],
  /** The light of the sky on what stands in it: from above, and from the viewer's side. */
  sky: ['#3d3fae', '#5c4fb0', '#8f74b8', '#9db0d8', '#b6d2e8'],
  /** Silk before the dark. */
  silk: ['#a8aefc', '#b09af0', '#f0a894', '#ffd898', '#fff0c4'],
  /** The mist between the stems. */
  mist: ['#0f0d38', '#48308a', '#b4527c', '#cf8f4c', '#a8b456'],
  /** Fireflies. */
  spark: ['#c9ff4a', '#c9ff4a', '#e2ff5a', '#ffe08a', '#ffe08a'],
} as const satisfies Record<string, readonly [string, string, string, string, string]>;
export type HourName = keyof typeof TABLE;

const STRENGTH: Partial<Record<HourName, readonly number[]>> = {
  sun: [0, 0, 1.1, 2.6, 3],
  moon: [1.7, 1, 0.3, 0, 0],
  sky: [0.3, 0.46, 0.6, 0.7, 0.78],
  spark: [1.5, 1.1, 0.4, 0, 0],
};

export type Course = readonly (readonly [number, number])[];
/** How heavy the dew is, by the daylight: it falls all night long and is thickest when the sun comes. */
export const DEW: Course = [[0, 0.3], [0.2, 0.46], [0.42, 0.78], [0.6, 1], [1, 1]];
/** How thick the mist is between the stems. */
export const MIST: Course = [[0, 0.62], [0.3, 0.95], [0.5, 1], [0.74, 0.62], [1, 0.34]];
/** Degrees the sun stands over a level horizon. */
export const SUN_UP: Course = [[0, -9], [0.3, -5], [0.44, 0.5], [0.6, 5], [0.8, 9], [1, 12]];
/** How brightly the drops and threads take the light. */
export const SHINE: Course = [[0, 1], [0.3, 0.8], [0.5, 0.9], [0.7, 1.12], [1, 1.12]];

export function along(course: Course, x: number): number {
  let i = 0;
  while (i < course.length - 2 && x > course[i + 1]![0]) i++;
  const [a, b] = [course[i]!, course[i + 1]!];
  const t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
  return a[1] + (b[1] - a[1]) * t;
}

export const hours = (): HourColors<HourName> => hourColors(TABLE, AT, STRENGTH);
