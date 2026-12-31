import { DataTexture, Group, HalfFloatType, LinearFilter, RedFormat, ClampToEdgeWrapping, DataUtils, Vector3, Vector4, type Node, type Texture } from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';
import { floatUniform, z, type ComponentFactory, type EnvironmentContext, type GroundField, type StageGameEvent } from '@game/sdk';
import { FALLS, FOOT, FOUNTAIN, GRAINS, MARK, MOST_FALLS, RINGS, SITES, Sites, ringAt, shadowAt, shadowsOf } from './falls';
import { HOURS, MENU_HOUR, NightClock, Palette, bounceShares, dayOf, ease, hourOf, hourSchema, keyShares, keysAt, sunDirection, type HourAmount, type HourColor } from './hours';
import { picture } from './pictures';
import { BOUNCES, KEYS, earthWay, seenWay } from './place';

/**
 * What every layer of Earthlight shares: the day with its lights, the rings that run through the ground, the stones that
 * fall for cleared lines and the marks they leave. The layer `days` comes first in the manifest and keeps them.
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

export const daysSchema = z.object({
  /** The palettes the nine days go through. */
  hours: z.array(hourSchema).min(2).default([...HOURS]),
  /** The calm behind the board: from how many degrees off its axis the picture darkens, where it is darkest, and what is left there at night and in the sun. */
  calm: z.object({ inner: z.number().default(5), outer: z.number().default(25), night: z.number().default(0.66), day: z.number().default(0.5) }).prefault({}),
  /** How strongly landings shake the ground, and how much dust the stones throw up. */
  ring: z.number().min(0).default(1),
  dust: z.number().min(0).default(1),
});
export type DaysParams = z.infer<typeof daysSchema>;

const _u1 = () => uniform(0);
const _u3 = () => uniform(new Vector3());
export type U1 = ReturnType<typeof _u1>;
export type U3 = ReturnType<typeof _u3>;

export interface Days {
  p: DaysParams;
  /** Whether a layer still holds the state. */
  users: number;
  readonly palette: Palette;
  readonly u: {
    /** 0 the night .. 1 the day it earns, and the same in days. */
    readonly hour: U1;
    readonly day: U1;
    readonly color: Readonly<Record<HourColor, U3>>;
    readonly amount: Readonly<Record<HourAmount, U1>>;
    /** Towards sun and Earth. */
    readonly sun: U3;
    readonly earth: U3;
    /** How much of each of the known hours is there: three to a picture; and of the pictures of thrown-back light. */
    readonly keys: readonly U3[];
    readonly bounces: U3;
    /** Where the day lies among the known hours (0..1), for the dust's own table. */
    readonly at: U1;
    /** The rings: how far to the right and towards the viewer each set out, its age, how strong it is. */
    readonly rings: ReturnType<typeof uniformArray>;
    /** The stones: where each fell and its age; how large it is, how high the shadow lies there, a number of its own, and how much of it is shown. */
    readonly falls: ReturnType<typeof uniformArray>;
    readonly traits: ReturnType<typeof uniformArray>;
    /** Seconds, and how much of all this the player wants to see. */
    readonly time: U1;
    readonly events: U1;
  };
  readonly ringValues: Vector4[];
  readonly fallValues: Vector4[];
  readonly traitValues: Vector4[];
  /** How high the shadow lies over every place where there is dust, at every known hour (kilometres). */
  readonly shadows: Texture;
  /** The pictures, each loaded once. */
  readonly maps: Map<string, Promise<Texture>>;
}

/** The table of the shadows' heights as a picture: a row for a grain, a column for an hour. */
export function shadowTable(): DataTexture {
  const wide = KEYS + 1;
  const data = new Uint16Array(wide * GRAINS.length);
  for (let i = 0; i < GRAINS.length; i++) {
    const row = shadowsOf(i + SITES.length);
    for (let k = 0; k < wide; k++) data[i * wide + k] = DataUtils.toHalfFloat(row[Math.min(k, KEYS - 1)]! / 1000);
  }
  const map = new DataTexture(data, wide, GRAINS.length, RedFormat, HalfFloatType);
  map.minFilter = map.magFilter = LinearFilter;
  map.wrapS = map.wrapT = ClampToEdgeWrapping;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  return map;
}

