import { clamp01, ease, lerp, type Rgb } from './hours';
import { BOMBS, type Sheet, SHEETS } from './place';

/**
 * The bombs beyond the skyline, as numbers: where one goes off, how its light swells and goes out, how its cloud grows, and
 * when its blast has run through the city and reaches the viewer. Pure numbers with a chance of their own, so that tests can
 * follow them.
 */

export type Kind = 'great' | 'other';

export interface Burst {
  /** Whether this place is taken; the clouds behind the board's sides are few. */
  there: boolean;
  kind: Kind;
  /** Seconds since it went off. */
  age: number;
  /** On which side of the board; the light on the city is drawn for one place on either side. */
  right: boolean;
  /** Degrees to the right of straight ahead, metres away, and degrees from the horizon to the top of its picture. */
  side: number;
  far: number;
  tall: number;
  /** How much light it gives (1: the great one). */
  strength: number;
  /** Turned round, so that its lit side looks to the sun. */
  turned: boolean;
  /** It makes room for others: how much of it is left (1: all of it). */
  going: boolean;
  left: number;
}

/** How many clouds there can be at once, how many of them may stay, and how long one takes that makes room (seconds). */
export const CLOUDS = 6;
const [STAY, LEAVES] = [3, 6];

/** A cloud's whole life (seconds): after so many it thins out, and then it is gone. */
const LIFE = { thins: 78, gone: 118 } as const;
/** Seconds after which the simulated cloud has come nearly to rest. */
const GROWS = 17;

/**
 * How bright a bomb burns, 0..1: it swells for more than a second, burns, and goes out slowly. There is no flash.
 * `gentle`: slower still and dimmer, for who asked for less.
 */
export function swell(age: number, gentle = false): number {
  if (age <= 0) return 0;
  const rise = gentle ? 2.6 : 1.15;
  const up = 1 - Math.exp(-2.2 * (age / rise) ** 2);
  return (up / (1 + (Math.max(0, age - rise) / 5.2) ** 1.7)) * (gentle ? 0.62 : 1) * ease(75, 45, age);
}

/** The colour of its light: nearly white, then yellow, orange and a dark red. */
export function heatOf(age: number): Rgb {
  const v = 2.5 * Math.exp(-Math.max(0, age) / 8) + 0.3;
  return [1, 0.42 * v ** 0.55, 0.1 * v ** 1.3];
}

/** Which picture of its sheet a cloud shows at this age; whole numbers are pictures, between them it is on its way. */
export function pictureOf(age: number, sheet: Sheet): number {
  const done = clamp01((1 - Math.exp(-Math.max(0, age) / GROWS)) * 1.035);
  return (sheet.frames - 1) * done ** (1 / sheet.early);
}
/** How high its fire stands over the horizon (degrees), as it was measured in the simulated pictures. */
export function fireOf(age: number, kind: Kind, tall: number): number {
  const steps = SHEETS[kind].steps * clamp01((1 - Math.exp(-Math.max(0, age) / GROWS)) * 1.035);
  return tall * (0.1 + 0.6 * (1 - Math.exp(-((steps / 145) ** 1.5))));
}
/** How much each of the three heights counts from which the light on the city is drawn. */
export function heightsOf(up: number): readonly [low: number, middle: number, high: number] {
  const [a, b, c] = BOMBS.heights.map((h) => h.up) as [number, number, number];
  if (up < b) {
    const t = clamp01((up - a) / (b - a));
    return [1 - t, t, 0];
  }
  const t = clamp01((up - b) / (c - b));
  return [0, 1 - t, t];
}
/** How much of a cloud there is, and how far it has spread by itself after its pictures have ended. */
export const thereOf = (age: number): number => ease(0, 0.35, age) * ease(LIFE.gone, LIFE.thins, age);
export const spreadOf = (age: number): number => 1 + 0.22 * clamp01((age - 30) / 90);

/** The blast runs through the city from here (metres away), and sets out so many seconds after the light. */
const FRONT = { from: 3600, after: 3.1, speed: 740 } as const;
/** Seconds until the blast is here. */
export const arrivalOf = (burst: Pick<Burst, 'far'>): number => FRONT.after + FRONT.from / FRONT.speed + Math.max(0, burst.far - 11_000) / 4000;
/** How far from the viewer it is (metres; less than nothing: it has gone by). */
export const frontOf = (burst: Pick<Burst, 'age' | 'far'>): number => (arrivalOf(burst) - burst.age) * FRONT.speed;

