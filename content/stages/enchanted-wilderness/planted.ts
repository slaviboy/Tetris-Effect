import { seeded } from '@prismfall/sdk';
import { BACK, BED, BOARD, FALLEN, HALF, ROUND, STUMP, TOADSTOOLS, TRUNKS, offRound, seen, type Spot } from './place';

/** Where the ferns stand. */
export interface Fern extends Spot {
  readonly size: number;
  readonly yaw: number;
  /** 0 a model with every leaflet, 1 and 2 lighter ones, 3 a picture. */
  readonly fine: 0 | 1 | 2 | 3;
  readonly chance: number;
  /** How yellow it has grown, 0..1. */
  readonly gold: number;
}

const DEG = 180 / Math.PI;
/** Ferns set by hand, where they frame the picture. */
const SET: readonly (readonly [at: number, away: number, size: number, yaw: number, gold: number])[] = [
  [33.5, 3.75, 1.35, 0.4, 0.1],
  [27.6, 4.5, 1.05, 2.1, 0],
  [40.5, 4.3, 1.5, 3.3, 0.5],
  [34.4, 5.2, 1.3, 5.2, 0],
  [-14.6, 5, 0.9, 1.2, 0],
  [-34.5, 3.95, 1.2, 4.1, 0.1],
  [-41, 3.8, 1.5, 0.9, 0.35],
  [-38, 5, 1.3, 2.7, 0],
  [12.6, 5.9, 0.7, 3.9, 0.2],
  [21.8, 6.4, 0.9, 0.8, 0],
  [28.6, 6.2, 1.1, 1.7, 0.1],
];

let planted: { readonly most: number; readonly ferns: readonly Fern[] } | null = null;

/** How far a place is from whatever stands or lies in the wood (metres; less than 0 inside it). */
export function free(p: Spot): number {
  let least = Math.hypot(p.x - STUMP.x, p.ahead - STUMP.ahead) - 0.78;
  for (const t of TRUNKS) least = Math.min(least, Math.hypot(p.x - t.x, p.ahead - t.ahead) - HALF[t.bark] * t.size);
  for (const t of TOADSTOOLS) least = Math.min(least, Math.hypot(p.x - t.x, p.ahead - t.ahead) - 0.12);
  const [dx, da] = [FALLEN.to.x - FALLEN.from.x, FALLEN.to.ahead - FALLEN.from.ahead];
  const along = Math.min(1, Math.max(0, ((p.x - FALLEN.from.x) * dx + (p.ahead - FALLEN.from.ahead) * da) / (dx * dx + da * da)));
  least = Math.min(least, Math.hypot(p.x - FALLEN.from.x - dx * along, p.ahead - FALLEN.from.ahead - da * along) - 0.32);
  return Math.min(least, Math.hypot(p.x - BED.x, p.ahead - BED.ahead) - 0.85);
}

/** All ferns of the wood: thick where the trunks stand, low and few in the glade and before the board. */
export function fernsOf(most = 900): readonly Fern[] {
  if (planted?.most === most) return planted.ferns;
  const rnd = seeded(8);
  const out: Fern[] = SET.map(([at, away, size, yaw, gold]) => ({ ...seen(at, away), size, yaw, gold, fine: away < 5 ? 0 : 1, chance: rnd() }));
  for (let tries = 0; out.length < most && tries < most * 60; tries++) {
    const at = (rnd() - 0.5) * 104;
    const away = 4.6 + 40 * rnd() ** 1.35;
    const p = { x: Math.sin(at / DEG) * away, ahead: Math.cos(at / DEG) * away };
    // Before the board the moss stays free, and behind it only low ones grow.
    const middle = Math.abs(at) < 13.5;
    if (middle && away < BOARD + 2.6) continue;
    // Before the hind that lies there they stay low, or one would not see her.
    const before = at > 12 && at < 22 && away < 9.4;
    const size = (0.8 + 0.62 * rnd()) * (before ? 0.5 : middle ? 0.7 : 1);
    if (free(p) < 0.16 + 0.3 * size) continue;
    if (offRound(ROUND, p) < 0.5 + 0.35 * size || offRound(BACK, p) < 0.8) continue;
    // In the glade itself, few and small ones.
    const inside = Math.hypot((p.x - ROUND.x) / ROUND.wide, (p.ahead - ROUND.ahead) / ROUND.deep) < 1.25;
    if (inside && rnd() < 0.55) continue;
    // Patches of many, with paths of moss between them.
    const patch = Math.sin(p.x * 0.9 + 1.3) * Math.cos(p.ahead * 0.62) + 0.5 * Math.sin(p.x * 2.1 - p.ahead * 1.4);
    if (away < 16 && patch < -0.4 && rnd() < 0.75) continue;
    const apart = away < 12 ? 0.42 * size + 0.1 : 0.32;
    if (out.some((q) => Math.hypot(q.x - p.x, q.ahead - p.ahead) < apart)) continue;
    const fine = away < 6 ? 0 : away < 9 ? 1 : away < 13 ? 2 : 3;
    out.push({ ...p, size: inside ? size * 0.7 : size, yaw: rnd() * 2 * Math.PI, fine, chance: rnd(), gold: rnd() < 0.16 ? 0.3 + 0.7 * rnd() : 0 });
  }
  planted = { most, ferns: out };
  return out;
}
