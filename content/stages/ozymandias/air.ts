import { DirectionalLight, Vector3, type Node } from 'three/webgpu';
import { Fn, abs, atan, dot, exp, float, hash, length, max, mix, mod, normalize, pow, reflect, shadow, smoothstep, uniform, vec3 } from 'three/tsl';
import type { EnvFrame, EnvironmentContext, GroundField, HourColors } from '@prismfall/sdk';
import { CASED, EASTERN, GILDED, HEAPED, STARLIT, SUN_UP, TURNED, along, hours, type HourName } from './hours';
import { EYE, FIRST_LIGHT, HIGH, METRE, PYRAMID, REACH, UP, WHEEL, inWorld, moonAt, sunSide } from './place';

/**
 * What all layers of Ozymandias share: the hour and its light, how far time has gone back, what of the past shines
 * through for a moment after a clear, the wind, and the shadows. Whichever layer updates first in a frame moves it on.
 */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export type V4 = Node<'vec4'>;
export const f = (n: unknown): F => n as F;
export const v2 = (n: unknown): V2 => n as V2;
export const v3 = (n: unknown): V3 => n as V3;
export const v4 = (n: unknown): V4 => n as V4;

const _u1 = (v = 0) => uniform(v);
export type U1 = ReturnType<typeof _u1>;
const _u3 = (x = 0, y = 0, z = 0) => uniform(new Vector3(x, y, z));
export type U3 = ReturnType<typeof _u3>;

/** The layer of the scene that only the light of `castOf` sees: what stands there throws a shadow, and is never drawn itself. */
export const CASTERS = 11;
/** What shines through from the past is lit by the sun of a day long gone. */
export const PAST_SUN = [1, 0.7, 0.36] as const;

export interface Sands {
  users: number;
  readonly time: U1;
  /** 0 night .. 1 day. */
  readonly day: U1;
  readonly light: HourColors<HourName>;
  readonly sunUp: U1;
  readonly sunward: U3;
  readonly moonward: U3;
  readonly starlit: U1;
  /** How much more light the eastern half of the sky gives. */
  readonly eastern: U1;
  /** Degrees the sky has turned back, and how fast it turns just now (degrees a second). */
  readonly wheel: U1;
  readonly turns: U1;
  /** What clears have pushed it on by, ahead of the hour. */
  owed: number;
  /** How much of the heaped sand lies there; how high the casing stands (metres); how much of the king's gold there is; how busily they build (0..1). */
  readonly heaped: U1;
  readonly cased: U1;
  readonly gilded: U1;
  readonly builds: U1;
  /** What shines through after a clear: how strongly (0..1), up to where (metres); the course of light that runs up (metres, and how bright). */
  readonly past: U1;
  readonly pastTop: U1;
  readonly wave: U1;
  readonly waveLight: U1;
  clearAge: number;
  clearShare: number;
  /** How the golden tip gleams. */
  readonly tip: U1;
  tipAge: number;
  tipPower: number;
  readonly presence: U1;
  /** Metres the wind has carried the sand along the ground; how strongly it blows (0..1.6). */
  readonly carried: U1;
  readonly blow: U1;
  gustAge: number;
  gustPower: number;
  /** What the music adds. */
  windGain: number;
  tipGain: number;
  readonly shade: F;
  readonly caster: DirectionalLight;
  lastTime: number;
  readonly reduced: boolean;
}

const all = new WeakMap<GroundField, Sands>();

/** What throws shadows lies in this box (metres): its middle, and how far it reaches to each side and up and down as the light sees it. */
const CAST = { at: [2, 3, -50], wide: 56, high: 32, off: 110 } as const;

