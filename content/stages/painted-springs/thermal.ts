import { Noise2, seeded, z, zColor } from '@prismfall/sdk';
import { clamp01, lerp, smooth, turnBetween } from './basin';

/**
 * Temperature, and the two pictures it paints. A hot spring is hottest over its vent and cools as
 * its water spreads; what grows in it, and so its colour by day, is decided by the temperature
 * alone. By night the same number is drawn as heat. Everything here is a function of
 *
 *   T: 1 at the vent, boiling .. 0 where the water is as cold as the air,
 *   rho: distance from the vent in radii of the pool (1 = the water's edge).
 *
 * The shader versions (nodes.ts) are built from the same tables.
 */

export type Rgb = readonly [number, number, number];

/** A hex colour as light, linear RGB (it looks as written). */
export function light(hex: string): [number, number, number] {
  const part = (i: number): number => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return [part(1), part(3), part(5)];
}

const zStops = z.array(z.tuple([z.number().min(0).max(1), zColor])).min(2).max(12);
/** Colours along the temperature, coldest first: [T, colour as it looks]. */
export type Stops = z.infer<typeof zStops>;

export const thermalSchema = z.object({
  /** How the water cools on its way out: [rho, T], from the vent outwards. */
  profile: z
    .array(z.tuple([z.number().min(0), z.number().min(0).max(1)]))
    .min(3)
    .max(12)
    .default([[0, 1], [0.4, 0.91], [0.57, 0.77], [0.7, 0.65], [0.82, 0.54], [1.0, 0.42], [1.22, 0.29], [1.5, 0.15], [1.95, 0]]),
  /** By day: what lives at each temperature. Nothing in the boiling blue; then the green and yellow of the first mats, orange, rust, brown, and bare sinter. */
  rings: zStops.default([[0, '#cbbba0'], [0.15, '#7d3b22'], [0.29, '#c24a14'], [0.42, '#f58a14'], [0.54, '#f5d126'], [0.65, '#3fb263'], [0.77, '#12a9c6'], [0.91, '#0d55bd'], [1, '#0a2878']]),
  /** By night: the colour of heat. */
  heat: zStops.default([[0, '#170640'], [0.15, '#5a22d2'], [0.36, '#d02a92'], [0.6, '#ff6d1c'], [0.85, '#ffc24a'], [1, '#fff0c0']]),
  /**
   * How the true colours come in with the day: the daylight at which they begin at the cold rim and
   * over the hot vent, and how much daylight they take. The heat light goes out as they come.
   */
  reveal: z.object({ rim: z.number().default(0.1), heart: z.number().default(0.62), over: z.number().positive().default(0.3) }).prefault({}),
});
export type ThermalParams = z.infer<typeof thermalSchema>;
export const THERMAL: ThermalParams = thermalSchema.parse({});

/** Temperature at a distance from the vent: falls all the way, smoothly. */
export function temperatureAt(rho: number, profile: ThermalParams['profile'] = THERMAL.profile): number {
  let t = profile[0]?.[1] ?? 1;
  for (let i = 1; i < profile.length; i++) {
    const [r0, t0] = profile[i - 1] as readonly [number, number];
    const [r1, t1] = profile[i] as readonly [number, number];
    t -= (t0 - t1) * smooth((rho - r0) / (r1 - r0));
  }
  return t;
}

/** The colour of a temperature in a table of stops. */
export function ramp(stops: Stops, t: number): [number, number, number] {
  let c = light((stops[0] as Stops[number])[1]);
  for (let i = 1; i < stops.length; i++) {
    const [t1, hex] = stops[i] as Stops[number];
    const w = smooth((t - (stops[i - 1] as Stops[number])[0]) / (t1 - (stops[i - 1] as Stops[number])[0]));
    const n = light(hex);
    c = [lerp(c[0], n[0], w), lerp(c[1], n[1], w), lerp(c[2], n[2], w)];
  }
  return c;
}

/** Light given off at a temperature: its colour, and more of it the hotter it is. */
export const HEAT_LIGHT = { cold: 0.5, hot: 1 } as const;
export function heatLight(t: number, stops: Stops = THERMAL.heat): [number, number, number] {
  const gain = lerp(HEAT_LIGHT.cold, HEAT_LIGHT.hot, clamp01(t));
  const [r, g, b] = ramp(stops, t);
  return [r * gain, g * gain, b * gain];
}

