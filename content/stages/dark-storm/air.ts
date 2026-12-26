import { Matrix4, Vector2, Vector3, Vector4, type Node } from 'three/webgpu';
import { abs, atan, dot, exp, float, length, max, mix, normalize, pow, smoothstep, sqrt, uniform, uniformArray, vec3 } from 'three/tsl';
import { bakedNoise, type EnvFrame, type EnvironmentContext, type GroundField, type HourColors } from '@prismfall/sdk';
import { StormDirector, apparentDistance, flashEnvelope, makeRng, strikeDuration, thunderDelay, type Strike } from './director';
import { FIRE, LAMP, LIGHTNING, PASSED, RAIN, REAL, SUN_UP, THICK, along, hours, type HourName } from './hours';
import { AHEAD, DOWNWIND, DRAWN, EYE, NEAR, OPPOSITE, SEA, SHIP, SPEED, drawnAt, toward } from './place';
import { CHOP, RIPPLES, greatWaves, met, patchWaves, type Wave } from './waves';

/**
 * What all layers of Dark Storm share: the hour and its light, the waves, the wind and its gusts, the
 * strikes of lightning and what they light, and the ship with her fires. Whichever layer updates first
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
export type U1 = ReturnType<typeof _u1>;
const _u2 = () => uniform(new Vector2());
const _u3 = (x = 0, y = 0, z = 0) => uniform(new Vector3(x, y, z));
export type U3 = ReturnType<typeof _u3>;
const _um = () => uniform(new Matrix4());
type Array4 = ReturnType<typeof uniformArray>;

/** Strikes that light the world at once. */
export const FLASHES = 3;
/** The roof of the storm hangs so many metres over the water. */
export const ROOF = 470;
/** The dim leader comes down so long (seconds) before the stroke lights its channel. */
export const LEADER = 0.06;
/** Seconds back at which the sea is looked at again: foam that broke then still lies on it. */
export const EARLIER = [0.7, 1.7, 3.1] as const;
/** Lights on the ship that shine on what is round them: the tops of her three masts, her bowsprit, her stern lanterns. */
export const LAMPS = 5;
/** What a clear does to the sea: metres a second its gust runs, metres it is wide, seconds it lasts. */
export const GUST = { speed: 95, wide: 34, long: 4.5 } as const;

/** A strike that is being drawn and lights the world. */
export interface ActiveStrike {
  readonly strike: Strike;
  /** Frame time of its first return stroke (seconds). */
  readonly start: number;
  /** Where its channel leaves the cloud, where it ends, where its light comes from, and where the cloud glows: places as they are drawn. */
  readonly top: Vector3;
  readonly bottom: Vector3;
  readonly light: Vector3;
  readonly glow: Vector3;
  readonly glowWide: number;
  readonly peak: number;
  readonly long: number;
  readonly reduced: boolean;
  slot: number;
  /** How bright it is just now. */
  level: number;
}

export interface Gale {
  users: number;
  readonly time: U1;
  /** 0 night .. 1 day. */
  readonly day: U1;
  readonly sunUp: U1;
  readonly light: HourColors<HourName>;
  /** How far the roof of the storm has drawn away, how much rain falls, how thick the air is with it. */
  readonly passed: U1;
  readonly rain: U1;
  readonly thick: U1;
  readonly presence: U1;

  /** The great waves as the ship meets them; (radians a metre right and near, their length as radians, metres high) and where each is in its circle now and earlier. */
  readonly great: readonly Wave[];
  readonly greatIs: Array4;
  readonly greatAt: Vector4[];
  readonly greatNow: Array4;
  /** The small waves of the two patches, in one row each: radians a metre right and near, metres high, where it is. */
  readonly chop: PatchState;
  readonly ripples: PatchState;
  /** How high the sea goes (1 as it is); the music leads it. */
  readonly swell: U1;
  /** Metres that ship and viewer have sailed: what lies on the water has gone so far the other way. */
  readonly sailed: ReturnType<typeof _u2>;

