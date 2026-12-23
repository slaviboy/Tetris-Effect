import { seeded } from '@prismfall/sdk';
import { EDGE, MARGIN, PERIOD, REGION_COUNT, VIEW, regionAtNumber } from './country';
import { mod } from './maths';

/**
 * Where people are: farms, villages, a skating rink on the ice, boats off the coast. The land is
 * parcelled along the line in plots, in four lanes one behind another, and what stands on a plot
 * follows from its number and from the region it lies in: the same places, every time the train
 * passes. Only their light is ever drawn. Pure logic.
 */

export const NOTHING = 0;
/** One or two houses and a yard lamp. */
export const FARM = 1;
/** Houses along three bent streets, street lamps, chimney smoke, sometimes a church. */
export const VILLAGE = 2;
/** Lanterns around a cleared oval on the ice, strings of lamps over it, and lights that skate. */
export const RINK = 3;
/** Lamps on boats (or beside holes in the ice), each with its own light on the water. */
export const BOATS = 4;

export interface Settlement {
  readonly kind: number;
  /** Its middle, along the line (0 .. PERIOD) and away from it. */
  readonly s: number;
  readonly a: number;
  /** Half its extent along the line. */
  readonly radius: number;
  /** Houses, or boats. */
  readonly houses: number;
  readonly church: boolean;
  /** Share of the windows that are lit in the evening. */
  readonly lit: number;
  /** 0..1, its own. */
  readonly seed: number;
}

export interface Lane {
  readonly near: number;
  readonly far: number;
  /** Length of a plot along the line (the period is a whole number of plots). */
  readonly plot: number;
}

export const LANES: readonly Lane[] = [
  { near: 40, far: 88, plot: 256 },
  { near: 104, far: 188, plot: 256 },
  { near: 206, far: 322, plot: 512 },
  { near: 345, far: 460, plot: 512 },
];

/** The widest a settlement reaches from its middle, along the line and away from it. */
export const WIDEST = 34;
export const DEEPEST = 20;
/** Most houses in one place. */
export const MOST_HOUSES = 46;

/** What each region puts into each lane: the chance of anything, which kind, how many houses, how wide, the chance of a church. */
interface Plan {
  readonly chance: number;
  readonly kind: number;
  readonly houses: readonly [number, number];
  readonly radius: readonly [number, number];
  readonly church?: number;
}
const farm = (chance: number, most = 3): Plan => ({ chance, kind: FARM, houses: [1, most], radius: [5, 9] });
const village = (chance: number, houses: [number, number], radius: [number, number], church = 0): Plan => ({ chance, kind: VILLAGE, houses, radius, church });
const boats = (chance: number, houses: [number, number], radius: [number, number]): Plan => ({ chance, kind: BOATS, houses, radius });
const NONE: Plan = { chance: 0, kind: NOTHING, houses: [0, 0], radius: [1, 1] };

const PLANS: readonly (readonly Plan[])[] = [
  // Fields: a farm here and there, a hamlet under the hills.
  [farm(0.72, 2), farm(0.92), village(0.8, [6, 11], [12, 20]), village(0.85, [9, 16], [16, 26], 0.3)],
  // The valley of villages.
  [village(0.7, [8, 13], [13, 18]), village(0.95, [24, 38], [22, 30], 0.6), village(0.95, [32, 46], [26, 34], 0.75), village(0.6, [9, 16], [18, 26], 0.2)],
  // The lake: lamps beside ice holes, the rink far out, villages along the other shore.
  [boats(0.45, [2, 4], [8, 14]), { chance: 0.8, kind: RINK, houses: [1, 1], radius: [15, 19] }, village(0.95, [22, 36], [26, 34], 0.6), village(0.8, [12, 20], [22, 32])],
  // Mountains: a hut, a refuge, a lit hotel.
  [NONE, farm(0.4), village(0.6, [3, 6], [8, 13]), farm(0.45, 2)],
  // The gorge: only the far rim is lived on.
  [NONE, NONE, village(0.85, [8, 16], [16, 26], 0.4), village(0.5, [6, 11], [16, 24])],
  // The coast: the fishing fleet.
  [boats(0.5, [1, 2], [6, 12]), boats(0.9, [3, 5], [20, 30]), boats(0.9, [4, 7], [26, 34]), boats(0.8, [5, 8], [28, 34])],
];

/** Where the lake's far shore runs, given the tile's broad hills there (the twin of `lake` in country.ts). */
export const farShore = (hills: number): number => 286 + hills * 26;
/** The furthest from the line that a shore village is moved to stay dry. */
const SHORE_MOST = 286 + 26 + 30;

/** Where on its plot something may stand: the same place whatever the region, 0 .. PERIOD along the line. */
export function placeOn(lane: number, plot: number): { s: number; a: number } {
  const l = LANES[lane]!;
  const index = mod(plot, PERIOD / l.plot);
  const rnd = seeded(lane * 7919 + index * 104729 + 17);
  return { s: (index + 0.5) * l.plot + (rnd() - 0.5) * (l.plot - 2 * WIDEST), a: l.near + DEEPEST * 0.5 + rnd() * (l.far - l.near - DEEPEST) };
}

