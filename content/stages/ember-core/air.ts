import { Vector2, Vector3, Vector4, type Node } from 'three/webgpu';
import { abs, atan, cameraPosition, dot, exp, float, length, max, mix, smoothstep, uniform, uniformArray, vec2, vec3 } from 'three/tsl';
import { bakedNoise, noiseAt, towards, type EnvFrame, type EnvironmentContext, type GroundField, type HourColors } from '@prismfall/sdk';
import { CLOUDS, FIRE_BY, SUN_UP, along, hours, type HourName } from './hours';
import { CAMERA, COS, GROUND, LAVA, SIN, SUN, VENTS, VIEW, inWorld } from './place';

/**
 * What all layers of Ember Core share: the hour, how hot the lava is and how far it has run, how high the
 * fountains stand (and stood a while ago, for what they threw then is still in the air), and the surges of
 * fresh lava on their way from the vents. Whichever layer updates first in a frame moves it on.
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

/** Metres a second a second. */
export const GRAVITY = 9.81;
/** Metres each vent throws its lava when nothing else happens. */
export const HEIGHT = [12, 10, 19] as const;
/** How long the height of the fountains is remembered: so many notes, so many a second. */
export const NOTES = 96;
export const RATE = 10;
/** Surges and rings that can be on their way at once. */
const SURGES = 4;
const RINGS = 5;
/** What a ring of heat does: metres a second it runs, and seconds it lasts. */
export const RING = { speed: 11, life: 1.7 } as const;

/** One lift of the fountains: seconds since it began, how much it adds, how long it stands. */
interface Lift {
  age: number;
  readonly power: number;
  readonly long: number;
}

export interface Volcano {
  users: number;
  readonly time: U1;
  /** 0 night .. 1 day. */
  readonly day: U1;
  readonly sunUp: U1;
  readonly light: HourColors<HourName>;
  readonly clouds: U1;
  /** Metres the wind has carried the clouds and the smoke. */
  readonly wind: ReturnType<typeof _wind>;
  /** Seconds the lava has run (faster in loud music), and how hot it is: 1 as it was that morning. */
  readonly run: U1;
  readonly heat: U1;
  /** How much brighter or darker everything that glows is seen at this hour. */
  readonly seen: U1;
  /** Fresh lava on its way: when it left the vents, how strong it is, seconds it takes to the last lobe, how long its tail is. */
  readonly surges: Vector4[];
  readonly surge: ReturnType<typeof uniformArray>;
  nextSurge: number;
  /** Rings of heat round where a piece has landed: a place of the world, when, how strong. */
  readonly rings: Vector4[];
  readonly ring: ReturnType<typeof uniformArray>;
  nextRing: number;
  /** How high the three fountains stand (metres) and how far the fissure between them is open: now, and a tenth of a second ago, and so on. */
  readonly notes: Vector4[];
  readonly note: ReturnType<typeof uniformArray>;
  written: number;
  readonly now: Vector4;
  readonly lifts: Lift[];
  /** Seconds since the fissure has torn open, or Infinity. */
  openAge: number;
  open: number;
  /** The light of every group just now: the cone with its fountains, the near streams, the far lobes. */
  readonly glow: readonly U3[];
  /** What the clouds and the smoke get of it. */
  readonly above: U3;
  /** What the music makes of the heat, the fountains and the speed of the lava. */
  heatGain: number;
  fountainGain: number;
  pace: number;
  lastTime: number;
  readonly reduced: boolean;
}
const _wind = () => uniform(new Vector2());

const volcanoes = new WeakMap<GroundField, Volcano>();

