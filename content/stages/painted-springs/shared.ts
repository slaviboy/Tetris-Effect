import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, MirroredRepeatWrapping, RGBAFormat, UnsignedByteType, Vector3, Vector4 } from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';
import { Noise2, seeded, z, type EnvFrame, type EnvironmentContext, type GroundField } from '@prismfall/sdk';
import { basinSchema, createBasin, DEG, skyDirection, smooth, type Basin } from './basin';
import { airTime, arrivalAt, Fountains, launchSpeed, SLOTS } from './eruption';
import { atHour, hourWeights, linearHours, restOf, zHours, type Hours } from './hours';
import { alone } from './nodes';
import { createField, fieldSchema, thermalSchema, type ThermalField, type ThermalParams } from './thermal';

/**
 * What the layers of Painted Springs share within one built world: the lie of the land, the colours
 * of temperature, the hour, the geysers' eruptions and the rings on the water. The `ground` layer
 * opens it with its parameters; the others join. Whichever layer updates first in a frame moves it on.
 */
export const springsSchema = z.object({
  basin: basinSchema.prefault({}),
  thermal: thermalSchema.prefault({}),
  field: fieldSchema.prefault({}),
  /** Where the light comes from, [azimuth, elevation] in degrees: the sun of the morning, and the moon. Both stand behind the viewer's right shoulder, so that a rainbow can stand in the spray on the left (bow.ts). */
  sun: z.tuple([z.number(), z.number()]).default([116, 20]),
  moon: z.tuple([z.number(), z.number()]).default([119, 29]),
  /** The light of the hour, as every surface of the world takes it: direct (moon, first light, sun), from the sky, and what water mirrors. */
  sunlight: zHours('#40517c', '#94707f', '#ffdfae'),
  skylight: zHours('#222d4e', '#5c5884', '#7f9cc0'),
  /** Times the direct light at night, dawn and day: the sun is much stronger than the sky, and no colour can say so. */
  strength: z.tuple([z.number().min(0), z.number().min(0), z.number().min(0)]).default([1, 1.15, 1.7]),
  mirror: zHours('#1d2950', '#8d82b4', '#8fb6dc'),
  /** The air's colour at a distance, and how soon it takes over (per unit). */
  haze: zHours('#141b36', '#716690', '#a9c2d9'),
  hazeDensity: z.number().min(0).default(0.0015),
  /** Share of its light the ground keeps straight ahead, behind the board (the viewer's hill casts its shadow there). */
  shade: z.number().min(0).max(1).default(0.34),
  /** The air: it comes down off the viewer's hill and parts round the board. Speed in units a second, and how far it turns aside, degrees. */
  wind: z.object({ speed: z.number().min(0).default(2.6), aside: z.number().min(0).max(90).default(66) }).prefault({}),
  /** Gravity on the geysers' water, units per second squared: lower than life makes them tall and slow. */
  gravity: z.number().positive().default(12.5),
  /** Air drag on the geysers' heavy drops and on their fine spray, per second. */
  drag: z.tuple([z.number().positive(), z.number().positive()]).default([0.13, 0.85]),
  /** Seconds the fine spray stays up. */
  spray: z.number().positive().default(11),
});
export type SpringsParams = z.infer<typeof springsSchema>;

/** Rings on the water kept at a time. */
export const RIPPLES = 6;

/** Under reduced motion the geysers play lower and in slow motion: nothing flies faster than a third of its speed. */
export const REDUCED = { pace: 0.4, height: 0.6 } as const;

const _color = () => uniform(new Color());
const _vector = () => uniform(new Vector3());
const _number = () => uniform(0);
export type ColorUniform = ReturnType<typeof _color>;
export type VectorUniform = ReturnType<typeof _vector>;
export type NumberUniform = ReturnType<typeof _number>;

