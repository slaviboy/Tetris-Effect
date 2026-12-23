import { Noise2, z } from '@prismfall/sdk';
import { DEG, EYE, smooth } from './optics';

/**
 * The pack ice, in plain numbers: flat floes carved by the wind into sastrugi, pressure ridges where
 * they were pushed together, and leads where they were pulled apart and the sea lies open. The ground
 * mesh is built from it (ice.ts), creatures stand on it, and the sea smoke, the snow glints and the
 * drifting snow are placed by it.
 */
export const zLead = z.object({
  /** Points along the middle of the water: x, z and full width there (0 closes it). */
  points: z.array(z.tuple([z.number(), z.number(), z.number().min(0)])).min(2),
  /** How much sea smoke it gives off beside the others. */
  smoke: z.number().min(0).default(1),
});
export const zRidge = z.object({
  from: z.tuple([z.number(), z.number()]),
  to: z.tuple([z.number(), z.number()]),
  height: z.number().positive(),
  /** Half its width at the foot. */
  width: z.number().positive(),
});
export type LeadSpec = z.infer<typeof zLead>;
export type RidgeSpec = z.infer<typeof zRidge>;

/**
 * Two leads run away from the viewer under the two sundogs, so that the water between the floes
 * carries their mirror images; a wide one lies far out across the view and steams; two cracks break
 * the near ice.
 */
export const LEADS: readonly LeadSpec[] = [
  { points: [[-25, 8, 5], [-24.5, -6, 8], [-28, -24, 10], [-35, -44, 12], [-46, -80, 15], [-71, -145, 21], [-119, -240, 26], [-200, -345, 22], [-300, -420, 0]], smoke: 1 },
  { points: [[62, 16, 4], [50, -4, 8], [45, -26, 9], [44, -48, 11], [49, -78, 14], [63, -122, 19], [87, -190, 26], [140, -275, 28], [240, -350, 20], [330, -400, 0]], smoke: 0.9 },
  { points: [[-330, -170, 10], [-230, -215, 34], [-140, -262, 46], [-40, -290, 40], [50, -288, 38], [130, -262, 48], [220, -212, 36], [320, -160, 10]], smoke: 1.3 },
  { points: [[-33, -40, 1], [-52, -50, 2.6], [-78, -52, 2.2], [-112, -66, 0]], smoke: 0.35 },
  { points: [[14, 2, 0], [19, -5, 1.1], [29, -9, 1.6], [45, -12, 1.2]], smoke: 0.2 },
];
export const RIDGES: readonly RidgeSpec[] = [
  { from: [-168, -78], to: [-56, -101], height: 3.6, width: 5 },
  { from: [68, -72], to: [186, -50], height: 4, width: 5.5 },
  { from: [-78, -12], to: [-41, -24], height: 1.5, width: 2.8 },
  { from: [-280, -180], to: [-98, -222], height: 6.5, width: 9 },
  { from: [104, -236], to: [310, -190], height: 7, width: 9 },
  { from: [-470, -400], to: [470, -430], height: 10, width: 16 },
];

export interface IceFieldOptions {
  /** World height of the ice (and of the water in it). */
  readonly base: number;
  readonly seed: number;
  /** Long low swells of the snow: height and length. */
  readonly swell: { readonly height: number; readonly length: number };
  /** Tongues of snow the wind has carved: height, length along the wind and width across it. */
  readonly sastrugi: { readonly height: number; readonly length: number; readonly width: number };
  /** How far (degrees) the wind has turned outward on either side (`windAt`). */
  readonly spread: number;
  readonly leads: readonly LeadSpec[];
  readonly ridges: readonly RidgeSpec[];
  /** Altitude of the light the ridges' shadows are cast by (degrees). */
  readonly shadowSun: number;
}

export const ICE_DEFAULTS: IceFieldOptions = {
  base: -12.5,
  seed: 17,
  swell: { height: 0.5, length: 70 },
  sastrugi: { height: 0.6, length: 26, width: 3 },
  spread: 11,
  leads: LEADS,
  ridges: RIDGES,
  shadowSun: 4.4,
};

/** Within this distance of the middle the wind still blows straight at the player; further out it has turned aside. */
export const WIND_TURN = 12;
/**
 * Which way the air moves at `x` (x and z of a unit vector). The wind comes out of the light and
 * parts around the player, `outward` degrees to either side, so everything it moves runs from the
 * horizon past the board and never across it.
 */
export function windAt(x: number, outward: number, out: [number, number]): [number, number] {
  out[0] = Math.min(1, Math.max(-1, x / WIND_TURN)) * Math.sin(outward * DEG);
  out[1] = Math.sqrt(Math.max(0, 1 - out[0] * out[0]));
  return out;
}

