import { ClampToEdgeWrapping, Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector2, Vector3, Vector4, type Node } from 'three/webgpu';
import { abs, atan, clamp, cos, exp, float, int, length, log, max, mix, sin, smoothstep, step, tan, texture, uniform, uniformArray, vec2, vec3, vec4 } from 'three/tsl';
import { DAYLIGHT, environmentUniforms, frameUniforms, Noise2, z, zColor, type EnvFrame, type EnvironmentContext, type GroundField } from '@prismfall/sdk';

/**
 * The sheet the world is painted on: what its layers share.
 *
 * The picture is laid out as the player sees it, in degrees off the view axis (`az` to the right,
 * `el` upwards) from the place the game's camera stands, and every layer asks the sheet the same
 * three questions about a place in it:
 *
 * - **Has the silk turned here?** The run begins at night, in silver on indigo silk, and ends as a
 *   painting in ink and mineral colours on gold silk. The change is a wet front that starts at the
 *   outer edges and soaks inwards: each place has an arrival (0 first .. 1 last, baked into a
 *   texture with ragged lobes and runs), and what a place shows depends only on how far the front
 *   is past it. The colours follow when the ink has dried (`u.colour`).
 * - **Is it in the valley?** Behind the board a pool of the night stays in the gold, deep blue-green
 *   towards its edge, so the blocks always stand on something dark. Without a board it goes.
 * - **Is there mist?** Mist is the silk itself, left empty: it takes the paint off whatever it
 *   covers. The sea of mist at the mountains' feet, the drifting banks and the great dry stroke of
 *   a QUAD are one function.
 *
 * It also keeps the clocks and the few events more than one layer answers: rings on the water, the
 * wet brush that goes over the picture after a clear, the pieces of it that are painted later.
 * Maths that tests rely on is written twice, here on the CPU and beside it in TSL, from the same
 * constants.
 */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export type V4 = Node<'vec4'>;

/** TSL's own types widen at every step; this says what a node is. */
export const as = <T>(node: unknown): T => node as T;

export const DEG = Math.PI / 180;
/** Where the game's camera stands (pitch 2 degrees, 31 units from the board). */
export const EYE = { x: 0, y: 1.08, z: 31 } as const;
/** The lake's surface. */
export const WATER = -11.5;
/** World units that one pixel of a 1080-line picture covers at one unit's distance. */
export const PIXEL = 1 / 1410;

/** The world point seen at (az, el) degrees, `distance` units away over the ground. */
export function pointAt(az: number, el: number, distance: number): [number, number, number] {
  const a = az * DEG;
  return [EYE.x + Math.sin(a) * distance, EYE.y + Math.tan(el * DEG) * distance, EYE.z - Math.cos(a) * distance];
}

/** The game's camera looks a little down: the middle of the picture (degrees). */
const TILT = -2 * DEG;

/**
 * Where a direction falls on the picture's glass, in degrees as they measure at its middle. The
 * lens draws everything out towards the edges; what must look round to the player (the moon) is
 * measured here instead of on the sky.
 */
export function glassAt(az: number, el: number): { x: number; y: number } {
  const a = az * DEG;
  const up = Math.tan(el * DEG);
  const ahead = up * Math.sin(TILT) + Math.cos(a) * Math.cos(TILT);
  return { x: Math.sin(a) / ahead / DEG, y: (up * Math.cos(TILT) - Math.cos(a) * Math.sin(TILT)) / ahead / DEG };
}

/** Where a world point stands in the picture. */
export function seenAt(x: number, y: number, z: number): { az: number; el: number; distance: number } {
  const dx = x - EYE.x;
  const dz = EYE.z - z;
  const distance = Math.hypot(dx, dz);
  return { az: Math.atan2(dx, dz) / DEG, el: Math.atan2(y - EYE.y, distance) / DEG, distance };
}

/** Elevation of the lake's surface `distance` away: where what stands there meets its reflection. */
export const shoreAt = (distance: number): number => Math.atan2(WATER - EYE.y, distance) / DEG;

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// ------------------------------------------------------------------------------------ parameters

export const zTurning = z
  .object({
    /** Where the paper starts to turn (degrees off the view axis) and where the front comes to rest. */
    from: z.number().min(20).max(90).default(45),
    to: z.number().min(0).max(40).default(17),
    /** How ragged the front is, as shares of its whole way: broad lobes, and fine runs along the fibres. */
    lobes: z.number().min(0).max(0.6).default(0.34),
    runs: z.number().min(0).max(0.3).default(0.06),
    /** Width of the wet edge as a share of the way: narrow reads as a front, wide as a fade. */
    width: z.number().min(0.02).max(0.5).default(0.12),
    /** Far ridges turn this much before the paper around them, near ones this much after it. */
    lead: z.number().min(0).max(0.3).default(0.05),
    lag: z.number().min(0).max(0.3).default(0.09),
    /** Darkness of the line of ink the wet edge pushes along, 0..1. */
    tide: z.number().min(0).max(1).default(0.4),
    /** Seconds the front takes to follow the light of the run. */
    follow: z.number().min(0.1).max(10).default(1.5),
  })
  .prefault({});
export type Turning = z.infer<typeof zTurning>;