export function volcanoOf(ctx: EnvironmentContext): Volcano {
  const known = volcanoes.get(ctx.ground);
  if (known) {
    known.users++;
    return known;
  }
  const many = (n: number, w = 0): Vector4[] => Array.from({ length: n }, () => new Vector4(0, 0, 0, w));
  const surges = Array.from({ length: SURGES }, () => new Vector4(-1000, 0, 1, 1));
  const rings = Array.from({ length: RINGS }, () => new Vector4(0, 0, -1000, 0));
  const notes = many(NOTES);
  for (const n of notes) n.set(...HEIGHT, 0);
  const volcano: Volcano = {
    users: 1,
    time: _u1(20),
    day: _u1(1),
    sunUp: _u1(17),
    light: hours(),
    clouds: _u1(0.5),
    wind: _wind(),
    run: _u1(),
    heat: _u1(1),
    seen: _u1(1),
    surges,
    surge: uniformArray(surges, 'vec4'),
    nextSurge: 0,
    rings,
    ring: uniformArray(rings, 'vec4'),
    nextRing: 0,
    notes,
    note: uniformArray(notes, 'vec4'),
    written: 20 * RATE,
    now: new Vector4(...HEIGHT, 0),
    lifts: [],
    openAge: Infinity,
    open: 0,
    glow: [_u3(), _u3(), _u3()],
    above: _u3(),
    heatGain: 1,
    fountainGain: 1,
    pace: 1,
    lastTime: -1,
    reduced: ctx.quality.reducedMotion,
  };
  volcano.light.set(1);
  volcanoes.set(ctx.ground, volcano);
  return volcano;
}