  /** Metres the wind has carried the rain, the spray and the clouds, and how strong it blows just now (0..2). */
  readonly blown: ReturnType<typeof _u2>;
  readonly drift: U1;
  readonly gust: U1;
  windGain: number;
  /** The gust that a clear sends over the sea: metres it has come, and how strong it is. */
  readonly front: U1;
  readonly frontPower: U1;
  gustAge: number;
  gustPower: number;

  readonly director: StormDirector;
  readonly active: ActiveStrike[];
  readonly onStrike: Set<(a: ActiveStrike) => void>;
  /** Lights of the strikes: where they are and how bright; where the clouds glow and how wide; their channels, for the water. */
  readonly flashAt: Vector4[];
  readonly flash: Array4;
  readonly glowAt: Vector4[];
  readonly glow: Array4;
  /** Light of the whole flashing sky. */
  readonly skyFlash: U1;
  /** How bright a flash is, by the settings; the music leads the storm's temper. */
  flashGain: number;

  /** Where the ship is (from her own metres into the world), how real she is, her fires and lanterns (0..1) and their flicker. */
  readonly ship: ReturnType<typeof _um>;
  readonly real: U1;
  readonly fire: U1;
  fireGain: number;
  /** How the fires flare (0..1) at a landing, and how far the fire has run over her yards and ropes after a QUAD: 0 not at all .. 1 everywhere. */
  readonly flare: U1;
  readonly blaze: U1;
  /** Metres the fire of a QUAD has run from the place where the lightning found her. */
  readonly blazeFront: U1;
  blazeAge: number;
  /** Her bow has just gone into a wave: how hard (0..1), told once a plunge to whoever wants to know. */
  readonly onPlunge: Set<(power: number) => void>;
  readonly lantern: U1;
  /** Her lights: a place of the world and how bright. */
  readonly lampAt: Vector4[];
  readonly lamps: Array4;

  lastTime: number;
  readonly reduced: boolean;
}

export interface PatchState {
  readonly waves: readonly Wave[];
  readonly values: Vector4[];
  readonly node: Array4;
}

const gales = new WeakMap<GroundField, Gale>();

const patchOf = (waves: Wave[]): PatchState => {
  const values = waves.map((w) => new Vector4(w.kx, w.kz, w.a, w.phase));
  return { waves, values, node: uniformArray(values, 'vec4') };
};

export function galeOf(ctx: EnvironmentContext): Gale {
  const known = gales.get(ctx.ground);
  if (known) {
    known.users++;
    return known;
  }
  const still = greatWaves();
  const great = met(still);
  const greatIs = great.map((w) => new Vector4(w.kx, w.kz, Math.hypot(w.kx, w.kz), w.a));
  // The water itself has turned that far since: it does not sail along.
  const greatAt = still.map((w) => new Vector4(w.phase, w.w * EARLIER[0], w.w * EARLIER[1], w.w * EARLIER[2]));
  const many = (n: number, y = -1000): Vector4[] => Array.from({ length: n }, () => new Vector4(0, y, -1000, 0));
  const [flashAt, lampAt] = [many(FLASHES), many(LAMPS)];
  // A direction and a width from the first moment on: the shader divides by them.
  const glowAt = Array.from({ length: FLASHES }, () => new Vector4(0, 1, 0, 1));
  const g: Gale = {
    users: 1,
    time: _u1(),
    day: _u1(1),
    sunUp: _u1(25),
    light: hours(),
    passed: _u1(1),
    rain: _u1(),
    thick: _u1(0.3),
    presence: _u1(1),
    great,
    greatIs: uniformArray(greatIs, 'vec4'),
    greatAt,
    greatNow: uniformArray(greatAt, 'vec4'),
    chop: patchOf(patchWaves(CHOP)),
    ripples: patchOf(patchWaves(RIPPLES)),
    swell: _u1(1),
    sailed: _u2(),
    blown: _u2(),
    drift: _u1(),
    gust: _u1(),
    windGain: 0,
    front: _u1(),
    frontPower: _u1(),
    gustAge: Infinity,
    gustPower: 0,
    // Every storm is another one.
    director: new StormDirector((Math.random() * 4294967296) >>> 0),
    active: [],
    onStrike: new Set(),
    flashAt,
    flash: uniformArray(flashAt, 'vec4'),
    glowAt,
    glow: uniformArray(glowAt, 'vec4'),
    skyFlash: _u1(),
    flashGain: 1,
    ship: _um(),
    real: _u1(1),
    fire: _u1(),
    fireGain: 1,
    flare: _u1(),
    blaze: _u1(),
    blazeFront: _u1(),
    blazeAge: 1e4,
    onPlunge: new Set(),
    lantern: _u1(),
    lampAt,
    lamps: uniformArray(lampAt, 'vec4'),
    lastTime: -1,
    reduced: ctx.quality.reducedMotion,
  };
  g.light.set(1);
  gales.set(ctx.ground, g);
  return g;
}

