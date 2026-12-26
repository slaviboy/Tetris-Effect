import { ease } from './hours';

/**
 * The signals of the Wall. An order of the year 1466 fixed what a watchtower had to show: one fire and one gun for up
 * to a hundred or so of the enemy, two for five hundred, three for more than a thousand, four for more than five
 * thousand, five for more than ten thousand (Ming huidian, book 114). Here the lines the player clears are counted
 * that way: a fire and a gun for every line, four for a QUAD, five for an empty field. The next tower answers, and the
 * next, as far as one can see. This file only knows the times; what they look like is in `beacons.ts` and `wall.ts`.
 */

/** Most fires a tower can show, and signals that can be under way at once. */
export const FIRES = 5;
export const SIGNALS = 6;
/** Metres from the viewer to the near tower. */
export const NEAR = 61;

export interface Times {
  /** Seconds between a tower's fires, and from the last of them until all of them go down; and how long they take for that. */
  readonly gap: number;
  readonly hold: number;
  readonly fall: number;
  /** Seconds the signal takes to a tower 2.7 times as far away. */
  readonly pace: number;
}

/** Seconds after the near tower that a tower so many metres away answers. */
export const answersAfter = (metres: number, pace: number): number => pace * Math.log(Math.max(metres, NEAR) / NEAR);

/** How many fires tell so many cleared lines. */
export const firesFor = (lines: number, empty: boolean): number => (empty ? FIRES : Math.min(4, Math.max(0, Math.round(lines))));

/** How strongly the `k`-th of `count` fires burns, `t` seconds after its tower has begun: it catches, flares up, burns on, and they all go down together. */
export function burns(t: number, k: number, count: number, s: Times): number {
  if (k >= count) return 0;
  const own = t - k * s.gap;
  const flare = 1 + 0.7 * Math.exp(-(((own - 0.55) / 0.4) ** 2));
  return ease(0, 0.6, own) * flare * (1 - ease(0, s.fall, t - (count - 1) * s.gap - s.hold));
}

/** Seconds its smoke stays in the air after the last fire. */
export const SMOKE = 14;
/** When a signal is over everywhere, its smoke as well. */
export const lasts = (count: number, farthest: number, s: Times): number => answersAfter(farthest, s.pace) + (count - 1) * s.gap + s.hold + s.fall + SMOKE;

export interface Gun {
  /** Seconds until it is heard, how loud (0..1), and which tower fires it (0 the near one). */
  readonly at: number;
  readonly gain: number;
  readonly tower: number;
}
/** The guns of a signal as they are heard beside the near tower: each of its own, then the answer of the next towers, late because sound is slow, and weak. */
export function guns(count: number, towers: readonly number[], s: Times): Gun[] {
  const out: Gun[] = [];
  for (const [tower, metres] of towers.entries())
    for (let k = 0; k < count; k++) out.push({ at: answersAfter(metres, s.pace) + k * s.gap + (tower ? metres / 340 : 0), gain: Math.min(1, (NEAR / metres) ** 0.55) * (1 - 0.06 * k), tower });
  return out.sort((a, b) => a.at - b.at);
}