/** Distance from the middle over which the carving comes in: the snow in front of the board lies smooth. */
export const CARVED_FROM = [3, 15] as const;
/** Distance from the viewer over which the carving passes from the ground's shape into its shading. */
export const CARVED_TO = [42, 88] as const;

/** Four random numbers (0..1) of a cell, from its whole coordinates. */
function cellNumbers(a: number, b: number, seed: number, out: [number, number, number, number]): void {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(seed, 144269);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  h ^= h >>> 15;
  for (let i = 0; i < 4; i++) out[i] = ((h >>> (i * 8)) & 255) / 255;
}

/** Beyond this distance from any water the exact distance no longer matters. */
const FAR = 40;
/** No torn edge stands further than this from where the lead's own line would have it. */
const TORN_MOST = 4.2;

interface Channel {
  readonly id: number;
  readonly n: number;
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly half: Float32Array;
  /** Distance along the lead at each point. */
  readonly s: Float32Array;
  readonly length: number;
  readonly smoke: number;
}

/** A few pieces of a channel in a box, so that a place only looks at the water near it. */
interface Reach {
  readonly c: Channel;
  readonly from: number;
  readonly to: number;
  readonly box: readonly [number, number, number, number];
  readonly half: number;
}

/** A smooth channel through the given points (Catmull-Rom), as short straight pieces. */
function channel(lead: LeadSpec, id: number): Channel {
  const p = lead.points;
  const x: number[] = [];
  const zs: number[] = [];
  const half: number[] = [];
  const at = (i: number, k: 0 | 1 | 2): number => p[Math.min(p.length - 1, Math.max(0, i))]![k];
  for (let i = 0; i < p.length - 1; i++) {
    const run = Math.hypot(at(i + 1, 0) - at(i, 0), at(i + 1, 1) - at(i, 1));
    const pieces = Math.max(2, Math.min(12, Math.round(run / 5)));
    for (let j = 0; j < pieces; j++) {
      const t = j / pieces;
      const spline = (k: 0 | 1 | 2): number => {
        const [a, b, c, d] = [at(i - 1, k), at(i, k), at(i + 1, k), at(i + 2, k)];
        return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      };
      x.push(spline(0));
      zs.push(spline(1));
      half.push(Math.max(0, spline(2)) / 2);
    }
  }
  x.push(at(p.length - 1, 0));
  zs.push(at(p.length - 1, 1));
  half.push(at(p.length - 1, 2) / 2);
  const s = new Float32Array(x.length);
  for (let i = 1; i < x.length; i++) s[i] = s[i - 1]! + Math.hypot(x[i]! - x[i - 1]!, zs[i]! - zs[i - 1]!);
  return { id, n: x.length, x: Float32Array.from(x), z: Float32Array.from(zs), half: Float32Array.from(half), s, length: s[x.length - 1]!, smoke: lead.smoke };
}

const PIECES = 8;
function reaches(c: Channel): Reach[] {
  const out: Reach[] = [];
  for (let from = 0; from < c.n - 1; from += PIECES) {
    const to = Math.min(c.n - 1, from + PIECES);
    const xs = c.x.subarray(from, to + 1);
    const zs = c.z.subarray(from, to + 1);
    out.push({ c, from, to, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], half: Math.max(...c.half.subarray(from, to + 1)) });
  }
  return out;
}

export class IceField {
  readonly o: IceFieldOptions;
  readonly channels: readonly Channel[];
  /** The pieces of each lead. */
  private readonly reaches: readonly (readonly Reach[])[];
  private readonly noise: Noise2;
  private readonly aside: number;
  private readonly ahead: number;
  private readonly slope: number;
  private readonly cell: [number, number, number, number] = [0, 0, 0, 0];

  constructor(o: Partial<IceFieldOptions> = {}) {
    this.o = { ...ICE_DEFAULTS, ...o };
    this.noise = new Noise2(this.o.seed);
    this.channels = this.o.leads.map(channel);
    this.reaches = this.channels.map(reaches);
    this.aside = Math.sin(this.o.spread * DEG);
    this.ahead = Math.cos(this.o.spread * DEG);
    this.slope = Math.tan(this.o.shadowSun * DEG);
  }

  /** A line broken into straight pieces `step` long, -1..1: how a sheet of ice tears. */
  private broken(s: number, step: number, salt: number): number {
    const u = s / step;
    const i = Math.floor(u);
    cellNumbers(i, salt, this.o.seed, this.cell);
    const a = this.cell[0];
    cellNumbers(i + 1, salt, this.o.seed, this.cell);
    return (a + (this.cell[0] - a) * (u - i)) * 2 - 1;
  }

