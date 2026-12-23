import { Noise2, seeded, z } from '@prismfall/sdk';
import { EYE, GROUPS, pointAt, seenAt, shoreAt, smooth, WATER } from './sheet';

/**
 * How the mountains are painted: a pile of folds, each a crest with its ink running out below it.
 *
 * The old Mi manner builds a mountain out of level wet dots, row under row along its form: crowded
 * and black at the crests, opening towards the foot, where the paper is left empty and is mist. So
 * the unit here is a fold: one crest line, drawn as the player sees it (degrees), standing at one
 * distance. A mountain is a large fold with smaller ones, its lobes, cut out of its own shape and
 * piled in front of it, each beginning black where the one behind has already faded; that change
 * from faded to black is what makes the pile read as rock and depth.
 *
 * Within a fold the marks follow what the land does:
 *
 * - **rows** run under the crest, parallel to it, further and further apart;
 * - **veins** fan out from the summit downhill, where water has cut gullies: marks gather there;
 * - a **loaded brush** makes a run of marks that begins wet, large and dark and ends dry, small and
 *   pale, and is dipped again;
 * - three passes, as a painter works: broad pale wash dots, the dots of the form over them, and
 *   last a few very dark ones along the crest and in the gullies.
 *
 * Everything here is plain arithmetic on numbers from the manifest, the same every time.
 */

export const zFold = z.object({
  id: z.string(),
  /** The crest from left to right: azimuth and elevation in degrees, as the player sees it. */
  crest: z.array(z.tuple([z.number(), z.number()])).min(2),
  /** How far away it stands (units over the ground from the eye). */
  distance: z.number().min(20).max(1200),
  /** Ink of its marks by day, and of the wash under them, 0..1. */
  tone: z.number().min(0).max(1).default(0.7),
  wash: z.number().min(0).max(1).default(0.4),
  /** Light of its marks at night (times the layer's). */
  light: z.number().min(0).default(1),
  /** Height of a middling dot, in pixels of a 1080-line picture. */
  dot: z.number().min(1).max(20).default(3),
  /** Times the layer's crowding of marks. */
  density: z.number().min(0).max(4).default(1),
  /** How far the brush wanders off the crest (degrees). */
  rough: z.number().min(0).max(3).default(0.3),
  /** Strength of the downhill veins, and how many to a degree. */
  veins: z.number().min(0).max(2).default(0.7),
  veinsPerDegree: z.number().min(0.05).max(4).default(0.7),
  /** Degrees below the crest over which the ink runs out. */
  fall: z.number().min(0.1).max(30).default(2.6),
  /** Depth of the mist at its foot (degrees). */
  mist: z.number().min(0.05).max(30).default(3),
  /** Folds piled in front of it, cut from its shape, and how broad they are: steep rock takes narrow ones, a hill wide ones. */
  lobes: z.number().int().min(0).max(24).default(0),
  broad: z.number().min(0.3).max(4).default(1),
  /** Progress of the run at which it is painted (0: there from the start). */
  arrive: z.number().min(0).max(1).default(0),
  /** 1..4: it waits for a QUAD, this one in turn, to leave it standing. 0: it does not. */
  peak: z.number().int().min(0).max(4).default(0),
});
export type FoldSpec = z.infer<typeof zFold>;

/** A fold ready to paint: its crest sampled, its place among the others known. */
export interface Fold {
  readonly spec: FoldSpec;
  readonly index: number;
  readonly az0: number;
  readonly az1: number;
  readonly step: number;
  /** Crest elevation at each sample. */
  readonly crest: Float32Array;
  /**
   * Which way the slope under each sample faces: 0 towards the moon, which stands to the right (at
   * night this side is lit), 1 away from it (by day this side takes the ink).
   */
  readonly lee: Float32Array;
  /** The highest crest of anything nearer that is there from the start: what lies below it is hidden. */
  readonly cover: Float32Array;
  readonly foot: number;
  /** Azimuth of its summit. */
  readonly summit: number;
  readonly height: number;
  readonly group: number;
  readonly phase: number;
}

const STEP = 0.1;

