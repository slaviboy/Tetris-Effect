import { Noise2 } from '@prismfall/sdk';

/**
 * The land of Monsoon Terraces (pure TypeScript, tested in terraces.test.ts): two hillsides and the
 * valley between them, and the stair that farmers cut into it.
 *
 * There is one smooth hillside, `smooth(x, z)`. The stair is that hillside read in steps: where the
 * smooth height lies between two levels the ground is level water at the lower one, and where it
 * passes a level there is a bank. So a step is broad where the hill is gentle and narrow where it is
 * steep, its edge is a contour line, which never crosses another, and a hollow in the hill makes the
 * crescents. Mesh, water, rice, banks, lanterns and spills are all read off the same function.
 *
 * The hillside is laid out from the player's eye. Water shows from above only, and it shows the more
 * the gentler the hill is against the angle it is looked at: a hillside that lies `depth` below the
 * eye at distance `at` and comes up with distance to the power `climb` shows 1 / `climb` times as
 * much mirror as bank at every distance. Spurs and hollows bend it by a share of its distance, so
 * they are as large on screen far away as they are near.
 */

/** The eye of the stage's resting camera. */
export const EYE = { x: 0, y: 1.3, z: 31 } as const;

const DEG = 180 / Math.PI;

/** Undulation of the hillside: how far it bends it (share of the distance), degrees across, and share of the distance along. */
export type Fold = readonly [strength: number, degrees: number, reach: number];

/** A gentler place in the hill, where a step lies broad. */
export interface Shelf {
  /** Degrees left (negative) or right of straight ahead, and units from the eye. */
  readonly azimuth: number;
  readonly distance: number;
  /** Degrees across, and units from front to back. */
  readonly span: number;
  readonly length: number;
  /** 0 leaves the slope as it is, 1 makes the middle of the shelf level. */
  readonly gentle: number;
}

/** The form of the land; every number comes from the manifest (`landShape` in landShape.ts says what each does). */
export interface LandShape {
  readonly seed: number;
  readonly steps: number;
  readonly lowest: number;
  readonly rise: readonly [number, number];
  readonly at: number;
  readonly depth: readonly [number, number];
  readonly climb: readonly [number, number];
  readonly shoulder: readonly [number, number];
  readonly upper: { readonly from: readonly [number, number]; readonly rise: readonly [number, number]; readonly power: number };
  readonly valley: { readonly depth: number; readonly fall: number; readonly floor: readonly [number, number]; readonly flank: readonly [number, number]; readonly wander: number };
  readonly spurs: Fold;
  readonly folds: Fold;
  readonly shelves: readonly Shelf[];
  readonly bank: { readonly width: number; readonly height: number; readonly uneven: number };
}

/** The map behind `inSight`: degrees, and distances that grow by a hundredth and a half. */
const SKYLINE = { from: -48, step: 0.4, columns: 241, near: 34, grow: 1.015, rows: 180 } as const;