/** Seconds between two bombs that go off by themselves: while the sun is there, and in the rain. */
const PAUSE = { dry: [30, 46], wet: [52, 84] } as const;
/** Seconds a great cloud has its side for itself. */
const ALONE = 17;
/** Degrees from the horizon to the top of a cloud's picture: a great one, and the smaller ones, from the smallest to the largest. */
const TALL = { great: 22, other: [9.5, 14] } as const;
/** The roof on the right hides the foot of what stands behind it (degrees to the right, from here to there): a cloud there is so much taller. */
const ROOF = { from: 24, to: 38, more: 2.5 } as const;

export class Bombs {
  readonly all: Burst[] = Array.from({ length: CLOUDS }, () => ({ there: false, kind: 'other', age: 0, right: false, side: 0, far: 1, tall: 1, strength: 0, turned: false, going: false, left: 1 }));
  private wait = 20;
  private left = false;

  constructor(private readonly lot: () => number) {}

  /** As it is when somebody comes here: two clouds stand, old and still glowing. */
  settle(): void {
    for (const b of this.all) b.there = false;
    this.put('great', { right: false, age: 24 });
    this.put('other', { right: true, age: 46, large: 0.3 });
    this.wait = 14;
  }
  /** A run begins: in the dark under the smoke an old cloud glows at the right, and in a few seconds the first bomb lights up everything. */
  begin(): void {
    for (const b of this.all) b.there = false;
    this.put('other', { right: true, age: 27, large: 0.5 });
    this.left = false;
    this.wait = 4.5;
  }

  /** `wet`: how much it rains; `pace` 0..1: how often they go off by themselves (0 never). Gives back what goes off now. */
  update(dt: number, wet: number, pace = 1): Burst | undefined {
    for (const b of this.all) {
      if (!b.there) continue;
      b.age += dt;
      if (b.going) b.left -= dt / LEAVES;
      if (b.age > LIFE.gone || b.left <= 0) b.there = false;
    }
    // Who clears line after line gets one bomb after the other: the oldest clouds thin out then, and none is ever gone at once.
    const staying = this.all.filter((b) => b.there && !b.going).sort((a, b) => b.age - a.age);
    for (let k = 0; k < staying.length - STAY; k++) staying[k]!.going = true;
    if (pace <= 0) return undefined;
    this.wait -= dt * pace;
    if (this.wait > 0) return undefined;
    const rest = (k: 0 | 1): number => lerp(PAUSE.dry[k], PAUSE.wet[k], clamp01(wet));
    this.wait = rest(0) + (rest(1) - rest(0)) * this.lot();
    this.left = !this.left;
    return this.setOff(this.left || this.lot() < 0.25 ? 'great' : 'other');
  }

  /** One goes off: a great one where there is room for it, smaller ones between and beside the clouds that stand. `size` 0..1: how large a smaller one is. */
  setOff(kind: Kind, size = this.lot()): Burst {
    if (kind === 'great') {
      // The side whose last great one is older; while both are young, a smaller one goes off instead.
      const young = (right: boolean): number => Math.min(...this.all.filter((b) => b.there && b.right === right && b.kind === 'great').map((b) => b.age), 1e4);
      const right = young(true) === young(false) ? this.lot() < 0.35 : young(true) > young(false);
      if (young(right) > ALONE) return this.put('great', { right });
    }
    const sides = Array.from({ length: 14 }, (_, k) => (k % 2 ? 1 : -1) * (21.5 + 15 * this.lot()));
    const room = (side: number): number => Math.min(...this.all.filter((b) => b.there).map((b) => Math.abs(b.side - side) - 0.3 * b.tall * ease(LIFE.gone, LIFE.thins, b.age)), 12);
    const side = sides.reduce((best, s) => (room(s) > room(best) ? s : best));
    return this.put('other', { right: side > 0, side, large: clamp01(size) });
  }

  /** `large` 0..1: how large a smaller one is. */
  private put(kind: Kind, o: { readonly right: boolean; readonly side?: number; readonly large?: number; readonly age?: number }): Burst {
    // A free place, or the one of the cloud of which least is left.
    const b = this.all.find((x) => !x.there) ?? this.all.reduce((a, x) => (x.left < a.left || (x.left === a.left && x.age > a.age) ? x : a));
    const home = o.right ? BOMBS.right : BOMBS.left;
    b.there = true;
    b.going = false;
    b.left = 1;
    b.kind = kind;
    b.age = o.age ?? 0;
    b.right = o.right;
    b.side = o.side ?? home.side + (o.right ? 1 : -1) + 2 * (this.lot() - 0.5);
    const large = o.large ?? 0.5;
    const behind = b.side > ROOF.from && b.side < ROOF.to;
    b.tall = kind === 'great' ? TALL.great : lerp(TALL.other[0], TALL.other[1], large) + (behind ? ROOF.more : 0);
    b.far = kind === 'great' ? home.far : home.far + 9000 * (1 - large);
    b.strength = kind === 'great' ? 1 : 0.2 + 0.32 * large;
    // The sun stands between the two sides: the pictures are lit from the right.
    b.turned = b.side > 21;
    return b;
  }

