import { Color, Data3DTexture, DataUtils, HalfFloatType, LinearFilter, RGFormat, RepeatWrapping, Vector3, Vector4, type Node } from 'three/webgpu';
import { abs, atan, cameraPosition, exp, float, length, max, min, mix, normalize, smoothstep, sqrt, texture3D, uniform, uniformArray, vec3 } from 'three/tsl';
import { bakedNoise, seeded, type EnvFrame, type EnvironmentContext, type GroundField } from '@prismfall/sdk';
import { HOURS, hourLight, skyDirection, type HourColor } from './hours';
import { EYE, PLAIN, WALL, WIND } from './place';
import { GLOWS, GUST, GUSTS, COURSE, Glows, Gusts, Storm, along, clamp01, glowAt, smooth, type Course } from './storm';

/**
 * What every layer of Wall of Sand shares: where the storm is, how it blows, what light the hour gives, and
 * how much sand hangs between the eye and a place. The layers are separate so that each can be tuned
 * and left out; the air makes one weather of them. Whichever layer updates first in a frame moves it on.
 */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export type V4 = Node<'vec4'>;
/** Names the type of a node where TSL's own typing gives up. */
export const as = <T>(n: unknown): T => n as T;
export const f = (n: unknown): F => n as F;
export const v3 = (n: unknown): V3 => n as V3;

const _u1 = (v = 0) => uniform(v);
const _u3 = () => uniform(new Vector3());
export type U1 = ReturnType<typeof _u1>;
export type U3 = ReturnType<typeof _u3>;

export { EYE, PLAIN, WALL, WIND };
/** Seconds a gust needs from the storm to a place: 0 at the wreck, more to the left and towards the viewer. */
export const gustDelay = (x: number, z: number): number => ((x - 70) * WIND.x + (z + 60) * WIND.z) / GUST.speed;

export interface AirUniforms {
  /** Seconds of the storm's own clock. */
  readonly time: U1;
  /** Units the wind has carried the air since the world was built (rises faster when it blows harder). */
  readonly blown: U1;
  /** The same for the slow boiling of the wall. */
  readonly boil: U1;
  /** How hard it blows, 0..1, without the gusts. */
  readonly wind: U1;
  /** The gusts on their way: start and strength of two each. */
  readonly gusts: ReturnType<typeof uniformArray>;
  /** Distance of the wall ahead of the viewer, and how much of the storm there is (0 while a new one has not come up). */
  readonly front: U1;
  readonly here: U1;
  /** How much sand hangs around the viewer, 0..1. */
  readonly dust: U1;
  /** 0 night .. 1 day. */
  readonly day: U1;
  /** Towards the light: the moon, later the sun. Both stand behind the viewer's left shoulder. */
  readonly light: U3;
  /** How far down the wall the first sunlight has come (height over the plain above which it is lit), and how much of the light is the sun's. */
  readonly lit: U1;
  readonly rising: U1;
  readonly color: Readonly<Record<HourColor, U3>>;
  /** Light inside the wall: x (units right), y (height), z (depth behind its face), strength. */
  readonly glows: ReturnType<typeof uniformArray>;
  /** All the glows together, for what they shine on. */
  readonly shine: U1;
  /** The surge a QUAD lets loose: how far it has come (distance from the viewer) and its strength. */
  readonly surge: U1;
  readonly surgeHigh: U1;
  /** What the music may do to the storm: how much it swells. */
  readonly swell: U1;
}

export interface Air {
  users: number;
  readonly u: AirUniforms;
  readonly storm: Storm;
  readonly gusts: Gusts;
  readonly glows: Glows;
  /** Round lumps like a cauliflower's in x, finer unrest in y: a volume that repeats after `LUMPS` lumps. */
  readonly lumps: Data3DTexture;
  course: Course;
  /** Reactive targets of the storm layer: they scale what the course says. */
  readonly pull: { wind: { value: number }; light: { value: number }; swell: { value: number } };
  readonly glowValues: Vector4[];
  readonly gustValues: Vector4[];
  /** The glows that began in this frame (for their thunder). */
  born: { az: number; up: number; strength: number }[];
  surgeAge: number;
  /** How large it was let loose, 0..1. */
  surgeSize: number;
  lastTime: number;
  reduced: boolean;
}