const smooth01 = (t: number): number => {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A place on the hillside and its slope. */
export interface Slope {
  /** Smooth height. */
  s: number;
  /** Uphill, a unit vector on the ground plane, and the height gained per unit along it. */
  ux: number;
  uz: number;
  g: number;
}

/** What stands at a point: water, the bank that holds it, or the hillside below and above the stair. */
export type Ground = 'water' | 'bank' | 'hill';

/** One bank of the stair, followed along its contour. */
export interface BankLine {
  /** The step it holds. */
  readonly level: number;
  /** -1 on the left hill, 1 on the right one. */
  readonly side: -1 | 1;
  /** x, z of the lip, in order. */
  readonly points: Float32Array;
  /** Distance along it at each point. */
  readonly along: Float32Array;
  readonly length: number;
}

/** The hillside, its stair, and everything the other parts of the world ask about them. */
export class Terraces {
  /** Water level of every step, lowest first, and one more: where the stair ends at its top. */
  readonly levels: Float64Array;
  readonly count: number;
  private readonly spur: Noise2;
  private readonly fold: Noise2;
  private readonly trodden: Noise2;
  /** Banks, traced on first use. */
  private lines: BankLine[] | null = null;

  constructor(readonly shape: LandShape) {
    this.count = shape.steps;
    this.levels = new Float64Array(shape.steps + 1);
    let y = shape.lowest;
    for (let k = 0; k <= shape.steps; k++) {
      this.levels[k] = y;
      y += mix(shape.rise[0], shape.rise[1], k / Math.max(1, shape.steps - 1));
    }
    this.spur = new Noise2(shape.seed * 13 + 5);
    this.fold = new Noise2(shape.seed * 29 + 11);
    this.trodden = new Noise2(shape.seed * 43 + 3);
  }

  /** Height of the smooth hillside. */
  smooth(x: number, z: number): number {
    const p = this.shape;
    const dx = x - EYE.x;
    const dz = EYE.z - z;
    const r = Math.max(8, Math.hypot(dx, dz));
    const az = Math.max(-120, Math.min(120, Math.atan2(dx, dz) * DEG));
    const right = smooth01((az + 8) / 16);
    const log = Math.log(r / p.at);
    const [s1, a1, l1] = p.spurs;
    const [s2, a2, l2] = p.folds;
    // Everything the hill does, it does along its distance: bends make spurs and hollows.
    const bend = s1 * 2 * this.spur.get(az / a1 + 40, log / l1 + 7) + s2 * 2 * this.fold.get(az / a2 + 90, log / l2 + 31);
    const away = log + bend;
    const depth = mix(p.depth[0], p.depth[1], right);
    const climb = mix(p.climb[0], p.climb[1], right);
    const shoulder = mix(p.shoulder[0], p.shoulder[1], right);
    let under = depth * Math.exp(-climb * away) * (1 - shoulder * smooth01((Math.abs(az) - 18) / 26));
    for (const s of p.shelves) {
      const across = (az - s.azimuth) / s.span;
      const over = (r - s.distance) / s.length;
      const near = across * across + over * over;
      // Takes the slope away in its middle, and gives it back at its edges.
      if (near < 9) under += s.gentle * ((climb * under) / s.distance) * (r - s.distance) * Math.exp(-near);
    }
    // Above the stair the hill steepens towards its ridge.
    const from = mix(p.upper.from[0], p.upper.from[1], right);
    const over = (r * (1 + bend) - from) / 100;
    if (over > 0) under -= mix(p.upper.rise[0], p.upper.rise[1], right) * Math.pow(over, p.upper.power);
    // Between the hills the valley falls away.
    const v = p.valley;
    const off = Math.abs(dx - v.wander * Math.sin(r / 62 + 0.7) * smooth01((r - 50) / 120));
    const floor = v.floor[0] + v.floor[1] * r;
    const flank = v.flank[0] + v.flank[1] * r;
    const inValley = 1 - smooth01((off - floor) / (flank - floor) + bend * 0.8);
    if (inValley > 0) under = mix(under, v.depth + v.fall * (r - p.at), inValley);
    return EYE.y - under;
  }

  /** Smooth height and slope at a point, written to `out`. */
  slope(x: number, z: number, out: Slope): Slope {
    const e = 0.35;
    const gx = (this.smooth(x + e, z) - this.smooth(x - e, z)) / (2 * e);
    const gz = (this.smooth(x, z + e) - this.smooth(x, z - e)) / (2 * e);
    const g = Math.max(1e-4, Math.hypot(gx, gz));
    out.s = this.smooth(x, z);
    out.g = g;
    out.ux = gx / g;
    out.uz = gz / g;
    return out;
  }

  /** The step a smooth height belongs to: -1 below the stair, `count` above it. */
  step(s: number): number {
    const y = this.levels;
    if (s < (y[0] as number)) return -1;
    if (s >= (y[this.count] as number)) return this.count;
    let lo = 0;
    let hi = this.count;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (s >= (y[m] as number)) lo = m;
      else hi = m;
    }
    return lo;
  }

  /** Height gained by step `k`. */
  rise(k: number): number {
    return (this.levels[k + 1] as number) - (this.levels[k] as number);
  }

  /** How wide the top of a bank is at a place: trodden narrow here, left broad there. */
  bankWidth(x: number, z: number): number {
    const n = this.trodden.get(x / 5.4, z / 5.4) + this.trodden.get(x / 2.1 + 40, z / 2.1) * 0.55;
    return this.shape.bank.width * Math.max(0.5, Math.min(1.55, 1 + this.shape.bank.uneven * n));
  }

  /** How much smooth height a bank `wide` units wide takes up on step `k` where the slope is `g`: never more than a third of the step. */
  bankSpan(k: number, g: number, wide: number): number {
    return Math.min(wide * g, 0.32 * this.rise(k));
  }

  /** For every direction and distance, how high the land before it stands in the picture (made on first use). */
  private skyline: Float32Array | null = null;

  /**
   * Whether the eye sees a point: nothing of the land before it stands higher in the picture.
   * Looked up in a map of the whole view, so that thousands of places can be asked about.
   */
  inSight(x: number, y: number, z: number): boolean {
    const { from, step, columns, near, grow, rows } = SKYLINE;
    if (!this.skyline) {
      const map = new Float32Array(columns * rows);
      for (let i = 0; i < columns; i++) {
        const a = (from + i * step) / DEG;
        let high = -Infinity;
        for (let j = 0; j < rows; j++) {
          const r = near * Math.pow(grow, j);
          const s = this.smooth(EYE.x + Math.sin(a) * r, EYE.z - Math.cos(a) * r);
          const k = this.step(s);
          const top = k < 0 || k >= this.count ? s : (this.levels[k] as number) + this.shape.bank.height * 0.6;
          high = Math.max(high, (top - EYE.y) / r);
          map[i * rows + j] = high;
        }
      }
      this.skyline = map;
    }
    const dx = x - EYE.x;
    const dz = EYE.z - z;
    const r = Math.hypot(dx, dz);
    const i = Math.round((Math.atan2(dx, dz) * DEG - from) / step);
    // The land up to a step before the point; what it stands on itself does not hide it.
    const j = Math.floor(Math.log((r - 1.2) / near) / Math.log(grow));
    if (i < 0 || i >= columns || j < 0) return j < 0;
    return (this.skyline[i * rows + Math.min(rows - 1, j)] as number) < (y - EYE.y) / r + 0.0012;
  }

  private readonly probe: Slope = { s: 0, ux: 0, uz: 0, g: 1 };

  /** What stands at a point. */
  ground(x: number, z: number): Ground {
    const o = this.slope(x, z, this.probe);
    const k = this.step(o.s);
    if (k < 0 || k >= this.count) return 'hill';
    return o.s - (this.levels[k] as number) < this.bankSpan(k, o.g, this.bankWidth(x, z)) ? 'bank' : 'water';
  }

  /** Height of the ground (water surface, bank or hillside). */
  height(x: number, z: number): number {
    const o = this.slope(x, z, this.probe);
    const k = this.step(o.s);
    if (k < 0 || k >= this.count) return o.s;
    const y = this.levels[k] as number;
    const into = (o.s - y) / this.bankSpan(k, o.g, this.bankWidth(x, z));
    return into < 1 ? y + this.shape.bank.height * (1 - into) : y;
  }

  /** 0 at the lowest water of the stair, 1 at its highest: everything that goes up or down the steps in turn goes by this. */
  rank(y: number): number {
    const lo = this.levels[0] as number;
    const hi = this.levels[this.count - 1] as number;
    return Math.max(0, Math.min(1, (y - lo) / (hi - lo)));
  }

  /**
   * Every bank of the stair between `near` and `far` units from the eye and up to `wide` degrees to
   * each side, followed along its contour. Found by walking outward along rays and tracing each new
   * crossing both ways.
   */
  banks(near = 40, far = 215, wide = 50): readonly BankLine[] {
    if (this.lines) return this.lines;
    const out: BankLine[] = [];
    const o: Slope = { s: 0, ux: 0, uz: 0, g: 1 };
    const cell = 2.2;
    const seen = new Map<number, Set<number>>();
    const key = (x: number, z: number): number => Math.round(x / cell) * 4096 + Math.round(z / cell);
    const known = (k: number, x: number, z: number): boolean => {
      const set = seen.get(k);
      if (!set) return false;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (set.has(key(x + i * cell, z + j * cell))) return true;
      return false;
    };
    const mark = (k: number, x: number, z: number): void => {
      let set = seen.get(k);
      if (!set) seen.set(k, (set = new Set()));
      set.add(key(x, z));
    };
    const inside = (x: number, z: number): boolean => {
      const dx = x - EYE.x;
      const dz = EYE.z - z;
      const r = Math.hypot(dx, dz);
      return r > near && r < far && Math.abs(Math.atan2(dx, dz) * DEG) < wide;
    };
    /** Follows the contour of level `k` from a point on it, to the left (dir 1) or right of uphill. */
    const follow = (k: number, x0: number, z0: number, dir: 1 | -1): number[] => {
      const y = this.levels[k] as number;
      const pts: number[] = [];
      let x = x0;
      let z = z0;
      for (let i = 0; i < 1400; i++) {
        this.slope(x, z, o);
        const len = 0.01 * Math.hypot(x - EYE.x, EYE.z - z);
        // Along the contour, then back onto it.
        let nx = x + o.uz * dir * len;
        let nz = z - o.ux * dir * len;
        for (let c = 0; c < 2; c++) {
          const e = this.smooth(nx, nz) - y;
          const pull = Math.max(-len, Math.min(len, e / o.g));
          nx -= o.ux * pull;
          nz -= o.uz * pull;
        }
        if (!inside(nx, nz) || Math.abs(this.smooth(nx, nz) - y) > 0.2) break;
        // Round a knoll and back where it began.
        if (i > 12 && Math.hypot(nx - x0, nz - z0) < len * 1.2) break;
        x = nx;
        z = nz;
        pts.push(x, z);
      }
      return pts;
    };
    for (let a = -wide + 1; a < wide; a += 3) {
      const sin = Math.sin(a / DEG);
      const cos = Math.cos(a / DEG);
      let last = this.step(this.smooth(EYE.x + sin * near, EYE.z - cos * near));
      for (let r = near + 0.5; r < far; r += 0.5) {
        const x = EYE.x + sin * r;
        const z = EYE.z - cos * r;
        const now = this.step(this.smooth(x, z));
        if (now === last) continue;
        const lo = Math.max(0, Math.min(now, last) + 1);
        const hi = Math.min(this.count - 1, Math.max(now, last));
        last = now;
        for (let k = lo; k <= hi; k++) {
          // Onto the contour itself.
          let px = x;
          let pz = z;
          for (let c = 0; c < 4; c++) {
            this.slope(px, pz, o);
            const pull = Math.max(-1, Math.min(1, (o.s - (this.levels[k] as number)) / o.g));
            px -= o.ux * pull;
            pz -= o.uz * pull;
          }
          if (Math.abs(this.smooth(px, pz) - (this.levels[k] as number)) > 0.05 || !inside(px, pz) || known(k, px, pz)) continue;
          const back = follow(k, px, pz, -1);
          const ahead = follow(k, px, pz, 1);
          const pts: number[] = [];
          for (let i = back.length - 2; i >= 0; i -= 2) pts.push(back[i] as number, back[i + 1] as number);
          pts.push(px, pz, ...ahead);
          for (let i = 0; i < pts.length; i += 2) mark(k, pts[i] as number, pts[i + 1] as number);
          if (pts.length < 16) continue;
          const n = pts.length / 2;
          const along = new Float32Array(n);
          let sumX = 0;
          for (let i = 0; i < n; i++) {
            sumX += pts[i * 2] as number;
            if (i > 0) along[i] = (along[i - 1] as number) + Math.hypot((pts[i * 2] as number) - (pts[i * 2 - 2] as number), (pts[i * 2 + 1] as number) - (pts[i * 2 - 1] as number));
          }
          out.push({ level: k, side: sumX < 0 ? -1 : 1, points: new Float32Array(pts), along, length: along[n - 1] as number });
        }
      }
    }
    this.lines = out;
    return out;
  }
}

