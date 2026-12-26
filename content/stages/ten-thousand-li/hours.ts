import { Color, Quaternion, Vector3 } from 'three/webgpu';
import { z, zColor } from '@game/sdk';
import { BEARING, EARTH, SUNS } from './place';

/**
 * From one o'clock in the morning to a quarter to nine, as a row of small palettes: what sky, mountains and mist look
 * like, written as the screen should show them. Between two hours everything is mixed. All light of this world comes
 * from here, so it always belongs to one moment.
 */

const RAD = Math.PI / 180;
export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const ease = (from: number, to: number, v: number): number => {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

export const hourSchema = z.object({
  /** When: 0 the night, when a run begins .. 1 the morning it earns. */
  at: z.number().min(0).max(1),
  /** The clock there (hours), by which the stars turn; and how high the sun stands (degrees). */
  clock: z.number(),
  sun: z.number(),
  /** The sky overhead, half way down and at the horizon; at the horizon where the sun comes up, and opposite to it. */
  zenith: zColor,
  middle: zColor,
  horizon: zColor,
  glow: zColor,
  belt: zColor,
  /** What the distance makes of the mountains, and the mist that lies between them: in shadow, and where it is lit. */
  veil: zColor,
  mist: zColor,
  crest: zColor,
  /** The light of the open sky, of the red before the sun, of the moon and of the sun, each with its strength. */
  fill: zColor,
  open: z.number().min(0),
  dawn: zColor,
  red: z.number().min(0),
  moon: zColor,
  moonlight: z.number().min(0),
  key: zColor,
  strength: z.number().min(0),
  /** What still burns or shines, 0..1: torches and lamps, stars. */
  lamps: z.number().min(0).max(1),
  stars: z.number().min(0).max(1),
});
export type Hour = z.infer<typeof hourSchema>;

export const HOURS: readonly Hour[] = [
  { at: 0, clock: 1, sun: -60, zenith: '#060b1e', middle: '#0e1a38', horizon: '#2a3a5c', glow: '#2a3a5c', belt: '#2a3a5c', veil: '#26344e', mist: '#26344f', crest: '#5d7298', fill: '#a2c1ff', open: 0.17, dawn: '#ffc7d8', red: 0, moon: '#cbddff', moonlight: 0.46, key: '#ffb176', strength: 0, lamps: 1, stars: 1 },
  { at: 0.28, clock: 4.2, sun: -26, zenith: '#0a1230', middle: '#16264e', horizon: '#3e4d76', glow: '#5a527e', belt: '#35466e', veil: '#33425f', mist: '#34445f', crest: '#63779c', fill: '#a4c0ff', open: 0.22, dawn: '#ffb9c4', red: 0.12, moon: '#cbddff', moonlight: 0.36, key: '#ffb176', strength: 0, lamps: 1, stars: 0.85 },
  { at: 0.46, clock: 5.7, sun: -8, zenith: '#24376c', middle: '#5a6ba2', horizon: '#c08f9e', glow: '#ff9a68', belt: '#8c86b4', veil: '#8d7f98', mist: '#8a86a6', crest: '#e2acae', fill: '#b0c6ff', open: 0.4, dawn: '#ffb79e', red: 1.25, moon: '#cbddff', moonlight: 0.05, key: '#ffa868', strength: 0, lamps: 0.9, stars: 0.1 },
  { at: 0.6, clock: 6.45, sun: 1.6, zenith: '#3f5c9e', middle: '#8a96c4', horizon: '#ecb6a0', glow: '#ffc078', belt: '#c0a4bc', veil: '#bfa3a6', mist: '#968ca8', crest: '#ffd0ae', fill: '#bcd1ff', open: 0.52, dawn: '#ffcfb2', red: 0.8, moon: '#cbddff', moonlight: 0, key: '#ffa866', strength: 4.6, lamps: 0.45, stars: 0 },
  { at: 0.8, clock: 7.4, sun: 9, zenith: '#3d6ab4', middle: '#84a4d6', horizon: '#dcd0cc', glow: '#ffe2b8', belt: '#c4c6d8', veil: '#bcbac6', mist: '#a7adc4', crest: '#fff0dc', fill: '#bed5ff', open: 0.62, dawn: '#ffecdd', red: 0.25, moon: '#cbddff', moonlight: 0, key: '#ffca97', strength: 4.1, lamps: 0, stars: 0 },
  { at: 1, clock: 8.75, sun: 24, zenith: '#2c68bc', middle: '#74a4e0', horizon: '#c4d8ea', glow: '#f2ecdc', belt: '#bcd2ea', veil: '#a8bed8', mist: '#a3b6cf', crest: '#ffffff', fill: '#c1daff', open: 0.72, dawn: '#ffffff', red: 0, moon: '#cbddff', moonlight: 0, key: '#ffe3c0', strength: 3.6, lamps: 0, stars: 0 },
];

/** How far the night has gone when so much of the run is over (0..1): the first third belongs to the torches, the sun comes over the ridge at two thirds. */
const WAY: readonly (readonly [gone: number, hour: number])[] = [[0, 0], [0.1, 0.05], [0.36, 0.3], [0.54, 0.46], [0.68, 0.6], [0.84, 0.8], [1, 1]];
export function hourAt(gone: number): number {
  let i = 0;
  while (i < WAY.length - 2 && gone > WAY[i + 1]![0]) i++;
  const [a, b] = [WAY[i]!, WAY[i + 1]!];
  return lerp(a[1], b[1], clamp01((gone - a[0]) / (b[0] - a[0])));
}

/** The hour in the menus: the sky is red, and every torch still burns. */
export const MENU_HOUR = 0.45;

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

const COLORS = ['zenith', 'middle', 'horizon', 'glow', 'belt', 'veil', 'mist', 'crest', 'fill', 'dawn', 'moon', 'key'] as const;
const AMOUNTS = ['clock', 'sun', 'lamps', 'stars'] as const;
/** The colours that are light: they already have their strength in them. */
const STRENGTH = { fill: 'open', dawn: 'red', moon: 'moonlight', key: 'strength' } as const;
export type HourColor = (typeof COLORS)[number];
export type HourAmount = (typeof AMOUNTS)[number];

/** The hours, ready to be mixed (linear light). */
export class Palette {
  private readonly hours: Hour[];
  private readonly colors: Record<HourColor, Color[]>;
  /** The colours of the last hour asked for. */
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
    const j = Math.min(hours.length - 1, i + 1);
    const [a, b] = [hours[i]!, hours[j]!];
    const t = a === b ? 0 : clamp01((hour - a.at) / Math.max(1e-6, b.at - a.at));
    for (const n of COLORS) {
      const [p, q] = [this.colors[n][i]!, this.colors[n][j]!];
      now[n].set(lerp(p.r, q.r, t), lerp(p.g, q.g, t), lerp(p.b, q.b, t));
    }
    for (const n of Object.keys(STRENGTH) as (keyof typeof STRENGTH)[]) now[n].multiplyScalar(lerp(a[STRENGTH[n]], b[STRENGTH[n]], t));
    for (const n of AMOUNTS) amount[n] = lerp(a[n], b[n], t);
  }
}

