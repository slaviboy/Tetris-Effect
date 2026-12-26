import facts from './shinobi.json';
import { PARAPET, RIDGE, VIEWER } from './place';

/**
 * How the ninja come: for every line that is cleared one of them. He steps out of a cloud of smoke on the roof on the left,
 * runs to its end, leaps before the moon and is gone in another cloud; and a moment later he is there again, small, on the
 * wall before the keep, runs along it before the lit plaster and leaps over the gap into the castle. This file only knows
 * the times and the places; what it looks like is in `shinobi.ts`.
 */

export type ClipName = 'pass-a' | 'pass-b';
interface ClipFacts {
  readonly seconds: number;
  readonly metres: number;
  /** When his foot leaves the ridge, when it lands, and how far he has come by then (metres). */
  readonly off: number;
  readonly on: number;
  readonly from: number;
  readonly to: number;
}
export const CLIPS: Readonly<Record<ClipName, ClipFacts>> = { 'pass-a': facts['pass-a'], 'pass-b': facts['pass-b'] };

const RAD = Math.PI / 180;

/** A way he can take: where he takes off, metres from the eye (to the right, up to his soles, away). */
export interface Way {
  readonly x: number;
  readonly y: number;
  readonly away: number;
}
const roofAway = VIEWER.east - RIDGE.east;
export const WAYS = {
  /** The end of the roof on the left. */
  roof: { x: Math.tan(RIDGE.to * RAD) * roofAway, y: RIDGE.high - VIEWER.high, away: roofAway },
  /** The end of the garden wall before the keep. */
  wall: { x: PARAPET.to - VIEWER.north, y: PARAPET.high - VIEWER.high, away: VIEWER.east - PARAPET.east },
} as const satisfies Record<string, Way>;
export type WayName = keyof typeof WAYS;

/** Metres into his leap at which he is gone: before he comes behind the board, or reaches the wall of the porch. */
export const GONE = 3.05;
/** Metres before the end of the roof at which the first of them appears, and the distance to the one behind him. */
const APPEARS = { roof: 4.6, wall: 9.4 } as const;
const BEHIND = 1.75;
/** Seconds between the smoke that takes him on the roof and the smoke he steps out of on the wall. */
const MEANWHILE = 0.75;
/** Seconds of smoke before he can be seen in it, and before he has gone in it. */
export const HIDDEN = 0.09;

/** One man on one way. */
export interface Run {
  readonly way: WayName;
  readonly clip: ClipName;
  /** Seconds after the clear at which he is there, and at which he is gone. */
  readonly begins: number;
  readonly ends: number;
  /** Where in the clip he begins (seconds). */
  readonly at: number;
}

/** So many metres along a clip, before he takes off: he runs evenly. */
const secondAt = (clip: ClipName, metres: number): number => (Math.max(0, metres) / CLIPS[clip].from) * CLIPS[clip].off;
/** When he is so many metres into his leap. */
const secondOf = (clip: ClipName, into: number): number => {
  const c = CLIPS[clip];
  return c.off + (into / (c.to - c.from)) * (c.on - c.off);
};

/** One run on a way that begins so many metres before its end. */
export function runOn(way: WayName, clip: ClipName, before: number, begins: number): Run {
  const at = secondAt(clip, CLIPS[clip].from - before);
  return { way, clip, begins, ends: begins + secondOf(clip, GONE) - at, at };
}

/** What so many ninja do when they are called: each on the roof, then on the wall. `whole`: from the edge of the picture, as when the music calls one. */
export function raid(count: number, whole = false): Run[] {
  const out: Run[] = [];
  for (let k = 0; k < count; k++) {
    const [first, second]: readonly [ClipName, ClipName] = k % 2 ? ['pass-b', 'pass-a'] : ['pass-a', 'pass-b'];
    const roof = runOn('roof', first, whole ? CLIPS[first].from : APPEARS.roof + BEHIND * k, k * 0.07);
    out.push(roof, runOn('wall', second, Math.min(CLIPS[second].from, APPEARS.wall + BEHIND * 0.4 * k), roof.ends + MEANWHILE));
  }
  return out;
}

/** Where he is `t` seconds after the clear, if he runs then: how far along the clip (seconds). */
export const clipAt = (run: Run, t: number): number => run.at + (t - run.begins);
/** Metres from the eye (to the right) at which the clip begins, so that he takes off where the way ends. */
export const beginsAt = (run: Run): number => WAYS[run.way].x - CLIPS[run.clip].from;

/** How many come for a clear: one for a line, four for a QUAD, five for an empty field. */
export const comeFor = (lines: number, empty: boolean): number => (empty ? 5 : Math.min(4, Math.max(0, Math.round(lines))));

/** Where the smoke is when he appears and when he goes: metres from the eye, at the height of his belt. */
export function smokeOf(run: Run): { readonly from: readonly [number, number, number]; readonly to: readonly [number, number, number] } {
  const [way, clip] = [WAYS[run.way], CLIPS[run.clip]];
  const start = beginsAt(run) + (run.at / clip.off) * clip.from;
  // Where he is in the air: an arc over the line on which he took off.
  const into = GONE / (clip.to - clip.from);
  return { from: [start, way.y + 0.95, -way.away], to: [way.x + GONE, way.y + 0.95 + 4 * 1.4 * into * (1 - into), -way.away] };
}
