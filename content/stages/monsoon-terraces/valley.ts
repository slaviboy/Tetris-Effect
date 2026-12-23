import { Vector2, Vector4, type Node } from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';
import { environmentUniforms, frameUniforms, type EnvFrame, type EnvironmentContext, type GroundField, type StageGameEvent } from '@prismfall/sdk';
import { DROPS, SPILLS, directorSchema, MonsoonDirector, type Place } from './director';
import type { SkyParams } from './light';
import type { RingRules } from './rings';
import type { Terraces } from './terraces';

/**
 * What the layers of this world share within one built environment: the land, the sky's description,
 * the director and the numbers it hands to the shaders. The layers are written in the manifest in
 * the order sky, weather, land, and then whatever stands on them: the land's water and banks take
 * the times of drops and spills from the director while they are built (stage.test.ts).
 */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export type V4 = Node<'vec4'>;
/** TSL's own types are narrower than what its functions give back; this says what a node is. */
export const as = <T>(n: unknown): T => n as T;

const _u = () => uniform(0);
export type Num = ReturnType<typeof _u>;

/**
 * The hour in the valley, 0 the night a run begins in .. 1 the day: the light the run has earned,
 * without the lift every clear gives the night for a second. With it, a QUAD at night let a moment
 * of violet dawn into half of the sky.
 */
export const hourNow = uniform(1);

/** Lanterns that walk at once (also the length of the shaders' array). */
export const LAMPS = 12;

export interface Valley {
  land: Terraces | null;
  look: SkyParams | null;
  /** How single drops fall on the water, as the mirrors draw them. */
  rings: RingRules | null;
  director: MonsoonDirector;
  /** Open waters near the viewer on the left and on the right hill. */
  places: [Place[], Place[]];
  readonly u: {
    /** How far the clouds stand open, and how much of the daylight the QUAD's cloud leaves. */
    readonly open: Num;
    readonly hush: Num;
    /** How much of the valley the lanterns of a QUAD light. */
    readonly glow: Num;
    /** Where the clouds have drifted to. */
    readonly drift: ReturnType<typeof uniform<'vec2'>>;
    /** Rain that falls now, wind, share of the fields planted, steam (all about 0..1). */
    readonly rain: Num;
    readonly wind: Num;
    readonly planted: Num;
    readonly steam: Num;
    /** The gust that crosses the valley: start, side, strength. */
    readonly gust: ReturnType<typeof uniform<'vec4'>>;
    /** Landings: place and moment (xyz, start), and strength (x) and room to the banks (y). */
    readonly drops: ReturnType<typeof uniformArray>;
    readonly dropForce: ReturnType<typeof uniformArray>;
    /** Spills: start, lowest rank, strength. */
    readonly spills: ReturnType<typeof uniformArray>;
    /** Walking lanterns: place and light. */
    readonly lamps: ReturnType<typeof uniformArray>;
    /** The QUAD's lanterns: start, end, last lift, share. The few of a vigil: start, end, share. */
    readonly feast: ReturnType<typeof uniform<'vec4'>>;
    readonly vigil: ReturnType<typeof uniform<'vec4'>>;
  };
  readonly dropValues: Vector4[];
  readonly forceValues: Vector4[];
  readonly spillValues: Vector4[];
  readonly lampValues: Vector4[];
}

const store = new WeakMap<GroundField, Valley>();
const four = (n: number, y = -1000, w = 0): Vector4[] => Array.from({ length: n }, () => new Vector4(0, y, 0, w));