export function releaseGale(ctx: EnvironmentContext): void {
  const g = gales.get(ctx.ground);
  if (g && --g.users <= 0) gales.delete(ctx.ground);
}

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Seconds in which the fire runs over the ship after a QUAD, burns on every rope, and goes out. */
export const BLAZE = { run: 1.1, stay: 3.4, out: 2.6 } as const;
/** How far it has run some seconds after the strike, 0..1, and how bright it still is. */
export const blazeAt = (age: number): number => (age < 0 || age > BLAZE.run + BLAZE.stay + BLAZE.out ? 0 : smooth(0, BLAZE.run, age) * smooth(BLAZE.run + BLAZE.stay + BLAZE.out, BLAZE.run + BLAZE.stay, age));

/** A gust sets out over the sea from the board. */
export function sendGust(g: Gale, power: number): void {
  if (g.gustAge < 0.6 && g.gustPower > power) return;
  g.gustAge = 0;
  g.gustPower = power;
}

/** Comfort and strength of the storm, from the player's settings. */
function comfortOf(ctx: EnvironmentContext): { mode: 'full' | 'calm' | 'off'; flashReduced: boolean; intensity: number; flash: number } {
  const events = ctx.uniforms.worldEvents.value;
  const mode = events < 0.25 ? 'off' : events < 0.75 || ctx.quality.reducedMotion ? 'calm' : 'full';
  const flashReduced = ctx.uniforms.flashLimit.value < 0.99;
  const intensity = Math.max(0.3, Math.min(2, ctx.uniforms.weatherIntensity?.value ?? 1));
  // Less light for who asks for less: flash reduction, the screen effects (none in VR, where a flash fills the view), the calmer modes.
  const flash = ctx.uniforms.flashLimit.value * (0.6 + 0.4 * ctx.uniforms.screenEffects.value) * (mode === 'off' ? 0.5 : mode === 'calm' ? 0.75 : 1);
  return { mode, flashReduced, intensity, flash };
}

/** How bright the strikes of the four strengths are. */
const PEAK = { 1: 0.34, 2: 0.55, 3: 0.95, 4: 1.25 } as const;

/** A place so many degrees to the right and so many metres off, as it is drawn, `high` metres over the calm water. */
export function placeAt(right: number, far: number, high: number, out = new Vector3()): Vector3 {
  const [dx, dy, dz] = [toward(right, 0)[0] * far, SEA + high - EYE.y, toward(right, 0)[2] * far];
  const d = Math.hypot(dx, dy, dz);
  const s = drawnAt(d) / d;
  return out.set(EYE.x + dx * s, EYE.y + dy * s, EYE.z + dz * s);
}

/** The place where the lightning finds the ship: the top of her mainmast. */
export const STRUCK = new Vector3(0, 30.1, -1.8);

