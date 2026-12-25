import { Vector2, Vector3, type Node } from 'three/webgpu';
import { abs, atan, clamp, cos, cross, dot, exp, float, length, max, mix, normalize, sin, smoothstep, sqrt, uniform, vec3 } from 'three/tsl';
import { LakeRings, bakedNoise, clearFrontMotion, overTheLand, throughHaze, type EnvFrame, type EnvironmentContext, type GroundField, type HourColors } from '@prismfall/sdk';
import { MIST, MOON, SUN_AT, SUN_UP, along, hours, type HourName } from './hours';
import { EYE, LANTERNS, OVER, POND, SCALE } from './place';
import { groundAt } from './land';

/**
 * What all layers of Ancient Garden share: the hour and its light, the fire in the lanterns, the mist
 * over the pond, the wind in the blossom and the rings on the water. Whichever layer updates first
 * in a frame moves it on.
 */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export const f = (n: unknown): F => n as F;
export const v2 = (n: unknown): V2 => n as V2;
export const v3 = (n: unknown): V3 => n as V3;

/** What a QUAD does: a storm of petals, for so many seconds; and how fast its light goes through the crown (metres a second). */
export const STORM = { seconds: 9, runs: 5.2 } as const;

const _u1 = (v = 0) => uniform(v);

export interface Garden {
  users: number;
  readonly time: ReturnType<typeof _u1>;
  /** 0 night .. 1 day. */
  readonly day: ReturnType<typeof _u1>;
  readonly sunUp: ReturnType<typeof _u1>;
  readonly sunAt: ReturnType<typeof _u1>;
  readonly light: HourColors<HourName>;
  readonly mist: ReturnType<typeof _u1>;
  /** Metres the wind has carried the mist and the clouds. */
  readonly wind: V2 & { value: Vector2 };
  /** The wind in the blossom: 1 as on a quiet evening. The music leads it. */
  readonly breeze: ReturnType<typeof _u1>;
  breezeGain: number;
  /** How the fire burns in each lantern, 1 as a rule. */
  readonly fire: readonly ReturnType<typeof _u1>[];
  readonly lamps: ReturnType<typeof _u1>;
  lampGain: number;
  /** A storm of petals after a QUAD: how strong the wind is (0..1), and how many seconds old it is. */
  readonly storm: ReturnType<typeof _u1>;
  readonly stormAge: ReturnType<typeof _u1>;
  /** The light that goes through the crown with it: how strong, and how many metres it has come. */
  readonly run: ReturnType<typeof _u1>;
  readonly runAt: ReturnType<typeof _u1>;
  quadAge: number;
  /** The rings on the pond, for what floats on it. */
  readonly rings: LakeRings;
  lastTime: number;
  readonly reduced: boolean;
}

const gardens = new WeakMap<GroundField, Garden>();

export function gardenOf(ctx: EnvironmentContext): Garden {
  const known = gardens.get(ctx.ground);
  if (known) {
    known.users++;
    return known;
  }
  const garden: Garden = {
    users: 1,
    time: _u1(),
    day: _u1(1),
    sunUp: _u1(30),
    sunAt: _u1(-36),
    light: hours(),
    mist: _u1(),
    wind: uniform(new Vector2()) as unknown as Garden['wind'],
    breeze: _u1(1),
    breezeGain: 1,
    fire: LANTERNS.map(() => _u1(1)),
    lamps: _u1(1),
    lampGain: 1,
    storm: _u1(),
    stormAge: _u1(999),
    run: _u1(),
    runAt: _u1(),
    quadAge: Infinity,
    rings: new LakeRings(),
    lastTime: -1,
    reduced: ctx.quality.reducedMotion,
  };
  garden.light.set(1);
  gardens.set(ctx.ground, garden);
  return garden;
}