/** A smooth line through a crest's points (cubic, with the slopes of the neighbours). */
export function crestLine(points: readonly (readonly [number, number])[], az: number): number {
  const n = points.length;
  if (az <= points[0]![0]) return points[0]![1];
  if (az >= points[n - 1]![0]) return points[n - 1]![1];
  let i = 0;
  while (i < n - 2 && points[i + 1]![0] < az) i++;
  const [x0, y0] = points[i]!;
  const [x1, y1] = points[i + 1]!;
  const slope = (k: number): number => {
    const a = points[Math.max(0, k - 1)]!;
    const b = points[Math.min(n - 1, k + 1)]!;
    return (b[1] - a[1]) / Math.max(1e-6, b[0] - a[0]);
  };
  const h = x1 - x0;
  const t = (az - x0) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  return y0 * (2 * t3 - 3 * t2 + 1) + slope(i) * h * (t3 - 2 * t2 + t) + y1 * (3 * t2 - 2 * t3) + slope(i + 1) * h * (t3 - t2);
}

/** A fold's crest elevation at an azimuth (its foot outside it). */
export function crestAt(f: Fold, az: number): number {
  const x = (az - f.az0) / f.step;
  if (x < 0 || x > f.crest.length - 1) return f.foot;
  const i = Math.min(f.crest.length - 2, Math.floor(x));
  return f.crest[i]! + (f.crest[i + 1]! - f.crest[i]!) * (x - i);
}

/** The slope's facing under an azimuth, 0 (lit) .. 1 (in the lee). */
export const leeAt = (f: Fold, az: number): number => f.lee[Math.min(f.lee.length - 1, Math.max(0, Math.round((az - f.az0) / f.step)))]!;

/** Elevation below which a place in the picture is hidden behind nearer folds. */
export function coverAt(f: Fold, az: number): number {
  const x = (az - f.az0) / f.step;
  if (x < 0 || x > f.cover.length - 1) return -90;
  return f.cover[Math.min(f.cover.length - 1, Math.round(x))]!;
}

/** The groups the picture is painted in: 0 from the start, then one for each arrival, then the four a QUAD leaves. */
export function groupsOf(specs: readonly FoldSpec[]): { arrivals: number[]; group: (s: FoldSpec) => number } {
  const arrivals = [...new Set(specs.filter((s) => s.arrive > 0 && s.peak === 0).map((s) => s.arrive))].sort((a, b) => a - b).slice(0, GROUPS - 5);
  return {
    arrivals,
    group: (s) => {
      if (s.peak > 0) return GROUPS - 5 + s.peak;
      if (s.arrive <= 0) return 0;
      const i = arrivals.indexOf(s.arrive);
      return i < 0 ? 0 : i + 1;
    },
  };
}

function sampleCrest(spec: FoldSpec, noise: Noise2, shape: (az: number) => number, foot: number): { az0: number; az1: number; crest: Float32Array; lee: Float32Array; summit: number; height: number } {
  const az0 = spec.crest[0]![0];
  const az1 = spec.crest[spec.crest.length - 1]![0];
  const n = Math.max(2, Math.ceil((az1 - az0) / STEP) + 1);
  const crest = new Float32Array(n);
  let summit = az0;
  let top = -90;
  for (let i = 0; i < n; i++) {
    const az = az0 + i * STEP;
    const y = shape(az);
    // The brush wanders more on the heights than where the line runs out into the mist.
    const steady = smooth(0, 3, y - foot);
    const wander = (noise.fbm(az * 0.9, spec.distance * 0.37, 2) * 0.62 + noise.fbm(az * 3.4, 7.7 + spec.distance * 0.11, 3) * 0.38) * spec.rough * 2.1 * steady;
    const e = Math.max(foot, y + wander);
    crest[i] = e;
    if (e > top) {
      top = e;
      summit = az;
    }
  }
  // The facing of the slope: the crest's own steepness, looked at from a little further back.
  const lee = new Float32Array(n);
  const reach = Math.round(0.7 / STEP);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - reach);
    const b = Math.min(n - 1, i + reach);
    lee[i] = smooth(-0.85, 0.85, (crest[b]! - crest[a]!) / Math.max(STEP, (b - a) * STEP));
  }
  return { az0, az1, crest, lee, summit, height: Math.max(0.1, top - foot) };
}

/**
 * The lobes of a mountain: spurs stepping down its shape, each a little nearer than the last, their
 * tops spread over whatever width the mountain still has at their height. A spur falls short and
 * steep on the side towards the summit and runs out long on the other, the way ridges leave a
 * mountain; a few are large and carry the form, the rest are small and break it up.
 */
