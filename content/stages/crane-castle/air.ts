import { Group, LinearMipmapLinearFilter, SRGBColorSpace, TextureLoader, Vector3, Vector4, type Node, type Texture } from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';
import { floatUniform, z, type ComponentFactory, type EnvironmentContext, type GroundField, type StageGameEvent } from '@game/sdk';
import { HOURS, MENU_HOUR, NightClock, POLE, Palette, ease, hourSchema, moonAt, skyDirection, sunShares, sunSide, type HourAmount, type HourColor } from './hours';
import { picture } from './pictures';
import { WatchFire } from './watch';

/**
 * What every layer of Crane Castle shares: the hour with its colours, where the moon stands, how high the guard's fire
 * burns, the light that runs through the lanterns, and the maps of what stands how far away. The layer `air` comes first in
 * the manifest and keeps them.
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

/** Waves of light that can be on their way through the garden at once. */
export const WAVES = 3;
/** Metres after which such a wave has reached the last lantern. */
const GARDEN = 95;

export const airSchema = z.object({
  /** The palettes the night goes through. */
  hours: z.array(hourSchema).min(2).default([...HOURS]),
  /** The guard's fire: what a soft landing adds to it, and a drop from the top. */
  watch: z.object({ soft: z.number().min(0).default(0.36), hard: z.number().min(0).default(1) }).prefault({}),
  /** The light that runs through the lanterns: metres a second, how wide it is (metres), how strong. */
  wave: z.object({ speed: z.number().positive().default(34), wide: z.number().positive().default(13), strength: z.number().min(0).default(1) }).prefault({}),
  /** A new level: how much brighter the fires of the keep burn, and for how many seconds. */
  castle: z.object({ more: z.number().min(0).default(0.9), hold: z.number().positive().default(4) }).prefault({}),
  /** The air: how many kilometres of it hide a thing by two thirds, at night, before sunrise and in the morning. */
  haze: z.object({ night: z.number().positive().default(20), dawn: z.number().positive().default(17), day: z.number().positive().default(26) }).prefault({}),
  /** The calm behind the board: from how many degrees off its axis the picture darkens, where it is darkest, and what is left there at night and in the morning. */
  calm: z.object({ inner: z.number().default(6), outer: z.number().default(22), night: z.number().default(0.6), day: z.number().default(0.7) }).prefault({}),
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
  readonly u: {
    /** 0 the night .. 1 the morning. */
    readonly hour: U1;
    readonly color: Readonly<Record<HourColor, U3>>;
    readonly amount: Readonly<Record<HourAmount, U1>>;
    /** Towards the moon, and which way its face is turned: to its right, and to its north. */
    readonly moonward: U3;
    readonly moonRight: U3;
    readonly moonNorth: U3;
    /** Towards the sun, and how much of the light of a low and of a high sun is there. */
    readonly sun: U3;
    readonly low: U1;
    readonly high: U1;
    /** Metres of air that hide a thing by two thirds. */
    readonly clear: U1;
    /** How high the guard's fire burns (1 undisturbed), and only what a landing has added to it. */
    readonly blaze: U1;
    readonly leap: U1;
    /** Light on its way through the lanterns: how far it has come (metres), how strong it is. */
    readonly waves: ReturnType<typeof uniformArray>;
    /** The wind over the garden, 0..1, and seconds, slower for who wants less movement. */
    readonly wind: U1;
    readonly time: U1;
  };
  readonly waveValues: Vector4[];
  /** Pictures that more than one layer looks at, loaded once: how far away things are, and the moon. */
  readonly maps: Map<string, Promise<Texture>>;
}

const airs = new WeakMap<GroundField, Air>();

function build(): Air {
  const p = airSchema.parse({});
  const palette = new Palette(p.hours);
  const waveValues = Array.from({ length: WAVES }, () => new Vector4(1e4, 0, 0, 0));
  return {
    p,
    users: 0,
    u: {
      hour: uniform(0),
      color: Object.fromEntries((Object.keys(palette.now) as HourColor[]).map((k) => [k, uniform(palette.now[k].clone())])) as unknown as Record<HourColor, U3>,
      amount: Object.fromEntries((Object.keys(palette.amount) as HourAmount[]).map((k) => [k, uniform(palette.amount[k])])) as unknown as Record<HourAmount, U1>,
      moonward: uniform(new Vector3(0, 0, -1)),
      moonRight: uniform(new Vector3(1, 0, 0)),
      moonNorth: uniform(new Vector3(0, 1, 0)),
      sun: uniform(new Vector3(0, 0, 1)),
      low: uniform(0),
      high: uniform(0),
      clear: uniform(p.haze.night * 1000),
      blaze: uniform(1),
      leap: uniform(0),
      waves: uniformArray(waveValues, 'vec4'),
      wind: uniform(0.5),
      time: uniform(0),
    },
    waveValues,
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

/** The last layer to go takes the state with it. */
export function releaseAir(ctx: EnvironmentContext, air: Air): void {
  if (--air.users > 0) return;
  airs.delete(ctx.ground);
  for (const map of air.maps.values()) void map.then((m) => m.dispose());
}

/** How far away everything in one of the two pictures is. */
export function placeOf(ctx: EnvironmentContext, air: Air, view: 'far' | 'near'): Promise<Texture> {
  let map = air.maps.get(view);
  if (!map) air.maps.set(view, (map = picture(ctx, `${view}-place`, { plain: true })));
  return map;
}

/** NASA's photograph of the full moon. */
const MOON_MAP = '/content/shared/textures/full-moon.webp';
export function moonOf(ctx: EnvironmentContext, air: Air): Promise<Texture> {
  let map = air.maps.get('moon');
  if (!map) {
    const url = ctx.assets.url(MOON_MAP);
    if (!url) throw new Error('full-moon.webp is missing');
    map = new TextureLoader().loadAsync(url).then((photo) => {
      photo.colorSpace = SRGBColorSpace;
      photo.minFilter = LinearMipmapLinearFilter;
      return photo;
    });
    air.maps.set('moon', map);
  }
  return map;
}

/** The first layer: the clock of the night, the guard's fire, the light in the garden. */
export const airLayer: ComponentFactory<AirParams> = {
  type: 'craneAir',
  version: 1,
  description: 'The hour, the moon, the guard\'s fire that leaps up at every landing and the light that runs through the lanterns, shared by every layer of Crane Castle. Comes first.',
  schema: airSchema,
  create(ctx, p) {
    const air = airOf(ctx);
    air.p = p;
    const { u } = air;
    const palette = new Palette(p.hours);
    const group = new Group();
    /** Music and living layers turn the lights and the wind with these. */
    const own = { lamps: floatUniform(1), castle: floatUniform(1), watch: floatUniform(1), wind: floatUniform(1), halo: floatUniform(1) };
    const slow = ctx.quality.reducedMotion ? 0.35 : 1;
    const clock = new NightClock();
    const fire = new WatchFire();
    let next = 0;
    /** Seconds since the last new level. */
    let risen = 1e4;
    const show = (hour: number): void => {
      palette.set(hour);
      u.hour.value = hour;
      for (const k of Object.keys(palette.now) as HourColor[]) u.color[k].value.copy(palette.now[k]);
      for (const k of Object.keys(palette.amount) as HourAmount[]) u.amount[k].value = palette.amount[k];
      u.amount.lamps.value *= own.lamps.value;
      u.amount.halo.value *= own.halo.value;
      u.amount.castle.value *= own.castle.value * (1 + p.castle.more * ease(0, 0.7, risen) * (1 - ease(p.castle.hold * 0.5, p.castle.hold + 1.5, risen)));
      const [side, up] = moonAt(palette.amount.clock);
      const m = skyDirection(side, up, u.moonward.value);
      // Its north looks to the pole of the sky: a moon that goes down leans to the right.
      u.moonRight.value.crossVectors(m, POLE).normalize();
      u.moonNorth.value.crossVectors(u.moonRight.value, m);
      skyDirection(sunSide(palette.amount.sun), palette.amount.sun, u.sun.value);
      [u.low.value, u.high.value] = sunShares(palette.amount.sun);
      u.clear.value = (p.haze.night + (p.haze.dawn - p.haze.night) * ease(0.2, 0.5, hour) + (p.haze.day - p.haze.dawn) * ease(0.62, 1, hour)) * 1000;
    };
    show(MENU_HOUR);
    /** Light sets out from below the viewer and runs through the garden to the foot of the keep. */
    const wave = (strength: number): void => {
      if (strength < 0.02) return;
      air.waveValues[next]!.set(-p.wave.wide, strength * p.wave.strength, 0, 0);
      next = (next + 1) % WAVES;
    };
    return {
      object: group,
      reactive: { lamps: own.lamps, castle: own.castle, watch: own.watch, wind: own.wind, halo: own.halo },
      update(frame) {
        const dt = Math.min(0.1, Math.max(0, frame.dt));
        risen += dt;
        show(clock.update(dt, frame.game));
        u.time.value += dt * slow;
        const t = u.time.value;
        // A breeze that comes and goes.
        u.wind.value = Math.max(0, 0.46 + 0.22 * Math.sin(t * 0.19) + 0.16 * Math.sin(t * 0.077 + 2.1) + 0.1 * Math.sin(t * 0.47 + 0.7)) * own.wind.value;
        u.blaze.value = fire.update(dt * (ctx.quality.reducedMotion ? 0.6 : 1)) * own.watch.value;
        u.leap.value = fire.leap;
        for (const w of air.waveValues) {
          if (w.y <= 0) continue;
          w.x += dt * p.wave.speed;
          if (w.x > GARDEN + 3 * p.wave.wide) w.set(1e4, 0, 0, 0);
        }
      },
      onGameEvent(event: StageGameEvent) {
        if (event.kind === 'lock') fire.stir(p.watch.soft);
        else if (event.kind === 'hardDrop') fire.stir(p.watch.soft + (p.watch.hard - p.watch.soft) * Math.min(1, event.rows / 14));
        else if (event.kind === 'levelUp') risen = 0;
        else if (event.kind === 'clear') {
          clock.cleared(event.lines);
          // Softly for a single clear; the more there are in a row, the brighter.
          const events = Math.min(1, ctx.uniforms.worldEvents.value);
          const great = event.combo > 0 || event.lines >= 4 || event.perfectClear;
          wave(events * (great ? Math.min(1.5, 0.75 + 0.12 * Math.max(0, event.combo)) : 0.4 + 0.08 * event.lines));
        }
      },
      onCall(call) {
        if (call.action === 'burst') wave(Number(call.params.strength ?? 0.7));
      },
      dispose() {
        releaseAir(ctx, air);
      },
    };
  },
};