function placeStrike(g: Gale, strike: Strike, time: number, comfort: ReturnType<typeof comfortOf>): ActiveStrike {
  const rand = makeRng(strike.seed ^ 0x51ed270b);
  const base = ROOF - 30 + rand() * 60;
  const { azimuth, distance, kind } = strike;
  let top: Vector3;
  let bottom: Vector3;
  let light: Vector3;
  let glow: Vector3;
  if (strike.accent && strike.level === 4) {
    // It strikes the ship.
    bottom = STRUCK.clone().applyMatrix4(g.ship.value);
    // It comes aslant from behind her: her masthead reaches to the upper edge of the picture, and one is to see its way.
    top = placeAt(SHIP.at + 14 + rand() * 3, 98, 51 + rand() * 4);
    light = placeAt(SHIP.at + 2, 88, 60);
    glow = placeAt(SHIP.at + 7, 1300, base + 60);
  } else if (kind === 'cloudToGround') {
    bottom = placeAt(azimuth, distance, 0);
    top = placeAt(azimuth + (rand() - 0.5) * 12, distance * (0.85 + rand() * 0.3), base);
    light = bottom.clone().lerp(top, 0.3);
    // Where the channel leaves the cloud; the rain under it glows as well.
    glow = placeAt(azimuth, distance, base * (0.62 + rand() * 0.2));
  } else if (kind === 'cloudToCloud') {
    top = placeAt(azimuth, distance, base - 30 - rand() * 50);
    bottom = placeAt(azimuth + (rand() < 0.5 ? -1 : 1) * (10 + rand() * 18), distance * (0.8 + rand() * 0.5), base - 20 - rand() * 60);
    light = top.clone().lerp(bottom, 0.5);
    glow = light.clone();
  } else {
    top = placeAt(azimuth, distance, base + 300);
    bottom = top.clone();
    light = placeAt(azimuth, distance, base + 100);
    glow = placeAt(azimuth, distance, base + 160 + rand() * 250);
  }
  const reduced = comfort.flashReduced;
  return {
    strike,
    start: time + (reduced ? 0 : LEADER),
    top,
    bottom,
    light,
    glow,
    glowWide: 11 + strike.energy * 13 + (kind === 'intracloud' ? 5 : 0),
    peak: Math.pow(strike.energy, 1.3) * PEAK[strike.level] * comfort.flash,
    long: strikeDuration(strike.strokes, reduced),
    reduced,
    slot: -1,
    level: 0,
  };
}

/** Where the other arm of the lightning that finds the ship comes down: degrees to the right, metres. */
export const FORK = { from: -33, to: -22, near: 720, far: 980 } as const;

/** Lightning forks: while one arm finds the ship, the other goes down into the open sea where nothing stands before it. Both light up in the same strokes: it is one flash. */
function forked(g: Gale, a: ActiveStrike, time: number, comfort: ReturnType<typeof comfortOf>): ActiveStrike {
  const rand = makeRng(a.strike.seed ^ 0x2f6e2b1);
  const other: Strike = { ...a.strike, kind: 'cloudToGround', accent: false, level: 3, seed: a.strike.seed ^ 0x5bd1e995, azimuth: FORK.from + rand() * (FORK.to - FORK.from), distance: FORK.near + rand() * (FORK.far - FORK.near) };
  return placeStrike(g, other, time, comfort);
}

const _v = new Vector3();