/** How far the true colour of a temperature has come in at `day` (0 night .. 1 day): the cold rim first, the vent last. */
export function truthAt(t: number, day: number, reveal: ThermalParams['reveal'] = THERMAL.reveal): number {
  return smooth((day - lerp(reveal.rim, reveal.heart, clamp01(t))) / reveal.over);
}

/** A stream of overflow leaving a pool, in the pool's own measure. */
export interface Runnel {
  readonly angle: number;
  /** Half width in radii of the pool. */
  readonly width: number;
  /** How far out its colour reaches. */
  readonly reach: number;
  /** Temperature it leaves the rim with. */
  readonly heat: number;
  readonly bend: number;
  readonly phase: number;
}

/** How quickly a runnel swings from side to side on its way out (radians per radius). Mirrored in the dots' shader. */
export const MEANDER = 7.5;

/** Direction of a runnel at `rho`: it leaves the rim straight and wanders more the further it goes. */
export function runnelAngle(r: Pick<Runnel, 'angle' | 'bend' | 'phase'>, rho: number): number {
  return r.angle + r.bend * (rho - 1) * Math.sin(MEANDER * (rho - 1) + r.phase);
}

export const fieldSchema = z.object({
  seed: z.number().default(4),
  /** Streams of overflow round each pool. */
  runnels: z.number().int().min(0).max(40).default(26),
  /** How ragged the rings are: slow lobes of the whole outline, scallops of the rim, bays and islands of the mats outside, and how much the rings waver inside. */
  lobes: z.number().min(0).max(0.3).default(0.11),
  scallops: z.number().min(0).max(0.2).default(0.03),
  bays: z.number().min(0).max(0.8).default(0.3),
  waver: z.number().min(0).max(0.4).default(0.07),
  /** Strength of the radial fibres that give the coloured rings the look of an iris. */
  fibres: z.number().min(0).max(0.4).default(0.042),
});
export type FieldParams = z.infer<typeof fieldSchema>;

/** Outer edge of the map, in radii. */
export const MAP_RHO = 2;

export interface FieldSample {
  /** Temperature. */
  t: number;
  /** Fine radial texture, −1..1. */
  grain: number;
  /** Water film: 1 in the pool and along a runnel, 0 on dry sinter. */
  wet: number;
  /** How much of the ground the spring's colours cover here. */
  cover: number;
}

export interface ThermalField {
  readonly runnels: readonly Runnel[];
  /** The outline of the water in a direction, as a factor of the mean radius. */
  rim(angle: number): number;
  sample(angle: number, rho: number, out: FieldSample): FieldSample;
}

