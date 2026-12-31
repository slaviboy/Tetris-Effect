import { Group, Vector2, Vector3, Vector4, type Node, type Texture } from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';
import { floatUniform, z, type ComponentFactory, type EnvironmentContext, type GroundField, type StageGameEvent } from '@game/sdk';
import { HOURS, MENU_HOUR, NightClock, Palette, clamp01, ease, hourSchema, moonShares, moonSide, moonUp, skyDirection, sunShares, sunSide, sunUp, type HourAmount, type HourColor } from './hours';
import { picture } from './pictures';

/**
 * What every layer of Folded Sky shares: the hour with its colours, the wind in the sheet of cloud, how far a QUAD has
 * folded it and the lights that run through its folds after a clear, and the breath of wind a landing sends over the
 * lake. The layer `air` comes first in the manifest and keeps them.
 */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export type V4 = Node<'vec4'>;
/** TSL's own types are narrower than what its functions give back; these say what a node is. */
export const f = (n: unknown): F => n as F;
export const v2 = (n: unknown): V2 => n as V2;
export const v3 = (n: unknown): V3 => n as V3;
export const v4 = (n: unknown): V4 => n as V4;

/** Lights on their way through the folds at once; the seconds one needs from the rim to over the viewer's head, how far that is and how wide it is (radians). */
export const RUN = { most: 3, seconds: 3.6, reach: 2.2, wide: 0.2 } as const;
/** Seconds the sky stays folded after a QUAD, and those it needs to fold and to let go again. */
export const FOLD = { hold: 6.5, in: 1.5, out: 4.5 } as const;
/** Breaths of wind on the water at once; how far each runs (metres) and in how many seconds; and where they set out: on the water one sees at the board's foot. */
export const BREATHS = { most: 4, reach: 4200, seconds: 5.5, ahead: 1340 } as const;
/** How bright a clear makes the folds, by its lines; a QUAD folds them as well. */
const LIGHT = [0, 0.32, 0.5, 0.7, 1] as const;

export const airSchema = z.object({
  /** The palettes the morning goes through. */
  hours: z.array(hourSchema).min(2).default([...HOURS]),
  /** The air: how many kilometres of it hide a thing by two thirds, at night, before sunrise and in the morning. */
  haze: z.object({ night: z.number().positive().default(26), dawn: z.number().positive().default(24), day: z.number().positive().default(46) }).prefault({}),
  /** The calm behind the board: from how many degrees off its axis the picture darkens, where it is darkest, and what is left there at night and in the morning. */
  calm: z.object({ inner: z.number().default(5), outer: z.number().default(25), night: z.number().default(0.66), day: z.number().default(0.62) }).prefault({}),
  /** How strongly landings stir the lake, and lines light the folds. */
  breath: z.number().min(0).default(1),
  light: z.number().min(0).default(1),
});
export type AirParams = z.infer<typeof airSchema>;

const _u1 = () => uniform(0);
const _u2 = () => uniform(new Vector2());
const _u3 = () => uniform(new Vector3());
const _u4 = () => uniform(new Vector4());
export type U1 = ReturnType<typeof _u1>;
export type U3 = ReturnType<typeof _u3>;

export interface Air {
  p: AirParams;
  /** Whether a layer still holds the state. */
  users: number;
  readonly palette: Palette;
  readonly u: {
    /** 0 the night .. 1 the morning. */
    readonly hour: U1;
    readonly color: Readonly<Record<HourColor, U3>>;
    readonly amount: Readonly<Record<HourAmount, U1>>;
    /** Towards the sun and the moon, how high they stand (degrees), and how much of each picture of their light is there. */
    readonly sun: U3;
    readonly moon: U3;
    readonly sunHigh: U1;
    readonly moonHigh: U1;
    readonly suns: ReturnType<typeof _u4>;
    readonly moons: ReturnType<typeof _u2>;
    /** Metres of air that hide a thing by two thirds. */
    readonly clear: U1;
    /** 0 the clouds as the wind left them .. 1 folded like paper. */
    readonly fold: U1;
    /** How far the wind has carried the sheet, along its folds and across them (in heights of it over the viewer). */
    readonly drift: ReturnType<typeof _u2>;
    /** The lights in the folds: how far each has come (radians from where the folds meet), how strong it is, how old. */
    readonly runs: ReturnType<typeof uniformArray>;
    /** The breaths of wind on the lake: how far each has come (metres), how strong it is, how far to the right it set out. */
    readonly breaths: ReturnType<typeof uniformArray>;
    /** The wind on the water, 0..1, and seconds, slower for who wants less movement. */
    readonly wind: U1;
    readonly time: U1;
  };
  readonly runValues: Vector4[];
  readonly breathValues: Vector4[];
  /** Called whenever paper cranes shall rise: how many lines were cleared. */
  readonly cranes: Set<(lines: number) => void>;
  /** The pictures, each loaded once. */
  readonly maps: Map<string, Promise<Texture>>;
}