export interface Springs {
  readonly params: SpringsParams;
  readonly basin: Basin;
  readonly thermal: ThermalParams;
  readonly field: ThermalField;
  readonly fountains: Fountains;
  /** Speed of each geyser's heavy drops at full strength, and the seconds they stay up. */
  readonly jets: readonly { readonly speed: number; readonly air: number }[];
  /** A tile of noise for everything that needs some: soft clouds, finer clouds, ridges, and the seams of convection cells. */
  readonly noise: DataTexture;
  /** The light of the hour (see the parameters of the same names). */
  readonly light: { readonly sunlight: ColorUniform; readonly skylight: ColorUniform; readonly mirror: ColorUniform; readonly haze: ColorUniform };
  readonly u: {
    /** 0 night .. 1 day: the daylight the run has earned, without the moment's lift a clear gives the engine's own grade. */
    readonly day: NumberUniform;
    /** How far the run has come (arrivalAt). */
    readonly arrival: NumberUniform;
    /** Towards the sun or moon, and the point opposite it. */
    readonly toLight: VectorUniform;
    readonly opposite: VectorUniform;
    /** Strength of the bow, and how pale it is (a moonbow is nearly white to the eye). */
    readonly bow: NumberUniform;
    readonly pale: NumberUniform;
    /** Eruptions: start, length, strength, warning; `SLOTS` for each geyser. */
    readonly eruptions: ReturnType<typeof uniformArray>;
    /** Rings on the water: x, z, start, strength. */
    readonly ripples: ReturnType<typeof uniformArray>;
  };
  /** A colour that follows the hour, as it should look. */
  colour(hours: Hours): ColorUniform;
  /** The wind at a place, units a second. */
  windAt(x: number, z: number): { x: number; z: number };
  /** Lets a bubble burst at a place on the water. */
  splash(x: number, z: number, strength: number): void;
  tick(frame: EnvFrame): void;
  /** The frame clock at the last tick. */
  readonly now: number;
}

/** Three kinds of noise and the seams between convection cells, one byte each. */
function noiseTile(size: number, seed: number): DataTexture {
  const a = new Noise2(seed);
  const b = new Noise2(seed + 101);
  const rand = seeded(seed * 7 + 1);
  const CELLS = 11;
  const points = Array.from({ length: CELLS * CELLS }, () => [rand(), rand()] as const);
  const data = new Uint8Array(size * size * 4);
  const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = i / size;
      const y = j / size;
      const o = (j * size + i) * 4;
      data[o] = byte(0.5 + 0.62 * a.fbm(x * 5, y * 5, 4));
      data[o + 1] = byte(0.5 + 0.62 * b.fbm(x * 17, y * 17, 3));
      data[o + 2] = byte(1 - Math.abs(a.fbm(x * 9 + 40, y * 9, 3)) * 2.1);
      // Distance to the seam between the two nearest cell centres.
      const cx = x * CELLS;
      const cy = y * CELLS;
      let near = 9;
      let next = 9;
      for (let v = -1; v <= 1; v++) {
        for (let w = -1; w <= 1; w++) {
          const gx = Math.floor(cx) + w;
          const gy = Math.floor(cy) + v;
          const p = points[((gy + CELLS) % CELLS) * CELLS + ((gx + CELLS) % CELLS)] as readonly [number, number];
          const d = Math.hypot(gx + p[0] - cx, gy + p[1] - cy);
          if (d < near) {
            next = near;
            near = d;
          } else if (d < next) next = d;
        }
      }
      data[o + 3] = byte((next - near) * 1.25);
    }
  }
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = MirroredRepeatWrapping;
  t.wrapT = MirroredRepeatWrapping;
  // Seen from afar it is averaged: without this the ground would shimmer as the camera sways.
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

interface Kept {
  readonly springs: Springs;
  users: number;
}
const store = new WeakMap<GroundField, Kept>();