export function lobesOf(parent: FoldSpec, shape: (az: number) => number, seed: number): FoldSpec[] {
  const foot = shoreAt(parent.distance);
  const rand = seeded(seed);
  const noise = new Noise2(seed + 1);
  const a0 = parent.crest[0]![0];
  const a1 = parent.crest[parent.crest.length - 1]![0];
  let top = -90;
  let summit = a0;
  for (let a = a0; a <= a1; a += 0.25) {
    if (shape(a) <= top) continue;
    top = shape(a);
    summit = a;
  }
  const height = top - foot;
  const out: FoldSpec[] = [];
  let at = rand();
  for (let k = 0; k < parent.lobes; k++) {
    const down = (k + 0.55) / parent.lobes;
    const large = k % 3 === 0;
    const level = foot + height * Math.min(0.9, Math.max(0.12, 0.88 - 0.72 * down + (rand() - 0.5) * 0.16));
    // Where the mountain is still that high.
    const wide: number[] = [];
    for (let a = a0; a <= a1; a += 0.25) if (shape(a) > level + 0.35) wide.push(a);
    at = (at + 0.618034) % 1;
    if (wide.length < 3) continue;
    const az = wide[Math.min(wide.length - 1, Math.floor(at * wide.length))]! + (rand() - 0.5) * 0.8;
    // It stands a little nearer than the mountain, so its own shore lies a little lower.
    const distance = parent.distance * (1 - 0.022 * (k + 1));
    const shore = shoreAt(distance) - 0.1;
    const rise = level - shore;
    const half = (0.9 + rise * (large ? 0.46 + rand() * 0.2 : 0.2 + rand() * 0.16)) * parent.broad;
    const outer = half * (1.25 + rand() * 0.9);
    const inner = half * (0.5 + rand() * 0.3);
    const [left, right] = az < summit ? [outer, inner] : [inner, outer];
    const round = 1.15 + rand() * 0.75;
    const crest: [number, number][] = [];
    const steps = 14;
    for (let i = -steps; i <= steps; i++) {
      const q = i / steps;
      const x = az + (q < 0 ? q * left : q * right) * 2;
      // Shoulders and dips along the spur, none at its two ends.
      const uneven = noise.fbm(x * 0.55 + k * 9.1, k * 3.3, 3) * rise * 0.3 * (1 - Math.abs(q));
      // It runs out on the water, not in the air.
      const y = shore + rise * Math.exp(-Math.pow(Math.abs(q) * 2, round)) * (1 - smooth(0.6, 1, Math.abs(q))) + uneven;
      crest.push([x, Math.max(shore, Math.min(y, shape(x) - 0.3))]);
    }
    out.push({
      ...parent,
      id: `${parent.id}-${k + 1}`,
      crest,
      distance,
      tone: Math.min(1, parent.tone * (0.84 + rand() * 0.26 + down * 0.1)),
      wash: parent.wash * (0.8 + rand() * 0.4),
      fall: parent.fall * (large ? 0.7 + rand() * 0.25 : 0.42 + rand() * 0.25),
      mist: Math.min(rise * 0.75, parent.mist * (0.8 + rand() * 0.5)),
      veins: parent.veins * (0.7 + rand() * 0.5),
      rough: parent.rough * 0.8,
      lobes: 0,
    });
  }
  return out;
}

/** Every fold of the picture, farthest first, with what hides what already known. */
export function pileFolds(specs: readonly FoldSpec[], seed: number): Fold[] {
  const noise = new Noise2(seed);
  const all: { spec: FoldSpec; shape: (az: number) => number }[] = [];
  specs.forEach((spec, i) => {
    const line = (az: number): number => crestLine(spec.crest, az);
    all.push({ spec, shape: line });
    for (const lobe of lobesOf(spec, line, seed * 131 + i * 17 + 5)) all.push({ spec: lobe, shape: (az) => crestLine(lobe.crest, az) });
  });
  all.sort((a, b) => b.spec.distance - a.spec.distance);
  const { group } = groupsOf(specs);
  const folds: Fold[] = all.map(({ spec, shape }, index) => {
    const foot = shoreAt(spec.distance) - 0.05;
    const s = sampleCrest(spec, noise, shape, foot);
    return { spec, index, ...s, step: STEP, cover: new Float32Array(s.crest.length).fill(-90), foot, group: group(spec), phase: ((index * 0.381966) % 1) };
  });
  // Nearest first, a running skyline of all that stands from the start.
  const width = Math.round(180 / STEP);
  const skyline = new Float32Array(width).fill(-90);
  const slot = (az: number): number => Math.min(width - 1, Math.max(0, Math.round((az + 90) / STEP)));
  for (let k = folds.length - 1; k >= 0; k--) {
    const f = folds[k]!;
    for (let i = 0; i < f.crest.length; i++) f.cover[i] = skyline[slot(f.az0 + i * STEP)]!;
    if (f.group !== 0) continue;
    for (let i = 0; i < f.crest.length; i++) {
      const j = slot(f.az0 + i * STEP);
      if (f.crest[i]! > skyline[j]!) skyline[j] = f.crest[i]!;
    }
  }
  return folds;
}

