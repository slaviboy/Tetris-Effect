import { Vector2, Vector3, type Node } from 'three/webgpu';
import { abs, atan, dot, exp, float, length, max, mix, smoothstep, sqrt, uniform, vec3 } from 'three/tsl';
import { bakedNoise, levelCloud, loadRelief, overTheLand, throughHaze, towards, type EnvFrame, type EnvironmentContext, type GroundField, type HourColors, type Relief } from '@prismfall/sdk';
import { LASTS, flightOf, type Flight } from './flight';
import { LAMPS, LIT, MOON, OVERCAST, SNOWFALL, STAR, SUN_UP, along, hours, type HourName } from './hours';
import { groundAt, smooth } from './land';
import { EYE, FACTS, FLOOR, FLOOR_HIGH, PARKED, TREE, fromCottage, turnedOut } from './place';

/**
 * What all layers of Christmas Eve share: the hour and its light, the snow in the air, every lamp and
 * what it lights, the wind, and where the sleigh is. Whichever layer updates first in a frame moves it
 * on.
 */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export const f = (n: unknown): F => n as F;
export const v2 = (n: unknown): V2 => n as V2;
export const v3 = (n: unknown): V3 => n as V3;

const _u1 = (v = 0) => uniform(v);
type U1 = ReturnType<typeof _u1>;
const _u3 = (x = 0, y = 0, z = 0) => uniform(new Vector3(x, y, z));

/** A light among the houses: where it is, how strong (1: a few lamps), as far as how many metres it reaches, and which way it shines (left out: all round). */
interface Lamp {
  readonly at: readonly [number, number, number] | null;
  readonly power: number;
  readonly reach: number;
  readonly toward?: readonly [number, number, number];
  /** Which of the lamps' own uniforms it follows. */
  readonly of: 'treeLow' | 'treeMid' | 'treeTop' | 'windows' | 'sleigh';
  /** Whether its glow is seen in the falling snow. */
  readonly glows?: number;
}

const TREE_FOOT = groundAt(TREE);
const treeLamp = (up: number): readonly [number, number, number] => [TREE.x, TREE_FOOT + up, TREE.z];
const [yard, gable] = [turnedOut(0, 1), turnedOut(1, 0)];

export const LIGHTS: readonly Lamp[] = [
  { at: treeLamp(2.6), power: 2.5, reach: 5.2, of: 'treeLow', glows: 1 },
  { at: treeLamp(7.8), power: 1.7, reach: 5.6, of: 'treeMid', glows: 0.9 },
  { at: treeLamp(13.5), power: 0.9, reach: 5, of: 'treeTop', glows: 0.7 },
  // The two windows of the porch, the two over the shed, and those in the gable.
  { at: fromCottage(0.1, 4.6, 8.1), power: 2.3, reach: 4.6, toward: [yard.x, -0.25, yard.z], of: 'windows', glows: 1 },
  { at: fromCottage(6.7, 4.9, 5.6), power: 1.1, reach: 2.6, toward: [yard.x, -0.1, yard.z], of: 'windows' },
  { at: fromCottage(11.5, 4.7, 0.8), power: 1.9, reach: 4.2, toward: [gable.x, -0.2, gable.z], of: 'windows', glows: 0.8 },
  // The lanterns of the sleigh, wherever it is.
  { at: null, power: 1.5, reach: 3.2, of: 'sleigh', glows: 0.8 },
];

export interface Eve {
  users: number;
  readonly time: U1;
  /** 0 night .. 1 day. */
  readonly day: U1;
  readonly sunUp: U1;
  readonly light: HourColors<HourName>;
  /** How hard it snows and how much of the sky is hidden, 0..1. */
  readonly snowing: U1;
  readonly overcast: U1;
  /** What a metre of the falling snow takes away. */
  readonly veil: U1;
  /** Metres the wind has carried the clouds. */
  readonly wind: V2 & { value: Vector2 };
  /** A gust after a clear: how strong, 0..1. */
  readonly gust: U1;
  /** How far up the tree its lamps burn (0..1), and how much of the star. */
  readonly lit: U1;
  readonly star: U1;
  /** Every lamp's strength; the music leads it. */
  readonly lamps: Record<Lamp['of'], U1>;
  lampGain: number;
  /** A light that runs up the tree from where a block has landed: how far it has come (0..1.4) and how strong it is. */
  readonly run: U1;
  readonly runAt: U1;
  runAge: number;
  runPower: number;
  /** Gold in the lamps after a clear. */
  readonly cheer: U1;
  cheerLeft: number;
  /** The team on the snow: the middle of the sleigh, the way it looks (a unit in x and z), and how near it is to the snow (1 on it, 0 in the air). */
  readonly teamAt: ReturnType<typeof _u3>;
  readonly teamWay: ReturnType<typeof _u3>;
  readonly teamDown: U1;
  /** Where the sleigh's lanterns are, and the seconds since it set out (LASTS and more: it stands before the cottage). */
  readonly sleighAt: ReturnType<typeof _u3>;
  readonly flight: Flight;
  readonly flown: U1;
  flightAge: number;
  gustLeft: number;
  readonly relief: Promise<Relief>;
  lastTime: number;
  lastDay: number;
  readonly reduced: boolean;
}

