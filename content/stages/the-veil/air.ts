import { Matrix4, Vector2, Vector3, Vector4, type Node } from 'three/webgpu';
import { abs, atan, cos, dot, exp, float, length, max, min, mix, normalize, sin, smoothstep, sqrt, uniform, uniformArray, vec2, vec3 } from 'three/tsl';
import { LakeRings, bakedNoise, overTheLand, throughHaze, type EnvFrame, type EnvironmentContext, type GroundField, type HourColors } from '@prismfall/sdk';
import { MIST, SUN_AT, SUN_UP, along, hours, type HourName } from './hours';
import { EYE, LANTERNS, MOON, OVER, SCALE, WATER } from './place';

/**
 * What all layers of The Veil share: the hour and its light, the mist and how far it has cleared, the
 * lights over the water, and the rings the giant's steps send over it. Whichever layer updates first
 * in a frame moves it on.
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
type U1 = ReturnType<typeof _u1>;
const _u3 = (x = 0, y = 0, z = 0) => uniform(new Vector3(x, y, z));
type U3 = ReturnType<typeof _u3>;

/** Rings of the giant's steps at once; how fast they run (metres a second), how long they last (seconds) and how far their waves are apart (metres). */
export const WAKES = { most: 8, speed: 6.4, life: 9, wave: 2.6 } as const;
/** How far a front of clear air runs in a second (metres), and how long the mist stays away. */
export const CLEARING = { speed: 46, line: 5.2, four: 9 } as const;
/** What a QUAD does to the lights: seconds in which they rise and fly to him, in which they stay, and in which they go home. */
export const CROWN = { come: 3.2, stay: 4.6, leave: 4 } as const;

export interface Wood {
  users: number;
  readonly time: U1;
  /** 0 night .. 1 day. */
  readonly day: U1;
  readonly sunUp: U1;
  readonly sunAt: U1;
  readonly light: HourColors<HourName>;
  /** How thick the mist is (1 as at night), and what the music makes of it. */
  readonly mist: U1;
  mistGain: number;
  /** How bright the mist shines round the moon or the sun; the music leads it. */
  readonly glow: U1;
  /** Metres the air has carried the mist. */
  readonly wind: V2 & { value: Vector2 };
  /** Clear air after a line: how far it has come (metres) and how much of the mist is gone behind its front (0..1). */
  readonly front: U1;
  readonly gone: U1;
  clearAge: number;
  clearPower: number;
  clearLong: number;
  /** The lights that shine on what is round them: where they are (the world's units) and how strong. The last is what he carries in his antlers: a few always, all of them after a QUAD. */
  readonly lamps: readonly U3[];
  readonly power: readonly U1[];
  /** All of them; the music leads them. */
  readonly lampAll: U1;
  lampGain: number;
  /** How a landing makes them flare, 0..1, and where (x of the world). */
  readonly flare: U1;
  readonly flareAt: U1;
  /** Seconds since a QUAD called the lights (CROWN), and how far they are on their way to him: 0 at home .. 1 in his antlers. */
  crownAge: number;
  readonly gather: U1;
  readonly crowned: U1;
  /** How bright the few lights are that he always carries: the moon outshines them, away from it one sees him by them. */
  readonly carried: U1;
  /** His head in the world, for the lights that sit in his antlers. */
  readonly head: ReturnType<typeof _um>;
  /** The rings of his steps: x, z (metres), when, how hard. */
  readonly wakes: readonly Vector4[];
  readonly wakesNode: Node;
  nextWake: number;
  /** The rings of the landings, for what floats over the water. */
  readonly rings: LakeRings;
  lastTime: number;
  readonly reduced: boolean;
}
const _um = () => uniform(new Matrix4());

const woods = new WeakMap<GroundField, Wood>();