  /** All their light on one side: how much of it comes from each of the three heights, each with its colour; written into `out` (nine numbers). */
  light(right: boolean, gentle: boolean, out: number[]): void {
    out.fill(0);
    for (const b of this.all) {
      if (!b.there || b.right !== right) continue;
      const bright = swell(b.age, gentle) * b.strength * ease(0, 1, b.left);
      if (bright < 1e-4) continue;
      const [color, parts] = [heatOf(b.age), heightsOf(fireOf(b.age, b.kind, b.tall))];
      for (let h = 0; h < 3; h++) for (let c = 0; c < 3; c++) out[h * 3 + c] = out[h * 3 + c]! + bright * parts[h]! * color[c]!;
    }
  }
}

// ---------------------------------------------------------------- lightning

/** Brightness of a stroke of lightning `t` seconds after it began: every return stroke at once and down again, over a glow that lasts. `gentle`: one soft swell. */
export function boltLight(t: number, strokes: readonly number[], gentle = false): number {
  if (t < 0) return 0;
  if (gentle) return (1 - Math.exp(-t / 0.12)) * Math.exp(-t / 0.6) * 0.7;
  let v = 0;
  for (const [i, s] of strokes.entries()) if (t >= s) v = Math.max(v, (i ? 0.8 : 1) * (Math.exp(-(t - s) / 0.06) + 0.34 * Math.exp(-(t - s) / 0.34)));
  return Math.min(1, v);
}

export interface Strike {
  /** Which of the three places in the clouds it runs through (drawn by `build-skyline.ts`). */
  readonly place: 0 | 1 | 2;
  readonly energy: number;
  readonly strokes: readonly number[];
  /** Whether it comes down behind the skyline, where (degrees to the right of straight ahead), and the chance its way is made of. */
  readonly ground: boolean;
  readonly side: number;
  readonly seed: number;
  age: number;
}
/** Where the three places are: degrees to the right of straight ahead, and how many kilometres away. */
export const PLACES = [
  { side: -33, far: 2.6 },
  { side: 32, far: 2.2 },
  { side: -14, far: 4.4 },
] as const;

/** Lightning inside the clouds: by chance, never more than three strokes in a second, and never two strikes in one. */
export class Lightning {
  now: Strike | undefined;
  private wait = 4;

  constructor(private readonly lot: () => number) {}

  /** `rate`: strikes a minute. Gives back the one that begins now. */
  update(dt: number, rate: number, gentle = false): Strike | undefined {
    if (this.now) {
      this.now.age += dt;
      if (this.now.age > 2.4) this.now = undefined;
    }
    if (rate < 0.05) return undefined;
    this.wait -= dt;
    if (this.wait > 0 || (this.now && this.now.age < (gentle ? 2.4 : 1.5))) return undefined;
    this.wait = Math.max(gentle ? 2.6 : 1.5, -Math.log(1 - 0.995 * this.lot()) * (60 / (rate * (gentle ? 0.5 : 1))));
    return this.strike(0.35 + 0.65 * this.lot(), gentle);
  }
  strike(energy: number, gentle = false): Strike {
    const many = gentle ? 1 : 1 + Math.floor(2.999 * this.lot());
    const strokes: number[] = [0];
    for (let k = 1; k < many; k++) strokes.push(strokes[k - 1]! + 0.06 + 0.13 * this.lot());
    const place = Math.min(2, Math.floor(3 * this.lot())) as 0 | 1 | 2;
    // The strong ones come down, where the board and its numbers leave room for them.
    const ground = place < 2 && energy > 0.5;
    return (this.now = { place, energy, strokes, ground, side: (place ? 1 : -1) * (23 + 8 * this.lot()), seed: Math.floor(1e6 * this.lot()), age: 0 });
  }
  /** How bright each of the three places is now. */
  light(gentle: boolean, out: [number, number, number]): number {
    out[0] = out[1] = out[2] = 0;
    if (!this.now) return 0;
    const v = boltLight(this.now.age, this.now.strokes, gentle) * this.now.energy;
    out[this.now.place] = v;
    return v;
  }
}
