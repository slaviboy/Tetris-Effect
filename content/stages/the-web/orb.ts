import { FRAME, type P2 } from './place';

/**
 * An orb web as its spider builds it: a frame of strong threads, radii from its middle to the frame,
 * and one sticky thread that runs round in turns from the outside to the inside. Pure numbers, in the
 * web's own plane (`place.ts`).
 */

const seeded = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const RADII = 38;
export const TURNS = 35;
/** The free zone round the middle ends here, the sheet of the middle itself there. */
export const INNER = 3.7;
export const SHEET = 2.3;

export interface Orb {
  /** The directions of the radii (radians, against the clock) and where the frame holds them. */
  readonly angles: readonly number[];
  readonly ends: readonly number[];
  /** How far from the middle the sticky thread crosses every radius: `rings[turn][radius]`, the outermost turn first. */
  readonly rings: readonly (readonly number[])[];
}

/** How far it is from the middle to the frame in a direction. */
export function toFrame(angle: number, frame: readonly P2[] = FRAME): number {
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  let far = Infinity;
  for (let i = 0; i < frame.length; i++) {
    const [a, b] = [frame[i]!, frame[(i + 1) % frame.length]!];
    const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = (a[0] * ey - a[1] * ex) / den;
    const s = (a[0] * dy - a[1] * dx) / den;
    if (t > 0 && s >= 0 && s <= 1) far = Math.min(far, t);
  }
  return far;
}

export function orbOf(seed = 72): Orb {
  const rnd = seeded(seed);
  const step = (2 * Math.PI) / RADII;
  const angles = Array.from({ length: RADII }, (_, i) => (i + (rnd() - 0.5) * 0.42) * step);
  const ends = angles.map((a) => toFrame(a));
  // The outermost turns are rounder than the frame: its corners stay empty.
  const outer = ends.map((end, i) => {
    let near = 0;
    for (let k = -2; k <= 2; k++) near += ends[(i + k + RADII) % RADII]!;
    return Math.min(end * 0.95, (near / 5) * 0.91);
  });
  const rings = Array.from({ length: TURNS }, (_, turn) =>
    outer.map((out, i) => {
      const along = (turn + i / RADII) / TURNS;
      // She measures with her leg: evenly, but not like a machine.
      const own = (rnd() - 0.5) * 0.3 * ((out - INNER) / TURNS);
      return out + (INNER - out) * along + own;
    }),
  );
  return { angles, ends, rings };
}

export const at = (orb: Orb, radius: number, far: number): P2 => {
  const a = orb.angles[((radius % RADII) + RADII) % RADII]!;
  return [Math.cos(a) * far, Math.sin(a) * far];
};

/** What a thread is: it decides how strong and how bright it is. */
export const FRAME_THREAD = 0;
export const RADIUS_THREAD = 1;
export const STICKY_THREAD = 2;
export const RIBBON_THREAD = 3;

/** A straight piece of thread. `sagA`, `sagB`: how far its ends hang down when the dew is heaviest. `n`: how far before the web's plane. */
export interface Piece {
  readonly a: P2;
  readonly b: P2;
  readonly sagA: number;
  readonly sagB: number;
  readonly nA: number;
  readonly nB: number;
  readonly wide: number;
  readonly kind: number;
  readonly chance: number;
}
/** A drop of dew: where, how far it hangs down there, how large it gets. */
export interface Bead {
  readonly at: P2;
  readonly sag: number;
  readonly size: number;
  readonly chance: number;
  readonly own: number;
}

/** The threads that tie the frame to what stands round it: from a corner of the frame to a place further out (`u`, `v`, `n`). */
export const TIES: readonly { readonly corner: number; readonly to: readonly [number, number, number] }[] = [
  { corner: 4, to: [-39.6, 7.6, 14.6] },
  { corner: 5, to: [-60, -4, -16] },
  { corner: 5, to: [-40.4, -7.5, 16.2] },
  { corner: 6, to: [-46, -38, -8] },
  { corner: 7, to: [-13, -48, 3] },
  { corner: 8, to: [30, -44, 4] },
  { corner: 0, to: [56, -20, 0] },
  { corner: 1, to: [54, 24, 6] },
  { corner: 2, to: [30, 50, -6] },
  { corner: 3, to: [-14, 52, 2] },
  { corner: 4, to: [-48, 40, -12] },
];

