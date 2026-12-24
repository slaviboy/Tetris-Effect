import { Vector3, Vector4 } from 'three/webgpu';
import { clamp, exp, float, int, length, log, max, min, mix, mx_noise_float, pow, smoothstep, sqrt, step, uniform, uniformArray, vec2, vec3 } from 'three/tsl';
import { DAYLIGHT, environmentUniforms, frameUniforms, z, type EnvFrame, type EnvironmentContext, type GroundField } from '@prismfall/sdk';
import { DayPalette, PALETTE, zKey } from './light';
import { HaloDirector, comfortOf } from './director';
import { IceField, WIND_TURN } from './iceField';
import { PASSING, STRIKE, calmOf, restOf } from './motion';
import { swellNode } from './motionNodes';
import { ARCS, CALM, DEG, czaAltitude, czaReach, direction, iceIndex, makeLens, PRIMARIES, smooth, sundogAzimuth, type Lens } from './optics';
import { altitudeNode, azimuthFromNode, cast, displayNode, offAxisNode, opennessNode, unbendNode, type DisplayNodes, type F, type V3, type V4 } from './opticsNodes';

/**
 * What every layer of Sundog Coast shares within one built world: the light and its altitude, the
 * colours of the hour, the arcs of the display and how far they have unfolded, and the ice field.
 * The sky layer brings the settings; whichever layer updates first moves it on, once a frame. The
 * shader functions below are the ones sky, water and snow have in common, so that the display in the
 * air, its image in the leads and its light on the snow are always the same display.
 */

/** Settings of the light and the display (parameters of the `sundogSky` layer). */
export const zWorld = z.object({
  /** Altitude (degrees) of the moon at the start of a run and of the sun by day. Both stand straight ahead, behind the board. */
  light: z.object({ moon: z.number().min(1).max(12).default(3.2), sun: z.number().min(1).max(12).default(4.6) }).prefault({}),
  /** How far from the light the 46 degree halo is shown (46: true to scale, and outside the picture). */
  outerRing: z.number().min(27).max(46).default(33.5),
  /** The quiet middle of the view: degrees from its axis (`inner`, `outer`) and azimuths of the board's strip (`side`, `sideOuter`); `dim` is what the sky and the ice behind the board keep of their light, `tint` the colour they keep it in (dusk, or the rose of the horizon would go brown). */
  calm: z
    .object({
      inner: z.number().default(CALM.inner),
      outer: z.number().default(CALM.outer),
      side: z.number().default(CALM.side),
      sideOuter: z.number().default(CALM.sideOuter),
      dim: z.number().min(0).max(1).default(0.38),
      tint: z.tuple([z.number().min(0), z.number().min(0), z.number().min(0)]).default([0.78, 0.96, 1.45]),
    })
    .prefault({}),
  /** Colours of the hours, from moonlight (0) to day (1). */
  palette: z.array(zKey).min(1).default([...PALETTE]),
  /** Run progress at which an arc arrives for good. */
  arrivals: z
    .object({ circle: z.number().min(0).max(1).default(0.2), cza: z.number().min(0).max(1).default(0.4), lateral: z.number().min(0).max(1).default(0.6), halo46: z.number().min(0).max(1).default(0.8) })
    .prefault({}),
  /** The display a QUAD unfolds: seconds it stands complete, speed of the unfolding (1: about ten seconds), light it adds. */
  setPiece: z.object({ hold: z.number().min(0).default(5), tempo: z.number().positive().default(1), strength: z.number().min(0).default(1.7) }).prefault({}),
  /** Clouds of crystals drifting through the display: how much they dim and brighten it, and how fast they pass. */
  veil: z.object({ depth: z.number().min(0).max(1).default(0.62), speed: z.number().min(0).default(1) }).prefault({}),
  /** Light of the display that is not resolved into glints: how much of it there is (0: only the crystals draw it), and how blurred its edges are (1: as sharp as the arcs, a painted line). */
  soft: z.object({ light: z.number().min(0).default(0.3), blur: z.number().min(1).max(6).default(2.8) }).prefault({}),
  /** The wind comes out of the light and parts around the player: how far (degrees) it has turned outward on either side. Snow is carved along it and drifts along it. */
  wind: z.object({ spread: z.number().min(0).max(80).default(11) }).prefault({}),
  /** The sky: degrees over which the horizon's colour and the middle colour reach up, and the light's glow in the haze, wide and near, with its softened disc. */
  sky: z
    .object({
      low: z.number().positive().default(10),
      high: z.number().positive().default(38),
      wide: z.number().min(0).default(0.2),
      near: z.number().min(0).default(0.16),
      disc: z.number().min(0).default(0.3),
    })
    .prefault({}),
});
export type WorldOptions = z.infer<typeof zWorld>;