/** Moon and sun as a lamp that only the king, the sphinx and the dune stand before: it lights nothing, it is asked where the shadows lie. */
function castOf(detail: string): { light: DirectionalLight; shade: F } {
  const light = new DirectionalLight();
  light.castShadow = true;
  const size = detail === 'low' ? 1024 : detail === 'medium' ? 2048 : 4096;
  light.shadow.mapSize.set(size, size / 2);
  const c = light.shadow.camera;
  [c.left, c.right, c.top, c.bottom, c.near, c.far] = [-CAST.wide * METRE, CAST.wide * METRE, CAST.high * METRE, -CAST.high * METRE, 1, 2 * CAST.off * METRE];
  c.layers.set(CASTERS);
  light.shadow.bias = -0.0009;
  light.shadow.normalBias = 0.5;
  light.shadow.radius = 2;
  light.shadow.autoUpdate = false;
  const node = shadow(light);
  // Where the renderer draws no shadows (a headset) there is none.
  const shade = Fn((builder: { renderer: { shadowMap: { enabled: boolean } } }) => (builder.renderer.shadowMap.enabled ? (node as unknown as V3).x : float(1))) as unknown as () => F;
  return { light, shade: shade() };
}

export function sandsOf(ctx: EnvironmentContext): Sands {
  const known = all.get(ctx.ground);
  if (known) {
    known.users++;
    return known;
  }
  const cast = castOf(ctx.quality.detail);
  const g: Sands = {
    users: 1,
    time: _u1(),
    day: _u1(1),
    light: hours(),
    sunUp: _u1(26),
    sunward: _u3(0, 1, 0),
    moonward: _u3(0, 1, 0),
    starlit: _u1(),
    eastern: _u1(),
    wheel: _u1(),
    turns: _u1(),
    owed: 0,
    heaped: _u1(),
    cased: _u1(HIGH + 4),
    gilded: _u1(1),
    builds: _u1(),
    past: _u1(),
    pastTop: _u1(),
    wave: _u1(-20),
    waveLight: _u1(),
    clearAge: 1e4,
    clearShare: 0,
    tip: _u1(),
    tipAge: 1e4,
    tipPower: 0,
    presence: _u1(1),
    carried: _u1(),
    blow: _u1(0.2),
    gustAge: 1e4,
    gustPower: 0,
    windGain: 0,
    tipGain: 0,
    shade: cast.shade,
    caster: cast.light,
    lastTime: -1,
    reduced: ctx.quality.reducedMotion,
  };
  g.light.set(1);
  all.set(ctx.ground, g);
  return g;
}

export function releaseSands(ctx: EnvironmentContext): void {
  const g = all.get(ctx.ground);
  if (!g || --g.users > 0) return;
  all.delete(ctx.ground);
  g.caster.shadow.dispose();
}

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** After a clear: seconds the light takes to run up the whole pyramid, how long the past stays, and how long it takes to fade. */
export const VISION = { runs: 1.25, stays: 0.7, more: 1.3, fades: 1.7 } as const;
/** How far up it comes (share of the height) for a clear of so many lines (as a share of four). */
export const reaches = (share: number): number => 0.22 + 0.78 * Math.min(1, share);

/** The past shines through: `share` is the size of the clear, 0..1. */
export function remember(g: Sands, share: number): void {
  if (g.clearAge < 0.9 && g.clearShare > share) return;
  g.clearAge = 0;
  g.clearShare = share;
  // Time runs back: the sky turns, the faster the more was cleared.
  g.owed += (1.2 + 5.2 * share) * (g.reduced ? 0.4 : 1);
}
/** The wind gets up, and dies down again. */
export function sendGust(g: Sands, power: number): void {
  if (g.gustAge < 1 && g.gustPower > power) return;
  g.gustAge = 0;
  g.gustPower = power;
}
export const gustAt = (age: number): number => smooth(0, 0.7, age) * smooth(5.6, 1.7, age);

