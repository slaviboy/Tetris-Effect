import { hourColors, type HourColors } from '@prismfall/sdk';

/**
 * The light of the wood, from moonlight in blue mist to a golden morning and a clear green day. The
 * moon and the sun after it stand behind the glade, so nearly everything is seen against the light:
 * dark trunks, bright mist, and an edge of light round whatever lives there. Colours are written as
 * they are to be seen; what is a light is multiplied with what it falls on.
 */

/** Hours, by the daylight the run has earned: moonlight, the first grey, the sun low between the trunks, golden morning, day. */
export const AT = [0, 0.26, 0.46, 0.72, 1] as const;

const TABLE = {
  /** What comes out of the mist: away from the light, and towards it. */
  mist: ['#0c2c42', '#223c62', '#5d6492', '#8bb49c', '#a6d6b4'],
  halo: ['#3b88a4', '#6a6aac', '#ffa06a', '#ffd88c', '#fff4c8'],
  /** Where the two meet: blue and gold laid into each other would be grey. */
  between: ['#1d5872', '#48558e', '#c27c8c', '#d0c48c', '#d6ecbc'],
  /** The shafts of light in it. */
  beam: ['#a4e0f6', '#a9b4ee', '#ffa05e', '#ffd070', '#fff0b4'],
  /** Direct light. */
  sun: ['#ff8a4a', '#ff8a4a', '#ff9d58', '#ffcf86', '#fff0c8'],
  moon: ['#b4e0ff', '#b4e0ff', '#b4e0ff', '#b4e0ff', '#b4e0ff'],
  /** The light of the mist and of the sky between the leaves on what stands in the wood, and what comes up from the moss. */
  sky: ['#1b4660', '#3a5080', '#9296b8', '#bcd2bc', '#cbe8c2'],
  moss: ['#0a221c', '#16302c', '#4a4c30', '#5c7a34', '#68943c'],
  /** What the mushrooms shine with: the pale green of the real ones. */
  fox: ['#58ffb0', '#58ffb0', '#58ffb0', '#58ffb0', '#58ffb0'],
  /** Fireflies, and later the dust in the shafts. */
  fly: ['#ffe25e', '#ffdc5e', '#ffc27a', '#ffe2a0', '#fff4cc'],
} as const satisfies Record<string, readonly [string, string, string, string, string]>;
export type HourName = keyof typeof TABLE;

const STRENGTH: Partial<Record<HourName, readonly number[]>> = {
  sun: [0, 0, 2.7, 4, 4.4],
  moon: [2.6, 1.3, 0.1, 0, 0],
  beam: [1.9, 1.1, 2.5, 2.5, 1.9],
  sky: [0.62, 0.6, 0.72, 0.82, 0.9],
  moss: [0.5, 0.5, 0.6, 0.75, 0.85],
  fox: [0.85, 0.85, 0.5, 0.16, 0.05],
  fly: [1, 0.9, 0.5, 0.4, 0.4],
};

type Course = readonly (readonly [number, number])[];
/** How thick the mist is: how much of the light a metre of it takes (a share). */
export const MIST: Course = [[0, 0.04], [0.28, 0.046], [0.46, 0.05], [0.72, 0.037], [1, 0.027]];
/** How much of it lies low over the ground, in drifts. */
export const LOW: Course = [[0, 1], [0.46, 1.1], [0.72, 0.6], [1, 0.25]];
/** Degrees the light stands over a level horizon, and to the right of straight ahead: the moon sinks, the sun climbs behind the same trees. */
export const UP: Course = [[0, 35], [0.3, 29], [0.36, 15], [0.52, 19], [0.72, 27], [1, 37]];
export const TO: Course = [[0, 43], [0.3, 47], [0.36, 40], [0.72, 43], [1, 47]];

export function along(course: Course, x: number): number {
  let i = 0;
  while (i < course.length - 2 && x > course[i + 1]![0]) i++;
  const [a, b] = [course[i]!, course[i + 1]!];
  const t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0])));
  return a[1] + (b[1] - a[1]) * t;
}

/** How strong the direct light is while the moon hands over to the sun: neither of them jumps from place to place. */
export const handOver = (day: number): number => {
  const off = Math.abs(day - 0.33);
  const t = Math.min(1, Math.max(0, (off - 0.03) / 0.07));
  return t * t * (3 - 2 * t);
};

export const hours = (): HourColors<HourName> => hourColors(TABLE, AT, STRENGTH);
