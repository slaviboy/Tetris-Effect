import { DirectionalLight, Vector3, type Node } from 'three/webgpu';
import { Fn, abs, atan, dot, exp, float, length, max, min, mix, normalize, pow, shadow, smoothstep, uniform, vec3 } from 'three/tsl';
import { LakeRings, bakedNoise, loadRelief, throughHaze, towards, type EnvFrame, type EnvironmentContext, type GroundField, type HourColors, type Relief, type ReliefFacts } from '@prismfall/sdk';
import { DUST, FOG, LAMP, NIGHT_UP, PEARL, SUN_UP, along, hours, type HourName } from './hours';
import { COPTER, EYE, METRE, NIGHT, ROVER, SUN, UP, inWorld, type Standing } from './place';
import stands from './stands.json';
import facts from './textures/relief.json';

/**
 * What all layers of Morning on Mars share: the hour and its light, the wind, the light that runs
 * through the sand, the rover's lamp, and the shadow that rover and helicopter throw in the sun.
 * Whichever layer updates first in a frame moves it on.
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

export const FACTS = facts as unknown as ReliefFacts;

/** Until the sun stands this high (degrees) the canyon's edge keeps it from everything here. */
export const EDGE = 4.9;
/** The layer of the scene that only the light of `castOf` sees: what stands there throws a shadow on the ground, and is never drawn itself. */
export const CASTERS = 11;
/** Seconds a gust takes to come up, blows, and dies down; metres a second its front runs. */
export const GUST = { up: 0.35, stay: 1.1, out: 3.2, runs: 26, wide: 9 } as const;

/** Where a thing stands on the ground: metres of its own to metres of the place. */
export interface Stand {
  readonly at: Vector3;
  /** Radians: turned to the left, and leaning with the ground (about the axis to the right, and the one towards the viewer). */
  readonly turn: number;
  readonly lean: readonly [number, number];
}
const standOf = (s: Standing, on: { readonly high: number; readonly lean: readonly number[] }): Stand => ({ at: new Vector3(s.x, on.high, s.z), turn: (s.turn * Math.PI) / 180, lean: [on.lean[1]!, -on.lean[0]!] });
export const ROVER_STANDS = standOf(ROVER, stands.rover);
export const COPTER_STANDS = standOf(COPTER, stands.copter);

export interface Mars {
  users: number;
  readonly time: U1;
  /** 0 night .. 1 day. */
  readonly day: U1;
  readonly sunUp: U1;
  readonly light: HourColors<HourName>;
  readonly pearl: U1;
  readonly fog: U1;
  readonly dust: U1;
  readonly presence: U1;
  /** Metres the wind has carried the sand along the ground, and the high clouds. */
  readonly carried: U1;
  readonly drift: U1;
  /** How strongly it blows over the ground just now (0..1.5), and how far the front of the last gust has come. */
  readonly blow: U1;
  readonly front: U1;
  gustAge: number;
  gustPower: number;
  /** What the music adds to the wind. */
  windGain: number;
  /** Light that runs through the sand from where a block has landed (places in metres). */
  readonly rings: LakeRings;
  /** Colour that flushes through the high clouds after a QUAD, 0..1. */
  readonly flush: U1;
  quadAge: number;
  /** The lamp on the rover's arm: how bright, where it is and what it looks at (metres). */
  readonly lamp: U1;
  readonly lampAt: U3;
  readonly lampTo: U3;
  lampGain: number;
  /** How high the helicopter is, and what its rotors blow away on the ground: where (metres), how strongly. */
  readonly copterUp: U1;
  readonly wash: U3;
  /** The pillar of dust that walks through the canyon after a QUAD: where its foot is (metres), and how much of it there is. */
  readonly devilAt: U3;
  readonly devil: U1;
  /** How much sunlight the rover and the helicopter leave at a place. */
  readonly shade: F;
  readonly caster: DirectionalLight;
  readonly relief: Promise<Relief>;
  lastTime: number;
  readonly reduced: boolean;
}

const all = new WeakMap<GroundField, Mars>();

