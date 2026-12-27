import { Color, Quaternion, Vector3 } from 'three/webgpu';
import { z, zColor } from '@game/sdk';
import { BEARING, EARTH, MOON_PATH, NIGHT, SUN_PATH, VENUS_PATH, sideOf } from './place';

/**
 * From the evening of 20 December 2012, when the half moon stands behind the viewer, to the afternoon of the day after, as a
 * row of small palettes: what sky, stones and water look like, written as the screen should show them. Between two hours
 * everything is mixed. Where moon, Venus and sun stand comes from the clock there, so all light belongs to one moment.
 */

const RAD = Math.PI / 180;
export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const ease = (from: number, to: number, v: number): number => {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

export const hourSchema = z.object({
  /** When: 0 the night, when a run begins .. 1 the afternoon it earns. */
  at: z.number().min(0).max(1),
  /** The clock there (hours, counted on over midnight). */
  clock: z.number(),
  /** The sky overhead, half way down and at the horizon; the light over the place where the sun comes up, and how strong it is. */
  zenith: zColor,
  middle: zColor,
  horizon: zColor,
  glow: zColor,
  glowing: z.number().min(0),
  /** The mist: its colour, and how many metres of it hide a thing by two thirds. */
  veil: zColor,
  clear: z.number().positive(),
  /** The light of the open sky, of the east before the sun, of the moon and of the sun, each with its strength. */
  fill: zColor,
  open: z.number().min(0),
  dawn: zColor,
  red: z.number().min(0),
  moon: zColor,
  moonlight: z.number().min(0),
  key: zColor,
  strength: z.number().min(0),
  /** What of the sunlight hangs in the misty air. */
  shafts: z.number().min(0),
  /** The mist that lies low over the pool, 0..1. */
  mist: z.number().min(0),
  /** What the water itself shines with where it is deep. */
  deep: zColor,
  /** What shines by itself, 0..1: stars, fireflies. */
  stars: z.number().min(0).max(1),
  flies: z.number().min(0).max(1),
});
export type Hour = z.infer<typeof hourSchema>;

export const HOURS: readonly Hour[] = [
  { at: 0, clock: NIGHT.clock, zenith: '#050d26', middle: '#0c1d42', horizon: '#1a365e', glow: '#2c4a6c', glowing: 0.2, veil: '#152c4a', clear: 240, fill: '#86acff', open: 0.1, dawn: '#ff9d7a', red: 0, moon: '#d2e2ff', moonlight: 0.5, key: '#ffb067', strength: 0, shafts: 0, mist: 0.35, deep: '#0f5f68', stars: 1, flies: 1 },
  { at: 0.2, clock: 24.2, zenith: '#04091e', middle: '#0a1838', horizon: '#182f52', glow: '#233e5c', glowing: 0.2, veil: '#132540', clear: 220, fill: '#80a4ff', open: 0.12, dawn: '#ff9d7a', red: 0, moon: '#ffd9a6', moonlight: 0.24, key: '#ffb067', strength: 0, shafts: 0, mist: 0.45, deep: '#0d525e', stars: 1, flies: 1 },
  { at: 0.34, clock: 29.28, zenith: '#0a1a44', middle: '#203e78', horizon: '#6e6c98', glow: '#ff9a72', glowing: 0.62, veil: '#33466e', clear: 230, fill: '#94b4ff', open: 0.32, dawn: '#ffa488', red: 0.85, moon: '#ffdcb0', moonlight: 0, key: '#ffb067', strength: 0, shafts: 0, mist: 0.6, deep: '#155c74', stars: 0.72, flies: 0.75 },
  { at: 0.46, clock: 30.05, zenith: '#2c4a92', middle: '#6a7cba', horizon: '#d09aa0', glow: '#ffb070', glowing: 1, veil: '#545c8c', clear: 225, fill: '#b0c2ff', open: 0.48, dawn: '#ffb48c', red: 1.5, moon: '#ffdcb0', moonlight: 0, key: '#ffb067', strength: 0, shafts: 0, mist: 0.72, deep: '#2a7c90', stars: 0.06, flies: 0.2 },
  { at: 0.58, clock: 30.82, zenith: '#4a78c4', middle: '#98b0d6', horizon: '#f0cba0', glow: '#ffcc80', glowing: 1.15, veil: '#5f7a86', clear: 250, fill: '#c4d4ff', open: 0.46, dawn: '#ffd0a0', red: 1.25, moon: '#ffdcb0', moonlight: 0, key: '#ffb05c', strength: 1.5, shafts: 1, mist: 0.6, deep: '#3c9a9c', stars: 0, flies: 0 },
  { at: 0.76, clock: 33.75, zenith: '#2e70c6', middle: '#84b2e4', horizon: '#dbe4e0', glow: '#fff0cc', glowing: 0.42, veil: '#86a494', clear: 430, fill: '#cce0ff', open: 0.5, dawn: '#ffe8c8', red: 0.3, moon: '#ffdcb0', moonlight: 0, key: '#ffe6b4', strength: 1.75, shafts: 0.9, mist: 0.2, deep: '#2fb0a6', stars: 0, flies: 0 },
  { at: 1, clock: 38.72, zenith: '#2368c6', middle: '#6ca6e8', horizon: '#c2daee', glow: '#ffffff', glowing: 0.1, veil: '#a4c2c8', clear: 420, fill: '#d2e6ff', open: 0.5, dawn: '#ffffff', red: 0, moon: '#ffdcb0', moonlight: 0, key: '#ffeecc', strength: 1.45, shafts: 0, mist: 0, deep: '#22b4ac', stars: 0, flies: 0 },
];

/** How far the night has gone when so much of the run is over (0..1): two fifths belong to the night, Venus waits in the gate, and the sun takes its time in it. */
const WAY: readonly (readonly [gone: number, hour: number])[] = [[0, 0], [0.1, 0.07], [0.26, 0.24], [0.36, 0.335], [0.42, 0.352], [0.54, 0.46], [0.63, 0.572], [0.7, 0.588], [0.84, 0.76], [1, 1]];
export function hourAt(gone: number): number {
  let i = 0;
  while (i < WAY.length - 2 && gone > WAY[i + 1]![0]) i++;
  const [a, b] = [WAY[i]!, WAY[i + 1]!];
  return lerp(a[1], b[1], clamp01((gone - a[0]) / (b[0] - a[0])));
}

/** The hour in the menus: the evening, with moonlight on the gate. */
export const MENU_HOUR = 0.05;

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

const COLORS = ['zenith', 'middle', 'horizon', 'glow', 'veil', 'fill', 'dawn', 'moon', 'key', 'deep'] as const;
const AMOUNTS = ['clock', 'glowing', 'clear', 'shafts', 'mist', 'stars', 'flies'] as const;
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

/** Where something stands on its way at an hour of the clock: degrees to the right of straight ahead, and over the horizon. */
function onItsWay(path: readonly (readonly [clock: number, bearing: number, up: number])[], clock: number): readonly [side: number, up: number] {
  let i = 0;
  while (i < path.length - 2 && clock > path[i + 1]![0]) i++;
  const [a, b] = [path[i]!, path[i + 1]!];
  const t = (clock - a[0]) / (b[0] - a[0]);
  return [sideOf(lerp(a[1], b[1], t)), lerp(a[2], b[2], t)];
}
export const moonAt = (clock: number): readonly [side: number, up: number] => onItsWay(MOON_PATH, clock);
export const venusAt = (clock: number): readonly [side: number, up: number] => onItsWay(VENUS_PATH, clock);
export const sunAt = (clock: number): readonly [side: number, up: number] => onItsWay(SUN_PATH, clock);

/**
 * How much of each picture of sunlight belongs to an hour of the clock: of the mist with the sun in the gate, of the
 * morning, whose light comes through the trees on the right, and of the afternoon.
 */
export function sunShares(clock: number): readonly [gate: number, morning: number, late: number] {
  const gate = ease(30.35, 30.8, clock) * (1 - ease(31.05, 32.3, clock));
  const morning = ease(31.3, 33.2, clock) * (1 - ease(34.8, 37, clock));
  return [gate, morning, ease(34.6, 36.8, clock)];
}

/** The pole of the sky, about which it turns. */
export const POLE = skyDirection(-BEARING, EARTH.lat);
/** How far the stars have turned since a run began, when the clock there shows `clock` (hours). */
export const skyTurned = (clock: number, out = new Quaternion()): Quaternion => out.setFromAxisAngle(POLE, -(clock - NIGHT.clock) * 15.041 * RAD);