  /** Distance to the nearest edge between ice and water: negative on the water, at most `FAR` away from it. */
  lead(x: number, z: number): number {
    let nearest = FAR;
    for (const lead of this.reaches) {
      // Each lead has its own torn edge; where two meet, the water of both is open.
      let best = Math.min(FAR, nearest + TORN_MOST);
      let wide = -1;
      let way = 0;
      let bank = 0;
      for (const r of lead) {
        const [x0, z0, x1, z1] = r.box;
        const bx = Math.max(x0 - x, 0, x - x1);
        const bz = Math.max(z0 - z, 0, z - z1);
        const most = best + r.half;
        if (most <= 0 || bx * bx + bz * bz > most * most) continue;
        const { c } = r;
        for (let i = r.from; i < r.to; i++) {
          const ax = c.x[i]!;
          const az = c.z[i]!;
          const dx = c.x[i + 1]! - ax;
          const dz = c.z[i + 1]! - az;
          const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
          const half = c.half[i]! + (c.half[i + 1]! - c.half[i]!) * t;
          if (half < 0.02) continue;
          const px = x - ax - dx * t;
          const pz = z - az - dz * t;
          // No root unless this piece can still be the nearest one.
          const near = best + half;
          const d2 = px * px + pz * pz;
          if (near > 0 && d2 < near * near) {
            best = Math.sqrt(d2) - half;
            wide = half;
            way = c.s[i]! + Math.sqrt(dx * dx + dz * dz) * t;
            bank = c.id * 2 + (px * dz - pz * dx > 0 ? 1 : 0);
          }
        }
      }
      if (wide < 0) continue;
      // The ice broke, it was not cut: its edge runs in straight pieces, long ones on wide leads, short ones on cracks.
      const ragged = best >= 14 ? 0 : (this.broken(way, 5 + wide * 1.1, bank) * Math.min(3.6, wide * 0.42) + this.broken(way, 2.7, bank + 40) * 0.5 * Math.min(1, 0.2 + wide / 3)) * (1 - smooth(5, 14, best));
      nearest = Math.min(nearest, best + ragged);
    }
    return nearest;
  }

  /**
   * The wind's carving at a place, 0 (scoured flat) .. about 1 (the back of a tongue of snow). The
   * tongues lie along the wind, each by itself, so the plain reads as snow and not as waves.
   */
  carving(x: number, z: number): number {
    const n = this.noise;
    const { length, width } = this.o.sastrugi;
    const side = x < 0 ? -1 : 1;
    const own = side * 73.1;
    // Along and across the wind on this side.
    const u = x * side * this.aside + z * this.ahead;
    const w = x * this.ahead - z * side * this.aside;
    const bent = w + n.get(u / (length * 1.7) + own, w / (width * 5)) * width * 1.6;
    const tongue = smooth(0.06, 0.5, n.get(u / length + own, bent / width));
    // Only where the ground is drawn finely enough to hold it: further out the shader carves the snow (ice.ts).
    const away = Math.hypot(x - EYE[0], z - EYE[2]);
    const near = 1 - smooth(24, 52, away);
    const edge = near > 0 ? near * Math.max(0, 1 - Math.abs(n.get(u / (length * 0.45) + own + 31, bent / (width * 0.6))) * 1.7) ** 3 : 0;
    const held = 1 - 0.7 * smooth(CARVED_TO[0], CARVED_TO[1], away);
    // Hard fields of it, with smooth plains between.
    const field = smooth(-0.25, 0.3, n.get(u / (length * 3.2) + own + 11, w / (width * 11)));
    return (tongue * 0.75 * held + edge * (0.08 + 0.17 * tongue)) * (0.2 + 0.8 * field) * smooth(CARVED_FROM[0], CARVED_FROM[1], Math.abs(x));
  }

