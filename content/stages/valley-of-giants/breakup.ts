/**
 * What a QUAD does to the comet: when each thing happens and where in the sky. Pure numbers.
 *
 * Pieces come away from its head and fall, thin and bright, and others, which broke off before
 * anybody saw it, come down on the far side of the board, so that they fall far off on both sides of
 * the valley; where they went down behind the mountains the horizon slowly lights up and fades;
 * and, because a shock through the ground takes its time, seconds after that a low wave comes in
 * over the plain through mist and ferns. No step of it is sudden, and all of it happens beside the
 * board.
 */

export interface Piece {
  /** When it comes into view and how long it falls (s, from the QUAD). */
  readonly at: number;
  readonly seconds: number;
  /** View angles (degrees) where it comes into view and where it goes out behind the mountains. */
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  /** Its size, 0..1: brightness and how much of a trail it leaves. */
  readonly size: number;
  /** -1 left of the board, 1 right of it. */
  readonly side: -1 | 1;
}

export interface Glow {
  readonly side: -1 | 1;
  /** Bearing of the light (degrees), when it starts to rise, how long it rises and how long it fades (s). */
  readonly azimuth: number;
  readonly at: number;
  readonly rise: number;
  readonly fall: number;
  readonly strength: number;
}

export interface BreakUp {
  readonly pieces: readonly Piece[];
  readonly glows: readonly Glow[];
  /** The wave through the ground: when it leaves the horizon and when it reaches the player's feet. */
  readonly wave: { readonly at: number; readonly arrives: number; readonly strength: number };
  /** Seconds until the last of it is over. */
  readonly end: number;
}

export interface BreakUpTiming {
  /** The first piece comes into view this long after the clear, the next ones this far apart, each falls this long (s). */
  readonly first: number;
  readonly gap: readonly [number, number];
  readonly fall: readonly [number, number];
  /** The horizon starts to light up this long after the first piece on that side is down; it rises and fades this long. */
  readonly glowAfter: number;
  readonly glowRise: number;
  readonly glowFall: number;
  /** The wave leaves this long after the first light on the horizon, and takes this long to come in. */
  readonly waveAfter: number;
  readonly waveTravel: number;
  /** How long a trail stays to be blown apart (s). */
  readonly trail: number;
}

export const BREAK_UP: BreakUpTiming = { first: 0.8, gap: [0.3, 0.6], fall: [1.9, 2.7], glowAfter: 0.7, glowRise: 1.5, glowFall: 3.6, waveAfter: 0.9, waveTravel: 3.6, trail: 5.5 };

export interface BreakUpBounds {
  /** Bearings the pieces keep to, either side of the board (degrees), and the heights they fall between. */
  readonly azimuth: readonly [number, number];
  readonly top: readonly [number, number];
  readonly bottom: readonly [number, number];
  /** Where the comet's head stands (bearing and height, degrees): on its side of the board the pieces come from there. */
  readonly head?: readonly [number, number];
}

export const FALL_BOUNDS: BreakUpBounds = { azimuth: [21.5, 39], top: [17, 25], bottom: [2.6, 4.6] };

const between = (r: readonly [number, number], t: number): number => r[0] + (r[1] - r[0]) * t;

/**
 * Plans one break-up of `count` pieces. They come down on both sides in turn, leaning away from
 * the board as they fall, as the pieces of one body do when they come from one point high above;
 * on the comet's own side that point is its head.
 * `strength` (0..1) is the light of it and the push of the wave, `slow` stretches all its times.
 */
export function planBreakUp(count: number, strength: number, rand: () => number, timing: BreakUpTiming = BREAK_UP, bounds: BreakUpBounds = FALL_BOUNDS, slow = 1): BreakUp {
  const n = Math.max(0, Math.min(6, Math.round(count)));
  const pieces: Piece[] = [];
  let at = timing.first;
  let side: -1 | 1 = rand() < 0.5 ? -1 : 1;
  const inner = bounds.azimuth[0];
  const outer = bounds.azimuth[1];
  for (let i = 0; i < n; i++) {
    // Each side is divided among its pieces, so that two never fall down the same line.
    const row = Math.floor(i / 2);
    const rows = Math.ceil(n / 2);
    const line = (row + 0.15 + 0.6 * rand()) / rows;
    const lean = 3.5 + 5 * rand();
    const head = bounds.head && Math.sign(bounds.head[0]) === side ? bounds.head : null;
    const start = head ? Math.abs(head[0]) + 0.5 : inner + line * (outer - inner - 6);
    const end = head ? start + 1.5 + line * Math.max(3, outer - start - 1.5) : Math.min(outer, start + lean);
    pieces.push({
      at: at * slow,
      seconds: between(timing.fall, rand()) * slow,
      from: [side * start, head ? head[1] - 0.4 : between(bounds.top, rand())],
      to: [side * end, between(bounds.bottom, rand())],
      size: i === 0 ? 1 : 0.45 + 0.5 * rand(),
      side,
    });
    at += between(timing.gap, rand());
    side = side === 1 ? -1 : 1;
  }
  const glows: Glow[] = [];
  for (const s of [-1, 1] as const) {
    const own = pieces.filter((p) => p.side === s);
    if (own.length === 0) continue;
    const down = Math.min(...own.map((p) => p.at + p.seconds));
    const weight = own.reduce((sum, p) => sum + p.size, 0);
    const azimuth = own.reduce((sum, p) => sum + p.to[0] * p.size, 0) / weight;
    glows.push({ side: s, azimuth, at: down + timing.glowAfter * slow, rise: timing.glowRise * slow, fall: timing.glowFall * slow, strength: strength * Math.min(1, 0.55 + 0.25 * weight) });
  }
  const light = glows.length ? Math.min(...glows.map((g) => g.at)) : 0;
  const waveAt = light + timing.waveAfter * slow;
  const wave = { at: waveAt, arrives: waveAt + timing.waveTravel * slow, strength: n > 0 ? strength : 0 };
  const end = Math.max(0, wave.arrives + 1.5, ...pieces.map((p) => p.at + p.seconds + timing.trail), ...glows.map((g) => g.at + g.rise + g.fall));
  return { pieces, glows, wave, end };
}

/** Light of a glow `age` seconds after it began: it swells, and fades more slowly than it came. */
export function glowLight(age: number, rise: number, fall: number): number {
  if (age <= 0 || age >= rise + fall) return 0;
  const x = age < rise ? age / rise : 1 - (age - rise) / fall;
  return x * x * (3 - 2 * x);
}

/**
 * How far a falling piece has come (0..1) at share `u` of its fall: fast at first, braked by the
 * thickening air. Mirrored in `fragments.ts`, as is its inverse (when it passed a given point).
 */
export const FALL_POWER = 1.35;
export const fallen = (u: number): number => 1 - Math.pow(1 - Math.min(1, Math.max(0, u)), FALL_POWER);
export const fallTime = (share: number): number => 1 - Math.pow(1 - Math.min(1, Math.max(0, share)), 1 / FALL_POWER);
