import { seeded } from '@prismfall/sdk';
import { ALONG, ARCS, DEG, azimuthFrom, bend, climbOf, direction, dot3, iceIndex, inPicture, minDeviation, openness, smooth, trace, type Arc, type Calm, type Lens, type Rgb, type Vec } from './optics';

/**
 * The crystals of the display. Each dot is one: two faces of a hexagonal plate or column, turned the
 * way it falls, and one colour of the light. Plates and columns fall flat, and that is all it takes:
 * plates make the sundogs and the arc overhead, columns lying level the tangent and lateral arcs,
 * crystals that tumble the two rings, and upright faces the parhelic circle.
 *
 * Of all orientations only a few send light to the viewer, so they are drawn here, once, by trying
 * at random and keeping those that do: the arcs come out as dense, as soft and as coloured as real
 * ones because nothing else was put in.
 */
type Out = [number, number, number];

/** Shares of the crystals by arc. */
export type Shares = Readonly<Record<Arc, number>>;
export const SHARES: Shares = { halo22: 0.44, dogs: 0.2, circle: 0.09, tangent: 0.03, halo46: 0.12, lateral: 0.08, cza: 0.03, pillar: 0.01 };

export interface CrystalOptions {
  readonly count: number;
  readonly seed: number;
  /** The light's lowest and highest altitude over a run (degrees): a crystal must flash at both. */
  readonly altitudes: readonly [number, number];
  readonly lens: Lens;
  readonly calm: Calm;
  readonly shares: Shares;
  /** Wobble of falling plates and columns (degrees): the softness of the arcs. */
  readonly wobble: number;
  /** Share of the crystals kept outside the picture, for a headset or a turned camera. */
  readonly beyond: number;
  /** Share kept of the light that strays far outside a ring. */
  readonly stray: number;
  /** Nearest and furthest of them (world units). */
  readonly distance: readonly [number, number];
  /** Apparent diameter of the smallest and largest, in pixels of a 1080-line picture. */
  readonly pixels: readonly [number, number];
  /** Seconds between two flashes at one place, shortest and longest. */
  readonly period: readonly [number, number];
  /** Width of the picture the crystals are made for (21:9). */
  readonly aspect: number;
}

export interface CrystalCloud {
  /** How many were found (never more than asked for). */
  count: number;
  /** Distance, phase (0..1) and period (s): the display works out the place itself. */
  readonly positions: Float32Array;
  /** Apparent size, radians. */
  readonly sizes: Float32Array;
  /** The colour of its light, averaging to white. */
  readonly colors: Float32Array;
  /** Entry face, and arc number + how far along its arc (0..1) x 0.98. */
  readonly extra: Float32Array;
  /** Exit face (zero: mirrored), and place in the spectrum (0..1). */
  readonly extraB: Float32Array;
}

/** A pixel of a 1080-line picture with the game's 42 degree view, in radians. */
export const PIXEL = (2 * Math.tan(21 * DEG)) / 1080;

const HUES: readonly (readonly [number, number, number, number])[] = [
  [0, 1, 0.05, 0.02],
  [0.18, 1, 0.3, 0.02],
  [0.34, 1, 0.82, 0.06],
  [0.5, 0.2, 1, 0.22],
  [0.66, 0.05, 0.75, 1],
  [0.83, 0.12, 0.28, 1],
  [1, 0.45, 0.1, 1],
];
function rawHue(hue: number, out: Rgb): Rgb {
  let i = 0;
  while (i < HUES.length - 2 && hue > HUES[i + 1]![0]) i++;
  const a = HUES[i]!;
  const b = HUES[i + 1]!;
  const t = Math.min(1, Math.max(0, (hue - a[0]) / (b[0] - a[0])));
  for (let c = 0; c < 3; c++) out[c] = a[c + 1]! + (b[c + 1]! - a[c + 1]!) * t;
  return out;
}
/** So that all of them together are white. */
const WHITE: Rgb = (() => {
  const sum: Rgb = [0, 0, 0];
  const c: Rgb = [0, 0, 0];
  for (let i = 0; i < 64; i++) {
    rawHue((i + 0.5) / 64, c);
    for (let k = 0; k < 3; k++) sum[k]! += c[k]! / 64;
  }
  return sum;
})();
/** The colour of one wavelength (0 red .. 1 violet), scaled so that the whole spectrum adds up to white. */
export function spectrum(hue: number, out: Rgb = [0, 0, 0]): Rgb {
  rawHue(hue, out);
  for (let k = 0; k < 3; k++) out[k] = out[k]! / WHITE[k]!;
  return out;
}

