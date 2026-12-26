import { Color, Vector3 } from 'three/webgpu';
import { z, zColor } from '@prismfall/sdk';

/**
 * The hour before sunrise and the hour after it, as a row of small palettes: what the sky, the mist
 * and the land look like, written as the screen should show them. Between two hours the colours are
 * mixed. Everything in this world takes its light from here, so it always belongs to one moment.
 */

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const ease = (from: number, to: number, v: number): number => {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

export const hourSchema = z.object({
  /** When: 0 the dark a run begins in .. 1 the morning it earns. */
  at: z.number().min(0).max(1),
  /** The sky overhead, half way down and at the horizon, and at the horizon where the sun comes up. */
  zenith: zColor,
  middle: zColor,
  horizon: zColor,
  glow: zColor,
  /** The mist: its crests under the open sky, its hollows, and what the distance makes of it. */
  crest: zColor,
  shade: zColor,
  far: zColor,
  /** The light that falls from where the sun comes up, on the mist and through the fabric, and how strong it is. */
  key: zColor,
  strength: z.number().min(0),
  /** Forest and hills. */
  land: zColor,
});
export type Hour = z.infer<typeof hourSchema>;

export const HOURS: readonly Hour[] = [
  { at: 0, zenith: '#050a20', middle: '#0c1a45', horizon: '#223b7a', glow: '#40407f', crest: '#3a58a0', shade: '#0c1b42', far: '#203670', key: '#6a7cc8', strength: 0.16, land: '#050a1a' },
  { at: 0.3, zenith: '#0a1436', middle: '#1b2e6c', horizon: '#54509a', glow: '#c04a74', crest: '#6a70bc', shade: '#182656', far: '#494a90', key: '#e0668a', strength: 0.32, land: '#080f26' },
  { at: 0.55, zenith: '#14285f', middle: '#3c4f98', horizon: '#a0688e', glow: '#ff6a42', crest: '#c48aa8', shade: '#303c7c', far: '#8a6494', key: '#ff8458', strength: 0.62, land: '#0e1836' },
  { at: 0.8, zenith: '#214688', middle: '#6277b4', horizon: '#dc9684', glow: '#ffa852', crest: '#f4b69c', shade: '#4a5798', far: '#c08e98', key: '#ffb46a', strength: 0.95, land: '#182648' },
  { at: 1, zenith: '#2c62ac', middle: '#7399cc', horizon: '#f0c096', glow: '#ffd284', crest: '#ffdcb8', shade: '#6278b4', far: '#dcb4a4', key: '#ffd09a', strength: 1.2, land: '#20335a' },
];

const NAMES = ['zenith', 'middle', 'horizon', 'glow', 'crest', 'shade', 'far', 'key', 'land'] as const;
export type HourColor = (typeof NAMES)[number];

/** The hours, ready to be mixed (linear light). */
export class Palette {
  private readonly hours: Hour[];
  private readonly colors: Record<HourColor, Color[]>;
  /** The colours of the last hour asked for; `key` already has its strength in it. */
  readonly now: Record<HourColor, Vector3>;

  constructor(hours: readonly Hour[]) {
    this.hours = [...hours].sort((a, b) => a.at - b.at);
    this.colors = Object.fromEntries(NAMES.map((n) => [n, this.hours.map((h) => new Color(h[n]))])) as Record<HourColor, Color[]>;
    this.now = Object.fromEntries(NAMES.map((n) => [n, new Vector3()])) as Record<HourColor, Vector3>;
    this.set(0);
  }

  /** Mixes the palette of an hour into `now`. */
  set(hour: number): void {
    const { hours } = this;
    let i = 0;
    while (i < hours.length - 2 && hour > hours[i + 1]!.at) i++;
    const a = hours[i]!;
    const b = hours[Math.min(hours.length - 1, i + 1)]!;
    const t = a === b ? 0 : clamp01((hour - a.at) / Math.max(1e-6, b.at - a.at));
    for (const n of NAMES) {
      const p = this.colors[n][i]!;
      const q = this.colors[n][Math.min(hours.length - 1, i + 1)]!;
      this.now[n].set(lerp(p.r, q.r, t), lerp(p.g, q.g, t), lerp(p.b, q.b, t));
    }
    this.now.key.multiplyScalar(lerp(a.strength, b.strength, t));
  }
}

/** A colour as light, in the numbers a shader takes. */
export const colorOf = (hex: string): Vector3 => {
  const c = new Color(hex);
  return new Vector3(c.r, c.g, c.b);
};

/** Direction to something in the sky: degrees to the right of straight ahead, and above the horizon. */
export function skyDirection(azimuth: number, elevation: number, out = new Vector3()): Vector3 {
  const az = (azimuth * Math.PI) / 180;
  const el = (elevation * Math.PI) / 180;
  return out.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}
