import { Vector4, type Node } from 'three/webgpu';
import { abs, acos, asin, atan, cos, cross, dot, exp, float, length, max, min, mix, normalize, sin, smoothstep, sqrt, uniform, uniformArray, vec2, vec3 } from 'three/tsl';
import type { EnvFrame, EnvironmentContext, GroundField, HourColors } from '@prismfall/sdk';
import { DEW, MIST, SHINE, SUN_UP, along, hours, type HourName } from './hours';
import { EYE, HUB, LENS, LIGHT_AT, OUT, RIGHT, TAUT, UP, behind } from './place';
import { PLUCK, type Swinging } from './swing';

/**
 * What all layers of The Web share: the hour and its light, what the lens makes of a place, the dew,
 * and how the web swings. Whichever layer updates first in a frame moves it on.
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

/** Showers of drops at once: a line loosens some of them, a QUAD all. */
export const FALLS = 3;
/** Seconds a drop falls before it is out of sight, and how long the next one takes to grow in its place. */
export const DROP = { falls: 1.5, grows: 5.5, pull: 46 } as const;
/** How long she shakes the web after a QUAD, and how often a second. */
export const SHAKE = { long: 2.7, beat: 3.3, wide: 1.5 } as const;

export interface Meadow extends Swinging {
  users: number;
  readonly clock: U1;
  /** 0 night .. 1 day. */
  readonly day: U1;
  readonly sunUp: U1;
  readonly light: HourColors<HourName>;
  readonly mist: U1;
  /** How heavy the dew is, 0..1. */
  readonly dew: U1;
  /** How brightly silk and drops take the light; the music leads it by the two gains. */
  readonly shine: U1;
  shineGain: number;
  readonly glitter: U1;
  readonly bellyNode: U1;
  readonly asideNode: U1;
  readonly bounceNode: U1;
  time: number;
  belly: number;
  aside: number;
  bounce: number;
  /** The wind, and what the music makes of it. */
  wind: number;
  readonly plucks: readonly Vector4[];
  readonly plucksNode: Node;
  nextPluck: number;
  /** Showers of drops: when, which share of them, whether they are thrown (1) or only let go (0), and which ones. */
  readonly falls: readonly Vector4[];
  readonly fallsNode: Node;
  nextFall: number;
  /** Seconds since a QUAD made her shake the web. */
  shakeAge: number;
  /** How startled the fireflies are, 0..1: then all of them shine at once, and many more than one saw before. */
  fright: number;
  readonly startled: U1;
  /** How high the stack stands, 0..1. */
  stack: number;
  /** The last thing that touched the web: where in its plane, when, how hard (0..1). She feels it when its wave comes to her. */
  felt: { readonly u: number; readonly v: number; readonly at: number; readonly power: number };
  lastTime: number;
  readonly reduced: boolean;
}

const meadows = new WeakMap<GroundField, Meadow>();

export function meadowOf(ctx: EnvironmentContext): Meadow {
  const known = meadows.get(ctx.ground);
  if (known) {
    known.users++;
    return known;
  }
  const plucks = Array.from({ length: PLUCK.most }, () => new Vector4(0, 0, -999, 0));
  const falls = Array.from({ length: FALLS }, () => new Vector4(-999, 0, 0, 0));
  const g: Meadow = {
    users: 1,
    clock: _u1(),
    day: _u1(1),
    sunUp: _u1(12),
    light: hours(),
    mist: _u1(1),
    dew: _u1(1),
    shine: _u1(1),
    shineGain: 1,
    glitter: _u1(1),
    bellyNode: _u1(),
    asideNode: _u1(),
    bounceNode: _u1(),
    time: 0,
    belly: 0,
    aside: 0,
    bounce: 0,
    wind: 1,
    plucks,
    plucksNode: uniformArray(plucks, 'vec4') as unknown as Node,
    nextPluck: 0,
    falls,
    fallsNode: uniformArray(falls, 'vec4') as unknown as Node,
    nextFall: 0,
    // Long ago (not for ever: a sine of that is no number).
    shakeAge: 1e4,
    fright: 0,
    startled: _u1(),
    stack: 0,
    felt: { u: 0, v: 0, at: -999, power: 0 },
    lastTime: -1,
    reduced: ctx.quality.reducedMotion,
  };
  g.light.set(1);
  meadows.set(ctx.ground, g);
  return g;
}