export function releaseGarden(ctx: EnvironmentContext): void {
  const garden = gardens.get(ctx.ground);
  if (garden && --garden.users <= 0) gardens.delete(ctx.ground);
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Some seconds after a QUAD: the strength of the wind (0..1), of the light in the crown, and how many metres that has come from the trunk. */
export function stormAt(age: number): { wind: number; run: number; at: number } {
  if (!(age >= 0 && age < STORM.seconds)) return { wind: 0, run: 0, at: 0 };
  return { wind: smooth(0, 0.9, age) * smooth(STORM.seconds, 4.2, age), run: smooth(0, 0.35, age) * smooth(5.4, 2.4, age), at: age * STORM.runs };
}

/** How a small fire flickers: never out, now and then a leap. */
export const flicker = (t: number, own: number): number => 1 + 0.07 * Math.sin(t * 7.3 + own * 9) + 0.05 * Math.sin(t * 12.7 + own * 23) + 0.09 * Math.sin(t * 1.9 + own * 4) * Math.sin(t * 3.1 + own * 13);

export function tick(ctx: EnvironmentContext, g: Garden, frame: EnvFrame): void {
  if (frame.time === g.lastTime) return;
  g.lastTime = frame.time;
  const dt = Math.min(frame.dt, 0.1);
  const t = (g.time.value += dt);
  const day = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
  g.day.value = day;
  g.sunUp.value = along(SUN_UP, day);
  g.sunAt.value = along(SUN_AT, day);
  g.light.set(day);
  g.mist.value = along(MIST, day);
  g.wind.value.x -= dt * 0.55;
  g.wind.value.y += dt * 0.16;
  g.quadAge += dt;
  const quad = stormAt(g.quadAge);
  const events = ctx.uniforms.worldEvents.value;
  g.storm.value = quad.wind * events * (g.reduced ? 0.22 : 1);
  g.stormAge.value = Number.isFinite(g.quadAge) ? Math.min(999, g.quadAge) : 999;
  g.run.value = quad.run * events * (g.reduced ? 0.5 : 1);
  g.runAt.value = quad.at;
  // Who wants less motion gets a tree that hardly stirs.
  g.breeze.value = Math.max(0, g.breezeGain) * (g.reduced ? 0.3 : 1);
  g.lamps.value = Math.max(0, g.lampGain);
  g.fire.forEach((fire, i) => (fire.value = g.reduced ? 1 : flicker(t, i * 0.37 + 0.1) * (1 + quad.wind * 0.35)));
  g.rings.step(dt);
}

// ---- The shaders' side

const RAD = Math.PI / 180;
/** The way to something that stands so many degrees to the right and so many over a level horizon. */
const toward = (at: F, up: F): V3 => v3(vec3(sin(at.mul(RAD)).mul(cos(up.mul(RAD))), sin(up.mul(RAD)), cos(at.mul(RAD)).mul(cos(up.mul(RAD))).negate()));
export const sunDir = (g: Garden): V3 => toward(f(g.sunAt), f(g.sunUp.max(-2)));
export const moonDir = (): V3 => toward(f(float(MOON.at)), f(float(MOON.up)));

/** A place of the world in metres: x to the right, y over the water, z towards the viewer. */
export const metres = (at: V3): V3 => v3(at.sub(vec3(EYE.x, POND, EYE.z)).div(SCALE));
const EYE_M = [0, OVER, 0] as const;

/** Where each lantern's fire is (metres, as above). */
export const FIRES: readonly (readonly [number, number, number])[] = LANTERNS.map((l) => [l.x, groundAt(l) + l.tall * 0.61, -l.ahead]);

/** Until the sun stands this high (degrees) the woods behind the pagoda keep it from the garden. */
export const FIRST_SUN = 5.4;
export const sunOver = (g: Garden): F => overTheLand(f(g.sunUp), f(float(FIRST_SUN)));

/**
 * How much light of the lanterns comes to a place (metres). `normal`: which way the surface looks
 * (left out: it looks everywhere, as mist does); `soft`: how far light reaches round it.
 */
export function lampPower(g: Garden, m: V3, normal?: V3, soft: F | number = 0, reach = 1): F {
  let sum: F = float(0);
  LANTERNS.forEach((lantern, i) => {
    const way = v3(vec3(...FIRES[i]!).sub(m));
    const far2 = f(dot(way, way).max(0.02));
    const fall = f(float(lantern.power).div(far2.div((lantern.reach * reach) ** 2).add(1)));
    const wrap = f(float(0).add(soft));
    const on = normal ? f(max(dot(normal, way.div(sqrt(far2))).add(wrap).div(wrap.add(1)), 0)) : f(float(1));
    sum = f(sum.add(fall.mul(on).mul(f(g.fire[i]!))));
  });
  return f(sum.mul(f(g.lamps)));
}
export const lampLight = (g: Garden, m: V3, normal?: V3, soft: F | number = 0, reach = 1): V3 => v3(g.light.color.lamp.mul(lampPower(g, m, normal, soft, reach)));
/** The colour of that light on petals: close to the fire they are golden, further off they are pink. */
const petalFire = (g: Garden, power: F): V3 => v3(mix(g.light.color.blush, g.light.color.lamp.mul(0.42), smoothstep(0.35, 1.5, power).mul(0.6)));
export function lampOnPetals(g: Garden, m: V3, reach = 1): V3 {
  const power = lampPower(g, m, undefined, 0, reach);
  return v3(petalFire(g, power).mul(power));
}

/** The glow a lantern's light leaves in the mist along a line of sight of `far` metres (worked out exactly for even mist). */
export function lampGlow(g: Garden, dir: V3, far: F): V3 {
  let sum: F = float(0);
  LANTERNS.forEach((lantern, i) => {
    const [x, y, z] = FIRES[i]!;
    const from = vec3(EYE_M[0] - x, EYE_M[1] - y, EYE_M[2] - z);
    const b = f(dot(dir, from));
    const s = f(float(1).div(sqrt(f(float((EYE_M[0] - x) ** 2 + (EYE_M[1] - y) ** 2 + (EYE_M[2] - z) ** 2).sub(b.mul(b)).max(0.004)))));
    // Mist swallows light as well: a few metres beside a lantern nothing is left of it.
    const near = f(s.mul(s).div(s.mul(s).add(1 / 14)));
    sum = f(sum.add(s.mul(atan(far.add(b).mul(s)).sub(atan(b.mul(s)))).mul(near).mul(lantern.power).mul(f(g.fire[i]!))));
  });
  return v3(g.light.color.lamp.mul(sum).mul(f(g.lamps)));
}

/** A line of sight in the garden: where it ends (metres), how far that is, and which way it goes. */
export interface Seen {
  readonly at: V3;
  readonly far: F;
  readonly dir: V3;
}
export function seenAt(at: V3): Seen {
  const m = metres(at);
  const from = v3(m.sub(vec3(...EYE_M)));
  const far = f(length(from));
  return { at: m, far, dir: v3(from.div(far)) };
}

/** The gaps between the trees, seen from below: streaks that run out from the sun while it stands low. */
function sunRays(g: Garden, dir: V3, into: F): F {
  const sun = sunDir(g);
  const right = v3(normalize(cross(sun, vec3(0, 1, 0))));
  const above = v3(cross(right, sun));
  const over = f(dot(dir, above));
  // 0 straight below the sun.
  const angle = f(atan(dot(dir, right), over.negate()));
  const gaps = f(bakedNoise(v3(vec3(angle.mul(2.3), 6.5, g.time.mul(0.021)))).add(bakedNoise(v3(vec3(angle.mul(6.4), 1.5, g.time.mul(0.034)))).mul(0.55)));
  // They come through the crowns of the trees and go down: none before it stands over them, none above it.
  const low = f(smoothstep(FIRST_SUN - 1.4, FIRST_SUN + 1.8, g.sunUp).mul(smoothstep(27, 13, g.sunUp)).mul(smoothstep(0.03, -0.1, over)));
  return f(smoothstep(-0.08, 0.6, gaps).mul(into.pow(5)).mul(low).mul(0.92));
}

/**
 * The air between the eye and a place: a thin haze that parts what is near from what is far, mist
 * that lies in sheets over the pond and between the trees, and the glow of the lanterns in it.
 */
export function inGarden(g: Garden, color: V3, p: Seen, lamps = 1): V3 {
  const c = g.light.color;
  const point = { far: p.far, high: f(p.at.y.max(0)) };
  const into = f(dot(p.dir, sunDir(g)).max(0));
  const rise = f(smoothstep(-3, 6, g.sunUp));
  const warm = v3(c.sun.mul(into.pow(9)).mul(rise));
  const haze = throughHaze(point, OVER, 0, f(g.mist.mul(1.5).add(0.9)), 90);
  let out = v3(mix(c.haze.add(warm.mul(0.16)), color, haze));
  const q = vec3(p.at.x.add(g.wind.x).div(34), g.time.mul(0.018), p.at.z.add(g.wind.y).div(34));
  const sheets = f(bakedNoise(v3(q)).mul(0.9).add(bakedNoise(v3(q.mul(2.9).add(1.7))).mul(0.45)).add(0.5).max(0.03));
  const low = throughHaze(point, OVER, 0, f(sheets.mul(g.mist).mul(26)), 3.4);
  // In the mist the sun stands as rays: the light that finds its way between the trees.
  const lit = v3(c.mist.add(warm.mul(0.36)).add(c.sun.mul(sunRays(g, p.dir, into)).mul(0.62)));
  out = v3(mix(lit, out, clamp(low, 0, 1)));
  return v3(out.add(lampGlow(g, p.dir, p.far).mul(f(g.mist.mul(0.016).add(0.006)).mul(lamps))));
}

export interface Surface {
  readonly albedo: V3;
  readonly normal: V3;
  /** Its place in the world. */
  readonly at: V3;
  /** How far light reaches round what is not solid (moss, needles), 0..1. */
  readonly soft?: F | number;
  /** Share of the sky, and of the sun, that is over it. */
  readonly open?: F | number;
  readonly sunny?: F | number;
  /** Times the light of the lanterns. */
  readonly lamps?: F | number;
  /** Share of it that is petals, which take the light of the fire as petals do. */
  readonly petals?: F;
}

/** What falls on a surface of the garden, and the air before it. */
export function gardenLit(g: Garden, s: Surface): V3 {
  const c = g.light.color;
  const seen = seenAt(s.at);
  const wrap = f(float(0).add(s.soft ?? 0));
  const on = (d: V3): F => f(max(dot(s.normal, d).add(wrap).div(wrap.add(1)), 0));
  const sun = v3(c.sun.mul(on(sunDir(g))).mul(sunOver(g)).mul(float(0).add(s.sunny ?? 1)));
  const moon = v3(c.moon.mul(on(moonDir())));
  const sky = v3(c.sky.mul(s.normal.y.mul(0.35).add(0.65)).mul(float(0).add(s.open ?? 1)));
  const power = lampPower(g, seen.at, s.normal, f(wrap.add(0.12)));
  const fire = s.petals ? v3(mix(c.lamp, petalFire(g, power).mul(1.5), s.petals)) : c.lamp;
  const lamps = v3(fire.mul(power).mul(float(0).add(s.lamps ?? 1)));
  return inGarden(g, v3(s.albedo.mul(sun.add(moon).add(sky).add(lamps))), seen);
}

/** The wind at a place (metres): how far it leans what hangs there, to the left (radians), and a second number that is not in step with it. */
export function windAt(g: Garden, m: V3, world: V3): V2 {
  const q = v3(vec3(m.x.add(g.time.mul(1.5)).div(9), g.time.mul(0.11), m.z.div(9)));
  const slow = f(bakedNoise(q));
  const quick = f(bakedNoise(v3(q.mul(3.1).add(vec3(g.time.mul(0.3), 5, 2)))));
  const gust = f(clearFrontMotion(world).mul(0.34));
  const still = f(slow.mul(0.13).add(quick.mul(0.07)).add(0.05).mul(f(g.breeze)));
  const storm = f(g.storm.mul(slow.mul(0.34).add(quick.mul(0.3)).add(0.62)));
  return v2(vec3(still.add(gust.mul(quick.mul(0.6).add(1))).add(storm), quick.mul(f(g.breeze).mul(0.08).add(gust.mul(0.2)).add(g.storm.mul(0.22))), 0).xy);
}

/** The light a QUAD sends through the crown, `far` metres from its heart. */
export function running(g: Garden, far: F): F {
  const off = f(far.sub(g.runAt).div(1.5));
  return f(off.greaterThan(0).select(exp(off.mul(off).mul(-3)), exp(off.mul(0.42))).mul(g.run));
}

/** 0 straight ahead, where the board stands .. 1 at the sides. */
export const sideOf = (dir: V3, from = 7, to = 24): F => f(smoothstep(from * RAD, to * RAD, abs(atan(dir.x, dir.z.negate()))));

/** The unit vector of a direction written in plain numbers. */
export const unit = (x: number, y: number, z: number): V3 => {
  const d = new Vector3(x, y, z).normalize();
  return v3(vec3(d.x, d.y, d.z));
};
export { normalize };
