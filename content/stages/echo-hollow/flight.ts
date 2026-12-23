/**
 * How the bats fly: the lanes of the great stream and the hunting flights of single ones. Pure
 * TypeScript; the shader (bats.ts) follows the same lanes from the same points.
 *
 * The stream leaves the left gallery and parts at its mouth. One half goes by on the left of the
 * board, low over the lake, or higher up between the two posts and across the face of the great
 * column; the other crosses far behind the board, under the roof, and does the same on the right.
 * A few take the long way round behind the columns. Near the player no lane comes within twenty
 * degrees of the board.
 */
import { EYE } from './field';

export interface P3 {
  x: number;
  y: number;
  z: number;
}

type Point = readonly [number, number, number];

/** From deep in the gallery to its mouth: the same for every lane. */
const OUT: readonly Point[] = [[-122, 0, -264], [-101, 1, -214], [-83, 3, -170], [-68, 4.5, -134]];

/**
 * The lanes after that, all through open air: under the hems of the draperies, and round every
 * column. The gallery runs along the line of sight, so they part at once: a stream that came
 * straight on would stay one spot of the picture, however far it flew.
 */
const WAYS: readonly { readonly share: number; readonly via: readonly Point[] }[] = [
  // Left, round the right post and down over the lake, between the great column and the board.
  { share: 0.24, via: [[-50, 5, -120], [-31, 1.5, -101], [-25, -2.5, -77], [-29, -4, -50], [-24, -3.5, -24], [-22.5, -1, 4], [-32, 8, 46]] },
  // Left, between the posts, higher, and across the face of the great column.
  { share: 0.22, via: [[-55, 9, -104], [-42, 10, -76], [-29, 8, -48], [-24.5, 6, -24], [-28, 5.5, -4], [-37, 8, 18], [-48, 11, 48]] },
  // Behind the right post and across under the roof, then down over the lake between the board and the twins.
  { share: 0.24, via: [[-47, 8.5, -121], [-20, 13, -112], [13, 14, -102], [37, 9, -80], [33, 1.5, -50], [24.5, 0, -22], [23.5, 4, 4], [29, 9, 28], [37, 12, 54]] },
  // The same way, and across the face of the twins.
  { share: 0.2, via: [[-44, 10.5, -121], [-16, 16, -114], [18, 16, -106], [39, 13, -84], [36, 8.5, -58], [30, 6.5, -30], [31, 7, -8], [38, 9, 14], [50, 12, 46]] },
  // The long ways round: behind the great column, and outside the twins.
  { share: 0.04, via: [[-77, 7, -108], [-70, 6, -80], [-57, 6, -50], [-46, 4, -18], [-42, 6, 14], [-41, 9, 50]] },
  { share: 0.06, via: [[-43, 11, -121], [-14, 16.5, -114], [21, 16.5, -107], [52, 11, -84], [65, 7, -60], [57, 5, -35], [48, 4, -12], [44, 6, 14], [46, 9, 48]] },
];

export const LANES = WAYS.length;

/** The lane bat number `b` flies in: shared out so that any few bats that follow each other are spread over all of them. */
export function laneOf(b: number): number {
  const s = (b * 0.61803398875 + 0.1) % 1;
  let sum = 0;
  for (let lane = 0; lane < LANES; lane++) {
    sum += WAYS[lane]!.share;
    if (s < sum) return lane;
  }
  return 0;
}

/** Points a lane is kept in: the first and last only give the curve its ends. */
export const LANE_POINTS = 14;