/** Where a point stands in the picture: degrees from straight ahead, degrees above the horizon, units from the eye. */
export function seenAt(x: number, y: number, z: number): { azimuth: number; elevation: number; distance: number } {
  const dx = x - EYE.x;
  const dz = EYE.z - z;
  const flat = Math.hypot(dx, dz);
  return { azimuth: Math.atan2(dx, dz) * DEG, elevation: Math.atan2(y - EYE.y, flat) * DEG, distance: Math.hypot(flat, y - EYE.y) };
}

/** The stage's resting camera: how far it looks down, and half the height of its picture (degrees). */
const LENS = { down: 2, half: 21 } as const;

/** Where a point stands between the lower (-1) and the upper (1) edge of the resting camera's picture: what is below -1 is there for a headset only. */
export function inPicture(y: number, z: number): number {
  const dy = y - EYE.y;
  const dz = EYE.z - z;
  const down = LENS.down / DEG;
  const ahead = dz * Math.cos(down) - dy * Math.sin(down);
  return (dy * Math.cos(down) + dz * Math.sin(down)) / Math.max(1e-6, ahead) / Math.tan(LENS.half / DEG);
}

/**
 * Where the eye sees a point at height `h` above level water mirrored in that water: the place on the
 * surface, as a share of the way from the eye to the mirrored point. The same line is drawn in the
 * shaders (`mirrored` in nodes.ts).
 */