/** Lumps along a side of the noise volume, and texels along a lump. */
export const LUMPS = 6;
const FINE = 12;

/**
 * Lumps as a cauliflower has them: 1 in the middle of each, falling to a sharp crease where two meet.
 * The second channel is the distance to the second nearest, for a finer unrest that is not round.
 */
export function lumpValues(cells = LUMPS, fine = FINE, seed = 5): Float32Array {
  const rand = seeded(seed);
  const n = cells * fine;
  const points = new Float32Array(cells ** 3 * 3).map(() => 0.14 + 0.72 * rand());
  const out = new Float32Array(n ** 3 * 2);
  const wrap = (i: number): number => (i + cells) % cells;
  let o = 0;
  for (let k = 0; k < n; k++)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const [x, y, z] = [(i + 0.5) / fine, (j + 0.5) / fine, (k + 0.5) / fine];
        const [cx, cy, cz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
        let [a, b] = [9, 9];
        for (let dz = -1; dz <= 1; dz++)
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const p = ((wrap(cz + dz) * cells + wrap(cy + dy)) * cells + wrap(cx + dx)) * 3;
              const ex = cx + dx + points[p]! - x, ey = cy + dy + points[p + 1]! - y, ez = cz + dz + points[p + 2]! - z;
              const d = ex * ex + ey * ey + ez * ez;
              if (d < a) {
                b = a;
                a = d;
              } else if (d < b) b = d;
            }
        out[o++] = Math.max(0, 1 - a * 1.05);
        out[o++] = Math.min(1, Math.sqrt(b) - Math.sqrt(a));
      }
  return out;
}