/** Where her white ribbon runs (up in the web's plane, from the middle outwards). */
const RIBBONS = [[2.4, 9.2], [-2.6, -13.4]] as const;
/** How deep a thread hangs through between two radii at its heaviest, for its length. */
const SAG = 0.085;
/** Which turns she has left out or a guest has torn: they are missing between these radii. */
function torn(turn: number, radius: number): boolean {
  if (turn > 7 && turn < 13 && radius >= 25 && radius <= 26) return true;
  if (turn > 19 && turn < 22 && radius === 8) return true;
  return (turn * 7 + radius * 13) % 97 === 0;
}

export function threadsOf(orb: Orb, seed = 5): Piece[] {
  const rnd = seeded(seed);
  const out: Piece[] = [];
  const line = (a: P2, b: P2, pieces: number, kind: number, wide: number, more: { readonly sag?: number; readonly nA?: number; readonly nB?: number; readonly wave?: number } = {}): void => {
    const chance = rnd();
    const [nA, nB, sag, wave] = [more.nA ?? 0, more.nB ?? 0, more.sag ?? 0, more.wave ?? 0];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const across: P2 = [-(b[1] - a[1]) / (long || 1), (b[0] - a[0]) / (long || 1)];
    const place = (t: number): P2 => {
      const off = wave * long * Math.sin(Math.PI * t) * (chance - 0.5);
      return [a[0] + (b[0] - a[0]) * t + across[0] * off, a[1] + (b[1] - a[1]) * t + across[1] * off];
    };
    for (let k = 0; k < pieces; k++) {
      const [t0, t1] = [k / pieces, (k + 1) / pieces];
      out.push({ a: place(t0), b: place(t1), sagA: 4 * t0 * (1 - t0) * sag, sagB: 4 * t1 * (1 - t1) * sag, nA: nA + (nB - nA) * t0, nB: nA + (nB - nA) * t1, wide, kind, chance });
    }
  };
  // The frame: two threads, not quite one; between two corners the radii pull it in.
  FRAME.forEach((a, i) => {
    const b = FRAME[(i + 1) % FRAME.length]!;
    line(a, b, 10, FRAME_THREAD, 0.046);
    line([a[0] * 1.012, a[1] * 1.012], [b[0] * 0.992, b[1] * 0.992], 6, FRAME_THREAD, 0.034);
  });
  for (const tie of TIES) line(FRAME[tie.corner]!, [tie.to[0], tie.to[1]], 12, FRAME_THREAD, 0.05, { nB: tie.to[2], sag: 0.6 });
  orb.angles.forEach((_, i) => line(at(orb, i, 0.35), at(orb, i, orb.ends[i]!), 22, RADIUS_THREAD, 0.024, { wave: 0.012 }));
  orb.rings.forEach((ring, turn) => {
    for (let i = 0; i < RADII; i++) {
      if (torn(turn, i)) continue;
      const [a, b] = [at(orb, i, ring[i]!), at(orb, i + 1, i + 1 < RADII ? ring[i + 1]! : (orb.rings[turn + 1]?.[0] ?? INNER))];
      line(a, b, ring[i]! > 14 ? 4 : 3, STICKY_THREAD, 0.021, { sag: SAG * Math.hypot(b[0] - a[0], b[1] - a[1]) });
    }
  });
  // The middle: a sheet of dry thread, drawn round and round.
  for (let turn = 0; turn < 9; turn++)
    for (let i = 0; i < RADII; i++) {
      const far = (k: number): number => 0.35 + ((SHEET - 0.35) * (turn + k / RADII)) / 9;
      line(at(orb, i, far(i)), at(orb, i + 1, far(i + 1)), 1, RADIUS_THREAD, 0.019);
    }
  // Her white ribbon, a zigzag below the middle and a short one over it: swathes of many fine threads,
  // each turn as wide and as far from the last as it happens to become.
  for (const [from, to] of RIBBONS) {
    const turns: P2[] = [];
    for (let v = 0, k = 0; v < Math.abs(to - from); v += 0.24 + 0.2 * rnd(), k++) {
      const t = v / Math.abs(to - from);
      const wide = (0.62 - 0.3 * t) * (0.62 + 0.5 * rnd()) * Math.min(1, 0.35 + v * 1.2);
      turns.push([(k % 2 === 0 ? -1 : 1) * wide + 0.07 * Math.sin(v * 2.1), from + Math.sign(to - from) * v]);
    }
    for (let strand = 0; strand < 11; strand++) {
      const stray = 0.05 + 0.13 * rnd();
      let last: P2 | null = null;
      for (const [k, [u, v]] of turns.entries()) {
        const next: P2 = [u * (0.72 + 0.4 * rnd()), v + (rnd() - 0.5) * stray * 2];
        if (last && k > 0) line(last, next, 3, RIBBON_THREAD, 0.017, { wave: 0.24, nA: 0.01 * strand, nB: 0.01 * strand });
        last = next;
      }
    }
  }
  return out;
}