export function releaseMeadow(ctx: EnvironmentContext): void {
  const g = meadows.get(ctx.ground);
  if (g && --g.users <= 0) meadows.delete(ctx.ground);
}

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Something touches the web at a place of its plane. */
export function pluck(g: Meadow, u: number, v: number, power: number, delay = 0): void {
  g.plucks[g.nextPluck]!.set(u, v, g.time + delay, power * (g.reduced ? 0.3 : 1));
  g.nextPluck = (g.nextPluck + 1) % PLUCK.most;
}

/** A piece comes down on the board: the web behind it feels it there. */
export function touch(g: Meadow, column: number, high: number, power: number): readonly [number, number] {
  const [u, v] = behind(column - 4.5, high);
  pluck(g, u, v, power);
  return [u, v];
}

/** Drops let go: a share of them (0..1), `thrown` 1 flung off, 0 only loosened. */
export function letGo(g: Meadow, share: number, thrown: number, delay = 0): void {
  g.falls[g.nextFall]!.set(g.time + delay, share, thrown, (g.nextFall * 0.371 + g.time * 0.618) % 1);
  g.nextFall = (g.nextFall + 1) % FALLS;
}

/** How hard she shakes, some seconds after a QUAD (0..1). */
export const shaking = (age: number): number => (age >= 0 && age < SHAKE.long ? smooth(0, 0.3, age) * smooth(SHAKE.long, SHAKE.long * 0.42, age) : 0);

export function tick(ctx: EnvironmentContext, g: Meadow, frame: EnvFrame): void {
  if (frame.time === g.lastTime) return;
  g.lastTime = frame.time;
  const dt = Math.min(frame.dt, 0.1);
  const t = (g.time = g.clock.value += dt);
  const day = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
  g.day.value = day;
  g.sunUp.value = along(SUN_UP, day);
  g.light.set(day);
  g.mist.value = along(MIST, day);
  g.dew.value = along(DEW, day);
  g.shine.value = along(SHINE, day) * Math.max(0, g.shineGain);
  g.shakeAge += dt;
  g.fright *= Math.exp(-dt / 2.6);
  g.startled.value += (g.fright - g.startled.value) * Math.min(1, dt * 5);
  const events = ctx.uniforms.worldEvents.value;
  // The air of a still night: it breathes, and never twice the same way.
  const calm = g.reduced ? 0.3 : 1;
  const breath = 0.62 * Math.sin(t * 0.43) + 0.34 * Math.sin(t * 0.79 + 1.3) + 0.14 * Math.sin(t * 1.71 + 0.4);
  const drift = 0.6 * Math.sin(t * 0.31 + 2) + 0.4 * Math.sin(t * 0.67);
  const shake = shaking(g.shakeAge) * events * calm * SHAKE.wide;
  const beat = 2 * Math.PI * SHAKE.beat * g.shakeAge;
  g.belly = (0.55 * breath + 0.15) * g.wind * calm + shake * 1.1 * Math.sin(beat);
  g.aside = 0.3 * drift * g.wind * calm + shake * 0.22 * Math.sin(beat * 0.5);
  g.bounce = 0.1 * breath * g.wind * calm + shake * 0.62 * Math.sin(beat + 0.9);
  g.bellyNode.value = g.belly;
  g.asideNode.value = g.aside;
  g.bounceNode.value = g.bounce;
}

// ---- The shaders' side

const RAD = Math.PI / 180;
export const DAWNED = [0.36, 0.52] as const;
/** 0 while the moon is the light of the meadow .. 1 when the sun is. */
export const dawned = (g: Meadow): F => f(smoothstep(DAWNED[0], DAWNED[1], g.day));
const toward = (at: number, up: F): V3 => v3(vec3(cos(up.mul(RAD)).mul(Math.sin(at * RAD)), sin(up.mul(RAD)), cos(up.mul(RAD)).mul(-Math.cos(at * RAD))));
/** The way to the light: the moon, later the sun at the same place. */
export const lightDir = (g: Meadow): V3 => v3(normalize(mix(toward(LIGHT_AT.at, f(float(LIGHT_AT.up))), toward(LIGHT_AT.at, f(g.sunUp)), dawned(g))));
/** Direct light. */
export const beam = (g: Meadow): V3 => v3(g.light.color.sun.add(g.light.color.moon));

export const toEye = (at: V3): V3 => v3(vec3(EYE.x, EYE.y, EYE.z).sub(at));

