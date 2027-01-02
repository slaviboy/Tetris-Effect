import { Group, Vector2, Vector3, Vector4, type Node, type Texture } from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';
import { floatUniform, seeded, z, type ComponentFactory, type EnvironmentContext, type GroundField, type StageGameEvent } from '@game/sdk';
import { Bombs, Lightning, PLACES, arrivalOf, frontOf, type Burst } from './bombs';
import { DoomClock, MENU, Palette, clamp01, duskShares, ease, lerp, sunShares, type DayAmount, type DayColor } from './hours';
import { picture } from './pictures';
import { BOMBS, EYE, SUNS, direction } from './place';

/**
 * What every layer of Broken Skyline shares: the moment of the day with its colours, the bombs beyond the skyline and the
 * blast that runs through the city after them, lightning, wind and rain, how high the fires burn, and the maps of what
 * stands how far away. The layer `air` comes first in the manifest and keeps them.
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

/** Blasts that can be on their way through the city at once. */
export const FRONTS = 3;

export const airSchema = z.object({
  /** How bright the great bomb burns, how hard its blast shakes the world (0..1), and how often bombs go off by themselves (1; 0: only when they are asked for). */
  bombs: z.object({ light: z.number().min(0).default(5), shake: z.number().min(0).max(1).default(0.7), often: z.number().min(0).default(1) }).prefault({}),
  /** How bright lightning is in the clouds, and how often it comes (1: as the day has it). */
  bolts: z.object({ light: z.number().min(0).default(3.4), often: z.number().min(0).default(1) }).prefault({}),
  /** What a soft landing adds to the fires on its side, and a drop from the top. */
  stir: z.object({ soft: z.number().min(0).default(0.35), hard: z.number().min(0).default(1) }).prefault({}),
  /** The calm behind the board: from how many degrees off its axis the picture darkens, where it is darkest, and what is left there. */
  calm: z.object({ inner: z.number().default(6), outer: z.number().default(21), kept: z.number().default(0.62) }).prefault({}),
});
export type AirParams = z.infer<typeof airSchema>;

const _u1 = () => uniform(0);
const _u2 = () => uniform(new Vector2());
const _u3 = () => uniform(new Vector3());
const _u4 = () => uniform(new Vector4());
export type U1 = ReturnType<typeof _u1>;
export type U2 = ReturnType<typeof _u2>;
export type U3 = ReturnType<typeof _u3>;
export type U4 = ReturnType<typeof _u4>;

/** Pictures that more than one layer looks at. */
const SHARED = { place: 'city-place', sun: 'air-sun', left: 'air-left', right: 'air-right' } as const;
export type SharedName = keyof typeof SHARED;

export interface Air {
  p: AirParams;
  /** Whether a layer still holds the state. */
  users: number;
  readonly u: {
    readonly color: Readonly<Record<DayColor, U3>>;
    readonly amount: Readonly<Record<DayAmount, U1>>;
    /** Towards the sun's face in the smoke, and how much of it there is. */
    readonly sun: U3;
    readonly face: U1;
    /** How much of each picture of sunlight is there: on the city the high and the low sun, on the clouds the sun over them and under them. */
    readonly shares: U4;
    /** The bombs' light from three heights on the left, then on the right. */
    readonly bombs: ReturnType<typeof uniformArray>;
    /** All their light on either side, and the way to where it burns. */
    readonly blaze: ReturnType<typeof uniformArray>;
    readonly toward: ReturnType<typeof uniformArray>;
    /** Lightning: in which of the three places of the clouds, and what it throws on everything. */
    readonly bolts: U3;
    readonly flash: U3;
    /** Blasts on their way: metres from the viewer, how strong, seconds since they came by, on which side they began (-1, 1). */
    readonly fronts: ReturnType<typeof uniformArray>;
    /** How high the fires burn on the left and on the right, and only what a landing has added. */
    readonly fires: U2;
    readonly stir: U2;
    /** Seconds (slower for who wants less movement), seconds of wind, and a gust from a blast that came by (0..1). */
    readonly time: U1;
    readonly blown: U1;
    readonly gust: U1;
    readonly rain: U1;
  };
  readonly bombValues: Vector4[];
  readonly blazeValues: Vector4[];
  readonly towardValues: Vector4[];
  readonly frontValues: Vector4[];
  readonly bombs: Bombs;
  readonly lightning: Lightning;
  /** How bright the lightning is that runs now. */
  boltNow: number;
  /** What every cloud of a bomb reads; the layer that draws them. */
  readonly maps: Map<string, Promise<Texture>>;
}