const states = new WeakMap<GroundField, Days>();

function build(): Days {
  const p = daysSchema.parse({});
  const palette = new Palette(p.hours);
  const ringValues = Array.from({ length: RINGS.most }, () => new Vector4(0, 0, 1e4, 0));
  const fallValues = Array.from({ length: MOST_FALLS }, () => new Vector4(0, 0, 0, 1e4));
  const traitValues = Array.from({ length: MOST_FALLS }, () => new Vector4());
  const earth = seenWay(earthWay());
  return {
    p,
    users: 0,
    palette,
    u: {
      hour: uniform(0),
      day: uniform(0),
      color: Object.fromEntries((Object.keys(palette.now) as HourColor[]).map((k) => [k, uniform(palette.now[k].clone())])) as unknown as Record<HourColor, U3>,
      amount: Object.fromEntries((Object.keys(palette.amount) as HourAmount[]).map((k) => [k, uniform(palette.amount[k])])) as unknown as Record<HourAmount, U1>,
      sun: uniform(new Vector3(0, -1, 0)),
      earth: uniform(new Vector3(earth[0], earth[1], earth[2])),
      keys: Array.from({ length: KEYS / 3 }, () => uniform(new Vector3())),
      bounces: uniform(new Vector3()),
      at: uniform(0),
      rings: uniformArray(ringValues, 'vec4'),
      falls: uniformArray(fallValues, 'vec4'),
      traits: uniformArray(traitValues, 'vec4'),
      time: uniform(0),
      events: uniform(1),
    },
    ringValues,
    fallValues,
    traitValues,
    shadows: shadowTable(),
    maps: new Map(),
  };
}

/** The days of this environment (each build has its own ground field, so each has its own). */
export function daysOf(ctx: EnvironmentContext): Days {
  let days = states.get(ctx.ground);
  if (!days) states.set(ctx.ground, (days = build()));
  days.users++;
  return days;
}

/** The last layer to go takes the state and the pictures with it. */
export function releaseDays(ctx: EnvironmentContext, days: Days): void {
  if (--days.users > 0) return;
  states.delete(ctx.ground);
  days.shadows.dispose();
  for (const map of days.maps.values()) void map.then((m) => m.dispose());
}

/** A picture of the level, loaded once for all its layers. */
export function sharedPicture(ctx: EnvironmentContext, days: Days, name: string, o: Parameters<typeof picture>[2] = {}): Promise<Texture> {
  const known = days.maps.get(name) ?? picture(ctx, name, o);
  days.maps.set(name, known);
  return known;
}