/** What lies behind everything, in a direction: the sky over the meadow, the grass far off, all of it out of focus. Also what a drop of dew shows, upside down. */
export function backdrop(g: Meadow, dir: V3): V3 {
  const c = g.light.color;
  const low = v3(mix(c.ground, c.low, smoothstep(-0.3, 0.03, dir.y)));
  const plain = v3(mix(low, c.high, smoothstep(0.02, 0.46, dir.y)));
  const into = f(dot(dir, lightDir(g)).max(0));
  // The light takes the place of what is behind it instead of lying over it, by way of a colour of its own.
  // By night the moon lights the mist close round it only.
  const share = f(into.pow(7).mul(mix(float(0.2), 0.5, dawned(g))).add(into.pow(34).mul(mix(float(0.5), 0.72, dawned(g)))).clamp(0, 1).mul(2));
  return v3(mix(mix(plain, c.between, share.min(1)), c.halo, share.sub(1).max(0)));
}

/** Where the light of the meadow rises beside the board (degrees from straight ahead): at the left only behind the score, which must stay easy to read. */
export const CALM = { left: [9, 29], right: [8, 19] } as const;
/** 0 straight ahead, where the board stands .. 1 at the sides. */
export const sideOf = (dir: V3): F => {
  const at = f(atan(dir.x, dir.z.negate()).div(RAD));
  return f(max(smoothstep(CALM.left[0], CALM.left[1], at.negate()), smoothstep(CALM.right[0], CALM.right[1], at)));
};

/** How wide the lens spreads a point that is `away` units off (units there). */
export const spreadAt = (away: F): F => f(abs(away.sub(LENS.focus)).mul(LENS.open));

/** How the web swings: to the right, up, towards the viewer (`swing.ts` has the same sums). */
export function swung(g: Meadow, u: F, v: F): V3 {
  const k0 = f(min(u.mul(u).add(v.mul(v)).div(TAUT * TAUT), 1).oneMinus());
  const k = f(k0.mul(k0));
  let sum = v3(vec3(g.asideNode, g.bounceNode, g.bellyNode));
  for (let i = 0; i < PLUCK.most; i++) {
    const p = v4((g.plucksNode as unknown as { element(i: number): V4 }).element(i));
    const way = v2(vec2(u, v).sub(p.xy));
    const far = f(length(way));
    const t = f(g.clock.sub(p.z).sub(far.div(PLUCK.speed)).clamp(0, 9));
    const w = f(exp(far.div(-PLUCK.reach).sub(t.mul(PLUCK.fade))).mul(sin(t.mul(PLUCK.beat))).mul(p.w));
    sum = v3(sum.add(vec3(way.div(far.add(1.5)).mul(w), w.mul(0.8))));
  }
  return v3(sum.mul(k));
}

/** A place of the web in the world: `at` in its plane and before it, `sag` how far it hangs down there under the heaviest dew. */
export function onWeb(g: Meadow, at: V3, sag: F, moved: V3 = swung(g, at.x, at.y)): V3 {
  const p = v3(at.add(moved).sub(vec3(0, sag.mul(g.dew), 0)));
  return v3(vec3(...HUB).add(vec3(...RIGHT).mul(p.x)).add(vec3(...UP).mul(p.y)).add(vec3(...OUT).mul(p.z)));
}

export interface Leaf {
  readonly albedo: V3;
  readonly normal: V3;
  readonly at: V3;
  /** Share of the light that comes through it when it stands before the light. */
  readonly through?: number;
  /** How far light reaches round it, 0..1. */
  readonly soft?: number;
  /** How much it shines, 0..1. */
  readonly gloss?: F | number;
  /** How much light comes from the viewer's side. */
  readonly front?: number;
  /** How much the light of the sky comes from one side, over the viewer's left shoulder: it brings out what is round. */
  readonly round?: number;
}

