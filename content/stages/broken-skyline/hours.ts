/**
 * The day of this city, told in seconds played: fires under thick smoke, a red sun that comes out of it, clouds that gather,
 * the first drops after two and a half minutes, black rain in which the sun goes down, a night with lightning in the clouds,
 * and much later a grey morning, after which the sun stands in the smoke again.
 *
 * All colours are light as it is (linear), before the film sees it (`filmed` in `nodes.ts`): how bright things are to each other is
 * right, and one number for the whole picture makes it brighter or darker. Pure numbers, no three.js.
 */

export type Rgb = readonly [r: number, g: number, b: number];

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const ease = (from: number, to: number, v: number): number => {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

export interface Moment {
  /** Seconds since the run began. */
  readonly at: number;
  /** How high the sun stands (degrees), what it throws on things, and its face in the smoke. */
  readonly up: number;
  readonly sun: Rgb;
  readonly face: Rgb;
  /** What the open sky throws on things, and the glow over the horizon. */
  readonly sky: Rgb;
  readonly glow: Rgb;
  /** The sky behind the clouds, overhead and at the horizon: this is also what the distance turns everything into. */
  readonly zenith: Rgb;
  readonly horizon: Rgb;
  /** What lights the clouds from above and from below. */
  readonly above: Rgb;
  readonly below: Rgb;
  /** Metres of air that hide a thing by two thirds, and how much of the light hangs in it. */
  readonly clear: number;
  readonly air: number;
  /** How far the low clouds have come (0..1), how wet the streets are (0..1), the rain (1: heavy), the wind (0..1), lightnings a minute. */
  readonly storm: number;
  readonly wet: number;
  readonly rain: number;
  readonly wind: number;
  readonly bolts: number;
  /** The sickly light in the puddles, falling ash, and how high the fires burn. */
  readonly sick: number;
  readonly ash: number;
  readonly fires: number;
}

/** The sun in the smoke, after a minute: what the day comes back to. */
const AMBER = {
  up: 9, sun: [2.9, 1.06, 0.36], face: [3.4, 0.14, 0.014], sky: [0.15, 0.132, 0.14], glow: [0.15, 0.074, 0.043], zenith: [0.06, 0.044, 0.042], horizon: [0.2, 0.1, 0.058],
  above: [0.085, 0.07, 0.074], below: [0.06, 0.03, 0.018], clear: 1500, air: 0.15, storm: 0, wet: 0, rain: 0, wind: 0.3, bolts: 0, sick: 0, ash: 1, fires: 1,
} as const;

export const DAY: readonly Moment[] = [
  { at: 0, up: 9.6, sun: [0.12, 0.03, 0.008], face: [0.6, 0.035, 0.004], sky: [0.045, 0.043, 0.052], glow: [0.07, 0.036, 0.022], zenith: [0.01, 0.0095, 0.011], horizon: [0.045, 0.026, 0.019], above: [0.02, 0.02, 0.024], below: [0.05, 0.024, 0.013], clear: 1300, air: 0.6, storm: 0, wet: 0, rain: 0, wind: 0.25, bolts: 0, sick: 0, ash: 1, fires: 1.15 },
  { at: 22, up: 9.5, sun: [0.5, 0.15, 0.05], face: [1.6, 0.1, 0.012], sky: [0.075, 0.068, 0.076], glow: [0.09, 0.045, 0.027], zenith: [0.025, 0.019, 0.019], horizon: [0.09, 0.046, 0.029], above: [0.04, 0.034, 0.038], below: [0.06, 0.029, 0.016], clear: 1300, air: 0.45, storm: 0, wet: 0, rain: 0, wind: 0.28, bolts: 0, sick: 0, ash: 1, fires: 1.1 },
  { at: 60, ...AMBER },
  { at: 122, ...AMBER, up: 7.2, sun: [2.9, 0.98, 0.31], face: [3.3, 0.125, 0.012], storm: 0.12, wind: 0.42 },
  { at: 150, up: 5.9, sun: [2.9, 0.9, 0.27], face: [3.2, 0.11, 0.01], sky: [0.128, 0.112, 0.122], glow: [0.16, 0.074, 0.043], zenith: [0.045, 0.034, 0.034], horizon: [0.165, 0.08, 0.047], above: [0.07, 0.06, 0.066], below: [0.05, 0.026, 0.016], clear: 1250, air: 0.25, storm: 0.4, wet: 0.04, rain: 0.14, wind: 0.5, bolts: 0, sick: 0, ash: 0.7, fires: 1 },
  { at: 190, up: 4.2, sun: [3, 0.86, 0.24], face: [3.1, 0.095, 0.008], sky: [0.112, 0.09, 0.094], glow: [0.18, 0.076, 0.042], zenith: [0.03, 0.024, 0.026], horizon: [0.13, 0.062, 0.04], above: [0.055, 0.05, 0.058], below: [0.042, 0.022, 0.014], clear: 1100, air: 0.28, storm: 0.74, wet: 0.45, rain: 0.55, wind: 0.6, bolts: 0.6, sick: 0, ash: 0.35, fires: 0.95 },
  { at: 240, up: 1.9, sun: [3.2, 0.84, 0.21], face: [3, 0.08, 0.006], sky: [0.122, 0.086, 0.082], glow: [0.22, 0.08, 0.042], zenith: [0.022, 0.018, 0.021], horizon: [0.11, 0.05, 0.035], above: [0.046, 0.044, 0.053], below: [0.036, 0.02, 0.013], clear: 1000, air: 0.3, storm: 0.93, wet: 0.88, rain: 0.95, wind: 0.75, bolts: 2, sick: 0, ash: 0.12, fires: 0.92 },
  { at: 292, up: -1.5, sun: [2.4, 0.52, 0.14], face: [1.4, 0.05, 0.005], sky: [0.104, 0.066, 0.062], glow: [0.24, 0.07, 0.038], zenith: [0.014, 0.0135, 0.017], horizon: [0.07, 0.034, 0.031], above: [0.04, 0.041, 0.052], below: [0.034, 0.019, 0.013], clear: 860, air: 0.5, storm: 1, wet: 1, rain: 1.15, wind: 0.85, bolts: 5, sick: 0.05, ash: 0.03, fires: 0.92 },
  { at: 365, up: -7, sun: [0.4, 0.07, 0.02], face: [0, 0, 0], sky: [0.068, 0.066, 0.076], glow: [0.05, 0.028, 0.02], zenith: [0.008, 0.0092, 0.0112], horizon: [0.022, 0.022, 0.0245], above: [0.07, 0.086, 0.112], below: [0.022, 0.0125, 0.008], clear: 720, air: 0.45, storm: 1, wet: 1, rain: 1.3, wind: 0.95, bolts: 8, sick: 0.15, ash: 0, fires: 0.9 },
  { at: 540, up: -14, sun: [0, 0, 0], face: [0, 0, 0], sky: [0.062, 0.072, 0.088], glow: [0.036, 0.023, 0.017], zenith: [0.0075, 0.009, 0.011], horizon: [0.017, 0.0195, 0.0225], above: [0.074, 0.094, 0.122], below: [0.016, 0.0095, 0.006], clear: 700, air: 0.36, storm: 1, wet: 1, rain: 1, wind: 0.65, bolts: 5, sick: 0.35, ash: 0, fires: 0.9 },
  { at: 620, up: -14, sun: [0, 0, 0], face: [0, 0, 0], sky: [0.046, 0.055, 0.06], glow: [0.03, 0.02, 0.013], zenith: [0.0085, 0.0105, 0.0115], horizon: [0.016, 0.019, 0.0195], above: [0.06, 0.08, 0.092], below: [0.016, 0.0095, 0.006], clear: 640, air: 0.4, storm: 0.92, wet: 1, rain: 0.1, wind: 0.3, bolts: 1.5, sick: 0.75, ash: 0, fires: 0.95 },
  { at: 705, up: -14, sun: [0, 0, 0], face: [0, 0, 0], sky: [0.044, 0.056, 0.058], glow: [0.028, 0.02, 0.013], zenith: [0.0085, 0.0115, 0.0115], horizon: [0.0155, 0.02, 0.0195], above: [0.056, 0.082, 0.088], below: [0.016, 0.0095, 0.006], clear: 620, air: 0.4, storm: 0.8, wet: 0.95, rain: 0, wind: 0.18, bolts: 0.5, sick: 1, ash: 0.1, fires: 1 },
  { at: 800, up: 9.5, sun: [0.06, 0.05, 0.042], face: [0.16, 0.1, 0.07], sky: [0.17, 0.172, 0.17], glow: [0.05, 0.042, 0.036], zenith: [0.065, 0.068, 0.072], horizon: [0.12, 0.118, 0.11], above: [0.15, 0.15, 0.15], below: [0.05, 0.036, 0.028], clear: 950, air: 0.38, storm: 0.45, wet: 0.6, rain: 0, wind: 0.2, bolts: 0, sick: 0.3, ash: 0.5, fires: 1 },
  { at: 870, ...AMBER, wet: 0.1 },
];

/** After the grey morning the day goes on from here. */
export const AGAIN = 60;
const END = DAY.at(-1)!.at;
/** Seconds since the run began as a moment of the day. */
export const momentOf = (seconds: number): number => (seconds <= END ? seconds : AGAIN + ((seconds - END) % (END - AGAIN)));

/** The moment in the menus, and the one a run has reached when its goal has: the black rain. */
export const MENU = 100;
export const WHOLE = 430;

/**
 * The clock. It counts the seconds of a run; where a run has a goal and is further on than that, it hurries after it without
 * ever jumping. Only when somebody looks at another part of a run, as the tools do, it is there at once.
 */
export class DoomClock {
  /** Seconds since the run began, and the moment of the day they stand for. */
  seconds = MENU;
  moment = MENU;
  /** True in the update in which a run began. */
  begins = false;
  private light = 1;
  private runs = false;
  private target = MENU;
  private first = true;

  update(dt: number, game: { readonly progress: number; readonly daylight?: number | undefined }): number {
    const light = game.daylight ?? 1;
    // Within a run the game's own light only grows: when it falls, a new one has begun.
    this.begins = light < this.light - 1e-4;
    if (this.begins) this.runs = true;
    this.light = light;
    const step = Math.max(0, dt);
    // What the game's light says of the run, in case this world was built in the middle of it.
    const known = 0.5 * (0.5 - Math.sin(Math.asin(1 - 2 * clamp01(light)) / 3));
    const plays = this.runs || game.progress > 0;
    const target = plays ? WHOLE * Math.max(game.progress, this.runs ? 0 : known) : MENU;
    if (this.begins) this.seconds = 0;
    else if (this.first || !plays || Math.abs(target - this.target) > 120) this.seconds = target;
    else this.seconds += step * (1 + Math.min(11, Math.max(0, target - this.seconds) / 12));
    this.target = target;
    this.first = false;
    return (this.moment = momentOf(this.seconds));
  }
}

const COLORS = ['sun', 'face', 'sky', 'glow', 'zenith', 'horizon', 'above', 'below'] as const;
const AMOUNTS = ['up', 'clear', 'air', 'storm', 'wet', 'rain', 'wind', 'bolts', 'sick', 'ash', 'fires'] as const;
export type DayColor = (typeof COLORS)[number];
export type DayAmount = (typeof AMOUNTS)[number];

/** The day at one moment. */
export class Palette {
  readonly now = Object.fromEntries(COLORS.map((n) => [n, [0, 0, 0]])) as unknown as Record<DayColor, [number, number, number]>;
  readonly amount = Object.fromEntries(AMOUNTS.map((n) => [n, 0])) as Record<DayAmount, number>;

  constructor(private readonly day: readonly Moment[] = DAY) {
    this.set(MENU);
  }
  set(moment: number): void {
    const { day, now, amount } = this;
    let i = 0;
    while (i < day.length - 2 && moment > day[i + 1]!.at) i++;
    const [a, b] = [day[i]!, day[i + 1]!];
    const t = clamp01((moment - a.at) / (b.at - a.at));
    for (const n of COLORS) for (let c = 0; c < 3; c++) now[n][c] = lerp(a[n][c]!, b[n][c]!, t);
    for (const n of AMOUNTS) amount[n] = lerp(a[n], b[n], t);
  }
}

/** How much of each of the two pictures of sunlight belongs to a sun so high (degrees): none when it is down. */
export function sunShares(up: number): readonly [high: number, low: number] {
  const t = clamp01((up - 2.6) / (9 - 2.6));
  const there = ease(-0.8, 1.6, up);
  return [t * there, (1 - t) * there];
}
/** And of the two on the clouds: the sun over them, and the one that lights them from below when it is nearly gone. */
export function duskShares(up: number): readonly [sun: number, dusk: number] {
  const low = ease(6.5, 1.2, up);
  return [(1 - low) * ease(-0.5, 2.5, up), low * ease(-9, -1.5, up)];
}