/** The valley of this environment (each build has its own ground field, so each has its own). */
export function valley(ctx: EnvironmentContext): Valley {
  let v = store.get(ctx.ground);
  if (v) return v;
  const dropValues = four(DROPS, -1000, -1000);
  const forceValues = four(DROPS, 0);
  const spillValues = Array.from({ length: SPILLS }, () => new Vector4(-1000, 1, 0, 0));
  const lampValues = four(LAMPS);
  v = {
    land: null,
    look: null,
    rings: null,
    director: new MonsoonDirector(directorSchema.parse({})),
    places: [[], []],
    u: {
      open: uniform(0.4),
      hush: uniform(0),
      glow: uniform(0),
      drift: uniform(new Vector2()),
      rain: uniform(1),
      wind: uniform(0.35),
      planted: uniform(0.4),
      steam: uniform(0),
      gust: uniform(new Vector4(-1000, 1, 0, 0)),
      drops: uniformArray(dropValues, 'vec4'),
      dropForce: uniformArray(forceValues, 'vec4'),
      spills: uniformArray(spillValues, 'vec4'),
      lamps: uniformArray(lampValues, 'vec4'),
      feast: uniform(new Vector4(-1000, -1000, -1000, 0)),
      vigil: uniform(new Vector4(-1000, -1000, 0, 0)),
    },
    dropValues,
    forceValues,
    spillValues,
    lampValues,
  };
  store.set(ctx.ground, v);
  return v;
}

/** The land and the sky's description, for the layers that stand on them. */
export function landOf(v: Valley, layer: string): { land: Terraces; look: SkyParams; rings: RingRules } {
  if (!v.land || !v.look || !v.rings) throw new Error(`${layer} needs the layers monsoonSky and monsoonLand before it in the manifest`);
  return { land: v.land, look: v.look, rings: v.rings };
}

/** The daylight of a frame (a run brings it up; the menus show all of it). */
export const daylightOf = (frame: EnvFrame): number => frame.game.daylight ?? environmentUniforms.daylight.value;

/** One step of the director, and its numbers into the shaders. `mood` is what the living profile adds (rain, wind, open). */
export function stepValley(v: Valley, frame: EnvFrame, mood: { rain: number; wind: number; open: number }): void {
  const d = v.director;
  const day = daylightOf(frame);
  hourNow.value = day;
  d.update({ time: frame.time, dt: frame.dt, progress: frame.game.progress, daylight: day, heat: frame.game.heat, danger: frame.game.danger, intensity: frame.music.intensity, motion: frame.music.motion });
  v.u.rain.value = Math.min(1.5, Math.max(0, d.falling * mood.rain));
  v.u.wind.value = Math.max(0, d.wind * mood.wind);
  v.u.planted.value = d.planted;
  v.u.steam.value = d.steam;
  v.u.hush.value = d.hush;
  v.u.glow.value = d.glow;
  if (v.look) {
    const c = v.look.clouds;
    // The deck breathes a little on its own, slower than anyone watches.
    const slow = 0.05 * Math.sin(frame.time * 0.083) + 0.03 * Math.sin(frame.time * 0.031 + 2);
    v.u.open.value = Math.min(1, Math.max(0, (c.open[0] + (c.open[1] - c.open[0]) * day + slow) * mood.open));
    v.u.drift.value.x += c.drift[0] * frame.dt * (0.6 + d.wind);
    v.u.drift.value.y += c.drift[1] * frame.dt * (0.6 + d.wind);
  }
  d.drops.forEach((o, i) => {
    v.dropValues[i]?.set(o.x, o.y, o.z, o.start);
    v.forceValues[i]?.set(o.strength, o.room, 0, 0);
  });
  d.spills.forEach((o, i) => v.spillValues[i]?.set(o.start, o.to, o.strength, 0));
  v.u.feast.value.set(d.feast.start, d.feast.end, d.feast.lift, d.feast.strength);
  v.u.vigil.value.set(d.vigil.start, d.vigil.end, d.vigil.share, 0);
  v.u.gust.value.set(d.gust.start, d.gust.side, d.gust.strength, 0);
}

/** The player's moves, for the director. `time` is the frame clock's. */
export function tellValley(v: Valley, e: StageGameEvent, time: number): void {
  if (e.kind === 'lock') v.director.land(time, e.column, false, v.places);
  else if (e.kind === 'hardDrop') v.director.land(time, e.column, true, v.places);
  else if (e.kind === 'clear') v.director.clear(time, e.lines, e.perfectClear, frameUniforms.worldEvents.value);
}
