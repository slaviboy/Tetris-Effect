import { blend, hash2, num, ramp, tent, unramp, type Num, type Real } from './maths';
import type { TileReader, TileSample } from './tile';

/**
 * The country the train crosses, as a pure function of the distance travelled.
 *
 * `s` is a place along the line and `a` a place away from it (the depth behind the board plane,
 * so z = −a); both in world units. The train moves towards larger `s`; on screen that is to the
 * right, and the world streams to the left. Six regions follow one another. Where one gives way to
 * the next is a line drawn across the land (a front): it is laid beyond the right edge of the
 * picture and never moves again, so nothing on screen ever changes shape; it is only passed.
 *
 * Written with `Real`, so the same formulas run in the shaders, under the lamps and in the tests.
 */

/** The order of the journey. */
export const REGIONS = ['fields', 'valley', 'lake', 'mountains', 'gorge', 'coast'] as const;
export const REGION_COUNT = REGIONS.length;

/**
 * Everything along the line repeats after this many units, about ten minutes at cruising speed, so
 * that the shaders can work with small numbers. It is a whole number of tiles, of fields and of
 * village plots, and every dot's own wrap divides it.
 */
export const PERIOD = 8192;

/** The camera stands this far in front of the board plane: distance along the view is `a + VIEW`. */
export const VIEW = 31;
/** The ground beside the line, four and a half metres under the eye. */
export const PLAIN = -12.5;
export const ICE = -13.3;
export const SEA = -14.6;
export const RIVER = -32;
/**
 * The far side of the gorge, by distance from the line: an apron climbs from the river to the ledge
 * that carries the other line (`ledge` units high), and behind it the rock goes up another `height`
 * to the rim, here on average (see `brow`).
 */
export const GORGE = { apron: [118, 141], ledge: 16.5, rock: [170, 197], height: 31 } as const;
/** The share of that whole height which the ledge has. */
export const LEDGE = GORGE.ledge / (GORGE.ledge + GORGE.height);

/** A unit at a distance of `d` is this many pixels / d wide in a picture 1080 lines high. */
export const PIXEL = 1406.7;
/** How far the picture reaches to either side, per unit of distance, with room to spare (21:9 shows 0.91). */
export const EDGE = 1.1;
export const MARGIN = 8;

/**
 * The stretch of line after which something at distance `d` comes round again: a whole share of
 * the period, and always longer than the picture is wide there (`reach`: how far it extends to
 * either side of its own place).
 */
export function wrapShare(d: number, reach = 0): number {
  return Math.max(1, Math.floor(PERIOD / (2 * (EDGE * d + MARGIN + reach))));
}
export const wrapLength = (d: number, reach = 0): number => PERIOD / wrapShare(d, reach);

/** Where something is seen now: its home along the line (0..1 of its own stretch) less the way travelled. */
export const seenAt = (home: Real, along: Real, length: Real): Real => home.sub(along.div(length)).fract().sub(0.5).mul(length);

// ---- Regions and their fronts --------------------------------------------------------------

/** Fronts in play at once. */
export const FRONTS = 6;
export const FRONT = {
  /** A front leans away with distance, a little more than the edge of the picture does. */
  slant: 1.5,
  /** Half its width: at the line itself, and what every unit of distance adds. */
  near: 12,
  spread: 0.36,
  /** Where it is laid, ahead of the middle of the picture. */
  lead: 66,
} as const;
/** The far edge of land that differs from region to region. */
export const LAND_FAR = 640;

/** A front that has not been laid. */
export const NO_FRONT = 1e6;

/**
 * The region at a place in view: whole numbers are regions, what lies between is on the way from
 * one to the next. `from` is the region before the oldest front, `fronts` where each stands in
 * view at the board plane.
 */
export function regionAt(x: Real, d: Real, from: Real | number, fronts: readonly (Real | number)[]): Real {
  const lean = x.sub(d.mul(FRONT.slant));
  const width = d.mul(FRONT.spread).add(FRONT.near);
  let r: Real = lean.mul(0).add(from);
  for (const f of fronts) r = r.add(ramp(lean.sub(f).div(width), -1, 1));
  return r;
}