/** A colour as light, in the numbers a shader takes. */
export const colorOf = (hex: string): Vector3 => {
  const c = new Color(hex);
  return new Vector3(c.r, c.g, c.b);
};

/** Direction to something in the sky: degrees to the right of straight ahead, and above the horizon. */
export function skyDirection(side: number, up: number, out = new Vector3()): Vector3 {
  const [a, e] = [side * RAD, up * RAD];
  return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

/** Which way the sun stands when it is so high (degrees to the right of straight ahead): it comes up beside the picture, and moves on to the south. */
export function sunSide(up: number): number {
  const [low, middle, high] = SUNS;
  return up < middle[1] ? lerp(low[0], middle[0], clamp01((up - low[1]) / (middle[1] - low[1]))) : lerp(middle[0], high[0], clamp01((up - middle[1]) / (high[1] - middle[1])));
}

/** How much of each of the three pictures of sunlight belongs to a sun so high; nothing before it has come up. */
export function sunShares(up: number, out = new Vector3()): Vector3 {
  const [low, middle, high] = SUNS;
  const [first, second] = [clamp01((up - low[1]) / (middle[1] - low[1])), clamp01((up - middle[1]) / (high[1] - middle[1]))];
  return out.set(1 - first, first - second, second).multiplyScalar(ease(-0.8, 1.6, up));
}

/** The pole of the sky, about which it turns. */
export const POLE = skyDirection(-BEARING, EARTH.lat);
/** How far the stars have turned since a run began, when the clock there shows `clock` (hours). */
export const skyTurned = (clock: number, out = new Quaternion()): Quaternion => out.setFromAxisAngle(POLE, -(clock - HOURS[0]!.clock) * 15.041 * RAD);
