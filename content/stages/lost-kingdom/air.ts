import { Group, Scene, Vector3, Vector4, type Node, type Texture } from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';
import { floatUniform, z, zColor, type ComponentFactory, type EnvironmentContext, type GroundField, type StageGameEvent } from '@game/sdk';
import { HOURS, MENU_HOUR, NightClock, Palette, colorOf, ease, hourSchema, moonAt, skyDirection, sunAt, sunShares, venusAt, type HourAmount, type HourColor } from './hours';
import { picture } from './pictures';
import { BOARD_AHEAD, SCALE } from './place';
import { Swell, Touches } from './swell';

/**
 * What every layer of The Lost Kingdom shares: the hour with its colours, where the moon, the morning star and the sun stand,
 * the light in the old rooms, how strongly the stream pours, and what has touched the water. The layer `air` comes first in the
 * manifest and keeps them.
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

/** Waves of light that can be on their way through the fireflies at once, and the metres after which one has reached the last of them. */
export const WAVES = 3;
const WOOD = 60;
/** Splashes that can be in the air at once. */
export const SPLASHES = 4;

export const airSchema = z.object({
  /** The palettes the night goes through. */
  hours: z.array(hourSchema).min(2).default([...HOURS]),
  /** The light in the gate's rooms and behind the masks of the wall: its colour, how much of it is always there at night and by day, and what one line, four at once and a new level add. */
  jade: z.object({ color: zColor.default('#3dffb4'), night: z.number().min(0).default(0.3), day: z.number().min(0).default(0.05), line: z.number().min(0).default(0.32), quad: z.number().min(0).default(2.1), level: z.number().min(0).default(1) }).prefault({}),
  /** The stream: what a cleared line, and four of them, add to it. */
  pour: z.object({ line: z.number().min(0).default(0.16), quad: z.number().min(0).default(0.95) }).prefault({}),
  /** Rings on the pool: how high a piece that is set down raises one, one that drops from the top, and the cleared lines, the first and each more (metres). */
  touch: z.object({ soft: z.number().min(0).default(0.045), hard: z.number().min(0).default(0.09), line: z.number().min(0).default(0.055), more: z.number().min(0).default(0.015) }).prefault({}),
  /** The light that runs through the fireflies: metres a second, how wide it is (metres), how strong. */
  wave: z.object({ speed: z.number().positive().default(16), wide: z.number().positive().default(5), strength: z.number().min(0).default(1) }).prefault({}),
  /** The calm behind the board: from how many degrees off its axis the picture darkens, where it is darkest, and what is left there at night and by day. */
  calm: z.object({ inner: z.number().default(7), outer: z.number().default(21), night: z.number().default(0.62), day: z.number().default(0.55) }).prefault({}),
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
    /** 0 the evening .. 1 the afternoon after it. */
    readonly hour: U1;
    readonly color: Readonly<Record<HourColor, U3>>;
    readonly amount: Readonly<Record<HourAmount, U1>>;
    /** Towards the moon, the sun and the morning star, how high the sun is (degrees), and how bright the star. */
    readonly moonward: U3;
    readonly sun: U3;
    readonly sunUp: U1;
    readonly venus: U3;
    readonly star: U1;
    /** How much of each picture of sunlight is there: in the mist through the gate, in the morning, in the afternoon. */
    readonly gate: U1;
    readonly morning: U1;
    readonly late: U1;
    /** The light in the old rooms: its colour, and how much of it is awake. */
    readonly jade: U3;
    readonly awake: U1;
    /** How strongly the stream pours: 1 as always. */
    readonly pour: U1;
    /** Light on its way through the fireflies: how far it has come (metres), how strong it is. */
    readonly waves: ReturnType<typeof uniformArray>;
    /** The wind, 0..1, and seconds, slower for who wants less movement. */
    readonly wind: U1;
    readonly time: U1;
  };
  readonly waveValues: Vector4[];
  readonly touches: Touches;
  /** Drops that something throws up out of the pool: right, ahead (metres of the site), when (`time`), how strongly. */
  readonly splashes: ReturnType<typeof uniformArray>;
  readonly splashValues: Vector4[];
  /** Something strikes the water: rings run off, and drops fly. */
  splash(x: number, z: number, strong: number): void;
  /** The animal in the air that is most worth a look: where it is (metres of the site) and how much it draws the eye, 0 when none is out. */
  readonly watched: { readonly at: Vector3; strong: number };
  /** Whatever moves over the pool, once more, as the pool mirrors it: drawn by the layer of the pool. */
  readonly mirrored: Scene;
  /** Pictures that more than one layer looks at, loaded once. */
  readonly maps: Map<string, Promise<Texture>>;
}