export function woodOf(ctx: EnvironmentContext): Wood {
  const known = woods.get(ctx.ground);
  if (known) {
    known.users++;
    return known;
  }
  const wakes = Array.from({ length: WAKES.most }, () => new Vector4(0, 0, -999, 0));
  const g: Wood = {
    users: 1,
    time: _u1(),
    day: _u1(1),
    sunUp: _u1(17),
    sunAt: _u1(28),
    light: hours(),
    mist: _u1(1),
    mistGain: 1,
    glow: _u1(1),
    wind: uniform(new Vector2()) as unknown as Wood['wind'],
    front: _u1(),
    gone: _u1(),
    clearAge: Infinity,
    clearPower: 0,
    clearLong: 1,
    lamps: [...LANTERNS, null].map(() => _u3(0, WATER, 0)),
    power: [...LANTERNS, null].map(() => _u1()),
    lampAll: _u1(1),
    lampGain: 1,
    flare: _u1(),
    flareAt: _u1(),
    crownAge: Infinity,
    gather: _u1(),
    crowned: _u1(),
    carried: _u1(),
    head: _um(),
    wakes,
    wakesNode: uniformArray(wakes, 'vec4') as unknown as Node,
    nextWake: 0,
    rings: new LakeRings(),
    lastTime: -1,
    reduced: ctx.quality.reducedMotion,
  };
  g.light.set(1);
  woods.set(ctx.ground, g);
  return g;
}

export function releaseWood(ctx: EnvironmentContext): void {
  const g = woods.get(ctx.ground);
  if (g && --g.users <= 0) woods.delete(ctx.ground);
}

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Where a wandering light is after `t` seconds (metres): it never stands still and never comes back the same way. */
export function strayed(i: number, t: number): readonly [x: number, high: number, ahead: number] {
  const l = LANTERNS[i]!;
  const own = i * 2.17 + 0.6;
  return [
    l.x + l.stray * (0.62 * Math.sin(t * 0.17 + own) + 0.38 * Math.sin(t * 0.41 + own * 3)),
    l.high + 0.32 * Math.sin(t * 0.53 + own * 2) + 0.12 * Math.sin(t * 1.3 + own),
    l.ahead + l.stray * (0.62 * Math.cos(t * 0.13 + own * 1.7) + 0.38 * Math.sin(t * 0.37 + own * 5)),
  ];
}

/** Clear air some seconds after a clear: how far its front has come (metres) and how much of the mist is gone behind it. */
export function clearingAt(age: number, power: number, long: number): { readonly front: number; readonly gone: number } {
  if (!(age >= 0 && age < long)) return { front: 0, gone: 0 };
  return { front: age * CLEARING.speed, gone: power * smooth(0, 0.25, age) * smooth(long, long * 0.42, age) };
}

/** How far the lights are on their way to him some seconds after a QUAD: 0 at home, 1 in his antlers. */
export function gatheredAt(age: number): number {
  if (!(age >= 0)) return 0;
  const { come, stay, leave } = CROWN;
  return smooth(0, come, age) * smooth(come + stay + leave, come + stay, age);
}

/** How bright his few lights burn when his head is so many degrees to the right: not at all before the moon, nor behind the board, where nothing bright may move. */
export const carriedAt = (deg: number): number => smooth(6, 15, Math.abs(deg - MOON.at)) * smooth(7, 13, Math.abs(deg));

/** A front of clear air sets out from the board. */
export function clearAir(g: Wood, power: number, long: number): void {
  if (g.clearAge < g.clearLong && g.gone.value > power) return;
  g.clearAge = 0;
  g.clearPower = power;
  g.clearLong = long;
}

/** A ring on the water from one of his steps (metres). */
export function wake(g: Wood, x: number, ahead: number, strength: number): void {
  g.wakes[g.nextWake]!.set(x, ahead, g.time.value, strength);
  g.nextWake = (g.nextWake + 1) % WAKES.most;
}

