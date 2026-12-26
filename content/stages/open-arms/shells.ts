import { seeded } from '@game/sdk';
import { VIEWER } from './place';

/**
 * The fireworks of Open Arms as numbers: what kinds of shells there are and how their stars fly, which of them
 * climb at which moment of the game, and the light each throws on the city. No pictures here: `fireworks.ts`
 * draws them, and `shells.test.ts` holds them to what is said here.
 */

const RAD = Math.PI / 180;
export type Color = readonly [number, number, number];
export type Spot = readonly [x: number, y: number, z: number];

export interface Kind {
  /** How fast the air stops its stars (a second), how fast they sink (metres a second, squared), how long they burn (seconds). */
  readonly drag: number;
  readonly fall: number;
  readonly life: number;
  /** Seconds of its way that a star draws behind it, and how much that trail glitters (0..1). */
  readonly trail: number;
  readonly glitter: number;
  /** How thick its stars are drawn. */
  readonly thick: number;
}
export const KINDS = {
  /** A round flower of single stars. */
  peony: { drag: 2.2, fall: 16, life: 2, trail: 0.2, glitter: 0.12, thick: 1.15 },
  /** The same with a tail behind every star. */
  chrysanthemum: { drag: 1.9, fall: 16, life: 2.5, trail: 0.62, glitter: 0.35, thick: 1 },
  /** Long golden hair that hangs in the air and sinks. */
  willow: { drag: 1.3, fall: 21, life: 4.4, trail: 1.55, glitter: 0.8, thick: 0.95 },
  /** A few thick arms that bend over. */
  palm: { drag: 1.45, fall: 25, life: 3, trail: 1.05, glitter: 0.45, thick: 1.2 },
} as const satisfies Record<string, Kind>;
export type KindName = keyof typeof KINDS;

export const COLORS = {
  gold: [1, 0.58, 0.16],
  emerald: [0.08, 1, 0.36],
  sea: [0.14, 0.46, 1],
  silver: [0.95, 0.95, 1],
  ruby: [1, 0.09, 0.14],
  lemon: [1, 0.82, 0.12],
  violet: [0.62, 0.2, 1],
  rose: [1, 0.24, 0.52],
} as const satisfies Record<string, Color>;
export type ColorName = keyof typeof COLORS;

/** How far along its way to the full radius a star has come after `t` seconds (0..1), and how far it has sunk (metres). */
export const spreadAt = (k: Kind, t: number): number => 1 - Math.exp(-k.drag * Math.max(0, t));
export const sunkAt = (k: Kind, t: number): number => (k.fall / k.drag) * (Math.max(0, t) - spreadAt(k, t) / k.drag);

/** The light a burst throws round it: it swells up within a fifth of a second, never at once, and goes with its stars. */
export function glowAt(k: Kind, t: number): number {
  if (t <= 0 || t > k.life) return 0;
  const up = Math.min(1, t / 0.2);
  return up * up * (3 - 2 * up) * Math.exp((-2.1 * Math.max(0, t - 0.2)) / k.life) * Math.min(1, (k.life - t) / (0.25 * k.life));
}

export interface Shell {
  readonly kind: KindName;
  /** Where it bursts and where it was fired (metres from the viewer's eye), and seconds it climbs. */
  readonly at: Spot;
  readonly from: Spot;
  readonly rise: number;
  /** Metres its stars fly. */
  readonly radius: number;
  readonly color: ColorName;
  /** The colour of its heart. */
  readonly heart: ColorName;
}

/** A place `side` degrees right of straight ahead, `away` metres off, `high` metres above the sea. */
export const over = (side: number, away: number, high: number): Spot => [Math.sin(side * RAD) * away, high - VIEWER.high, -Math.cos(side * RAD) * away];

/** Ipanema from the board's left side to Arpoador, a little way out on the water where the barges lie (0..1). */
export function beach(t: number, high: number): Spot {
  const [a, b] = [over(-12.6, 4900, high), over(-41, 5050, high)];
  return [a[0] + (b[0] - a[0]) * t, high - VIEWER.high, a[2] + (b[2] - a[2]) * t];
}