const eves = new WeakMap<GroundField, Eve>();

export function eveOf(ctx: EnvironmentContext): Eve {
  const known = eves.get(ctx.ground);
  if (known) {
    known.users++;
    return known;
  }
  const eve: Eve = {
    users: 1,
    time: _u1(),
    day: _u1(1),
    sunUp: _u1(1.7),
    light: hours(),
    snowing: _u1(),
    overcast: _u1(),
    veil: _u1(),
    wind: uniform(new Vector2()) as unknown as Eve['wind'],
    gust: _u1(),
    lit: _u1(1),
    star: _u1(1),
    lamps: { treeLow: _u1(1), treeMid: _u1(1), treeTop: _u1(1), windows: _u1(1), sleigh: _u1(1) },
    lampGain: 1,
    run: _u1(),
    runAt: _u1(),
    runAge: Infinity,
    runPower: 0,
    cheer: _u1(),
    cheerLeft: 0,
    teamAt: _u3(PARKED.x, groundAt(PARKED), PARKED.z),
    teamWay: _u3(Math.sin(PARKED.heading), 0, Math.cos(PARKED.heading)),
    teamDown: _u1(1),
    sleighAt: _u3(PARKED.x, groundAt(PARKED) + 2, PARKED.z),
    flight: flightOf(),
    flown: _u1(LASTS),
    flightAge: LASTS,
    gustLeft: 0,
    relief: loadRelief(ctx, FACTS),
    lastTime: -1,
    lastDay: 1,
    reduced: ctx.quality.reducedMotion,
  };
  eve.light.set(1);
  eves.set(ctx.ground, eve);
  return eve;
}

export function releaseEve(ctx: EnvironmentContext): void {
  const eve = eves.get(ctx.ground);
  if (!eve || --eve.users > 0) return;
  eves.delete(ctx.ground);
  void eve.relief.then((r) => r.dispose());
}

/** What a metre of falling snow takes away: at first there is nothing beyond the trees; later the mountains stand clear. */
const VEIL = [[0, 5.2e-3], [0.1, 3.6e-3], [0.2, 1e-3], [0.3, 1.2e-4], [0.5, 2.6e-5], [1, 2.6e-5]] as const;

/** Sends the sleigh out, if it stands before the cottage: at `from` seconds of its way. */
export function setOut(g: Eve, from = 0): boolean {
  if (g.flightAge < LASTS) return false;
  g.flightAge = from;
  return true;
}
/** When a run begins the sleigh comes home: from here on (seconds of its way) one sees it. */
export const HOMEWARD = 13.6;

export function tick(ctx: EnvironmentContext, g: Eve, frame: EnvFrame): void {
  if (frame.time === g.lastTime) return;
  g.lastTime = frame.time;
  const dt = Math.min(frame.dt, 0.1);
  g.time.value += dt;
  const day = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
  // A run begins at night: out of the snowfall comes who is expected.
  if (day < 0.05 && g.lastDay > 0.2) setOut(g, HOMEWARD);
  g.lastDay = day;
  g.day.value = day;
  g.sunUp.value = along(SUN_UP, day);
  g.light.set(day);
  g.snowing.value = along(SNOWFALL, day);
  g.overcast.value = along(OVERCAST, day);
  g.veil.value = along(VEIL, day);
  g.wind.value.x += dt * 3.2;
  g.wind.value.y += dt * 1.3;
  const events = ctx.uniforms.worldEvents.value;
  g.gustLeft = Math.max(0, g.gustLeft - dt / 2.6);
  g.gust.value = smooth(0, 0.5, g.gustLeft) * events * (g.reduced ? 0.3 : 1);
  g.cheerLeft = Math.max(0, g.cheerLeft - dt / 3);
  g.cheer.value = g.cheerLeft * g.cheerLeft * events;
  g.runAge += dt;
  g.runAt.value = g.runAge * 1.15;
  g.run.value = g.runAge < 1.6 ? g.runPower * smooth(1.6, 0.7, g.runAge) * events : 0;
  const lit = along(LIT, day);
  g.lit.value = lit;
  g.star.value = along(STAR, day);
  const all = along(LAMPS, day) * Math.max(0, g.lampGain) * (1 + g.cheer.value * 0.5);
  g.lamps.treeLow.value = all * smooth(0, 0.22, lit);
  g.lamps.treeMid.value = all * smooth(0.24, 0.56, lit);
  g.lamps.treeTop.value = all * smooth(0.55, 0.9, lit);
  // A fire burns inside: the light in the windows is never quite still.
  const t = g.time.value;
  g.lamps.windows.value = along(LAMPS, day) * (g.reduced ? 1 : 1 + 0.045 * Math.sin(t * 5.1) * Math.sin(t * 1.3) + 0.03 * Math.sin(t * 11.3 + 2));
  g.lamps.sleigh.value = along(LAMPS, day);
  if (g.flightAge < LASTS) g.flightAge = Math.min(LASTS, g.flightAge + dt);
  g.flown.value = g.flightAge;
}

