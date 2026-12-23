import { EYE, pointAt, smooth } from './sheet';

/**
 * What a QUAD sets going, as a plan: a flight of cranes round the board, a dry stroke of mist
 * behind them, and a peak left standing where it has passed. Times only; the layers draw it.
 */

/**
 * The way round the board, begun on the right (mirrored for the left): azimuth, elevation,
 * distance. Up across the face of the moon, out over the top of the picture, down before the great
 * mountain: near enough to the middle for a 16:9 screen, with open wings still clear of the board.
 */
const ROUND: readonly (readonly [number, number, number])[] = [
  [46, 1.2, 186],
  [37.5, 5, 126],
  [30.6, 10.8, 86],
  [28.2, 18.8, 61],
  [28, 28, 47],
  [0, 42, 39],
  [-28, 28.5, 47],
  [-28.2, 18.6, 62],
  [-31, 10.4, 92],
  [-37.5, 5.2, 142],
  [-46, 2.4, 210],
];

/** A small far flight along one side, away into the mist: seen by those who look. */
const AWAY: readonly (readonly [number, number, number])[] = [
  [49, 9.4, 150],
  [42, 9.1, 158],
  [35.5, 8.2, 176],
  [30, 6.9, 208],
  [26.4, 5.4, 262],
  [24.2, 4, 340],
  [23, 2.9, 430],
];

export interface Vec {
  x: number;
  y: number;
  z: number;
}

/** A place on a way (0 its start, 1 its end), smooth through its points. */
export function wayAt(kind: 'round' | 'away', side: number, share: number, out: Vec): Vec {
  const way = kind === 'round' ? ROUND : AWAY;
  const n = way.length - 1;
  const t = Math.min(1, Math.max(0, share)) * n;
  const i = Math.min(n - 1, Math.floor(t));
  const f = t - i;
  const at = (c: 0 | 1 | 2): number => {
    const p0 = way[Math.max(0, i - 1)]![c];
    const p1 = way[i]![c];
    const p2 = way[i + 1]![c];
    const p3 = way[Math.min(n, i + 2)]![c];
    return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
  };
  const p = pointAt(at(0) * side, at(1), at(2));
  out.x = p[0];
  out.y = p[1];
  out.z = p[2];
  return out;
}

/**
 * Where each bird keeps in its flight: how many seconds behind the first, how far further out from
 * the board, how much higher (units). They come towards the eye, so it is these that part them: a
 * loose line in which every pair of wings has its own air.
 */
export function stationOf(index: number): { behind: number; out: number; up: number } {
  const wing = index % 2 === 0 ? 1 : 0.3;
  const rank = Math.ceil(index / 2);
  return { behind: index * 0.62 + (index % 3) * 0.07, out: rank * 4.6 * wing + (index % 3) * 0.9, up: ((index * 5) % 4) * 1.7 - 2 };
}

/** Seconds a bird keeps behind the first. A far flight crosses the picture slowly, so it keeps longer distances. */
export const behindOf = (kind: 'round' | 'away', index: number): number => stationOf(index).behind * (kind === 'away' ? 2.3 : 1);

/** A bird's place in a flight at a moment, or null before it has come and after it has gone. `seconds` is the whole way of one bird. */
export function birdAt(kind: 'round' | 'away', side: number, index: number, age: number, seconds: number, size: number, out: Vec): number {
  const s = stationOf(index);
  const share = (age - behindOf(kind, index)) / seconds;
  if (share <= 0 || share >= 1) return 0;
  // Unhurried far away, quicker as it passes close by.
  const eased = share + 0.018 * Math.sin(share * Math.PI * 2);
  wayAt(kind, side, eased, out);
  // Its station: outwards (away from the board's axis) and up.
  const d = Math.hypot(out.x - EYE.x, out.z - EYE.z) || 1;
  const away = Math.sign(out.x || side);
  const spread = size * smooth(0, 14, Math.abs(out.x));
  const rx = -(out.z - EYE.z) / d;
  const rz = (out.x - EYE.x) / d;
  out.x += away * rx * s.out * spread * 0.8;
  out.z += away * rz * s.out * spread * 0.8 + (index % 2 === 0 ? -1 : 1) * rank2(index) * size;
  out.y += s.up * size;
  return smooth(0, 0.07, share) * (1 - smooth(kind === 'round' ? 0.9 : 0.72, 1, share));
}
const rank2 = (i: number): number => ((i * 7) % 5) * 0.8;

