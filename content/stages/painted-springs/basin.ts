import { Noise2, seeded, z } from '@prismfall/sdk';

/**
 * The lie of the land at Painted Springs, in plain TypeScript: a geyser basin seen from the brow of
 * a low hill, so that its pools lie open below the eye as wide ellipses. The great spring is on the
 * left; on the right a hill of travertine steps down towards the viewer and holds a second pool on
 * its broadest step. Everything else stands on what this file says: the ground mesh, the water, the
 * dots that run over the lips, the geysers' vents, and the height the engine is given.
 *
 * World units, y up, the board at the origin, the camera looking towards −z.
 */

export const DEG = Math.PI / 180;
export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
export const smooth = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * The game camera's eye with the manifest's pitch of 5 degrees. The camera fits the board into the
 * height of the picture, so the width of the screen does not move it.
 */
export const EYE = { x: 0, y: 2.65, z: 30.26, pitch: 5, fov: 42 } as const;

/** Degrees from the view axis (right positive) and depth along it of a place on the ground. */
export function bearing(x: number, z: number): { azimuth: number; depth: number } {
  const depth = EYE.z - z;
  return { azimuth: Math.atan2(x - EYE.x, depth) / DEG, depth };
}

/** Where a point lands in the picture, −1..1 across and up (behind the eye: depth ≤ 0). */
export function project(x: number, y: number, z: number, aspect: number): { x: number; y: number; depth: number } {
  const c = Math.cos(EYE.pitch * DEG);
  const s = Math.sin(EYE.pitch * DEG);
  const vy = y - EYE.y;
  const vz = z - EYE.z;
  const depth = -vy * s - vz * c;
  const half = Math.tan((EYE.fov / 2) * DEG);
  return { x: (x - EYE.x) / (depth * half * aspect), y: (vy * c - vz * s) / (depth * half), depth };
}

/**
 * How much of the world's light a direction may keep: nothing much straight ahead, where the board
 * stands, all of it from `CALM[1]` degrees out. Mirrored in TSL by `calmNode` (nodes.ts).
 */
export const CALM = [9, 25] as const;
export const calm = (azimuth: number): number => smooth((Math.abs(azimuth) - CALM[0]) / (CALM[1] - CALM[0]));

const zPlace = z.tuple([z.number(), z.number()]);

export const poolSchema = z.object({
  id: z.string(),
  /** Its vent, [x, z]. */
  at: zPlace,
  /** Mean radius of the water; the coloured mats reach out to almost twice that. */
  radius: z.number().positive(),
  /** Temperature at the vent, 1 = boiling. A cooler pool starts further along the rings: 0.75 is green in the middle. */
  heat: z.number().min(0).max(1).default(1),
  /** Turns the pattern of rings and runnels, degrees, so that no two pools look alike. */
  turn: z.number().default(0),
});
export type PoolSpec = z.infer<typeof poolSchema>;

export const geyserSchema = z.object({
  id: z.string(),
  /** Its vent, [x, z]. */
  at: zPlace,
  /** Height of a full eruption. */
  height: z.number().positive(),
  /** How far the jet opens: sideways speed as a share of the upward speed. */
  spread: z.number().min(0).max(1.5).default(0.14),
  /** The way the jet leans, as shares of the upward speed towards +x and +z. */
  lean: zPlace.default([0, 0]),
  /** The sinter cone it has built round its vent: height and radius. */
  cone: zPlace.default([1.2, 6]),
});
export type GeyserSpec = z.infer<typeof geyserSchema>;

