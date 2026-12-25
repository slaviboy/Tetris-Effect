import { Color, DataTexture, FloatType, NearestFilter, RGBAFormat, Vector4, type Node } from 'three/webgpu';
import { abs, clamp, cos, dot, exp, float, floor, int, ivec2, length, max, min, mix, pow, sin, smoothstep, step, textureLoad, uniform, uniformArray, vec2, vec3 } from 'three/tsl';
import { floatUniform, z, type EnvFrame, type EnvironmentContext } from '@prismfall/sdk';
import { colonies, easeGrowth, growthFor, LIT_OVER, type Colony } from './colony';
import { DRIP_SLOTS, type Drip } from './drips';
import { EchoRing, PULSE_SLOTS, PULSES, RETURN, type EchoShape } from './echo';
import { Cave, EYE } from './field';
import type { StreamClock } from './flight';
import { SLACK, type Sight } from './sight';

/**
 * What every layer of Echo Hollow shares within one built world: the rock itself, the echoes in the
 * air, the drops on the lake, how far the glow-worms have settled and what hides what. The
 * echoCave layer comes first in the manifest and says how all of it is made; the others find it
 * here.
 *
 * The shader side of the pure modules is here as well: `echoLight` computes what `pulseLight` in
 * echo.ts does, `seenFrom` what `sees` in sight.ts, `water` what the lake does to what it mirrors.
 */

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export type V4 = Node<'vec4'>;
export const cast = <T>(n: unknown): T => n as T;

export type U1 = ReturnType<typeof floatUniform>;

/** Things in the cave that can glow of themselves and light the rock round them, all together. */
export const GLOWS = 8;

/** How a pulse of sound lights the rock. */
export const zEcho = z.object({
  /** World units a second. A QUAD's light takes `reach / speed` seconds to the far galleries. */
  speed: z.number().min(8).max(200).default(36),
  /** Seconds the front takes to rise, and the crest to fall behind it: how thin the shell is. */
  ahead: z.number().min(0.01).max(2).default(0.09),
  shell: z.number().min(0.02).max(3).default(0.26),
  /** Seconds the ember behind the crest lasts. */
  cool: z.number().min(0.05).max(10).default(1.15),
  /** Light of the crest, the ember and the long afterglow. */
  crest: z.number().min(0).max(8).default(1.15),
  ember: z.number().min(0).max(6).default(0.9),
  after: z.number().min(0).max(6).default(0.72),
  /** Distance of the walls the great pulses come back from. */
  wall: z.number().min(40).max(600).default(300),
});

/** Colours by distance: [distance, colour as it looks on screen], near to far. */
export type Stops = readonly (readonly [number, string])[];

export interface HollowOptions {
  readonly seed: number;
  readonly lake: number;
  readonly echo: EchoShape;
  /** Number of glow-worm colonies. */
  readonly colonies: number;
  /** What the cave's colours are, by distance: everything an echo shows takes them. */
  readonly colors: Stops;
}

export const HOLLOW_DEFAULTS: HollowOptions = {
  seed: 11,
  lake: -12.5,
  echo: zEcho.parse({}),
  colonies: 34,
  colors: [
    [38, '#ff62a8'],
    [66, '#e06cff'],
    [112, '#8a55ff'],
    [190, '#3f62ff'],
    [330, '#2456e0'],
  ],
};

