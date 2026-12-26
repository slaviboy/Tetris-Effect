import { Color, Quaternion, Vector3 } from 'three/webgpu';
import { z, zColor } from '@game/sdk';
import { BEARING, EARTH, MOON_PATH, SUNS, sideOf } from './place';

/**
 * From a quarter past four, when the full moon stands over the roofs, to a spring morning, as a row of small palettes:
 * what the sky and the castle look like, written as the screen should show them. Between two hours everything is mixed.
 * All light of this world comes from here, so it always belongs to one moment.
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
  /** The clock there (hours), by which the moon and the stars go down; and how high the sun stands (degrees). */
  clock: z.number(),
  sun: z.number(),
  /** The sky overhead, half way down and at the horizon; and the band over the shadow of the earth, across from where the sun comes up. */
  zenith: zColor,
  middle: zColor,
  horizon: zColor,
  belt: zColor,
  /** What the distance makes of the hills. */
  veil: zColor,
  /** The light of the open sky, of the east before the sun, of the moon and of the sun, each with its strength. */
  fill: zColor,
  open: z.number().min(0),
  dawn: zColor,
  red: z.number().min(0),
  moon: zColor,
  moonlight: z.number().min(0),
  key: zColor,
  strength: z.number().min(0),
  /** The face of the moon and the light in the air round it. */
  face: zColor,
  halo: z.number().min(0),
  /** What still burns or shines, 0..1: lanterns in the garden, fires at the foot of the keep, the guard's fire, stars. */
  lamps: z.number().min(0).max(1),
  castle: z.number().min(0).max(1),
  watch: z.number().min(0).max(1),
  stars: z.number().min(0).max(1),
});
export type Hour = z.infer<typeof hourSchema>;

export const HOURS: readonly Hour[] = [
  { at: 0, clock: 4.25, sun: -12, zenith: '#081236', middle: '#15275c', horizon: '#33508c', belt: '#33508c', veil: '#2a4272', fill: '#8bb0ff', open: 0.125, dawn: '#ffb0ba', red: 0, moon: '#fff4dc', moonlight: 0.44, key: '#ffc08a', strength: 0, face: '#fff0d2', halo: 1, lamps: 1, castle: 1, watch: 1, stars: 1 },
  { at: 0.3, clock: 4.52, sun: -8.5, zenith: '#122352', middle: '#2a427e', horizon: '#5a6ba4', belt: '#7a6aa6', veil: '#46588a', fill: '#94b0ff', open: 0.17, dawn: '#ffb0ba', red: 0.08, moon: '#ffdcaa', moonlight: 0.46, key: '#ffc08a', strength: 0, face: '#ffe6b4', halo: 0.9, lamps: 1, castle: 0.95, watch: 1, stars: 0.5 },
  { at: 0.46, clock: 4.82, sun: -4, zenith: '#334d92', middle: '#6a78b8', horizon: '#8c86b4', belt: '#f58cae', veil: '#8a83b0', fill: '#aec0ff', open: 0.27, dawn: '#ffa8b2', red: 0.5, moon: '#ffcc95', moonlight: 0.12, key: '#ffc08a', strength: 0, face: '#ffd2a0', halo: 0.5, lamps: 0.85, castle: 0.7, watch: 0.9, stars: 0.05 },
  { at: 0.6, clock: 5.45, sun: 3, zenith: '#3c64b0', middle: '#7f9ad6', horizon: '#c8b4cc', belt: '#f4b4ba', veil: '#b4acc8', fill: '#c0d3ff', open: 0.4, dawn: '#ffc0b0', red: 0.3, moon: '#ffcc95', moonlight: 0, key: '#ffb47a', strength: 1.15, face: '#ffd2a0', halo: 0, lamps: 0.25, castle: 0.2, watch: 0.6, stars: 0 },
  { at: 0.8, clock: 6.6, sun: 15, zenith: '#2f68c4', middle: '#74a4e6', horizon: '#bcd2ec', belt: '#c8d4ea', veil: '#a8c0de', fill: '#c6daff', open: 0.5, dawn: '#ffe0c8', red: 0.08, moon: '#ffcc95', moonlight: 0, key: '#ffdcb0', strength: 1.15, face: '#ffd2a0', halo: 0, lamps: 0, castle: 0, watch: 0.4, stars: 0 },
  { at: 1, clock: 8.2, sun: 31, zenith: '#2464c8', middle: '#6aa2ec', horizon: '#b8d6f4', belt: '#b8d6f4', veil: '#a4c2e2', fill: '#cbe0ff', open: 0.56, dawn: '#ffffff', red: 0, moon: '#ffcc95', moonlight: 0, key: '#fff6e4', strength: 1.05, face: '#ffd2a0', halo: 0, lamps: 0, castle: 0, watch: 0.35, stars: 0 },
];

/** How far the night has gone when so much of the run is over (0..1): the first two fifths belong to the moon, the sun comes up at two thirds. */
const WAY: readonly (readonly [gone: number, hour: number])[] = [[0, 0], [0.12, 0.06], [0.42, 0.3], [0.56, 0.46], [0.68, 0.6], [0.84, 0.8], [1, 1]];
export function hourAt(gone: number): number {
  let i = 0;
  while (i < WAY.length - 2 && gone > WAY[i + 1]![0]) i++;
  const [a, b] = [WAY[i]!, WAY[i + 1]!];
  return lerp(a[1], b[1], clamp01((gone - a[0]) / (b[0] - a[0])));
}

/** The hour in the menus: the moon stands low over the roofs, and every fire burns. */
export const MENU_HOUR = 0.12;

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

const COLORS = ['zenith', 'middle', 'horizon', 'belt', 'veil', 'fill', 'dawn', 'moon', 'key', 'face'] as const;
const AMOUNTS = ['clock', 'sun', 'halo', 'lamps', 'castle', 'watch', 'stars'] as const;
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

/** Where the moon stands at an hour of the clock: degrees to the right of straight ahead and over the horizon. It goes down, and does not come back. */
export function moonAt(clock: number): readonly [side: number, up: number] {
  let i = 0;
  while (i < MOON_PATH.length - 2 && clock > MOON_PATH[i + 1]![0]) i++;
  const [a, b] = [MOON_PATH[i]!, MOON_PATH[i + 1]!];
  const t = (clock - a[0]) / (b[0] - a[0]);
  return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

/** Which way the sun stands when it is so high (degrees to the right of straight ahead): it comes up behind the viewer. */
export function sunSide(up: number): number {
  const [low, high] = SUNS;
  return sideOf(lerp(low[0], high[0], clamp01((up - low[1]) / (high[1] - low[1]))));
}

/** How much of each of the two pictures of sunlight belongs to a sun so high; nothing before it has come up. */
export function sunShares(up: number): readonly [low: number, high: number] {
  const [low, high] = SUNS;
  const t = clamp01((up - low[1]) / (high[1] - low[1]));
  const there = ease(-0.5, 3, up);
  return [(1 - t) * there, t * there];
}

/** The pole of the sky, about which it turns. */
export const POLE = skyDirection(-BEARING, EARTH.lat);
/** How far the stars have turned since a run began, when the clock there shows `clock` (hours). */
export const skyTurned = (clock: number, out = new Quaternion()): Quaternion => out.setFromAxisAngle(POLE, -(clock - HOURS[0]!.clock) * 15.041 * RAD);
