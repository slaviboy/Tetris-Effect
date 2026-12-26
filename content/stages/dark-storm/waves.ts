import { AHEAD, EYE, SPEED, WIND_TO } from './place';

/**
 * The sea of the storm in numbers: which waves run over it, and where its surface is at a place and a
 * moment. The same sums move the water in the shader (`sea.ts`) and the ship on it (`sailing.ts`).
 *
 * Every wave carries the water round in circles, as deep water goes, and so its crests are sharper
 * than its troughs. Where several crests meet, the water is pushed together until it cannot stand any
 * more: there it breaks. Metres and seconds; heights are from the calm water.
 */

export const GRAVITY = 9.81;

export interface Wave {
  /** Radians a metre to the right and towards the viewer. */
  readonly kx: number;
  readonly kz: number;
  /** Radians a second. */
  readonly w: number;
  /** Metres from the calm water to its crest. */
  readonly a: number;
  /** Where it is in its circle at the beginning (radians). */
  readonly phase: number;
}

const seeded = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const RAD = Math.PI / 180;

/** How the energy of a storm's sea lies over its waves (Hasselmann's spectrum), by radians a second, with its peak at `peak`. */
export function energyAt(w: number, peak: number): number {
  const wide = w < peak ? 0.07 : 0.09;
  const sharp = Math.exp(-((w - peak) ** 2) / (2 * (wide * peak) ** 2));
  return w ** -5 * Math.exp(-1.25 * (peak / w) ** 4) * 3.3 ** sharp;
}

/** The great waves of the storm: seconds from crest to crest of the strongest, and how high they are from trough to crest (the mean of the highest third). */
export const STORM = { period: 8, high: 8.2, waves: 18 } as const;

/** The great waves: each stands for a band of the spectrum, the longer ones keep to the wind, the shorter ones run more to its sides. */
export function greatWaves(many: number = STORM.waves, seed = 11): Wave[] {
  const rnd = seeded(seed);
  const peak = (2 * Math.PI) / STORM.period;
  const [from, to] = [peak * 0.78, peak * 2.35];
  const raw = Array.from({ length: many }, (_, i) => {
    const low = from * (to / from) ** (i / many);
    const high = from * (to / from) ** ((i + 1) / many);
    const w = low + (high - low) * (0.2 + 0.6 * rnd());
    const k = (w * w) / GRAVITY;
    // One to the left of the wind, the next to its right: so that crests cross and rise to peaks.
    const side = (i % 2 === 0 ? 1 : -1) * (0.15 + 0.85 * rnd());
    const off = side * (17 + 26 * ((w - from) / (to - from)));
    const way = (WIND_TO + off) * RAD;
    return { kx: Math.cos(way) * k, kz: Math.sin(way) * k, w, a: Math.sqrt(2 * energyAt(w, peak) * (high - low)), phase: rnd() * 2 * Math.PI };
  });
  // Four times the root of the mean square is the height of such a sea.
  const now = 4 * Math.sqrt(raw.reduce((sum, wave) => sum + wave.a ** 2 / 2, 0));
  return raw.map((wave) => ({ ...wave, a: (wave.a * STORM.high) / now }));
}

/** The same waves as somebody meets them who sails with the ship: those that run her way come more slowly, for they have to overtake her. */
export const met = (waves: readonly Wave[]): Wave[] => waves.map((w) => ({ ...w, w: w.w - (w.kx * AHEAD.x + w.kz * AHEAD.z) * SPEED }));

/** A square of water that fits its neighbours on all sides, with many small waves on it: metres along its side, how many waves, their lengths, and how steep they are all together. */
export interface Patch {
  readonly side: number;
  readonly waves: number;
  readonly long: number;
  readonly short: number;
  /** Root of the mean square of its slopes. */
  readonly steep: number;
  /** How far the waves run off the wind (degrees). */
  readonly off: number;
  readonly seed: number;
}
/** What runs on the great waves: seas of a few metres, and the ripples the gusts tear up. */
export const CHOP: Patch = { side: 61, waves: 56, long: 27, short: 2.6, steep: 0.135, off: 62, seed: 5 };
export const RIPPLES: Patch = { side: 9.7, waves: 72, long: 2.9, short: 0.13, steep: 0.17, off: 80, seed: 23 };