const airs = new WeakMap<GroundField, Air>();

function build(): Air {
  const p = airSchema.parse({});
  const palette = new Palette(p.hours);
  const waveValues = Array.from({ length: WAVES }, () => new Vector4(1e4, 0, 0, 0));
  const splashValues = Array.from({ length: SPLASHES }, () => new Vector4(0, 0, -1e4, 0));
  let nextSplash = 0;
  const air: Air = {
    p,
    users: 0,
    u: {
      hour: uniform(0),
      color: Object.fromEntries((Object.keys(palette.now) as HourColor[]).map((k) => [k, uniform(palette.now[k].clone())])) as unknown as Record<HourColor, U3>,
      amount: Object.fromEntries((Object.keys(palette.amount) as HourAmount[]).map((k) => [k, uniform(palette.amount[k])])) as unknown as Record<HourAmount, U1>,
      moonward: uniform(new Vector3(0, 0, 1)),
      sun: uniform(new Vector3(0, -1, 0)),
      sunUp: uniform(-30),
      venus: uniform(new Vector3(0, -1, 0)),
      star: uniform(0),
      gate: uniform(0),
      morning: uniform(0),
      late: uniform(0),
      jade: uniform(colorOf(p.jade.color)),
      awake: uniform(p.jade.night),
      pour: uniform(1),
      waves: uniformArray(waveValues, 'vec4'),
      wind: uniform(0.4),
      time: uniform(0),
    },
    waveValues,
    touches: new Touches(),
    splashes: uniformArray(splashValues, 'vec4'),
    splashValues,
    splash(x, z, strong) {
      splashValues[nextSplash]!.set(x, z, air.u.time.value, strong);
      nextSplash = (nextSplash + 1) % SPLASHES;
      air.touches.add({ x, z, long: 0, from: 0.08 + 0.08 * strong, crest: 0.1 + 0.06 * strong, high: 0.05 * strong });
    },
    watched: { at: new Vector3(), strong: 0 },
    mirrored: new Scene(),
    maps: new Map(),
  };
  return air;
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

/** A picture that several layers read: loaded once, and gone with the last of them. */
export function sharedPicture(ctx: EnvironmentContext, air: Air, name: string, o: { readonly color?: boolean; readonly plain?: boolean } = {}): Promise<Texture> {
  let map = air.maps.get(name);
  if (!map) air.maps.set(name, (map = picture(ctx, name, o)));
  return map;
}

/** The first layer: the clock of the night, the light in the old rooms, the stream, and the rings on the water. */
export const airLayer: ComponentFactory<AirParams> = {
  type: 'kingdomAir',
  version: 1,
  description: 'The hour, the lights of the sky, the jade light in the old rooms, the strength of the stream and the rings every landing sends over the pool, shared by every layer of The Lost Kingdom. Comes first.',
  schema: airSchema,
  create(ctx, p) {
    const air = airOf(ctx);
    air.p = p;
    const { u } = air;
    const palette = new Palette(p.hours);
    const group = new Group();
    /** Music and living layers turn light, water and wind with these. */
    const own = { jade: floatUniform(1), pour: floatUniform(1), wind: floatUniform(1), shafts: floatUniform(1) };
    const slow = ctx.quality.reducedMotion ? 0.35 : 1;
    const clock = new NightClock();
    /** The rooms wake over most of a second and dim for four; the stream swells later, and longer: the water has to come. */
    const rooms = new Swell(0.55, 4.2, 2.6);
    const stream = new Swell(0.9, 5.5, 1.3);
    let next = 0;
    const show = (hour: number): void => {
      palette.set(hour);
      u.hour.value = hour;
      for (const k of Object.keys(palette.now) as HourColor[]) u.color[k].value.copy(palette.now[k]);
      for (const k of Object.keys(palette.amount) as HourAmount[]) u.amount[k].value = palette.amount[k];
      u.amount.shafts.value *= own.shafts.value;
      const at = palette.amount.clock;
      const [moon, venus, sun] = [moonAt(at), venusAt(at), sunAt(at)];
      skyDirection(moon[0], moon[1], u.moonward.value);
      skyDirection(venus[0], venus[1], u.venus.value);
      skyDirection(sun[0], sun[1], u.sun.value);
      u.sunUp.value = sun[1];
      // The morning star comes up through the haze over the wood, and drowns in the light of the day.
      u.star.value = ease(0.6, 3.4, venus[1]) * (1 - ease(-7, 0.5, sun[1]));
      [u.gate.value, u.morning.value, u.late.value] = sunShares(at);
    };
    u.jade.value.copy(colorOf(p.jade.color));
    show(MENU_HOUR);
    /** Light sets out from under the board and runs through the fireflies into the wood. */
    const wave = (strength: number): void => {
      if (strength < 0.02) return;
      air.waveValues[next]!.set(-p.wave.wide, strength * p.wave.strength, 0, 0);
      next = (next + 1) % WAVES;
    };
    /** The board stands in the pool: what lands in a column of it is felt in the water under that column. */
    const touch = (column: number | undefined, high: number): void => {
      air.touches.add({ x: ((column ?? 4.5) - 4.5) / SCALE, z: BOARD_AHEAD, long: 0, from: 0.36, crest: 0.22, high });
    };
    return {
      object: group,
      reactive: { jade: own.jade, pour: own.pour, wind: own.wind, shafts: own.shafts },
      update(frame) {
        const dt = Math.min(0.1, Math.max(0, frame.dt));
        show(clock.update(dt, frame.game));
        u.time.value += dt * slow;
        const t = u.time.value;
        // Hardly any wind gets down here: a breath now and then.
        u.wind.value = Math.max(0, 0.34 + 0.2 * Math.sin(t * 0.17) + 0.13 * Math.sin(t * 0.071 + 2.1) + 0.08 * Math.sin(t * 0.43 + 0.7)) * own.wind.value;
        const night = 1 - ease(0.4, 0.66, u.hour.value);
        u.awake.value = ((p.jade.day + (p.jade.night - p.jade.day) * night) * (1 + 0.16 * Math.sin(t * 0.8) + 0.1 * Math.sin(t * 0.31 + 1)) + rooms.update(dt)) * own.jade.value;
        u.pour.value = (1 + 0.05 * Math.sin(t * 0.37) + 0.04 * Math.sin(t * 0.83 + 2) + stream.update(dt)) * own.pour.value;
        for (const w of air.waveValues) {
          if (w.y <= 0) continue;
          w.x += dt * p.wave.speed;
          if (w.x > WOOD + 3 * p.wave.wide) w.set(1e4, 0, 0, 0);
        }
      },
      onGameEvent(event: StageGameEvent) {
        const events = Math.min(1, ctx.uniforms.worldEvents.value);
        if (event.kind === 'lock') touch(event.column, p.touch.soft);
        else if (event.kind === 'hardDrop') touch(event.column, (p.touch.hard - p.touch.soft) * Math.min(1, event.rows / 14));
        else if (event.kind === 'levelUp') rooms.wake(p.jade.level * events);
        else if (event.kind === 'clear') {
          clock.cleared(event.lines);
          const quad = event.lines >= 4 || event.perfectClear;
          rooms.wake((quad ? p.jade.quad : p.jade.line * event.lines) * events);
          stream.wake((quad ? p.pour.quad : p.pour.line * event.lines) * events);
          // The whole foot of the board goes down into the water and comes up again.
          air.touches.add({ x: 0, z: BOARD_AHEAD, long: 1.35, from: 0.3, crest: 0.32, high: (p.touch.line + p.touch.more * (event.lines - 1)) * events });
          wave(events * Math.min(1.6, 0.5 + 0.2 * event.lines + 0.08 * Math.max(0, event.combo)));
        }
      },
      onCall(call) {
        const strength = Number(call.params.strength ?? 0.7);
        if (call.action === 'burst') wave(strength);
        else if (call.action === 'pass') rooms.wake(strength);
      },
      dispose() {
        releaseAir(ctx, air);
      },
    };
  },
};
