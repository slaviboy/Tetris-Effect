import { ground, heap } from './dunes.ts';

/**
 * Where the visitors go, in metres of the place: the jackal's ways over the sand, with the spot where it halts, and
 * the falcon's round. Nothing here draws; `visitors.ts` puts the animals there.
 */

type Two = readonly [x: number, z: number];

/** A curve through points on the sand, walked by the metre. */
export class Way {
  readonly long: number;
  private readonly spots: Float32Array;
  private static readonly STEPS = 400;

  constructor(points: readonly Two[]) {
    const [n, fine] = [points.length - 1, Way.STEPS * 4];
    const at = (t: number): Two => {
      const s = Math.min(n - 1e-6, Math.max(0, t * n));
      const i = Math.floor(s);
      const u = s - i;
      const [a, b, c, d] = [points[Math.max(0, i - 1)]!, points[i]!, points[i + 1]!, points[Math.min(n, i + 2)]!];
      const bend = (k: 0 | 1): number => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u);
      return [bend(0), bend(1)];
    };
    const [raw, far] = [[] as Two[], [0]];
    for (let i = 0; i <= fine; i++) {
      raw.push(at(i / fine));
      if (i > 0) far.push(far[i - 1]! + Math.hypot(raw[i]![0] - raw[i - 1]![0], raw[i]![1] - raw[i - 1]![1]));
    }
    this.long = far[fine]!;
    // The same curve in steps that are all as long.
    this.spots = new Float32Array((Way.STEPS + 1) * 2);
    for (let i = 0, k = 0; i <= Way.STEPS; i++) {
      const want = (i / Way.STEPS) * this.long;
      while (k < fine - 1 && far[k + 1]! < want) k++;
      const u = Math.min(1, Math.max(0, (want - far[k]!) / Math.max(1e-6, far[k + 1]! - far[k]!)));
      this.spots.set([raw[k]![0] + (raw[k + 1]![0] - raw[k]![0]) * u, raw[k]![1] + (raw[k + 1]![1] - raw[k]![1]) * u], i * 2);
    }
  }

  /** Where one is after so many metres. */
  at(metres: number): Two {
    const s = Math.min(Way.STEPS - 1e-6, Math.max(0, (metres / this.long) * Way.STEPS));
    const [i, u] = [Math.floor(s), s % 1];
    const [a, b] = [i * 2, i * 2 + 2];
    return [this.spots[a]! + (this.spots[b]! - this.spots[a]!) * u, this.spots[a + 1]! + (this.spots[b + 1]! - this.spots[a + 1]!) * u];
  }

  /** Which way one goes there (one long). */
  ahead(metres: number): Two {
    const [a, b] = [this.at(metres - 0.35), this.at(metres + 0.35)];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
  }

  /** After how many metres one comes nearest to a place. */
  nearest(p: Two): number {
    let [best, off] = [0, Infinity];
    for (let i = 0; i <= Way.STEPS; i++) {
      const d = Math.hypot(this.spots[i * 2]! - p[0], this.spots[i * 2 + 1]! - p[1]);
      if (d < off) [best, off] = [i, d];
    }
    return (best / Way.STEPS) * this.long;
  }
}

export interface Walk {
  readonly way: Way;
  /** Metres after which it halts to look about. */
  readonly halt: number;
}
const walk = (points: readonly Two[], halt: Two): Walk => {
  const way = new Way(points);
  return { way, halt: way.nearest(halt) };
};
/** Up over the back of the dune, along its crest before the king, and down out of the picture; or over the plain before the pyramid, and away behind the king: nobody sees it come or go, not even on a wide screen. */
export const WALKS: readonly Walk[] = [
  walk([[-56, -46], [-41, -43.5], [-28.5, -37.5], [-20.8, -31.6], [-15.9, -26.6], [-13.4, -22.2], [-13.2, -17.8], [-15.6, -13.6], [-22, -9.4]], [-13.5, -21.8]),
  walk([[42, -34], [31, -29.5], [22, -26.4], [14.6, -25.6], [6, -28.5], [-1.5, -35], [-8.5, -44], [-16.5, -51.5], [-26.6, -54.5]], [14.8, -25.6]),
];

/** How high the sand lies at a place while so much of the night's lies on it. */
export const sandAt = (x: number, z: number, heaped: number): number => ground(x, z) + (heaped > 0 ? heaped * heap(x, z) : 0);

/** How fast a jackal goes in its trot and its walk (metres a second at its true size), and how hard it brakes. */
export const PACES = { trot: 2.4, walk: 1, brakes: 1.5 } as const;

/** One visit of the jackal: it comes, halts, looks about, and goes. */
export class Visit {
  /** Metres it has gone; -1: it is not there. */
  gone = -1;
  speed = 0;
  /** Seconds it will still stand. */
  stays = 0;
  halted = false;
  /** Seconds since it began to howl. */
  howls = 1e4;
  walk: Walk = WALKS[0]!;

  private readonly size: number;
  constructor(size: number) {
    this.size = size;
  }

  get here(): boolean {
    return this.gone >= 0;
  }
  get stands(): boolean {
    return this.here && this.halted && this.stays > 0;
  }

  /** Sends it on its way, if it is not on one. */
  come(walk: Walk, stays: number): boolean {
    if (this.here) return false;
    this.walk = walk;
    this.gone = 0;
    this.speed = PACES.trot * this.size * 0.8;
    this.stays = stays;
    this.halted = false;
    this.howls = 1e4;
    return true;
  }

  /** It howls, if it stands there: it takes so many seconds. */
  howl(takes: number): boolean {
    if (!this.stands || this.howls < takes) return false;
    this.howls = 0;
    this.stays = Math.max(this.stays, takes + 0.8);
    return true;
  }