export const basinSchema = z.object({
  seed: z.number().default(7),
  /** The basin floor (world y). How far it lies below the eye decides how round the great spring looks. */
  floor: z.number().default(-30),
  /** Low swells of the floor: height and size. */
  swell: z.object({ height: z.number().min(0).default(0.7), size: z.number().positive().default(52) }).prefault({}),
  /** The hill the viewer stands on: its top, where it begins to fall (distance from the eye) and how steeply. */
  hill: z.object({ top: z.number().default(-14), edge: z.number().min(0).default(12), slope: z.number().positive().default(0.62) }).prefault({}),
  /** The plateau's edge all round, a hazy ridge: where the ground starts to rise and where it is up, its height above the floor and the unevenness of its crest. */
  plateau: z.object({ from: z.number().default(330), to: z.number().default(640), height: z.number().default(56), rough: z.number().min(0).default(11) }).prefault({}),
  /** The travertine hill. It climbs to the right, out of the picture, and its steps come down towards the viewer. */
  mound: z
    .object({
      /** Its summit, [x, z]. */
      center: zPlace.default([118, -128]),
      /** The place its broad step faces (the second pool). */
      aim: zPlace.default([31, -25]),
      /** Its width across that direction as a share of its length along it. */
      squash: z.number().min(0.3).max(1).default(0.66),
      /** The steps from the top, high ones and low ones: the level of the water on each, and the distance of its lip from the summit. */
      steps: z
        .array(z.tuple([z.number(), z.number()]))
        .min(2)
        .max(24)
        .default([[4.4, 19], [2.7, 28], [1.7, 35], [-1, 46], [-2, 53], [-4.7, 63], [-7, 73], [-8.1, 79], [-10.9, 87], [-12.3, 93], [-14.8, 102], [-17, 122], [-20, 131], [-23.2, 140], [-26.4, 149]]),
      /** Steps at or below `below` reach out by `reach` more towards the aim, over `width` degrees: the shelf that holds the second pool. */
      shelf: z.object({ below: z.number().default(-17), reach: z.number().min(0).default(35), width: z.number().positive().default(20) }).prefault({}),
      /** How irregular the hill is: slow bays and noses (share of the distance from the summit), and smaller ones (units) that crowd the steps together here and spread them there. */
      bays: z.object({ wide: z.number().min(0).max(0.4).default(0.2), small: z.number().min(0).max(8).default(4.2) }).prefault({}),
      /** The scalloped lips: length of an arc along the lip and how far it swells out (never more than the step has room for). */
      scallop: z.object({ size: z.number().positive().default(12.5), depth: z.number().min(0).default(4) }).prefault({}),
      /** Horizontal run of each fall, and how far a lip stands above the water behind it. */
      riser: z.number().positive().default(1.5),
      lip: z.number().min(0).default(0.24),
      /** Streams that run down over the lips, and their width in degrees round the summit. */
      rivulets: z.object({ count: z.number().int().min(1).max(80).default(38), width: z.number().positive().default(1.5) }).prefault({}),
    })
    .prefault({}),
  /** The pools; the first is the great spring, the second the near pool on the other side of the board. */
  pools: z
    .array(poolSchema)
    .min(2)
    .max(12)
    .default([
      { id: 'great', at: [-54, -71], radius: 29, heat: 1, turn: 0 },
      { id: 'near', at: [31, -25], radius: 10, heat: 0.98, turn: 140 },
      { id: 'jade', at: [-120, -116], radius: 9, heat: 0.8, turn: 60 },
      { id: 'sapphire', at: [-58, -158], radius: 8.5, heat: 0.97, turn: 205 },
      { id: 'amber', at: [-160, -196], radius: 13, heat: 0.66, turn: 310 },
      { id: 'far-blue', at: [-118, -236], radius: 14, heat: 1, turn: 95 },
      { id: 'lone', at: [-214, -318], radius: 19, heat: 0.9, turn: 20 },
    ]),
  /** The geysers: the grand one, the one on the travertine, the wide fan beside the great spring, and the small spouter close by. */
  geysers: z
    .array(geyserSchema)
    .min(1)
    .max(4)
    .default([
      { id: 'grand', at: [-94.7, -133], height: 69, spread: 0.105, lean: [-0.03, 0], cone: [2.6, 11] },
      { id: 'summit', at: [86, -116], height: 42, spread: 0.13, lean: [0.03, 0], cone: [1.8, 5] },
      { id: 'fan', at: [-57.6, -119], height: 47, spread: 0.24, lean: [-0.24, 0.03], cone: [1.1, 6] },
      { id: 'spouter', at: [43, -39], height: 15, spread: 0.2, lean: [0.08, 0], cone: [0.6, 2.6] },
    ]),
});
export type BasinParams = z.infer<typeof basinSchema>;