  /** Slabs of broken ice lying every way: the height (0..about 1.3) of the one at this place, each with its own level and tilt. */
  private slab(x: number, z: number, size: number): number {
    const u = x / size;
    const w = z / size;
    const iu = Math.floor(u);
    const iw = Math.floor(w);
    const r = this.cell;
    let best = 9;
    let h = 0;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        cellNumbers(iu + i, iw + j, this.o.seed + 5, r);
        const du = u - iu - i - r[0];
        const dw = w - iw - j - r[1];
        // Straight-sided pieces, not round ones.
        const d = Math.max(Math.abs(du), Math.abs(dw)) + 0.35 * Math.min(Math.abs(du), Math.abs(dw));
        if (d >= best) continue;
        best = d;
        h = 0.42 + 0.62 * r[2] + (du + dw * (r[3] < 0.5 ? 1 : -1)) * (r[3] - 0.5);
      }
    }
    return Math.max(0, h);
  }

  /** Height of a ridge's crest above the ice at `t` (0..1) along it: broken, highest in its middle parts. */
  private crest(r: RidgeSpec, i: number, t: number): number {
    const run = Math.hypot(r.to[0] - r.from[0], r.to[1] - r.from[1]);
    const n = this.noise;
    const lumps = 0.62 + n.get((t * run) / (r.width * 2.6) + i * 13.7, i * 5.1) * 0.75 + n.get((t * run) / (r.width * 0.8) + i * 3.3, i * 9.7) * 0.3;
    return r.height * Math.max(0.12, lumps) * smooth(0, 0.12, t) * smooth(0, 0.12, 1 - t);
  }

  /** Height the pressure ridges add: heaps of slabs, not hills. */
  ridge(x: number, z: number): number {
    let sum = 0;
    this.o.ridges.forEach((r, i) => {
      const dx = r.to[0] - r.from[0];
      const dz = r.to[1] - r.from[1];
      const l2 = dx * dx + dz * dz;
      const t = ((x - r.from[0]) * dx + (z - r.from[1]) * dz) / l2;
      if (t <= 0 || t >= 1) return;
      const l = Math.sqrt(l2);
      const across = ((x - r.from[0]) * dz - (z - r.from[1]) * dx) / l;
      if (Math.abs(across) > r.width * 2.4) return;
      const off = across + this.broken(t * l, r.width * 3.4, 90 + i) * r.width * 0.9;
      const k = 1 - Math.abs(off) / r.width;
      if (k <= 0) return;
      sum = Math.max(sum, this.crest(r, i, t) * k ** 0.6 * this.slab(x, z, r.width * 0.62));
    });
    return sum;
  }

  height(x: number, z: number, lead = this.lead(x, z)): number {
    const { base, swell, sastrugi } = this.o;
    // The floes lie level at the water's edge.
    const firm = smooth(0.4, 8, lead);
    if (firm <= 0) return base;
    const roll = this.noise.get(x / swell.length + 3.1, z / swell.length) * swell.height;
    const y = base + Math.max(-0.2, roll) * firm + this.carving(x, z) * sastrugi.height * firm;
    return y + this.ridge(x, z) * smooth(2, 9, lead);
  }

  /** How a place is made, for its shading: 0..1 snow the wind has carved, 0..-1 the blocks of a pressure ridge. */
  made(x: number, z: number, lead: number): number {
    if (lead <= 0) return 0;
    const heap = smooth(0.12, 0.9, this.ridge(x, z) * smooth(2, 9, lead));
    return this.carving(x, z) * (1 - heap) - heap;
  }

  /** How deep a place lies in the shadow of a ridge that stands between it and the light, 0..1. */
  shadow(x: number, z: number): number {
    let deepest = 0;
    this.o.ridges.forEach((r, i) => {
      const dx = r.to[0] - r.from[0];
      const t = (x - r.from[0]) / dx;
      if (t <= 0 || t >= 1) return;
      // The light comes from straight ahead: the shadow falls towards the viewer.
      const behind = z - (r.from[1] + (r.to[1] - r.from[1]) * t);
      if (behind <= 0) return;
      const over = this.crest(r, i, t) * 0.9 - behind * this.slope;
      deepest = Math.max(deepest, smooth(0, 0.35 + behind * 0.02, over) * smooth(0, r.width * 0.5, behind));
    });
    return deepest;
  }

  /** The middle of a lead `t` (0..1) of the way along it: x, z and half its width. */
  along(lead: number, t: number, out: [number, number, number]): [number, number, number] {
    const c = this.channels[lead]!;
    const s = Math.min(1, Math.max(0, t)) * c.length;
    let i = 0;
    while (i < c.n - 2 && c.s[i + 1]! < s) i++;
    const k = Math.min(1, Math.max(0, (s - c.s[i]!) / Math.max(1e-6, c.s[i + 1]! - c.s[i]!)));
    out[0] = c.x[i]! + (c.x[i + 1]! - c.x[i]!) * k;
    out[1] = c.z[i]! + (c.z[i + 1]! - c.z[i]!) * k;
    out[2] = c.half[i]! + (c.half[i + 1]! - c.half[i]!) * k;
    return out;
  }
}

/** Where the line of sight in a direction (azimuth, degrees below the horizon) meets the ice. */
export function onIce(azimuth: number, below: number, base: number, out: [number, number]): [number, number] {
  const d = (EYE[1] - base) / Math.tan(Math.max(0.05, below) * DEG);
  out[0] = EYE[0] + Math.sin(azimuth * DEG) * d;
  out[1] = EYE[2] - Math.cos(azimuth * DEG) * d;
  return out;
}
