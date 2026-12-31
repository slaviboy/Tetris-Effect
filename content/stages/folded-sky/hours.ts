import { Color, Quaternion, Vector3, Vector4 } from 'three/webgpu';
import { z, zColor } from '@game/sdk';
import { BEARING, EARTH, MOONS, NIGHT, SUNS } from './place';

/**
 * From a quarter to six to half past nine on an October morning over Crater Lake, as a row of small palettes: what sky,
 * folds and water look like, written as the screen should show them. Between two hours everything is mixed. The viewer
 * looks away from the sunrise: the full moon goes down ahead of them, the shadow of the earth sinks after it, and the
 * first sun comes over their shoulder onto the far rim. All light of this world comes from here.
 */

const RAD = Math.PI / 180;
export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const ease = (from: number, to: number, v: number): number => {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

export const hourSchema = z.object({
  /** When: 0 the night, when a run begins .. 1 the morning it earns; and the clock there (hours), by which sun, moon and stars go. */
  at: z.number().min(0).max(1),
  clock: z.number(),
  /** The sky ahead: overhead, half way down, low over the rim and at the horizon; the rosy band over the earth's shadow; and the horizon behind the viewer, where the sun comes up. */
  zenith: zColor,
  upper: zColor,
  low: zColor,
  base: zColor,
  belt: zColor,
  rosy: z.number().min(0).max(1),
  warm: zColor,
  /** What the distance makes of the land. */
  veil: zColor,
  /** The folds of high cloud: their crests, and what lies in their shade. */
  crest: zColor,
  shade: zColor,
  /** The water where one looks into it, and over the shallows along the shores. */
  deep: zColor,
  shallow: zColor,
  /** The light of the open sky, of the red before the sun, of the moon and of the sun, each with its strength. */
  fill: zColor,
  open: z.number().min(0),
  dawn: zColor,
  red: z.number().min(0),
  moon: zColor,
  moonlight: z.number().min(0),
  key: zColor,
  strength: z.number().min(0),
  /** What still shines of the stars, and how much of the sky the folds take. */
  stars: z.number().min(0).max(1),
  folds: z.number().min(0).max(1),
});
export type Hour = z.infer<typeof hourSchema>;

export const HOURS: readonly Hour[] = [
  { at: 0, clock: 5.75, zenith: '#050a20', upper: '#0a1736', low: '#1a2c52', base: '#2b4066', belt: '#2b4066', rosy: 0, warm: '#26365a', veil: '#22345a', crest: '#90a8d8', shade: '#16244a', deep: '#030a1c', shallow: '#071c2e', fill: '#a2c1ff', open: 0.23, dawn: '#ffc7d8', red: 0, moon: '#d2e0ff', moonlight: 1.7, key: '#ffb176', strength: 0, stars: 1, folds: 0.42 },
  { at: 0.2, clock: 6.4, zenith: '#081333', upper: '#132854', low: '#2b4678', base: '#44609a', belt: '#4a5f98', rosy: 0.15, warm: '#6a5c86', veil: '#34507e', crest: '#9ab0e2', shade: '#22356a', deep: '#04102c', shallow: '#0a2a40', fill: '#a4c0ff', open: 0.3, dawn: '#ffb9c4', red: 0.14, moon: '#d2e0ff', moonlight: 1.35, key: '#ffb176', strength: 0, stars: 0.8, folds: 0.5 },
  { at: 0.36, clock: 6.85, zenith: '#142e6c', upper: '#30549c', low: '#6680bc', base: '#7a92c4', belt: '#a894c4', rosy: 0.6, warm: '#d08a7c', veil: '#6a80b2', crest: '#c2b0dc', shade: '#46589c', deep: '#07204e', shallow: '#10435e', fill: '#aec6ff', open: 0.42, dawn: '#ffb3b0', red: 0.4, moon: '#ffe6c4', moonlight: 0.5, key: '#ffa868', strength: 0, stars: 0.25, folds: 0.6 },
  { at: 0.48, clock: 7.15, zenith: '#234f9e', upper: '#5682c4', low: '#a8a4ce', base: '#7c92bc', belt: '#e6a4b4', rosy: 0.95, warm: '#ffa877', veil: '#8494bc', crest: '#ffa4a0', shade: '#7a72ac', deep: '#0a3068', shallow: '#17607a', fill: '#b6ccff', open: 0.52, dawn: '#ffb4a2', red: 0.7, moon: '#ffd8a8', moonlight: 0.22, key: '#ffa060', strength: 0, stars: 0.02, folds: 0.7 },
  { at: 0.58, clock: 7.45, zenith: '#2c60b2', upper: '#6c98d6', low: '#c6aed0', base: '#8f9ec2', belt: '#f4a89c', rosy: 1, warm: '#ffb870', veil: '#98a2c6', crest: '#ff9468', shade: '#93749e', deep: '#0b3a7a', shallow: '#1c748a', fill: '#bcd1ff', open: 0.6, dawn: '#ffb795', red: 0.85, moon: '#ffd8a8', moonlight: 0, key: '#ff9a58', strength: 0, stars: 0, folds: 0.75 },
  { at: 0.7, clock: 7.95, zenith: '#2a66bc', upper: '#6aa0e0', low: '#b8c2de', base: '#c0b6c8', belt: '#f0bcae', rosy: 0.7, warm: '#ffd9a0', veil: '#a2b2d2', crest: '#ffc492', shade: '#9a90bc', deep: '#0a4289', shallow: '#228a9c', fill: '#bed4ff', open: 0.62, dawn: '#ffd2b2', red: 0.4, moon: '#ffd8a8', moonlight: 0, key: '#ff9f5c', strength: 3.6, stars: 0, folds: 0.72 },
  { at: 0.84, clock: 8.55, zenith: '#1f5fbe', upper: '#5496e2', low: '#a6c6ea', base: '#ccd8e6', belt: '#e2d4d4', rosy: 0.3, warm: '#fff0d6', veil: '#a4bee0', crest: '#fff6e4', shade: '#a9bade', deep: '#07429a', shallow: '#289fae', fill: '#c0d8ff', open: 0.66, dawn: '#ffecdd', red: 0.12, moon: '#ffffff', moonlight: 0, key: '#ffdab0', strength: 3.6, stars: 0, folds: 0.64 },
  { at: 1, clock: 9.6, zenith: '#1450b4', upper: '#3c84de', low: '#8abaee', base: '#c2dcf2', belt: '#c2dcf2', rosy: 0, warm: '#eef4f8', veil: '#9cc0ea', crest: '#ffffff', shade: '#a4c6f0', deep: '#033f9e', shallow: '#2aaab4', fill: '#c2dbff', open: 0.72, dawn: '#ffffff', red: 0, moon: '#ffffff', moonlight: 0, key: '#fff0dc', strength: 3.3, stars: 0, folds: 0.55 },
];

/** How far the morning has come when so much of the run is over (0..1): the first third belongs to the moon, the first sun lies on the rim at two thirds. */
const WAY: readonly (readonly [gone: number, hour: number])[] = [[0, 0], [0.1, 0.06], [0.34, 0.3], [0.5, 0.48], [0.6, 0.58], [0.72, 0.7], [0.86, 0.84], [1, 1]];
export function hourAt(gone: number): number {
  return along(WAY, gone);
}

/** The value at `x` of a course of points, straight between them. */
export function along(course: readonly (readonly [number, number])[], x: number): number {
  let i = 0;
  while (i < course.length - 2 && x > course[i + 1]![0]) i++;
  const [a, b] = [course[i]!, course[i + 1]!];
  return lerp(a[1], b[1], clamp01((x - a[0]) / (b[0] - a[0])));
}

/** The hour in the menus: the folds are aflame, and the sun has just found the rim. */
export const MENU_HOUR = 0.64;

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

const COLORS = ['zenith', 'upper', 'low', 'base', 'belt', 'warm', 'veil', 'crest', 'shade', 'deep', 'shallow', 'fill', 'dawn', 'moon', 'key'] as const;
const AMOUNTS = ['clock', 'rosy', 'stars', 'folds'] as const;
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

/** How high sun and moon stood over the lake that morning, by the clock (hours, degrees), and which way the moon did (degrees to the right of straight ahead). */
const SUN_UP = [[5.6, -22.8], [6, -18.4], [7, -7.5], [7.3333, -4], [7.6667, -0.4], [8, 3], [8.5, 8], [9.5, 17.3], [10, 21.4]] as const;
const MOON_UP = [[5.5, 19.1], [6, 13.8], [6.3333, 10.4], [6.6667, 6.8], [7, 3.5], [7.3333, 0.1], [7.6667, -3.4]] as const;
const MOON_SIDE = [[5.5, 12], [6, 17], [6.3333, 20.3], [6.6667, 23.6], [7, 26.9], [7.3333, 30.2]] as const;
export const sunUp = (clock: number): number => along(SUN_UP, clock);
export const moonUp = (clock: number): number => along(MOON_UP, clock);
export const moonSide = (clock: number): number => along(MOON_SIDE, clock);
/** Which way the sun stands when it is so high (degrees to the right of straight ahead): behind the viewer's left shoulder. */
export const sunSide = (up: number): number => along(SUNS.map(([side, high]) => [high, side] as const), up);

/** How much of each of the four pictures of sunlight belongs to a sun so high; nothing before it has come up. */
export function sunShares(up: number, out = new Vector4()): Vector4 {
  const share = SUNS.map(([, high], i) => {
    const [before, after] = [SUNS[i - 1]?.[1], SUNS[i + 1]?.[1]];
    if (up <= high) return before === undefined ? 1 : clamp01((up - before) / (high - before));
    return after === undefined ? 1 : clamp01((after - up) / (after - high));
  });
  return out.set(share[0]!, share[1]!, share[2]!, share[3]!).multiplyScalar(ease(-0.5, 1.4, up));
}

/** How much of each of the two pictures of moonlight belongs to a moon so high: the first is the high one. */
export function moonShares(up: number): readonly [number, number] {
  const second = clamp01((MOONS[0][1] - up) / (MOONS[0][1] - MOONS[1][1]));
  const there = ease(-0.4, 2.5, up);
  return [(1 - second) * there, second * there];
}

/** The pole of the sky, about which it turns. */
export const POLE = skyDirection(-BEARING, EARTH.lat);
/** How far the stars have turned since the hour for which their list was made, when the clock there shows `clock` (hours). */
export const skyTurned = (clock: number, out = new Quaternion()): Quaternion => out.setFromAxisAngle(POLE, -(clock - NIGHT.clock) * 15.041 * RAD);