/** How far along its arc a direction stands: the order the display unfolds in (`display` in optics.ts uses the same). */
export function alongOf(arc: Arc, v: Vec, light: Vec): number {
  if (arc === 'halo22' || arc === 'halo46' || arc === 'lateral') return climbOf(v, light);
  if (arc === 'pillar') return 0;
  if (arc === 'tangent') {
    const wx = v[0] - light[0];
    const wz = v[2] - light[2];
    return Math.min(1, Math.abs(light[0] * wz - light[2] * wx) / Math.max(1e-6, Math.hypot(wx, wz)));
  }
  const [a, b] = ALONG[arc];
  return Math.min(1, Math.max(0, (Math.abs(azimuthFrom(v, light)) - a) / (b - a)));
}

const cross = (a: Vec, b: Vec, out: Out): Out => {
  const x = a[1] * b[2] - a[2] * b[1];
  const y = a[2] * b[0] - a[0] * b[2];
  out[2] = a[0] * b[1] - a[1] * b[0];
  out[0] = x;
  out[1] = y;
  return out;
};
const unit = (v: Out): Out => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  v[0] /= l;
  v[1] /= l;
  v[2] /= l;
  return v;
};

/** Makes the orientations that occur in the air. */
class Tumbler {
  readonly entry: Out = [0, 0, 0];
  readonly exit: Out = [0, 0, 0];
  private readonly a: Out = [0, 0, 0];
  private readonly b: Out = [0, 0, 0];
  private readonly c: Out = [0, 0, 0];

  constructor(
    private readonly rand: () => number,
    private readonly wobble: number,
  ) {}

  private gauss(): number {
    return Math.sqrt(-2 * Math.log(1 - this.rand() * 0.999999)) * Math.cos(2 * Math.PI * this.rand());
  }