export interface Pool extends PoolSpec {
  readonly x: number;
  readonly z: number;
  /** World height of its water. */
  readonly level: number;
}

export interface Vent extends GeyserSpec {
  readonly x: number;
  readonly z: number;
  /** World height of its mouth. */
  readonly y: number;
}

/** A stream down the travertine hill: where it runs (radians round the summit) and how it winds on its way down. */
export interface Rivulet {
  readonly angle: number;
  readonly width: number;
  readonly sway: number;
  readonly phase: number;
  readonly strength: number;
}

/**
 * The travertine hill in its own polar measure: `r` from the summit (stretched so that a step is a
 * circle before its lips are drawn) and `angle` from the direction it faces.
 */
export interface Mound {
  readonly steps: readonly (readonly [number, number])[];
  readonly riser: number;
  readonly lipHeight: number;
  readonly rivulets: readonly Rivulet[];
  polar(x: number, z: number): { r: number; angle: number };
  world(r: number, angle: number): { x: number; z: number };
  /** Distance from the summit of the lip of step `k` in a direction. */
  lip(k: number, angle: number): number;
  /** Level of the ground at `r` (−Infinity beyond the last fall). */
  level(r: number, angle: number): number;
  /** Height the last fall comes down to. */
  readonly foot: number;
  /** Water temperature on step `k`: hottest at the summit's vent, cooler with every fall. */
  heat(k: number): number;
  /** How much water runs down at `angle`, `r` from the summit, 0..1. */
  wet(r: number, angle: number): number;
}

export interface Basin {
  readonly params: BasinParams;
  readonly pools: readonly Pool[];
  readonly vents: readonly Vent[];
  readonly mound: Mound;
  /** The basin floor, the viewer's hill and the plateau, without the travertine. */
  plain(x: number, z: number): number;
  /** The ground anywhere. */
  height(x: number, z: number): number;
  /** The pool a point lies in or beside: its index and the distance in radii (−1 when none is near). */
  poolAt(x: number, z: number): { index: number; rho: number };
}

/** Angle difference wrapped to −π..π. */
export const turnBetween = (a: number, b: number): number => {
  const d = (a - b) % (Math.PI * 2);
  return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d;
};

/** Direction of a stream `r` from the summit: it winds in long bends with shorter ones in them, over lips and levels alike. */
export const streamAngle = (s: Rivulet, r: number): number => s.angle + s.sway * (Math.sin(r * 0.083 + s.phase) + 0.42 * Math.sin(r * 0.23 + s.phase * 2.7));

/** Directions round the hill at which each lip is worked out. */
const LIP_TABLE = 2048;