export function tick(ctx: EnvironmentContext, g: Wood, frame: EnvFrame): void {
  if (frame.time === g.lastTime) return;
  g.lastTime = frame.time;
  const dt = Math.min(frame.dt, 0.1);
  const t = (g.time.value += dt);
  const day = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
  g.day.value = day;
  g.sunUp.value = along(SUN_UP, day);
  g.sunAt.value = along(SUN_AT, day);
  g.light.set(day);
  g.mist.value = along(MIST, day) * Math.max(0.2, g.mistGain);
  g.wind.value.x += dt * 0.62;
  g.wind.value.y += dt * 0.17;
  const events = ctx.uniforms.worldEvents.value;
  g.clearAge += dt;
  const clearing = clearingAt(g.clearAge, g.clearPower, g.clearLong);
  g.front.value = clearing.front;
  g.gone.value = clearing.gone * (0.4 + 0.6 * events);
  g.crownAge += dt;
  g.gather.value = gatheredAt(g.crownAge) * events;
  g.flare.value *= Math.exp(-dt / 0.55);
  g.lampAll.value = Math.max(0, g.lampGain);
  LANTERNS.forEach((l, i) => {
    const [x, high, ahead] = strayed(i, g.reduced ? t * 0.35 : t);
    g.lamps[i]!.value.set(EYE.x + x * SCALE, WATER + high * SCALE, EYE.z - ahead * SCALE);
    const near = Math.exp(-(((g.lamps[i]!.value.x - g.flareAt.value) / 34) ** 2));
    // They burn like something alive: swelling, sinking, never out.
    const breath = g.reduced ? 1 : 0.84 + 0.16 * Math.sin(t * 0.9 + i * 1.9) + 0.05 * Math.sin(t * 5.3 + i * 4);
    g.power[i]!.value = l.power * breath * (1 + 1.5 * g.flare.value * near) * (1 - 0.85 * g.gather.value);
  });
  // What he carries: a few of them; after a QUAD the crown, all lights together.
  const crown = g.power[LANTERNS.length]!;
  const full = smooth(0.7, 1, g.gather.value);
  g.crowned.value = full;
  const at = g.lamps[LANTERNS.length]!.value.set(0, 2.05, 0.72).applyMatrix4(g.head.value);
  g.carried.value = carriedAt((Math.atan2(at.x - EYE.x, EYE.z - at.z) * 180) / Math.PI);
  crown.value = (3.4 * g.carried.value * (1 - full) + 26 * full) * (g.reduced ? 1 : 1 + 0.06 * Math.sin(t * 2.1));
  g.rings.step(dt);
}

// ---- The shaders' side

const RAD = Math.PI / 180;
/** The way to something that stands so many degrees to the right and so many over a level horizon. */
const toward = (at: F, up: F): V3 => v3(vec3(sin(at.mul(RAD)).mul(cos(up.mul(RAD))), sin(up.mul(RAD)), cos(at.mul(RAD)).mul(cos(up.mul(RAD))).negate()));
export const sunDir = (g: Wood): V3 => toward(f(g.sunAt), f(g.sunUp));
export const moonDir = (): V3 => toward(f(float(MOON.at)), f(float(MOON.up)));
/** 0 while the moon is the light of the wood .. 1 when the sun is. */
export const dawned = (g: Wood): F => f(smoothstep(0.24, 0.42, g.day));
/** Where the mist is brightest. */
export const lightDir = (g: Wood): V3 => v3(normalize(mix(moonDir(), sunDir(g), dawned(g))));

/** A place of the world in metres: x to the right, y over the water, z towards the viewer. */
export const metres = (at: V3): V3 => v3(at.sub(vec3(EYE.x, WATER, EYE.z)).div(SCALE));