/** The sun as a lamp that only rover and helicopter stand before: it lights nothing, it is asked where their shadow lies. */
function castOf(detail: string): { light: DirectionalLight; shade: F } {
  const light = new DirectionalLight();
  light.castShadow = true;
  const size = detail === 'low' ? 1024 : 2048;
  light.shadow.mapSize.set(size, size);
  const c = light.shadow.camera;
  const half = 6.2 * METRE;
  [c.left, c.right, c.top, c.bottom, c.near, c.far] = [-half, half, half * 0.62, -half * 0.62, 1, 90 * METRE];
  c.layers.set(CASTERS);
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0;
  light.shadow.radius = 2.2;
  light.shadow.autoUpdate = false;
  const node = shadow(light);
  // Where the renderer draws no shadows (a headset) there is none.
  const shade = Fn((builder: { renderer: { shadowMap: { enabled: boolean } } }) => (builder.renderer.shadowMap.enabled ? (node as unknown as V3).x : float(1))) as unknown as () => F;
  return { light, shade: shade() };
}

export function marsOf(ctx: EnvironmentContext): Mars {
  const known = all.get(ctx.ground);
  if (known) {
    known.users++;
    return known;
  }
  const cast = castOf(ctx.quality.detail);
  const g: Mars = {
    users: 1,
    time: _u1(),
    day: _u1(1),
    sunUp: _u1(27),
    light: hours(),
    pearl: _u1(),
    fog: _u1(),
    dust: _u1(1),
    presence: _u1(1),
    carried: _u1(),
    drift: _u1(),
    blow: _u1(0.2),
    front: _u1(-100),
    gustAge: 1e4,
    gustPower: 0,
    windGain: 0,
    rings: new LakeRings(),
    flush: _u1(),
    quadAge: 1e4,
    lamp: _u1(),
    lampAt: _u3(ROVER.x, 1.8, ROVER.z + 2),
    lampTo: _u3(ROVER.x - 1.6, 0, ROVER.z + 2.4),
    lampGain: 1,
    copterUp: _u1(),
    wash: _u3(COPTER.x, COPTER.z, 0),
    devilAt: _u3(0, 0, -400),
    devil: _u1(),
    shade: cast.shade,
    caster: cast.light,
    relief: loadRelief(ctx, FACTS),
    lastTime: -1,
    reduced: ctx.quality.reducedMotion,
  };
  g.light.set(1);
  all.set(ctx.ground, g);
  return g;
}

export function releaseMars(ctx: EnvironmentContext): void {
  const g = all.get(ctx.ground);
  if (!g || --g.users > 0) return;
  all.delete(ctx.ground);
  g.caster.shadow.dispose();
  void g.relief.then((r) => r.dispose());
}

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How strongly a gust blows some seconds after it has set out. */
export const gustAt = (age: number): number => smooth(0, GUST.up, age) * smooth(GUST.up + GUST.stay + GUST.out, GUST.up + GUST.stay, age);

/** A gust sets out over the ground. */
export function sendGust(g: Mars, power: number): void {
  if (g.gustAge < 0.8 && g.gustPower > power) return;
  g.gustAge = 0;
  g.gustPower = power;
}