  step(dt: number): void {
    if (!this.here) return;
    this.howls += dt;
    const trot = PACES.trot * this.size * 0.8;
    let goal = trot;
    if (!this.halted) {
      const left = this.walk.halt - this.gone;
      goal = Math.min(trot, Math.sqrt(2 * PACES.brakes * Math.max(0, left)));
      // The last hand's breadth it only leans into its stand.
      if (left < 0.06) this.halted = true;
    } else if (this.stays > 0) {
      this.stays -= dt;
      goal = 0;
    }
    this.speed += Math.max(-4 * dt, Math.min(PACES.brakes * dt, goal - this.speed));
    if (!this.halted && this.speed < 0.12) this.speed = 0.12;
    this.gone += Math.max(0, this.speed) * dt;
    if (this.gone >= this.walk.way.long) this.gone = -1;
  }

  /** How much of its trot, of its walk and of its standing is seen at this speed; together 1. */
  shares(): readonly [trot: number, walk: number, stand: number] {
    const smooth = (a: number, b: number, x: number): number => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const v = this.speed / this.size;
    const trots = smooth(1.05, 1.65, v);
    const walks = (1 - trots) * smooth(0.04, 0.4, v);
    return [trots, walks, 1 - trots - walks];
  }
}

// ---------------------------------------------------------------- the falcon

/** Where the falcon is at a time: metres, how much it beats its wings (0 it glides .. 1), how far it leans over, how far its body stands up. */
export interface Flown {
  readonly at: readonly [number, number, number];
  readonly ahead: readonly [number, number, number];
  readonly beats: number;
  readonly banks: number;
  readonly up: number;
}
/** Its round: when it is where (seconds; metres). It comes from the right, stands in the air on the wind before the pyramid as falcons do, stoops low over the sand, and leaves. */
export const ROUND: readonly (readonly [time: number, x: number, y: number, z: number])[] = [
  [0, 58, 19.5, -49],
  [2, 39, 15.2, -42.5],
  [4, 22.5, 11.2, -30.5],
  [5.9, 12.2, 8.2, -22.6],
  [7.4, 7.9, 6.7, -18.9],
  [8.6, 7.1, 6.6, -18.3],
  [10.2, 6.9, 6.75, -18.2],
  [11.8, 7.1, 6.7, -18.1],
  [13, 7.8, 6.4, -17.8],
  [13.9, 11.2, 3.4, -15.6],
  [14.6, 16.4, 2.4, -13.6],
  [15.4, 22.6, 3.8, -13.2],
  [16.4, 31, 7, -15],
];
export const ROUND_LONG = ROUND[ROUND.length - 1]![0];

function flownAt(t: number): readonly [number, number, number] {
  let i = 0;
  while (i < ROUND.length - 2 && t > ROUND[i + 1]![0]) i++;
  const [b, c] = [ROUND[i]!, ROUND[i + 1]!];
  const [a, d] = [ROUND[Math.max(0, i - 1)]!, ROUND[Math.min(ROUND.length - 1, i + 2)]!];
  const long = c[0] - b[0];
  const u = Math.min(1, Math.max(0, (t - b[0]) / long));
  // As fast at each point as from the one before it to the one after it (Hermite).
  const way = (k: 1 | 2 | 3): number => {
    const [m, n] = [((c[k] - a[k]) / Math.max(1e-6, c[0] - a[0])) * long, ((d[k] - b[k]) / Math.max(1e-6, d[0] - b[0])) * long];
    const [u2, u3] = [u * u, u * u * u];
    return (2 * u3 - 3 * u2 + 1) * b[k] + (u3 - 2 * u2 + u) * m + (-2 * u3 + 3 * u2) * c[k] + (u3 - u2) * n;
  };
  return [way(1), way(2), way(3)];
}

/** `wind`: where it blows to; the falcon stands against it. */
export function falconAt(t: number, wind: Two): Flown {
  const [p, q, r] = [flownAt(t - 0.12), flownAt(t), flownAt(t + 0.12)];
  const v = [(r[0] - p[0]) / 0.24, (r[1] - p[1]) / 0.24, (r[2] - p[2]) / 0.24] as const;
  const speed = Math.hypot(v[0], v[2]);
  // Slower than this it hangs on the wind, and looks against it.
  const hangs = 1 - Math.min(1, Math.max(0, (speed - 1) / 3.2));
  const flies = [v[0] / Math.max(0.01, speed), v[1] / Math.max(0.5, Math.hypot(speed, v[1])), v[2] / Math.max(0.01, speed)] as const;
  const to = [flies[0] * (1 - hangs) - wind[0] * hangs, flies[1] * (1 - hangs), flies[2] * (1 - hangs) - wind[1] * hangs] as const;
  const long = Math.max(1e-3, Math.hypot(...to));
  const [before, after] = [flownAt(t - 0.4), flownAt(t + 0.4)];
  const [ax, az] = [after[0] - 2 * q[0] + before[0], after[2] - 2 * q[2] + before[2]];
  // It leans into the curve it flies.
  const turns = ((flies[0] * az - flies[2] * ax) / 0.16) * (1 - hangs);
  // It beats its wings while it hangs and while it climbs, and glides in between.
  const rows = 0.5 + 0.5 * Math.sin(t * 2.1 + 0.6);
  const beats = Math.max(hangs, (v[1] > 0.6 ? 0.9 : 0) + (rows > 0.62 && v[1] > -1.5 ? 0.8 : 0));
  return { at: q, ahead: [to[0] / long, to[1] / long, to[2] / long], beats: Math.min(1, beats), banks: Math.max(-1.05, Math.min(1.05, turns / 11)), up: hangs * 0.5 };
}