/** The first layer: the clock of the nine days, the rings and the stones. */
export const daysLayer: ComponentFactory<DaysParams> = {
  type: 'lunarDays',
  version: 1,
  description: 'The day with the light of Earth and sun, the ring a landing sends through the ground, the stones that fall for cleared lines and the marks they leave, shared by every layer of Earthlight. Comes first.',
  schema: daysSchema,
  create(ctx, p) {
    const days = daysOf(ctx);
    days.p = p;
    const { u } = days;
    const palette = new Palette(p.hours);
    const calm = ctx.quality.reducedMotion;
    const own = { ring: floatUniform(1), pace: floatUniform(1) };
    const clock = new NightClock();
    const sites = new Sites();
    const shares = new Array<number>(KEYS).fill(0);
    /** Stones that have not come down yet. */
    const coming: { site: number; great: boolean; wait: number }[] = [];
    const siteOf = new Int16Array(MOST_FALLS).fill(-1);
    const next = { ring: 0, great: 0, small: 0 };
    const strength = new Float32Array(RINGS.most);
    const show = (hour: number): void => {
      palette.set(hour);
      const day = dayOf(hour);
      u.hour.value = hour;
      u.day.value = day;
      for (const k of Object.keys(palette.now) as HourColor[]) u.color[k].value.copy(palette.now[k]);
      for (const k of Object.keys(palette.amount) as HourAmount[]) u.amount[k].value = palette.amount[k];
      sunDirection(day, u.sun.value);
      keyShares(day, shares);
      for (const [i, k] of u.keys.entries()) k.value.set(shares[i * 3]!, shares[i * 3 + 1]!, shares[i * 3 + 2]!);
      bounceShares(day, BOUNCES, u.bounces.value);
      // The middle of the first column is the first of the known hours.
      u.at.value = (hourOf(day) * (KEYS - 1) + 0.5) / (KEYS + 1);
    };
    show(MENU_HOUR);
    /** Sends a ring through the ground from a place of it (metres to the right, and towards the viewer). */
    const ring = (x: number, zz: number, much: number): void => {
      days.ringValues[next.ring]!.set(x, zz, 0, 0);
      strength[next.ring] = much * p.ring;
      next.ring = (next.ring + 1) % RINGS.most;
    };
    const land = (site: number, great: boolean): void => {
      const slot = great ? next.great : FALLS.great + next.small;
      if (great) next.great = (next.great + 1) % FALLS.great;
      else next.small = (next.small + 1) % FALLS.small;
      const at = SITES[site]!;
      days.fallValues[slot]!.set(at[0], at[1], at[2], 0);
      days.traitValues[slot]!.set(1, 0, (site * 0.37) % 1, 0);
      siteOf[slot] = site;
      ring(at[0], at[2], great ? 1.5 : 0.35);
    };
    const drop = (lines: number, great: boolean, combo: number): void => {
      for (const stone of sites.for(lines, great, combo)) coming.push({ ...stone });
    };
    return {
      object: new Group(),
      reactive: { ring: own.ring, pace: own.pace },
      update(frame) {
        const dt = Math.min(0.1, Math.max(0, frame.dt));
        show(clock.update(dt, frame.game));
        u.time.value += dt * Math.max(0, own.pace.value) * (calm ? 0.5 : 1);
        const events = Math.min(1, ctx.uniforms.worldEvents.value);
        u.events.value = events * (calm ? 0.6 : 1);
        for (let i = coming.length - 1; i >= 0; i--) {
          const stone = coming[i]!;
          stone.wait -= dt;
          if (stone.wait > 0) continue;
          coming.splice(i, 1);
          if (events > 0.02) land(stone.site, stone.great);
        }
        for (const [i, r] of days.ringValues.entries()) {
          r.z += dt;
          r.w = ringAt(r.z).left * strength[i]! * Math.max(0, own.ring.value) * (calm ? 0.5 : 1);
        }
        const { first, part } = keysAt(u.day.value);
        for (const [i, fall] of days.fallValues.entries()) {
          fall.w += dt;
          const t = days.traitValues[i]!;
          const site = siteOf[i]!;
          if (site < 0) continue;
          const kind = i < FALLS.great ? 'great' : 'small';
          t.y = shadowAt(site, first, part);
          // How much is left of the mark; the dust has come down long before.
          t.w = 1 - ease(MARK[kind].seconds * 0.35, MARK[kind].seconds, fall.w);
          t.x = fall.w < FOUNTAIN[kind].seconds ? p.dust * events : 0;
          if (fall.w > MARK[kind].seconds) siteOf[i] = -1;
        }
      },
      onGameEvent(event: StageGameEvent) {
        if (event.kind === 'clear') {
          clock.cleared(event.lines);
          drop(event.lines, event.lines >= 4 || event.perfectClear, event.combo);
        }
        if (event.kind !== 'lock' && event.kind !== 'hardDrop') return;
        const column = event.column ?? 4.5;
        ring((column - 4.5) * FOOT.column, -FOOT.ahead, event.kind === 'hardDrop' ? 0.6 + 0.4 * Math.min(1, event.rows / 14) : 0.5);
      },
      onCall(call) {
        // The music may shake the ground a little; stones fall for the player alone.
        if (call.action === 'burst') ring((Math.random() - 0.5) * 9000, -FOOT.ahead - Math.random() * 6000, Number(call.params.strength ?? 0.4));
        // Nothing in living.json calls this: the picture for the menu asks for it.
        if (call.action === 'show') drop(Number(call.params.lines ?? 4), Number(call.params.lines ?? 4) >= 4, 0);
      },
      dispose() {
        releaseDays(ctx, days);
      },
    };
  },
};
