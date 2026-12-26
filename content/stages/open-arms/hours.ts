import { Color, Vector3 } from 'three/webgpu';
import { z, zColor } from '@game/sdk';

/**
 * From midnight to the first morning of the year, as a row of small palettes: what sky, sea and city look
 * like, written as the screen should show them. Between two hours everything is mixed. All light of this world
 * comes from here, so it always belongs to one moment.
 */

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const ease = (from: number, to: number, v: number): number => {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

export const hourSchema = z.object({
  /** When: 0 midnight, when a run begins .. 1 the morning it earns. */
  at: z.number().min(0).max(1),
  /** How high the sun stands, in degrees. */
  sun: z.number(),
  /** The sky overhead, half way down and at the horizon; at the horizon where the sun comes up, and opposite to it. */
  zenith: zColor,
  middle: zColor,
  horizon: zColor,
  glow: zColor,
  belt: zColor,
  /** What the distance makes of land and sea. */
  veil: zColor,
  /** Deep water where it mirrors nothing. */
  sea: zColor,
  /** Sunlight and the light of the open sky, and how strong they are. */
  key: zColor,
  strength: z.number().min(0),
  fill: zColor,
  open: z.number().min(0),
  /** What is still lit, 0..1: street lamps, windows, the floodlights of the statue, stars. */
  lamps: z.number().min(0).max(1),
  windows: z.number().min(0).max(1),
  floods: z.number().min(0).max(1),
  stars: z.number().min(0).max(1),
});
export type Hour = z.infer<typeof hourSchema>;

export const HOURS: readonly Hour[] = [
  { at: 0, sun: -16, zenith: '#02061a', middle: '#071234', horizon: '#1d2c60', glow: '#2a2a62', belt: '#1d2c60', veil: '#131c46', sea: '#030a1c', key: '#ff9a50', strength: 0, fill: '#5b78c8', open: 0.055, lamps: 1, windows: 1, floods: 1, stars: 1 },
  { at: 0.3, sun: -8, zenith: '#071238', middle: '#142a6a', horizon: '#3e5296', glow: '#a04e78', belt: '#46509a', veil: '#28387a', sea: '#061538', key: '#ff9a50', strength: 0, fill: '#5f80d6', open: 0.17, lamps: 0.95, windows: 0.8, floods: 0.95, stars: 0.5 },
  { at: 0.48, sun: -3, zenith: '#122e74', middle: '#3c5fb0', horizon: '#a878a6', glow: '#ff8652', belt: '#c07cae', veil: '#555c9c', sea: '#0e2c62', key: '#ff8a48', strength: 0.4, fill: '#6e90ea', open: 0.46, lamps: 0.62, windows: 0.5, floods: 0.72, stars: 0.06 },
  { at: 0.62, sun: 0.6, zenith: '#1f50a8', middle: '#5a86d0', horizon: '#eaa090', glow: '#ffae58', belt: '#e096b2', veil: '#8a80b2', sea: '#164276', key: '#ff9a48', strength: 3.1, fill: '#82a4ee', open: 0.6, lamps: 0.22, windows: 0.16, floods: 0.2, stars: 0 },
  { at: 0.8, sun: 6.5, zenith: '#2867c0', middle: '#6a9edc', horizon: '#eccab2', glow: '#ffdca2', belt: '#d8c4cc', veil: '#b2b6cc', sea: '#125090', key: '#ffc684', strength: 3.7, fill: '#92baf2', open: 0.72, lamps: 0, windows: 0.02, floods: 0, stars: 0 },
  { at: 1, sun: 21, zenith: '#1a62c6', middle: '#569ae0', horizon: '#c0dcf0', glow: '#fff2d6', belt: '#bcd8ee', veil: '#a2c6e8', sea: '#0a5098', key: '#fff0d6', strength: 4.3, fill: '#a0c8fc', open: 0.86, lamps: 0, windows: 0, floods: 0, stars: 0 },
];

/** How far the night has gone when so much of the run is over (0..1): most of a run belongs to the night and its fireworks, the sun comes up in the last quarter. */
const WAY: readonly (readonly [gone: number, hour: number])[] = [[0, 0], [0.12, 0.04], [0.4, 0.3], [0.6, 0.47], [0.74, 0.62], [0.87, 0.8], [1, 1]];
export function hourAt(gone: number): number {
  let i = 0;
  while (i < WAY.length - 2 && gone > WAY[i + 1]![0]) i++;
  const [a, b] = [WAY[i]!, WAY[i + 1]!];
  return lerp(a[1], b[1], clamp01((gone - a[0]) / (b[0] - a[0])));
}

/** The hour in the menus: every light of the city burns, and the sky shows its first blue. */
export const MENU_HOUR = 0.36;

/**
 * The clock of this night. The game's own daylight is complete long before a run is over; this level counts on by
 * itself: by the run's progress, by the lines cleared or by the time played, whichever is furthest on.
 */
export class NightClock {
  hour = MENU_HOUR;
  private light = 1;
  private runs = false;
  private lines = 0;
  private seconds = 0;
  private first = true;

  cleared(lines: number): void {
    this.lines += lines;
  }
  update(dt: number, game: { readonly progress: number; readonly daylight?: number | undefined }): number {
    const light = game.daylight ?? 1;
    // Within a run the light only grows: when it falls, a new one has begun.
    if (light < this.light - 1e-4) {
      this.runs = true;
      this.lines = this.seconds = 0;
    }
    this.light = light;
    if (this.runs) this.seconds += dt;
    // What the game's light says of the run, in case this world was built in the middle of it.
    const known = 0.5 * (0.5 - Math.sin(Math.asin(1 - 2 * clamp01(light)) / 3));
    const target = this.runs || game.progress > 0 ? hourAt(Math.max(game.progress, known, this.lines / 80, this.seconds / 900)) : MENU_HOUR;
    // It never steps; only at the beginning, and when somebody looks at another moment of the run, it is there at once.
    if (this.first || target > this.hour + 0.15) this.hour = target;
    else this.hour += (target - this.hour) * (1 - Math.exp(-Math.max(0, dt) / (target > this.hour ? 5 : 0.8)));
    this.first = false;
    return this.hour;
  }
}

const COLORS = ['zenith', 'middle', 'horizon', 'glow', 'belt', 'veil', 'sea', 'key', 'fill'] as const;
const AMOUNTS = ['sun', 'lamps', 'windows', 'floods', 'stars'] as const;
export type HourColor = (typeof COLORS)[number];
export type HourAmount = (typeof AMOUNTS)[number];

/** The hours, ready to be mixed (linear light). */
export class Palette {
  private readonly hours: Hour[];
  private readonly colors: Record<HourColor, Color[]>;
  /** The colours of the last hour asked for; `key` and `fill` already have their strength in them. */
  readonly now = Object.fromEntries(COLORS.map((n) => [n, new Vector3()])) as Record<HourColor, Vector3>;
  readonly amount = Object.fromEntries(AMOUNTS.map((n) => [n, 0])) as Record<HourAmount, number>;

  constructor(hours: readonly Hour[]) {
    this.hours = [...hours].sort((a, b) => a.at - b.at);
    this.colors = Object.fromEntries(COLORS.map((n) => [n, this.hours.map((h) => new Color(h[n]))])) as Record<HourColor, Color[]>;
    this.set(0);
  }

  /** Mixes the palette of an hour into `now` and `amount`. */
  set(hour: number): void {
    const { hours, now, amount } = this;
    let i = 0;
    while (i < hours.length - 2 && hour > hours[i + 1]!.at) i++;
    const a = hours[i]!;
    const b = hours[Math.min(hours.length - 1, i + 1)]!;
    const t = a === b ? 0 : clamp01((hour - a.at) / Math.max(1e-6, b.at - a.at));
    for (const n of COLORS) {
      const p = this.colors[n][i]!;
      const q = this.colors[n][Math.min(hours.length - 1, i + 1)]!;
      now[n].set(lerp(p.r, q.r, t), lerp(p.g, q.g, t), lerp(p.b, q.b, t));
    }
    now.key.multiplyScalar(lerp(a.strength, b.strength, t));
    now.fill.multiplyScalar(lerp(a.open, b.open, t));
    for (const n of AMOUNTS) amount[n] = lerp(a[n], b[n], t);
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