export const zValley = z
  .object({
    /** The pool of night behind the board: at full strength within `inner` degrees, gone at `outer`. */
    inner: z.number().min(5).max(40).default(12),
    outer: z.number().min(8).max(60).default(24),
    /** How deep it is (optical density of its green; red goes twice as fast, blue slower: see `POOL`). */
    depth: z.number().min(0.2).max(8).default(2.1),
    /** How far its edge wanders outwards (degrees): a wash above, streaks on the water below. */
    ragged: z.number().min(0).max(12).default(2.5),
    /** The same wash along the picture's lower edge: how much of it, and the elevations it goes over. */
    near: z.number().min(0).max(1).default(0.62),
    below: z.tuple([z.number(), z.number()]).default([-12.5, -22]),
    /** How much of it is left in the menus, where there is no board. */
    menu: z.number().min(0).max(1).default(0.12),
  })
  .prefault({});
export type Valley = z.infer<typeof zValley>;

export const zSheet = z
  .object({
    turning: zTurning,
    valley: zValley,
    /** Mist: how much of it, how fast it drifts (degrees a second) and how much of it is loose banks above the shores. */
    mist: z
      .object({
        amount: z.number().min(0).max(3).default(1),
        drift: z.number().min(0).max(5).default(0.55),
        banks: z.number().min(0).max(1).default(0.96),
        /** Elevation (degrees) the banks gather around, and how far they reach above and below it. */
        height: z.number().default(2.6),
        reach: z.number().positive().default(5.5),
      })
      .prefault({}),
    /** The wet brush that passes over the picture after a clear: seconds a stroke takes to dry. */
    drying: z.number().min(0.5).max(20).default(3.4),
    /** Seconds a new part of the picture takes to be painted. */
    painting: z.number().min(0.5).max(30).default(6.5),
    seed: z.number().int().default(7),
  })
  .prefault({});
export type SheetParams = z.infer<typeof zSheet>;

/** What the bare sheet looks like: numbers of the paper layer that the mountains need as well. */
export const LOOK = {
  /** Night: light of the indigo, and of the gold dust in it. */
  stone: z.number().min(0).default(1),
  specks: z.number().min(0).default(0.022),
  /** Day: strength of the silk's stains and of its threads, and of the squares of gold leaf laid on it. */
  stains: z.number().min(0).max(1).default(0.2),
  fibres: z.number().min(0).max(1).default(0.1),
  leaf: z.number().min(0).max(1).default(0.09),
  /** Day: depth of the wash that makes the lake (optical density at the far shore, and near the viewer). */
  lake: z.tuple([z.number().min(0), z.number().min(0)]).default([0.07, 0.4]),
  /** Day: depth of the dry strokes brushed over parts of the lake. */
  brushed: z.number().min(0).default(0.2),
  /** Light of moonlit mist at night, and how much of it is left in the valley by day. */
  mistLight: z.number().min(0).default(0.17),
  valleyMist: z.number().min(0).default(0.03),
  /** How much closer the mist stands when the stack is about to reach the top. */
  closing: z.number().min(0).max(2).default(0.4),
} as const;
const zLook = z.object({ ...LOOK, moonAz: z.number().default(24.5) });
export type Look = z.infer<typeof zLook>;

export const zInk = z
  .object({
    /** The silk: gold by day, indigo by night. */
    paper: zColor.default('#cfa662'),
    stone: zColor.default('#0b1536'),
    /** Near ink, warm and black; far ink, thinned with water. */
    near: zColor.default('#120f0d'),
    far: zColor.default('#4b5a66'),
    /** Night: silver near by and far away, moonlight in the mist, and gold for the fewest marks. */
    moonlit: zColor.default('#e6ecff'),
    distant: zColor.default('#8ba4e4'),
    mist: zColor.default('#6d8fd8'),
    gold: zColor.default('#f0c76c'),
    /** Shell white: feathers, falling water. */
    white: zColor.default('#f7f0e0'),
    /** The mineral colours: azurite for the heights, malachite for the slopes, ochre for the feet; cinnabar for the sun. */
    azurite: zColor.default('#1f5cae'),
    malachite: zColor.default('#2f9b78'),
    ochre: zColor.default('#b57f3e'),
    sun: zColor.default('#d8402a'),
  })
  .prefault({});
export type InkColors = z.infer<typeof zInk>;

// ----------------------------------------------------------------------------- the turning (CPU)

/**
 * What a place shows as the front goes past it. `phi` is how far the front is beyond the place, in
 * widths of the wet edge: the night's light goes out first, then ink runs in, then the paper comes
 * up around it, so that marks and paper are never the same grey. The swelling comes with the water
 * and dries long after.
 */
export const TURN = {
  night: [-0.35, 0.3],
  ink: [0.0, 0.62],
  paper: [0.2, 1.05],
  /** Behind the front the paper is still wet, and wet paper is darker: it dries over this long. */
  dry: [0.8, 5.5],
  tideUp: [0.12, 0.5],
  tideDown: [0.62, 1.5],
  swellUp: [-0.1, 0.55],
  swellDown: [0.8, 3.2],
  /** Share of its light that wet paper lacks. */
  wet: 0.34,
} as const;

export function turned(phi: number): { night: number; ink: number; paper: number; tide: number; swell: number } {
  return {
    night: 1 - smooth(TURN.night[0], TURN.night[1], phi),
    ink: smooth(TURN.ink[0], TURN.ink[1], phi),
    paper: smooth(TURN.paper[0], TURN.paper[1], phi) * (1 - TURN.wet * (1 - smooth(TURN.dry[0], TURN.dry[1], phi))),
    tide: smooth(TURN.tideUp[0], TURN.tideUp[1], phi) * (1 - smooth(TURN.tideDown[0], TURN.tideDown[1], phi)),
    swell: smooth(TURN.swellUp[0], TURN.swellUp[1], phi) * (1 - smooth(TURN.swellDown[0], TURN.swellDown[1], phi)),
  };
}

