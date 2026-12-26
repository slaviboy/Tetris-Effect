import { NearestFilter, NoColorSpace, TextureLoader, Vector3, type Node, type Texture } from 'three/webgpu';
import { Fn, If, Loop, abs, atan, attribute, cameraPosition, dot, exp, float, floor, fract, int, length, max, min, mix, normalize, positionWorld, screenCoordinate, smoothstep, sqrt, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import { bakedNoise, noiseAt, type EnvFrame, type EnvironmentContext, type GroundField, type HourColors } from '@prismfall/sdk';
import { FIRES_BY, SMOKE, along, hours, type HourName } from './hours';
import { CAMERA, DOOR, EYE, FIRES, GROUPS, HEADING, IRON_AT, LUMP_AT, METRE, SHADOW, SUN_WAY, type Group, type Point } from './place';
import { FALL, RISE, between, ramAt, workOf } from './strokes';

/**
 * What all layers of Ember Foundry share: the hour, how strong every fire burns just now, where the
 * hammer's ram is and when it last struck, and the smoke in the hall with the light in it. Whichever layer
 * updates first in a frame moves it on.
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

/** A blow the player has caused: seconds since it was asked for, how many follow each other and how hard they are. */
interface Extra {
  age: number;
  readonly many: number;
  readonly power: number;
  done: number;
}

export interface Forge {
  users: number;
  readonly time: U1;
  /** 0 night .. 1 day. */
  readonly day: U1;
  readonly light: HourColors<HourName>;
  /** The light of every group just now, in the order of `GROUPS`: what falls on a surface a metre away. */
  readonly glow: readonly U3[];
  /** What a metre of the smoke takes away, and how far it has drifted. */
  readonly smoke: U1;
  readonly drift: U3;
  /** How high the ram is, 0 on the iron .. 1. */
  readonly ram: U1;
  /** How hot the iron on the anvil is, and the lump on the cart (0 dark red .. 1 white). */
  readonly heat: U1;
  readonly lumpHeat: U1;
  /** Counts the blows; when the last one fell (seconds of `time`) and how hard it was (1: one of the hammer's own). */
  blows: number;
  blowAt: number;
  blowPower: number;
  flash: number;
  readonly extras: Extra[];
  /** Beats in a bar of what plays, and the beats since the last blow a frame ago. */
  bar: number;
  since: number;
  /** The fires after a clear: seconds since, how strong, and how long it lasts. */
  flareAge: number;
  flare: number;
  flareLong: number;
  /** What the music makes of the fires, of the iron and of the smoke. */
  fireGain: number;
  ironGain: number;
  smokeGain: number;
  readonly shadow: Promise<Texture>;
  lastTime: number;
  readonly reduced: boolean;
}

const forges = new WeakMap<GroundField, Forge>();

async function shadowOf(ctx: EnvironmentContext): Promise<Texture> {
  const url = ctx.assets.url('textures/door-shadow.png');
  if (!url) throw new Error('door-shadow.png is missing');
  const map = await new TextureLoader().loadAsync(url);
  map.colorSpace = NoColorSpace;
  map.minFilter = map.magFilter = NearestFilter;
  map.generateMipmaps = false;
  return map;
}

export function forgeOf(ctx: EnvironmentContext): Forge {
  const known = forges.get(ctx.ground);
  if (known) {
    known.users++;
    return known;
  }
  const forge: Forge = {
    users: 1,
    time: _u1(),
    day: _u1(1),
    light: hours(),
    glow: GROUPS.map(() => _u3()),
    smoke: _u1(0.03),
    drift: _u3(),
    ram: _u1(1),
    heat: _u1(0.6),
    lumpHeat: _u1(0.6),
    blows: 0,
    blowAt: -100,
    blowPower: 1,
    flash: 0,
    extras: [],
    bar: 4,
    since: 0,
    flareAge: Infinity,
    flare: 0,
    flareLong: 1,
    fireGain: 1,
    ironGain: 1,
    smokeGain: 1,
    shadow: shadowOf(ctx),
    lastTime: -1,
    reduced: ctx.quality.reducedMotion,
  };
  forge.light.set(1);
  forges.set(ctx.ground, forge);
  return forge;
}

export function releaseForge(ctx: EnvironmentContext): void {
  const forge = forges.get(ctx.ground);
  if (!forge || --forge.users > 0) return;
  forges.delete(ctx.ground);
  void forge.shadow.then((t) => t.dispose());
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The colour of hot iron and of its light, 0 dark red .. 1.5 nearly white. */
const HOT = [
  [0, 1, 0.14, 0.015],
  [0.35, 1, 0.26, 0.035],
  [0.65, 1, 0.4, 0.09],
  [1, 1, 0.62, 0.26],
  [1.5, 1, 0.85, 0.58],
] as const;
export function hotColor(heat: number): readonly [number, number, number] {
  let i = 0;
  while (i < HOT.length - 2 && heat > HOT[i + 1]![0]) i++;
  const [a, b] = [HOT[i]!, HOT[i + 1]!];
  const t = Math.min(1, Math.max(0, (heat - a[0]) / (b[0] - a[0])));
  return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
}

/** How strong each group's light is when it burns as usual. */
const POWER: Readonly<Record<Exclude<Group, 'sky' | 'sun'>, number>> = { iron: 34, fire1: 60, fire2: 52, fire3: 60, fire4: 56, lump: 13 };

/** How strong one of the furnace's four fires burns just now: 1 as usual, more after a clear. */
export const burning = (g: Forge, i: number): number => g.glow[i + 1]!.value.x / POWER[`fire${i + 1}` as 'fire1'];

/** Lets the hammer strike because of the player: once for a piece thrown down, several times for lines. */
export function strike(g: Forge, power: number, many = 1): void {
  if (g.extras.length < 3) g.extras.push({ age: 0, many: g.reduced ? 1 : many, power, done: 0 });
}
/** Lets the fires flare up, one after the other from the near end of the furnace to the far one. A weaker one does not cut a stronger one short. */
export function flareUp(g: Pick<Forge, 'flare' | 'flareAge' | 'flareLong'>, power: number, long: number): void {
  if (g.flare * Math.exp(-g.flareAge / g.flareLong) > power) return;
  g.flareAge = 0;
  g.flare = power;
  g.flareLong = long;
}
/** Seconds from one of several blows to the next. */
export const QUICK = 0.24;

/** Iron has struck iron, at this second of the forge's own time: it lights up and throws sparks. */
export function hit(g: Forge, power: number, at: number): void {
  g.blows++;
  g.blowAt = at;
  g.blowPower = power;
  g.flash = Math.max(g.flash, Math.min(1.6, power));
}

export function tick(ctx: EnvironmentContext, g: Forge, frame: EnvFrame): void {
  if (frame.time === g.lastTime) return;
  g.lastTime = frame.time;
  const dt = Math.min(frame.dt, 0.1);
  g.time.value += dt;
  const t = g.time.value;
  const day = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
  g.day.value = day;
  g.light.set(day);
  g.smoke.value = along(SMOKE, day) * g.smokeGain;
  g.drift.value.x += dt * 0.09;
  g.drift.value.y -= dt * 0.13;
  g.drift.value.z += dt * 0.05;
  const events = ctx.uniforms.worldEvents.value;

  // ---- The hammer
  const a = frame.audio;
  if (a.barPhase > 0.04) {
    const n = Math.round((a.beatInBar + a.beatPhase) / a.barPhase);
    if (n >= 2 && n <= 9) g.bar = n;
  }
  const beat = 60 / Math.min(240, Math.max(40, a.bpm || 120));
  const work = g.reduced && workOf(a.sectionKind) !== 'rest' ? 'slow' : workOf(a.sectionKind);
  const [since, until] = between(work, a.beatInBar, a.beatPhase, g.bar);
  let ram = ramAt(since * beat, until * beat);
  if (since < g.since && since * beat < 0.14) hit(g, work === 'full' ? 1 : 0.85, t - since * beat);
  g.since = since;
  for (const e of g.extras) {
    e.age += dt;
    for (let k = e.done; k < e.many; k++) if (e.age >= k * QUICK + FALL) {
      e.done = k + 1;
      hit(g, e.power * (1 - k * 0.12) * events, t);
    }
    for (let k = 0; k < e.many; k++) {
      const s = e.age - k * QUICK;
      if (s < 0) continue;
      ram = Math.min(ram, s < FALL ? 1 - (s / FALL) ** 2 : smooth(0.05, 0.05 + RISE, s - FALL));
    }
  }
  while (g.extras.length > 0 && g.extras[0]!.age > g.extras[0]!.many * QUICK + FALL + RISE + 0.1) g.extras.shift();
  g.ram.value = ram;

  // ---- What glows
  const calm = g.reduced ? 0.25 : 1;
  g.flash *= Math.exp(-dt / 0.2);
  const flash = g.flash * ctx.uniforms.flashLimit.value * calm;
  const warm = 0.52 + 0.2 * Math.exp(-(t - g.blowAt) / 1.4);
  g.heat.value = warm + flash * 0.34;
  g.flareAge += dt;
  const flicker = (n: number, fast: number): number => 1 + calm * (0.13 * noiseAt(t * fast, n * 3.7, 0.5) + 0.07 * noiseAt(t * fast * 3.1, n * 5.3, 7.5));
  const flareOf = (i: number): number => {
    const s = g.flareAge - i * 0.16;
    return s <= 0 || g.flare === 0 ? 0 : smooth(0, 0.16, s) * Math.exp(-s / g.flareLong) * g.flare * events;
  };
  const by = along(FIRES_BY, day);
  const set = (name: Group, power: number, [r, gr, b]: readonly [number, number, number]): void => {
    g.glow[GROUPS.indexOf(name)]!.value.set(r * power, gr * power, b * power);
  };
  set('iron', POWER.iron * (0.55 + 0.45 * warm + flash * 0.9) * g.ironGain * by, hotColor(g.heat.value));
  FIRES.forEach((_, i) => {
    const flare = flareOf(i);
    const name = `fire${i + 1}` as 'fire1' | 'fire2' | 'fire3' | 'fire4';
    set(name, POWER[name] * g.fireGain * by * flicker(i, 1.9) * (1 + flare * 1.5), hotColor(0.48 + flare * 0.16));
  });
  const last = flareOf(1.5);
  g.lumpHeat.value = 0.56 + 0.05 * noiseAt(t * 0.4, 1.5, 0.5) + last * 0.13;
  set('lump', POWER.lump * by * (0.8 + 0.2 * g.fireGain) * flicker(9, 0.8) * (1 + last * 0.8), hotColor(g.lumpHeat.value));
  const c = g.light.color;
  g.glow[GROUPS.indexOf('sky')]!.value.copy(c.sky.value);
  g.glow[GROUPS.indexOf('sun')]!.value.copy(c.beam.value);
}

// ---- The shaders' side

const [COS, SIN] = [Math.cos(HEADING), Math.sin(HEADING)];
/** A place and a direction of the world in the hall (metres). */
export const inHall = (world: V3): V3 => {
  const d = world.sub(vec3(...CAMERA)).div(METRE);
  return v3(vec3(d.x.mul(COS).sub(d.z.mul(SIN)).add(EYE[0]), d.y.add(EYE[1]), d.x.mul(SIN).add(d.z.mul(COS)).add(EYE[2])));
};
export const turnedIn = (n: V3): V3 => v3(vec3(n.x.mul(COS).sub(n.z.mul(SIN)), n.y, n.x.mul(SIN).add(n.z.mul(COS))));
/** The way back, for something that moves through the hall. */
export const outOfHall = (p: V3): V3 => {
  const d = p.sub(vec3(...EYE));
  return v3(vec3(d.x.mul(COS).add(d.z.mul(SIN)), d.y, d.z.mul(COS).sub(d.x.mul(SIN))).mul(METRE).add(vec3(...CAMERA)));
};

/** Where the light of the door has come to at a place: how high and how far along it came in, and the metres since. */
const backToDoor = (at: V3): { readonly y: F; readonly z: F; readonly t: F } => {
  const t = f(at.x.sub(DOOR.x).div(SUN_WAY[0]));
  return { y: f(at.y.sub(t.mul(SUN_WAY[1]))), z: f(at.z.sub(t.mul(SUN_WAY[2]))), t };
};
const farIn = (map: Texture, uv: V2): F => {
  const s = v4(texture(map, uv).level(float(0)));
  return f(s.r.mul(65280).add(s.g.mul(255)).mul(SHADOW.far / 65535));
};
const SIZE = [SHADOW.wide, SHADOW.high] as const;
/** The share of the door's light that gets to a place, 0..1: past the hammer and the posts. `edge`: how soft the door's own edge is. */
export function doorLight(map: Texture, at: V3, bias: number, fine: boolean): F {
  const { y, z, t } = backToDoor(at);
  const uv = v2(vec2(z.sub(DOOR.z0).div(DOOR.z1 - DOOR.z0), y.sub(DOOR.y0).div(DOOR.y1 - DOOR.y0)));
  const soft = f(t.mul(0.006).add(0.012));
  const inside = f(smoothstep(soft.negate(), soft, uv.x).mul(smoothstep(soft.negate(), soft, uv.x.oneMinus())).mul(smoothstep(soft.negate(), soft, uv.y.oneMinus())).mul(step(0, t)));
  const tap = (p: V2): F => f(step(t, farIn(map, p).add(bias)));
  if (!fine) return f(inside.mul(tap(uv)));
  const p = v2(uv.mul(vec2(...SIZE)).sub(0.5));
  const cell = v2(floor(p));
  const part = v2(fract(p));
  const of = (i: number, j: number): F => tap(v2(cell.add(vec2(i + 0.5, j + 0.5)).div(vec2(...SIZE))));
  // Nine places of the picture, the outer ones by how much of them is covered: an edge about two pixels soft.
  const row = (j: number): F => f(of(-1, j).mul(part.x.oneMinus()).add(of(0, j)).add(of(1, j).mul(part.x)).div(2));
  return f(inside.mul(row(-1).mul(part.y.oneMinus()).add(row(0)).add(row(1).mul(part.y)).div(2)));
}

/** What gives a glow to the smoke round it: where, and how much of its light gets out to there. */
const HALOS: readonly { readonly of: Group; readonly at: Point; readonly much: number }[] = [
  { of: 'iron', at: [IRON_AT[0], IRON_AT[1] + 0.2, IRON_AT[2]], much: 0.13 },
  { of: 'lump', at: [LUMP_AT[0], LUMP_AT[1], LUMP_AT[2]], much: 0.24 },
  // The light of the furnace comes out by its doors, and rises with the smoke.
  ...FIRES.map(([x, y, z], i) => ({ of: GROUPS[i + 1]!, at: [x - 0.65, y + 0.75, z] as Point, much: 0.027 })),
];

/** 0 straight ahead, where the board stands .. 1 at the sides. */
export const sideOf = (dir: V3, from = 6.5, to = 19): F => f(smoothstep((from * Math.PI) / 180, (to * Math.PI) / 180, abs(atan(dir.x, dir.z.negate()))));

/** How many places along a line of sight are asked for the door's light. */
export const stepsOf = (detail: string): number => (detail === 'low' ? 7 : detail === 'medium' ? 14 : 28);

/** The smoke between the eye and a place of the hall: what it hides, and the light that hangs in it. */
export function inSmoke(g: Forge, map: Texture, color: V3, at: V3, steps: number): V3 {
  const eye = v3(inHall(v3(cameraPosition)));
  const way = v3(at.sub(eye));
  const far = f(length(way));
  const dir = v3(way.div(far));
  const calm = f(mix(float(0.42), 1, sideOf(v3(normalize(positionWorld.sub(cameraPosition))))));
  const clear = f(exp(far.mul(g.smoke).negate()));

  // Round every fire, worked out exactly for even smoke; billows drift through it.
  let halo: V3 = v3(vec3(0));
  for (const h of HALOS) {
    const from = v3(eye.sub(vec3(...h.at)));
    const b = f(dot(dir, from));
    const off2 = f(dot(from, from).sub(b.mul(b)).max(0.12));
    const s = f(float(1).div(sqrt(off2)));
    const seen = f(s.mul(atan(far.add(b).mul(s)).sub(atan(b.mul(s)))));
    // Where the line of sight passes closest to it.
    const near = v3(eye.add(dir.mul(b.negate().clamp(0, far))));
    const billow = f(bakedNoise(v3(near.mul(0.75).add(g.drift))).mul(0.55).add(bakedNoise(v3(near.mul(1.9).add(v3(g.drift).mul(2.3)))).mul(0.3)).add(1));
    halo = v3(halo.add(v3(g.glow[GROUPS.indexOf(h.of)]!).mul(seen.mul(billow).mul(h.much * 0.25))));
  }
  // Smoke swallows blue and green sooner than red.
  halo = v3(halo.mul(g.smoke).mul(vec3(1, 0.8, 0.62)));

  // The light from the door: only where the line of sight runs through it, in a few steps.
  const beam = Fn(() => {
    const k = 1 / SUN_WAY[0];
    const [t0, dt] = [f(eye.x.sub(DOOR.x).mul(k)), f(dir.x.mul(k))];
    const [y0, dy] = [f(eye.y.sub(t0.mul(SUN_WAY[1]))), f(dir.y.sub(dt.mul(SUN_WAY[1])))];
    const [z0, dz] = [f(eye.z.sub(t0.mul(SUN_WAY[2]))), f(dir.z.sub(dt.mul(SUN_WAY[2])))];
    const from = float(0).toVar();
    const to = float(far).toVar();
    const slab = (start: F, rate: F, low: number, high: number): void => {
      const r = f(rate.abs().lessThan(1e-4).select(float(1e-4), rate));
      const [p, q] = [f(float(low).sub(start).div(r)), f(float(high).sub(start).div(r))];
      from.assign(max(from, min(p, q)));
      to.assign(min(to, max(p, q)));
    };
    slab(y0, dy, DOOR.y0, DOOR.y1);
    slab(z0, dz, DOOR.z0, DOOR.z1);
    slab(t0, dt, 0, SHADOW.far);
    const sum = float(0).toVar();
    If(to.greaterThan(from), () => {
      const grain = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189));
      const stride = f(to.sub(from).div(steps));
      Loop({ start: int(0), end: int(steps) }, ({ i }) => {
        const p = v3(eye.add(dir.mul(from.add(stride.mul(float(i).add(grain))))));
        const billow = f(bakedNoise(v3(p.mul(0.62).add(v3(g.drift).mul(1.4)))).mul(0.8).add(bakedNoise(v3(p.mul(1.7).sub(g.drift))).mul(0.45)).add(0.85).max(0.1));
        sum.addAssign(doorLight(map, p, 0.05, false).mul(billow));
      });
      sum.mulAssign(stride);
    });
    return sum;
  })();
  // Smoke throws light on rather than back: towards the door it is brightest.
  const against = f(dot(dir, vec3(...SUN_WAY)).negate().mul(0.5).add(0.5));
  const shaft = v3(g.light.color.beam.mul(f(beam)).mul(against.mul(against).mul(1.5).add(0.35)).mul(g.smoke).mul(1.15));

  // What the smoke has of all light in the hall together.
  const even = v3(v3(g.glow[GROUPS.indexOf('lump')]!).mul(0.0012).add(v3(g.glow[1]!).mul(0.00016)).add(v3(g.glow[GROUPS.indexOf('sky')]!).mul(0.03)));
  return v3(color.mul(clear).add(even.mul(clear.oneMinus()).add(halo).add(shaft).mul(calm)));
}

