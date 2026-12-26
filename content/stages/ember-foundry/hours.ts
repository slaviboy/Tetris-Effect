import { hourColors, type HourColors } from '@prismfall/sdk';

/**
 * A night's work in the forge, and the morning after it. The fires burn all the time; what changes is what
 * comes in by the great door: first the moon, blue over the hammer; then the sky begins to grow light over
 * the wood; and at last the sun stands low behind the trees and lies through the smoke right up to the
 * viewer's feet.
 */

/** Hours, by the daylight the run has earned: night, late in the night, first light, sunrise, morning. */
export const AT = [0, 0.3, 0.55, 0.78, 1] as const;

const TABLE = {
  /** The sky in the door: high up, and low over the wood. */
  upper: ['#0c2160', '#0b1d56', '#23479c', '#6f97d8', '#9cc2f2'],
  low: ['#234a9c', '#1f428e', '#7d86bc', '#ffb77c', '#ffe6b4'],
  /** The mist between its trees, and the trees. */
  mist: ['#1c3c80', '#183471', '#5a6ca8', '#e8a883', '#ffdfa8'],
  wood: ['#050b1a', '#040917', '#0c1630', '#33283a', '#5a4a34'],
  /** What falls straight in by the door: the moon, then the sun. */
  beam: ['#86adff', '#86adff', '#b4a4cc', '#ffab58', '#ffd28c'],
  /** The light of the whole sky in the door. */
  sky: ['#4f80f0', '#4f80f0', '#8aa2e0', '#d2cce0', '#e4ebff'],
} as const satisfies Record<string, readonly [string, string, string, string, string]>;
export type HourName = keyof typeof TABLE;

const STRENGTH: Partial<Record<HourName, readonly number[]>> = {
  beam: [1, 1.15, 0.14, 1.7, 3],
  sky: [0.1, 0.09, 0.15, 0.28, 0.42],
};

type Course = readonly (readonly [number, number])[];

/** What a metre of the hall's smoke takes away: the longer they work, the thicker it hangs under the roof. */
export const SMOKE: Course = [[0, 0.015], [0.5, 0.02], [1, 0.032]];
/** How strong the fires look beside the light of the hour. */
export const FIRES_BY: Course = [[0, 1], [0.7, 1], [1, 0.86]];

export function along(course: Course, x: number): number {
  let i = 0;
  while (i < course.length - 2 && x > course[i + 1]![0]) i++;
  const [a, b] = [course[i]!, course[i + 1]!];
  const t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
  return a[1] + (b[1] - a[1]) * t;
}

export const hours = (): HourColors<HourName> => hourColors(TABLE, AT, STRENGTH);