function createMound(p: BasinParams): Mound {
  const m = p.mound;
  const noise = new Noise2(p.seed * 53 + 11);
  const [cx, cz] = m.center;
  const len = Math.hypot(m.aim[0] - cx, m.aim[1] - cz) || 1;
  // `u` towards the viewer's side, `v` across it (to the right as seen from the front).
  const ux = (m.aim[0] - cx) / len;
  const uz = (m.aim[1] - cz) / len;
  const vx = uz;
  const vz = -ux;
  const rand = seeded(p.seed * 97 + 5);
  const amps = Array.from({ length: 512 }, () => 0.65 + rand() * 0.6);
  const rivulets = Array.from({ length: m.rivulets.count }, (_, i): Rivulet => {
    const spread = 235 * DEG;
    return {
      angle: -spread / 2 + (spread * (i + 0.15 + rand() * 0.7)) / m.rivulets.count,
      width: m.rivulets.width * DEG * (0.4 + 1.3 * rand() ** 1.6),
      sway: (rand() < 0.5 ? -1 : 1) * (0.022 + rand() * 0.036),
      phase: rand() * Math.PI * 2,
      strength: 0.45 + rand() * 0.55,
    };
  });
  /**
   * The hill's own measure of distance: `r` stretched and squeezed by bays and noses that belong to
   * the place, not to the step. Lips are its contour lines, so they crowd together and part again,
   * and never cross. It always grows outwards.
   */
  const measure = (r: number, angle: number): number => {
    const a = r * Math.cos(angle);
    const b = r * Math.sin(angle);
    return r * (1 + m.bays.wide * noise.get(a / 74 + 3.7, b / 74 - 1.3)) + m.bays.small * noise.get(a / 25 - 8.1, b / 25 + 2.9);
  };
  const last = m.steps.length - 1;
  /** Room between a step's lip and the lip above it. */
  const room = m.steps.map(([, r], k) => r - (k > 0 ? (m.steps[k - 1] as readonly [number, number])[1] : 0));
  /** Distance of a lip in the hill's measure. */
  const target = (k: number, angle: number): number => {
    const [y, r] = m.steps[k] as readonly [number, number];
    const reach = y <= m.shelf.below + 1e-6 ? m.shelf.reach * Math.exp(-((angle / (m.shelf.width * DEG)) ** 2)) : 0;
    // Arcs that swell outwards and meet in cusps, each of its own size.
    const cells = Math.max(3, Math.round((Math.PI * 2 * r * 0.85) / (m.scallop.size * (0.7 + 0.6 * (amps[k * 7 + 3] as number)))));
    const along = ((angle / (Math.PI * 2) + 0.5) * cells + k * 0.37 + noise.get(Math.cos(angle) * 5 + k * 1.7, Math.sin(angle) * 5) * 0.8 + cells * 4) % cells;
    const cell = Math.floor(along);
    const arc = Math.sqrt(Math.max(0, 1 - (2 * (along - cell) - 1) ** 2));
    const deep = Math.min(m.scallop.depth, 0.36 * Math.min(room[k] as number, room[Math.min(last, k + 1)] as number));
    return r + reach + deep * ((amps[(cell + k * 31) % amps.length] as number) * arc - 0.55);
  };
  // Every lip is worked out once, all the way round, and looked up afterwards.
  const lips = m.steps.map((_, k) => {
    const table = new Float32Array(LIP_TABLE + 1);
    for (let j = 0; j <= LIP_TABLE; j++) {
      const angle = ((j % LIP_TABLE) / LIP_TABLE) * Math.PI * 2;
      const to = target(k, turnBetween(angle, 0));
      let r = to;
      for (let i = 0; i < 9; i++) r += (to - measure(r, angle)) * 0.85;
      table[j] = r;
    }
    return table;
  });
  const lip = (k: number, angle: number): number => {
    const t = (angle / (Math.PI * 2)) * LIP_TABLE;
    const j = Math.floor(t);
    const at = ((j % LIP_TABLE) + LIP_TABLE) % LIP_TABLE;
    const table = lips[k] as Float32Array;
    return lerp(table[at] as number, table[at + 1] as number, t - j);
  };
  const foot = p.floor - 0.6;
  const level = (r: number, angle: number): number => {
    let k = 0;
    let edge = lip(0, angle);
    let before = -Infinity;
    while (k <= last && r > edge) {
      before = edge;
      k++;
      if (k <= last) edge = lip(k, angle);
    }
    // On the fall from the step above?
    if (k > 0) {
      const above = (m.steps[k - 1] as readonly [number, number])[0] + m.lip;
      const below = k > last ? foot : (m.steps[k] as readonly [number, number])[0];
      if (r - before < m.riser) return lerp(above, below, smooth((r - before) / m.riser));
      if (k > last) return -Infinity;
    }
    // On this step, its lip a little raised.
    return (m.steps[k] as readonly [number, number])[0] + m.lip * smooth((r - (edge - 1)) / 0.7);
  };
  return {
    steps: m.steps,
    riser: m.riser,
    lipHeight: m.lip,
    rivulets,
    foot,
    polar(x, z) {
      const a = (x - cx) * ux + (z - cz) * uz;
      const b = ((x - cx) * vx + (z - cz) * vz) / m.squash;
      return { r: Math.hypot(a, b), angle: Math.atan2(b, a) };
    },
    world(r, angle) {
      const a = r * Math.cos(angle);
      const b = r * Math.sin(angle) * m.squash;
      return { x: cx + ux * a + vx * b, z: cz + uz * a + vz * b };
    },
    lip,
    level,
    heat: (k) => 0.98 - 0.76 * (k / Math.max(1, m.steps.length - 1)),
    wet(r, angle) {
      let sum = 0;
      for (const s of rivulets) {
        // Wide here, narrow there.
        const d = turnBetween(angle, streamAngle(s, r)) / (s.width * (1 + 0.4 * Math.sin(r * 0.31 + s.phase * 1.9)));
        if (d < 3 && d > -3) sum += s.strength * Math.exp(-d * d);
      }
      return Math.min(1, sum);
    },
  };
}

