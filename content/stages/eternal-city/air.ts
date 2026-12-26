import { DirectionalLight, Vector3, type Node, type Object3D } from 'three/webgpu';
import { Fn, abs, atan, dot, exp, float, length, max, mix, normalize, pow, shadow, sin, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { bakedNoise, type EnvFrame, type EnvironmentContext, type GroundField, type HourColors } from '@prismfall/sdk';
import { FIRES_BURN, MIST, SUN_UP, along, hours, type HourName } from './hours';
import { EYE, HOUSES, METRE, RIGHT, SUN, UP, inWorld, sunSide, type Fire } from './place';

/**
 * What all layers of Eternal City share: the hour and its light, the wind, the fires and what makes them flare
 * up, and the shadows the city throws in the sun. Whichever layer updates first in a frame moves it on.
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
/** The light of fire, and how many times brighter than one unit a torch on the quay is a metre away. */
export const FLAME = [1, 0.46, 0.14] as const;
export const TORCH = 6.6;
/** A wave of fire runs along the quays: metres a second, seconds a flame takes to rise, and to sink again. */
export const WAVE = { runs: 24, up: 0.28, down: 1.25 } as const;
/** The signal fires on the aqueduct: metres a second from one to the next, seconds each takes to burn up, and how long it lasts. */
export const SIGNAL = { runs: 330, up: 0.5, lasts: 5.5, down: 2.2 } as const;

export interface City {
  users: number;
  readonly time: U1;
  /** 0 night .. 1 day. */
  readonly day: U1;
  readonly sunUp: U1;
  readonly sunward: U3;
  readonly light: HourColors<HourName>;
  readonly mist: U1;
  readonly presence: U1;
  /** Metres the river has carried what lies on it, and the wind the clouds and the smoke. */
  readonly drift: U1;
  /** How strongly it blows, 0..1.5. */
  readonly wind: U1;
  gustAge: number;
  gustPower: number;
  /** How strongly each kind of fire burns just now; the wave that runs along the quays: seconds since it set out, and how strong it is. */
  readonly quay: U1;
  readonly stalls: U1;
  readonly altars: U1;
  readonly jove: U1;
  readonly vesta: U1;
  readonly waveAge: U1;
  readonly wavePower: U1;
  /** Altars and the round temple's fire after a clear: seconds since, and how strongly. */
  altarAge: number;
  altarPower: number;
  vestaAge: number;
  vestaPower: number;
  /** What the music adds to the fires. */
  musicVesta: number;
  musicFire: number;
  /** The fires that are lit along the aqueduct at a QUAD: seconds since the first. */
  readonly signalAge: U1;
  readonly shade: F;
  readonly caster: DirectionalLight;
  /** How far the galley is from where she rests (metres), and how fast she is, 0..1. */
  readonly galleyAt: U3;
  readonly galleyWake: U1;
  /** What the river does not mirror as it is: the flames, which it draws out itself. */
  readonly notMirrored: Object3D[];
  lastTime: number;
  readonly reduced: boolean;
}

const all = new WeakMap<GroundField, City>();

/** What throws shadows lies in this box (metres): its middle, and how far it reaches to each side and up and down as the sun sees it. */
const CAST = { at: [-6, 6, -52], wide: 62, high: 40, off: 130 } as const;

/** The sun as a lamp that only the city stands before: it lights nothing, it is asked where the shadows lie. */
function castOf(detail: string): { light: DirectionalLight; shade: F } {
  const light = new DirectionalLight();
  light.castShadow = true;
  const size = detail === 'low' ? 1024 : detail === 'medium' ? 2048 : 4096;
  light.shadow.mapSize.set(size, size / 2);
  const c = light.shadow.camera;
  [c.left, c.right, c.top, c.bottom, c.near, c.far] = [-CAST.wide * METRE, CAST.wide * METRE, CAST.high * METRE, -CAST.high * METRE, 1, 2 * CAST.off * METRE];
  c.layers.set(CASTERS);
  // What throws the shadows is simpler than what is seen, by a hand's breadth here and there.
  light.shadow.bias = -0.0005;
  light.shadow.normalBias = 0.28;
  light.shadow.radius = 1.6;
  light.shadow.autoUpdate = false;
  const node = shadow(light);
  // Where the renderer draws no shadows (a headset) there is none.
  const shade = Fn((builder: { renderer: { shadowMap: { enabled: boolean } } }) => (builder.renderer.shadowMap.enabled ? (node as unknown as V3).x : float(1))) as unknown as () => F;
  return { light, shade: shade() };
}

export function cityOf(ctx: EnvironmentContext): City {
  const known = all.get(ctx.ground);
  if (known) {
    known.users++;
    return known;
  }
  const cast = castOf(ctx.quality.detail);
  const g: City = {
    users: 1,
    time: _u1(),
    day: _u1(1),
    sunUp: _u1(28),
    sunward: _u3(0, 1, 0),
    light: hours(),
    mist: _u1(),
    presence: _u1(1),
    drift: _u1(),
    wind: _u1(0.2),
    gustAge: 1e4,
    gustPower: 0,
    quay: _u1(1),
    stalls: _u1(1),
    altars: _u1(1),
    jove: _u1(1),
    vesta: _u1(1),
    waveAge: _u1(1e4),
    wavePower: _u1(),
    altarAge: 1e4,
    altarPower: 0,
    vestaAge: 1e4,
    vestaPower: 0,
    musicVesta: 0,
    musicFire: 0,
    signalAge: _u1(1e4),
    shade: cast.shade,
    caster: cast.light,
    galleyAt: _u3(),
    galleyWake: _u1(),
    notMirrored: [],
    lastTime: -1,
    reduced: ctx.quality.reducedMotion,
  };
  g.light.set(1);
  all.set(ctx.ground, g);
  return g;
}

export function releaseCity(ctx: EnvironmentContext): void {
  const g = all.get(ctx.ground);
  if (!g || --g.users > 0) return;
  all.delete(ctx.ground);
  g.caster.shadow.dispose();
}

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** How high a flame leaps some seconds after something made it. */
export const leapAt = (age: number, up: number = WAVE.up, down: number = WAVE.down): number => (age <= 0 ? 0 : smooth(0, up, age) * Math.exp(-Math.max(0, age - up) / down));

/** How strongly one of the fires burns just now: the same as the shaders' `burning` (fires.ts), in plain numbers. */
export function gainOf(g: City, o: Fire, i: number): number {
  const t = g.time.value;
  const seed = i * 1.618;
  const alive = 0.97 + 0.06 * Math.sin(t * 7.3 + seed * 5.1) + 0.05 * Math.sin(t * 12.7 + seed * 2.3);
  if (o.kind === 'quay') return alive * g.quay.value * (1 + 1.5 * g.wavePower.value * leapAt(g.waveAge.value - Math.max(0, o.along) / WAVE.runs));
  return alive * g[o.kind].value;
}

/** The same as `signalAt`, in plain numbers. */
export function signalNow(age: number, way: number): number {
  const t = age - way / SIGNAL.runs;
  return t <= 0 ? 0 : smooth(0, SIGNAL.up, t) * Math.exp(-Math.max(0, t - SIGNAL.lasts) / SIGNAL.down);
}

/** Fire runs along the quays from the middle of the river outwards. A weaker wave does not cut a stronger one short. */
export function sendWave(g: City, power: number): void {
  if (g.waveAge.value < 1.1 && g.wavePower.value > power) return;
  g.waveAge.value = 0;
  g.wavePower.value = power;
}
export function flareAltars(g: City, power: number): void {
  if (g.altarAge < 1.5 && g.altarPower > power) return;
  g.altarAge = 0;
  g.altarPower = power;
}
export function flareVesta(g: City, power: number): void {
  if (g.vestaAge < 0.7 && g.vestaPower * leapAt(g.vestaAge, 0.3, 1.6) > power) return;
  g.vestaAge = 0;
  g.vestaPower = power;
}
export function sendGust(g: City, power: number): void {
  if (g.gustAge < 1 && g.gustPower > power) return;
  g.gustAge = 0;
  g.gustPower = power;
}

/** Towards the sun, in the level's axes (one long). */
export function sunward(degrees: number, out = new Vector3()): Vector3 {
  const [a, e] = [(sunSide(degrees) * Math.PI) / 180, (degrees * Math.PI) / 180];
  return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

const CAST_AT = new Vector3(...inWorld(CAST.at[0], CAST.at[1], CAST.at[2]));

export function tick(ctx: EnvironmentContext, g: City, frame: EnvFrame): void {
  if (frame.time === g.lastTime) return;
  g.lastTime = frame.time;
  const dt = Math.min(frame.dt, 0.1);
  g.time.value += dt;
  const day = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
  g.day.value = day;
  g.sunUp.value = along(SUN_UP, day);
  g.light.set(day);
  g.mist.value = along(MIST, day);
  const events = ctx.uniforms.worldEvents.value;
  g.gustAge += dt;
  g.altarAge += dt;
  g.vestaAge += dt;
  g.waveAge.value += dt;
  g.signalAge.value += dt;
  const gust = smooth(0, 0.5, g.gustAge) * smooth(5, 1.6, g.gustAge) * g.gustPower * events * (g.reduced ? 0.4 : 1);
  const breath = 0.2 + 0.08 * Math.sin(g.time.value * 0.37) + 0.05 * Math.sin(g.time.value * 0.91 + 1.4);
  g.wind.value = Math.min(1.6, breath + gust);
  g.drift.value += dt * (g.reduced ? 0.5 : 1);
  const burns = along(FIRES_BURN, day);
  const leap = leapAt(g.altarAge, 0.45, 2.6) * g.altarPower * events;
  g.quay.value = burns * (1 + g.musicFire * 0.35);
  g.stalls.value = burns;
  // The altars flare up by day as well: then their fire is lit for as long as it lasts.
  g.altars.value = Math.max(burns, Math.min(1, leap * 0.5)) + leap * 2.6;
  g.jove.value = 0.1 + burns * 0.9 + leapAt(g.vestaAge, 0.3, 1.6) * g.vestaPower * events * 0.5 * (0.35 + 0.65 * burns);
  // The fire in the round temple must never go out.
  g.vesta.value = 0.45 + burns * 0.55 + g.musicVesta * 0.4 + leapAt(g.vestaAge, 0.3, 1.6) * g.vestaPower * events * 1.3;
  sunward(g.sunUp.value, g.sunward.value);
  const up = Math.max(1, g.sunUp.value);
  g.caster.position.copy(CAST_AT).addScaledVector(sunward(up), CAST.off * METRE);
  g.caster.target.position.copy(CAST_AT);
  g.caster.updateMatrixWorld();
  g.caster.target.updateMatrixWorld();
  if (g.sunUp.value > -1) g.caster.shadow.needsUpdate = true;
}

// ---- The shaders' side

/** A place of the world: metres in the place, and as the viewer sees it. */
export interface Seen {
  readonly at: V3;
  readonly far: F;
  readonly dir: V3;
}
export function seenAt(world: V3): Seen {
  const from = v3(world.sub(vec3(EYE[0], EYE[1], EYE[2])).div(METRE));
  const far = f(length(from));
  return { at: v3(from.add(vec3(0, UP, 0))), far, dir: v3(from.div(far)) };
}

/** 0 straight ahead, where the board stands .. 1 at the sides. */
export const sideOf = (dir: V3, from = 9, to = 27): F => f(smoothstep((from * Math.PI) / 180, (to * Math.PI) / 180, abs(atan(dir.x, dir.z.negate()))));
/** What is left of the light behind the board: `least` straight ahead, all of it at the sides. */
export const calm = (dir: V3, least: number, from = 9, to = 27): F => f(mix(float(least), 1, sideOf(dir, from, to)));

const RAD = Math.PI / 180;
/** How far along its quay a place lies, metres from the middle of the river outwards. */
export function alongQuay(at: V3): F {
  const [r, l] = [RIGHT, HOUSES];
  const right = f(dot(vec2(at.x.sub(r.at[0]), at.z.sub(r.at[1])), vec2(Math.cos(r.turn * RAD), -Math.sin(r.turn * RAD))).add(r.pivot[0] + 3));
  const left = f(dot(vec2(at.x.sub(l.at[0]), at.z.sub(l.at[1])), vec2(-Math.cos(l.turn * RAD), Math.sin(l.turn * RAD))));
  return f(at.x.greaterThan(-8).select(right, left));
}

/** How far a flame at `along` has leapt because of the wave that runs by. */
export function waveAt(g: City, where: F): F {
  const age = f(g.waveAge.sub(max(where, 0).div(WAVE.runs)));
  return f(smoothstep(0, WAVE.up, age).mul(exp(max(age.sub(WAVE.up), 0).div(-WAVE.down))).mul(g.wavePower));
}

/** How strongly a signal fire burns that stands so far along the aqueduct (metres). */
export function signalAt(g: City, way: F): F {
  const age = f(g.signalAge.sub(max(way, 0).div(SIGNAL.runs)));
  return f(smoothstep(0, SIGNAL.up, age).mul(exp(max(age.sub(SIGNAL.lasts), 0).div(-SIGNAL.down))).mul(smoothstep(0, 0.05, age)));
}

/** Fire never burns evenly: 0.7..1.2, different at every `seed`. */
export function flicker(g: City, seed: F, quick = 1): F {
  const t = f(g.time.mul(quick));
  return f(sin(t.mul(7.3).add(seed.mul(5.1))).mul(0.06).add(sin(t.mul(12.7).add(seed.mul(2.3))).mul(0.05)).add(bakedNoise(v3(vec3(t.mul(1.9), seed.mul(3.7), 0.5))).mul(0.16)).add(0.97));
}

/** The sky without its clouds and stars. Its warm side is the one the sun comes from, behind the viewer's left. */
export function skyIn(g: City, dir: V3): V3 {
  const c = g.light.color;
  const up = f(dir.y.clamp(-0.05, 1));
  let sky = v3(mix(c.upper, c.zenith, smoothstep(0.22, 0.85, up)));
  sky = v3(mix(sky, c.low, smoothstep(0.34, 0.09, up)));
  sky = v3(mix(sky, c.base, smoothstep(0.13, -0.02, up)));
  const side = (SUN.azimuth * Math.PI) / 180;
  const level = v3(normalize(vec3(dir.x, 0.0001, dir.z)));
  const toward = f(dot(level, vec3(Math.sin(side), 0, -Math.cos(side))).mul(0.5).add(0.5));
  const warm = f(pow(toward, 2.2).mul(smoothstep(0.55, 0, up)).mul(1.5));
  return v3(mix(sky, c.glow, warm.min(0.85)));
}

/** The air between the eye and what is far away. Metres. */
export function inAir(g: City, color: V3, seen: Seen, thick = 1): V3 {
  const veil = v3(mix(g.light.color.haze, g.light.color.base, smoothstep(300, 2500, seen.far).mul(0.6)));
  const share = f(exp(seen.far.div(-900 / thick)).oneMinus());
  return v3(mix(color, veil, share.mul(0.92)));
}