/** The colour of the mist in a direction: what comes out of it when one looks into nothing else. */
export function mistColour(g: Wood, dir: V3): V3 {
  const c = g.light.color;
  const into = f(dot(dir, lightDir(g)).max(0));
  // Under the light it is brighter than over it: there lies more mist.
  const wide = f(into.pow(5).mul(0.34).add(into.pow(22).mul(0.42)));
  const close = f(into.pow(150).mul(0.5));
  const low = f(smoothstep(0.42, -0.02, dir.y).mul(0.45).add(0.55));
  // The light takes the place of the blue instead of lying over it, by way of a colour of its own.
  const share = f(wide.mul(1.08).mul(g.glow).clamp(0, 1).mul(2));
  return v3(mix(mix(v3(c.mist.mul(low)), c.between, share.min(1)), c.halo, share.sub(1).max(0)).add(c.heart.mul(close.mul(g.glow))));
}

/** A line of sight: where it ends (metres), how far that is, and which way it goes. */
export interface Seen {
  readonly at: V3;
  readonly far: F;
  readonly dir: V3;
}
export function seenAt(at: V3): Seen {
  const m = metres(at);
  const from = v3(m.sub(vec3(0, OVER, 0)));
  const far = f(length(from));
  return { at: m, far, dir: v3(from.div(far)) };
}

/** Height (metres) in which the mist gets thinner, and what a kilometre of it takes away at night. */
const TALL = 30;
const THICK = 8.8;

/** How much light comes through the mist from a place: 1 close by, 0 far off. A front of clear air takes the mist away as far as it has come. */
export function through(g: Wood, p: Pick<Seen, 'at' | 'far'>): F {
  const left = f(p.far.sub(min(p.far, g.front).mul(g.gone)));
  return throughHaze({ far: left, high: f(p.at.y.max(0)) }, OVER, 0, f(g.mist.mul(THICK)), TALL);
}
/** The same for the sky, `up` (a sine) over the horizon. */
export function throughSky(g: Wood, up: F): F {
  const clear = f(g.gone.mul(smoothstep(20, 160, g.front)).mul(0.75).oneMinus());
  return f(exp(g.mist.mul(clear).mul((-THICK / 1000) * TALL * 0.92).div(max(up, 0.004))));
}

/** How the lights over the water glow in the mist along a line of sight of `far` metres (worked out exactly for even mist). */
export function lampGlow(g: Wood, dir: V3, far: F): V3 {
  let sum: F = float(0);
  g.lamps.forEach((lamp, i) => {
    const crown = i === LANTERNS.length;
    const from = v3(vec3(0, OVER, 0).sub(metres(v3(lamp))));
    const b = f(dot(dir, from));
    const off2 = f(dot(from, from).sub(b.mul(b)).max(0.05));
    const s = f(float(1).div(sqrt(off2)));
    // A few metres beside a small light nothing is left of it.
    const near = f(float(1).div(off2.div(crown ? 90 : 7).add(1)));
    const path = f(s.mul(atan(far.add(b).mul(s)).sub(atan(b.mul(s)))).mul(near));
    // The mist before it dims it.
    const there = f(exp(b.negate().mul(-0.008)));
    sum = f(sum.add(path.mul(there).mul(f(g.power[i]!)).mul(crown ? 0.05 : 0.085)));
  });
  return v3(g.light.color.lamp.mul(sum).mul(f(g.lampAll)));
}

/** The air before a place: mist that takes its colour, low mist over the water in drifts, and the lights in it. */
export function inMist(g: Wood, color: V3, p: Seen, lamps = 1): V3 {
  const veil = mistColour(g, p.dir);
  let out = v3(mix(veil, color, through(g, p)));
  const q = vec3(p.at.x.sub(g.wind.x).div(26), g.time.mul(0.02), p.at.z.add(g.wind.y).div(26));
  const drift = f(bakedNoise(v3(q)).mul(0.95).add(bakedNoise(v3(q.mul(2.7).add(3.1))).mul(0.5)).add(0.42).max(0.02));
  const left = f(p.far.sub(min(p.far, g.front).mul(g.gone)));
  const low = throughHaze({ far: left, high: f(p.at.y.max(0)) }, OVER, 0, f(drift.mul(g.mist).mul(24)), 1.7);
  out = v3(mix(v3(veil.mul(1.08)), out, low));
  return v3(out.add(lampGlow(g, p.dir, p.far).mul(lamps)));
}