function tickStrikes(ctx: EnvironmentContext, g: Gale, frame: EnvFrame, dt: number, day: number): void {
  const comfort = comfortOf(ctx);
  const d = g.director;
  Object.assign(d.comfort, { mode: comfort.mode, flashReduced: comfort.flashReduced, intensity: comfort.intensity });
  const left = along(LIGHTNING, day);
  d.ebb = left;
  const shown = frame.presence > 0.5;
  for (const strike of d.update(dt, { section: frame.audio.sectionIntensity, progress: frame.game.progress })) {
    const a = placeStrike(g, strike, frame.time, comfort);
    for (const arm of strike.accent && strike.level === 4 ? [a, forked(g, a, frame.time, comfort)] : [a]) {
      g.active.push(arm);
      g.onStrike.forEach((tell) => tell(arm));
    }
    if (!shown) continue;
    // Its crack comes with the flash when it is near, its thunder as long after it as the way takes.
    const lead = a.start - frame.time;
    const near = strike.accent && strike.level === 4;
    const apparent = near ? 160 : apparentDistance(strike.distance);
    const p = strike.kind === 'cloudToGround' ? a.bottom : a.light;
    const thunder = d.levels.thunder;
    const here = { x: p.x, y: p.y, z: p.z, distance: apparent, tag: strike.id };
    if (strike.level === 4 || (strike.level === 3 && strike.distance < 700 && strike.kind === 'cloudToGround')) ctx.sounds.storm?.({ kind: 'crack', ...here, energy: strike.energy * (0.7 + 0.3 * thunder), delay: lead });
    ctx.sounds.storm?.({
      kind: 'thunder',
      ...here,
      energy: Math.min(1, strike.energy * (0.55 + 0.45 * thunder)),
      delay: (near ? 0.35 : thunderDelay(strike.distance)) + lead,
      seed: strike.seed,
      strokes: strike.strokes,
      channel: strike.kind === 'cloudToGround' ? 'ground' : 'cloud',
    });
  }
  let sky = 0;
  for (let i = g.active.length - 1; i >= 0; i--) {
    const a = g.active[i]!;
    const t = frame.time - a.start;
    if (t > a.long) {
      g.active.splice(i, 1);
      continue;
    }
    a.level = a.peak * flashEnvelope(a.strike.strokes, t, a.reduced) * frame.presence * g.flashGain;
    // The lit clouds light everything from above: much when it is near, little from far away.
    sky += (a.level * (a.strike.kind === 'intracloud' ? 0.24 : 0.36)) / (1 + a.light.distanceTo(_v.set(EYE.x, EYE.y, EYE.z)) / 1100);
  }
  const ranked = [...g.active].sort((p, q) => q.level - p.level);
  for (let i = 0; i < FLASHES; i++) {
    const a = ranked[i];
    const on = a !== undefined && a.level > 5e-4;
    if (on) {
      g.flashAt[i]!.set(a.light.x, a.light.y, a.light.z, a.level);
      // Towards the glow as it is seen from the eye, and how many degrees it is wide.
      _v.copy(a.glow).sub({ x: EYE.x, y: EYE.y, z: EYE.z }).normalize();
      g.glowAt[i]!.set(_v.x, _v.y, _v.z, a.glowWide);
    } else g.flashAt[i]!.w = 0;
  }
  g.skyFlash.value = sky;
}