/** Whether a front has left the picture for good at every distance that matters. */
export const frontPassed = (x: number): boolean => x + (FRONT.slant + FRONT.spread + EDGE) * (LAND_FAR + VIEW) + FRONT.near + MARGIN < 0;

/** The six regions' shares at a region value (which may run past one round). */
export function shares(r: Real): Real[] {
  return REGIONS.map((_, k) => tent(r.sub(k)).add(tent(r.sub(k + REGION_COUNT))));
}

/** Σ share × value. */
export function mixOf(w: readonly Real[], values: readonly (Real | number)[]): Real {
  let sum = w[0]!.mul(values[0]!);
  for (let i = 1; i < values.length; i++) sum = sum.add(w[i]!.mul(values[i]!));
  return sum;
}

// ---- The lie of the land -------------------------------------------------------------------

/** The far track, where other trains pass: its distance from the board plane and its bed, region by region. */
export const FAR_TRACK = {
  away: [60, 60, 60, 60, 150, 60],
  bed: [-12.2, -12, -12.1, -11.6, -15.5, -13.3],
} as const;

/**
 * How far the gorge's rock stands forward or back at a place along it: long bends, and broad ribs
 * with narrow gullies between them, all of them round, never two alike (whole numbers of turns a
 * period). It always stays behind the ledge, so the rock never hides a train there.
 */
export function brow(s: Real): Real {
  const turn = s.mul((Math.PI * 2) / PERIOD);
  const wander = turn.mul(31).sin().mul(1.1).add(turn.mul(73).add(1.3).sin().mul(0.6));
  const fold = turn.mul(64).add(wander).cos();
  const gully = fold.mul(fold);
  return turn.mul(9).sin().mul(5).add(turn.mul(23).add(2).sin().mul(3)).add(gully.mul(gully).mul(9)).sub(3);
}

/** The place away from the line where the gorge's far side has reached a share `up` of its height (0 the river, 1 the rim). */
export function wallAway(s: Real, up: Real): Real {
  const [low, high] = [unramp(up.div(LEDGE).min(1)), unramp(up.sub(LEDGE).div(1 - LEDGE).max(0))];
  const apron = low.mul(GORGE.apron[1] - GORGE.apron[0]).add(GORGE.apron[0]);
  const rock = high.mul(GORGE.rock[1] - GORGE.rock[0]).add(GORGE.rock[0]).add(brow(s));
  return blend(apron, rock, above(up, LEDGE));
}

/** 1 above an edge, 0 below it. */
const above = (x: Real, edge: number): Real => x.sub(edge).mul(1e4).max(0).min(1);

/** A level bed cut into the land for the far track. */
const bedded = (y: Real, a: Real, region: number): Real => blend(y, FAR_TRACK.bed[region]!, ramp(a.sub(FAR_TRACK.away[region]!).abs(), 9, 4));

/** How much of a place is the dam that carries the far track across the bay (there the bed rises out of the sea): 1 on it, 0 in the water. */
export const onDam = (a: Real): Real => ramp(a.sub(FAR_TRACK.away[5]).abs(), 8, 5);

/** The relief at half its size: hillocks, the wandering of the shores, and the net of cracks in the ice. */
const closer = (s: Real, a: Real, tile: TileReader): TileSample => tile(s.mul(2).add(331), a.mul(2).add(97));