  /** `this.a` and `this.b` across the axis `this.c`. */
  private frame(): void {
    const { a, b, c } = this;
    cross(c, Math.abs(c[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], a);
    unit(a);
    cross(c, a, b);
  }

  private aside(angle: number, out: Out): void {
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    for (let i = 0; i < 3; i++) out[i] = this.a[i]! * x + this.b[i]! * y;
  }

  /** Two prism faces 60 degrees apart (their normals turned 120), about the axis `c`. */
  private prism(): void {
    const at = this.rand() * 2 * Math.PI;
    this.aside(at, this.entry);
    this.aside(at + ((this.rand() < 0.5 ? 1 : -1) * 2 * Math.PI) / 3, this.exit);
  }

  /** An axis pointing up but for its wobble (plates), or level (columns). */
  private axis(level: boolean): void {
    const { c } = this;
    const w = this.wobble * DEG;
    if (level) {
      const turn = this.rand() * 2 * Math.PI;
      c[0] = Math.cos(turn);
      c[1] = this.gauss() * w * 0.6;
      c[2] = Math.sin(turn);
    } else {
      c[0] = this.gauss() * w;
      c[1] = 1;
      c[2] = this.gauss() * w;
    }
    unit(c);
    this.frame();
  }

  /** One crystal of the kind that makes `arc`, turned at random; `false`: not one that could. */
  turn(arc: Arc, light: Vec, altitude: number): boolean {
    const { rand, entry, exit, c } = this;
    switch (arc) {
      case 'halo22':
      case 'halo46': {
        // Any way up: the face the light enters by, seen as large as it stands to the light.
        c[0] = light[0];
        c[1] = light[1];
        c[2] = light[2];
        this.frame();
        const r = Math.sqrt(rand());
        this.aside(rand() * 2 * Math.PI, entry);
        const up = Math.sqrt(1 - r * r);
        for (let i = 0; i < 3; i++) entry[i] = entry[i]! * r + light[i]! * up;
        for (let i = 0; i < 3; i++) c[i] = entry[i]!;
        this.frame();
        this.aside(rand() * 2 * Math.PI, exit);
        if (arc === 'halo22') for (let i = 0; i < 3; i++) exit[i] = exit[i]! * Math.sqrt(0.75) - entry[i]! * 0.5;
        return true;
      }
      case 'dogs':
        this.axis(false);
        this.prism();
        return true;
      case 'tangent':
        this.axis(true);
        this.prism();
        return true;
      case 'cza':
        this.axis(false);
        for (let i = 0; i < 3; i++) entry[i] = c[i]!;
        this.aside(rand() * 2 * Math.PI, exit);
        return true;
      case 'lateral': {
        // In by a side and out by an end, or the other way.
        this.axis(true);
        const flip = rand() < 0.5 ? 1 : -1;
        const end = rand() < 0.5 ? entry : exit;
        const side = end === entry ? exit : entry;
        for (let i = 0; i < 3; i++) end[i] = c[i]! * flip;
        this.aside(rand() * 2 * Math.PI, side);
        return true;
      }
      case 'circle':
      case 'pillar': {
        // The mirror that shows the light in a chosen place: an upright face, or a flat one that rocks.
        const to: Out = [0, 0, 0];
        if (arc === 'circle') direction((rand() < 0.5 ? 1 : -1) * (14 + 66 * rand() ** 1.6), altitude + this.gauss() * this.wobble * 0.35, to);
        else direction(this.gauss() * 0.5, altitude + (rand() < 0.75 ? 1 : -1) * -8 * Math.log(1 - 0.97 * rand()), to);
        for (let i = 0; i < 3; i++) entry[i] = to[i]! - light[i]!;
        unit(entry);
        exit[0] = exit[1] = exit[2] = 0;
        return true;
      }
    }
  }
}

/**
 * Grows the crystals a slice at a time (it yields between slices, so that a world can be built
 * without holding up a frame). The cloud it returns is filled as it goes.
 */
export function* growCrystals(o: CrystalOptions): Generator<void, CrystalCloud> {
  const n = Math.max(0, Math.floor(o.count));
  const cloud: CrystalCloud = { count: 0, positions: new Float32Array(n * 3), sizes: new Float32Array(n), colors: new Float32Array(n * 3), extra: new Float32Array(n * 4), extraB: new Float32Array(n * 4) };
  const rand = seeded(o.seed);
  const tumbler = new Tumbler(rand, o.wobble);
  const [low, high] = o.altitudes;
  const lights = [direction(0, low), direction(0, high)] as const;
  const middle = (low + high) / 2;
  const noon = direction(0, middle);
  const v: Out = [0, 0, 0];
  const shown: Out = [0, 0, 0];
  const ink: Rgb = [0, 0, 0];
  const total = ARCS.reduce((s, a) => s + Math.max(0, o.shares[a]), 0) || 1;
  let i = 0;
  let work = 0;
  for (let k = 0; k < ARCS.length; k++) {
    const arc = ARCS[k]!;
    const end = Math.min(n, i + Math.round((n * Math.max(0, o.shares[arc])) / total));
    if (o.shares[arc] <= 0) continue;
    const wedge = arc === 'halo22' ? 60 : arc === 'halo46' ? 90 : 0;
    // A crystal that never sends light anywhere useful must not hold the world up.
    let tries = (end - i) * 900 + 2000;
    while (i < end && tries-- > 0) {
      if (++work % 40_000 === 0) yield;
      if (!tumbler.turn(arc, noon, middle)) continue;
      const { entry, exit } = tumbler;
      const hue = rand();
      const index = iceIndex(hue);
      if (!trace(noon, entry, exit, index, v)) continue;
      bend(v, noon, o.lens, shown);
      if (openness(shown, o.calm) < 0.03) continue;
      let keep = inPicture(shown, o.aspect, 1.06) ? 1 : o.beyond;
      if (wedge > 0) {
        // Far outside its bright edge a ring is only a faint light all over the sky: a sprinkling is enough.
        const over = Math.acos(Math.min(1, Math.max(-1, dot3(v, noon)))) / DEG - minDeviation(wedge, index);
        keep *= o.stray + (1 - o.stray) * (1 - smooth(0.8, 5.5, over));
      }
      if (rand() > keep) continue;
      // It must go on flashing while the light climbs.
      if (!trace(lights[0], entry, exit, index, v) || !trace(lights[1], entry, exit, index, v)) continue;
      const reach = Math.pow(o.distance[1] / o.distance[0], rand());
      cloud.positions[i * 3] = o.distance[0] * reach;
      cloud.positions[i * 3 + 1] = rand();
      cloud.positions[i * 3 + 2] = o.period[0] + (o.period[1] - o.period[0]) * rand();
      // Many small, few large.
      cloud.sizes[i] = PIXEL * (o.pixels[0] + (o.pixels[1] - o.pixels[0]) * rand() ** 3);
      const white = exit[0] === 0 && exit[1] === 0 && exit[2] === 0;
      if (white) ink[0] = ink[1] = ink[2] = 1;
      else spectrum(hue, ink);
      trace(noon, entry, exit, index, v);
      for (let c = 0; c < 3; c++) {
        cloud.colors[i * 3 + c] = ink[c]!;
        cloud.extra[i * 4 + c] = entry[c]!;
        cloud.extraB[i * 4 + c] = exit[c]!;
      }
      cloud.extra[i * 4 + 3] = k + alongOf(arc, v, noon) * 0.98;
      cloud.extraB[i * 4 + 3] = hue;
      i++;
    }
  }
  cloud.count = i;
  return cloud;
}

/** The whole cloud at once (tests, and builds that need not share the frame). */
export function crystals(o: CrystalOptions): CrystalCloud {
  const g = growCrystals(o);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}