/** Where a shell is fired so that it climbs to `at`: from the water or the ground nearly below. */
const below = (at: Spot, lean: number): Spot => [at[0] + lean * 60, -VIEWER.high + 4, at[2] + 30];

/** What is fired at one moment: a shell, and how many seconds after it was asked for it sets out. */
export interface Order {
  readonly wait: number;
  readonly shell: Shell;
}

/** Bursts keep out of the board's way: this many degrees off its middle at least, and not beyond the picture's edge. */
export const [NEAREST, WIDEST] = [13.5, 33] as const;
/** The statue stands between these; a small shell right behind it would be hidden and look like a thing it wears. */
export const STATUE_SIDES = [19, 29] as const;

type Dice = () => number;
const within = (d: Dice, a: number, b: number): number => a + (b - a) * d();
const oneOf = <T>(d: Dice, list: readonly T[]): T => list[Math.floor(d() * list.length) % list.length]!;
/** Degrees from the middle for a shell on the left or the right of the board: on the right on either side of the statue, more often between it and the board. */
function sideFor(d: Dice, left: boolean, nearest: number, widest: number): number {
  if (left) return -within(d, nearest, widest);
  return d() < 0.6 ? within(d, nearest, STATUE_SIDES[0]) : within(d, STATUE_SIDES[1], widest);
}

/** A shell beside the board: on the left over the lagoon, on the right over the gardens and behind the statue. */
function beside(d: Dice, left: boolean, o: { kinds: readonly KindName[]; radius: readonly [number, number]; high: readonly [number, number]; colors: readonly ColorName[]; rise: number }): Shell {
  const side = sideFor(d, left, NEAREST + 1.5, WIDEST - 1);
  const at = over(side, within(d, 2100, 2900), within(d, ...o.high));
  const color = oneOf(d, o.colors);
  return { kind: oneOf(d, o.kinds), at, from: below(at, within(d, -1, 1)), rise: o.rise, radius: within(d, ...o.radius), color, heart: oneOf(d, (['gold', 'silver', 'emerald', 'lemon', 'rose'] as const).filter((c) => c !== color)) };
}

const BRIGHT = ['emerald', 'gold', 'sea', 'ruby', 'silver', 'violet', 'lemon', 'rose'] as const;

/** What a clear sends up: one shell for a line, more and larger ones for more; a combo adds quick small ones. */
export function clearShow(o: { readonly lines: number; readonly combo: number; readonly spin: boolean }, d: Dice): Order[] {
  const out: Order[] = [];
  const first = d() < 0.5;
  const lines = Math.max(1, Math.min(3, o.lines));
  const many = [1, 3, 5][lines - 1]! + (o.spin ? 1 : 0);
  for (let i = 0; i < many; i++)
    out.push({ wait: i * 0.24, shell: beside(d, (i % 2 === 0) === first, { kinds: lines === 1 ? ['peony', 'chrysanthemum'] : ['peony', 'chrysanthemum', 'chrysanthemum', 'palm'], radius: [120 + lines * 14, 150 + lines * 24], high: [430, 640 + lines * 30], colors: BRIGHT, rise: 0.62 }) });
  for (let i = 0; i < Math.min(5, o.combo); i++) out.push({ wait: 0.35 + i * 0.13, shell: beside(d, d() < 0.5, { kinds: ['peony'], radius: [55, 85], high: [330, 520], colors: ['emerald', 'lemon', 'gold'], rise: 0.5 }) });
  return out;
}

