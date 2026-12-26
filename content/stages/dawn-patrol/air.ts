import { DataTexture, DataUtils, Group, HalfFloatType, LinearFilter, RGBAFormat, RepeatWrapping, Vector2, Vector3, Vector4, type Node } from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';
import { floatUniform, z, type ComponentFactory, type EnvFrame, type EnvironmentContext, type GroundField, type StageGameEvent } from '@prismfall/sdk';
import { HOURS, Palette, clamp01, ease, hourSchema, lerp, skyDirection, type HourColor } from './hours';
import { buildRelief } from './relief';

/**
 * What every layer of Dawn Patrol shares: the hour and its colours, the wind, the top of the mist
 * and the lights that burn over it. The layer `air` comes first in the manifest and keeps them.
 */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export type V4 = Node<'vec4'>;
/** TSL's own types are narrower than what its functions give back; this says what a node is. */
export const as = <T>(n: unknown): T => n as T;

/** The camera of the picture (docs: the stage a world dresses). */
export const EYE = { x: 0, y: 1.5, z: 31 } as const;
/** Burners whose light falls on the mist, at most; the shaders walk through all of them. */
export const LAMPS = 10;
/** Landings the mist remembers. */
export const PUFFS = 5;

const pair = (a: number, b: number) => z.tuple([z.number(), z.number()]).default([a, b]);
const three = (a: number, b: number, c: number) => z.tuple([z.number(), z.number(), z.number()]).default([a, b, c]);

export const airSchema = z.object({
  /** The palettes the morning goes through. */
  hours: z.array(hourSchema).min(2).default([...HOURS]),
  /** Where the sun comes up: degrees right of straight ahead; its height in the dark and at the end, and that of the hills it comes up behind (degrees). */
  sun: z.object({ azimuth: z.number().default(22), from: z.number().default(-9), to: z.number().default(7.4), hills: z.number().default(3.1) }).prefault({}),
  /**
   * The mist. `level`: the height of its top. `tiles` and `height`: how long the relief is laid over
   * the valley, three times (units), and how high each stands. `rolls`: how much shorter along the
   * view it is laid than across. `far`: distances at which the middling and the fine relief have
   * faded to half. `drift`: how fast each moves across and towards the viewer (units a second).
   */
  mist: z
    .object({
      level: z.number().default(-15.5),
      tiles: three(560, 190, 64),
      height: three(7.2, 3.1, 0.62),
      rolls: z.number().positive().default(0.8),
      far: pair(420, 95),
      drift: z.array(pair(1.9, 0.7)).length(3).default([[1.9, 0.7], [3.1, 1.5], [4.2, 2.6]]),
    })
    .prefault({}),
  /** Swells that run through the mist from the horizon towards the viewer: height, length and speed (units, units a second). */
  swell: z.object({ height: z.number().min(0).default(1.5), length: z.number().positive().default(150), speed: z.number().default(9) }).prefault({}),
  /** What a clear's front and a landing lift the mist by (units), and how far a landing's ring runs. */
  lift: z.object({ front: z.number().default(3.2), landing: z.number().default(1.5), reach: z.number().positive().default(34) }).prefault({}),
  /** The distance at which the air hides about two thirds of what stands there (units). */
  haze: z.number().positive().default(980),
  /** The calm behind the board: from how many degrees off its axis the picture darkens, where it is darkest, and what is left there at night and in the morning. */
  calm: z.object({ inner: z.number().default(4), outer: z.number().default(29), night: z.number().default(0.5), day: z.number().default(0.58) }).prefault({}),
});
export type AirParams = z.infer<typeof airSchema>;

const _u1 = () => uniform(0);
const _u2 = () => uniform(new Vector2());
const _u3 = () => uniform(new Vector3());
export type U1 = ReturnType<typeof _u1>;
export type U2 = ReturnType<typeof _u2>;
export type U3 = ReturnType<typeof _u3>;

export interface Air {
  p: AirParams;
  readonly map: DataTexture;
  /** Whether a layer still holds the state. */
  users: number;
  readonly u: {
    /** 0 the dark .. 1 the morning. */
    readonly hour: U1;
    readonly color: Readonly<Record<HourColor, U3>>;
    /** Where the sun stands, and where its light is taken to fall from on the mist (never from below). */
    readonly sun: U3;
    readonly key: U3;
    /** Its height over the horizon in degrees, and how far it is over the hills there: 0 not yet .. 1 up. */
    readonly height: U1;
    readonly risen: U1;
    /** How far each of the three reliefs has drifted (units), and the swells. */
    readonly drift: readonly [U2, U2, U2];
    readonly rolled: U1;
    /** Height of the mist's top, and how high its billows stand (1 = as written). */
    readonly level: U1;
    readonly billows: U1;
    /** Burners: place and strength; the colour of the light through the fabric. */
    readonly lamps: ReturnType<typeof uniformArray>;
    readonly glow: ReturnType<typeof uniformArray>;
    /** Landings: where, when, how hard. */
    readonly puffs: ReturnType<typeof uniformArray>;
  };
  readonly lampValues: Vector4[];
  readonly glowValues: Vector4[];
  readonly puffValues: Vector4[];
}

const airs = new WeakMap<GroundField, Promise<Air>>();
const breathe = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

