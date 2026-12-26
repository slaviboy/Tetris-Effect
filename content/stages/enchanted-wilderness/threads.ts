import { seeded } from '@prismfall/sdk';
import { CLUSTERS } from './air';
import { free } from './planted';
import { BOARD, TOADSTOOLS, TRUNKS, groundAt, type Spot } from './place';

/**
 * The threads in the ground: what looks like mushrooms is only the fruit of a web that runs through
 * the whole floor of a wood. From under the board they run out to the stump, the fallen trunk, the
 * roots of the trees and the toadstools, and light goes along them when a piece lands.
 */

/** A thread: its points (metres: right, up, away), and how far along the web each of them is from the board. */
export interface Thread {
  readonly points: readonly (readonly [number, number, number])[];
  readonly from: number;
  /** Where on the board's foot it starts (metres to the right). */
  readonly root: number;
  /** Half as wide as it is at its thick end (metres). */
  readonly half: number;
}

/** How far two points of a thread are apart (metres), and how far to the side of its way it may look (radians). */
const EACH = 0.07;
const ASIDE = 1.2;

/** One thread that finds its way: it wanders, but always comes back to where it is going. */
function wander(rnd: () => number, start: Spot, end: Spot, from: number, root: number, half: number, long = Infinity): Thread {
  const points: [number, number, number][] = [];
  let [x, ahead] = [start.x, start.ahead];
  let heading = Math.atan2(end.x - x, end.ahead - ahead) + (rnd() - 0.5) * 1.1;
  let drift = 0;
  const whole = Math.hypot(end.x - x, end.ahead - ahead);
  for (let k = 0; k < 420 && k * EACH < Math.min(long, whole * 1.9); k++) {
    points.push([x, groundAt(x, ahead) + 0.012, ahead]);
    const left = Math.hypot(end.x - x, end.ahead - ahead);
    if (left < EACH * 1.5) break;
    const want = Math.atan2(end.x - x, end.ahead - ahead);
    const off = Math.atan2(Math.sin(want - heading), Math.cos(want - heading));
    drift = drift * 0.82 + (rnd() - 0.5) * 0.34;
    // However it winds, it never turns round: a thread that closes to a ring does not look like one.
    const now = Math.min(ASIDE, Math.max(-ASIDE, off - off * (0.05 + 0.3 * Math.exp(-left / 0.5)) - drift));
    heading = want - now;
    x += Math.sin(heading) * EACH;
    ahead += Math.cos(heading) * EACH;
  }
  return { points, from, root, half };
}

/** The whole web. */
export function threadsOf(): Thread[] {
  const rnd = seeded(17);
  const out: Thread[] = [];
  const ends: Spot[] = [
    ...CLUSTERS.map((c) => ({ x: c.x, ahead: c.ahead - 0.05 })),
    ...TOADSTOOLS,
    ...TRUNKS.filter((t) => t.ahead < 12).map((t) => ({ x: t.x * 0.97, ahead: t.ahead - 0.35 })),
    { x: 3.4, ahead: 6.4 }, { x: 5.2, ahead: 8.4 }, { x: 2.6, ahead: 7.6 }, { x: -3, ahead: 7.4 }, { x: -1.4, ahead: 7 }, { x: 1.4, ahead: 6.6 },
    { x: 4.6, ahead: 11.2 }, { x: 3.1, ahead: 4.4 }, { x: -3.2, ahead: 3.7 }, { x: -4.4, ahead: 6.6 },
  ];
  for (const [n, end] of ends.entries()) {
    // One or two run to every place, each from its own column.
    for (let k = 0; k < (n % 3 ? 1 : 2); k++) {
      const root = Math.max(-0.58, Math.min(0.58, end.x * 0.09 + (rnd() - 0.5) * 1.1));
      const thread = wander(rnd, { x: root * 1.15, ahead: BOARD + 0.05 + 0.5 * rnd() }, { x: end.x + (rnd() - 0.5) * 0.3, ahead: end.ahead + (rnd() - 0.5) * 0.2 }, 0, root, 0.0027 + 0.002 * rnd());
      out.push(thread);
      // And they branch.
      for (let b = 0; b < 4; b++) {
        const i = Math.floor((0.25 + 0.65 * rnd()) * thread.points.length);
        const p = thread.points[i];
        if (!p) continue;
        const turn = (rnd() < 0.5 ? -1 : 1) * (0.5 + 0.9 * rnd()) + Math.atan2(end.x, end.ahead - BOARD);
        const long = 0.5 + 1.5 * rnd() ** 1.5;
        const to = { x: p[0] + Math.sin(turn) * long, ahead: p[2] + Math.cos(turn) * long };
        if (free(to) < 0.05) continue;
        out.push(wander(rnd, { x: p[0], ahead: p[2] }, to, i * EACH, root, 0.0017 + 0.0012 * rnd(), long * 1.3));
      }
    }
  }
  return out.filter((t) => t.points.length > 4);
}

/** The web as flat ribbons: at every point two corners, which the shader sets as far apart as the thread is wide. */
export function ribbons(threads: readonly Thread[]): { readonly at: Float32Array; readonly next: Float32Array; readonly own: Float32Array; readonly index: Uint32Array } {
  const count = threads.reduce((n, t) => n + t.points.length * 2, 0);
  const [at, next, own] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 4)];
  const index: number[] = [];
  let k = 0;
  for (const t of threads) {
    t.points.forEach((p, i) => {
      const [a, b] = [t.points[Math.max(0, i - 1)]!, t.points[Math.min(t.points.length - 1, i + 1)]!];
      const thin = t.half * (1 - 0.65 * (i / (t.points.length - 1)));
      for (const side of [-1, 1]) {
        at.set([p[0], p[1], -p[2]], k * 3);
        next.set([b[0] - a[0], b[1] - a[1], -(b[2] - a[2])], k * 3);
        own.set([side, t.from + i * EACH, thin, t.root], k * 4);
        k++;
      }
      if (i > 0) index.push(k - 4, k - 3, k - 1, k - 4, k - 1, k - 2);
    });
  }
  return { at, next, own, index: Uint32Array.from(index) };
}