// ---- The shaders' side

const WARM = vec3(1, 0.56, 0.2);
export const lampColor = (): V3 => v3(WARM);

export const sunDir = (g: Eve): V3 => towards(FACTS.sun, f(g.sunUp.max(-2)));
export const moonDir = (): V3 => towards(FACTS.moon, f(float(MOON.up)));
/** What the clouds leave of the moon. */
export const moonOut = (g: Eve): F => f(g.overcast.mul(-0.97).add(1));

const placeOf = (g: Eve, lamp: Lamp): V3 => (lamp.at ? v3(vec3(...lamp.at)) : v3(g.sleighAt));

/** The light of all lamps at a place of the world. `normal`: which way the surface looks (left out: all ways, as a snowflake does); `soft`: how far light reaches round it. */
export function lampLight(g: Eve, at: V3, normal?: V3, soft: F | number = 0): V3 {
  let sum: F = float(0);
  for (const lamp of LIGHTS) {
    const way = v3(placeOf(g, lamp).sub(at));
    const far2 = f(dot(way, way).max(0.04));
    const to = v3(way.div(sqrt(far2)));
    let power = f(float(lamp.power).div(far2.div(lamp.reach ** 2).add(1)).mul(f(g.lamps[lamp.of])));
    // Light that goes through a lot of falling snow does not come far.
    power = f(power.mul(exp(sqrt(far2).mul(-0.028))).mul(1.15));
    if (normal) {
      const wrap = f(float(0).add(soft));
      power = f(power.mul(max(dot(normal, to).add(wrap).div(wrap.add(1)), 0)));
    }
    if (lamp.toward) power = f(power.mul(smoothstep(-0.12, 0.6, dot(to.negate(), vec3(...lamp.toward)))));
    sum = f(sum.add(power));
  }
  return v3(WARM.mul(sum));
}

/** The glow the lamps leave in the falling snow along a line of sight of `far` metres (worked out exactly for even snow). */
export function lampGlow(g: Eve, dir: V3, far: F): V3 {
  let sum: F = float(0);
  for (const lamp of LIGHTS) {
    if (!lamp.glows) continue;
    const from = v3(vec3(EYE.x, EYE.y, EYE.z).sub(placeOf(g, lamp)));
    const b = f(dot(dir, from));
    const off2 = f(dot(from, from).sub(b.mul(b)).max(0.5));
    const s = f(float(1).div(sqrt(off2)));
    const near = f(float(1).div(off2.div(46).add(1)));
    sum = f(sum.add(s.mul(atan(far.add(b).mul(s)).sub(atan(b.mul(s)))).mul(near).mul(lamp.power * lamp.glows).mul(f(g.lamps[lamp.of]))));
  }
  return v3(WARM.mul(sum).mul(f(g.snowing.mul(g.snowing).mul(0.05).add(0.005))));
}

/** What is seen: metres to it, its height over the sea, and where it is (metres from the eye). */
export interface Seen {
  readonly seen: F;
  readonly far: F;
  readonly high: F;
  readonly at: V3;
}