/** The relief as a texture the shaders read (half floats: they are filtered on every machine). */
async function mapOf(n: number): Promise<DataTexture> {
  const tile = await buildRelief(5, n, breathe);
  const half = new Uint16Array(tile.data.length);
  for (let i = 0; i < half.length; i++) half[i] = DataUtils.toHalfFloat(tile.data[i]!);
  const map = new DataTexture(half, n, n, RGBAFormat, HalfFloatType);
  map.wrapS = RepeatWrapping;
  map.wrapT = RepeatWrapping;
  map.magFilter = LinearFilter;
  map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

async function build(ctx: EnvironmentContext): Promise<Air> {
  const map = await mapOf(ctx.quality.detail === 'low' ? 256 : 512);
  const p = airSchema.parse({});
  const palette = new Palette(p.hours);
  const lampValues = Array.from({ length: LAMPS }, () => new Vector4(0, -1000, 0, 0));
  const glowValues = Array.from({ length: LAMPS }, () => new Vector4());
  const puffValues = Array.from({ length: PUFFS }, () => new Vector4(0, 0, -1000, 0));
  return {
    p,
    map,
    users: 0,
    u: {
      hour: uniform(0),
      color: Object.fromEntries((Object.keys(palette.now) as HourColor[]).map((k) => [k, uniform(palette.now[k].clone())])) as unknown as Record<HourColor, U3>,
      sun: uniform(new Vector3(0, 0, -1)),
      key: uniform(new Vector3(0, 0, -1)),
      height: uniform(0),
      risen: uniform(0),
      drift: [uniform(new Vector2()), uniform(new Vector2()), uniform(new Vector2())],
      rolled: uniform(0),
      level: uniform(p.mist.level),
      billows: uniform(1),
      lamps: uniformArray(lampValues, 'vec4'),
      glow: uniformArray(glowValues, 'vec4'),
      puffs: uniformArray(puffValues, 'vec4'),
    },
    lampValues,
    glowValues,
    puffValues,
  };
}

/** The air of this environment (each build has its own ground field, so each has its own). */
export async function airOf(ctx: EnvironmentContext): Promise<Air> {
  let found = airs.get(ctx.ground);
  if (!found) airs.set(ctx.ground, (found = build(ctx)));
  const air = await found;
  air.users++;
  return air;
}

/** The last layer to go takes the state with it. */
export function releaseAir(ctx: EnvironmentContext, air: Air): void {
  air.users--;
  if (air.users > 0) return;
  air.map.dispose();
  airs.delete(ctx.ground);
}

/** The hour of a frame: the light the run has earned, all of it in the menus. */
export const hourOf = (frame: EnvFrame): number => clamp01(frame.game.daylight ?? 1);

/** Degrees of the sun over the horizon at an hour: it stays down through the first half. */
export const sunHeight = (hour: number, from: number, to: number): number => lerp(from, to, ease(0.05, 1, hour) * 0.35 + clamp01((hour - 0.3) / 0.7) * 0.65);

/** The first layer: the clock of the morning, the wind, and what the player's landings do to the mist. */
export const airLayer: ComponentFactory<AirParams> = {
  type: 'dawnAir',
  version: 1,
  description: 'The hour, the wind and the top of the mist, shared by every layer of Dawn Patrol. Comes first.',
  schema: airSchema,
  async create(ctx, p) {
    const air = await airOf(ctx);
    air.p = p;
    const { u } = air;
    const palette = new Palette(p.hours);
    const group = new Group();
    const wind = floatUniform(1);
    const billows = floatUniform(1);
    const slow = ctx.quality.reducedMotion ? 0.3 : 1;
    let next = 0;
    let now = 0;
    const show = (hour: number): void => {
      palette.set(hour);
      u.hour.value = hour;
      for (const k of Object.keys(palette.now) as HourColor[]) u.color[k].value.copy(palette.now[k]);
      const height = sunHeight(hour, p.sun.from, p.sun.to);
      skyDirection(p.sun.azimuth, height, u.sun.value);
      // Before it is up its light comes from the bright sky over the place, a little higher.
      skyDirection(p.sun.azimuth, Math.max(height + 3, 9), u.key.value);
      u.height.value = height;
      u.risen.value = ease(p.sun.hills - 1, p.sun.hills + 1.5, height);
    };
    show(1);
    return {
      object: group,
      reactive: { wind, billows },
      update(frame) {
        now = frame.time;
        show(hourOf(frame));
        const dt = Math.min(0.1, Math.max(0, frame.dt)) * slow * wind.value * frame.levels.animation;
        p.mist.drift.forEach(([x, z], i) => {
          const d = u.drift[i as 0 | 1 | 2].value;
          d.set(d.x + x * dt, d.y + z * dt);
        });
        u.rolled.value += p.swell.speed * dt;
        u.level.value = p.mist.level;
        u.billows.value = billows.value;
      },
      onGameEvent(event: StageGameEvent) {
        if (event.kind !== 'lock' && event.kind !== 'hardDrop') return;
        const column = event.column ?? 5;
        const hard = event.kind === 'hardDrop' ? 0.55 + 0.45 * Math.min(1, event.rows / 14) : 0.35;
        // The mist under the board, where the bottom edge of the picture shows it.
        air.puffValues[next]!.set((column - 5) * 2.4, EYE.z - 47, now, hard);
        next = (next + 1) % PUFFS;
      },
      dispose() {
        releaseAir(ctx, air);
      },
    };
  },
};