const vec = () => uniform(new Vector3());
const num = (v = 0) => uniform(v);

export interface Sundog {
  readonly o: WorldOptions;
  readonly lens: Lens;
  readonly palette: DayPalette;
  readonly director: HaloDirector;
  /** Towards the light, as plain numbers. */
  readonly towards: [number, number, number];
  readonly u: {
    readonly dir: ReturnType<typeof vec>;
    readonly sun: { value: Vector4 };
    readonly dogs: ReturnType<typeof vec>;
    readonly zenithArc: ReturnType<typeof vec>;
    readonly light: ReturnType<typeof vec>;
    readonly zenith: ReturnType<typeof vec>;
    readonly upper: ReturnType<typeof vec>;
    readonly horizon: ReturnType<typeof vec>;
    readonly bank: ReturnType<typeof vec>;
    readonly shade: ReturnType<typeof vec>;
    readonly lit: ReturnType<typeof vec>;
    readonly water: ReturnType<typeof vec>;
    readonly smoke: ReturnType<typeof vec>;
    readonly glow: ReturnType<typeof num>;
    readonly stars: ReturnType<typeof num>;
    readonly aurora: ReturnType<typeof num>;
    /** Slow time of the drifting crystal clouds (s). */
    readonly drift: ReturnType<typeof num>;
    /** 1 while nobody plays: the middle of the picture need not be quiet. */
    readonly rest: ReturnType<typeof num>;
  };
  readonly nodes: DisplayNodes;
  readonly arcValues: Vector4[];
  /** The last landings: x and z on the ice under the piece, start (s), strength. */
  readonly strikes: { readonly values: readonly Vector4[]; readonly nodes: DisplayNodes['arcs']; next: number };
  /** The ice, once its layer (or the first layer that needs it) has made it. */
  field: IceField | null;
  users: number;
  lastTime: number;
  /** `restOf` in motion.ts, before it is eased. */
  rest: number;
}

const worlds = new WeakMap<GroundField, Sundog>();

/** The shared state of this built world (each build has its own ground); the first caller's settings count. */
export function sundog(ctx: EnvironmentContext, options?: WorldOptions): Sundog {
  let s = worlds.get(ctx.ground);
  if (!s) {
    const o = options ?? zWorld.parse({});
    const arcValues = ARCS.map(() => new Vector4());
    const sun = uniform(new Vector4());
    const u = { dir: vec(), sun, dogs: vec(), zenithArc: vec(), light: vec(), zenith: vec(), upper: vec(), horizon: vec(), bank: vec(), shade: vec(), lit: vec(), water: vec(), smoke: vec(), glow: num(1), stars: num(), aurora: num(), drift: num(), rest: num() };
    const strikes = Array.from({ length: STRIKES }, () => new Vector4(0, 0, -1000, 0));
    s = {
      o,
      lens: makeLens(o.outerRing),
      palette: new DayPalette(o.palette),
      director: new HaloDirector({ arrivals: o.arrivals, ...o.setPiece }),
      towards: [0, 0, -1],
      u,
      nodes: { dir: cast<V3>(u.dir), sun: cast<V4>(sun), dogs: cast<V3>(u.dogs), zenith: cast<V3>(u.zenithArc), arcs: uniformArray(arcValues, 'vec4') },
      arcValues,
      strikes: { values: strikes, nodes: uniformArray(strikes, 'vec4'), next: 0 },
      field: null,
      users: 0,
      lastTime: -1,
      rest: 0,
    };
    worlds.set(ctx.ground, s);
    settle(s, 1);
  }
  s.users++;
  return s;
}

export function release(ctx: EnvironmentContext, s: Sundog): void {
  s.users--;
  if (s.users <= 0) worlds.delete(ctx.ground);
}

/** The ice of this world: the ground layer's, or the default one for a layer used without it. */
export function iceOf(s: Sundog): IceField {
  s.field ??= new IceField({ spread: s.o.wind.spread });
  return s.field;
}