/** The drops: along the sticky thread like pearls, a large one, then small ones; fewer and smaller on the dry threads. */
export function beadsOf(orb: Orb, share = 1, seed = 9): Bead[] {
  const rnd = seeded(seed);
  const out: Bead[] = [];
  const string = (a: P2, b: P2, sag: number, apart: number, size: number): void => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const count = Math.max(1, Math.round((long / apart) * share));
    for (let k = 0; k < count; k++) {
      const t = (k + 0.5 + (rnd() - 0.5) * 0.36) / count;
      // Drops draw in what lies beside them: a large one stands between small ones.
      const large = k % 3 === 1 || count < 3;
      const own = large ? 0.86 + 0.34 * rnd() : 0.36 + 0.26 * rnd();
      out.push({ at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], sag: 4 * t * (1 - t) * sag, size: size * own, chance: rnd(), own: rnd() });
    }
  };
  orb.rings.forEach((ring, turn) => {
    for (let i = 0; i < RADII; i++) {
      if (torn(turn, i)) continue;
      const [a, b] = [at(orb, i, ring[i]!), at(orb, i + 1, i + 1 < RADII ? ring[i + 1]! : (orb.rings[turn + 1]?.[0] ?? INNER))];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      string(a, b, SAG * long, 0.31, 0.118);
    }
  });
  orb.angles.forEach((_, i) => string(at(orb, i, SHEET), at(orb, i, orb.ends[i]! * 0.98), 0, 0.95, 0.07));
  FRAME.forEach((a, i) => string(a, FRAME[(i + 1) % FRAME.length]!, 0, 0.62, 0.1));
  return out;
}

/** The place where a foot finds a thread nearest to `p`: on a radius, where the sticky thread crosses it (inside the free zone anywhere on it). */
export function foothold(orb: Orb, p: P2): P2 {
  const far = Math.hypot(p[0], p[1]);
  if (far < 0.4) return p;
  let turn = Math.atan2(p[1], p[0]);
  let best = 0;
  let off = Infinity;
  orb.angles.forEach((a, i) => {
    let d = Math.abs(a - turn) % (2 * Math.PI);
    if (d > Math.PI) d = 2 * Math.PI - d;
    if (d < off) [off, best] = [d, i];
  });
  turn = orb.angles[best]!;
  let r = Math.min(far, orb.ends[best]!);
  if (far > INNER) r = orb.rings.reduce((near, ring) => (Math.abs(ring[best]! - far) < Math.abs(near - far) ? ring[best]! : near), INNER);
  return [Math.cos(turn) * r, Math.sin(turn) * r];
}