const airs = new WeakMap<GroundField, Air>();

function build(): Air {
  const p = airSchema.parse({});
  const palette = new Palette(p.hours);
  const runValues = Array.from({ length: RUN.most }, () => new Vector4(0, 0, 1e4, 0));
  const breathValues = Array.from({ length: BREATHS.most }, () => new Vector4(0, 0, 0, 1e4));
  return {
    p,
    users: 0,
    palette,
    u: {
      hour: uniform(0),
      color: Object.fromEntries((Object.keys(palette.now) as HourColor[]).map((k) => [k, uniform(palette.now[k].clone())])) as unknown as Record<HourColor, U3>,
      amount: Object.fromEntries((Object.keys(palette.amount) as HourAmount[]).map((k) => [k, uniform(palette.amount[k])])) as unknown as Record<HourAmount, U1>,
      sun: uniform(new Vector3(0, -1, 0)),
      moon: uniform(new Vector3(0, 1, 0)),
      sunHigh: uniform(-20),
      moonHigh: uniform(16),
      suns: uniform(new Vector4()),
      moons: uniform(new Vector2()),
      clear: uniform(p.haze.night * 1000),
      fold: uniform(0),
      drift: uniform(new Vector2()),
      runs: uniformArray(runValues, 'vec4'),
      breaths: uniformArray(breathValues, 'vec4'),
      wind: uniform(0.4),
      time: uniform(0),
    },
    runValues,
    breathValues,
    cranes: new Set(),
    maps: new Map(),
  };
}

/** The air of this environment (each build has its own ground field, so each has its own). */
export function airOf(ctx: EnvironmentContext): Air {
  let air = airs.get(ctx.ground);
  if (!air) airs.set(ctx.ground, (air = build()));
  air.users++;
  return air;
}

/** The last layer to go takes the state and the pictures with it. */
export function releaseAir(ctx: EnvironmentContext, air: Air): void {
  if (--air.users > 0) return;
  airs.delete(ctx.ground);
  for (const map of air.maps.values()) void map.then((m) => m.dispose());
}

/** A picture of the level, loaded once for all its layers. */
export function sharedPicture(ctx: EnvironmentContext, air: Air, name: string, o: Parameters<typeof picture>[2] = {}): Promise<Texture> {
  const known = air.maps.get(name) ?? picture(ctx, name, o);
  air.maps.set(name, known);
  return known;
}

/** How far a light has come through the folds some seconds after it set out (radians from where they meet), and how much of it is left (0..1). */
export function runAt(age: number): { readonly reach: number; readonly left: number } {
  const t = age / RUN.seconds;
  if (!(t > 0 && t < 1)) return { reach: 0, left: 0 };
  // It sets out fast and comes to rest over the viewer.
  return { reach: RUN.reach * (1 - (1 - t) ** 1.7), left: ease(0, 0.08, t) * (1 - ease(0.55, 1, t)) };
}

/** How far a breath of wind has run over the lake some seconds after a landing (metres), and how much of it is left (0..1). */
export function breathAt(age: number): { readonly reach: number; readonly left: number } {
  const t = age / BREATHS.seconds;
  if (!(t > 0 && t < 1)) return { reach: 0, left: 0 };
  return { reach: BREATHS.reach * (1 - (1 - t) ** 1.5), left: ease(0, 0.05, t) * (1 - ease(0.35, 1, t)) };
}

