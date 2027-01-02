import { seeded } from '@game/sdk';

/**
 * The way of one lightning down behind the skyline, in the plane of the picture: across and up for a metre ahead. It is
 * worked out anew for every strike, so that no two are alike. Pure numbers, no three.js.
 */
export interface Piece {
  readonly a: readonly [x: number, y: number];
  readonly b: readonly [x: number, y: number];
  /** How thick and how bright it is beside the main way at its top (1). */
  readonly wide: number;
  readonly glow: number;
  /** How far down the whole way it lies: 0 at the clouds, 1 at the ground. */
  readonly order: number;
  /** 0 the main way, 1 what branches off, 2 what branches off that. */
  readonly level: number;
}

type Spot = readonly [x: number, y: number];
const RAD = Math.PI / 180;

/** A walk with kinks: it keeps its heading for a while, and is drawn back to its course. */
function walk(lot: () => number, from: Spot, heading: number, long: number, steps: number, wander: number): Spot[] {
  const way: Spot[] = [from];
  let [x, y, now] = [from[0], from[1], heading];
  for (let k = 0; k < steps; k++) {
    now = now * 0.55 + heading * 0.45 + (lot() + lot() - 1) * wander;
    const far = (long / steps) * (0.5 + lot()) * (lot() < 0.1 ? 1.7 : 1);
    x += Math.sin(now) * far;
    y -= Math.cos(now) * far;
    way.push([x, y]);
  }
  return way;
}
/** Every piece is crooked again, and the pieces of that too. */
function crooked(lot: () => number, way: readonly Spot[], much: number): Spot[] {
  let now = [...way];
  for (let by = much; by > much * 0.3; by *= 0.55) {
    const next: Spot[] = [now[0]!];
    for (let k = 1; k < now.length; k++) {
      const [p, q] = [now[k - 1]!, now[k]!];
      const s = (lot() * 2 - 1) * by;
      next.push([(p[0] + q[0]) / 2 - (q[1] - p[1]) * s, (p[1] + q[1]) / 2 + (q[0] - p[0]) * s], q);
    }
    now = next;
  }
  return now;
}

/** `side`: degrees to the right of straight ahead where it strikes; `most`: how many pieces there may be. */
export function channelOf(seed: number, side: number, most: number): Piece[] {
  const lot = seeded(seed);
  const foot: Spot = [Math.tan(side * RAD), -0.01];
  const top: Spot = [foot[0] + (lot() - 0.5) * 0.1, 0.25 + 0.08 * lot()];
  const long = Math.hypot(top[0] - foot[0], top[1] - foot[1]);
  const raw = walk(lot, top, Math.atan2(foot[0] - top[0], top[1] - foot[1]), long, 22, 1.15);
  // It ends where it strikes: what the walk is off by is spread over its whole way.
  const [dx, dy] = [foot[0] - raw.at(-1)![0], foot[1] - raw.at(-1)![1]];
  const main = crooked(lot, raw.map(([x, y], k): Spot => [x + (dx * k) / 22, y + (dy * k) / 22]), 0.3);
  const out: Piece[] = [];
  const put = (way: readonly Spot[], level: number, wide: number, glow: number, from: number, to: number): void => {
    for (let k = 1; k < way.length && out.length < most; k++) {
      const t = (k - 1) / (way.length - 1);
      const less = level ? 1 - 0.8 * t : 1 - 0.3 * t;
      out.push({ a: way[k - 1]!, b: way[k]!, wide: wide * less, glow: glow * less, order: from + (to - from) * t, level });
    }
  };
  put(main, 0, 1, 1, 0, 1);
  // Most of the branches leave it high up; some fork again.
  const many = 7 + Math.floor(5 * lot());
  for (let n = 0; n < many; n++) {
    const t = lot() ** 1.3 * 0.82;
    const start = main[Math.floor(t * (main.length - 1))]!;
    const turn = (lot() < 0.5 ? -1 : 1) * (0.35 + 0.75 * lot());
    const far = long * (0.12 + 0.3 * lot()) * (1 - 0.6 * t);
    const way = crooked(lot, walk(lot, start, turn, far, 8, 1.1), 0.28);
    const glow = 0.3 + 0.35 * lot();
    put(way, 1, 0.55, glow, t, Math.min(1, t + 0.3));
    if (lot() < 0.55) put(crooked(lot, walk(lot, way[Math.floor(way.length * (0.25 + 0.4 * lot()))]!, turn + (lot() < 0.5 ? -0.7 : 0.7), far * 0.45, 5, 1), 0.28), 2, 0.34, glow * 0.6, t + 0.1, Math.min(1, t + 0.3));
  }
  return out;
}