export function createBasin(p: BasinParams): Basin {
  const noise = new Noise2(p.seed * 131 + 3);
  const ridge = new Noise2(p.seed * 17 + 29);
  const mound = createMound(p);
  const swell = (x: number, z: number): number => p.floor + p.swell.height * noise.fbm(x / p.swell.size, z / p.swell.size, 3);
  const onMound = (x: number, z: number): boolean => {
    const { r, angle } = mound.polar(x, z);
    return mound.level(r, angle) > p.floor;
  };
  /** The floor and the rise to the plateau, before the pools have levelled their places. */
  const bare = (x: number, z: number): number => {
    const up = smooth((Math.hypot(x - EYE.x, z - EYE.z) - p.plateau.from) / (p.plateau.to - p.plateau.from));
    return swell(x, z) + (up > 0 ? up * (p.plateau.height + p.plateau.rough * (ridge.fbm(x / 150, z / 150, 3) + 0.35 * ridge.get(x / 21, z / 21))) : 0);
  };
  const pads = p.pools.filter((q) => !onMound(q.at[0], q.at[1])).map((q) => ({ x: q.at[0], z: q.at[1], r: q.radius, y: bare(q.at[0], q.at[1]) }));
  const plain = (x: number, z: number): number => {
    let h = bare(x, z);
    // Sinter lies almost level round a pool, on a slope as a terrace of its own.
    for (const q of pads) {
      const d = Math.hypot(x - q.x, z - q.z) / q.r;
      if (d < 2.7) h = lerp(q.y, h, smooth((d - 1.8) / 0.9));
    }
    return Math.max(h, p.hill.top - Math.max(0, Math.hypot(x - EYE.x, z - EYE.z) - p.hill.edge) * p.hill.slope);
  };
  const cones = p.geysers.map((g) => ({ x: g.at[0], z: g.at[1], h: g.cone[0], r: g.cone[1] }));
  const height = (x: number, z: number): number => {
    const { r, angle } = mound.polar(x, z);
    let h = Math.max(plain(x, z), mound.level(r, angle));
    for (const c of cones) {
      const d = Math.hypot(x - c.x, z - c.z) / c.r;
      // A blunt cone with a dimple where the vent opens.
      if (d < 2.6) h += c.h * (Math.exp(-d * d * 2.2) - 0.35 * Math.exp(-d * d * 60));
    }
    return h;
  };
  const pools = p.pools.map((q): Pool => ({ ...q, x: q.at[0], z: q.at[1], level: height(q.at[0], q.at[1]) }));
  const vents = p.geysers.map((g): Vent => ({ ...g, x: g.at[0], z: g.at[1], y: height(g.at[0], g.at[1]) + 0.1 }));
  return {
    params: p,
    pools,
    vents,
    mound,
    plain,
    height,
    poolAt(x, z) {
      let index = -1;
      let rho = Infinity;
      pools.forEach((q, i) => {
        const d = Math.hypot(x - q.x, z - q.z) / q.radius;
        if (d < rho) {
          rho = d;
          index = i;
        }
      });
      return rho < 2 ? { index, rho } : { index: -1, rho };
    },
  };
}

/** Unit direction of an azimuth (right of the view axis positive) and an elevation, degrees. */
export function skyDirection(azimuth: number, elevation: number): { x: number; y: number; z: number } {
  const c = Math.cos(elevation * DEG);
  return { x: Math.sin(azimuth * DEG) * c, y: Math.sin(elevation * DEG), z: -Math.cos(azimuth * DEG) * c };
}
