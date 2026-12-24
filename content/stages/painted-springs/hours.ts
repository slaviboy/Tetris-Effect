import { DAYLIGHT, z, zColor } from '@prismfall/sdk';
import { clamp01, lerp, smooth } from './basin';
import { light, type Rgb } from './thermal';

/**
 * The hours of a run at Painted Springs: night, a cold violet dawn, a clear morning. Every colour of
 * the scenery is given three times, as it should look at each, and follows the run's daylight.
 */

/** A colour at night, at dawn and by day, as it should look. */
export interface Hours {
  readonly night: string;
  readonly dawn: string;
  readonly day: string;
}

/** A colour of three hours as a manifest parameter. */
export const zHours = (night: string, dawn: string, day: string) => z.object({ night: zColor.default(night), dawn: zColor.default(dawn), day: zColor.default(day) }).prefault({});

/** Shares of night, dawn and day in the colours at a daylight of 0..1; they add up to 1. */
export function hourWeights(day: number): readonly [number, number, number] {
  const up = smooth((day - 0.04) / 0.42);
  const full = smooth((day - 0.52) / 0.42);
  return [1 - up, up * (1 - full), up * full];
}

/**
 * How far the middle of the picture may shine (0: it keeps quiet for the board .. 1: nobody plays).
 * No layer is told that there is no board, but the menus show a world in full light, with no way
 * made and nothing stacked: when that has lasted a moment the calm lifts, slowly, and it is back at
 * once when a run begins.
 */
export function restOf(rest: number, dt: number, s: { readonly daylight: number; readonly progress: number; readonly stackHeight: number }): number {
  const idle = s.daylight > 0.98 && s.progress <= 0 && s.stackHeight < 0.02;
  return clamp01(rest + (idle ? dt / 3 : -dt / 0.7));
}

/** A colour of three hours at a daylight, written to `out` (linear RGB). */
export function atHour(hours: { readonly night: Rgb; readonly dawn: Rgb; readonly day: Rgb }, day: number, out: { r: number; g: number; b: number }): void {
  const [n, w, d] = hourWeights(day);
  out.r = hours.night[0] * n + hours.dawn[0] * w + hours.day[0] * d;
  out.g = hours.night[1] * n + hours.dawn[1] * w + hours.day[1] * d;
  out.b = hours.night[2] * n + hours.dawn[2] * w + hours.day[2] * d;
}

export const linearHours = (h: Hours): { night: Rgb; dawn: Rgb; day: Rgb } => ({ night: light(h.night), dawn: light(h.dawn), day: light(h.day) });

/**
 * The engine's night (`DAYLIGHT`), which dims every lit surface and tints
 * it towards moonlight: the share of its light a bright and a dark surface keep, the luminance
 * between the two, the tint, and the brightness from which a surface counts as a lamp and shines
 * on. The colours here are written as they should be seen, night included, so the materials undo
 * that dimming (`asSeen` in nodes.ts mirrors `asSeenAt`).
 */
export const NIGHT = { floor: DAYLIGHT.floor, dark: DAYLIGHT.darkShare, scale: DAYLIGHT.darkScale, tint: DAYLIGHT.tint, lamp: DAYLIGHT.lamp[0] - 0.05, luma: [0.2126, 0.7152, 0.0722], steps: 4 } as const;

const luminance = (c: Rgb): number => c[0] * NIGHT.luma[0] + c[1] * NIGHT.luma[1] + c[2] * NIGHT.luma[2];
const kept = (l: number, day: number): number => lerp(NIGHT.floor + (NIGHT.dark - NIGHT.floor) * Math.exp(-l / NIGHT.scale), 1, clamp01(day));

/** What the engine makes of a lit surface's colour at a daylight (below the brightness of a lamp). */
export function graded(c: Rgb, day: number): [number, number, number] {
  const share = kept(luminance(c), day);
  const tint = (i: 0 | 1 | 2): number => lerp(NIGHT.tint[i], 1, clamp01(day));
  return [c[0] * share * tint(0), c[1] * share * tint(1), c[2] * share * tint(2)];
}

/** The colour a surface must have for the engine's night to show it as `c`. */
export function asSeenAt(c: Rgb, day: number): [number, number, number] {
  const d = clamp01(day);
  const x: [number, number, number] = [c[0] / lerp(NIGHT.tint[0], 1, d), c[1] / lerp(NIGHT.tint[1], 1, d), c[2] / lerp(NIGHT.tint[2], 1, d)];
  const want = luminance(x);
  let l = want / lerp(0.3, 1, d);
  // Half a step each time: the plain iteration swings round the answer.
  for (let i = 0; i < NIGHT.steps; i++) l = (l + want / kept(l, d)) / 2;
  const share = kept(l, d);
  // A colour too bright for that keeps its hue and stays just below a lamp.
  const over = Math.max(1, Math.max(...x) / share / NIGHT.lamp);
  return [x[0] / share / over, x[1] / share / over, x[2] / share / over];
}
