import { hourColors, type HourColors } from '@prismfall/sdk';

/**
 * The light of a morning in Ius Chasma. The air of Mars is thin and full of dust, and dust does with
 * light the opposite of what air does: by day the whole sky is the colour of butterscotch, and round
 * the rising sun it is blue. At night high thin clouds still catch the sun from below the horizon and
 * shine like mother-of-pearl: they light the ground from the left. Then the sun comes up over the
 * canyon's edge, small and white, almost straight, as near the equator it does. Colours are written as
 * they are to be seen; what is a light is multiplied with what it falls on.
 */

/** Hours, by the daylight the run has earned: night, the blue hour, the sun over the edge, morning, day. */
export const AT = [0, 0.26, 0.46, 0.66, 1] as const;

const TABLE = {
  /** The sky overhead, half way down, over the canyon's edge, and right down at the horizon. */
  zenith: ['#050716', '#17183a', '#4c3a4a', '#9a6a45', '#a87443'],
  upper: ['#090f26', '#2f3160', '#84605f', '#c48a56', '#cb8f55'],
  low: ['#101b3c', '#5c5f96', '#b98a7c', '#e2a76c', '#e3aa6c'],
  base: ['#1a2c56', '#8f9ccc', '#d9ae98', '#f0bf88', '#efc288'],
  /** The blue round the sun. */
  glow: ['#2a62d8', '#4f9aff', '#7cbcff', '#b4d6ff', '#eef4ff'],
  /** Direct light: the sun's, and what the clouds of the night send down. */
  sun: ['#ffcf9c', '#ffcf9c', '#ffd9ac', '#ffe4c2', '#ffeed6'],
  night: ['#8ea6ff', '#a2a8ff', '#b4a8e8', '#b4a8e8', '#b4a8e8'],
  /** The light of the whole sky, and what the lit ground throws back. */
  sky: ['#4a62c0', '#7c84c4', '#a8a2bc', '#dcb294', '#ecb880'],
  bounce: ['#2a2a50', '#5a4a5c', '#9c6a50', '#c47c44', '#d0823f'],
  /** The dust in the air before what is far away, and the thin fog that lies on the canyon's floor before sunrise. */
  haze: ['#0e1a3a', '#4a4f82', '#a8817a', '#d29a66', '#d59c62'],
  fog: ['#22386c', '#7f90c8', '#d8b4a8', '#f0c896', '#eec490'],
  /** The high clouds: where the light takes them, and behind. */
  cloud: ['#8cb4ff', '#d4c8ff', '#ffe0d0', '#ffe8cc', '#fff0dc'],
} as const satisfies Record<string, readonly [string, string, string, string, string]>;
export type HourName = keyof typeof TABLE;

const STRENGTH: Partial<Record<HourName, readonly number[]>> = {
  glow: [0.3, 0.85, 1, 0.8, 0.42],
  sun: [0, 0, 2.1, 2.7, 3],
  night: [0.86, 0.6, 0.12, 0, 0],
  sky: [0.27, 0.34, 0.4, 0.52, 0.58],
  bounce: [0.05, 0.1, 0.22, 0.36, 0.42],
};

/** Degrees the sun stands over a level horizon, by the daylight. It stays before the viewer all morning and has climbed out of sight by day. */
export const SUN_UP: readonly (readonly [number, number])[] = [[0, -16], [0.2, -8], [0.33, -2], [0.46, 4.2], [0.54, 8], [0.66, 12.5], [0.8, 17], [1, 27]];
/** The clouds that light the night stand so high at the left. */
export const NIGHT_UP = 38;

/** How strongly the high clouds shine, how much fog lies in the canyon, and how brightly the rover's lamp burns, by the daylight. */
export const PEARL: readonly (readonly [number, number])[] = [[0, 0.8], [0.2, 1], [0.42, 0.55], [0.6, 0.2], [1, 0.12]];
export const FOG: readonly (readonly [number, number])[] = [[0, 0.35], [0.26, 0.7], [0.5, 1], [0.7, 0.45], [0.9, 0.08], [1, 0]];
/** How thick the dust in the canyon's air is, by the daylight. */
export const DUST: readonly (readonly [number, number])[] = [[0, 0.6], [0.3, 0.9], [0.5, 1.2], [1, 1.5]];
export const LAMP: readonly (readonly [number, number])[] = [[0, 1], [0.3, 1], [0.44, 0.35], [0.52, 0]];

export function along(course: readonly (readonly [number, number])[], x: number): number {
  let i = 0;
  while (i < course.length - 2 && x > course[i + 1]![0]) i++;
  const [a, b] = [course[i]!, course[i + 1]!];
  const t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
  return a[1] + (b[1] - a[1]) * t;
}

export const hours = (): HourColors<HourName> => hourColors(TABLE, AT, STRENGTH);