/**
 * What stands on a plot. `region` is the region value at its place (between two regions either
 * may win); `hills` reads the tile's broad hills, for the villages that keep to the lake's shore.
 */
export function settlementAt(lane: number, plot: number, region: number, hills: (s: number, a: number) => number = () => 0): Settlement {
  const place = placeOn(lane, plot);
  const rnd = seeded(lane * 6151 + mod(plot, PERIOD / LANES[lane]!.plot) * 49157 + 29);
  const pick = mod(Math.floor(region + rnd()), REGION_COUNT);
  const plan = PLANS[pick]![lane]!;
  const present = rnd() < plan.chance;
  const span = (r: readonly [number, number]): number => r[0] + (r[1] - r[0]) * rnd();
  const radius = span(plan.radius);
  const houses = Math.round(span(plan.houses));
  // Houses keep to dry land: the lake's own far villages stand just above its shore.
  const dry = farShore(hills(place.s, place.a)) + 14 + rnd() * 16;
  const a = pick === 2 && plan.kind === VILLAGE ? Math.max(place.a, dry) : place.a;
  const church = present && rnd() < (plan.church ?? 0);
  return { kind: present ? plan.kind : NOTHING, s: place.s, a, radius: present ? radius : 0, houses: present ? houses : 0, church, lit: 0.62 + rnd() * 0.26, seed: rnd() };
}

/** A settlement in view, in one of the shader's places. */
export interface Occupied {
  lane: number;
  plot: number;
  /** Its middle along the line, not wrapped. */
  s: number;
  /** It is kept while its middle is within this distance of the middle of the picture. */
  kept: number;
  what: Settlement;
}

/**
 * Keeps the settlements that are in view in a fixed number of places. A place changes hands only
 * while what it held, and what comes next, are both outside the picture.
 */
export class Settlements {
  readonly slots: (Occupied | null)[];
  /** Counts changes, so the shader's copy is written only when there is one. */
  version = 0;
  /** The distance at which the land was last looked over. */
  private looked = Number.NEGATIVE_INFINITY;

  constructor(
    count: number,
    private readonly hills: (s: number, a: number) => number = () => 0,
  ) {
    this.slots = Array.from({ length: count }, () => null);
  }

  /** How far from the middle of the picture something at depth `a` is still kept. */
  static window(a: number): number {
    return EDGE * (a + VIEW) + MARGIN + WIDEST;
  }

  /** Follows the train to `distance`; `from` and `fronts` are the journey's (fronts in view). */
  update(distance: number, from: number, fronts: readonly number[]): void {
    // A few times a second is enough: everything comes and goes well outside the picture.
    if (Math.abs(distance - this.looked) < 2) return;
    this.looked = distance;
    for (let i = 0; i < this.slots.length; i++) {
      const o = this.slots[i];
      if (o && Math.abs(o.s - distance) > o.kept + 4) {
        this.slots[i] = null;
        this.version++;
      }
    }
    for (let lane = 0; lane < LANES.length; lane++) {
      const { plot, far } = LANES[lane]!;
      const half = Settlements.window(Math.max(far, SHORE_MOST));
      const last = Math.floor((distance + half) / plot);
      for (let index = Math.floor((distance - half) / plot); index <= last; index++) {
        if (this.holds(lane, index)) continue;
        const place = placeOn(lane, index);
        const s = place.s + Math.floor(index / (PERIOD / plot)) * PERIOD;
        // Judged as if it stood as far away as the lake's shore might push it, so it never comes in late.
        const a = far > farShore(0) ? Math.max(place.a, SHORE_MOST) : place.a;
        const kept = Settlements.window(a);
        if (Math.abs(s - distance) > kept) continue;
        const what = settlementAt(lane, index, regionAtNumber(s - distance, a + VIEW, from, fronts), this.hills);
        if (what.kind === NOTHING) continue;
        const free = this.slots.indexOf(null);
        if (free < 0) return;
        this.slots[free] = { lane, plot: index, s, kept, what };
        this.version++;
      }
    }
  }

  /** Forgets everything (the country was changed in the dark). */
  clear(): void {
    this.slots.fill(null);
    this.looked = Number.NEGATIVE_INFINITY;
    this.version++;
  }

  private holds(lane: number, plot: number): boolean {
    for (const o of this.slots) if (o && o.lane === lane && o.plot === plot) return true;
    return false;
  }
}

/** The most settlements that can be in view at once: how many places the shader needs. */
export function mostInView(): number {
  let sum = 0;
  for (const { far, plot } of LANES) sum += Math.ceil((2 * Settlements.window(Math.max(far, far > farShore(0) ? SHORE_MOST : 0))) / plot) + 1;
  return sum;
}