/** Down-slope lines fan out from the summit: the same line, further from it the lower it runs. */
export const fanLine = (f: Fold, az: number, below: number): number => f.summit + (az - f.summit) / (1 + 0.13 * below);

/**
 * How crowded marks are at a place on a fold, 0..1: crowded at the crest, along the veins below it,
 * and gone at the foot. `below` is degrees under the crest.
 */
export function crowding(f: Fold, noise: Noise2, az: number, below: number): { crest: number; vein: number; all: number } {
  const { spec } = f;
  const crest = Math.exp(-Math.pow(Math.max(0, below) / spec.fall, 1.15));
  const u = fanLine(f, az, below);
  const line = Math.abs(noise.get(u * spec.veinsPerDegree * 1.6 + f.index * 3.7, below * 0.17 + f.index));
  const ridge = Math.max(0, 1 - line * 3.4);
  const vein = ridge * ridge * Math.exp(-Math.max(0, below) / (spec.fall * 2.8)) * spec.veins;
  // Whole patches of a slope take more ink than others.
  const patch = 0.72 + noise.get(az * 0.31 + 9.1, below * 0.24 - 3.3 + f.index) * 0.62;
  const rest = 0.13 * Math.exp(-Math.max(0, below) / (spec.fall * 3.4));
  const elevation = crestAt(f, az) - below;
  const foot = smooth(0.05, 0.75, (elevation - f.foot) / Math.max(0.05, Math.min(spec.mist, f.height * 0.8)));
  return { crest, vein, all: Math.min(1, (crest * 0.95 + vein * 0.85 + rest) * Math.max(0, patch) * foot) };
}

// ---------------------------------------------------------------------------------- the marks

/** One pass of the brush: its marks' spacing and size against a middling dot, their ink and their light at night. */
interface Pass {
  readonly spacing: number;
  readonly size: number;
  /** How drawn out sideways: length beyond its height. */
  readonly long: readonly [number, number];
  readonly ink: readonly [number, number];
  readonly light: readonly [number, number];
  /** When it is painted, within its fold's painting (0..1). */
  readonly order: readonly [number, number];
}
export const PASSES: readonly Pass[] = [
  { spacing: 2.1, size: 2.6, long: [1.1, 2.3], ink: [0.1, 0.24], light: [0.014, 0.034], order: [0, 0.35] },
  { spacing: 1, size: 1.05, long: [0.9, 2.0], ink: [0.4, 0.84], light: [0.05, 0.22], order: [0.2, 0.55] },
  { spacing: 1.1, size: 0.95, long: [0.5, 1.4], ink: [0.8, 0.99], light: [0.38, 0.85], order: [0.5, 0.4] },
];

/** The marks of the picture, ready for a dot cloud. */
export interface Marks {
  readonly count: number;
  readonly positions: Float32Array;
  readonly sizes: Float32Array;
  /** Tone: 0 near ink .. 1 far ink; light at night; ink by day. */
  readonly tones: Float32Array;
  /** Length beyond its height (units), tilt, height above the foot in depths of mist, phase of its fold's mist. */
  readonly shape: Float32Array;
  /** Group, order within the painting, distance, kind of pass. */
  readonly place: Float32Array;
}