/** Where the front stands for a light of the run 0..1: nothing has turned at 0, everything at 1. */
export function frontFor(t: Turning, light: number): number {
  const first = -t.lead - t.width * 0.6;
  const last = 1 + t.lag + t.width * 1.4;
  // It is across the picture just before full light; what is left of the way only dries the paper.
  return first + (last - first) * clamp01(light) + t.width * (TURN.dry[1] - 1.4) * smooth(0.72, 1, light);
}

/** When the front reaches a place, 0 (first) .. 1 (last), before the grain of the paper. */
export function arrivalAt(t: Turning, noise: Noise2, az: number, el: number): number {
  const a = Math.abs(az);
  const way = 1 - (a - t.to) / Math.max(1, t.from - t.to);
  const lobes = noise.fbm(az / 10.5 + 3.1, el / 7.5 - 1.7, 3) * t.lobes;
  const runs = noise.fbm(az / 1.9 - 8.2, el / 3.4 + 5.5, 4) * t.runs;
  // The left half soaks up from the water, the right half down from the moon: the two never mirror.
  const slant = (el / 40) * (az < 0 ? 0.3 : -0.26);
  return clamp01(way + lobes + runs + slant);
}

/**
 * How much of the valley's wash lies on a place, 0..1. Its edge billows outwards, as splashed ink
 * does, but hardly ever inwards: the dark behind the board is what the blocks are read against.
 */
export function valleyAt(v: Valley, noise: Noise2, az: number, el: number): number {
  const broad = noise.fbm(az / 13 + 21.4, el / 9 + 2.2, 3);
  // Rounded lobes with creases between them, as wet ink pushes into damp paper.
  const billow = 0.42 - Math.abs(noise.fbm(az / 6.5 - 4.4, el / 5.2 + 13.1, 3)) * 1.9;
  const wander = (broad * 0.9 + billow * 0.7) * v.ragged;
  return 1 - smooth(v.inner, v.outer, Math.abs(az) - (wander > 0 ? wander : wander * 0.22));
}

/** What the pool of night takes from the light of the silk, red first: gold goes through bronze green to a deep blue-green, never through grey. */
export const POOL = [2.2, 1, 0.36] as const;
/** The share of the silk's light a wash leaves in red, green and blue. */
export const washShare = (v: Valley, wash: number): [number, number, number] => POOL.map((k) => Math.exp(-v.depth * k * Math.pow(Math.max(0, wash), 1.25))) as [number, number, number];

/** Without a board (the menus: full light, no run, nothing stacked) the valley is not needed. 0 a game .. 1 the menus. */
export function restOf(rest: number, dt: number, s: { readonly daylight: number; readonly progress: number; readonly stackHeight: number }): number {
  const idle = s.daylight > 0.98 && s.progress <= 0 && s.stackHeight < 0.02;
  return clamp01(rest + (idle ? dt / 3 : -dt / 0.7));
}

/**
 * How far the painting has come, 0..1: the run's progress; or, where there is none (menus, Zen, a
 * run without a goal), as far as the light of the run says, which always comes. Full light without
 * progress is a menu: everything is there.
 */
export const paintedBy = (progress: number, light: number): number => Math.max(progress, light > 0.995 ? 1 : 0.62 * Math.sqrt(Math.max(0, light)));

/** How much of the mineral colours is laid: they come last, when the ink has dried. */
export const COLOURED = [0.22, 0.8] as const;
export const colouredBy = (progress: number, light: number): number => smooth(COLOURED[0], COLOURED[1], paintedBy(progress, light));

// --------------------------------------------------------------------------------------- textures

/** The picture's own field, `FIELD.width` x `FIELD.height` half floats: R arrival, G valley wash, B stains, A cloud wash. */
export const FIELD = { width: 512, height: 256, az: 72, el: [-32, 48] } as const;
/** The grain, tiling, 8 bits: R broad noise, G finer noise, B fibres and specks, A dry-brush streaks along x. */
export const GRAIN = 256;

export function bakeField(p: SheetParams): Uint16Array {
  const noise = new Noise2(p.seed);
  const stain = new Noise2(p.seed + 11);
  const { width, height } = FIELD;
  const data = new Uint16Array(width * height * 4);
  const [low, high] = FIELD.el;
  for (let j = 0; j < height; j++) {
    const el = low + ((j + 0.5) / height) * (high - low);
    for (let i = 0; i < width; i++) {
      const az = -FIELD.az + ((i + 0.5) / width) * FIELD.az * 2;
      const o = (j * width + i) * 4;
      data[o] = DataUtils.toHalfFloat(arrivalAt(p.turning, noise, az, el));
      data[o + 1] = DataUtils.toHalfFloat(valleyAt(p.valley, noise, az, el));
      data[o + 2] = DataUtils.toHalfFloat(clamp01(0.5 + stain.fbm(az / 13, el / 10, 4) * 0.9));
      // Long level strokes of thin wash across the sky, drawn out sideways.
      data[o + 3] = DataUtils.toHalfFloat(clamp01(0.5 + stain.fbm(az / 30 + 40, el / 4.2 + az / 90, 4) * 1.15));
    }
  }
  return data;
}