/** A smooth curve through four points, between the middle two (Catmull-Rom). */
export function curve(a: number, b: number, c: number, d: number, t: number): number {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

function along(points: readonly Point[], s: number, out: P3): P3 {
  const last = points.length - 1;
  const i = Math.max(0, Math.min(last - 1, Math.floor(s)));
  const t = s - i;
  const at = (n: number): Point => points[Math.max(0, Math.min(last, n))]!;
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  out.x = curve(a[0], b[0], c[0], d[0], t);
  out.y = curve(a[1], b[1], c[1], d[1], t);
  out.z = curve(a[2], b[2], c[2], d[2], t);
  return out;
}

/** A way through points, as `count` points the same distance apart along it, so that a steady clock is a steady speed. */
function even(points: readonly Point[], count: number): { points: P3[]; length: number } {
  const fine: P3[] = [];
  const n = (points.length - 1) * 24;
  for (let i = 0; i <= n; i++) fine.push(along(points, i / 24, { x: 0, y: 0, z: 0 }));
  const far = [0];
  for (let i = 1; i < fine.length; i++) far.push(far[i - 1]! + Math.hypot(fine[i]!.x - fine[i - 1]!.x, fine[i]!.y - fine[i - 1]!.y, fine[i]!.z - fine[i - 1]!.z));
  const length = far[far.length - 1]!;
  const out: P3[] = [];
  for (let k = 0, i = 0; k < count; k++) {
    const want = (length * k) / (count - 1);
    while (i < fine.length - 2 && far[i + 1]! < want) i++;
    const t = Math.max(0, Math.min(1, (want - far[i]!) / Math.max(1e-6, far[i + 1]! - far[i]!)));
    const p = fine[i]!;
    const q = fine[i + 1]!;
    out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t });
  }
  return { points: out, length };
}

/** The mouth of the gallery, where the light must arrive before the stream comes out. */
export const MOUTH: P3 = { x: -68, y: 4.5, z: -134 };

export interface Lane {
  /** `LANE_POINTS` of them. */
  readonly points: readonly P3[];
  /** World units flown from the first moment to the last. */
  readonly length: number;
  /** World units flown when the mouth of the gallery is reached. */
  readonly mouth: number;
}

export const STREAM: readonly Lane[] = WAYS.map((way) => {
  const all = even([...OUT, ...way.via], LANE_POINTS);
  // The curve is drawn between the second point and the last but one.
  const length = (all.length * (LANE_POINTS - 3)) / (LANE_POINTS - 1);
  const at: P3 = { x: 0, y: 0, z: 0 };
  let mouth = 0;
  let nearest = Number.POSITIVE_INFINITY;
  for (let i = 0; i <= 200; i++) {
    laneAt(all.points, i / 200, at);
    const away = Math.hypot(at.x - MOUTH.x, at.y - MOUTH.y, at.z - MOUTH.z);
    if (away < nearest) {
      nearest = away;
      mouth = (length * i) / 200;
    }
  }
  return { points: all.points, length, mouth };
});

/** Where a bat of lane `lane` is after a share `u` (0..1) of its flight, before its own place in the stream. */
export const streamAt = (lane: number, u: number, out: P3): P3 => laneAt(STREAM[lane]!.points, u, out);

/** A share `u` of the way between the second and the last but one of a lane's points. */
function laneAt(p: readonly P3[], u: number, out: P3): P3 {
  const s = Math.max(0, Math.min(1, u)) * (LANE_POINTS - 3);
  const i = Math.min(LANE_POINTS - 4, Math.floor(s));
  const t = s - i;
  const [a, b, c, d] = [p[i]!, p[i + 1]!, p[i + 2]!, p[i + 3]!];
  out.x = curve(a.x, b.x, c.x, d.x, t);
  out.y = curve(a.y, b.y, c.y, d.y, t);
  out.z = curve(a.z, b.z, c.z, d.z, t);
  return out;
}

/**
 * When the stream flies. A second call while it is out does not start it again from the gallery in
 * mid-flight: it follows on, as a second wave, when the first bats have gone by.
 */
export class StreamClock {
  /** Seconds since the running wave was called; negative while it waits; idle when it is over. */
  age = Number.POSITIVE_INFINITY;
  strength = 0;
  private next = 0;

  /** `lasts`: seconds from the first bat to the last. */
  constructor(readonly lasts: number) {}

  call(delay: number, strength: number): void {
    if (this.age < this.lasts) {
      this.next = Math.max(this.next, strength);
      return;
    }
    this.age = -Math.max(0, delay);
    this.strength = strength;
  }

