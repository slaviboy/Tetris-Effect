import { Group, Vector3, Vector4, type Node } from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';
import { floatUniform, z, type ComponentFactory, type EnvironmentContext, type GroundField, type StageGameEvent } from '@game/sdk';
import { HOURS, MENU_HOUR, NightClock, Palette, hourSchema, skyDirection, type HourAmount, type HourColor } from './hours';
import { SUN_SIDE } from './place';

/**
 * What every layer of Open Arms shares: the hour with its colours, the light that runs out through the streets
 * after a landing, and the fireworks that light city, water and statue. The layer `air` comes first in the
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

/** Landings whose light is under way at once, and bursts of fireworks that light what lies round them; the shaders walk through all of them. */
export const RINGS = 4;
export const BURSTS = 8;

export const airSchema = z.object({
  /** The palettes the night goes through. */
  hours: z.array(hourSchema).min(2).default([...HOURS]),
  /** The light of a landing: seconds until it has reached the last street, how wide its front is (0..1 of the way) and how much brighter the lamps burn in it. */
  ring: z.object({ time: z.number().positive().default(4.2), wide: z.number().positive().default(0.055), light: z.number().min(0).default(1.5) }).prefault({}),
  /** The air: how much a kilometre of it takes away at midnight, at sunrise and in the morning, and the height over which it thins out (metres). */
  haze: z.object({ night: z.number().min(0).default(0.03), dawn: z.number().min(0).default(0.044), day: z.number().min(0).default(0.034), high: z.number().positive().default(900) }).prefault({}),
  /** The calm behind the board: from how many degrees off its axis the picture darkens, where it is darkest, and what is left there at night and in the morning. */
  calm: z.object({ inner: z.number().default(4), outer: z.number().default(30), night: z.number().default(0.6), day: z.number().default(0.78) }).prefault({}),
});
export type AirParams = z.infer<typeof airSchema>;

const _u1 = () => uniform(0);
const _u3 = () => uniform(new Vector3());
const _int = () => uniform(0, 'int');
export type U1 = ReturnType<typeof _u1>;
export type U3 = ReturnType<typeof _u3>;

export interface Air {
  p: AirParams;
  /** Whether a layer still holds the state. */
  users: number;
  readonly palette: Palette;
  readonly u: {
    /** 0 midnight .. 1 the morning. */
    readonly hour: U1;
    readonly color: Readonly<Record<HourColor, U3>>;
    readonly amount: Readonly<Record<HourAmount, U1>>;
    /** Towards the sun, wherever it stands. */
    readonly sun: U3;
    /** How much of the light a kilometre of the air takes away now. */
    readonly thick: U1;
    /** Landings: how far the front has come (1 the last street) and how bright it is. */
    readonly rings: ReturnType<typeof uniformArray>;
    /** Fireworks: how many burn now, where (metres from the viewer's eye) and how wide, and the light they throw on what is 300 m away. */
    readonly burning: ReturnType<typeof _int>;
    readonly bursts: ReturnType<typeof uniformArray>;
    readonly glow: ReturnType<typeof uniformArray>;
    /** Seconds, slower for who wants less movement. */
    readonly time: U1;
  };
  readonly ringValues: Vector4[];
  readonly burstValues: Vector4[];
  readonly glowValues: Vector4[];
}

const airs = new WeakMap<GroundField, Air>();

function build(): Air {
  const p = airSchema.parse({});
  const palette = new Palette(p.hours);
  const ringValues = Array.from({ length: RINGS }, () => new Vector4(9, 0, 0, 0));
  const burstValues = Array.from({ length: BURSTS }, () => new Vector4(0, -4000, -4000, 100));
  const glowValues = Array.from({ length: BURSTS }, () => new Vector4());
  return {
    p,
    users: 0,
    palette,
    u: {
      hour: uniform(0),
      color: Object.fromEntries((Object.keys(palette.now) as HourColor[]).map((k) => [k, uniform(palette.now[k].clone())])) as unknown as Record<HourColor, U3>,
      amount: Object.fromEntries((Object.keys(palette.amount) as HourAmount[]).map((k) => [k, uniform(palette.amount[k])])) as unknown as Record<HourAmount, U1>,
      sun: uniform(new Vector3(0, 0, -1)),
      thick: uniform(p.haze.night),
      rings: uniformArray(ringValues, 'vec4'),
      burning: uniform(0, 'int'),
      bursts: uniformArray(burstValues, 'vec4'),
      glow: uniformArray(glowValues, 'vec4'),
      time: uniform(0),
    },
    ringValues,
    burstValues,
    glowValues,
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
  if (--air.users <= 0) airs.delete(ctx.ground);
}

/** The first layer: the clock of the night, and what a landing sends out through the streets. */
export const airLayer: ComponentFactory<AirParams> = {
  type: 'rioAir',
  version: 1,
  description: 'The hour, the air and the light that runs through the streets after a landing, shared by every layer of Open Arms. Comes first.',
  schema: airSchema,
  create(ctx, p) {
    const air = airOf(ctx);
    air.p = p;
    const { u } = air;
    const palette = new Palette(p.hours);
    const group = new Group();
    /** Music and living layers turn the city's light with these. */
    const own = { lamps: floatUniform(1), windows: floatUniform(1), floods: floatUniform(1) };
    const slow = ctx.quality.reducedMotion ? 0.35 : 1;
    const clock = new NightClock();
    let next = 0;
    const show = (hour: number): void => {
      palette.set(hour);
      u.hour.value = hour;
      for (const k of Object.keys(palette.now) as HourColor[]) u.color[k].value.copy(palette.now[k]);
      for (const k of Object.keys(palette.amount) as HourAmount[]) u.amount[k].value = palette.amount[k];
      u.amount.lamps.value *= own.lamps.value;
      u.amount.windows.value *= own.windows.value;
      u.amount.floods.value *= own.floods.value;
      skyDirection(SUN_SIDE, palette.amount.sun, u.sun.value);
      const { night, dawn, day } = p.haze;
      u.thick.value = hour < 0.62 ? night + (dawn - night) * (hour / 0.62) ** 2 : dawn + (day - dawn) * ((hour - 0.62) / 0.38);
    };
    show(MENU_HOUR);
    return {
      object: group,
      reactive: { lamps: own.lamps, windows: own.windows, floods: own.floods },
      update(frame) {
        const dt = Math.min(0.1, Math.max(0, frame.dt));
        show(clock.update(dt, frame.game));
        u.time.value += dt * slow;
        for (const ring of air.ringValues) {
          if (ring.y <= 0.001) continue;
          ring.x += dt / p.ring.time;
          // It swells up over a tenth of a second and gets weaker on its way.
          ring.z += dt;
          ring.w = ring.y * Math.min(1, ring.z / 0.14) * Math.max(0, 1 - ring.x) ** 0.8;
          if (ring.x > 1.15) ring.y = ring.w = 0;
        }
      },
      onGameEvent(event: StageGameEvent) {
        if (event.kind === 'clear') clock.cleared(event.lines);
        if (event.kind !== 'lock' && event.kind !== 'hardDrop') return;
        const hard = event.kind === 'hardDrop' ? 0.55 + 0.45 * Math.min(1, event.rows / 14) : 0.4;
        air.ringValues[next]!.set(-0.02, hard * p.ring.light, 0, 0);
        next = (next + 1) % RINGS;
      },
      dispose() {
        releaseAir(ctx, air);
      },
    };
  },
};
