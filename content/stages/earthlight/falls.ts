import dust from './dust.json';
import { DUST, GREAT, KEYS, SMALL } from './place';

/**
 * What moves on the Moon in this level: rings that run through the ground after a landing, and stones that fall out of
 * the sky for cleared lines. All of it on plain numbers, so that it can be tested; the shaders get the same ones.
 *
 * The clock of the dust: things fall there a sixth as fast as here, and one sees them from ten kilometres away. So that
 * a run is long enough to see them come down, dust falls about eight times as fast as it would (`FALL`).
 */

/** Metres per second, every second. The Moon's own is 1.62. */
export const FALL = 104;

/** Rings on their way at once; how fast they run (metres a second), how long they live, and how wide they are. */
export const RINGS = { most: 5, speed: 6200, seconds: 5.2, wide: 900 } as const;
/** The ring of a landing sets out where the board's foot stands before the plain (metres ahead of the viewer, and under them), a column of the board so many metres to the side. */
export const FOOT = { ahead: 7_400, down: 2_150, column: 230 } as const;
/** How high a grain hops as the ring passes under it (metres, for a strength of 1), at least and at most. */
export const HOP = { least: 24, most: 150 } as const;

/** Stones that fall at once: large ones for four lines, small ones for fewer. */
export const FALLS = { great: 2, small: 6 } as const;
export const MOST_FALLS = FALLS.great + FALLS.small;
/** How fast the fastest dust of a stone flies up (metres a second), and how long one sees it. */
export const FOUNTAIN = { great: { speed: 1150, seconds: 19 }, small: { speed: 580, seconds: 11 } } as const;
/** The marks they leave: how far their rays go (metres), and how many seconds one sees them. */
export const MARK = { great: { reach: 3_900, seconds: 62 }, small: { reach: 620, seconds: 24 } } as const;

const PLACES = dust.places as readonly number[];
const SHADOWS = dust.shadows as readonly number[];
export type Spot = readonly [x: number, y: number, z: number];

const spotAt = (i: number): Spot => [PLACES[i * 3]!, PLACES[i * 3 + 1]!, PLACES[i * 3 + 2]!];
/** Where stones fall, in metres from the eye: first the great ones, then the small ones. */
export const SITES: readonly Spot[] = Array.from({ length: GREAT.length + SMALL.length }, (_, i) => spotAt(i));
/** Where dust lies that a ring makes hop. */
export const GRAINS: readonly Spot[] = Array.from({ length: Math.min(DUST.most, PLACES.length / 3 - SITES.length) }, (_, i) => spotAt(i + SITES.length));

/** How high the shadow lies over a place at each of the known hours (metres): `n` counts the sites first, then the grains. */
export const shadowsOf = (n: number): readonly number[] => SHADOWS.slice(n * KEYS, (n + 1) * KEYS).map((v) => v * 10);
/** The same at one moment between two of those hours. */
export function shadowAt(n: number, first: number, part: number): number {
  const at = n * KEYS + first;
  return (SHADOWS[at]! * (1 - part) + SHADOWS[at + 1]! * part) * 10;
}

/** How far a ring has come some seconds after it set out (metres), and how much of it is left (0..1). */
export function ringAt(age: number): { readonly reach: number; readonly left: number } {
  if (!(age > 0 && age < RINGS.seconds)) return { reach: 0, left: 0 };
  const t = age / RINGS.seconds;
  return { reach: age * RINGS.speed, left: Math.min(1, age / 0.12) * (1 - t) ** 1.3 };
}

/** Seconds a thing is in the air that is thrown up so fast (metres a second). */
export const flightOf = (up: number): number => (2 * up) / FALL;
/** How fast it has to be thrown to come so high. */
export const throwFor = (high: number): number => Math.sqrt(2 * FALL * high);

/** One stone: which site, whether a great one, and how many seconds until it is there. */
export interface Stone {
  readonly site: number;
  readonly great: boolean;
  readonly wait: number;
}

/** Hands out the sites one after the other, the great and the small ones each in their own order, so that no two at once fall into the same place. */
export class Sites {
  private great = 0;
  private small = 0;

  next(great: boolean): number {
    if (great) return this.great++ % GREAT.length;
    return GREAT.length + (this.small++ % SMALL.length);
  }

  /** What falls for cleared lines: a stone for each line, and one more for every clear of a chain, up to three; for four lines at once a great one. */
  for(lines: number, great: boolean, combo = 0): Stone[] {
    const stones: Stone[] = [];
    if (great) stones.push({ site: this.next(true), great: true, wait: 0.12 });
    const many = great ? 2 : Math.min(FALLS.small, lines + Math.min(3, Math.max(0, combo)));
    for (let i = 0; i < many; i++) stones.push({ site: this.next(false), great: false, wait: (great ? 0.9 : 0.05) + i * 0.24 });
    return stones;
  }
}