  get flying(): boolean {
    return this.age >= 0 && this.age < this.lasts;
  }

  update(dt: number): void {
    if (this.age >= this.lasts) return;
    this.age += dt;
    if (this.age < this.lasts || this.next <= 0) return;
    this.age = 0;
    this.strength = this.next;
    this.next = 0;
  }
}

/** One bat on its own: a way across the cave. */
export interface Hunt {
  readonly points: readonly P3[];
  readonly length: number;
}

/** Room a single bat keeps from the rock (world units), and how many ways it weighs up at most. */
const ROOM = 2.4;
const TRIES = 14;

function someWay(rand: () => number): Hunt {
  const r = (a: number, b: number): number => a + (b - a) * rand();
  const side = rand() < 0.5 ? -1 : 1;
  const way: Point[] =
    rand() < 0.55
      ? [
          // Across, in front of the four posts and under the stalactites.
          [side * r(94, 106), r(1, 8), r(-102, -84)],
          [side * r(60, 72), r(2, 9), r(-88, -76)],
          [side * r(24, 36), r(3, 11), r(-90, -74)],
          [-side * r(18, 30), r(3, 11), r(-92, -74)],
          [-side * r(56, 70), r(2, 9), r(-88, -74)],
          [-side * r(94, 106), r(1, 8), r(-102, -84)],
        ]
      : [
          // In on one side, round over the lake, and out again.
          [side * r(92, 102), r(1, 9), r(-106, -86)],
          [side * r(58, 68), r(3, 11), r(-76, -62)],
          [side * r(33, 39), r(2, 9), r(-60, -46)],
          [side * r(35, 44), r(4, 11), r(-80, -68)],
          [side * r(72, 84), r(4, 11), r(-98, -88)],
          [side * r(92, 102), r(2, 9), r(-120, -104)],
        ];
  const all = even(way, 24);
  return { points: all.points, length: all.length };
}

/** The least room along a way, by how far the rock is from each of its points and halfway to the next. */
export function roomAlong(way: Hunt, air: (x: number, y: number, z: number) => number): number {
  const at: P3 = { x: 0, y: 0, z: 0 };
  let least = Number.POSITIVE_INFINITY;
  const n = 2 * (way.points.length - 1);
  for (let i = 0; i <= n; i++) {
    huntAt(way, i / n, at);
    least = Math.min(least, air(at.x, at.y, at.z));
  }
  return least;
}

/**
 * A single bat's way: from one side to the other far behind the board, or a loop on one side. Both
 * stay over the water and, nearer than the far half of the cave, well to the side. It hears the
 * rock before it: of the ways it might take it flies the first that keeps clear of everything
 * (`air`, the distance to the rock), or else the clearest.
 */
export function huntingWay(rand: () => number, air: (x: number, y: number, z: number) => number): Hunt {
  let best = someWay(rand);
  let room = roomAlong(best, air);
  for (let i = 1; i < TRIES && room < ROOM; i++) {
    const other = someWay(rand);
    const its = roomAlong(other, air);
    if (its > room) {
      best = other;
      room = its;
    }
  }
  return best;
}

/** A place on a single bat's way, `s` (0..1) along it. */
export function huntAt(way: Hunt, s: number, out: P3): P3 {
  const n = way.points.length - 1;
  const f = Math.max(0, Math.min(1, s)) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const t = f - i;
  const p = way.points;
  const a = p[Math.max(0, i - 1)]!;
  const b = p[i]!;
  const c = p[i + 1]!;
  const d = p[Math.min(n, i + 2)]!;
  out.x = curve(a.x, b.x, c.x, d.x, t);
  out.y = curve(a.y, b.y, c.y, d.y, t);
  out.z = curve(a.z, b.z, c.z, d.z, t);
  return out;
}

/** The tangent to the side at which a place is seen, and its depth. */
export const seen = (p: Readonly<P3>): { across: number; depth: number } => ({ across: (p.x - EYE.x) / Math.max(1e-3, EYE.z - p.z), depth: EYE.z - p.z });