export function mirrorShare(eyeAbove: number, h: number): number {
  return eyeAbove / Math.max(1e-6, eyeAbove + h);
}

/** A place on a bank: `t` units along it, `into` 0 at the lip .. 1 at the water it holds. */
export function onBank(land: Terraces, line: BankLine, t: number, into: number, out: { x: number; y: number; z: number; ux: number; uz: number }): void {
  const { points, along } = line;
  const n = along.length;
  const c = Math.max(0, Math.min(line.length, t));
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if ((along[m] as number) <= c) lo = m;
    else hi = m;
  }
  const a = along[lo] as number;
  const b = along[hi] as number;
  const f = b > a ? (c - a) / (b - a) : 0;
  const x = mix(points[lo * 2] as number, points[hi * 2] as number, f);
  const z = mix(points[lo * 2 + 1] as number, points[hi * 2 + 1] as number, f);
  const tx = (points[hi * 2] as number) - (points[lo * 2] as number);
  const tz = (points[hi * 2 + 1] as number) - (points[lo * 2 + 1] as number);
  const len = Math.hypot(tx, tz) || 1;
  // Uphill is a quarter turn from the way the line runs; which way round is read off the land.
  let ux = -tz / len;
  let uz = tx / len;
  const gain = land.smooth(x + ux * 0.4, z + uz * 0.4) - land.smooth(x - ux * 0.4, z - uz * 0.4);
  if (gain < 0) {
    ux = -ux;
    uz = -uz;
  }
  const g = Math.max(1e-3, Math.abs(gain) / 0.8);
  const width = land.bankSpan(line.level, g, land.bankWidth(x, z)) / g;
  out.x = x + ux * width * into;
  out.z = z + uz * width * into;
  out.y = (land.levels[line.level] as number) + land.shape.bank.height * (1 - into);
  out.ux = ux;
  out.uz = uz;
}