const PLACES: Readonly<Partial<Record<Group, Point>>> = {
  iron: [IRON_AT[0], IRON_AT[1], IRON_AT[2]],
  lump: LUMP_AT,
  fire1: FIRES[0]!,
  fire2: FIRES[1]!,
  fire3: FIRES[2]!,
  fire4: FIRES[3]!,
  sky: [DOOR.x, (DOOR.y0 + DOOR.y1) / 2, (DOOR.z0 + DOOR.z1) / 2],
};
const PARTS = ['x', 'y', 'z', 'w'] as const;

export interface Surface {
  /** Its colour (linear), where it is in the hall and which way its body faces there. */
  readonly albedo: V3;
  readonly at: V3;
  readonly flat: V3;
  /** The same with its fine relief. */
  readonly fine?: V3;
  /** How much light the numbers it brought along stand for, group by group. */
  readonly full: readonly number[];
  /** What it mirrors of the lights: how sharp (a power) and how much. */
  readonly gloss?: number;
  readonly mirror?: F | number;
}

/** The light a surface sends to the eye: what the builder has worked out for each of its corners, by what every fire does just now. */
export function lit(g: Forge, map: Texture, s: Surface): V3 {
  const share = [v4(attribute<'vec4'>('_lit0', 'vec4')), v4(attribute<'vec4'>('_lit1', 'vec4'))];
  const eye = v3(inHall(v3(cameraPosition)));
  const back = v3(normalize(eye.sub(s.at)));
  const facing = s.fine ?? s.flat;
  const gloss = s.gloss ?? 0;
  let light: V3 = v3(vec3(0));
  let shine: V3 = v3(vec3(0));
  const mirrored = (to: V3): F => f(max(dot(facing, normalize(to.add(back))), 0).pow(gloss).mul((gloss + 8) / 26));
  GROUPS.forEach((name, i) => {
    const part = f(share[i >> 2]![PARTS[i & 3]!]);
    const here = v3(v3(g.glow[i]!).mul(part.mul(part).mul(s.full[i]!)));
    const place = PLACES[name];
    let turned: F = float(1);
    if (place && (s.fine || gloss > 0)) {
      const to = v3(normalize(vec3(...place).sub(s.at)));
      if (s.fine) turned = f(max(dot(s.fine, to), 0).add(0.22).div(max(dot(s.flat, to), 0).add(0.22)));
      if (gloss > 0) shine = v3(shine.add(here.mul(mirrored(to))));
    }
    light = v3(light.add(here.mul(turned)));
  });
  // The sun and the moon come straight in by the door.
  const sun = v3(vec3(-SUN_WAY[0], -SUN_WAY[1], -SUN_WAY[2]));
  const direct = v3(g.light.color.beam.mul(doorLight(map, s.at, 0.16, true)));
  light = v3(light.add(direct.mul(max(dot(facing, sun), 0))));
  if (gloss > 0) shine = v3(shine.add(direct.mul(mirrored(sun)).mul(0.6)));
  return shouldered(v3(s.albedo.mul(shouldered(light, 7)).add(shouldered(shine, 5).mul(float(0).add(s.mirror ?? 0)))));
}

/** Close to a fire a thousand times more light falls than at the end of the hall: what is too bright to be shown stays in its colour. */
export function shouldered(color: V3, most = 2.2): V3 {
  return v3(color.div(max(color.x, max(color.y, color.z)).div(most).add(1)));
}