const airs = new WeakMap<GroundField, Air>();

function build(): Air {
  const palette = new Palette();
  const empty = (n: number): Vector4[] => Array.from({ length: n }, () => new Vector4());
  const [bombValues, blazeValues, towardValues, frontValues] = [empty(6), empty(2), empty(2), empty(FRONTS)];
  for (const w of frontValues) w.set(1e5, 0, 0, 0);
  const lot = seeded(4107);
  return {
    p: airSchema.parse({}),
    users: 0,
    u: {
      color: Object.fromEntries((Object.keys(palette.now) as DayColor[]).map((k) => [k, uniform(new Vector3(...palette.now[k]))])) as unknown as Record<DayColor, U3>,
      amount: Object.fromEntries((Object.keys(palette.amount) as DayAmount[]).map((k) => [k, uniform(palette.amount[k])])) as unknown as Record<DayAmount, U1>,
      sun: uniform(new Vector3(0, 0, -1)),
      face: uniform(0),
      shares: uniform(new Vector4()),
      bombs: uniformArray(bombValues, 'vec4'),
      blaze: uniformArray(blazeValues, 'vec4'),
      toward: uniformArray(towardValues, 'vec4'),
      bolts: uniform(new Vector3()),
      flash: uniform(new Vector3()),
      fronts: uniformArray(frontValues, 'vec4'),
      fires: uniform(new Vector2(1, 1)),
      stir: uniform(new Vector2()),
      time: uniform(0),
      blown: uniform(0),
      gust: uniform(0),
      rain: uniform(0),
    },
    bombValues,
    blazeValues,
    towardValues,
    frontValues,
    bombs: new Bombs(lot),
    lightning: new Lightning(lot),
    boltNow: 0,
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

/** A picture that layers share: how far away everything is, and the light that hangs in the air. */
export function sharedMap(ctx: EnvironmentContext, air: Air, name: SharedName): Promise<Texture> {
  let map = air.maps.get(name);
  if (!map) air.maps.set(name, (map = picture(ctx, SHARED[name], { plain: name === 'place' })));
  return map;
}
/** The three pictures of light in the air. */
export interface Misty {
  readonly sun: Texture;
  readonly left: Texture;
  readonly right: Texture;
}
export async function mistyOf(ctx: EnvironmentContext, air: Air): Promise<Misty> {
  const [sun, left, right] = await Promise.all([sharedMap(ctx, air, 'sun'), sharedMap(ctx, air, 'left'), sharedMap(ctx, air, 'right')]);
  return { sun, left, right };
}

/** How a fire answers a landing beside it: it leaps up and settles again. */
class Stir {
  value = 0;
  private want = 0;
  push(much: number): void {
    this.want = Math.min(1.4, this.want + much);
  }
  update(dt: number): number {
    this.value += (this.want - this.value) * (1 - Math.exp(-dt / 0.09));
    this.want *= Math.exp(-dt / 0.75);
    return this.value;
  }
}

/** The first layer: the day, the bombs, lightning, the blast, wind and rain, and what they sound like. */
export const airLayer: ComponentFactory<AirParams> = {
  type: 'skylineAir',
  version: 1,
  description: 'The day of the ruined city: smoke, a red sun, black rain and night, with the bombs beyond the skyline, their blast and the lightning; shared by every layer of Broken Skyline. Comes first.',
  schema: airSchema,
  create(ctx, p) {
    const air = airOf(ctx);
    air.p = p;
    const { u, bombs, lightning } = air;
    const palette = new Palette();
    const clock = new DoomClock();
    const calm = ctx.quality.reducedMotion;
    const slow = calm ? 0.4 : 1;
    /** Music and living layers turn these. */
    const own = { fires: floatUniform(1), wind: floatUniform(1), glow: floatUniform(1), storm: floatUniform(1), rain: floatUniform(1) };
    const stirs = [new Stir(), new Stir()] as const;
    /** Bombs whose blast has not come by yet, and blasts that run through the city. */
    const coming: { burst: Burst; born: number; strength: number }[] = [];
    let [now, last, gust, tag] = [0, MENU, 0, 0];
    const sums = Array.from({ length: 9 }, () => 0);
    const places: [number, number, number] = [0, 0, 0];
    const events = (): number => Math.min(1, Math.max(0, ctx.uniforms.worldEvents.value));
    const gentle = (): boolean => calm || ctx.uniforms.flashLimit.value < 0.5;

    /** One has gone off: its blast is on the way, and its thunder comes with it. */
    const begun = (burst: Burst): void => {
      const great = burst.kind === 'great';
      const strength = great ? 1 : 0.22 + 0.4 * burst.strength;
      if (coming.length >= FRONTS) coming.shift();
      coming.push({ burst, born: now, strength });
      const [x, y, zAt] = direction(burst.side, 3);
      ctx.sounds.storm?.({ kind: 'thunder', x: EYE[0] + x * 700, y: EYE[1] + y * 700, z: EYE[2] + zAt * 700, distance: great ? 900 : 2600, energy: great ? 1 : 0.42 + 0.3 * burst.strength, delay: Math.max(0.2, arrivalOf(burst) - 0.25), seed: 900 + tag, strokes: [0, 0.34, 0.8], channel: 'ground', tag: 70_000 + tag++ });
    };
    const strike = (energy: number): void => {
      const s = lightning.strike(energy, gentle());
      heard(s.place, energy, s.ground);
    };
    const heard = (place: 0 | 1 | 2, energy: number, ground: boolean): void => {
      const { side, far } = PLACES[place];
      const [x, y, zAt] = direction(side, 16);
      ctx.sounds.storm?.({ kind: 'thunder', x: EYE[0] + x * 400, y: EYE[1] + y * 400, z: EYE[2] + zAt * 400, distance: far * 1000, energy: 0.35 + 0.5 * energy, delay: far * 0.9, seed: 300 + tag, channel: ground ? 'ground' : 'cloud', tag: 80_000 + tag++ });
    };

    const show = (moment: number): void => {
      palette.set(moment);
      const { now: c, amount: a } = palette;
      const lights = [[1, 1, 1], [1, 1, 1]] as [number[], number[]];
      for (const right of [0, 1] as const) {
        bombs.light(right === 1, gentle(), sums);
        const total = lights[right];
        total.fill(0);
        let [high, all] = [0, 0];
        for (let h = 0; h < 3; h++) {
          const v = [0, 1, 2].map((k) => sums[h * 3 + k]! * p.bombs.light * own.glow.value) as [number, number, number];
          air.bombValues[right * 3 + h]!.set(...v, 0);
          for (let k = 0; k < 3; k++) total[k] = total[k]! + v[k]!;
          high += BOMBS.heights[h]!.up * v[0];
          all += v[0];
        }
        air.blazeValues[right]!.set(total[0]!, total[1]!, total[2]!, 0);
        const side = right ? BOMBS.right.side : BOMBS.left.side;
        air.towardValues[right]!.set(...direction(side, all > 1e-4 ? high / all : 3), 0);
      }
      const bolt = lightning.light(gentle(), places) * p.bolts.light * (gentle() ? 0.6 : 1);
      air.boltNow = bolt;
      u.bolts.value.set(...places).multiplyScalar(p.bolts.light * (gentle() ? 0.6 : 1));
      u.flash.value.set(0.84, 0.95, 1.08).multiplyScalar(bolt);
      // What the clouds and the dust send back of every bomb and every lightning.
      for (const n of Object.keys(c) as DayColor[]) u.color[n].value.set(...c[n]);
      for (let k = 0; k < 3; k++) {
        const fire = lights[0][k]! + lights[1][k]!;
        const white = [0.84, 0.95, 1.08][k]! * bolt;
        const add = (n: DayColor, by: number, flash: number): void => void u.color[n].value.setComponent(k, u.color[n].value.getComponent(k) + by * fire + flash * white);
        add('sky', 0.012, 0.11);
        add('horizon', 0.0065, 0.026);
        add('zenith', 0.002, 0.024);
        add('above', 0.001, 0.012);
        add('below', 0.009, 0.006);
      }
      for (const n of Object.keys(a) as DayAmount[]) u.amount[n].value = a[n];
      u.amount.storm.value = clamp01(a.storm * own.storm.value);
      u.rain.value = a.rain * own.rain.value * Math.min(1, ctx.uniforms.weatherIntensity.value);
      const high = clamp01((a.up - SUNS[1].up) / (SUNS[0].up - SUNS[1].up));
      u.sun.value.set(...direction(lerp(SUNS[1].side, SUNS[0].side, high) + (a.up < SUNS[1].up ? 0.35 * (SUNS[1].up - a.up) : 0), a.up));
      u.face.value = ease(-1.6, 0.4, a.up);
      u.shares.value.set(...sunShares(a.up), ...duskShares(a.up));
      for (const [k, s] of stirs.entries()) {
        u.stir.value.setComponent(k, s.value);
        u.fires.value.setComponent(k, a.fires * own.fires.value * (1 + 0.85 * s.value));
      }
      for (let k = 0; k < FRONTS; k++) {
        const front = coming[k];
        if (!front) air.frontValues[k]!.set(1e5, 0, 0, 0);
        else {
          const age = now - front.born;
          air.frontValues[k]!.set(frontOf({ age, far: front.burst.far }), front.strength * events(), age - arrivalOf(front.burst), front.burst.right ? 1 : -1);
        }
      }
    };
    bombs.settle();
    clock.update(0, { progress: 0 });
    show(clock.moment);
    return {
      object: new Group(),
      reactive: { fires: own.fires, wind: own.wind, glow: own.glow, storm: own.storm, rain: own.rain },
      update(frame) {
        const dt = Math.min(0.1, Math.max(0, frame.dt));
        now += dt;
        const moment = clock.update(dt, frame.game);
        palette.set(moment);
        const a = palette.amount;
        const pace = p.bombs.often * events();
        if (clock.begins) {
          bombs.begin();
          coming.length = 0;
        } else if (Math.abs(moment - last) > 30) {
          // Somebody looks at another part of the day: what would have gone off until then has.
          bombs.settle();
          for (let k = 0; k < 26; k++) bombs.update(1, a.rain, pace);
          coming.length = 0;
        }
        last = moment;
        const burst = bombs.update(dt, a.rain, pace);
        if (burst) begun(burst);
        const bolt = lightning.update(dt, a.bolts * p.bolts.often * own.storm.value * Math.min(1, ctx.uniforms.weatherIntensity.value), gentle());
        if (bolt) heard(bolt.place, bolt.energy, bolt.ground);
        for (const [k, front] of coming.entries()) {
          const age = now - front.born;
          const due = arrivalOf(front.burst);
          if (age >= due && age - dt < due) {
            gust = Math.max(gust, front.strength * events());
            ctx.shakeWorld?.(p.bombs.shake * front.strength * events(), front.strength > 0.8 ? 3 : 1.6);
            stirs[0].push(0.5 * front.strength);
            stirs[1].push(0.5 * front.strength);
          }
          if (age > due + 20) coming.splice(k, 1);
        }
        gust *= Math.exp(-dt / 1.5);
        for (const s of stirs) s.update(dt);
        show(moment);
        u.time.value += dt * slow;
        u.gust.value = gust * (calm ? 0.35 : 1);
        u.blown.value += dt * slow * ((a.wind * own.wind.value * (0.86 + 0.14 * Math.sin(now * 0.31) + 0.1 * Math.sin(now * 0.83 + 2))) + 2.4 * u.gust.value);
        if (frame.presence > 0.02) {
          const wind = clamp01(a.wind * own.wind.value * 0.8 + 0.4 * gust);
          ctx.sounds.weather?.({ rain: u.rain.value * frame.presence, wind: wind * frame.presence, gust: clamp01(0.25 * a.wind + gust) * frame.presence, surfaces: { water: 0.35, rock: 0.85, wood: 0.1, foliage: 0 } });
        }
      },
      onGameEvent(event: StageGameEvent) {
        const on = (column: number | undefined, much: number): void => {
          const side = column === undefined ? 0 : Math.max(-1, Math.min(1, (column - 5) / 5));
          stirs[0].push(much * (0.5 - 0.5 * side));
          stirs[1].push(much * (0.5 + 0.5 * side));
        };
        if (event.kind === 'lock') on(event.column, p.stir.soft);
        else if (event.kind === 'hardDrop') on(event.column, p.stir.soft + (p.stir.hard - p.stir.soft) * Math.min(1, event.rows / 14));
        else if (event.kind === 'levelUp') {
          if (events() > 0.3 && palette.amount.storm > 0.6) strike(0.9);
        } else if (event.kind === 'clear' && events() > 0.05) {
          // One to three lines: a smaller one beyond the skyline; four, or everything gone: the great one.
          const great = event.lines >= 4 || event.perfectClear;
          begun(bombs.setOff(great ? 'great' : 'other', clamp01(0.22 * event.lines + 0.1 * Math.max(0, event.combo))));
        }
      },
      onCall(call) {
        if (call.action !== 'burst' || events() < 0.05) return;
        if (call.params.what === 'lightning') {
          if (palette.amount.storm > 0.5) strike(Number(call.params.strength ?? 0.8));
        } else begun(bombs.setOff(call.params.what === 'great' ? 'great' : 'other', Number(call.params.strength ?? 0.5)));
      },
      dispose() {
        releaseAir(ctx, air);
      },
    };
  },
};