export function tick(ctx: EnvironmentContext, g: Gale, frame: EnvFrame): void {
  if (frame.time === g.lastTime) return;
  g.lastTime = frame.time;
  const dt = Math.min(Math.max(frame.dt, 0), 0.1);
  const pace = g.reduced ? 0.5 : 1;
  const t = (g.time.value += dt * pace);
  const day = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
  g.presence.value = frame.presence;
  g.day.value = day;
  g.sunUp.value = along(SUN_UP, day);
  g.light.set(day);
  g.passed.value = along(PASSED, day);
  g.thick.value = along(THICK, day);
  g.real.value = along(REAL, day);

  // ---- The waves: each a little further in its circle. Worked out here, a long game does not make them coarse
  g.sailed.value.set(AHEAD.x * SPEED * t, AHEAD.z * SPEED * t);
  g.great.forEach((w, i) => {
    g.greatAt[i]!.x = (w.phase - w.w * t) % (2 * Math.PI);
  });
  for (const patch of [g.chop, g.ripples]) {
    patch.waves.forEach((w, i) => {
      patch.values[i]!.w = (w.phase - w.w * t) % (2 * Math.PI);
    });
  }

  // ---- Lightning, then the wind of the same storm
  tickStrikes(ctx, g, frame, dt * pace, day);
  const L = g.director.levels;
  const events = ctx.uniforms.worldEvents.value;
  g.gustAge += dt;
  const running = g.gustAge < GUST.long;
  g.front.value = running ? 20 + g.gustAge * GUST.speed : 0;
  g.frontPower.value = running ? g.gustPower * events * smooth(GUST.long, GUST.long * 0.4, g.gustAge) * smooth(0, 0.12, g.gustAge) : 0;
  const own = running ? g.gustPower * events * smooth(1.6, 0.2, g.gustAge) : 0;
  g.gust.value = Math.min(1.6, L.gust * 0.8 + own * 0.9 + g.windGain);
  const wind = 15 + L.wind * 11 + g.gust.value * 9;
  g.blown.value.x += DOWNWIND.x * wind * dt * pace;
  g.blown.value.y += DOWNWIND.z * wind * dt * pace;
  g.drift.value += (0.7 + L.cloudSpeed * 0.7) * dt * pace;
  g.rain.value = along(RAIN, day) * Math.min(1.4, L.rain * (1 + 0.25 * g.gust.value));

  // ---- The fires on her masts
  g.flare.value *= Math.exp(-dt / 0.42);
  g.blazeAge += dt;
  g.blaze.value = blazeAt(g.blazeAge) * events;
  g.blazeFront.value = Math.max(0, g.blazeAge) * 46;
  g.fire.value = along(FIRE, day) * Math.max(0, g.fireGain) * (1 + 0.9 * g.flare.value) + g.blaze.value * 0.8 * smooth(0.75, 0.4, day);
  g.lantern.value = along(LAMP, day) * (1 + (g.reduced ? 0 : 0.08 * Math.sin(t * 5.1) + 0.06 * Math.sin(t * 8.7 + 1)));

  if (frame.presence > 0.02) {
    ctx.sounds.weather?.({
      rain: g.rain.value * frame.presence,
      wind: (L.wind * 0.85 + 0.15) * (1 - 0.55 * day) * frame.presence,
      gust: Math.min(1, g.gust.value) * (1 - 0.4 * day) * frame.presence,
      surfaces: { water: 1, wood: 0.12, rock: 0, foliage: 0 },
    });
  }
}

// ---- The shaders' side

const RAD = Math.PI / 180;

/** Towards the sun, which is behind the viewer. */
export const sunDir = (g: Gale): V3 => {
  const [x, , z] = toward(OPPOSITE + 180, 0);
  const up = f(g.sunUp.mul(RAD));
  return v3(vec3(up.cos().mul(x), up.sin(), up.cos().mul(z)));
};
/** 0 while the sun is under the horizon .. 1 when all of it is up. */
export const risen = (g: Gale): F => f(smoothstep(-1.2, 2.4, g.sunUp));

/** Where a true place of the sea or the land is drawn (`place.ts`): along the same line of sight, so far that the world holds it. */
export function drawn(at: V3): V3 {
  const eye = vec3(EYE.x, EYE.y, EYE.z);
  const way = v3(at.sub(eye));
  const far = f(length(way));
  const near = f(float(NEAR).add(exp(far.sub(NEAR).div(-DRAWN.more)).oneMinus().mul(DRAWN.more)));
  return v3(eye.add(way.mul(far.lessThan(NEAR).select(float(1), near.div(far)))));
}

/** A little light that comes from under the clouds at the horizon behind the ship: it is what shows her as a shape in the night. */
export function gleam(g: Gale, dir: V3): F {
  const right = f(atan(dir.x, dir.z.negate()).div(RAD));
  const off = f(right.sub(SHIP.at + 5).div(17));
  const up = f(dir.y.div(0.085));
  return f(exp(off.mul(off).add(up.mul(up)).negate()).mul(mix(float(1), 0.35, g.day)));
}

/** What the air full of rain looks like in a direction. */
export function hazeColour(g: Gale, dir: V3): V3 {
  const c = g.light.color;
  const low = f(exp(max(dir.y, 0).mul(-7)));
  const night = f(g.day.oneMinus());
  let out: V3 = v3(mix(c.dark.mul(0.6).add(c.cloud.mul(0.25)), c.haze, low.mul(0.75).add(0.25)));
  out = v3(out.add(c.sky.mul(gleam(g, dir).mul(night.mul(0.5).add(0.12)))));
  return v3(out.add(c.flash.mul(flashIn(g, dir, 1.5).mul(0.32))));
}