export interface Hollow {
  readonly options: HollowOptions;
  /** The player has things drawn as solid 3D models: rock, crystals, bats. What hides what is then told by the picture's own depth. */
  readonly solid: boolean;
  readonly cave: Cave;
  readonly colonies: readonly Colony[];
  readonly echo: EchoRing;
  /** What hides what, as a texture for the shaders; null until the cave has been surveyed (`showSight`). */
  sight: (Sight & { readonly map: DataTexture }) | null;
  /** What is in the air, once the echoBats layer is built: the stream, the gallery it leaves, and how many cross on their own. */
  bats: { readonly stream: StreamClock; readonly gallery: number; readonly alone: number } | null;
  readonly u: {
    /** Each pulse: xyz where it began, w seconds since; and x strength, y reach, z afterglow (s), w its return. */
    readonly pulseA: ReturnType<typeof uniformArray>;
    readonly pulseB: ReturnType<typeof uniformArray>;
    /** Each drop: x, z, seconds since it met the water (negative before), strength; and x its tip, y 1 when it falls. */
    readonly dripA: ReturnType<typeof uniformArray>;
    readonly dripB: ReturnType<typeof uniformArray>;
    /** How far the roof is settled, 0..1. */
    readonly growth: U1;
    /** 0 night .. 1 day. */
    readonly day: U1;
    /** How far the cave has drawn in with danger, 0..1. */
    readonly close: U1;
    /** Movement allowed: 1, a third under reduced motion. */
    readonly calmMotion: U1;
    /** How restless the lake is (a layer's `ripple` target writes it). */
    readonly ripple: U1;
    /** A lantern somebody left burning, if a figure of the cave carries one: where it is, and its strength (0: none); its colour, and how far it reaches. */
    readonly lamp: { value: Vector4 };
    readonly lampColor: { value: Color };
    readonly lampReach: U1;
    /** What glows (crystals): where, and how brightly now (0: nothing there); their one colour, and how far they reach. */
    readonly glows: ReturnType<typeof uniformArray>;
    readonly glowColor: { value: Color };
    readonly glowReach: U1;
  };
  /** The numbers behind `u.glows`: whoever glows takes the next free one and writes its light. */
  readonly glows: readonly Vector4[];
  /** How many of them are taken. */
  glowing: number;
  /** Advances what is shared, once a frame, whichever layer asks first. */
  tick(frame: EnvFrame): void;
  /** Copies the drops into the shaders' arrays (the lake layer owns their clock). */
  showDrips(drips: readonly Readonly<Drip>[]): void;
  users: number;
}

const store = new WeakMap<EnvironmentContext, Promise<Hollow>>();

/** Runs work that is cut in slices, giving the page a moment every few of them: a loading world keeps drawing. */
export async function inSlices<T>(run: Generator<void, T>, slice = 45): Promise<T> {
  let since = performance.now();
  for (;;) {
    const step = run.next();
    if (step.done) return step.value;
    if (performance.now() - since > slice) {
      await new Promise((r) => setTimeout(r, 0));
      since = performance.now();
    }
  }
}

/** The shared world of one build. The first layer to ask decides how it is made. */
export async function hollow(ctx: EnvironmentContext, options: HollowOptions = HOLLOW_DEFAULTS): Promise<Hollow> {
  let known = store.get(ctx);
  if (!known) {
    known = open(ctx, options);
    store.set(ctx, known);
  }
  const h = await known;
  h.users++;
  return h;
}

