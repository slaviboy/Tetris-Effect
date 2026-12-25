import { hourColors, type HourColors } from '@prismfall/sdk';

/**
 * The light of the valley from deep night to a bright morning. The range lies in the west: the moon
 * stands in the south, on the viewer's left, and rakes along its faces; the sun comes up behind the
 * viewer, so its first red light takes the summits and then climbs down to the lake, while the
 * shadow of the earth sinks behind the mountains under a band of rose. Colours are written as they
 * are to be seen; what is a light is multiplied with what it falls on.
 */

/** Hours, by the daylight the run has earned: deep night, the blue hour, first sun on the summits, gold on the slopes, morning. */
export const AT = [0, 0.26, 0.44, 0.64, 1] as const;

const TABLE = {
  /** The sky overhead, half way down, over the ridges, and right down at the horizon. */
  zenith: ['#03071a', '#0a1a48', '#1f418c', '#2a62b4', '#2462bb'],
  upper: ['#071232', '#22346f', '#5673bd', '#649fdf', '#4f95dd'],
  low: ['#0f2146', '#7a679c', '#eba0a4', '#f2cfb0', '#a9d0ee'],
  base: ['#0b1834', '#33406f', '#8288b4', '#c3bdc4', '#bcd9ee'],
  /** Direct light. */
  sun: ['#ff4a1c', '#ff4a1c', '#ff5426', '#ff9c4e', '#ffe4c2'],
  moon: ['#9ab6f0', '#9ab6f0', '#9ab6f0', '#9ab6f0', '#9ab6f0'],
  /** The light of the whole sky. */
  sky: ['#25407c', '#46589a', '#8593cc', '#93b2e2', '#9cc2ee'],
  /** The air in front of what is far away, and the mist over the lake. */
  haze: ['#0d1f48', '#313e7a', '#6a72b4', '#8f9ccc', '#6d9cd8'],
  mist: ['#22386a', '#5563a0', '#a79cc8', '#ffd8b0', '#f4f8fc'],
  /** Clouds: where the light takes them, and their shaded sides. */
  cloud: ['#56699a', '#8a6f9c', '#ff9d86', '#ffdcb4', '#ffffff'],
  shade: ['#0c1836', '#2b3464', '#7b7bab', '#a9b0cc', '#b4c8e0'],
  /** The water where one looks into it. */
  water: ['#020814', '#071630', '#12304e', '#1a4a62', '#176076'],
} as const satisfies Record<string, readonly [string, string, string, string, string]>;
export type HourName = keyof typeof TABLE;

const STRENGTH: Partial<Record<HourName, readonly number[]>> = {
  sun: [0, 0, 1.75, 1.8, 1.7],
  moon: [0.62, 0.38, 0.05, 0, 0],
  sky: [0.17, 0.22, 0.26, 0.32, 0.36],
  mist: [0.7, 0.8, 0.9, 0.95, 0.95],
};

/** How much mist lies on the lake, and how much of a scarf hangs along the slopes, by the daylight. */
export const MIST: readonly (readonly [number, number])[] = [[0, 0.45], [0.2, 0.9], [0.5, 1], [0.7, 0.6], [1, 0.1]];
export const SCARF: readonly (readonly [number, number])[] = [[0, 0.35], [0.25, 0.7], [0.55, 1], [0.74, 0.5], [0.88, 0]];

/** Degrees the sun and the moon stand over a level horizon, by the daylight. */
export const SUN_UP: readonly (readonly [number, number])[] = [[0, -14], [0.26, -5], [0.38, -1], [0.52, 2], [0.66, 6], [1, 19]];
export const MOON_UP = 27;

export function along(course: readonly (readonly [number, number])[], x: number): number {
  let i = 0;
  while (i < course.length - 2 && x > course[i + 1]![0]) i++;
  const [a, b] = [course[i]!, course[i + 1]!];
  const t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
  return a[1] + (b[1] - a[1]) * t;
}

export const hours = (): HourColors<HourName> => hourColors(TABLE, AT, STRENGTH);