/** Tiling gradient noise: `period` cells across the tile. */
function tilingNoise(seed: number, period: number, periodY = period): (x: number, y: number) => number {
  let s = seed >>> 0 || 1;
  const rnd = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gx = new Float32Array(period * periodY);
  const gy = new Float32Array(period * periodY);
  for (let i = 0; i < gx.length; i++) {
    const a = rnd() * Math.PI * 2;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    const fx = x * period;
    const fy = y * periodY;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const u = fx - x0;
    const v = fy - y0;
    const g = (ix: number, iy: number): number => {
      const k = (((y0 + iy) % periodY) + periodY) % periodY * period + (((x0 + ix) % period) + period) % period;
      return gx[k]! * (u - ix) + gy[k]! * (v - iy);
    };
    const a = g(0, 0) + (g(1, 0) - g(0, 0)) * fade(u);
    const b = g(0, 1) + (g(1, 1) - g(0, 1)) * fade(u);
    return (a + (b - a) * fade(v)) * 1.4;
  };
}

export function bakeGrain(seed: number): Uint8Array {
  const n = GRAIN;
  const broad = [4, 8, 16].map((p, i) => tilingNoise(seed + i, p));
  const fine = [9, 18, 36].map((p, i) => tilingNoise(seed + 10 + i, p));
  const fibre = [tilingNoise(seed + 20, 96, 24), tilingNoise(seed + 21, 24, 96), tilingNoise(seed + 22, 128)];
  const streak = [tilingNoise(seed + 30, 3, 40), tilingNoise(seed + 31, 7, 90), tilingNoise(seed + 32, 24, 120)];
  const data = new Uint8Array(n * n * 4);
  const put = (o: number, v: number): void => void (data[o] = Math.round(clamp01(v) * 255));
  for (let j = 0; j < n; j++) {
    const y = (j + 0.5) / n;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n;
      const o = (j * n + i) * 4;
      put(o, 0.5 + (broad[0]!(x, y) * 0.55 + broad[1]!(x, y) * 0.3 + broad[2]!(x, y) * 0.15) * 1.05);
      put(o + 1, 0.5 + (fine[0]!(x, y) * 0.5 + fine[1]!(x, y) * 0.32 + fine[2]!(x, y) * 0.18) * 1.05);
      put(o + 2, 0.5 + (fibre[0]!(x, y) * 0.35 + fibre[1]!(x, y) * 0.35 + fibre[2]!(x, y) * 0.5) * 0.95);
      put(o + 3, 0.5 + (streak[0]!(x, y) * 0.45 + streak[1]!(x, y) * 0.4 + streak[2]!(x, y) * 0.25) * 1.15);
    }
  }
  return data;
}

// ----------------------------------------------------------------------------------- shared state

/** Rings the water can carry at once. */
export const RINGS = 12;
/** Parts of the picture that can be painted later: 0 is there from the start. */
export const GROUPS = 12;
/** Dimensionless speeds and widths of a ring (world units, seconds). */
export const RING = { speed: 4.4, wave: 3.4, life: 6.5, calm: 0.2 } as const;

/** Whose mist it is, the elevation of its foot and its depth (degrees). */
export interface MistFoot {
  readonly phase: number;
  readonly foot: number;
  readonly depth: number;
}
/** The mist over the open lake. */
export const OPEN_MIST: MistFoot = { phase: 0.13, foot: -3.2, depth: 7 };

export interface Sheet {
  readonly params: SheetParams;
  readonly look: Look;
  readonly u: {
    /** Where the wet front stands (see `frontFor`). */
    readonly front: ReturnType<typeof uniform<'float', number>>;
    readonly presence: ReturnType<typeof uniform<'float', number>>;
    /** Clocks: the mist's (degrees drifted), the currents' and the water's (seconds). */
    readonly mistClock: ReturnType<typeof uniform<'float', number>>;
    readonly flowClock: ReturnType<typeof uniform<'float', number>>;
    readonly waterClock: ReturnType<typeof uniform<'float', number>>;
    /** Mist: times the authored amount, times its light at night, and how much closer it stands in danger. */
    readonly mist: ReturnType<typeof uniform<'float', number>>;
    readonly mistGlow: ReturnType<typeof uniform<'float', number>>;
    readonly closing: ReturnType<typeof uniform<'float', number>>;
    /** The two last strokes of the wet brush: when, how strong. */
    readonly brush: ReturnType<typeof uniform<'vec4', Vector4>>;
    /** How much of the mineral colours is laid, and how much of the valley there is. */
    readonly colour: ReturnType<typeof uniform<'float', number>>;
    readonly valley: ReturnType<typeof uniform<'float', number>>;
    /** The dry stroke: where its head is (degrees), its elevation, half its width, how much of it there is. */
    readonly stroke: ReturnType<typeof uniform<'vec4', Vector4>>;
    /** Its direction (1 rightwards), and how far it has come (degrees). */
    readonly strokeWay: ReturnType<typeof uniform<'vec2', Vector2>>;
    /** x, z, start, strength of each ring on the water. */
    readonly rings: ReturnType<typeof uniformArray>;
    /** x: how much of a group is painted, 0..1; y: how wet it still is. */
    readonly groups: ReturnType<typeof uniformArray>;
    /** How far the water wets the marks (music and the player's own warmth), about 0..1. */
    readonly wetness: ReturnType<typeof uniform<'float', number>>;
  };
  readonly ringValues: Vector4[];
  readonly groupValues: Vector4[];
  /** What each group is waiting for: progress of the run, or a QUAD. */
  readonly wanted: Float32Array;
  readonly tones: { readonly [K in keyof InkColors]: V3 };
  readonly field: DataTexture;
  readonly grain: DataTexture;
  /** The mist something that stands at (x, z) shares with the ridge under it. The mountains set it. */
  mistAt: (x: number, zz: number) => MistFoot;
  /** A new ring on the water. */
  ring(x: number, z: number, strength: number, time: number): void;
  /** The wet brush passes over everything, outwards from the board. */
  rewet(strength: number, time: number): void;
  users: number;
  lastTime: number;
  light: number;
  rest: number;
}