const RAD = Math.PI / 180;
/** Towards something so many degrees to the right of straight ahead, and up, in the level's axes (one long). */
export function toward(side: number, up: number, out = new Vector3()): Vector3 {
  const [a, e] = [side * RAD, up * RAD];
  return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

const CAST_AT = new Vector3(...inWorld(CAST.at[0], CAST.at[1], CAST.at[2]));
/** From here on (degrees) the shadows are the sun's and no longer the moon's: neither gives light to the sand just then. */
export const SUN_CASTS = 1.3;

export function tick(ctx: EnvironmentContext, g: Sands, frame: EnvFrame): void {
  if (frame.time === g.lastTime) return;
  const first = g.lastTime < 0;
  g.lastTime = frame.time;
  const dt = Math.min(frame.dt, 0.1);
  const events = ctx.uniforms.worldEvents.value;
  const day = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
  // A run that begins anew: nothing of the last one is left.
  if (day < g.day.value - 0.02) g.owed = 0;
  g.time.value += dt;
  g.day.value = day;
  g.light.set(day);
  g.sunUp.value = along(SUN_UP, day);
  g.starlit.value = along(STARLIT, day);
  g.eastern.value = along(EASTERN, day);

  // The sky turns back with the hour, and leaps ahead at a clear; never the other way.
  const hour = along(TURNED, day) * WHEEL.back;
  const goal = Math.min(WHEEL.back, Math.max(hour, g.wheel.value + g.owed));
  const before = g.wheel.value;
  if (first || goal < before - 12) g.wheel.value = goal;
  else {
    const step = (goal - before) * (1 - Math.exp(-dt / 0.75));
    g.wheel.value = before + step;
    g.owed = Math.max(0, g.owed - Math.max(0, step));
  }
  const speed = dt > 0 && !first ? Math.abs(g.wheel.value - before) / dt : 0;
  g.turns.value += (Math.min(20, speed) - g.turns.value) * (1 - Math.exp(-dt / 0.12));

  g.heaped.value = along(HEAPED, day);
  g.gilded.value = along(GILDED, day);
  const cased = along(CASED, day) * (HIGH + 4);
  const grows = dt > 0 && !first ? (cased - g.cased.value) / dt : 0;
  g.cased.value = cased;
  g.builds.value += (Math.min(1, Math.max(0, grows) * 1.4) - g.builds.value) * (1 - Math.exp(-dt / 0.6));

  // What a clear lets shine through.
  g.clearAge += dt;
  const { runs, stays, more, fades } = VISION;
  const top = HIGH * reaches(g.clearShare);
  const climbs = Math.min(1, g.clearAge / runs);
  const front = HIGH * 1.05 * (1 - (1 - climbs) ** 1.7);
  const lasts = runs * 0.6 + stays + more * g.clearShare;
  const on = g.clearAge < lasts;
  g.past.value += ((on ? events : 0) - g.past.value) * (1 - Math.exp(-dt / (on ? 0.16 : fades * 0.45)));
  g.pastTop.value = on ? Math.max(g.pastTop.value * (g.past.value > 0.02 ? 1 : 0), Math.min(front, top)) : g.pastTop.value;
  g.wave.value = front;
  g.waveLight.value = events * smooth(0, 0.12, g.clearAge) * smooth(top + 2, top - 9, front) * (1 - smooth(runs * 0.92, runs * 1.25, g.clearAge)) * (0.6 + 0.4 * g.clearShare);
  if (g.tipPower === 0 && g.clearAge < 3 && front > HIGH - 4 && top > HIGH - 4) [g.tipAge, g.tipPower] = [0, 1];
  g.tipAge += dt;
  g.tip.value = events * g.tipPower * smooth(0, 0.4, g.tipAge) * Math.exp(-Math.max(0, g.tipAge - 0.5) / 1.5) + g.tipGain;
  if (g.tipAge > 6) g.tipPower = 0;

  g.gustAge += dt;
  const breath = 0.2 + 0.08 * Math.sin(g.time.value * 0.31) + 0.06 * Math.sin(g.time.value * 0.83 + 1.4);
  g.blow.value = Math.min(1.7, breath + g.windGain * 0.45 + gustAt(g.gustAge) * g.gustPower * events * (g.reduced ? 0.4 : 1));
  g.carried.value += dt * (1.3 + 6.2 * Math.min(1.3, g.blow.value)) * (g.reduced ? 0.5 : 1);

  const [moonSide, moonUp] = moonAt(g.wheel.value);
  toward(moonSide, moonUp, g.moonward.value);
  const up = g.sunUp.value;
  toward(sunSide(up), up, g.sunward.value);
  const way = up > SUN_CASTS ? toward(sunSide(up), Math.max(2, up)) : g.moonward.value.clone();
  g.caster.position.copy(CAST_AT).addScaledVector(way, CAST.off * METRE);
  g.caster.target.position.copy(CAST_AT);
  g.caster.updateMatrixWorld();
  g.caster.target.updateMatrixWorld();
  g.caster.shadow.needsUpdate = true;
}

// ---- The shaders' side

/** A number of its own for every cell of a net, 0..1. */
export const chance = (cell: V2, seed = 0): F => f(hash(mod(cell.x.add(seed * 31.7).floor(), 2048).add(mod(cell.y.add(seed * 17.3).floor(), 2048).mul(2048))));

/** From the place (metres) into the world, as `inWorld` (place.ts) does it. */
export function drawn(at: V3): V3 {
  const from = v3(at.sub(vec3(0, UP, 0)));
  const far = f(length(from).max(0.001));
  const room = REACH.far - REACH.near;
  const nearer = f(exp(far.sub(REACH.near).max(0).div(-room)).oneMinus().mul(room).add(REACH.near).div(far));
  const k = f(far.greaterThan(REACH.near).select(nearer, float(1)));
  return v3(from.mul(k.mul(METRE)).add(vec3(EYE[0], EYE[1], EYE[2])));
}

/** A place (metres), and as the viewer sees it. */
export interface Seen {
  readonly at: V3;
  readonly far: F;
  readonly dir: V3;
}
export function seenFrom(at: V3): Seen {
  const from = v3(at.sub(vec3(0, UP, 0)));
  const far = f(length(from).max(0.001));
  return { at, far, dir: v3(from.div(far)) };
}

/** 0 straight ahead, where the board stands .. 1 at the sides. */
export const sideOf = (dir: V3, from = 9, to = 27): F => f(smoothstep(from * RAD, to * RAD, abs(atan(dir.x, dir.z.negate()))));
/** What is left of the light behind the board: `least` straight ahead, all of it at the sides. */
export const calm = (dir: V3, least: number, from = 9, to = 27): F => f(mix(float(least), 1, sideOf(dir, from, to)));

/** The sky without its clouds and stars. */
export function skyIn(g: Sands, dir: V3): V3 {
  const c = g.light.color;
  const up = f(dir.y.clamp(-0.05, 1));
  let sky = v3(mix(c.upper, c.zenith, smoothstep(0.2, 0.8, up)));
  sky = v3(mix(sky, c.low, smoothstep(0.3, 0.07, up)));
  return v3(mix(sky, c.base, smoothstep(0.1, -0.015, up)));
}

/** How much of the sun comes over the hills beyond the Nile to a place so many metres up: it strikes the tips first, and creeps down. */
export function firstLight(g: Sands, high: F): F {
  const { tip, foot } = FIRST_LIGHT;
  const needs = f(mix(float(foot), tip, high.div(HIGH).clamp(0, 1)));
  return f(smoothstep(-0.16, 0.16, g.sunUp.sub(needs)));
}

export interface Surface {
  readonly albedo: V3;
  readonly normal: V3;
  readonly seen: Seen;
  /** Share of the sky, and of the lit sand, that it sees. */
  readonly open?: F;
  readonly low?: F;
  /** What stands before moon and sun. */
  readonly shade?: F;
  /** Metres over the sand, for the first sun. */
  readonly high?: F;
}

/** Towards the pyramid from where the viewer and the king stand. */
const TO_PYRAMID = new Vector3(PYRAMID.at[0], HIGH * 0.4, PYRAMID.at[1]).normalize();

/** Towards the brightest place of the sky before sunrise. */
const TO_EAST = toward(sunSide(0), 14);

/** The light on something: moon or sun, the sky, the sand's, and what the past throws on it. */
export function lightOn(g: Sands, s: Omit<Surface, 'albedo'>): V3 {
  const c = g.light.color;
  const one = f(float(1));
  const [shade, open] = [s.shade ?? one, s.open ?? one];
  const sun = f(max(dot(s.normal, g.sunward), 0).mul(firstLight(g, s.high ?? f(s.seen.at.y))).mul(shade));
  const moon = f(max(dot(s.normal, g.moonward), 0).mul(shade));
  const low = s.low ?? f(s.normal.y.mul(-0.5).add(0.5));
  const east = f(dot(s.normal, vec3(TO_EAST.x, TO_EAST.y, TO_EAST.z)).mul(g.eastern).add(1).max(0.12));
  const around = v3(c.sky.mul(s.normal.y.mul(0.32).add(0.68)).mul(open).add(c.bounce.mul(low)).mul(east));
  const glow = f(max(dot(s.normal, vec3(TO_PYRAMID.x, TO_PYRAMID.y, TO_PYRAMID.z)).mul(0.6).add(0.4), 0).mul(g.past).mul(g.pastTop.div(HIGH)).mul(open));
  return v3(c.sun.mul(sun).add(c.moon.mul(moon)).add(around).add(vec3(...PAST_SUN).mul(glow).mul(mix(float(0.13), 0.05, g.day))));
}
export const lit = (g: Sands, s: Surface): V3 => v3(s.albedo.mul(lightOn(g, s)));
/** By moonlight the eye sees hardly any colours. */
export const byNight = (g: Sands, color: V3): V3 => v3(mix(color, vec3(0.74, 0.92, 1.28).mul(dot(color, vec3(0.26, 0.56, 0.18))), smoothstep(0.42, 0.12, g.day).mul(0.62)));
/** What is very bright keeps its colour and its shape. */
export const softened = (color: V3, much: number): V3 => v3(color.div(max(color.x, max(color.y, color.z)).mul(much).add(1)));

/** Beaten gold: it mirrors the sky and the sand, and the light runs broad and warm over it. */
export function goldLit(g: Sands, s: Omit<Surface, 'albedo' | 'low'>): V3 {
  const c = g.light.color;
  const one = f(float(1));
  const [shade, open] = [s.shade ?? one, s.open ?? one];
  const r = v3(normalize(reflect(s.seen.dir, s.normal)));
  const sand = v3(c.bounce.mul(1.5));
  // What is blue about the sky would make it green: the eye sees past that.
  const sky = skyIn(g, r);
  const pale = v3(mix(sky, vec3(dot(sky, vec3(0.34, 0.46, 0.2))), 0.8));
  const around = v3(mix(sand, pale, smoothstep(-0.22, 0.16, r.y)).mul(open.mul(0.8).add(0.2)));
  const lobe = (to: V3): F => {
    const d = f(max(dot(r, to), 0));
    return f(pow(d, 5).mul(0.55).add(pow(d, 40).mul(1.9)));
  };
  const sun = f(lobe(v3(g.sunward)).mul(firstLight(g, s.high ?? f(s.seen.at.y))).mul(shade));
  const moon = f(lobe(v3(g.moonward)).mul(shade));
  const broad = lightOn(g, { normal: s.normal, seen: s.seen, open, shade, high: s.high ?? f(s.seen.at.y) });
  const edge = f(float(1).add(dot(s.seen.dir, s.normal)).clamp(0, 1).pow(4));
  const metal = v3(mix(vec3(1, 0.58, 0.15), vec3(1, 0.86, 0.62), edge.mul(0.6)));
  return softened(v3(metal.mul(around.mul(0.9).add(broad.mul(0.3)).add(c.sun.mul(sun).mul(0.75)).add(c.moon.mul(moon).mul(0.75)))), 0.28);
}

/** The dust between the eye and what is far away. Metres. */
export function inAir(g: Sands, color: V3, seen: Seen): V3 {
  const veil = v3(mix(g.light.color.haze, g.light.color.base, smoothstep(500, 2400, seen.far).mul(0.6)));
  const share = f(exp(seen.far.div(mix(float(-2300), -1500, g.day))).oneMinus());
  return v3(mix(color, veil, share.mul(0.94)));
}