/** The height of the ground in each of the six regions. */
export function regionHeights(s: Real, a: Real, tile: TileReader, mid: TileSample = closer(s, a, tile)): Real[] {
  const broad = tile(s, a);
  const fine = tile(s.mul(8), a.mul(8));
  // Past the last hills the land falls to the level of the sea, so there is always a horizon.
  const land = ramp(a, 900, 640);
  const rough = fine.hills.add(fine.drift.mul(0.5));

  // Dark fields: long low rolls, and a line of hills where the sky begins.
  const fields = rough
    .mul(0.16)
    .add(mid.hills.mul(1.2).mul(ramp(a, 3, 60)))
    .add(broad.hills.mul(3.4).mul(ramp(a, 30, 150)))
    .add(ramp(a, 130, 430).mul(broad.hills.mul(9).add(9)))
    .add(PLAIN);

  // A valley whose far side climbs in slopes wide enough for villages, with mountains above.
  const valley = rough
    .mul(0.24)
    .add(mid.hills.mul(1.1).mul(ramp(a, 3, 50)))
    .add(ramp(a, 46, 300).mul(broad.hills.mul(15).add(27)))
    .add(ramp(a, 60, 150).mul(mid.hills.mul(4)))
    .add(ramp(a, 260, 520).mul(broad.ridge.mul(broad.ridge)).mul(86))
    .add(PLAIN);

  // A frozen lake from the foot of the bank to a wooded shore a hundred metres and more away.
  const shore = broad.hills.mul(26).add(286);
  const lake = rough
    .mul(0.05)
    .add(ramp(a, mid.drift.mul(4).add(19), mid.drift.mul(4).add(8)).mul(0.85))
    .add(ramp(a, shore, shore.add(120)).mul(broad.hills.mul(14).add(22)))
    .add(ramp(a, 350, 560).mul(broad.ridge.mul(broad.ridge)).mul(92))
    .add(ICE);

  // High mountains: moraines beside the line, a first range of spurs, then the faces.
  const spurs = ramp(a, 70, 170).mul(ramp(a, 320, 190)).mul(mid.ridge).mul(33);
  const faces = ramp(a, 165, 430).mul(broad.ridge.mul(broad.ridge.mul(0.4).add(0.72)).mul(118).add(16));
  const mountains = rough
    .mul(0.5)
    .add(mid.hills.mul(2.3).mul(ramp(a, 4, 40)))
    .add(spurs)
    .add(faces)
    .add(PLAIN);

  // A gorge: the line keeps to its brink. Beyond, the ground falls away to a river; over there an apron climbs to the other line, and the rock behind it stands in ledges.
  const brink = mid.hills.mul(3).add(20);
  const stands = brow(s);
  const rock = ramp(a, stands.add(GORGE.rock[0]), stands.add(GORGE.rock[1])).mul(broad.hills.mul(5).add(GORGE.height));
  const gorge = rough
    .mul(0.4)
    .sub(ramp(a, brink, brink.add(26)).mul(PLAIN - RIVER))
    .add(ramp(a, GORGE.apron[0], GORGE.apron[1]).mul(GORGE.ledge))
    .add(rock)
    .add(rock.mul((Math.PI * 2) / 7.8).add(mid.drift.mul(2.4)).sin().mul(1.1).mul(ramp(rock, 0, 6)))
    .add(ramp(a, 245, 500).mul(broad.ridge).mul(66))
    .add(PLAIN);

  // The coast: a strip of beach, then open water to the horizon.
  const coast = blend(rough.mul(0.18).add(PLAIN), SEA, ramp(a, 1, 25));

  return [fields, valley, lake, mountains, gorge, coast].map((y, k) => blend(num0(a).add(SEA), bedded(y, a, k), land));
}

/** Zero of the same kind as `like` (a shader's or the CPU's). */
const num0 = (like: Real): Real => like.mul(0);

/** The ground at a place, for the region value there: its height, and how far the nearest crack is if it is ice (0 on it). */
export function groundAt(s: Real, a: Real, region: Real, tile: TileReader): { height: Real; crack: Real } {
  const mid = closer(s, a, tile);
  return { height: mixOf(shares(region), regionHeights(s, a, tile, mid)), crack: mid.crack };
}
export const groundHeight = (s: Real, a: Real, region: Real, tile: TileReader): Real => groundAt(s, a, region, tile).height;