/** The first layer: the clock of the night, the folding of the sky, the lights in it, and the wind on the lake. */
export const airLayer: ComponentFactory<AirParams> = {
  type: 'foldedAir',
  version: 1,
  description: 'The hour, the air, the folding of the sky and the lights that run through its folds after a clear, and the breath of wind a landing sends over the lake, shared by every layer of Folded Sky. Comes first.',
  schema: airSchema,
  create(ctx, p) {
    const air = airOf(ctx);
    air.p = p;
    const { u } = air;
    const palette = new Palette(p.hours);
    const group = new Group();
    /** Music and living layers turn the wind with these. */
    const own = { wind: floatUniform(1), pace: floatUniform(1) };
    const calm = ctx.quality.reducedMotion;
    const clock = new NightClock();
    let nextRun = 0;
    let nextBreath = 0;
    let hold = 0;
    const show = (hour: number): void => {
      palette.set(hour);
      u.hour.value = hour;
      for (const k of Object.keys(palette.now) as HourColor[]) u.color[k].value.copy(palette.now[k]);
      for (const k of Object.keys(palette.amount) as HourAmount[]) u.amount[k].value = palette.amount[k];
      const time = palette.amount.clock;
      const [sun, moon] = [sunUp(time), moonUp(time)];
      u.sunHigh.value = sun;
      u.moonHigh.value = moon;
      skyDirection(sunSide(sun), sun, u.sun.value);
      skyDirection(moonSide(time), moon, u.moon.value);
      sunShares(sun, u.suns.value);
      u.moons.value.set(...moonShares(moon));
      u.clear.value = (p.haze.night + (p.haze.dawn - p.haze.night) * ease(0.2, 0.5, hour) + (p.haze.day - p.haze.dawn) * ease(0.62, 1, hour)) * 1000;
    };
    show(MENU_HOUR);
    /** Sends a light through the folds. */
    const send = (strength: number): void => {
      air.runValues[nextRun]!.set(0, 0, 0, strength * p.light);
      nextRun = (nextRun + 1) % RUN.most;
    };
    /** The sky folds itself like paper, and a light runs through it. */
    const fold = (seconds: number): void => {
      hold = Math.max(hold, seconds);
      send(1);
    };
    /** Wind falls on the lake and runs out over it. `side`: metres to the right of straight ahead. */
    const breath = (strength: number, side = 0): void => {
      air.breathValues[nextBreath]!.set(0, 0, side, 0);
      strengths[nextBreath] = strength * p.breath;
      nextBreath = (nextBreath + 1) % BREATHS.most;
    };
    const strengths = new Float32Array(BREATHS.most);
    return {
      object: group,
      reactive: { wind: own.wind, pace: own.pace },
      update(frame) {
        const dt = Math.min(0.1, Math.max(0, frame.dt));
        show(clock.update(dt, frame.game));
        u.time.value += dt * (calm ? 0.4 : 1);
        const t = u.time.value;
        // Air that comes and goes over the water.
        u.wind.value = clamp01((0.36 + 0.16 * Math.sin(t * 0.17) + 0.12 * Math.sin(t * 0.071 + 2.1)) * own.wind.value);
        const pace = Math.max(0, own.pace.value) * (calm ? 0.4 : 1);
        u.drift.value.x += dt * 0.02 * pace;
        u.drift.value.y += dt * 0.006 * pace;
        const events = Math.min(1, ctx.uniforms.worldEvents.value);
        hold = Math.max(0, hold - dt);
        const want = hold > 0 ? events * (calm ? 0.6 : 1) : 0;
        const rate = dt / (want > u.fold.value ? FOLD.in : FOLD.out);
        u.fold.value += Math.max(-rate, Math.min(rate, want - u.fold.value));
        for (const r of air.runValues) {
          r.z += dt;
          const { reach, left } = runAt(r.z);
          r.x = reach;
          r.y = left * r.w * events * (calm ? 0.5 : 1);
        }
        for (const [i, b] of air.breathValues.entries()) {
          b.w += dt;
          const { reach, left } = breathAt(b.w);
          b.x = reach;
          b.y = left * strengths[i]!;
        }
      },
      onGameEvent(event: StageGameEvent) {
        if (event.kind === 'clear') {
          clock.cleared(event.lines);
          const great = event.lines >= 4 || event.perfectClear;
          if (great) fold(FOLD.hold);
          else send(LIGHT[event.lines] ?? 0.7);
          if (ctx.uniforms.worldEvents.value > 0.02) for (const rise of air.cranes) rise(great ? 4 : event.lines);
        }
        if (event.kind !== 'lock' && event.kind !== 'hardDrop') return;
        const column = event.column ?? 4.5;
        breath(event.kind === 'hardDrop' ? 0.7 + 0.5 * Math.min(1, event.rows / 14) : 0.55, (column - 4.5) * 40);
      },
      onCall(call) {
        if (call.action === 'burst') breath(Number(call.params.strength ?? 0.8));
        if (call.action === 'wave') send(Number(call.params.strength ?? 0.4));
        // Nothing in living.json calls this: the folding is the player's. The picture for the menu asks for it.
        if (call.action === 'show') {
          fold(Number(call.params.seconds ?? FOLD.hold));
          for (const rise of air.cranes) rise(Number(call.params.lines ?? 4));
        }
      },
      dispose() {
        releaseAir(ctx, air);
      },
    };
  },
};