/** The temperature field of a pool with everything irregular about it. One field serves all pools, turned and scaled. */
export function createField(p: FieldParams, profile: ThermalParams['profile'] = THERMAL.profile): ThermalField {
  const noise = new Noise2(p.seed * 71 + 13);
  const rand = seeded(p.seed * 389 + 7);
  const runnels = Array.from({ length: p.runnels }, (_, i): Runnel => {
    const reach = 1.34 + 0.62 * rand() ** 1.3;
    return {
      angle: ((i + rand()) / p.runnels) * Math.PI * 2,
      width: 0.014 + 0.05 * rand() ** 2,
      reach,
      heat: 0.38 + rand() * 0.17,
      bend: (rand() - 0.5) * 0.85,
      phase: rand() * Math.PI * 2,
    };
  });
  const cells = 30;
  // What depends on the direction alone is worked out once, all the way round, and looked up afterwards.
  const TABLE = 2048;
  const round = (of: (c: number, s: number, angle: number) => number): ((angle: number) => number) => {
    const table = Float32Array.from({ length: TABLE + 1 }, (_, i) => {
      const a = ((i % TABLE) / TABLE) * Math.PI * 2;
      return of(Math.cos(a), Math.sin(a), a);
    });
    return (angle) => {
      const t = (angle / (Math.PI * 2)) * TABLE;
      const i = Math.floor(t);
      const at = ((i % TABLE) + TABLE) % TABLE;
      return lerp(table[at] as number, table[at + 1] as number, t - i);
    };
  };
  const rim = round((c, s, angle) => {
    const along = ((angle / (Math.PI * 2)) * cells + 0.7 * noise.get(c * 4 + 9, s * 4) + cells * 4) % cells;
    const f = along - Math.floor(along);
    return 1 + p.lobes * noise.get(c * 1.5 + 3.1, s * 1.5 - 1.7) + p.scallops * (Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2)) - 0.7);
  });
  // Which runnels may pass near a direction, so that a sample asks only those.
  const SECTORS = 96;
  const near = Array.from({ length: SECTORS }, (_, i) => {
    const middle = ((i + 0.5) / SECTORS) * Math.PI * 2;
    return runnels.filter((r) => Math.abs(turnBetween(middle, r.angle)) < Math.PI / SECTORS + Math.abs(r.bend) * Math.max(0, r.reach - 1) + r.width * 5.5);
  });
  return {
    runnels,
    rim,
    sample(angle, rho, out) {
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      // The rings follow the outline more closely the nearer they lie to it.
      const e = rho / lerp(1, rim(angle), smooth((rho - 0.15) / 0.7));
      const outside = smooth((e - 0.78) / 0.5);
      // Mats grow in rounded patches, the same in every direction.
      const patch = noise.fbm(c * rho * 2.7 + 2.2, s * rho * 2.7 + 8.8, 3) + 0.22 * noise.get(c * rho * 10.5, s * rho * 10.5 + 3);
      const fibre = noise.fbm(c * (19 + rho * 2.1) + 31, s * (19 + rho * 2.1), 3);
      out.grain = noise.fbm(c * (44 + rho * 6) - 17, s * (44 + rho * 6) + 5, 2);
      const eased = e - lerp(p.waver, p.bays, outside) * patch;
      let t = temperatureAt(eased, profile) + p.fibres * (fibre * 1.5 + out.grain * 0.35) * smooth((e - 0.42) / 0.42) * (1 - smooth((e - 1.45) / 0.45));
      let cover = smooth((1.42 + 0.62 * patch + 0.05 * fibre - e) / 0.24);
      let wet = Math.max(1 - smooth((e - 0.985) / 0.03), 0.4 * cover);
      if (rho > 0.86) {
        const sector = Math.floor((angle / (Math.PI * 2)) * SECTORS) % SECTORS;
        for (const r of near[sector < 0 ? sector + SECTORS : sector] as readonly Runnel[]) {
          if (rho > r.reach) continue;
          const gone = smooth((rho - 0.9) / (r.reach - 0.9));
          // It widens a little where it slows down.
          const d = (turnBetween(angle, runnelAngle(r, rho)) * rho) / (r.width * (1 + 0.5 * gone));
          if (d > 3 || d < -3) continue;
          const g = Math.exp(-d * d);
          t = Math.max(t, g * r.heat * (1 - 0.72 * gone) + (1 - g) * t);
          cover = Math.max(cover, g ** 0.7 * (1 - gone) ** 0.8);
          wet = Math.max(wet, g * (1 - gone));
        }
      }
      out.t = clamp01(t);
      out.wet = clamp01(wet);
      out.cover = clamp01(cover) * (1 - smooth((rho - 1.8) / 0.18));
      return out;
    },
  };
}

/**
 * The field as a picture in polar measure (angle across, rho up to MAP_RHO), for the water's shader:
 * temperature, grain, wetness and cover in the four channels. Written in slices so that the caller
 * can let a frame pass between them.
 */
export function* bakeField(field: ThermalField, width: number, height: number, slices = 6): Generator<number, Uint8Array> {
  const data = new Uint8Array(width * height * 4);
  const s: FieldSample = { t: 0, grain: 0, wet: 0, cover: 0 };
  for (let j = 0; j < height; j++) {
    const rho = ((j + 0.5) / height) * MAP_RHO;
    for (let i = 0; i < width; i++) {
      field.sample(((i + 0.5) / width) * Math.PI * 2, rho, s);
      const o = (j * width + i) * 4;
      data[o] = Math.round(s.t * 255);
      data[o + 1] = Math.round(clamp01(s.grain * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round(s.wet * 255);
      data[o + 3] = Math.round(s.cover * 255);
    }
    if ((j + 1) % Math.ceil(height / slices) === 0) yield (j + 1) / height;
  }
  return data;
}