async function open(ctx: EnvironmentContext, options: HollowOptions): Promise<Hollow> {
  const cave = await inSlices(Cave.dig({ seed: options.seed, lake: options.lake }));
  const echo = new EchoRing(options.echo);
  const a = Array.from({ length: PULSES }, () => new Vector4(0, 0, 0, -1));
  const b = Array.from({ length: PULSES }, () => new Vector4(0, 1, 1, 0));
  const da = Array.from({ length: DRIP_SLOTS }, () => new Vector4(0, 0, 1000, 0));
  const db = Array.from({ length: DRIP_SLOTS }, () => new Vector4(0, 0, 0, 0));
  const glows = Array.from({ length: GLOWS }, () => new Vector4(0, 0, 0, 0));
  const u: Hollow['u'] = {
    pulseA: uniformArray(a, 'vec4'),
    pulseB: uniformArray(b, 'vec4'),
    dripA: uniformArray(da, 'vec4'),
    dripB: uniformArray(db, 'vec4'),
    growth: floatUniform(0),
    day: floatUniform(0),
    close: floatUniform(0),
    calmMotion: floatUniform(ctx.quality.reducedMotion ? 0.3 : 1),
    ripple: floatUniform(1),
    lamp: uniform(new Vector4(0, 0, 0, 0)),
    lampColor: uniform(new Color('#ffb45e')),
    lampReach: floatUniform(20),
    glows: uniformArray(glows, 'vec4'),
    glowColor: uniform(new Color('#57b4ff')),
    glowReach: floatUniform(24),
  };
  let last = Number.NaN;
  let begun = false;
  return {
    options,
    solid: ctx.quality.objects === 'solid',
    glows,
    glowing: 0,
    cave,
    colonies: colonies(cave, options.colonies, options.seed),
    echo,
    sight: null,
    bats: null,
    u,
    users: 0,
    tick(frame) {
      if (frame.time === last) return;
      last = frame.time;
      const dt = Math.min(0.1, Math.max(0, frame.dt));
      echo.update(dt);
      echo.pulses.forEach((p, i) => {
        a[i]!.set(p.x, p.y, p.z, p.age);
        b[i]!.set(p.strength, p.reach, p.linger, p.back);
      });
      const day = Math.max(0, Math.min(1, frame.game.daylight ?? 1));
      u.day.value = day;
      const target = growthFor(frame.game.progress, day);
      // A world that opens in full light (the menus) opens with its roof lit.
      u.growth.value = begun ? easeGrowth(u.growth.value, target, dt) : target;
      begun = true;
      u.close.value += (Math.max(0, Math.min(1, frame.game.danger)) - u.close.value) * (1 - Math.exp(-dt / 1.6));
    },
    showDrips(drips) {
      drips.forEach((d, i) => {
        da[i]?.set(d.x, d.z, d.since, d.strength);
        db[i]?.set(d.tip, d.falls ? 1 : 0, 0, 0);
      });
    },
  };
}

/** A layer lets go of the shared world; the last one leaves nothing behind. */
export function release(ctx: EnvironmentContext, h: Hollow): void {
  h.users--;
  if (h.users > 0) return;
  h.sight?.map.dispose();
  h.sight = null;
  store.delete(ctx);
}

/** Hands the map of what hides what to the shaders of the layers built after this one. */
export function showSight(h: Hollow, sight: Sight): void {
  // Four values a texel although one is needed: the format the host's own trails read in the vertex stage, on both backends.
  const data = new Float32Array(sight.far.length * 4);
  for (let i = 0; i < sight.far.length; i++) data[i * 4] = sight.far[i]!;
  const map = new DataTexture(data, sight.width, sight.height, RGBAFormat, FloatType);
  map.minFilter = NearestFilter;
  map.magFilter = NearestFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  h.sight?.map.dispose();
  h.sight = { ...sight, map };
}

// ---- Shaders ------------------------------------------------------------------------------------

export const at4 = (array: ReturnType<typeof uniformArray>, i: number): V4 => cast<V4>((array as unknown as { element(n: Node<'int'>): unknown }).element(cast<Node<'int'>>(int(i))));

/** Where a mirrored point really is: what is seen under the lake is above it. */
export const unmirror = (p: V3, lake: number): V3 => cast<V3>(vec3(p.x, float(lake).add(abs(p.y.sub(lake))), p.z));

export interface EchoNodes {
  /** Light on the rock, from every pulse (`pulseLight`, times how squarely the rock faces it). */
  readonly light: F;
  /** The crests alone: what moves the points and catches the water. */
  readonly crest: F;
  /** Where the light comes from, every pulse by its share: as long as the light is strong when it all comes from one side. */
  readonly way: V3;
}

/**
 * The echoes at `p` on rock that faces `n`: `pulseLight` in echo.ts, summed over the ring. Rock that
 * faces the source answers it loudest, so every pulse models the cave from its own side. Without
 * `n` nothing faces away (water, mist, animals). What `rings` goes on giving that much light for
 * that many seconds after a pulse has passed, as crystal does.
 */