// ------------------------------------------------------------------------------- the set piece

export interface PlanOptions {
  /** Seconds one bird takes round the board. */
  readonly flight: number;
  /** Seconds after the first bird that the stroke begins, and that it takes from side to side. */
  readonly strokeAfter: number;
  readonly stroke: number;
  /** Seconds after the first bird that a new peak is begun. */
  readonly peakAfter: number;
  /** A QUAD within this many seconds of one extends it from the other side instead of starting over. */
  readonly cooldown: number;
}

export interface Pass {
  /** When its first bird sets out, when its stroke begins, and from which side (1 the right). */
  start: number;
  stroke: number;
  side: number;
  /** Size of the moment, 0..1. */
  strength: number;
  /** The peak it leaves (1..4), begun or not yet. */
  peak: number;
  begun: boolean;
}

/** Seconds a stroke's mist hangs before it is gone. */
const LINGER = 5;

/** Plans passes: at most two at once, always from alternate sides, and which peak each leaves behind. */
export class SetPiece {
  readonly passes: Pass[] = [0, 1].map(() => ({ start: -1e9, stroke: -1e9, side: 1, strength: 0, peak: 0, begun: true }));
  private side = -1;
  private peak = 0;

  constructor(readonly options: PlanOptions) {}

  /** When a pass has left the stage. */
  over(p: Pass): number {
    return Math.max(p.start + this.options.flight + stationOf(5).behind + 0.3, p.stroke + this.options.stroke + LINGER);
  }

  /** A QUAD: starts a pass, or joins one from the other side a little later. False when two are already under way. */
  quad(now: number, strength: number): boolean {
    const running = this.passes.filter((p) => now < this.over(p));
    if (running.length >= 2) return false;
    const latest = running[0];
    const slot = this.passes.find((p) => now >= this.over(p))!;
    const { flight, strokeAfter, stroke, cooldown } = this.options;
    this.side = -this.side;
    this.peak = (this.peak % 4) + 1;
    // The second flight sets out as the first one goes over the top; there is one brush, so its
    // stroke waits until the first has been drawn and has thinned.
    slot.start = latest && now < latest.start + cooldown ? Math.max(now, latest.start + flight * 0.45) : now;
    slot.stroke = Math.max(slot.start + strokeAfter, latest ? latest.stroke + stroke + LINGER : -1e9);
    slot.side = this.side;
    slot.strength = strength;
    slot.peak = this.peak;
    slot.begun = false;
    return true;
  }

  /** The dry stroke of a pass at a moment: how far across it is (0..1 and a little beyond) and how much of it there is, or null. */
  strokeAt(pass: Pass, now: number): { across: number; body: number } | null {
    const age = now - pass.stroke;
    const { stroke } = this.options;
    if (age <= 0 || age >= stroke + LINGER) return null;
    const t = age / stroke;
    // A brush leans in, runs, and lifts.
    const head = Math.min(1, t);
    const across = head * head * (3 - 2 * head) * 0.6 + head * 0.4;
    return { across, body: smooth(0, 0.12, t) * (1 - smooth(stroke * 0.9, stroke + LINGER, age)) * pass.strength };
  }

  /** The peak a pass is to leave, once its stroke has gone far enough to hide the painting of it. */
  peakDue(pass: Pass, now: number): boolean {
    return !pass.begun && now >= pass.stroke + this.options.peakAfter - this.options.strokeAfter;
  }

  clear(): void {
    for (const p of this.passes) {
      p.start = -1e9;
      p.stroke = -1e9;
      p.begun = true;
    }
    this.peak = 0;
  }
}