/** Towards the sun, in the level's axes (one long). */
export function sunward(degrees: number, out = new Vector3()): Vector3 {
  const [a, e] = [(SUN * Math.PI) / 180, (degrees * Math.PI) / 180];
  return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

/** The middle of what throws a shadow, in the world. */
const CAST_AT = new Vector3(...inWorld((ROVER.x * 1.4 + COPTER.x) / 2.4, 1, (ROVER.z + COPTER.z) / 2));

export function tick(ctx: EnvironmentContext, g: Mars, frame: EnvFrame): void {
  if (frame.time === g.lastTime) return;
  g.lastTime = frame.time;
  const dt = Math.min(frame.dt, 0.1);
  g.time.value += dt;
  const day = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
  g.day.value = day;
  g.sunUp.value = along(SUN_UP, day);
  g.light.set(day);
  g.pearl.value = along(PEARL, day);
  g.fog.value = along(FOG, day);
  g.dust.value = along(DUST, day);
  const events = ctx.uniforms.worldEvents.value;
  g.gustAge += dt;
  g.quadAge += dt;
  const gust = gustAt(g.gustAge) * g.gustPower * events * (g.reduced ? 0.4 : 1);
  // There is always a little wind, and it comes and goes.
  const breath = 0.17 + 0.09 * Math.sin(g.time.value * 0.31) + 0.06 * Math.sin(g.time.value * 0.83 + 1.4);
  g.blow.value = Math.min(1.6, breath + g.windGain * 0.5 + gust);
  g.front.value = -30 + g.gustAge * GUST.runs;
  g.carried.value += dt * (1.6 + 5.4 * Math.min(1.2, g.blow.value)) * (g.reduced ? 0.5 : 1);
  g.drift.value += dt;
  // By day the sky is so bright that little of it is left.
  g.flush.value = smooth(0.15, 1.6, g.quadAge) * smooth(11, 5, g.quadAge) * events * (1 - 0.72 * smooth(0.3, 0.6, day));
  g.lamp.value = along(LAMP, day) * g.lampGain;
  g.rings.step(dt);
  // Lower than the edge of the canyon there is no sun and no shadow.
  const up = Math.max(3, g.sunUp.value);
  const way = sunward(up);
  g.caster.position.copy(CAST_AT).addScaledVector(way, 40 * METRE);
  g.caster.target.position.copy(CAST_AT);
  g.caster.updateMatrixWorld();
  g.caster.target.updateMatrixWorld();
  if (g.sunUp.value > EDGE - 1) g.caster.shadow.needsUpdate = true;
}

// ---- The shaders' side

export const sunDir = (g: Mars): V3 => towards(SUN, f(g.sunUp.max(-2)));
export const nightDir = (): V3 => towards(NIGHT, f(float(NIGHT_UP)));

/** A place of the world: metres from the point on the ground under the viewer, and as the viewer sees it. */
export interface Seen {
  readonly at: V3;
  readonly from: V3;
  readonly far: F;
  readonly dir: V3;
}
export function seenAt(world: V3): Seen {
  const from = v3(world.sub(vec3(EYE[0], EYE[1], EYE[2])).div(METRE));
  const far = f(length(from));
  return { at: v3(from.add(vec3(0, UP, 0))), from, far, dir: v3(from.div(far)) };
}

/** 0 straight ahead, where the board stands .. 1 at the sides. */
export const sideOf = (dir: V3, from = 9, to = 29): F => f(smoothstep((from * Math.PI) / 180, (to * Math.PI) / 180, abs(atan(dir.x, dir.z.negate()))));
/** What is left of the light behind the board: `least` straight ahead, all of it at the sides. */
export const calm = (dir: V3, least: number, from = 9, to = 29): F => f(mix(float(least), 1, sideOf(dir, from, to)));

/** The sky without its clouds and stars. The light keeps to the side of the sun while that is below the horizon. */
export function skyIn(g: Mars, dir: V3): V3 {
  const c = g.light.color;
  const up = f(dir.y.clamp(-0.05, 1));
  const level = v3(normalize(vec3(dir.x, 0.0001, dir.z)));
  const toward = f(dot(level, towards(SUN, f(float(0)))).mul(0.5).add(0.5));
  const early = f(smoothstep(0.62, 0.3, g.day));
  const reach = f(mix(float(1), pow(toward, 5).mul(1.05).add(0.12), early));
  let sky = v3(mix(c.upper, c.zenith, smoothstep(0.24, 0.85, up)));
  sky = v3(mix(sky, c.low, smoothstep(0.36, 0.08, up).mul(reach)));
  sky = v3(mix(sky, c.base, smoothstep(0.17, -0.02, up).mul(reach)));
  // Dust sends light on nearly the way it came: blue, and in rings that grow weaker.
  const s = f(dot(dir, sunDir(g)).max(0));
  const lobes = f(pow(s, 5).mul(0.3).add(pow(s, 20).mul(0.42)).add(pow(s, 130).mul(0.5)).add(pow(s, 1400).mul(0.6)));
  const glow = f(lobes.mul(smoothstep(-0.12, 0.1, up)).mul(c.glow.z));
  return v3(mix(sky, c.glow, glow.min(0.92)).add(c.glow.mul(glow.mul(0.18))));
}

/** The air between the eye and a place of the canyon: dust that takes the far walls into the colour of the sky, and before sunrise a thin fog on the floor. Metres. */
export function inAir(g: Mars, color: V3, p: { readonly far: F; readonly high: F; readonly at: V3 }, dir: V3): V3 {
  const c = g.light.color;
  const s = f(dot(dir, sunDir(g)).max(0));
  const lit = f(pow(s, 5).mul(0.24).add(pow(s, 26).mul(0.36)).mul(c.glow.z));
  const veil = v3(mix(c.haze, c.glow, lit.min(0.8)));
  const clear = throughHaze(p, FACTS.eye, FACTS.eye - 700, f(g.dust.mul(0.05)), 7000);
  const out = v3(mix(veil, color, clear));
  // The fog lies on the floor and moves a little.
  const q = vec3(p.at.x.div(2600).add(g.drift.mul(0.004)), g.drift.mul(0.006), p.at.z.div(2600));
  const sheets = f(bakedNoise(v3(q)).mul(0.9).add(bakedNoise(v3(q.mul(3.1).add(2.7))).mul(0.5)).add(0.42).max(0));
  const low = throughHaze(p, FACTS.eye, FACTS.eye - 60, f(sheets.mul(g.fog).mul(0.55)), 95);
  return v3(mix(out, mix(c.fog, c.glow, lit.mul(0.7).min(0.6)), low.oneMinus().mul(smoothstep(250, 2200, p.far)).mul(0.85)));
}

export interface Surface {
  readonly albedo: V3;
  readonly normal: V3;
  readonly seen: Seen;
  /** Degrees the ground itself stands before the sun and before the light of the night. */
  readonly beforeSun?: F;
  readonly beforeNight?: F;
  /** Share of the sky, and of the lit ground, that it sees. */
  readonly open?: F;
  readonly low?: F;
}

/** What the lamp on the rover's arm throws on a place that faces so. */
export function lampOn(g: Mars, at: V3, normal: V3): V3 {
  const to = v3(g.lampAt.sub(at));
  const d = f(length(to).max(0.05));
  const way = v3(to.div(d));
  const aim = v3(normalize(g.lampTo.sub(g.lampAt)));
  const cone = f(smoothstep(0.78, 0.95, dot(way.negate(), aim)));
  return v3(vec3(0.86, 0.95, 1.12).mul(cone.mul(max(dot(normal, way), 0)).div(d.mul(d).add(0.35)).mul(g.lamp).mul(3.4)));
}

/** 1 where the sun (so many degrees up) comes over what stands before it, 0 where not; softly between the two. */
export const sunOver = (g: Mars, before: F, soft = 0.9): F => f(smoothstep(-soft, soft, g.sunUp.sub(before)));

/** The light on what stands here. */
export function nearLight(g: Mars, s: Surface): V3 {
  const c = g.light.color;
  const zero = f(float(0));
  const sun = f(max(dot(s.normal, sunDir(g)), 0).mul(sunOver(g, f(max(s.beforeSun ?? zero, EDGE)))).mul(g.shade));
  // The clouds that light the night are wide: their shadows have no edge.
  const night = f(max(dot(s.normal, nightDir()), 0).mul(smoothstep(-11, 11, float(NIGHT_UP).sub(s.beforeNight ?? zero))));
  const open = s.open ?? f(float(1));
  const low = s.low ?? f(s.normal.y.mul(-0.5).add(0.5));
  const around = v3(c.sky.mul(s.normal.y.mul(0.32).add(0.68)).mul(open).add(c.bounce.mul(low)));
  // Colour runs through the clouds after a QUAD, and the ground takes a little of it.
  const flush = v3(vec3(0.16, 0.07, 0.2).mul(g.flush).mul(open));
  return v3(s.albedo.mul(c.sun.mul(sun).add(c.night.mul(night)).add(around).add(flush).add(lampOn(g, s.seen.at, s.normal))));
}

/** The little dust there is between the eye and what is near. */
export function nearAir(g: Mars, color: V3, seen: Seen): V3 {
  const s = f(dot(seen.dir, sunDir(g)).max(0));
  const veil = v3(mix(g.light.color.haze, g.light.color.glow, f(pow(s, 8).mul(0.3).mul(g.light.color.glow.z)).min(0.5)));
  return v3(mix(color, veil, exp(seen.far.div(-620)).oneMinus().min(0.4)));
}

/** The light that a landing sends through the sand, at a place on the ground (metres): how strong it is, 0..1. */
export const RING = { from: 1.6, runs: 9.5, fades: 1.05 } as const;
export function ringLight(g: Mars, at: V2): F {
  let sum: F = float(0);
  for (let i = 0; i < g.rings.values.length; i++) {
    const ring = v4(g.rings.node.element(i));
    const age = f(g.rings.time.sub(ring.z).max(0));
    const off = f(length(at.sub(ring.xy)).sub(age.mul(RING.runs)).div(age.mul(1.1).add(0.8)));
    // A soft front, and a longer glow behind it.
    const body = off.greaterThan(0).select(exp(off.mul(off).mul(-3.2)), exp(off.mul(0.9)));
    sum = f(sum.add(body.mul(smoothstep(0, 0.12, age)).mul(exp(age.mul(-RING.fades))).mul(ring.w)));
  }
  return f(min(sum, 1.4));
}