export interface Surface {
  readonly albedo: V3;
  readonly normal: V3;
  /** Its place in the world. */
  readonly at: V3;
  /** How far light reaches round it, 0..1. */
  readonly soft?: F | number;
  /** Share of the sky that is over it. */
  readonly open?: F | number;
  /** Light of its own, before the mist. */
  readonly glow?: V3;
  /** Times the lights over the water. */
  readonly lamps?: F | number;
}

/** What the lights over the water give a surface. */
export function lampLight(g: Wood, m: V3, normal: V3, soft: F | number = 0): V3 {
  let sum: F = float(0);
  g.lamps.forEach((lamp, i) => {
    const crown = i === LANTERNS.length;
    const way = v3(metres(v3(lamp)).sub(m));
    const far2 = f(dot(way, way).max(0.12));
    const wrap = f(float(0.12).add(soft));
    const on = f(max(dot(normal, way.div(sqrt(far2))).add(wrap).div(wrap.add(1)), 0));
    sum = f(sum.add(on.mul(f(g.power[i]!)).div(far2.div(crown ? 60 : 5.5).add(1))));
  });
  return v3(g.light.color.lamp.mul(sum).mul(f(g.lampAll)));
}

/** What falls on a surface of the wood, and the mist before it. */
export function veilLit(g: Wood, s: Surface): V3 {
  const c = g.light.color;
  const seen = seenAt(s.at);
  const wrap = f(float(0).add(s.soft ?? 0));
  const on = (d: V3): F => f(max(dot(s.normal, d).add(wrap).div(wrap.add(1)), 0));
  const sun = v3(c.sun.mul(on(sunDir(g))).mul(overTheLand(f(g.sunUp), f(float(1)))));
  const moon = v3(c.moon.mul(on(moonDir())));
  const sky = v3(c.sky.mul(s.normal.y.mul(0.3).add(0.7)).mul(float(0).add(s.open ?? 1)));
  const lamps = v3(lampLight(g, seen.at, s.normal, s.soft ?? 0).mul(float(0).add(s.lamps ?? 1)));
  let light = v3(s.albedo.mul(sun.add(moon).add(sky).add(lamps)));
  if (s.glow) light = v3(light.add(s.glow));
  return inMist(g, light, seen);
}

/** How the rings of his steps lean the water at a place of the world (right, towards the viewer). */
export function wakeSlope(g: Wood, at: V3): V2 {
  const m = v2(vec2(at.x.sub(EYE.x), at.z.sub(EYE.z)).div(SCALE));
  let sum: V2 = v2(vec2(0, 0));
  for (let i = 0; i < WAKES.most; i++) {
    const ring = (g.wakesNode as unknown as { element(i: number): V4 }).element(i);
    const age = f(g.time.sub(ring.z).max(0));
    const way = v2(m.sub(vec2(ring.x, ring.y.negate())));
    const r = f(length(way).max(0.1));
    const off = f(r.sub(age.mul(WAKES.speed)));
    const wide = f(age.mul(0.7).add(2.4));
    const band = exp(off.mul(off).div(wide.mul(wide)).negate());
    const left = exp(age.div(-WAKES.life)).mul(ring.w).div(sqrt(r.div(26).add(1)));
    sum = v2(sum.add(way.div(r).mul(cos(off.mul((2 * Math.PI) / WAKES.wave))).mul(band).mul(left)));
  }
  return sum;
}

/** 0 straight ahead, where the board stands .. 1 at the sides. */
export const sideOf = (dir: V3, from = 7.5, to = 20): F => f(smoothstep(from * RAD, to * RAD, abs(atan(dir.x, dir.z.negate()))));