export function echoLight(h: Hollow, p: V3, n?: V3, rings?: { readonly light: number; readonly seconds: number }): EchoNodes {
  const s = h.options.echo;
  let light: F = cast<F>(float(0));
  let crest: F = cast<F>(float(0));
  let way: V3 = cast<V3>(vec3(0, 0, 0));
  const great = PULSE_SLOTS.great;
  for (let i = 0; i < PULSES; i++) {
    const a = at4(h.u.pulseA, i);
    const b = at4(h.u.pulseB, i);
    const v = p.sub(a.xyz);
    const d = max(length(v), 0.01);
    const since = a.w.sub(d.div(s.speed));
    const early = since.min(0).div(s.ahead);
    const lead = exp(early.mul(early).negate());
    const t = since.max(0);
    const heard = float(1).sub(smoothstep(b.y.mul(0.5), b.y, d));
    const faces = n ? mix(float(0.42), float(1), smoothstep(-0.15, 0.75, dot(n, v).negate().div(d))) : float(1);
    const shell = exp(t.div(-s.shell)).mul(s.crest);
    const own = heard.mul(lead).mul(b.x);
    crest = cast<F>(crest.add(own.mul(shell)));
    let sum = own.mul(shell.add(exp(t.div(-s.cool)).mul(s.ember)).add(exp(t.div(b.z.negate())).mul(s.after))).mul(faces);
    if (rings) sum = sum.add(own.mul(exp(t.div(-rings.seconds))).mul(rings.light));
    way = cast<V3>(way.sub(v.div(d).mul(sum)));
    if (i < great) {
      // Only the great ones come back.
      const wall = min(b.y.mul(0.92), s.wall);
      const again = a.w.sub(wall.mul(2).sub(d).div(s.speed));
      const soft = again.min(0).div(RETURN.ahead);
      const rise = exp(soft.mul(soft).negate()).mul(exp(again.max(0).div(-RETURN.hold)));
      sum = sum.add(float(1).sub(smoothstep(wall.mul(0.8), wall.mul(1.1), d)).mul(rise).mul(b.w).mul(b.x));
    }
    light = cast<F>(light.add(sum));
  }
  return { light, crest, way };
}

/** Light of the lantern, if one burns, on rock at `p` that faces `n`: the only light here that shows a colour for what it is. */
export function lampLight(h: Hollow, p: V3, n: V3): V3 {
  const lamp = cast<V4>(h.u.lamp);
  const v = lamp.xyz.sub(p);
  const d = max(length(v), 0.4);
  const q = d.div(h.u.lampReach);
  const falls = float(1).sub(smoothstep(0.25, 1, q)).div(q.mul(q).mul(12).add(1));
  return cast<V3>(cast<V3>(h.u.lampColor).mul(max(dot(n, v).div(d), 0).mul(0.85).add(0.15)).mul(falls).mul(lamp.w));
}

/** 1 where a thing at `p` is seen from the eye, 0 where rock stands before it (`sees` in sight.ts). */
export function seenFrom(h: Hollow, p: V3): F {
  const s = h.sight;
  if (!s) return cast<F>(float(1));
  const v = p.sub(vec3(EYE.x, EYE.y, EYE.z));
  const depth = max(v.z.negate(), 0.5);
  const i = v.x.div(depth).add(s.side).mul(s.width / (2 * s.side)).clamp(0, s.width - 1);
  const k = v.y.div(depth).add(s.down).mul(s.height / (s.up + s.down)).clamp(0, s.height - 1);
  const far = cast<V4>(textureLoad(s.map, ivec2(int(i), int(k)))).x;
  return cast<F>(step(length(v), far.add(SLACK)));
}

