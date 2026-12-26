import { Group, Vector3, Vector4, type Node, type Texture } from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';
import { floatUniform, z, type ComponentFactory, type EnvironmentContext, type GroundField, type StageGameEvent } from '@game/sdk';
import { HOURS, MENU_HOUR, NightClock, Palette, ease, hourSchema, skyDirection, sunShares, sunSide, type HourAmount, type HourColor } from './hours';
import { picture } from './pictures';
import { SIGNALS, firesFor, lasts } from './signals';

/**
 * What every layer of Ten Thousand Li shares: the hour with its colours, the gusts that run along the Wall after a
 * landing, the signals that go from tower to tower after a clear, and the map of what stands how far away. The layer
 * `air` comes first in the manifest and keeps them.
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

/** Metres to the last tower one can see. */
const FARTHEST = 4300;
/** Landings whose gust is under way at once. */
export const GUSTS = 4;

export const airSchema = z.object({
  /** The palettes the night goes through. */
  hours: z.array(hourSchema).min(2).default([...HOURS]),
  /** The gust of a landing: seconds until it is over the last ridge, how wide its front is (0..1 of the way), how strong. */
  gust: z.object({ time: z.number().positive().default(3.4), wide: z.number().positive().default(0.07), strength: z.number().min(0).default(1) }).prefault({}),
  /** A signal: seconds between the fires of a tower, how long they burn and go down, and how long it takes to a tower 2.7 times as far away. */
  signal: z.object({ gap: z.number().positive().default(0.42), hold: z.number().positive().default(4.6), fall: z.number().positive().default(2.6), pace: z.number().positive().default(0.95) }).prefault({}),
  /** The air: how many kilometres of it hide a thing by two thirds, at night, before sunrise and in the morning. */
  haze: z.object({ night: z.number().positive().default(9), dawn: z.number().positive().default(6.5), day: z.number().positive().default(12) }).prefault({}),
  /**
   * The mist in the valleys: how high it reaches (metres above the sea) at night, before sunrise and in the morning; how
   * far its billows stand up from there and how soft their edges are (metres); how thick it is; and how strongly the
   * sides of the billows that face the light stand out.
   */
  mist: z.object({ night: z.number().default(944), dawn: z.number().default(958), day: z.number().default(930), tall: z.number().positive().default(34), soft: z.number().positive().default(4), thick: z.number().min(0).default(1), light: z.number().min(0).default(0.5) }).prefault({}),
  /** The calm behind the board: from how many degrees off its axis the picture darkens, where it is darkest, and what is left there at night and in the morning. */
  calm: z.object({ inner: z.number().default(5), outer: z.number().default(26), night: z.number().default(0.62), day: z.number().default(0.62) }).prefault({}),
});
export type AirParams = z.infer<typeof airSchema>;

const _u1 = () => uniform(0);
const _u3 = () => uniform(new Vector3());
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
    /** Towards the sun, wherever it stands, and how much of each of the three pictures of its light is there. */
    readonly sun: U3;
    readonly suns: U3;
    /** Metres of air that hide a thing by two thirds, and how high the mist reaches. */
    readonly clear: U1;
    readonly mist: U1;
    /** Landings: how far the gust has come (1 the last ridge) and how strong it is. */
    readonly gusts: ReturnType<typeof uniformArray>;
    /** Signals: seconds since the near tower began, how many fires, how strong. */
    readonly signals: ReturnType<typeof uniformArray>;
    /** The wind over the ridge, 0..1, and seconds, slower for who wants less movement. */
    readonly wind: U1;
    readonly time: U1;
  };
  readonly gustValues: Vector4[];
  readonly signalValues: Vector4[];
  /** Called whenever the near tower begins a signal: how many fires. */
  readonly told: Set<(fires: number) => void>;
  /** The map of distances, loaded once. */
  place: Promise<Texture> | null;
}

const airs = new WeakMap<GroundField, Air>();

function build(): Air {
  const p = airSchema.parse({});
  const palette = new Palette(p.hours);
  const gustValues = Array.from({ length: GUSTS }, () => new Vector4(9, 0, 0, 0));
  const signalValues = Array.from({ length: SIGNALS }, () => new Vector4(1e4, 0, 0, 0));
  return {
    p,
    users: 0,
    palette,
    u: {
      hour: uniform(0),
      color: Object.fromEntries((Object.keys(palette.now) as HourColor[]).map((k) => [k, uniform(palette.now[k].clone())])) as unknown as Record<HourColor, U3>,
      amount: Object.fromEntries((Object.keys(palette.amount) as HourAmount[]).map((k) => [k, uniform(palette.amount[k])])) as unknown as Record<HourAmount, U1>,
      sun: uniform(new Vector3(1, 0, 0)),
      suns: uniform(new Vector3()),
      clear: uniform(p.haze.night * 1000),
      mist: uniform(p.mist.night),
      gusts: uniformArray(gustValues, 'vec4'),
      signals: uniformArray(signalValues, 'vec4'),
      wind: uniform(0.5),
      time: uniform(0),
    },
    gustValues,
    signalValues,
    told: new Set(),
    place: null,
  };
}