/** A QUAD: the great show of the New Year. A chain of shells along all of Ipanema, then golden willows as high as the mountain on both sides, one of them behind the statue. */
export function greatShow(d: Dice, perfect = false): Order[] {
  const out: Order[] = [];
  const chain = 8;
  const left = d() < 0.5;
  for (let i = 0; i < chain; i++) {
    const t = (i + 0.5) / chain;
    const at = beach(left ? t : 1 - t, within(d, 270, 360));
    out.push({ wait: 0.05 + i * 0.11, shell: { kind: i % 2 ? 'chrysanthemum' : 'peony', at, from: below(at, 0), rise: 0.55, radius: within(d, 165, 205), color: i % 3 === 0 ? 'emerald' : i % 3 === 1 ? 'gold' : 'silver', heart: 'lemon' } });
  }
  const great = (side: number, away: number, high: number, wait: number, radius: number, color: ColorName, kind: KindName): void => {
    const at = over(side, away, high);
    out.push({ wait, shell: { kind, at, from: below(at, 0), rise: 0.95, radius, color, heart: 'lemon' } });
  };
  great(-22.5, 2350, 790, 0.35, 350, 'gold', 'willow');
  great(25, 2500, 800, 0.62, 360, 'gold', 'willow');
  great(-30, 2700, 640, 1.35, 250, 'emerald', 'chrysanthemum');
  great(17, 2600, 600, 1.55, 240, perfect ? 'sea' : 'ruby', 'chrysanthemum');
  great(-16, 2800, 560, 1.95, 230, perfect ? 'lemon' : 'sea', 'palm');
  great(31.5, 2750, 720, 2.15, 250, 'emerald', 'palm');
  if (perfect) {
    great(-25, 2300, 830, 2.7, 380, 'silver', 'willow');
    great(23, 2450, 830, 2.95, 380, 'emerald', 'willow');
  }
  return out;
}

/** Somewhere in the city a family fires its own: small, far away, over streets and hills. */
export function smallOne(d: Dice): Order {
  const side = sideFor(d, d() < 0.55, NEAREST, 38);
  const away = side < 0 ? within(d, 3700, 5200) : within(d, 2900, 5200);
  const at = over(side, away, within(d, 150, 260));
  const color = oneOf(d, BRIGHT);
  return { wait: 0, shell: { kind: d() < 0.75 ? 'peony' : 'palm', at, from: below(at, 0), rise: 0.8, radius: within(d, 42, 78), color, heart: color === 'silver' ? 'gold' : 'silver' } };
}

/** What the music calls for: a pair over the water, large and slow. */
export function musicShow(d: Dice, count: number): Order[] {
  const first = d() < 0.5;
  return Array.from({ length: count }, (_, i) => ({ wait: i * 0.32, shell: beside(d, (i % 2 === 0) === first, { kinds: ['willow', 'chrysanthemum'], radius: [150, 210], high: [470, 660], colors: ['gold', 'silver', 'emerald'], rise: 1 }) }));
}

/** Directions of the stars of a round shell: evenly over a ball, a little out of line; the fourth number tells how far each flies. */
export function ball(count: number, seed: number): Float32Array {
  const d = seeded(seed);
  const out = new Float32Array(count * 4);
  const heart = Math.floor(count * 0.24);
  for (let i = 0; i < count; i++) {
    const inner = i < heart;
    const [k, n] = inner ? [i, heart] : [i - heart, count - heart];
    const y = 1 - (2 * (k + 0.5)) / n;
    const a = k * 2.399963 + d() * 0.12;
    const r = Math.sqrt(1 - y * y);
    out.set([r * Math.cos(a), y + (d() - 0.5) * 0.05, r * Math.sin(a), inner ? 0.36 + d() * 0.1 : 0.94 + d() * 0.1], i * 4);
  }
  return out;
}

/** The arms of a palm: a dozen thick strands of stars, most of them upwards. */
export function arms(count: number, seed: number, many = 13): Float32Array {
  const d = seeded(seed);
  const ways = Array.from({ length: many }, (_, k) => {
    const y = k === 0 ? 0.98 : 0.86 - (1.1 * k) / many;
    const a = k * 2.399963 + d() * 0.5;
    const r = Math.sqrt(1 - y * y);
    return [r * Math.cos(a), y, r * Math.sin(a)] as const;
  });
  const out = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const w = ways[i % many]!;
    const s = 0.045;
    out.set([w[0] + (d() - 0.5) * s, w[1] + (d() - 0.5) * s, w[2] + (d() - 0.5) * s, 0.45 + 0.55 * Math.sqrt((Math.floor(i / many) + 1) / Math.ceil(count / many))], i * 4);
  }
  return out;
}
