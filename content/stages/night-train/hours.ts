import { Color, Vector3 } from 'three/webgpu';
import { z, zColor } from '@prismfall/sdk';
import { clamp01, lerp } from './maths';

/**
 * The colours of the night and the morning. Each hour is a small palette, written as it should look
 * on screen; between two hours the colours are mixed. The sky, the snow, the water and the haze
 * all take theirs from here, so they always belong to the same moment.
 */

export const hourSchema = z.object({
  /** When: 0 the night the run begins in .. 1 the morning at the coast. */
  at: z.number().min(0).max(1),
  /** The sky overhead, halfway down, at the horizon, and at the horizon under the sun. */
  zenith: zColor,
  middle: zColor,
  horizon: zColor,
  glow: zColor,
  /** Snow where the light falls on it, and in its own shadow. */
  snow: zColor,
  shade: zColor,
  /** The land itself, between the dots, and the air that fills with distance in front of it. */
  land: zColor,
  haze: zColor,
  /** Open water and dark ice, and the light that glitters on them. */
  water: zColor,
  glint: zColor,
});
export type Hour = z.infer<typeof hourSchema>;

export const HOURS: readonly Hour[] = [
  { at: 0, zenith: '#040817', middle: '#0a1533', horizon: '#1a3263', glow: '#1a3263', snow: '#c4d8ff', shade: '#234ca8', land: '#060b1d', haze: '#0d1c40', water: '#050b1c', glint: '#e2ebff' },
  { at: 0.3, zenith: '#071029', middle: '#10224c', horizon: '#2c4a82', glow: '#51467e', snow: '#c0d4fc', shade: '#2a52b0', land: '#080f26', haze: '#152a56', water: '#081226', glint: '#d0dffc' },
  { at: 0.5, zenith: '#0b1a3c', middle: '#213763', horizon: '#65608f', glow: '#c4607a', snow: '#ccd0f6', shade: '#3058b2', land: '#0c1632', haze: '#2a3a68', water: '#0c1e3e', glint: '#f0b4bc' },
  { at: 0.68, zenith: '#10284e', middle: '#3a5080', horizon: '#a56e86', glow: '#f47e52', snow: '#f0c8cc', shade: '#3c64b4', land: '#10203e', haze: '#4a4e7a', water: '#0e2846', glint: '#ffb083' },
  { at: 0.84, zenith: '#153862', middle: '#4d6f9c', horizon: '#c98c84', glow: '#ff9a44', snow: '#ffd2b4', shade: '#4872b8', land: '#142a48', haze: '#7a6a86', water: '#103450', glint: '#ffbe68' },
  { at: 1, zenith: '#1b4a78', middle: '#5f8cb0', horizon: '#dba688', glow: '#ffbc58', snow: '#ffe4c6', shade: '#527fc0', land: '#1a3450', haze: '#94808c', water: '#12405c', glint: '#ffd88a' },
];

const NAMES = ['zenith', 'middle', 'horizon', 'glow', 'snow', 'shade', 'land', 'haze', 'water', 'glint'] as const;
export type HourColor = (typeof NAMES)[number];

/** The hours, ready to be mixed (linear light). */
export class Palette {
  private readonly at: number[];
  private readonly colors: Record<HourColor, Color[]>;
  /** The colours of the last hour asked for. */
  readonly now: Record<HourColor, Vector3>;

  constructor(hours: readonly Hour[]) {
    const sorted = [...hours].sort((a, b) => a.at - b.at);
    this.at = sorted.map((h) => h.at);
    const of = (name: HourColor): Color[] => sorted.map((h) => new Color(h[name]));
    this.colors = Object.fromEntries(NAMES.map((n) => [n, of(n)])) as Record<HourColor, Color[]>;
    this.now = Object.fromEntries(NAMES.map((n) => [n, new Vector3()])) as Record<HourColor, Vector3>;
    this.set(0);
  }

  /** Mixes the palette of an hour into `now`. */
  set(hour: number): void {
    const { at } = this;
    let i = 0;
    while (i < at.length - 2 && hour > at[i + 1]!) i++;
    const j = Math.min(at.length - 1, i + 1);
    const t = j === i ? 0 : clamp01((hour - at[i]!) / Math.max(1e-6, at[j]! - at[i]!));
    for (const n of NAMES) {
      const a = this.colors[n][i]!;
      const b = this.colors[n][j]!;
      this.now[n].set(lerp(a.r, b.r, t), lerp(a.g, b.g, t), lerp(a.b, b.b, t));
    }
  }
}

/** Direction to something in the sky: degrees to the right of straight ahead, and above the horizon. */
export function skyDirection(azimuth: number, elevation: number, out = new Vector3()): Vector3 {
  const az = (azimuth * Math.PI) / 180;
  const el = (elevation * Math.PI) / 180;
  return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}

/** Height of the sun over the horizon, in degrees: it comes up in the last third of the morning. */
export const sunHeight = (hour: number, highest: number): number => lerp(-9, highest, clamp01((hour - 0.42) / 0.58));

/** How much of the moon's light is left: it pales as the morning comes. */
export const moonShare = (hour: number): number => 1 - clamp01((hour - 0.35) / 0.45);