function lumpVolume(): Data3DTexture {
  const n = LUMPS * FINE;
  const values = lumpValues();
  const half = new Uint16Array(values.length);
  for (let i = 0; i < half.length; i++) half[i] = DataUtils.toHalfFloat(values[i]!);
  const t = new Data3DTexture(half, n, n, n);
  t.format = RGFormat;
  t.type = HalfFloatType;
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

const airs = new WeakMap<GroundField, Air>();

/** The air of this world; every call has to be given back with `releaseAir`. */
export function airOf(ctx: EnvironmentContext): Air {
  const known = airs.get(ctx.ground);
  if (known) {
    known.users++;
    return known;
  }
  const glowValues = Array.from({ length: GLOWS }, () => new Vector4());
  const gustValues = Array.from({ length: GUSTS }, () => new Vector4(-999, 0, 0, 0));
  const u: AirUniforms = {
    time: _u1(),
    blown: _u1(),
    boil: _u1(),
    wind: _u1(COURSE.wind[0]![1]),
    gusts: uniformArray(gustValues, 'vec4'),
    front: _u1(COURSE.front[0]![1]),
    here: _u1(1),
    dust: _u1(),
    day: _u1(1),
    light: _u3(),
    lit: _u1(),
    rising: _u1(),
    color: Object.fromEntries((Object.keys(HOURS) as HourColor[]).map((k) => [k, _u3()])) as unknown as Record<HourColor, U3>,
    glows: uniformArray(glowValues, 'vec4'),
    shine: _u1(),
    surge: _u1(2000),
    surgeHigh: _u1(),
    swell: _u1(),
  };
  const air: Air = {
    users: 1,
    u,
    storm: new Storm(),
    gusts: new Gusts(seeded(41)),
    glows: new Glows(seeded(77)),
    lumps: lumpVolume(),
    course: COURSE,
    pull: { wind: { value: 1 }, light: { value: 1 }, swell: { value: 0 } },
    glowValues,
    gustValues,
    born: [],
    surgeAge: Infinity,
    surgeSize: 0,
    lastTime: -1,
    reduced: ctx.quality.reducedMotion,
  };
  hourLight(u, 1);
  airs.set(ctx.ground, air);
  return air;
}

export function releaseAir(ctx: EnvironmentContext): void {
  const air = airs.get(ctx.ground);
  if (!air || --air.users > 0) return;
  air.lumps.dispose();
  airs.delete(ctx.ground);
}

/** A QUAD's surge: seconds on its way, how far out it is first seen, and where it has thinned out. */
export const SURGE = { seconds: 8, from: 520, until: 40 } as const;

/** Moves the storm on by one frame, once, whoever asks first. */
export function tick(ctx: EnvironmentContext, air: Air, frame: EnvFrame): void {
  if (frame.time === air.lastTime) return;
  air.lastTime = frame.time;
  const { u, storm } = air;
  const dt = Math.min(frame.dt, 0.1);
  const slow = air.reduced ? 0.35 : 1;
  u.time.value += dt;
  const now = u.time.value;

  storm.step(dt, frame.game.progress, frame.game.daylight ?? 1);
  u.here.value = storm.here * storm.here * (3 - 2 * storm.here);
  u.front.value = along(air.course.front, storm.at);
  const dust = along(air.course.dust, storm.at) * u.here.value;
  u.dust.value = clamp01(dust);
  u.wind.value = clamp01(along(air.course.wind, storm.at) * air.pull.wind.value);
  u.swell.value = air.pull.swell.value;
  air.gusts.step(now, u.wind.value);
  air.gusts.list.forEach((g, i) => air.gustValues[i]!.set(g.start, g.strength * (air.reduced ? 0.4 : 1), 0, 0));
  const gust = air.gusts.at(now, 0.5);
  u.blown.value += dt * slow * (9 + 34 * u.wind.value + 13 * Math.min(1.2, gust));
  u.boil.value += dt * slow * (1 + 1.4 * smooth(0.6, 0.72, storm.at) + 0.35 * air.pull.swell.value);

  const day = clamp01(frame.game.daylight ?? 1);
  u.day.value = day;
  hourLight(u, day);

  // Light in the wall: at night all of it, by day what is left of it in the shade of a thick wall, and again more inside the storm.
  const comfort = { events: ctx.uniforms.worldEvents.value, still: ctx.uniforms.flashLimit.value < 0.99 };
  const share = Math.max(1 - 0.86 * smooth(0.25, 0.85, day), 0.5 * u.dust.value);
  air.born = air.glows.step(now, share * u.here.value, comfort).map((g) => ({ az: g.az, up: g.up, strength: g.strength }));
  let shine = 0;
  air.glows.list.forEach((g, i) => {
    const lit = glowAt(g, now, comfort.still) * ctx.uniforms.flashLimit.value * air.pull.light.value * frame.presence;
    const away = Math.max(110, u.front.value);
    air.glowValues[i]!.set(away * Math.tan((g.az * Math.PI) / 180), g.up * WALL, g.deep, lit);
    shine += lit;
  });
  u.shine.value = Math.min(1.5, shine);

  air.surgeAge += dt;
  const t = air.surgeAge / SURGE.seconds;
  if (t < 1 && u.front.value > 160) {
    const from = Math.min(SURGE.from, u.front.value * 0.94);
    // It grows in the picture as fast at its end as at its beginning.
    u.surge.value = from * (SURGE.until / from) ** (t ** 1.15);
    u.surgeHigh.value = air.surgeSize * smooth(0, 0.16, t) * smooth(1, 0.87, t);
  } else {
    u.surge.value = 2000;
    u.surgeHigh.value = 0;
  }
}

// ---- The shaders' side

/** How strongly it blows at a place (the wind and the gusts that are there now): about 0.3 to 2. */
export function windNode(air: Air, x: F, z: F): F {
  const delay = x.sub(70).mul(WIND.x).add(z.add(60).mul(WIND.z)).div(GUST.speed);
  let sum: F = f(air.u.wind);
  for (let i = 0; i < GUSTS; i++) {
    const g = as<V4>(air.u.gusts.element(i));
    const t = max(air.u.time.sub(g.x).sub(delay), 0);
    const rise = exp(t.div(-GUST.rise)).oneMinus();
    sum = f(sum.add(rise.mul(rise).mul(exp(t.div(-GUST.fall))).mul(g.y).mul(GUST.full)));
  }
  return sum;
}

/** The lumps at a point (in lumps): x round, y unrest. Read without mip levels: safe in a loop. */
export const lumpNode = (air: Air, p: V3): V2 => as<V2>(as<V4>(as<{ level(l: unknown): unknown }>(texture3D(air.lumps, p.div(LUMPS))).level(float(0))).xy);

/** 0 straight ahead, where the board stands .. 1 at the sides: how much of its light a place may keep. `from` and `to` in degrees. */
export const sideOf = (p: V3, from = 8.5, to = 24): F =>
  f(smoothstep((from * Math.PI) / 180, (to * Math.PI) / 180, abs(atan(p.x.sub(EYE.x), max(float(EYE.z).sub(p.z), 0.01)))));

/** What sand in the air looks like in a direction: the foot of the wall while it stands before us, the driving murk once it is here. */
export function dustColor(air: Air, dir: V3): V3 {
  const { u } = air;
  const sunward = dir.dot(u.light).mul(0.5).add(0.5);
  const murk = v3(mix(u.color.murk, u.color.murkLight, f(sunward.mul(sunward).mul(0.55).add(smoothstep(-0.12, 0.5, dir.y).mul(0.5)))));
  const foot = v3(u.color.foot);
  return v3(mix(foot, murk, smoothstep(0.02, 0.5, u.dust)));
}

/**
 * How much of a place the sand between it and the eye hides, 0..1: the wall, once the place lies
 * behind its face; the haze of the day; and the storm itself while the viewer stands in it.
 */
export function dustTo(air: Air, p: V3): F {
  const { u } = air;
  const way = p.sub(cameraPosition);
  const d = length(way);
  const face = float(EYE.z).sub(u.front);
  // Units of the way that lie behind the wall's face; its foot reaches a little ahead of it.
  const behind = max(face.sub(p.z).add(16), 0);
  const through = behind.div(max(way.z.negate().div(max(d, 1e-3)), 0.12));
  const wall = min(through, d).div(26).mul(u.here).mul(smoothstep(-260, 0, u.front));
  const haze = d.mul(u.color.air.x).mul(1e-3);
  const low = exp(max(p.y.sub(PLAIN), 0).div(-46)).mul(0.6).add(0.4);
  // The storm itself comes in waves: what stands in it is lost from sight and shows itself again.
  const wave = bakedNoise(v3(vec3(p.x.div(75).sub(u.blown.mul(WIND.x / 75)), u.time.mul(0.13), p.z.div(75).sub(u.blown.mul(WIND.z / 75))))).mul(1.1).add(1).clamp(0.45, 1.7);
  const storm = d.div(64).mul(u.dust.mul(u.dust)).mul(low.mul(0.35).add(0.65)).mul(wave);
  return f(exp(wall.add(haze).add(storm).negate()).oneMinus());
}

/** A colour with the sand in front of it. */
export const inDust = (air: Air, color: V3, p: V3): V3 => {
  const dir = v3(normalize(p.sub(cameraPosition)));
  return v3(mix(color, dustColor(air, dir), dustTo(air, p)));
};

/** Light on a sunlit or moonlit surface with this normal (`open`: how much of the direct light reaches it); the glow of the lightning comes from the wall. */
export function lightOn(air: Air, n: V3, wrap = 0, open: F = float(1)): V3 {
  const { u } = air;
  const direct = max(n.dot(u.light).add(wrap).div(1 + wrap), 0).mul(open);
  const above = n.y.mul(0.5).add(0.5);
  const flash = max(n.dot(vec3(0, 0.35, -0.94)).add(0.35), 0).mul(u.shine).mul(0.27);
  const blocked = exp(u.dust.mul(-3.2));
  // What the lit ground throws back: a shadow over bright sand is brown and not blue.
  const back = n.y.mul(-0.42).add(0.42).mul(blocked);
  return v3(
    u.color.sun
      .mul(direct)
      .mul(blocked)
      .add(u.color.sky.mul(above.mul(0.75).add(0.25)))
      .add(u.color.sun.mul(vec3(0.42, 0.25, 0.13)).mul(back))
      .add(u.color.glow.mul(flash)),
  );
}

/** The picture's grade (contrast, then the tone curve) swallows the darkest light: what lies under everything else asks for its colour through this. */
export function asShown(color: V3, contrast = 1.05): V3 {
  const least = max(min(color.x, min(color.y, color.z)), 0).min(0.04);
  return v3(color.add(sqrt(least).mul(0.4).sub(least)).add(0.18 * (contrast - 1)).div(contrast));
}

/** A colour as it is written, for the shaders. */
export function paint(hex: string): V3 {
  const c = new Color(hex);
  return v3(vec3(c.r, c.g, c.b));
}

export { skyDirection };