export function releaseVolcano(ctx: EnvironmentContext): void {
  const volcano = volcanoes.get(ctx.ground);
  if (volcano && --volcano.users <= 0) volcanoes.delete(ctx.ground);
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How much one lift of a fountain adds after some seconds: it rises at once and sinks slowly. */
export const lifted = (age: number, long: number): number => (age < 0 ? 0 : smooth(0, 0.14, age) * Math.exp(-Math.max(0, age - 0.14) / long));

/** Lets the fountains jump: `power` times their own height more, for about `long` seconds. */
export function lift(g: Pick<Volcano, 'lifts'>, power: number, long: number): void {
  g.lifts.push({ age: 0, power, long });
  if (g.lifts.length > 5) g.lifts.shift();
}
/** Sends fresh lava down from the vents; it reaches the last lobe after `seconds`. */
export function send(g: Pick<Volcano, 'surges' | 'nextSurge' | 'time'>, strength: number, seconds: number, tail = 0.3): void {
  g.surges[g.nextSurge]!.set(g.time.value, strength, seconds, tail);
  g.nextSurge = (g.nextSurge + 1) % SURGES;
}
/** A ring of heat in the crust, from a place of the world. */
export function touch(g: Pick<Volcano, 'rings' | 'nextRing' | 'time'>, x: number, z: number, strength: number): void {
  g.rings[g.nextRing]!.set(x, z, g.time.value, strength);
  g.nextRing = (g.nextRing + 1) % RINGS;
}
/** Seconds the fissure stays open after a QUAD. */
export const OPEN = 6.5;
/** How far it is open some seconds after it tore. */
export const tornAt = (age: number): number => (age < 0 || age >= OPEN ? 0 : smooth(0, 0.35, age) * smooth(OPEN, 2.6, age));

export function tick(ctx: EnvironmentContext, g: Volcano, frame: EnvFrame): void {
  if (frame.time === g.lastTime) return;
  g.lastTime = frame.time;
  const dt = Math.min(frame.dt, 0.1);
  g.time.value += dt;
  const t = g.time.value;
  const day = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
  g.day.value = day;
  g.sunUp.value = along(SUN_UP, day);
  g.light.set(day);
  g.clouds.value = along(CLOUDS, day);
  g.seen.value = along(FIRE_BY, day);
  g.wind.value.x += dt * 3.4;
  g.wind.value.y += dt * 1.2;
  const calm = g.reduced ? 0.35 : 1;
  g.run.value += dt * g.pace * calm;
  g.heat.value = g.heatGain;
  const events = ctx.uniforms.worldEvents.value;

  // ---- The fountains: each breathes on its own, and jumps with what the player does
  let more = 0;
  for (const l of g.lifts) {
    l.age += dt;
    more += lifted(l.age, l.long) * l.power;
  }
  while (g.lifts.length > 0 && g.lifts[0]!.age > g.lifts[0]!.long * 6) g.lifts.shift();
  g.openAge += dt;
  g.open = tornAt(g.openAge) * events * (g.reduced ? 0.5 : 1);
  const heights = HEIGHT.map((h, i) => {
    // Blobs that burst one after the other: a fountain never stands still.
    const own = 1 + calm * (0.34 * noiseAt(t * 0.55, i * 5.7, 0.5) + 0.3 * noiseAt(t * 1.9, i * 3.1, 4.5) + 0.12 * noiseAt(t * 5.3, i * 7.9, 9.5));
    return h * Math.max(0.35, own) * g.fountainGain * (1 + more * events * calm * 0.8) + g.open * [22, 20, 30][i]!;
  });
  g.now.set(heights[0]!, heights[1]!, heights[2]!, g.open);
  for (const last = Math.floor(t * RATE); g.written <= last; g.written++) g.notes[g.written % NOTES]!.copy(g.now);

  // ---- What it all gives in light
  const tall = heights.reduce((sum, h, i) => sum + h / HEIGHT[i]!, 0) / 3;
  const surging = (from: number, to: number): number => {
    let sum = 0;
    for (const s of g.surges) {
      const front = (t - s.x) / s.z;
      sum += s.y * smooth(from - 0.06, (from + to) / 2, front) * smooth(to + s.w * 2.2, to, front);
    }
    return sum;
  };
  const by = g.seen.value;
  const flicker = 1 + calm * 0.07 * noiseAt(t * 3.1, 2.5, 6.5);
  const set = (i: number, power: number, green: number, blue: number): void => {
    g.glow[i]!.value.set(power, power * green, power * blue);
  };
  // Higher fountains are hotter light: more yellow in it. What rock throws on rock is a deep red all the same.
  const cone = (0.5 + 0.5 * Math.min(6, tall)) * flicker * g.heatGain * by;
  set(0, cone, 0.13 + 0.03 * Math.min(4, tall), 0.012);
  set(1, (1 + surging(0.18, 0.55) * 1.1) * g.heatGain * by, 0.125, 0.01);
  set(2, (1 + surging(0.5, 0.95) * 1.1) * g.heatGain * by, 0.125, 0.01);
  const above = (0.55 + 0.45 * Math.min(6, tall)) * flicker * by;
  g.above.value.set(above, above * 0.12, above * 0.014);
}

// ---- The shaders' side

/** A place of the world on the site: x and z there, metres. */
export const siteAt = (at: V3): V2 => {
  const [dx, dz] = [f(at.x.sub(CAMERA[0])), f(at.z.sub(CAMERA[2]))];
  return v2(vec2(dx.mul(COS).sub(dz.mul(SIN)).add(VIEW.x), dx.mul(SIN).add(dz.mul(COS)).add(VIEW.z)));
};
/** Where a place of the site lies in the pictures of the ground, and in those of the lava. */
export const inGround = (s: V2): V2 => v2(vec2(s.x.sub(GROUND.x0).div(GROUND.size), s.y.sub(GROUND.z0).div(GROUND.size).oneMinus()));
export const inLava = (s: V2): V2 => v2(vec2(s.x.sub(LAVA.x0).div(LAVA.wide), s.y.sub(LAVA.z0).div(LAVA.high).oneMinus()));
/** 1 inside a picture .. 0 at its edge. */
export const within = (uv: V2, soft: number): F => f(smoothstep(0, soft, uv.x).mul(smoothstep(1, 1 - soft, uv.x)).mul(smoothstep(0, soft, uv.y)).mul(smoothstep(1, 1 - soft, uv.y)));

export const sunDir = (g: Volcano): V3 => towards(SUN, f(g.sunUp.max(-2)));

/** What rock of this heat looks like, 0 black .. 1 the white of the vents: a camera sees its red first, then its green, its blue only where it is white-hot. */
export function fire(g: Volcano, heat: F): V3 {
  const e = f(heat.max(0).pow(6).mul(40).mul(g.seen));
  const part = (k: number, most: number): F => f(exp(e.mul(-k)).oneMinus().mul(most));
  return v3(vec3(part(1.25, 1.06), part(0.115, 0.94), part(0.012, 0.8)));
}

/** Fresh lava at a place that a front from the vents reaches after the share `when` (0..1) of its way. */
export function surgeAt(g: Volcano, when: F): F {
  let sum: F = float(0);
  for (let i = 0; i < SURGES; i++) {
    const s = v4(g.surge.element(i));
    const off = f(g.time.sub(s.x).div(s.z).sub(when));
    sum = f(sum.add(off.lessThan(0).select(smoothstep(-0.035, 0, off), exp(off.div(s.w).negate())).mul(s.y)));
  }
  return sum;
}

/** The heat a landing piece has pressed out of the crust, at a place of the world. */
export function ringsAt(g: Volcano, at: V2): F {
  let sum: F = float(0);
  for (let i = 0; i < RINGS; i++) {
    const r = v4(g.ring.element(i));
    const age = f(g.time.sub(r.z).max(0));
    const off = f(length(at.sub(r.xy)).sub(age.mul(RING.speed)).div(age.mul(2.2).add(2.2)));
    // A front, and what it leaves behind it.
    const band = f(off.greaterThan(0).select(exp(off.mul(off).mul(-6)), exp(off.mul(0.9))));
    sum = f(sum.add(band.mul(exp(age.mul(-2.2 / RING.life))).mul(r.w)));
  }
  return sum;
}

/** 0 straight ahead, where the board stands .. 1 at the sides. */
export const sideOf = (dir: V3, from = 7, to = 17): F => f(smoothstep((from * Math.PI) / 180, (to * Math.PI) / 180, abs(atan(dir.x, dir.z.negate()))));

/** The middle of the vents in the world, some metres over them: where the glow in the air comes from. */
export const HEARTH = inWorld((VENTS[0].x + VENTS[2].x) / 2, 38, (VENTS[0].z + VENTS[2].z) / 2);

/** The red light that hangs in the air round the fountains: how much of it one sees in a direction, up to a distance. */
export function glowIn(g: Volcano, dir: V3, far: F): V3 {
  const to = v3(vec3(...HEARTH).sub(cameraPosition));
  const b = f(dot(dir, to));
  const off2 = f(dot(to, to).sub(b.mul(b)).max(1));
  // Along the line of sight past a lamp in even smoke, worked out exactly.
  const s = f(float(1).div(off2.add(260).sqrt()));
  const seen = f(s.mul(atan(far.sub(b).mul(s)).add(atan(b.mul(s)))));
  return v3(v3(g.above).mul(seen.mul(2.1)).mul(mix(float(0.42), 1, sideOf(dir, 6, 20))));
}

/** The air between the eye and a place `far` metres away: smoke that glows by night, blue distance by day. */
export function inAir(g: Volcano, color: V3, at: V3, dir: V3, far: F): V3 {
  const c = g.light.color;
  const clear = f(exp(far.div(-5200)));
  const into = f(dot(dir, sunDir(g)).max(0).pow(5));
  const veil = v3(c.haze.add(c.sun.mul(into.mul(0.12))));
  const smoke = f(bakedNoise(v3(vec3(at.x.add(g.wind.x.mul(0.5)).div(90), at.y.div(40), at.z.add(g.wind.y).div(90)))).mul(0.6).add(0.9));
  return v3(mix(veil, color, clear).add(glowIn(g, dir, far).mul(smoke).mul(0.11)));
}

/** What is too bright to be shown stays in its colour. */
export function shouldered(color: V3, most: number): V3 {
  return v3(color.div(max(color.x, max(color.y, color.z)).div(most).add(1)));
}
