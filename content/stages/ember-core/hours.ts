import { hourColors, type HourColors } from '@prismfall/sdk';

/**
 * The first night of the volcano, and its first morning. By night the lava is the only light there is. Then
 * the sky grows grey; opposite the sunrise the shadow of the earth sinks behind the hills with a band of
 * pink over it; and at last the sun comes over the viewer's left shoulder, low across the valley.
 */

/** Hours, by the daylight the run has earned: night, the first grey, dawn, sunrise, morning. */
export const AT = [0, 0.28, 0.5, 0.72, 1] as const;

const TABLE = {
  /** The sky overhead, half way down, low, and at the horizon. */
  zenith: ['#030712', '#071128', '#1b3266', '#3563a8', '#2f70bd'],
  upper: ['#070f26', '#10204a', '#4b609a', '#7fa3d2', '#69a4dc'],
  low: ['#0e1a38', '#1e2e58', '#b288a6', '#e6bfb4', '#aecfec'],
  base: ['#121e3c', '#2a3760', '#64739a', '#b6c0d4', '#dbe7ef'],
  /** Direct light. */
  sun: ['#ff5226', '#ff5226', '#ff7a48', '#ffb070', '#ffe8c8'],
  /** The light of the whole sky. */
  sky: ['#31466f', '#3d5a96', '#8590c2', '#a9bfe6', '#b6d2f2'],
  /** The air before what is far away. */
  haze: ['#0a0e1b', '#1b2644', '#6d789e', '#b3b4c8', '#b0c9e0'],
  /** Clouds and smoke: where the light takes them, and their shaded sides. */
  cloud: ['#1a2036', '#35426a', '#d592a0', '#ffd3b4', '#ffffff'],
  shade: ['#090c17', '#18223f', '#5b638a', '#98a4c2', '#aebfd8'],
} as const satisfies Record<string, readonly [string, string, string, string, string]>;
export type HourName = keyof typeof TABLE;

const STRENGTH: Partial<Record<HourName, readonly number[]>> = {
  sun: [0, 0, 0.12, 1.9, 2.5],
  sky: [0.085, 0.13, 0.25, 0.42, 0.55],
};

type Course = readonly (readonly [number, number])[];

/** Degrees the sun stands over a level horizon, by the daylight. */
export const SUN_UP: Course = [[0, -18], [0.3, -8], [0.5, -2], [0.62, 2], [0.78, 8], [1, 17]];
/** How bright what glows looks beside the light of the hour: an eye that has seen the sun finds lava less bright. */
export const FIRE_BY: Course = [[0, 1], [0.45, 0.95], [0.72, 0.72], [1, 0.58]];
/** How much of the sky low clouds take, by the daylight: the glow of the night hangs in them. */
export const CLOUDS: Course = [[0, 0.52], [0.4, 0.5], [0.75, 0.42], [1, 0.34]];

export function along(course: Course, x: number): number {
  let i = 0;
  while (i < course.length - 2 && x > course[i + 1]![0]) i++;
  const [a, b] = [course[i]!, course[i + 1]!];
  const t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
  return a[1] + (b[1] - a[1]) * t;
}

export const hours = (): HourColors<HourName> => hourColors(TABLE, AT, STRENGTH);