const float1 = (v: number) => uniform(v);
/** A manifest colour as light (three reads the hex as sRGB and works in linear RGB). */
export const inkColor = (hex: string): V3 => {
  const c = new Color(hex);
  return as<V3>(uniform(new Vector3(c.r, c.g, c.b)));
};

const store = new WeakMap<GroundField, Sheet>();

interface Baked {
  readonly field: Uint16Array;
  readonly grain: Uint8Array;
}

function build(params: SheetParams, colors: InkColors, look: Look, baked: Baked): Sheet {
  const field = new DataTexture(baked.field, FIELD.width, FIELD.height, RGBAFormat, HalfFloatType);
  field.wrapS = ClampToEdgeWrapping;
  field.wrapT = ClampToEdgeWrapping;
  const grain = new DataTexture(baked.grain, GRAIN, GRAIN, RGBAFormat, UnsignedByteType);
  grain.wrapS = RepeatWrapping;
  grain.wrapT = RepeatWrapping;
  for (const t of [field, grain]) {
    t.magFilter = LinearFilter;
    t.minFilter = LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
  }
  const ringValues = Array.from({ length: RINGS }, () => new Vector4(0, 0, -1000, 0));
  const groupValues = Array.from({ length: GROUPS }, (_, i) => new Vector4(i === 0 ? 1 : 0, 0, 0, 0));
  let nextRing = 0;
  const s: Sheet = {
    params,
    look,
    u: {
      front: float1(frontFor(params.turning, 1)),
      presence: float1(1),
      mistClock: float1(0),
      flowClock: float1(0),
      waterClock: float1(0),
      mist: float1(1),
      mistGlow: float1(1),
      closing: float1(0),
      brush: uniform(new Vector4(-1000, 0, -1000, 0)),
      colour: float1(1),
      valley: float1(1),
      stroke: uniform(new Vector4(-90, 4, 4, 0)),
      strokeWay: uniform(new Vector2(1, 0)),
      rings: uniformArray(ringValues, 'vec4'),
      groups: uniformArray(groupValues, 'vec4'),
      wetness: float1(0),
    },
    ringValues,
    groupValues,
    wanted: new Float32Array(GROUPS),
    tones: Object.fromEntries(Object.entries(colors).map(([k, hex]) => [k, inkColor(hex)])) as Sheet['tones'],
    field,
    grain,
    mistAt: () => OPEN_MIST,
    ring(x, zz, strength, time) {
      ringValues[nextRing]!.set(x, zz, time, strength);
      nextRing = (nextRing + 1) % RINGS;
    },
    rewet(strength, time) {
      const b = s.u.brush.value;
      // The older of the two strokes gives way.
      if (b.x <= b.z) b.set(time, strength, b.z, b.w);
      else b.set(b.x, b.y, time, strength);
    },
    users: 0,
    lastTime: -1,
    light: -1,
    rest: -1,
  };
  return s;
}

/** One sheet per built environment: the paper lays it, the other layers open it. One that comes without a paper gets the defaults. */
export function openSheet(ctx: EnvironmentContext): Sheet {
  let s = store.get(ctx.ground);
  if (!s) {
    const params = zSheet.parse({});
    s = build(params, zInk.parse({}), zLook.parse({}), { field: bakeField(params), grain: bakeGrain(params.seed + 100) });
    store.set(ctx.ground, s);
  }
  s.users++;
  return s;
}

/** Lays the sheet with the manifest's numbers. Its textures are a fifth of a second's work: it rests between them, so that no frame waits long. */
export async function laySheet(ctx: EnvironmentContext, params: SheetParams, colors: InkColors, look: Look): Promise<Sheet> {
  const rest = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
  if (!store.get(ctx.ground)) {
    const field = bakeField(params);
    await rest();
    const grain = bakeGrain(params.seed + 100);
    await rest();
    store.set(ctx.ground, build(params, colors, look, { field, grain }));
  }
  return openSheet(ctx);
}

export function closeSheet(ctx: EnvironmentContext, s: Sheet): void {
  s.users--;
  if (s.users > 0) return;
  s.field.dispose();
  s.grain.dispose();
  store.delete(ctx.ground);
}

/** One step of the front's light towards the run's: never a jump once the world is on screen. */
export function followLight(current: number, target: number, dt: number, seconds: number): number {
  if (current < 0) return target;
  return current + (target - current) * (1 - Math.exp(-Math.max(0, dt) / Math.max(0.05, seconds)));
}

/**
 * Advances the sheet once a frame, whichever layer comes first: the front, the clocks, the parts of
 * the picture being painted. Returns the seconds that passed (0 when another layer was first).
 */
