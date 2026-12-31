import { Color, Quaternion, Vector3 } from 'three/webgpu';
import { z, zColor } from '@game/sdk';
import { DAYS, KEYS, STARS_A_DAY, poleWay, seenWay, sunWay, type Way } from './place';

/**
 * Nine days at the south pole of the Moon, as a row of small palettes: how strong the light of the Earth and of the sun
 * is, as a camera would show it whose shutter closes a little when the sun arrives. Between two of them everything is
 * mixed. A run begins under a full Earth, all in blue; the first sun finds the far rim when a third of it is over, then
 * peak after peak, and at the end the shadows are a day's ride long.
 */

const RAD = Math.PI / 180;
export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const ease = (from: number, to: number, v: number): number => {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};
/** The value at `x` of a course of points, straight between them. */
export function along(course: readonly (readonly [number, number])[], x: number): number {
  let i = 0;
  while (i < course.length - 2 && x > course[i + 1]![0]) i++;
  const [a, b] = [course[i]!, course[i + 1]!];
  return lerp(a[1], b[1], clamp01((x - a[0]) / (b[0] - a[0])));
}

export const hourSchema = z.object({
  /** When: 0 the night, when a run begins .. 1 the day it earns. */
  at: z.number().min(0).max(1),
  /** The light of the Earth and what comes from stars and dust, each with its strength. */
  blue: zColor,
  earthlight: z.number().min(0),
  dim: zColor,
  starlight: z.number().min(0),
  /** The sun in the open, and where only its edge looks over a hill. */
  sun: zColor,
  sunlight: z.number().min(0),
  low: zColor,
  /** Light thrown back by lit slopes. */
  back: z.number().min(0),
  /** What shows of stars and Milky Way, and how bright the Earth's face is. */
  stars: z.number().min(0),
  globe: z.number().min(0),
});
export type Hour = z.infer<typeof hourSchema>;

/** The hour of a day of the level's own time. */
export const hourOf = (day: number): number => (day - DAYS[0]) / (DAYS[1] - DAYS[0]);
export const dayOf = (hour: number): number => DAYS[0] + clamp01(hour) * (DAYS[1] - DAYS[0]);

const BLUE = '#6d9dea';
const DIM = '#5b7cc4';
export const HOURS: readonly Hour[] = [
  { at: 0, blue: BLUE, earthlight: 0.62, dim: DIM, starlight: 0.034, sun: '#fff3e2', sunlight: 0.6, low: '#ffc484', back: 0.5, stars: 1, globe: 1.5 },
  { at: hourOf(1.9), blue: BLUE, earthlight: 0.56, dim: DIM, starlight: 0.03, sun: '#fff1dd', sunlight: 0.68, low: '#ffc07c', back: 0.55, stars: 0.92, globe: 1.5 },
  { at: hourOf(3), blue: BLUE, earthlight: 0.44, dim: DIM, starlight: 0.024, sun: '#fff1dd', sunlight: 0.72, low: '#ffc282', back: 0.6, stars: 0.74, globe: 1.45 },
  { at: hourOf(4.4), blue: BLUE, earthlight: 0.34, dim: DIM, starlight: 0.018, sun: '#fff2e2', sunlight: 0.74, low: '#ffcfa0', back: 0.6, stars: 0.56, globe: 1.4 },
  { at: hourOf(6.4), blue: BLUE, earthlight: 0.28, dim: DIM, starlight: 0.014, sun: '#fff5e9', sunlight: 0.8, low: '#ffe6cc', back: 0.55, stars: 0.46, globe: 1.35 },
  { at: 1, blue: BLUE, earthlight: 0.24, dim: DIM, starlight: 0.012, sun: '#fff8f0', sunlight: 0.86, low: '#fff0e0', back: 0.5, stars: 0.42, globe: 1.3 },
];

/** Which day it is when so much of the run is over (0..1): the first third belongs to the Earth, at two thirds the near hills stand in the sun. */
const WAY: readonly (readonly [gone: number, day: number])[] = [[0, -0.2], [0.1, 0.45], [0.34, 1.9], [0.5, 2.95], [0.6, 3.7], [0.72, 4.9], [0.86, 6.5], [1, 8.6]];
export const hourAt = (gone: number): number => hourOf(along(WAY, gone));

/** The hour in the menus: the sun lies on the near hills, the plain under the Earth is still blue. */
export const MENU_HOUR = hourOf(3.75);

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

const COLORS = ['blue', 'dim', 'sun', 'low'] as const;
const AMOUNTS = ['back', 'stars', 'globe'] as const;
/** The colours that are light: they already have their strength in them. */
const STRENGTH = { blue: 'earthlight', dim: 'starlight', sun: 'sunlight', low: 'sunlight' } as const;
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
      now[n].set(lerp(p.r, q.r, t), lerp(p.g, q.g, t), lerp(p.b, q.b, t)).multiplyScalar(lerp(a[STRENGTH[n]], b[STRENGTH[n]], t));
    }
    for (const n of AMOUNTS) amount[n] = lerp(a[n], b[n], t);
  }
}

const vector = (w: Way, out: Vector3): Vector3 => out.set(w[0], w[1], w[2]);
/** Towards the sun on a day, as the viewer sees it. */
export const sunDirection = (day: number, out = new Vector3()): Vector3 => vector(seenWay(sunWay(day)), out);

/** The pole over which the sky turns here, as the viewer sees it. */
export const POLE = vector(seenWay([0, 0, 1]), new Vector3());
/** How far the stars have turned since the noon this level counts from. */
export const skyTurned = (day: number, out = new Quaternion()): Quaternion => out.setFromAxisAngle(POLE, day * STARS_A_DAY * RAD);

/** Which two of the known hours lie round a day, and how far it is from the first to the second. */
export function keysAt(day: number): { readonly first: number; readonly part: number } {
  const at = clamp01(hourOf(day)) * (KEYS - 1);
  const first = Math.min(KEYS - 2, Math.floor(at));
  return { first, part: at - first };
}

/** The same as the share of each of them. */
export function keyShares(day: number, out: number[] = new Array<number>(KEYS).fill(0)): number[] {
  const { first, part } = keysAt(day);
  out.fill(0);
  out[first] = 1 - part;
  out[first + 1] = part;
  return out;
}

/** How much of each of the three pictures of thrown-back light belongs to a day; before the first slope is lit, nothing. */
export function bounceShares(day: number, bounces: readonly number[], out = new Vector3()): Vector3 {
  const share = bounces.map((b, i) => {
    const [before, after] = [bounces[i - 1], bounces[i + 1]];
    if (day <= b) return before === undefined ? 1 : clamp01((day - before) / (b - before));
    return after === undefined ? 1 : clamp01((after - day) / (after - b));
  });
  return out.set(share[0]!, share[1]!, share[2]!).multiplyScalar(ease(0.9, 2.6, day));
}

/** From the viewer's own frame to that of the pole, for the shaders: the picture of the Milky Way lies in it. */
export const toPole = (): readonly [Vector3, Vector3, Vector3] => {
  const [x, y, z] = [poleWay([1, 0, 0]), poleWay([0, 1, 0]), poleWay([0, 0, 1])];
  return [new Vector3(x[0], y[0], z[0]), new Vector3(x[1], y[1], z[1]), new Vector3(x[2], y[2], z[2])];
};

/** A colour as light, in the numbers a shader takes. */
export const colorOf = (hex: string): Vector3 => {
  const c = new Color(hex);
  return new Vector3(c.r, c.g, c.b);
};