/** A growing table of numbers, up to four to a row. */
class Bag {
  count = 0;
  private data: Float32Array;
  constructor(
    private readonly width: number,
    capacity = 4096,
  ) {
    this.data = new Float32Array(capacity * width);
  }
  push(a: number, b = 0, c = 0, d = 0): void {
    const at = this.count * this.width;
    if (at + this.width > this.data.length) {
      const next = new Float32Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    const { data, width } = this;
    data[at] = a;
    if (width > 1) data[at + 1] = b;
    if (width > 2) data[at + 2] = c;
    if (width > 3) data[at + 3] = d;
    this.count++;
  }
  done(): Float32Array {
    return this.data.slice(0, this.count * this.width);
  }
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Pixels of a 1080-line picture to a degree. */
export const PX_PER_DEGREE = 1410 * (Math.PI / 180);

/** A gap left in the folds behind a waterfall: marks keep out of it and gather at its edges. */
export interface Gap {
  readonly distance: number;
  /** Azimuth of its middle at an elevation, and half its width (degrees); null where it does not reach. */
  at(el: number): { az: number; half: number } | null;
}

/**
 * Lays the marks of every fold. `spread` is the spacing of the marks against their natural one
 * (1 = as the numbers above say): `paintFolds` chooses it so that the total comes out right. A
 * generator, because it is half a second's work: whoever drives it may rest between two rows.
 */
function* layMarks(folds: readonly Fold[], spread: number, seed: number, gaps: readonly Gap[], limit: number): Generator<void, Marks> {
  const noise = new Noise2(seed + 3);
  const rand = seeded(seed * 7 + 1);
  const positions = new Bag(3);
  const sizes = new Bag(1);
  const tones = new Bag(4);
  const shape = new Bag(4);
  const place = new Bag(4);
  const bulk = Math.pow(spread, 0.72);
  for (const f of folds) {
    const { spec } = f;
    const dot = (spec.dot / PX_PER_DEGREE) * bulk;
    const tone = smooth(80, 420, spec.distance);
    const mine = gaps.filter((g) => spec.distance >= g.distance * 0.985);
    for (let kind = 0; kind < PASSES.length; kind++) {
      const pass = PASSES[kind]!;
      const pitch = ((spec.dot / PX_PER_DEGREE) * pass.spacing * spread) / Math.sqrt(Math.max(0.05, spec.density));
      const rows = Math.ceil((f.height + 0.5) / (pitch * 0.7));
      let load = rand();
      let below = kind === 2 ? -pitch * 0.55 : -pitch * 0.12;
      for (let row = 0; row < rows && below < f.height; row++) {
        yield;
        let az = f.az0 + rand() * pitch * 2;
        while (az < f.az1) {
          const i = Math.min(f.crest.length - 2, Math.max(0, Math.floor((az - f.az0) / f.step)));
          const steep = (f.crest[i + 1]! - f.crest[i]!) / f.step;
          // The brush walks along the form, so a steep flank gets as many marks as a level one.
          az += (pitch * (1.55 + rand() * 0.9)) / Math.sqrt(1 + steep * steep * 0.85);
          if (az >= f.az1) break;
          const under = below + (rand() - 0.5) * pitch * 0.7;
          const top = crestAt(f, az);
          const el = top - under;
          if (el < f.foot || el < coverAt(f, az) - 0.4) continue;
          const c = crowding(f, noise, az, under);
          const lee = leeAt(f, az);
          let chance = kind === 0 ? Math.min(1, c.all * 1.15 + 0.05 * c.crest) : kind === 1 ? c.all : c.crest * c.crest * c.crest * 0.7 + c.vein * c.vein * 0.8;
          let edge = 0;
          for (const g of mine) {
            const w = g.at(el);
            if (!w) continue;
            const off = Math.abs(az - w.az) / w.half;
            if (off < 0.95) chance = 0;
            else edge = Math.max(edge, 1 - smooth(0.95, 2.6, off));
          }
          // The lit side is left open: an outline that closes all round is a scale, not a hill.
          chance = Math.min(1, chance * mix(kind === 0 ? 0.6 : 0.72, 1, lee) + edge * 0.6);
          if (rand() > chance) continue;
          // The brush: wet when dipped, drier with every mark.
          load -= 0.05 + rand() * 0.09;
          if (load < 0.05) load = 0.8 + rand() * 0.2;
          const wet = noise.get(az * 0.8 + 31, under * 0.9 + f.index) * 0.5 + 0.5;
          const heft = (0.62 + load * 0.5 + (rand() - 0.5) * 0.36) * (0.82 + wet * 0.36);
          const size = dot * pass.size * heft * (kind === 2 && rand() < 0.12 ? 1.6 : 1);
          const long = size * mix(pass.long[0], pass.long[1], rand() * 0.6 + wet * 0.4);
          const strength = 0.35 + 0.65 * Math.min(1, c.all * 0.75 + load * 0.35 + edge * 0.4);
          const near = spec.distance * (1 - 0.004 - 0.003 * kind);
          const p = pointAt(az, el, near);
          const unit = near * (Math.PI / 180);
          const across = (az - f.az0) / Math.max(1, f.az1 - f.az0);
          positions.push(p[0], p[1], p[2]);
          sizes.push(size * unit);
          tones.push(
            tone * (kind === 2 ? 0.45 : 1) + (rand() - 0.5) * 0.14,
            mix(pass.light[0], pass.light[1], strength * (0.45 + rand() * 0.55)) * spec.light * mix(1, 0.42, tone) * mix(1.15, 0.5, lee),
            mix(pass.ink[0], pass.ink[1], strength * (0.55 + rand() * 0.45)) * spec.tone * mix(0.46, 1, Math.max(lee, edge)),
            rand(),
          );
          shape.push(long * unit, steep * -0.1 + (rand() - 0.5) * 0.22, (el - f.foot) / spec.mist, f.phase);
          place.push(f.group, Math.min(1, pass.order[0] + pass.order[1] * (0.5 * (under / Math.max(0.5, f.height)) + 0.4 * across + 0.1 * rand())), spec.distance, kind);
          if (positions.count >= limit) return finish(positions, sizes, tones, shape, place);
        }
        // Rows part as they go down.
        below += pitch * (0.62 + 0.42 * Math.min(2.4, Math.max(0, below) / spec.fall));
      }
    }
  }
  return finish(positions, sizes, tones, shape, place);
}

function finish(positions: Bag, sizes: Bag, tones: Bag, shape: Bag, place: Bag): Marks {
  return { count: positions.count, positions: positions.done(), sizes: sizes.done(), tones: tones.done(), shape: shape.done(), place: place.done() };
}

/** Power by which the number of marks grows as they move together. */
const GROWTH = 1.81;

/**
 * Paints the folds with about `count` marks: fewer marks stand further apart and are larger, so the
 * picture keeps its weight at every quality level.
 */
export function* paintFolds(folds: readonly Fold[], count: number, seed: number, gaps: readonly Gap[] = []): Generator<void, Marks> {
  if (count <= 0) return finish(new Bag(3, 1), new Bag(1, 1), new Bag(4, 1), new Bag(4, 1), new Bag(4, 1));
  // A rough sketch first, to learn how many marks these mountains take. (Marks on crests stand along
  // lines, not over an area, so the number grows a little slower than the square of their closeness.)
  const sketch = 2.6;
  const drawn = Math.max(1, (yield* layMarks(folds, sketch, seed, gaps, 60_000)).count);
  return yield* layMarks(folds, sketch * Math.pow(drawn / count, 1 / GROWTH), seed, gaps, Math.ceil(count * 1.12));
}

/** Drives such a piece of work to its end at once (tests), or with rests (`atEase`). */
export function atOnce<T>(work: Generator<void, T>): T {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

/** Works in slices of a few milliseconds, letting frames through in between. */
export async function atEase<T>(work: Generator<void, T>, slice = 9): Promise<T> {
  let start = performance.now();
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
    if (performance.now() - start > slice) {
      await new Promise((r) => setTimeout(r, 0));
      start = performance.now();
    }
  }
}

// ------------------------------------------------------------------------- the ground they stand on

/**
 * The land at a place: the lake everywhere, and each fold as a ridge along its own arc. What stands
 * on a crest asks here how high it is, and whose crest it is.
 */
export function landAt(folds: readonly Fold[], x: number, zz: number): { y: number; fold: Fold | null } {
  const at = seenAt(x, EYE.y, zz);
  let y = WATER;
  let fold: Fold | null = null;
  for (const f of folds) {
    if (f.group !== 0) continue;
    const off = Math.abs(at.distance - f.spec.distance) / (f.spec.distance * 0.05);
    if (off >= 1 || at.az < f.az0 || at.az > f.az1) continue;
    const top = WATER + (pointAt(at.az, crestAt(f, at.az), f.spec.distance)[1] - WATER) * (1 - off * off);
    if (top <= y) continue;
    y = top;
    fold = f;
  }
  return { y, fold };
}