export function tickSheet(s: Sheet, ctx: EnvironmentContext, frame: EnvFrame): number {
  if (s.lastTime === frame.time) return 0;
  s.lastTime = frame.time;
  const dt = Math.min(0.1, Math.max(0, frame.dt));
  const calm = ctx.quality.reducedMotion ? 0.35 : 1;
  const { u, params } = s;
  const { progress, stackHeight } = frame.game;
  const daylight = frame.game.daylight ?? 1;
  const colour = colouredBy(progress, daylight);
  // The first frame finds the picture as it should be; from then on it changes as paint does.
  u.colour.value = s.light < 0 ? colour : u.colour.value + (colour - u.colour.value) * (1 - Math.exp(-dt / 3.5));
  s.light = followLight(s.light, daylight, dt, params.turning.follow);
  s.rest = s.rest < 0 ? restOf(0, 99, { daylight, progress, stackHeight }) : restOf(s.rest, dt, { daylight, progress, stackHeight });
  u.valley.value = 1 - (1 - params.valley.menu) * smooth(0, 1, s.rest);
  u.front.value = frontFor(params.turning, s.light);
  u.presence.value = frame.presence;
  // Danger draws the mist in, slowly; it lets go as slowly.
  u.closing.value += (frame.game.danger * s.look.closing - u.closing.value) * (1 - Math.exp(-dt / 2.5));
  const m = frame.music;
  const stir = 1 + m.motion * 0.5 * frame.levels.music;
  u.mistClock.value += dt * params.mist.drift * calm * stir;
  u.flowClock.value += dt * calm * (1 + m.motion * 0.3 * frame.levels.music);
  u.waterClock.value += dt * calm * (1 + m.motion * 0.35 * frame.levels.music);
  for (let g = 1; g < GROUPS; g++) {
    const v = s.groupValues[g]!;
    const target = s.wanted[g]!;
    if (v.x < target) {
      v.x = Math.min(target, v.x + dt / params.painting);
      v.y = 1;
    } else {
      if (v.x > target) v.x = Math.max(target, v.x - dt / (params.painting * 0.6));
      v.y *= Math.exp(-dt / params.drying);
    }
  }
  return dt;
}

// ------------------------------------------------------------------------------- the picture (TSL)

/** The one place where the host's night grade is undone. For additive passes: written so, a colour arrives on screen as it was meant, by night as by day. */
export const asSeen = (color: V3): V3 => as<V3>(color.div(mix(float(DAYLIGHT.lightShare), float(1), environmentUniforms.daylight)));

/**
 * The same for light paint that covers what is behind it (white water over dark rock, a crane's
 * back): a lit surface keeps about an eighth of its light at night, tinted blue. Held under the
 * brightness from which the grade takes a colour for a lamp.
 */
export const asPaint = (color: V3): V3 => as<V3>(color.div(mix(float(DAYLIGHT.floor), float(1), environmentUniforms.daylight)).div(mix(vec3(...DAYLIGHT.tint), vec3(1, 1, 1), environmentUniforms.daylight)).min(DAYLIGHT.lamp[0]));

/**
 * The night's marks have to stay light under the night grade, which darkens every surface but lets
 * through what is far brighter than white. So a mark is painted in a colour this bright and as
 * thin as its light asks for: 0.5 of light is a dot of brightness 5 at a tenth of its opacity.
 */
export const GLOW = 5;

/** Direction of a world point from the eye, as (az, el, distance over the ground). */
export function viewOf(p: V3): { az: F; el: F; distance: F } {
  const dx = p.x.sub(EYE.x);
  const dz = float(EYE.z).sub(p.z);
  const distance = max(length(vec2(dx, dz)), 1e-3);
  return { az: as<F>(atan(dx, dz).div(DEG)), el: as<F>(atan(p.y.sub(EYE.y), distance).div(DEG)), distance: as<F>(distance) };
}

/**
 * The valley's wash at a place, its edge broken up finely: feathered into the paper above the
 * shore, drawn out into level streaks on the water, where it is the reflection of itself.
 */
export function valleyNode(s: Sheet, az: F, el: F, depth: F | null = null): F {
  const feather = grainAt(s, as<F>(az.div(52).add(0.4)), as<F>(el.div(38))).x.sub(0.5).mul(5).add(grainAt(s, as<F>(az.div(26)), as<F>(el.div(22))).y.sub(0.5).mul(1.4));
  const edge = depth ? as<F>(mix(feather, streakNode(s, az, depth).sub(0.5).mul(11), smoothstep(-3.2, -5, el))) : feather;
  return as<F>(fieldAt(s, as<F>(az.add(edge)), el).y);
}

/** Level streaks on the water: a dry brush drawn sideways, closer together the farther off. `depth` is the distance straight ahead. */
export const streakNode = (s: Sheet, az: F, depth: F): F => grainAt(s, as<F>(az.div(95).add(0.17)), as<F>(log(depth.max(1)).mul(0.56).add(s.u.waterClock.mul(0.0016)))).w;

/** How far straight ahead the lake's surface is that shows at a place in the picture below the horizon. */
export const lakeDepth = (az: F, el: F): F => as<F>(float(EYE.y - WATER).div(tan(max(el.negate(), 0.4).mul(DEG))).mul(cos(az.mul(DEG))).clamp(1, 4000));