/** Puts the light where it stands at this daylight, with its colours and the arcs as they are. */
function settle(s: Sundog, daylight: number): void {
  const { u, o } = s;
  const day = daylight * daylight * (3 - 2 * daylight);
  const altitude = o.light.moon + (o.light.sun - o.light.moon) * day;
  direction(0, altitude, s.towards);
  u.dir.value.set(...s.towards);
  const p = s.palette.set(daylight);
  u.sun.value.set(altitude, czaReach(altitude, iceIndex(PRIMARIES[1])), p.amounts.colour, 0);
  u.dogs.value.set(sundogAzimuth(altitude, iceIndex(PRIMARIES[0])), sundogAzimuth(altitude, iceIndex(PRIMARIES[1])), sundogAzimuth(altitude, iceIndex(PRIMARIES[2])));
  u.zenithArc.value.set(czaAltitude(altitude, iceIndex(PRIMARIES[0])), czaAltitude(altitude, iceIndex(PRIMARIES[1])), czaAltitude(altitude, iceIndex(PRIMARIES[2])));
  const c = p.colours;
  const k = p.amounts.strength;
  u.light.value.set(c.light.r * k, c.light.g * k, c.light.b * k);
  u.zenith.value.set(c.zenith.r, c.zenith.g, c.zenith.b);
  u.upper.value.set(c.upper.r, c.upper.g, c.upper.b);
  u.horizon.value.set(c.horizon.r, c.horizon.g, c.horizon.b);
  u.bank.value.set(c.bank.r, c.bank.g, c.bank.b);
  u.shade.value.set(c.shade.r, c.shade.g, c.shade.b);
  u.lit.value.set(c.lit.r, c.lit.g, c.lit.b);
  u.water.value.set(c.water.r, c.water.g, c.water.b);
  u.smoke.value.set(c.smoke.r, c.smoke.g, c.smoke.b);
  u.glow.value = p.amounts.glow;
  u.stars.value = p.amounts.stars;
  u.aurora.value = p.amounts.aurora;
  for (let i = 0; i < ARCS.length; i++) {
    const a = s.director.arcs[ARCS[i]!];
    s.arcValues[i]!.set(a.steady, a.extra, a.unfold, 0);
  }
}

/** Moves the shared state on, once a frame, whichever layer asks first. */
export function tick(s: Sundog, ctx: EnvironmentContext, frame: EnvFrame): void {
  if (s.lastTime === frame.time) return;
  s.lastTime = frame.time;
  const dt = Math.min(0.1, Math.max(0, frame.dt));
  const daylight = frame.game.daylight ?? 1;
  s.director.update(dt, { progress: frame.game.progress, daylight });
  s.u.drift.value += dt * s.o.veil.speed * calmOf(ctx.quality.reducedMotion);
  s.rest = restOf(s.rest, dt, { daylight, progress: frame.game.progress, stackHeight: frame.game.stackHeight });
  s.u.rest.value = smooth(0, 1, s.rest);
  settle(s, daylight);
}

/** Landings whose light the ice remembers. */
const STRIKES = 6;
/** A piece has landed: its light starts from the place on the ice under it. Called by the ice alone. */
export function strike(s: Sundog, ctx: EnvironmentContext, column: number, strength: number): void {
  s.strikes.values[s.strikes.next]!.set(column - 5, 0, ctx.uniforms.time.value, strength);
  s.strikes.next = (s.strikes.next + 1) % STRIKES;
}

/** A clear unfolds its share of the display. Called by the display layer alone. */
export function unfold(s: Sundog, ctx: EnvironmentContext, lines: number): void {
  s.director.clear(lines, comfortOf(ctx.uniforms.worldEvents.value, ctx.uniforms.flashLimit.value));
}

// ------------------------------------------------------------------------------------- shared shader functions

/** The host keeps 72 % of additive light at night; the palette already is the night, so this gives it back. */
export function nightUndone(): F {
  return cast<F>(float(1).div(mix(float(DAYLIGHT.lightShare), float(1), environmentUniforms.daylight)));
}

/** Clouds of crystals on the wind: how strongly the display shows in a direction just now (around 1). */
export function veilNode(v: V3, s: Sundog): F {
  const t = s.u.drift;
  const depth = s.o.veil.depth;
  // Three sizes of cloud: a whole side of the sky in half a minute, a stretch of an arc in ten seconds, a flicker of it in three.
  const big = mx_noise_float(vec3(v.x.mul(2.3).add(t.mul(0.03)), v.y.mul(4).sub(t.mul(0.008)), v.z.mul(2.3)));
  const mid = mx_noise_float(vec3(v.x.mul(7).add(t.mul(0.11)), v.y.mul(12).add(t.mul(0.05)), v.z.mul(7).sub(t.mul(0.03))));
  const small = mx_noise_float(vec3(v.x.mul(19).add(t.mul(0.34)), v.y.mul(30).add(t.mul(0.16)), v.z.mul(19)));
  return cast<F>(max(big.mul(1.1).add(mid.mul(0.9)).add(small.mul(0.45)).mul(depth).add(1), 0.05));
}