/** Where the far track runs, for the region value there. */
export function farTrack(region: Real): { away: Real; bed: Real } {
  const w = shares(region);
  return { away: mixOf(w, FAR_TRACK.away), bed: mixOf(w, FAR_TRACK.bed) };
}

// ---- The sea -------------------------------------------------------------------------------

/**
 * Long swells running in to the beach: turns along the line over one period, turns per unit away
 * from it, turns a second, height, and how far the water at a crest is carried towards it (which
 * is what gathers dots into bright crest lines and leaves the troughs dark).
 */
export const SWELLS = [
  { along: 21, away: 1 / 47, rate: 0.135, height: 0.95, gather: 3.1, phase: 0 },
  { along: -34, away: 1 / 29, rate: 0.19, height: 0.5, gather: 2.7, phase: 1.9 },
  { along: 83, away: 1 / 17, rate: 0.27, height: 0.24, gather: 2.4, phase: 4.4 },
] as const;

export interface Swell {
  /** How far a point of the surface is moved: along the line, up, and away from it. */
  readonly ds: Real;
  readonly dy: Real;
  readonly da: Real;
  /** The slope of the surface along the line and away from it. */
  readonly hs: Real;
  readonly ha: Real;
}

/** The surface of the sea at a place and a time, relative to level water. */
export function swellAt(s: Real, a: Real, time: Real): Swell {
  let ds: Real = s.mul(0);
  let dy = ds;
  let da = ds;
  let hs = ds;
  let ha = ds;
  for (const w of SWELLS) {
    const ks = (Math.PI * 2 * w.along) / PERIOD;
    const ka = Math.PI * 2 * w.away;
    const k = Math.hypot(ks, ka);
    const p = s.mul(ks).add(a.mul(ka)).add(time.mul(Math.PI * 2 * w.rate)).add(w.phase);
    const c = p.cos();
    const n = p.sin();
    dy = dy.add(n.mul(w.height));
    ds = ds.add(c.mul((w.height * w.gather * ks) / k));
    da = da.add(c.mul((w.height * w.gather * ka) / k));
    hs = hs.add(c.mul(w.height * ks));
    ha = ha.add(c.mul(w.height * ka));
  }
  return { ds, dy, da, hs, ha };
}

// ---- Rows ----------------------------------------------------------------------------------

/**
 * The dots of the land lie in rows, because evenly strewn dots are noise and rows are form. On a
 * slope a row is a contour, a line of one height; on level ground it is a furrow, a field's own
 * direction; on the ice a streak of blown snow, on the sea a line along the swell.
 */

/** The length of a field along the line (the period is a whole number of them). */
export const FIELD = 128;

export interface Rows {
  /** Unit vector across the rows, along the line and away from it. */
  readonly across: readonly [Real, Real];
  /** Distance from one row to the next. */
  readonly gap: Real;
  /** Where the field begins along the line (rows are counted from there). */
  readonly origin: Real;
  /** A random number of the field's own. */
  readonly own: Real;
}

/**
 * Rows closer together on the screen than this (as a share of the distance to it) are drawn as
 * every second row, every fourth and so on. Close by, where the dots are few, they need more room.
 */
export const ROW_SHOWN = 0.0058;
const ROW_NEAR = 0.016;
/** Height of the eye over the plain, for how the ground foreshortens. */
const EYE = 13.3;

/**
 * The rows of the level ground at a place; `kind` is the region a dot belongs to (a whole number).
 * Far away the ground is seen edge on, and rows that lie across the view would run together into
 * noise: there they are taken wider, twice at a time. `dice` (0..1, a dot's own) blurs where.
 */