/** TSL twin of `glassAt`. */
export function glassNode(az: F, el: F): { x: F; y: F } {
  const a = az.mul(DEG);
  const up = tan(el.mul(DEG));
  const ahead = max(up.mul(Math.sin(TILT)).add(cos(a).mul(Math.cos(TILT))), 0.02);
  return { x: as<F>(sin(a).div(ahead).div(DEG)), y: as<F>(up.mul(Math.cos(TILT)).sub(cos(a).mul(Math.sin(TILT))).div(ahead).div(DEG)) };
}

export const fieldAt = (s: Sheet, az: F, el: F): V4 => as<V4>(texture(s.field, vec2(az.div(FIELD.az * 2).add(0.5), el.sub(FIELD.el[0]).div(FIELD.el[1] - FIELD.el[0]))).level(float(0)).mul(vec4(1, s.u.valley, 1, 1)));
export const grainAt = (s: Sheet, x: F, y: F): V4 => as<V4>(texture(s.grain, vec2(x, y)).level(float(0)));

export interface Turned {
  readonly phi: F;
  readonly night: F;
  readonly ink: F;
  readonly paper: F;
  /** How much of the night's wash still lies on the coming silk: 1 as the front arrives .. 0. */
  readonly soak: F;
  readonly tide: F;
  readonly swell: F;
}

/** TSL twin of `turned`: `arrival` from the field, `lag` for a thing nearer or farther than the paper. */
export function turnNodes(s: Sheet, arrival: F, lag: F | number = 0): Turned {
  const phi = s.u.front.sub(arrival).sub(lag).div(s.params.turning.width);
  const up = (r: readonly [number, number]): F => as<F>(smoothstep(r[0], r[1], phi));
  const down = (r: readonly [number, number]): F => as<F>(float(1).sub(smoothstep(r[0], r[1], phi)));
  return {
    phi: as<F>(phi),
    night: down(TURN.night),
    ink: up(TURN.ink),
    paper: as<F>(up(TURN.paper).mul(float(1).sub(down(TURN.dry).mul(TURN.wet)))),
    soak: down(TURN.paper),
    tide: as<F>(up(TURN.tideUp).mul(down(TURN.tideDown)).mul(s.params.turning.tide)),
    swell: as<F>(up(TURN.swellUp).mul(down(TURN.swellDown))),
  };
}

/** How much later than the paper a ridge `distance` away turns: far ones lead, near ones follow. */
export function lagAt(t: Turning, distance: number): number {
  return -t.lead + (t.lag + t.lead) * smooth(0, 1, (330 - distance) / 270);
}
export const lagNode = (s: Sheet, distance: F): F => {
  const t = s.params.turning;
  return as<F>(smoothstep(0, 1, float(330).sub(distance).div(270)).mul(t.lag + t.lead).sub(t.lead));
};

/** TSL twin of `washShare`: the silk's light left under the valley's wash. */
export function washNode(s: Sheet, wash: F): V3 {
  const density = wash.max(0).pow(1.25).mul(s.params.valley.depth).negate();
  return as<V3>(exp(vec3(...POOL).mul(density)));
}

/**
 * Mist at a place: 0 clear .. 1 the paper left empty. `rise` is the height above the foot of
 * whatever stands there, in units of its own depth of mist (0 at the water, 1 where it thins out);
 * `phase` tells one ridge's mist from the next one's.
 */
export function mistNode(s: Sheet, az: F, el: F, rise: F, phase: F | number): F {
  const t = s.u.mistClock;
  const m = s.params.mist;
  const p = float(phase as number);
  const slow = grainAt(s, as<F>(az.add(t).div(41).add(p.mul(0.73))), as<F>(el.div(17).add(p.mul(0.37)))).x;
  const quick = grainAt(s, as<F>(az.sub(t.mul(0.55)).div(23).add(p.mul(1.31))), as<F>(el.div(9.5).sub(p.mul(0.61)))).y;
  // The sea of mist at the foot, its surface rolling.
  const much = s.u.mist.mul(s.u.closing.add(1));
  const surface = rise.div(max(much.mul(m.amount), 0.05)).add(slow.sub(0.5).mul(-1.5)).add(quick.sub(0.5).mul(-0.7));
  const sea = float(1).sub(smoothstep(0.22, 1.02, surface));
  // Loose banks, long and level, at the height mist gathers.
  const long = grainAt(s, as<F>(az.add(t.mul(1.35)).div(88).add(p.mul(0.41))), as<F>(el.div(8.5).add(p.mul(0.83)).add(quick.mul(0.06)))).x;
  const level = el.sub(m.height).div(m.reach);
  // Level bands with rounded ends and a clear edge, as gold mist is laid on a screen.
  const bank = smoothstep(0.69, 0.77, long.mul(0.92).add(quick.mul(0.08)))
    .mul(exp(level.mul(level).negate()))
    .mul(m.banks)
    .mul(much.min(1.5));
  return as<F>(clamp(max(max(sea, bank), strokeNode(s, az, el)), 0, 1));
}

/** The mist over the open lake. */
export const openMistNode = (s: Sheet, az: F, el: F): F => mistNode(s, az, el, as<F>(el.sub(OPEN_MIST.foot).div(OPEN_MIST.depth)), OPEN_MIST.phase);

/** How long a stroke stays behind its brush before it has thinned away (degrees), and how coarse its bristles are. */
const STROKE = { tail: 78, bristles: 5.2 } as const;