/** The waves of a patch. Their crests fit into its side a whole number of times, so that it can be laid beside itself. */
export function patchWaves(p: Patch): Wave[] {
  const rnd = seeded(p.seed);
  const taken = new Set<string>();
  const out: Wave[] = [];
  const unit = (2 * Math.PI) / p.side;
  for (let i = 0; out.length < p.waves && i < p.waves * 40; i++) {
    // Spread evenly over the lengths from the longest to the shortest: every size is as steep as the others.
    const t = (out.length + rnd()) / p.waves;
    const long = p.long * (p.short / p.long) ** t;
    // The two of them add up to a hump round the wind: most run with it, a few across.
    const way = (WIND_TO + (rnd() + rnd() - 1) * p.off) * RAD;
    const n = p.side / long;
    const [nx, nz] = [Math.round(Math.cos(way) * n), Math.round(Math.sin(way) * n)];
    if ((nx === 0 && nz === 0) || taken.has(`${nx},${nz}`)) continue;
    taken.add(`${nx},${nz}`);
    const [kx, kz] = [nx * unit, nz * unit];
    const k = Math.hypot(kx, kz);
    // Ripples shorter than a hand are drawn by the water's skin and run faster than deep water lets them.
    const w = Math.sqrt(GRAVITY * k + 7.4e-5 * k ** 3);
    out.push({ kx, kz, w, a: 1 / k, phase: rnd() * 2 * Math.PI });
  }
  const now = Math.sqrt(out.reduce((sum, wave) => sum + (wave.a * Math.hypot(wave.kx, wave.kz)) ** 2 / 2, 0));
  return out.map((wave) => ({ ...wave, a: (wave.a * p.steep) / now }));
}

/** How much of the great waves is left so many metres from the eye: close by they stay under the board. */
export const CALM = { least: 0.26, from: 27, to: 78, lower: 4 } as const;
const calmAt = (far: number): number => {
  const t = Math.min(1, Math.max(0, (far - CALM.from) / (CALM.to - CALM.from)));
  return 1 - t * t * (3 - 2 * t);
};
export const shareAt = (far: number): number => 1 - (1 - CALM.least) * calmAt(far);
/** Metres the water lies lower so many metres from the eye. Close by, it falls away under the board as into the trough of a great wave. */
export const lowerAt = (far: number): number => CALM.lower * calmAt(far);

export interface Surface {
  /** Where the water is that lies at a place when it is calm, and how high. */
  readonly x: number;
  readonly z: number;
  readonly high: number;
  /** How it leans (right, towards the viewer): metres up for a metre. */
  readonly right: number;
  readonly near: number;
  /** How far it is pushed together: 0 calm, about a half where it begins to break. */
  readonly pinch: number;
}

/** The water that rests at (x, z), after `t` seconds. */
export function waterFrom(waves: readonly Wave[], x: number, z: number, t: number, share = 1): Surface {
  let [dx, dz, high, right, near, pinch] = [0, 0, 0, 0, 0, 0];
  for (const { kx, kz, w, a, phase } of waves) {
    const k = Math.hypot(kx, kz);
    const at = kx * x + kz * z + phase - w * t;
    const [s, c] = [Math.sin(at) * a * share, Math.cos(at) * a * share];
    high += c;
    dx -= (kx / k) * s;
    dz -= (kz / k) * s;
    right -= kx * s;
    near -= kz * s;
    pinch += k * c;
  }
  return { x: x + dx, z: z + dz, high, right, near, pinch };
}

/** The surface over a place that stands still, after `t` seconds: looks for the water that has been carried there. */
export function surfaceAt(waves: readonly Wave[], x: number, z: number, t: number, swell = 1): Surface {
  const far = Math.hypot(x - EYE.x, z - EYE.z);
  const share = shareAt(far) * swell;
  let [qx, qz] = [x, z];
  let s = waterFrom(waves, qx, qz, t, share);
  for (let i = 0; i < 4; i++) {
    qx += x - s.x;
    qz += z - s.z;
    s = waterFrom(waves, qx, qz, t, share);
  }
  return { ...s, high: s.high - lowerAt(far) };
}