/** How much of the light of the strikes one sees in a direction: `wide` times as far round them as in the clouds. */
export function flashIn(g: Gale, dir: V3, wide = 1): F {
  let sum: F = float(0);
  for (let i = 0; i < FLASHES; i++) {
    const at = v4(g.flash.element(i));
    const glow = v4(g.glow.element(i));
    const off = f(dot(dir, glow.xyz).oneMinus().max(0).mul(2 / RAD / RAD));
    const size = f(glow.w.mul(wide));
    sum = f(sum.add(at.w.mul(exp(off.div(size.mul(size)).negate()).add(float(0.22).div(off.div(size.mul(size)).mul(1.6).add(1))))));
  }
  return sum;
}

/** What the lightning gives something at a place that faces `normal`: from the strikes themselves, and from the whole flashing sky. */
export function flashOn(g: Gale, at: V3, normal: V3, soft: F | number = 0): F {
  let sum: F = float(0);
  const wrap = f(float(0.15).add(soft));
  for (let i = 0; i < FLASHES; i++) {
    const p = v4(g.flash.element(i));
    const way = v3(p.xyz.sub(at));
    const d = f(length(way));
    const on = f(max(dot(normal, way.div(d)).add(wrap).div(wrap.add(1)), 0));
    sum = f(sum.add(p.w.mul(on).mul(1.9).div(pow(d.div(330), 1.5).add(1))));
  }
  return f(sum.add(g.skyFlash.mul(normal.y.mul(0.42).add(0.7)).mul(1.5)));
}

/** What her lights give something at a place that faces `normal`: the violet of the fires in x, the gold of the lanterns in y. */
export function lampsOn(g: Gale, at: V3, normal: V3, soft: F | number = 0, reach = 5): V2 {
  let fire: F = float(0);
  const wrap = f(float(0.2).add(soft));
  const one = (i: number): F => {
    const p = v4(g.lamps.element(i));
    const way = v3(p.xyz.sub(at));
    const d2 = f(dot(way, way).max(0.04));
    const on = f(max(dot(normal, way.div(sqrt(d2))).add(wrap).div(wrap.add(1)), 0));
    return f(p.w.mul(on).div(d2.div(reach * reach).add(1)));
  };
  for (let i = 0; i < LAMPS - 1; i++) fire = f(fire.add(one(i)));
  return v2(vec3(fire, one(LAMPS - 1), 0).xy);
}

/** The air between the eye and something `far` metres off: rain and spray, in drifts, lit from the clouds. */
export function inGale(g: Gale, color: V3, dir: V3, far: F, at?: V3): V3 {
  let thick: F = f(g.thick);
  if (at) {
    const q = vec3(at.x.sub(g.blown.x).div(210), g.time.mul(0.03), at.z.sub(g.blown.y).div(210));
    thick = f(thick.mul(bakedNoise(v3(q)).mul(0.55).add(1)));
  }
  const left = f(exp(far.mul(thick).div(-1150)));
  return v3(mix(hazeColour(g, dir), color, left));
}

/** How a gust that runs out from the board stirs the sea at a true place: 1 in its front. */
export function gustOn(g: Gale, far: F): F {
  const off = f(far.sub(g.front).div(GUST.wide));
  // Sharp in front, a long tail behind.
  return f(off.greaterThan(0).select(exp(off.mul(off).mul(-7)), exp(off.mul(0.75))).mul(g.frontPower));
}

/** 0 straight ahead, where the board stands .. 1 at the sides. */
export const sideOf = (dir: V3, from = 7.5, to = 20): F => f(smoothstep(from * RAD, to * RAD, abs(atan(dir.x, dir.z.negate()))));

export const facing = (at: V3): { readonly dir: V3; readonly far: F } => {
  const way = v3(at.sub(vec3(EYE.x, EYE.y, EYE.z)));
  return { dir: v3(normalize(way)), far: f(length(way)) };
};