/**
 * The dry-brush stroke of a QUAD: a broad band of empty paper drawn across the ridges. Fresh from
 * the brush it covers; the further the brush has run, and the longer the stroke has stood, the more
 * it parts into the marks of its bristles, until only a few are left.
 */
export function strokeNode(s: Sheet, az: F, el: F): F {
  const { stroke, strokeWay } = s.u;
  const behind = stroke.x.sub(az).mul(strokeWay.x);
  // A hand draws it: it bows, and presses harder in some places than in others.
  const bow = sin(az.mul(0.055).add(0.6)).mul(2.1);
  const press = sin(az.mul(0.083).sub(0.9)).mul(0.2).add(1);
  const across = el.sub(stroke.y).sub(bow).div(press.mul(stroke.z));
  // The marks run along the stroke.
  const bristle = grainAt(s, as<F>(az.div(150)), as<F>(across.div(STROKE.bristles))).w;
  const worn = clamp(behind.div(STROKE.tail), 0, 1);
  const run = clamp(strokeWay.y.sub(behind.max(0)).div(110), 0, 1);
  const left = stroke.w.clamp(0, 1);
  const parted = worn.mul(worn).mul(0.7).add(run.mul(0.2)).add(float(1).sub(left).mul(0.62)).add(0.16);
  const hairs = smoothstep(parted.sub(0.09), parted.add(0.13), bristle.mul(0.85).add(float(1).sub(across.mul(across)).mul(0.32)));
  const body = float(1).sub(smoothstep(0.72, 1.12, abs(across).add(bristle.sub(0.5).mul(0.55))));
  const head = smoothstep(-0.6, 2.6, behind.add(bristle.sub(0.5).mul(11)));
  // The valley behind the board stays calm: the brush barely touches it.
  const calm = mix(float(0.12), float(1), smoothstep(15, 25, abs(az)));
  return as<F>(hairs.mul(body).mul(head).mul(smoothstep(0, 0.12, left)).mul(calm));
}

/**
 * The wet brush of a clear: it leaves the board's edge (degrees off the axis) and is at the
 * picture's in `travel` seconds; the water runs down after it, so the foot of a mountain is wet
 * `fall` seconds after its summit; all there `up` seconds after it has come, then it dries.
 */
export const BRUSH = { from: 10, to: 46, travel: 0.95, fall: 0.55, up: 0.3 } as const;

/** How wet a place is, `age` seconds after a stroke of `strength`. `down`: 0 at a summit .. 1 at its foot. */
export function wetAt(age: number, strength: number, az: number, down: number, drying: number): number {
  const since = age - BRUSH.travel * clamp01((Math.abs(az) - BRUSH.from) / (BRUSH.to - BRUSH.from)) - BRUSH.fall * down;
  return since <= 0 ? 0 : smooth(0, BRUSH.up, since) * Math.exp(-since / drying) * strength;
}

/** TSL twin of `wetAt`, for both strokes. */
export function wetNode(s: Sheet, az: F, down: F | number): F {
  const b = s.u.brush;
  const reach = abs(az).sub(BRUSH.from).div(BRUSH.to - BRUSH.from).clamp(0, 1).mul(BRUSH.travel).add(float(down as number).mul(BRUSH.fall));
  let sum: F = float(0);
  for (const [start, strength] of [
    [b.x, b.y],
    [b.z, b.w],
  ] as const) {
    const since = frameUniforms.time.sub(start).sub(reach);
    sum = as<F>(sum.add(smoothstep(0, BRUSH.up, since).mul(exp(since.max(0).div(-s.params.drying))).mul(strength)));
  }
  return as<F>(sum.min(1.4));
}

/** How much of a mark or a card is painted yet: its group's painting has come as far as its place in the order. */
export function paintedNode(s: Sheet, group: F, order: F): { painted: F; fresh: F } {
  const g = as<V4>(s.u.groups.element(int(group.add(0.5))));
  const come = g.x.mul(1.12);
  const painted = smoothstep(order, order.add(0.12), come);
  // Wet from the brush: most where it has only just been.
  const fresh = g.y.mul(smoothstep(0.5, 0, come.sub(order))).mul(step(0.5, group));
  return { painted: as<F>(painted), fresh: as<F>(fresh.mul(painted)) };
}

/** The rings at a place on the lake: the slope of their waves (-1..1 about) and how much ring there is. */
export function ringNodes(s: Sheet, x: F, zz: F): { slope: F; body: F } {
  let slope: F = float(0);
  let body: F = float(0);
  for (let i = 0; i < RINGS; i++) {
    const r = as<V4>(s.u.rings.element(i));
    const age = frameUniforms.time.sub(r.z).max(0);
    const d = length(vec2(x.sub(r.x), zz.sub(r.y)));
    const front = age.mul(RING.speed);
    const width = age.mul(1.1).add(1.6);
    const q = d.sub(front.mul(0.86)).div(width);
    const alive = exp(age.div(-RING.life * 0.5)).mul(r.w).mul(smoothstep(0, 0.12, age)).mul(step(age, RING.life * 2.2));
    const envelope = exp(q.mul(q).negate()).mul(alive).div(d.mul(RING.calm * 0.12).add(1));
    slope = as<F>(slope.add(cos(d.sub(front).mul((Math.PI * 2) / RING.wave)).mul(envelope)));
    body = as<F>(body.add(envelope));
  }
  return { slope, body };
}