/** The air of this environment (each build has its own ground field, so each has its own). */
export function airOf(ctx: EnvironmentContext): Air {
  let air = airs.get(ctx.ground);
  if (!air) airs.set(ctx.ground, (air = build()));
  air.users++;
  return air;
}

/** The last layer to go takes the state with it. */
export function releaseAir(ctx: EnvironmentContext, air: Air): void {
  if (--air.users > 0) return;
  airs.delete(ctx.ground);
  void air.place?.then((map) => map.dispose());
}

/** How far away everything in the picture ahead is. */
export const placeOf = (ctx: EnvironmentContext, air: Air): Promise<Texture> => (air.place ??= picture(ctx, 'ahead-place', { plain: true }));

/** The first layer: the clock of the night, the gust of a landing, the signal of a clear. */
export const airLayer: ComponentFactory<AirParams> = {
  type: 'wallAir',
  version: 1,
  description: 'The hour, the air, the gust that runs along the Wall after a landing and the signals of its towers, shared by every layer of Ten Thousand Li. Comes first.',
  schema: airSchema,
  create(ctx, p) {
    const air = airOf(ctx);
    air.p = p;
    const { u } = air;
    const palette = new Palette(p.hours);
    const group = new Group();
    /** Music and living layers turn the light of the torches and the wind with these. */
    const own = { lamps: floatUniform(1), wind: floatUniform(1), mist: floatUniform(1) };
    const slow = ctx.quality.reducedMotion ? 0.35 : 1;
    const clock = new NightClock();
    let nextGust = 0;
    let nextSignal = 0;
    const show = (hour: number): void => {
      palette.set(hour);
      u.hour.value = hour;
      for (const k of Object.keys(palette.now) as HourColor[]) u.color[k].value.copy(palette.now[k]);
      for (const k of Object.keys(palette.amount) as HourAmount[]) u.amount[k].value = palette.amount[k];
      u.amount.lamps.value *= own.lamps.value;
      skyDirection(sunSide(palette.amount.sun), palette.amount.sun, u.sun.value);
      sunShares(palette.amount.sun, u.suns.value);
      const between = (of: { readonly night: number; readonly dawn: number; readonly day: number }): number => of.night + (of.dawn - of.night) * ease(0.2, 0.5, hour) + (of.day - of.dawn) * ease(0.62, 1, hour);
      u.clear.value = between(p.haze) * 1000;
      u.mist.value = between(p.mist) + (own.mist.value - 1) * 12;
    };
    show(MENU_HOUR);
    /** A tower lights its fires; the oldest signal makes room. */
    const signal = (fires: number, share = 1): void => {
      const strength = share * Math.min(1, ctx.uniforms.worldEvents.value);
      if (fires < 1 || strength < 0.02) return;
      air.signalValues[nextSignal]!.set(0, fires, strength, 0);
      nextSignal = (nextSignal + 1) % SIGNALS;
      for (const tell of air.told) tell(fires);
    };
    /** A gust sets out from under the viewer's feet and runs along the Wall. */
    const gust = (strength: number): void => {
      air.gustValues[nextGust]!.set(-0.14, strength * p.gust.strength, 0, 0);
      nextGust = (nextGust + 1) % GUSTS;
    };
    return {
      object: group,
      reactive: { lamps: own.lamps, wind: own.wind, mist: own.mist },
      update(frame) {
        const dt = Math.min(0.1, Math.max(0, frame.dt));
        show(clock.update(dt, frame.game));
        u.time.value += dt * slow;
        const t = u.time.value;
        // A breeze that comes and goes.
        u.wind.value = Math.max(0, 0.5 + 0.22 * Math.sin(t * 0.21) + 0.16 * Math.sin(t * 0.083 + 2.1) + 0.1 * Math.sin(t * 0.53 + 0.7)) * own.wind.value;
        for (const gust of air.gustValues) {
          if (gust.y <= 0.001) continue;
          gust.x += dt / p.gust.time;
          // It swells up over a tenth of a second and gets weaker on its way.
          gust.z += dt;
          gust.w = gust.y * Math.min(1, gust.z / 0.16) * Math.max(0, 1 - gust.x) ** 0.7;
          if (gust.x > 1.2) gust.y = gust.w = 0;
        }
        for (const s of air.signalValues) {
          if (s.y <= 0) continue;
          s.x += dt;
          if (s.x > lasts(s.y, FARTHEST, p.signal)) s.y = 0;
        }
      },
      onGameEvent(event: StageGameEvent) {
        if (event.kind === 'clear') {
          clock.cleared(event.lines);
          signal(firesFor(event.lines, event.perfectClear));
        }
        if (event.kind !== 'lock' && event.kind !== 'hardDrop') return;
        gust(event.kind === 'hardDrop' ? 0.75 + 0.5 * Math.min(1, event.rows / 14) : 0.6);
      },
      onCall(call) {
        if (call.action === 'burst') gust(Number(call.params.strength ?? 0.8));
        // Nothing in living.json calls this: the signals are the player's. The picture for the menu asks for one.
        if (call.action === 'show') signal(Number(call.params.fires ?? 1));
      },
      dispose() {
        releaseAir(ctx, air);
      },
    };
  },
};