/** The air between the eye and a place: cold haze that makes far things blue, the falling snow, thin mist along the feet of the mountains, and the light of the lamps in all of it. */
export function inAir(g: Eve, color: V3, p: Seen, dir: V3): V3 {
  const c = g.light.color;
  const haze = throughHaze(p, FACTS.eye, FLOOR_HIGH, f(float(0.05)), 1100);
  // Away from the sun, over the shadow of the earth, the haze is pink; low down it is blue.
  const veil = v3(mix(c.base, c.haze, smoothstep(-0.02, 0.12, dir.y)));
  let out = v3(mix(veil, color, haze));
  const mist = levelCloud(p, dir, FACTS.eye, {
    base: FLOOR_HIGH + 40,
    top: FLOOR_HIGH + 96,
    thick: f(smoothstep(0.34, 0.66, g.day).mul(1.15)),
    size: 540,
    gaps: 0.2,
    drift: v2(g.wind.mul(0.8)),
  });
  out = v3(mix(out, mix(c.haze, c.cloud, 0.35), mist.mul(0.62)));
  const snow = f(exp(p.far.mul(g.veil).negate()));
  out = v3(mix(v3(mix(c.shade, c.cloud, 0.5)), out, snow));
  return v3(out.add(lampGlow(g, dir, p.far)));
}

/** Until the sun stands this high (degrees) nothing of it comes down to the valley: this day it never does. */
const NEAR_SUN = 9;

export interface NearSurface {
  readonly albedo: V3;
  readonly normal: V3;
  /** Its place in the world. */
  readonly at: V3;
  /** How far light reaches round what is not solid (snow, needles), 0..1. */
  readonly soft?: F | number;
  /** Share of the sky, and of the moon, that reaches it. */
  readonly open?: F | number;
  readonly moonlit?: F | number;
  /** Times the light of the lamps. */
  readonly lamps?: F | number;
  /** Light of its own, before the air. */
  readonly glow?: V3;
}

export const seenFrom = (at: V3): { readonly from: V3; readonly far: F; readonly dir: V3 } => {
  const from = v3(at.sub(vec3(EYE.x, EYE.y, EYE.z)));
  const far = f(length(from));
  return { from, far, dir: v3(from.div(far)) };
};

/** What stands near: the light that falls on it, and the air before it. */
export function nearLit(g: Eve, s: NearSurface): V3 {
  const c = g.light.color;
  const { from, far, dir } = seenFrom(s.at);
  const wrap = f(float(0).add(s.soft ?? 0));
  const on = (d: V3): F => f(max(dot(s.normal, d).add(wrap).div(wrap.add(1)), 0));
  const sun = v3(c.sun.mul(on(sunDir(g))).mul(overTheLand(f(g.sunUp), f(float(NEAR_SUN)))));
  const moon = v3(c.moon.mul(on(moonDir())).mul(moonOut(g)).mul(float(0).add(s.moonlit ?? 1)));
  // The snow all round throws the light of the sky back up.
  const sky = v3(c.sky.mul(s.normal.y.mul(0.26).add(0.74)).mul(float(0).add(s.open ?? 1)));
  const lamps = v3(lampLight(g, s.at, s.normal, f(wrap.add(0.1))).mul(float(0).add(s.lamps ?? 1)));
  let light = v3(s.albedo.mul(sun.add(moon).add(sky).add(lamps)));
  if (s.glow) light = v3(light.add(s.glow));
  return inAir(g, light, { seen: f(float(1)), far, high: f(s.at.y.sub(FLOOR).max(0).add(FLOOR_HIGH)), at: from }, dir);
}

/** The snow on something: 1 where it lies. `up`: how far the surface looks up; `more`: how much of it there is; noise breaks its edge. */
export function snowOn(up: F, at: V3, more: F | number = 0, size = 0.7): F {
  const n = f(bakedNoise(v3(at.div(size))).mul(0.3));
  return f(smoothstep(0.12, 0.52, up.add(n).add(more)));
}

/** 0 straight ahead, where the board stands .. 1 at the sides. */
export const sideOf = (dir: V3, from = 7.5, to = 21): F => f(smoothstep((from * Math.PI) / 180, (to * Math.PI) / 180, abs(atan(dir.x, dir.z.negate()))));

/** What polished metal and glass show of the night round them: snow below, sky above, and the lamps of the place as points. */
export function mirrored(g: Eve, back: V3, lamps: F | number = 1): V3 {
  const c = g.light.color;
  const around = v3(mix(c.sky.mul(0.34), c.upper.mul(1.3).add(c.low.mul(0.45)), smoothstep(-0.2, 0.45, back.y)));
  const point = (x: number, y: number, z: number, sharp: number): F => {
    const l = Math.hypot(x, y, z);
    return f(dot(back, vec3(x / l, y / l, z / l)).max(0).pow(sharp));
  };
  const spots = f(point(0.62, 0.35, 0.7, 90).add(point(-0.75, -0.15, 0.6, 60).mul(0.7)).add(point(0.1, -0.62, 0.75, 34).mul(0.45)).add(point(-0.2, 0.3, 0.9, 24).mul(0.25)));
  return v3(around.add(vec3(1, 0.68, 0.34).mul(spots).mul(float(0).add(lamps)).mul(3)));
}
