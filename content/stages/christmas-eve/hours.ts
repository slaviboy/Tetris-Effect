import { hourColors, type HourColors } from '@prismfall/sdk';

/**
 * The light of one winter's night and of the short day after it. This far north the sun does not come
 * up at Christmas: at noon it stands just under the southern horizon, behind the viewer, and its light
 * reaches only the summits, while the earth's own shadow lies along the north under a belt of pink.
 * The full moon stands over the mountain at the right, as good as opposite to it. First it snows so
 * hard that there is nothing but the tree, the windows and the lanterns.
 */

/** Hours, by the daylight the run has earned: snowfall in the dark, moonlight, before the dawn, blue hour, noon of the polar night. */
export const AT = [0, 0.28, 0.5, 0.74, 1] as const;

const TABLE = {
  /** The sky overhead, half way down, over the mountains, and right down at the horizon. */
  zenith: ['#071231', '#050f2c', '#0a1c4a', '#17377c', '#2a5cab'],
  upper: ['#0a1b46', '#0a1b42', '#17367a', '#3058ac', '#5586d2'],
  low: ['#11285e', '#13295a', '#2f519a', '#8a80c8', '#f08fb0'],
  base: ['#132c62', '#17315f', '#35579b', '#6f7fc0', '#8097cd'],
  /** Direct light. */
  sun: ['#ff6a48', '#ff6a48', '#ff6a48', '#ff7a52', '#ff8a5e'],
  moon: ['#b4caf6', '#b4caf6', '#b4caf6', '#b9c9f4', '#c6cdf0'],
  /** The light of the whole sky. */
  sky: ['#2f519c', '#23407a', '#35599f', '#6d8ad2', '#a4b2e6'],
  /** The air in front of what is far away. */
  haze: ['#11264f', '#10234a', '#28478a', '#6076b8', '#a19fce'],
  /** Low snow clouds: where light takes them, and their undersides. */
  cloud: ['#1d3770', '#243c6c', '#3f5f9f', '#7f86c2', '#dfa9c4'],
  shade: ['#0c1e47', '#101d3e', '#1c3568', '#46589a', '#7f8cc4'],
  /** Snow in the air, away from every lamp. */
  flake: ['#b3c8f2', '#93aee0', '#9db6e8', '#c0cdf4', '#ffeaf0'],
} as const satisfies Record<string, readonly [string, string, string, string, string]>;
export type HourName = keyof typeof TABLE;

const STRENGTH: Partial<Record<HourName, readonly number[]>> = {
  sun: [0, 0, 0, 0.5, 2.3],
  moon: [0.03, 0.62, 0.5, 0.26, 0.12],
  sky: [0.27, 0.17, 0.22, 0.36, 0.5],
  flake: [0.62, 0.55, 0.55, 0.7, 0.9],
};

type Course = readonly (readonly [number, number])[];

/** Degrees the sun stands over a level horizon, by the daylight; the moon stands still. */
export const SUN_UP: Course = [[0, -8], [0.5, -4], [0.72, -1.1], [0.84, 0.2], [1, 1.3]];
export const MOON = { up: 14.6, wide: 1.55 } as const;

/** How hard it snows (it never quite stops), and how much of the sky the clouds hide. */
export const SNOWFALL: Course = [[0, 1], [0.12, 0.94], [0.3, 0.5], [0.6, 0.36], [1, 0.42]];
export const OVERCAST: Course = [[0, 1], [0.1, 0.9], [0.27, 0.14], [0.6, 0.05], [1, 0.04]];

/** How strong the lamps are beside the light of the hour. */
export const LAMPS: Course = [[0, 1], [0.5, 1], [1, 0.82]];
/** How far up the tree its lamps burn (share of its height): every line that is cleared lights a few more, and at last the star. */
export const LIT: Course = [[0, 0.36], [0.25, 0.55], [0.5, 0.78], [0.72, 0.97], [0.8, 1]];
export const STAR: Course = [[0.74, 0], [0.84, 1]];

export function along(course: Course, x: number): number {
  let i = 0;
  while (i < course.length - 2 && x > course[i + 1]![0]) i++;
  const [a, b] = [course[i]!, course[i + 1]!];
  const t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
  return a[1] + (b[1] - a[1]) * t;
}

export const hours = (): HourColors<HourName> => hourColors(TABLE, AT, STRENGTH);