/** What falls on something of the meadow and through it, and the mist before it. */
export function meadowLit(g: Meadow, s: Leaf): V3 {
  const c = g.light.color;
  // By the moon the eye sees shapes, but hardly any colours.
  const grey = f(dot(s.albedo, vec3(0.3, 0.58, 0.12)));
  const albedo = v3(mix(s.albedo, vec3(0.86, 0.94, 1.2).mul(grey), dawned(g).oneMinus().mul(0.36)));
  const out = toEye(s.at);
  const away = f(length(out));
  const view = v3(out.div(away));
  const to = lightDir(g);
  const wrap = s.soft ?? 0.1;
  const on = f(dot(s.normal, to));
  const direct = f(max(on.add(wrap).div(1 + wrap), 0));
  // Thin things before the light glow with it.
  const past = f(max(on.negate().mul(0.75).add(0.25), 0).mul(max(dot(view, to).negate(), 0).pow(2).mul(0.8).add(0.2)).mul(s.through ?? 0));
  const even = f(s.normal.y.mul(0.32).add(0.68));
  const lean = f(dot(s.normal, vec3(-0.5, 0.66, 0.56)).mul(0.5).add(0.5).max(0));
  const sky = v3(c.sky.mul(s.round ? mix(even, lean.mul(lean).mul(1.7), s.round) : even));
  // The front is lit by what the meadow behind the viewer sends back.
  const front = v3(c.sky.mul(f(max(dot(s.normal, view), 0)).mul(s.front ?? 0.55)));
  let lit = v3(albedo.mul(beam(g).mul(direct.add(past)).add(sky).add(front)));
  if (s.gloss !== undefined) {
    const edge = f(dot(view, s.normal).abs().oneMinus().clamp(0, 1).pow(5).mul(0.9).add(0.05));
    const mirror = v3(s.normal.mul(dot(view, s.normal).mul(2)).sub(view));
    const glint = f(max(dot(mirror, to), 0).pow(38).mul(1.4));
    lit = v3(lit.add(backdrop(g, mirror).mul(0.55).add(c.sky.mul(0.3)).add(beam(g).mul(glint)).mul(edge).mul(s.gloss)));
  }
  return inMist(g, lit, v3(view.negate()), away);
}

/** The mist of the meadow before something `away` units off. */
export function inMist(g: Meadow, color: V3, dir: V3, away: F): V3 {
  const thick = f(exp(max(away.sub(40), 0).mul(g.mist).div(-115)));
  const veil = v3(mix(g.light.color.mist, backdrop(g, dir), 0.62));
  return v3(mix(veil, color, thick));
}

/** Where a direction is in the picture (tangents from its middle): what a lens spreads is round there, not in space. */
export const inPicture = (dir: V3): V2 => v2(dir.xy.div(max(dir.z.negate(), 0.05)));

/** A frame to look along a direction with: to the right of it, and up. */
export function frameOf(dir: V3): readonly [right: V3, up: V3] {
  const right = v3(normalize(cross(dir, vec3(0, 1, 0))));
  return [right, v3(cross(right, dir))];
}

/** Water bends light by this much. */
const WATER = 1.333;
/**
 * What a round drop of water shows at a place of its disc (`q`, -1..1 each way), seen along `dir`:
 * all that is behind it, small and upside down, and round its edge the reflection of what is beside
 * it. What it shows of the light itself is given apart, for a lens that is not focused on it; the
 * drop is `points` of the picture wide, and that spark never less than one of them.
 */
export function dropOf(g: Meadow, dir: V3, place: V2, points: F): { readonly shown: V3; readonly glint: F } {
  const [right, up] = frameOf(dir);
  // Beside the disc it goes on with what its edge shows.
  const q = v2(place.div(max(length(place), 1)).mul(0.995));
  const r = f(length(q).max(0.001));
  const bent = f(asin(r).sub(asin(r.div(WATER))).mul(2));
  const across = v3(right.mul(q.x).add(up.mul(q.y)).div(r));
  const seen = v3(dir.mul(cos(bent)).sub(across.mul(sin(bent))));
  const z = f(sqrt(r.mul(r).oneMinus()));
  const n = v3(right.mul(q.x).add(up.mul(q.y)).sub(dir.mul(z)));
  const mirror = v3(dir.sub(n.mul(dot(dir, n).mul(2))));
  const edge = f(z.oneMinus().pow(4).mul(0.85).add(0.03));
  // The light itself is a spark in it, on the side away from the light: the further from it one looks, the nearer to the drop's edge.
  const to = lightDir(g);
  const angle = f(acos(dot(dir, to).clamp(-1, 1)));
  const sits = f(sin(min(angle.mul(angle.mul(-0.676).add(2)), 1.36)));
  const beside = v2(vec2(dot(to, right), dot(to, up)));
  const spot = v2(beside.div(length(beside).max(1e-3)).mul(sits).negate());
  const off = v2(q.sub(spot));
  const small = f(points.mul(points).mul(0.55).clamp(1.3, 19));
  const glint = f(exp(dot(off, off).mul(small).negate()).mul(smoothstep(1.5, 0.35, angle)));
  const shown = v3(mix(backdrop(g, seen), backdrop(g, mirror).add(g.light.color.sky.mul(0.35)), edge));
  return { shown, glint };
}