/** The display's own light in a shown direction, without its glints. */
export function softNode(v: V3, s: Sundog): V3 {
  return cast<V3>(displayNode(unbendNode(v, s.nodes.dir, s.lens), s.nodes, s.o.soft.blur).mul(cast<V3>(s.u.light)).mul(opennessNode(v, s.o.calm)));
}

/** Which way the air moves at a place: towards the viewer, and `outward` degrees away from the middle on either side (`windAt` in iceField.ts). */
export function windNode(x: F, outward: number): V3 {
  const aside = clamp(x.div(WIND_TURN), -1, 1).mul(Math.sin(outward * DEG));
  return cast<V3>(vec3(aside, 0, sqrt(max(float(1).sub(aside.mul(aside)), 0))));
}

/** What the sky and the ice keep of their light in a direction: dusk behind the board, all of it in the open and while nobody plays. */
export function quietNode(v: V3, s: Sundog): V3 {
  const { dim, tint, outer } = s.o.calm;
  return cast<V3>(mix(vec3(dim * tint[0], dim * tint[1], dim * tint[2]), vec3(1, 1, 1), max(smoothstep(8, outer + 4, offAxisNode(v)), s.u.rest)));
}

/** `passingLight` in motion.ts, summed over the clears whose fronts are under way; as much of it as the player's settings leave. */
export function frontLight(at: V3, time: F): F {
  const shape = frameUniforms.waveShape;
  const way = cast<F>(log(max(length(at.sub(frameUniforms.waveOrigin)), shape.x).div(shape.x)).mul(shape.y));
  let sum = cast<F>(float(0));
  for (const slot of [frameUniforms.wave0, frameUniforms.wave1, frameUniforms.wave2, frameUniforms.wave3]) {
    const band = swellNode(cast<F>(time.sub(slot.x).sub(way.div(shape.z))), PASSING.lead, PASSING.after);
    const reaches = float(1).sub(smoothstep(slot.z.mul(0.7), slot.z.mul(1.1).add(1e-4), way));
    sum = cast<F>(sum.add(band.mul(pow(max(slot.y, 1e-6), PASSING.lift)).mul(reaches).mul(step(1e-3, slot.y))));
  }
  return cast<F>(min(sum, 1.4).mul(frameUniforms.waveLight));
}

/** `strikeLight` in motion.ts, summed over the last landings. */
export function strikeNode(s: Sundog, at: V3, time: F): F {
  let sum = cast<F>(float(0));
  for (let i = 0; i < STRIKES; i++) {
    const slot = cast<V4>(s.strikes.nodes.element(int(i)));
    const far = length(at.xz.sub(vec2(slot.x, slot.y)));
    sum = cast<F>(sum.add(swellNode(cast<F>(time.sub(slot.z).sub(far.div(STRIKE.speed))), STRIKE.lead, STRIKE.after).mul(exp(far.div(-STRIKE.reach))).mul(slot.w)));
  }
  return cast<F>(min(sum, 1).mul(frameUniforms.waveLight));
}

/** The sky without its display, stars and frost smoke: the hour's colours and the light in the haze. */
export function skyNode(v: V3, s: Sundog): V3 {
  const { sky } = s.o;
  const { u } = s;
  const e = max(altitudeNode(v), 0);
  const az = azimuthFromNode(v, s.nodes.dir);
  let c = mix(cast<V3>(u.horizon), cast<V3>(u.upper), smoothstep(0, sky.low, e));
  c = mix(c, cast<V3>(u.zenith), smoothstep(sky.low * 0.5, sky.high, e));
  // The haze spreads the light along the horizon more than up from it.
  const up = e.sub(s.nodes.sun.x);
  const flat = sqrt(az.mul(az).mul(0.2).add(up.mul(up)));
  const round = sqrt(az.mul(az).add(up.mul(up)));
  const glow = exp(flat.div(-11)).mul(sky.wide).add(exp(round.div(-4.5)).mul(sky.near)).add(exp(round.mul(round).div(-2.4)).mul(sky.disc));
  c = c.add(cast<V3>(u.light).mul(glow.mul(u.glow)));
  return cast<V3>(c.mul(quietNode(v, s)));
}