/** Share of its light the water returns of an image seen at `p`, under the lake (`waterReturns` in scan.ts). */
export function returned(p: V3): F {
  const v = p.sub(vec3(EYE.x, EYE.y, EYE.z));
  const steep = abs(v.y).div(max(length(v), 0.1));
  return cast<F>(pow(steep.oneMinus(), 5).mul(0.98).add(0.02).mul(0.72).add(0.2));
}

/** The slow swell of a lake no wind reaches: direction (radians), length (units), seconds a wave, slope. */
const SWELL = [
  [1.35, 8.6, 4.4, 0.0068],
  [1.9, 5.1, 3.1, 0.0056],
  [0.7, 3.3, 2.4, 0.0042],
  [2.5, 12.4, 5.9, 0.0062],
] as const;

/** Slope of the water at `q` (world x, z): its swell, and the rings of every drop. */
export function slope(h: Hollow, q: V2, time: F): V2 {
  let sum: V2 = cast<V2>(vec2(0, 0));
  for (const [way, long, period, steep] of SWELL) {
    const k = (Math.PI * 2) / long;
    const dir = vec2(Math.cos(way), Math.sin(way));
    const phase = dot(q, dir).mul(k).add(time.mul((Math.PI * 2) / period)).add(way * 7);
    sum = cast<V2>(sum.add(dir.mul(cos(phase).mul(steep))));
  }
  sum = cast<V2>(sum.mul(h.u.ripple));
  for (let i = 0; i < DRIP_SLOTS; i++) {
    const a = at4(h.u.dripA, i);
    const v = q.sub(a.xy);
    const r = max(length(v), 0.05);
    const front = a.z.mul(RIPPLE.speed);
    const s = r.sub(front.sub(1.4)).div(1.7);
    const live = step(0, a.z).mul(exp(a.z.max(0).div(-RIPPLE.life))).mul(a.w);
    const wave = sin(r.sub(front).mul(RIPPLE.k)).mul(exp(s.mul(s).negate())).mul(live).mul(RIPPLE.steep);
    sum = cast<V2>(sum.add(v.div(r).mul(wave)));
  }
  return cast<V2>(sum.mul(h.u.calmMotion));
}

/** The rings a drop leaves: how fast they widen, how long they last, how close and how steep they are. */
export const RIPPLE = { speed: 5.6, life: 2.4, k: 2.6, steep: 0.05 } as const;

/**
 * Where the water shows a mirrored point now. The line of sight meets the lake between the eye and
 * the image; a slope there tips the reflected line twice as far, so the image moves by twice the
 * slope times its distance behind the water, mostly up and down.
 */
export function water(h: Hollow, home: V3, time: F): V3 {
  const lake = h.options.lake;
  const eye = vec3(EYE.x, EYE.y, EYE.z);
  const line = home.sub(eye);
  // Share of the line above the water (kept off the shore, where the image touches the rock).
  const share = clamp(float(EYE.y - lake).div(max(float(EYE.y).sub(home.y), 0.5)), 0, 1);
  const meets = eye.add(line.mul(share));
  const behind = length(line).mul(share.oneMinus());
  const s = slope(h, cast<V2>(meets.xz), time);
  // Far water is seen so flat that its waves hide one another.
  const flat = exp(length(line).mul(share).div(-150));
  return cast<V3>(vec3(s.x.mul(0.5), s.y.mul(-2), 0).mul(behind).mul(flat));
}

/** How lit a light born at `birth` is (`litAt` in colony.ts). */
export const lit = (h: Hollow, birth: F): F => cast<F>(smoothstep(birth, birth.add(LIT_OVER), h.u.growth.mul(1 + LIT_OVER)));

/** A second random number from a dot's own. */
export const other = (seed: F, k: number): F => cast<F>(seed.mul(k).sub(floor(seed.mul(k))));

/** World size of `pixels` of a 1080-line picture at `far` units, the size dots are given in. */
export const pixelsAt = (pixels: number, far: number): number => (pixels * far) / 1407;