function build(p: SpringsParams, reduced: boolean): Springs {
  const basin = createBasin(p.basin);
  const gravity = p.gravity;
  const jets = basin.vents.map((v) => {
    const speed = launchSpeed(v.height, gravity, p.drag[0]);
    return { speed, air: airTime(speed, gravity, p.drag[0]) };
  });
  const fountains = new Fountains(jets.map(() => (p.spray + 1) * (reduced ? 1 / REDUCED.pace : 1)));
  const eruptions = Array.from({ length: basin.vents.length * SLOTS }, () => new Vector4(-1e4, 0, 0, 0));
  const ripples = Array.from({ length: RIPPLES }, () => new Vector4(0, 0, -1e4, 0));
  const colours: { uniform: ColorUniform; hours: ReturnType<typeof linearHours> }[] = [];
  const sun = skyDirection(...p.sun);
  const moon = skyDirection(...p.moon);
  const u = {
    day: uniform(1),
    arrival: uniform(1),
    toLight: uniform(new Vector3(sun.x, sun.y, sun.z)),
    opposite: uniform(new Vector3(-sun.x, -sun.y, -sun.z)),
    bow: uniform(1),
    pale: uniform(0),
    eruptions: uniformArray(eruptions, 'vec4'),
    ripples: uniformArray(ripples, 'vec4'),
  };
  let last = -1;
  let now = 0;
  let shownDay = -1;
  let ripple = 0;
  let rest = 0;
  const light = new Vector3();
  const setHour = (day: number): void => {
    if (Math.abs(day - shownDay) < 5e-5) return;
    shownDay = day;
    u.day.value = day;
    for (const c of colours) atHour(c.hours, day, c.uniform.value);
    // The moon hands over to the sun, which comes up a little further along.
    const t = smooth((day - 0.16) / 0.3);
    light.set(moon.x + (sun.x - moon.x) * t, moon.y + (sun.y - moon.y) * t, moon.z + (sun.z - moon.z) * t).normalize();
    u.toLight.value.copy(light);
    u.opposite.value.copy(light).negate();
    const [night, dawn, full] = hourWeights(day);
    sunlight.value.multiplyScalar(night * p.strength[0] + dawn * p.strength[1] + full * p.strength[2]);
    u.bow.value = night * 0.7 + dawn * 0.65 + full;
    u.pale.value = night * 0.62 + dawn * 0.12;
  };
  const colour = (hours: Hours): ColorUniform => {
    const c = { uniform: uniform(new Color()), hours: linearHours(hours) };
    atHour(c.hours, u.day.value, c.uniform.value);
    colours.push(c);
    return c.uniform;
  };
  const sunlight = colour(p.sunlight);
  setHour(1);
  return {
    params: p,
    basin,
    thermal: p.thermal,
    field: createField(p.field, p.thermal.profile),
    fountains,
    jets,
    noise: noiseTile(256, p.basin.seed * 13 + 2),
    light: { sunlight, skylight: colour(p.skylight), mirror: colour(p.mirror), haze: colour(p.haze) },
    u,
    get now() {
      return now;
    },
    colour,
    windAt(x, z) {
      const azimuth = Math.atan2(x, Math.max(1, 30 - z)) / DEG;
      const yaw = p.wind.aside * Math.tanh(azimuth / 13) * DEG;
      return { x: Math.sin(yaw) * p.wind.speed, z: -Math.cos(yaw) * p.wind.speed };
    },
    splash(x, z, strength) {
      (ripples[ripple] as Vector4).set(x, z, now, strength);
      ripple = (ripple + 1) % RIPPLES;
    },
    tick(frame) {
      if (frame.time === last) return;
      last = frame.time;
      now = frame.time;
      setHour(frame.game.daylight ?? 1);
      rest = restOf(rest, Math.min(0.1, Math.max(0, frame.dt)), { daylight: frame.game.daylight ?? 1, progress: frame.game.progress, stackHeight: frame.game.stackHeight ?? 0 });
      alone.value = smooth(rest);
      const to = arrivalAt(frame.game.progress, frame.game.daylight ?? 1);
      u.arrival.value += (to - u.arrival.value) * (1 - Math.exp(-Math.min(0.1, Math.max(0, frame.dt)) / 2.5));
      for (let i = 0; i < eruptions.length; i++) {
        const e = fountains.slots[i];
        if (e) (eruptions[i] as Vector4).set(e.start, e.length, e.strength, e.warn);
      }
    },
  };
}

/** Joins the world's shared state, or opens it (the `ground` layer passes its parameters; a layer that comes first opens it with the defaults). */
export function joinSprings(ctx: EnvironmentContext, params?: SpringsParams): Springs {
  let kept = store.get(ctx.ground);
  if (!kept) {
    kept = { springs: build(params ?? springsSchema.parse({}), ctx.quality.reducedMotion), users: 0 };
    store.set(ctx.ground, kept);
  }
  kept.users++;
  return kept.springs;
}

export function leaveSprings(ctx: EnvironmentContext): void {
  const kept = store.get(ctx.ground);
  if (!kept) return;
  kept.users--;
  if (kept.users > 0) return;
  kept.springs.noise.dispose();
  store.delete(ctx.ground);
}