export function rowsAt(s: Real, a: Real, kind: Real, dice: Real | number = 0.5): Rows {
  const round = s.sub(s.div(PERIOD).floor().mul(PERIOD));
  const cell = round.div(FIELD).floor();
  // Fields are deeper the further away they lie.
  const strip = a.max(0).div(34).add(1).sqrt().mul(2).floor();
  const own = hash2(cell, strip.add(7));
  const w = shares(kind);
  // Most fields were ploughed straight up from the line (their furrows turn past like spokes), some along it, the rest askew.
  const askew = own.sub(0.62).mul(4.6).sub(0.87);
  const ploughed = blend(blend(num0(s), Math.PI / 2, above(own, 0.44)), askew, above(own, 0.62));
  const angle = mixOf(w, [ploughed, ploughed, own.mul(0.16).add(1.47), own.mul(0.9).add(1), own.mul(0.5).add(1.3), 1.5]);
  const narrow = mixOf(w, [own.mul(1).add(2), own.mul(0.8).add(1.7), 2.3, 1.7, 1.5, 2.2]);
  const [cs, ca] = [angle.cos(), angle.sin()];
  // A step along the line is seen as step / d, a step away from it as step · EYE / d².
  const d = a.max(0).add(VIEW);
  const deep = ca.mul(d).div(EYE);
  const shown = d.sub(VIEW).div(-22).exp().mul(ROW_NEAR).add(ROW_SHOWN);
  const least = cs.mul(cs).add(deep.mul(deep)).sqrt().mul(d).mul(shown);
  const gap = least.div(narrow).max(1).log2().add(dice).floor().exp2().mul(narrow);
  return { across: [cs, ca], gap, origin: s.sub(round).add(cell.mul(FIELD)), own };
}

/** The step from a place to the middle of its nearest row (along the line, away from it). */
export function toRow(s: Real, a: Real, rows: Rows): readonly [Real, Real] {
  const [cs, ca] = rows.across;
  const at = s.sub(rows.origin).mul(cs).add(a.mul(ca)).div(rows.gap);
  const miss = at.add(0.5).floor().sub(at).mul(rows.gap);
  return [miss.mul(cs), miss.mul(ca)];
}

/**
 * The step from a place on a slope to its nearest contour, never further than `reach`: `y` its
 * height, `hs` and `ha` the slope, `gap` the height from one contour to the next.
 */
export function toContour(y: Real, hs: Real, ha: Real, gap: Real, reach: Real | number): readonly [Real, Real] {
  const at = y.div(gap);
  const miss = at.add(0.5).floor().sub(at).mul(gap);
  const steep = hs.mul(hs).add(ha.mul(ha)).max(1e-4);
  const run = miss.div(steep);
  // The length of the step is |miss| / slope; longer ones are cut short.
  const length = miss.abs().div(steep.sqrt()).max(1e-4);
  const cut = length.mul(0).add(reach).div(length).min(1);
  return [run.mul(hs).mul(cut), run.mul(ha).mul(cut)];
}

/**
 * The step from a place on the ice to the nearest crack. `c` is the field of cracks there (0 on
 * one) and `cs`, `ca` its slope; `near` is 1 when the crack is within `reach`, otherwise there is
 * no step.
 */
export function toCrack(c: Real, cs: Real, ca: Real, reach: number): { step: readonly [Real, Real]; near: Real } {
  const steep = cs.mul(cs).add(ca.mul(ca)).max(1e-6);
  const near = above(c.mul(c).div(steep).mul(-1).add(reach * reach), 0);
  const run = c.div(steep).mul(-1).mul(near);
  return { step: [run.mul(cs), run.mul(ca)], near };
}

// ---- The same on the CPU -------------------------------------------------------------------

/** Heights and slopes for the CPU: lamps, models and the tests. */
export class Country {
  constructor(private readonly tile: TileReader) {}

  height(s: number, a: number, region: number): number {
    return (groundHeight(num(s), num(a), num(region), this.tile) as Num).value;
  }

  /** One region's own height. */
  heightIn(region: number, s: number, a: number): number {
    return (regionHeights(num(s), num(a), this.tile)[region] as Num).value;
  }
}

/** The region value at a place in view, on the CPU. */
export const regionAtNumber = (x: number, d: number, from: number, fronts: readonly number[]): number => (regionAt(num(x), num(d), from, fronts) as Num).value;
