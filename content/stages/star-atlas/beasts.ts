import { Vector3, Vector4, type AnimationClip, type DataTexture, type Group, type Object3D } from 'three/webgpu';
import { abs, clamp, dot as inner, float, floor, fract, int, ivec2, max, min, mix, normalize, sign, sin, smoothstep, step, textureLoad, uniform, uniformArray, vec3 } from 'three/tsl';
import { currents, dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, zColor, type ComponentFactory, type DotCloud, type DotNodes, type EnvFrame } from '@prismfall/sdk';
import type { Atlas, Company, Figure } from './atlas';
import { bakeBody } from './bake';
import { BeastTable, FACE_STEPS, TABLE_WIDTH, skyPlaces, type TableEntry } from './beastTable';
import { addScaled3, cross3, direction, normalize3, seen as seenFrom, smooth, type Vec3 } from './celestial';
import { Director, type Act, type Timing } from './director';
import { fitBody, type Fit } from './fit';
import { asSeen, cast, fullness, gilt, gleam, goldSchema, hash, overhead, skyOf, tonesOf, v3, type F, type Sky, type V3, type V4 } from './shared';
import { Course, Passage, inTime, newStance } from './pass';
import { LeafStream } from './stream';

const zPair = z.tuple([z.number(), z.number()]);

const clipSchema = z.object({
  /** Name of a clip in the file, moments kept of it, and how many equal steps or beats it holds (one is kept). */
  clip: z.string(),
  frames: z.number().int().min(1).max(40).default(12),
  cycles: z.number().int().min(1).max(40).default(1),
  /** Speed it is played at. */
  rate: z.number().positive().default(1),
  /** For `run`, instead of the speed: beats of the music one loop takes, so that the animal gallops in time with it. */
  beats: z.number().positive().default(1),
});

/** A moment of the passage: share of the run, degrees towards the board and up, size (times its own), degrees turned towards the viewer and lifted. */
const momentSchema = z.object({ at: z.number().min(0), ahead: z.number().default(0), up: z.number().default(0), size: z.number().positive().default(1), turn: z.number().default(0), pitch: z.number().default(0) });

const beastSchema = z.object({
  /** The constellation it belongs to. */
  figure: z.string(),
  src: z.string(),
  /** Degrees about the vertical that turn the way the model faces in its file to the right. */
  yaw: z.number().default(90),
  /** The side of it the viewer sees, as the old charts draw it. */
  view: z.enum(['right', 'left', 'below', 'above']),
  include: z.string().optional(),
  exclude: z.string().optional(),
  /** Parts that would take more than their share of the dots (a mane of crossed cards). */
  thin: z.array(z.object({ part: z.string(), share: z.number().min(0) })).default([]),
  /** Stars and where on the body each belongs: forward from its middle, and up (or to its right, seen from below), in body lengths. */
  stars: z.array(z.tuple([z.string(), z.number(), z.number()])).min(2),
  stand: clipSchema,
  walk: clipSchema.optional(),
  run: clipSchema.optional(),
  /** A QUAD can send it past the board. */
  runs: z.boolean().default(true),
  /** Its own passage, if not the common one; how much more it grows on it; degrees its back is turned away; the share of the gold that its feet throw up. */
  moments: z.array(momentSchema).min(2).optional(),
  grow: z.number().positive().default(1),
  bank: z.number().default(0),
  kick: z.number().min(0).max(1).default(0.42),
  /** Size and light of its dots compared with the others', and how far it walks with its stars (body lengths). */
  size: z.number().positive().default(1),
  light: z.number().positive().default(1),
  advance: z.number().default(0.2),
});

export const beastsSchema = z.object({
  beasts: z.array(beastSchema).min(1).max(10),
  /** Dots of one body (High); two bodies can be out at once. */
  dots: z.number().int().min(0).max(12000).default(11000),
  /** Diameter of a dot as a share of the body's length, and the light of the gold. */
  size: z.number().positive().default(0.0078),
  light: z.number().min(0).default(1.3),
  /** Light by day, times that at night (the paper behind it is lighter). */
  day: z.number().min(0).default(1.15),
  /** Share of the dots on the side of the body the viewer does not see. */
  unseen: z.number().min(0.05).max(1).default(0.22),
  /**
   * The bole: the red-brown clay a gilder lays under the leaf. Broad soft dots under the gold (a share
   * of the body's dots, so many times as wide) that hide the sky behind the animal, so that it stands
   * there as a body and not as a cloud. How dense by day and by night; how far it is modelled by the
   * light.
   */
  bole: z
    .object({ color: zColor.default('#5c3218'), share: z.number().min(0).max(1).default(0.27), width: z.number().positive().default(3.4), day: z.number().min(0).max(1).default(0.62), night: z.number().min(0).max(1).default(0.58), relief: z.number().min(0).max(1).default(0.6) })
    .prefault({}),
  /** How brightly single leaves flash, what is left of the far side of the body, and the light along its outline. */
  glint: z.number().min(0).default(2.1),
  farSide: z.number().min(0).max(1).default(0.05),
  rim: z.number().min(0).default(0.55),
  /** How wide the dust swirls on its way out of the lines and home (body lengths), and the share of dots that keep trickling off. */
  swirl: z.number().min(0).default(0.17),
  trickle: z.number().min(0).max(0.5).default(0.07),
  timing: z
    .object({
      first: zPair.default([1, 13]),
      rise: z.number().positive().default(3),
      sink: z.number().positive().default(4),
      gather: z.number().positive().default(4.5),
      dissolve: z.number().positive().default(4.5),
      stand: zPair.default([9, 14]),
      walk: z.number().positive().default(6),
      rest: zPair.default([3, 6]),
      clear: z.number().positive().default(1.8),
      call: z.number().positive().default(1.4),
      run: z.number().positive().default(6.5),
      cooldown: z.number().min(0).default(14),
    })
    .prefault({}),
  /**
   * How a QUAD's beast passes the board: where (degrees off the middle for its nose, degrees up for the
   * middle of its body, units from the eye), seconds its tail does what its head did before, what its
   * constellation keeps of its light while it is away, how brightly it lights the land, and the moments
   * of the passage.
   */
  pass: z
    .object({
      nose: z.number().default(19.6),
      level: z.number().default(4.6),
      distance: z.number().positive().default(60),
      lag: z.number().min(0).default(0.17),
      vacant: z.number().min(0).max(1).default(0.3),
      lamp: z.number().min(0).default(1),
      moments: z
        .array(momentSchema)
        .min(2)
        .default([
          { at: 0, ahead: 0, up: 0, size: 1, turn: 0, pitch: 0 },
          { at: 0.05, ahead: -0.2, up: -0.7, size: 1.03, turn: 4, pitch: -5 },
          { at: 0.15, ahead: 0, up: 3, size: 1.27, turn: 14, pitch: 13 },
          { at: 0.27, ahead: -0.6, up: -0.6, size: 1.54, turn: 24, pitch: -6 },
          { at: 0.4, ahead: 0, up: 0, size: 1.65, turn: 27, pitch: 0 },
          { at: 0.6, ahead: 0.6, up: 0.5, size: 1.71, turn: 25, pitch: 2 },
          { at: 0.77, ahead: -0.8, up: -0.6, size: 1.73, turn: 27, pitch: -5 },
          { at: 0.9, ahead: 0, up: 3.6, size: 1.63, turn: 20, pitch: 19 },
          { at: 1, ahead: 0, up: 6.2, size: 1.5, turn: 12, pitch: 24 },
          { at: 1.3, ahead: -1, up: 8, size: 1.32, turn: 4, pitch: 12 },
        ]),
    })
    .prefault({}),
  /** The gold it loses on the way: flakes in all (High), their diameter and how far they are flung (body lengths), seconds they last, body lengths a second at which they are left behind. */
  stream: z.object({ count: z.number().int().min(0).max(20000).default(5000), size: z.number().positive().default(0.0074), fling: z.number().min(0).default(0.22), life: z.number().positive().default(2.6), pace: z.number().min(0).default(1.05), light: z.number().min(0).default(1.4) }).prefault({}),
  gold: goldSchema,
  seed: z.number().int().default(61),
});
type Params = z.infer<typeof beastsSchema>;
type BeastParams = Params['beasts'][number];

/** The side of the body each view shows (forward, up, right). */
const SEEN: Record<BeastParams['view'], [number, number, number]> = { right: [0, 0, 1], left: [0, 0, -1], below: [0, -1, 0], above: [0, 1, 0] };

/** Places along the body at which its frame is given: tail, haunch, middle, shoulder, nose. */
const STATIONS = 5;
/** Where the clay under the gold is drawn: after the sky's dust and stars and before the drawn lines, or (on the way past the board) after the land. */
const BEHIND = -8;
const BEFORE = 2.5;
/** Seconds of a new world in which everything is drawn once, seen or not. */
const WARM = 3;
/** The part of a number after the point, for negative ones too. */
const part = (x: number): number => x - Math.floor(x);

interface Clip {
  first: number;
  frames: number;
  seconds: number;
  /** When in the loop the forefeet and the hind feet strike (-1: never). */
  strikes: readonly [number, number];
}

interface Beast {
  readonly params: BeastParams;
  readonly figure: Figure;
  readonly fit: Fit;
  /** Length of the body in sky space, in front of its stars. */
  readonly length: number;
  readonly clips: readonly Clip[];
  /** Which clip plays which part (indices into `clips`). */
  readonly stand: number;
  readonly walk: number;
  readonly run: number;
  readonly base: number;
  readonly course: Course;
  /** Height and half the width of its body, in lengths. */
  readonly tall: number;
  readonly wide: number;
}

/** Reads the table: the texel of dot `index` in `row`. */
const reader =
  (table: DataTexture, dots: number) =>
  (row: F, index: F): V4 => {
    const i = row.mul(dots).add(index);
    const y = floor(i.div(TABLE_WIDTH));
    return cast<V4>(textureLoad(table, ivec2(int(i.sub(y.mul(TABLE_WIDTH)).add(0.5)), int(y.add(0.5)))));
  };

/** `unpackNormal`, in the shader. */
function unpacked(w: F): V3 {
  const row = floor(w.div(FACE_STEPS).add(1e-4));
  const x = w.sub(row.mul(FACE_STEPS)).div(FACE_STEPS - 1).mul(2).sub(1);
  const y = row.div(FACE_STEPS - 1).mul(2).sub(1);
  const deep = float(1).sub(abs(x)).sub(abs(y));
  const t = max(deep.negate(), 0);
  return cast<V3>(normalize(vec3(x.sub(sign(x).mul(t)), y.sub(sign(y).mul(t)), deep)));
}

/** What a cloud of dots on the body is drawn with: where each is, and the gold's and the bole's light and size. */
interface Hooks {
  readonly position: (d: DotNodes) => V3;
  readonly light: (d: DotNodes, at: V3) => V3;
  readonly scale: (d: DotNodes, at: V3) => F;
}

/** One side's stage: a body of dots that can be any of that side's animals. */
class Stage {
  readonly cloud: DotCloud;
  /** The clay under its gold. */
  readonly bole: DotCloud;
  readonly table: DataTexture;
  readonly beasts: readonly Beast[];
  /** The frame of the body at each station: place and length, up, and to its right. */
  private readonly frames = Array.from({ length: STATIONS * 3 }, () => new Vector4(0, 0, 0, 1));
  private readonly u = {
    clipA: uniform(new Vector4(0, 1, 0, 1)),
    clipB: uniform(new Vector4(0, 1, 0, 0)),
    /** Middle of the constellation where it stands now, and the length its places are shares of. */
    anchor: uniform(new Vector4(0, 0, 0, 1)),
    /** Gathered, scattered, light and size of this animal's dots. */
    state: uniform(new Vector4(0, 0, 1, 1)),
    base: uniform(0),
    key: uniform(new Vector3(0, 1, 0)),
    /** 0..1: how fast the air goes by, which takes the dust that trickles off it. */
    rush: uniform(0),
  };
  readonly passage = new Passage();
  private readonly at = newStance();
  private readonly phases: number[] = [];
  /** Seconds since it set out, one loop of its running clip in time with the music, and where the music was a frame ago. */
  private since = 0;
  private stride: { readonly seconds: number; readonly beats: number } = { seconds: 1, beats: 1 };
  private beat = 0;
  private beast: Beast | null = null;
  private runs = 0;
  /** What the running or walking animal came from: standing or walking. */
  private from: 'stand' | 'walk' = 'stand';
  private phase = '';

  constructor(
    readonly side: 0 | 1,
    beasts: readonly Beast[],
    table: DataTexture,
    dots: number,
    private readonly p: Params,
    private readonly owner: Shared,
    /** Diameter of a dot as a share of the body's length, for as many dots as there are. */
    private readonly dotSize = p.size * fullness(p.dots, dots),
  ) {
    this.beasts = beasts;
    this.table = table;
    const random = seeded(p.seed + side * 17);
    const home = new Float32Array(dots * 3);
    const sizes = new Float32Array(dots);
    for (let i = 0; i < dots; i++) {
      home[i * 3] = i;
      sizes[i] = 0.72 + 0.5 * random() + (random() > 0.965 ? 0.75 : 0);
    }
    const haze = { color: '#000000', density: 1e-4 };
    this.cloud = dotCloud({ name: `starAtlasBeast${side}:particles`, positions: home, sizes, seed: p.seed + side, bloom: 0.3, minPixels: 1.25, maxPixels: 16, haze, renderOrder: 3, ...this.hooks(dots).gold });
    // The same body once more with fewer dots, spread evenly through the table.
    const broad = Math.max(1, Math.round(dots * p.bole.share));
    const under = new Float32Array(broad * 3);
    for (let i = 0; i < broad; i++) under[i * 3] = Math.min(dots - 1, Math.floor(((i + random()) * dots) / broad));
    this.bole = dotCloud({ name: `starAtlasBole${side}:particles`, positions: under, sizes: p.bole.width, seed: p.seed + 7 + side, blend: 'normal', haze, renderOrder: BEHIND, ...this.hooks(dots).clay });
  }

  private hooks(dots: number): { gold: Hooks; clay: Hooks & { opacity: (d: DotNodes, at: V3) => F } } {
    const { u, p, owner, dotSize } = this;
    const read = reader(this.table, dots);
    const frames = cast<{ element(i: unknown): V4 }>(uniformArray(this.frames, 'vec4'));
    const time = frameUniforms.time;
    const { tones, reactive } = owner;
    let normal: V3 = cast<V3>(vec3(0, 0, 1));
    let long: F = cast<F>(float(1));
    let inn: F = cast<F>(float(0));
    let out: F = cast<F>(float(0));
    let loose: F = cast<F>(float(0));
    /** One clip at its moment: where the dot is on the body, and which way its skin faces. */
    const posed = (clip: V4, index: F): { p: V3; n: V3 } => {
      const f = fract(clip.z).mul(clip.y);
      const i0 = min(floor(f), clip.y.sub(1));
      const i1 = i0.add(1).mul(step(i0.add(1.5), clip.y));
      const a = read(cast<F>(clip.x.add(i0)), index);
      const b = read(cast<F>(clip.x.add(i1)), index);
      const k = f.sub(i0);
      return { p: cast<V3>(mix(a.xyz, b.xyz, k)), n: cast<V3>(mix(unpacked(cast<F>(a.w)), unpacked(cast<F>(b.w)), k)) };
    };
    const gold: Hooks = {
      position: (dot) => {
        const index = cast<F>(dot.home.x);
        const a = posed(cast<V4>(u.clipA), index);
        const b = posed(cast<V4>(u.clipB), index);
        const q = mix(a.p, b.p, u.clipB.w);
        const n = mix(a.n, b.n, u.clipB.w);
        // The body lies along its five stations, and bends where the way does.
        const s = q.x.add(0.5).mul(STATIONS - 1);
        const i = clamp(floor(s), 0, STATIONS - 2);
        const k = s.sub(i);
        const o = int(i.mul(3).add(0.5));
        const next = int(i.mul(3).add(3.5));
        const place = mix(frames.element(o), frames.element(next), k);
        const up = mix(frames.element(o.add(1)).xyz, frames.element(next.add(1)).xyz, k);
        const right = mix(frames.element(o.add(2)).xyz, frames.element(next.add(2)).xyz, k);
        const ahead = normalize(frames.element(next).xyz.sub(frames.element(o).xyz));
        normal = cast<V3>(normalize(ahead.mul(n.x).add(up.mul(n.y)).add(right.mul(n.z))));
        const body = place.xyz.add(up.mul(q.y).add(right.mul(q.z)).mul(place.w));

        // Out of the lines, onto the body, home into the stars: each dot in its own time.
        const source = read(cast<F>(u.base), index);
        const star = read(cast<F>(u.base.add(1)), index);
        const spread = 0.42;
        const go = clamp(u.state.x.mul(1 + spread).sub(source.w).div(spread), 0, 1);
        const home = clamp(u.state.y.mul(1 + spread).sub(star.w).div(spread), 0, 1);
        inn = cast<F>(smoothstep(0, 1, go));
        out = cast<F>(home.mul(home).mul(float(3).sub(home.mul(2))));
        long = cast<F>(mix(place.w, u.anchor.w, out));
        const line = u.anchor.xyz.add(source.xyz.mul(u.anchor.w));
        const rest = u.anchor.xyz.add(star.xyz.mul(u.anchor.w));
        const flying = inn.mul(inn.oneMinus()).add(out.mul(out.oneMinus())).mul(4);
        const path = mix(mix(line, body, inn), rest, out);
        const eddy = currents(cast<V3>(path.div(u.anchor.w).mul(2.3).add(dot.seed.mul(0.7))), cast<F>(time.mul(0.35)));

        // A few keep trickling off the living body: they drift down from it, fade, and are back.
        loose = cast<F>(step(dot.seed, owner.reactive.trickle));
        const age = fract(time.mul(hash(dot.seed, 4).mul(0.12).add(0.16)).add(dot.seed.mul(91))).mul(loose);
        const fall = vec3(sin(dot.seed.mul(701).add(time.mul(0.6))).mul(0.05), age.mul(-0.22), sin(dot.seed.mul(317)).mul(0.05));
        // From a galloping animal the air tears them away behind it.
        const torn = ahead.mul(-1.5).add(up.mul(sin(dot.seed.mul(701)).mul(0.16)));
        const gone = mix(fall, torn, u.rush).mul(age.mul(place.w));
        loose = cast<F>(age);
        return cast<V3>(path.add(eddy.mul(flying).mul(p.swirl).mul(long)).add(gone).add(eddy.mul(place.w.mul(0.0035))));
      },
      light: (dot, at) => {
        const view = normalize(at).negate();
        const facing = inner(normal, view);
        const near = smoothstep(-0.2, 0.28, facing);
        const lit = inner(normal, u.key).mul(0.5).add(0.5);
        const edge = float(1).sub(abs(facing)).clamp(0, 1).pow(3).mul(smoothstep(-0.12, 0.2, facing));
        // Every dot is a leaf laid not quite flat: as the body moves, now this one flashes and now that.
        const tilt = vec3(hash(dot.seed, 1), hash(dot.seed, 2), hash(dot.seed, 3)).sub(0.5).mul(1.15);
        const half = normalize(u.key.add(view));
        const flash = inner(normalize(normal.add(tilt)), half).max(0).pow(38).mul(p.glint).mul(reactive.shimmer.add(1));
        const grain = hash(dot.seed, 6).mul(0.5).add(0.75);
        const body = lit.mul(lit).mul(0.85).add(0.14).add(edge.mul(p.rim)).mul(grain).add(flash).mul(mix(p.farSide, 1, near));
        const flying = inn.mul(inn.oneMinus()).add(out.mul(out.oneMinus())).mul(4).clamp(0, 1);
        const twinkle = sin(time.mul(hash(dot.seed, 7).mul(6).add(3)).add(dot.seed.mul(613))).abs().pow(6).mul(1.6).add(0.4);
        const front = gleam(overhead(at)).mul(0.8);
        const level = mix(body, twinkle, flying.mul(0.75)).add(front.mul(near.mul(0.8).add(0.2))).mul(u.state.z).mul(reactive.glow).mul(mix(1, p.day, owner.day)).mul(loose.oneMinus());
        return gilt(cast<F>(level.mul(p.light)), tones);
      },
      scale: (dot) => {
        void dot;
        const seen = smoothstep(0.004, 0.12, inn).mul(smoothstep(1, 0.86, out));
        return cast<F>(long.mul(dotSize).mul(u.state.w).mul(seen).mul(loose.mul(0.35).oneMinus()));
      },
    };
    const clay = v3(asSeen(p.bole.color));
    /** How far the dot lies on the side of the body that is looked at. */
    const facing = (at: V3): F => cast<F>(inner(normal, normalize(at).negate()));
    return {
      gold,
      clay: {
        // A little under the skin, so that it does not show as a rim around the gold.
        position: (dot) => {
          const at = gold.position(dot);
          return cast<V3>(at.sub(normal.mul(long.mul(u.state.w).mul(dotSize * p.bole.width * 0.32))));
        },
        light: () => cast<V3>(clay.mul(mix(1 - p.bole.relief * 0.55, 1 + p.bole.relief * 0.5, inner(normal, u.key).mul(0.5).add(0.5)))),
        // It comes when most of the dust has settled and goes before it leaves; what trickles off is gold alone.
        opacity: (_, at) => cast<F>(mix(p.bole.night, p.bole.day, owner.day).mul(smoothstep(0.5, 1, inn)).mul(smoothstep(0.4, 0, out)).mul(smoothstep(-0.1, 0.2, facing(at)))),
        scale: (dot) => cast<F>(long.mul(dotSize).mul(u.state.w).mul(step(owner.reactive.trickle, dot.seed)).mul(step(0.45, inn)).mul(step(out, 0.42))),
      },
    };
  }

  /** Shown only while there is something of it to see. */
  private show(out: boolean, near: boolean): void {
    this.cloud.object.visible = out && this.present;
    this.bole.object.visible = out && this.present;
    // On its way past the board it is in front of the land; before its stars it is behind their lines.
    this.bole.object.renderOrder = near ? BEFORE : BEHIND;
  }

  private present = true;
  setPresence(v: number): void {
    this.present = v > 1e-3;
    this.cloud.setPresence(v);
    this.bole.setPresence(v);
  }

  private take(b: Beast): void {
    this.beast = b;
    this.phases.length = 0;
    b.clips.forEach((_, i) => this.phases.push((i * 0.37) % 1));
    this.u.base.value = b.base;
    this.from = 'stand';
  }

  /** A run begins now, from where the animal stands. */
  private setOut(b: Beast, origin: Vec3, now: number, beat: number, bpm: number): void {
    const { p, owner } = this;
    this.since = 0;
    this.passage.lay({ origin, forward: b.fit.forward, up: b.fit.up, length: b.length, side: this.side === 0 ? -1 : 1, middle: b.tall / 2, wide: b.wide, grow: b.params.grow, bank: b.params.bank }, b.course, p.pass, owner.reduced ? 0.35 : 1);
    this.stride = inTime(bpm, b.params.run?.beats ?? 1);
    // The forefeet come down on the beat.
    const clip = b.clips[b.run] as Clip;
    const [fore, hind] = clip.strikes;
    const phase = part((fore < 0 ? 0 : fore) + beat / this.stride.beats);
    this.phases[b.run] = phase;
    const until = (strike: number): number => part(strike - phase) * this.stride.seconds;
    owner.stream?.start(this.side, this.passage, now, p.timing.run, owner.reduced ? 0.55 : 1, { tall: b.tall, wide: b.wide, stride: this.stride.seconds, fore: until(fore), hind: until(hind), kick: fore < 0 || hind < 0 ? 0 : b.params.kick });
  }

  /** The body on its passage: five frames along it, the tail a little behind the head in all it does. */
  private hold(dt: number): void {
    const { p, passage, at, frames } = this;
    this.since += dt;
    const half = (STATIONS - 1) / 2;
    const lean: Vec3[] = [];
    for (let i = 0; i < STATIONS; i++) {
      const s = passage.at((this.since - ((STATIONS - 1 - i) / (STATIONS - 1)) * p.pass.lag) / p.timing.run, at);
      lean.push([s.fx, s.fy, s.fz]);
      (frames[i * 3 + 1] as Vector4).set(s.ux, s.uy, s.uz, 0);
      const right = cross3([s.fx, s.fy, s.fz], [s.ux, s.uy, s.uz]);
      (frames[i * 3 + 2] as Vector4).set(right[0], right[1], right[2], 0);
    }
    // The body turns about its middle, and hangs together: each piece goes on from the last.
    const s = passage.at((this.since - p.pass.lag / 2) / p.timing.run, at);
    const step = s.length / (STATIONS - 1);
    const middle: Vec3 = [s.x, s.y, s.z];
    (frames[half * 3] as Vector4).set(s.x, s.y, s.z, s.length);
    for (const way of [1, -1]) {
      let place = middle;
      for (let i = half + way; i >= 0 && i < STATIONS; i += way) {
        const a = lean[i] as Vec3;
        const c = lean[i - way] as Vec3;
        place = addScaled3(place, normalize3([a[0] + c[0], a[1] + c[1], a[2] + c[2]]), step * way);
        (frames[i * 3] as Vector4).set(place[0], place[1], place[2], s.length);
      }
    }
  }

  update(act: Act, atlas: Atlas, f: EnvFrame, clock: number): void {
    const { dt, time: now } = f;
    const beat = f.audio.beat + f.audio.beatPhase;
    const passed = beat - this.beat;
    this.beat = beat;
    const u = this.u;
    const b = act.beast >= 0 ? (this.beasts.find((x) => x === this.owner.all[act.beast]) ?? null) : null;
    if (!b || act.phase === 'away') {
      u.state.value.set(0, 0, 1, 1);
      this.beast = null;
      this.phase = 'away';
      this.runs = act.runs;
      this.owner.sky.lamps[this.side].value.w = 0;
      // In the first seconds it stays in the picture (without a dot to see), so that its shaders are ready when it is called.
      this.show(clock < WARM, false);
      return;
    }
    if (this.beast !== b || (act.phase === 'gather' && this.phase !== 'gather')) this.take(b);
    const shift = atlas.shifts[b.figure.index] as Vector4;
    const { fit } = b;
    const origin: Vec3 = [fit.origin[0] + shift.x, fit.origin[1] + shift.y, fit.origin[2] + shift.z];
    if (act.phase === 'run' && this.phase !== 'run') this.from = this.phase === 'walk' ? 'walk' : 'stand';
    if (act.runs !== this.runs) {
      this.runs = act.runs;
      this.setOut(b, origin, now, beat, f.audio.bpm);
    }
    this.phase = act.phase;

    // Where the body lies: before its stars, or somewhere along its way.
    const running = act.phase === 'run' || (act.phase === 'dissolve' && act.run > 0);
    this.show(true, running);
    if (running) {
      this.hold(dt);
    } else {
      for (let i = 0; i < STATIONS; i++) {
        const at = addScaled3(origin, fit.forward, (i / (STATIONS - 1) - 0.5) * b.length);
        (this.frames[i * 3] as Vector4).set(at[0], at[1], at[2], b.length);
        (this.frames[i * 3 + 1] as Vector4).set(fit.up[0], fit.up[1], fit.up[2], 0);
        (this.frames[i * 3 + 2] as Vector4).set(fit.side[0], fit.side[1], fit.side[2], 0);
      }
    }

    // The clips: what it does, and what it is passing into.
    const still = this.owner.reduced && !running;
    const stride = still ? 0 : act.stride;
    const a = running && this.from === 'walk' ? b.walk : b.stand;
    const c = running ? b.run : b.walk;
    const rateA = b.params[running && this.from === 'walk' ? 'walk' : 'stand']?.rate ?? 1;
    const rateC = running ? (b.clips[c] as Clip).seconds / this.stride.seconds : (b.params.walk?.rate ?? 1);
    b.clips.forEach((clip, i) => {
      // An animal with one clip for everything (a bird on the wing) only beats faster.
      const rate = i === a && i === c ? rateA + (rateC - rateA) * stride : i === a ? rateA : i === c ? rateC : 0;
      this.phases[i] = ((this.phases[i] ?? 0) + (dt * rate) / clip.seconds) % 1;
    });
    if (running && passed > 0 && passed < 0.5) {
      // The music is what counts: where the two have drifted apart the legs give way, a little every frame.
      const wanted = part(Math.max(0, (b.clips[c] as Clip).strikes[0]) + beat / this.stride.beats);
      const off = part(wanted - (this.phases[c] ?? 0) + 0.5) - 0.5;
      this.phases[c] = part((this.phases[c] ?? 0) + off * Math.min(1, dt * 2.5));
    }
    const set = (v: Vector4, clip: number, weight: number): void => {
      const k = b.clips[clip] as Clip;
      v.set(k.first, k.frames, this.phases[clip] ?? 0, weight);
    };
    set(u.clipA.value, a, 1);
    set(u.clipB.value, c, stride);

    const plate = b.figure.plate.origin;
    u.anchor.value.set(plate[0] + shift.x, plate[1] + shift.y, plate[2] + shift.z, b.length);
    u.state.value.set(act.gather, act.scatter, b.params.light, b.params.size);
    u.rush.value = running ? act.stride * (1 - smooth(0, 0.5, act.scatter)) : 0;
    this.shine(b, act, running);
    // The light comes from above, from the board's side, and wanders slowly round the animal.
    const turn = 0.55 * Math.sin(clock * 0.13 + this.side * 2);
    u.key.value.set((this.side === 0 ? 0.55 : -0.55) + turn * 0.6, 0.72, 0.62 - Math.abs(turn) * 0.3).normalize();
  }

  /** Its light on the hills: faint while it stands over them, strong as it passes, and stronger for a moment at each footfall. */
  private shine(b: Beast, act: Act, running: boolean): void {
    const m = this.frames[Math.floor(STATIONS / 2) * 3] as Vector4;
    const to = seenFrom([m.x, m.y, m.z]);
    const d = direction(to.azimuth, Math.min(-7, to.elevation - 6));
    let strength = 0.16 * act.gather * (1 - act.scatter);
    if (running) {
      const near = smooth(0, 0.2, act.run) * (1 - smooth(0, 0.45, act.scatter));
      const k = b.clips[b.run] as Clip;
      const beat = (strike: number): number => (strike < 0 ? 0.5 : Math.exp(-4.5 * part((this.phases[b.run] ?? 0) - strike)));
      const steps = Math.max(beat(k.strikes[0]), 0.8 * beat(k.strikes[1])) - 0.35;
      strength += near * (0.62 + 0.34 * steps * Math.min(1, frameUniforms.flashLimit.value));
    }
    this.owner.sky.lamps[this.side].value.set(d[0], d[1], d[2], this.present ? strength * this.p.pass.lamp : 0);
  }

  dispose(): void {
    this.owner.sky.lamps[this.side].value.w = 0;
    this.cloud.dispose();
    this.bole.dispose();
    this.table.dispose();
  }
}

/** What both stages are given. */
interface Shared {
  readonly sky: Sky;
  readonly all: readonly Beast[];
  readonly tones: ReturnType<typeof tonesOf>;
  readonly day: F;
  readonly reduced: boolean;
  readonly stream: LeafStream | null;
  readonly reactive: { readonly glow: F & { value: number }; readonly shimmer: F & { value: number }; readonly trickle: F & { value: number } };
}

/** The beasts of the constellations: gathered in gold dust out of their drawn lines, alive for a while, and home into their stars. */
export const starAtlasBeasts: ComponentFactory<Params> = {
  type: 'starAtlasBeasts',
  version: 1,
  description: 'Real animals in gold dust, set into their stars as on the old charts: they gather out of the lines, breathe, walk and dissolve; a QUAD sends one past the board in a stream of gold leaf.',
  schema: beastsSchema,
  async create(ctx, p) {
    const sky = skyOf(ctx);
    const atlas = sky.atlas;
    if (!atlas) throw new Error('starAtlasBeasts stands after starAtlasFigures: its animals belong to the constellations');
    const dots = Math.max(1, Math.min(12000, scaledCount(p.dots, ctx.quality.detail, ctx.quality.particles)));
    const random = seeded(p.seed);
    const tables = [new BeastTable(dots), new BeastTable(dots)] as const;
    const all: Beast[] = [];
    for (const b of p.beasts) {
      const figure = atlas.figures.find((f) => f.plan.id === b.figure);
      if (!figure) {
        console.warn(`Star Atlas: no constellation "${b.figure}" for ${b.src}`);
        continue;
      }
      const gltf = await ctx.assets.loadGLTF(b.src);
      // Every clip once, whatever parts it plays.
      const wanted = [b.stand, b.walk, b.run].filter((c) => c !== undefined);
      const names = [...new Set(wanted.map((c) => c.clip))];
      const body = bakeBody(gltf.scene as Object3D, gltf.animations as AnimationClip[], {
        dots,
        seed: p.seed + all.length * 7,
        yaw: b.yaw,
        include: b.include,
        exclude: b.exclude,
        thin: b.thin,
        seen: { from: SEEN[b.view], share: p.unseen },
        clips: names.map((name) => {
          const c = wanted.find((w) => w.clip === name) as BeastParams['stand'];
          return { clip: c.clip, frames: c.frames, cycles: c.cycles };
        }),
      });
      ctx.assets.release(b.src);
      const own = body.max[0] - body.min[0];
      const fit = fitBody(figure.plate, figure.constellation, b.stars.map(([star, x, y]) => ({ star, at: [x, y] as const })), b.view, own);
      const places = skyPlaces(figure, fit, body, dots, random);
      const entry: TableEntry = tables[figure.side].add(body, own, places.source, places.stars);
      const role = (c: BeastParams['stand'] | undefined, otherwise: number): number => {
        if (!c) return otherwise;
        const i = names.indexOf(c.clip);
        return i >= 0 && i < entry.clips.length ? i : otherwise;
      };
      const stand = role(b.stand, 0);
      const walk = role(b.walk, stand);
      const size = (axis: 1 | 2): number => (body.max[axis] - body.min[axis]) / own;
      all.push({ params: b, figure, fit, length: fit.scale * own, clips: entry.clips, stand, walk, run: role(b.run, walk), base: entry.base, course: new Course(b.moments ?? p.pass.moments), tall: size(1), wide: size(2) / 2 });
      // Let the page breathe between two animals.
      await new Promise<void>((done) => setTimeout(done, 0));
    }

    const reduced = ctx.quality.reducedMotion;
    const director = new Director(
      all.map((b) => ({ side: b.figure.side, runs: b.params.runs })),
      p.timing as Timing,
      seeded(p.seed + 5),
    );
    const company: Company = {
      director,
      vacant: p.pass.vacant,
      figure: all.map((b) => b.figure.index),
      walk: all.map((b) => addScaled3([0, 0, 0], b.fit.forward, reduced ? 0 : (b.params.advance * b.length) / p.timing.walk)),
    };
    atlas.company = company;

    const tones = tonesOf(p.gold);
    const flakes = scaledCount(p.stream.count, ctx.quality.detail, ctx.quality.particles);
    const stream = flakes > 0 ? new LeafStream({ count: flakes, size: p.stream.size * fullness(p.stream.count, flakes), fling: p.stream.fling, life: p.stream.life, pace: p.stream.pace, light: p.stream.light, tones, seed: p.seed + 3 }) : null;
    const reactive = { glow: floatUniform(1), shimmer: floatUniform(0), trickle: floatUniform(p.trickle) };
    const owner: Shared = { sky, all, tones, day: sky.day, reduced, stream, reactive: cast<Shared['reactive']>(reactive) };
    const stages = ([0, 1] as const).map((side) => new Stage(side, all.filter((b) => b.figure.side === side), tables[side].texture(), dots, p, owner));
    const group: Group = sky.mount(...stages.flatMap((s) => [s.bole.object, s.cloud.object]), ...(stream ? [stream.object] : []));
    group.name = 'starAtlasBeasts';
    let presence = 1;
    return {
      object: group,
      reactive: { glow: reactive.glow, shimmer: reactive.shimmer, trickle: reactive.trickle, leaf: stream?.brightness ?? floatUniform(1) },
      update(f) {
        sky.step(f);
        for (const s of stages) s.update(director.acts[s.side], atlas, f, sky.clock);
        if (stream) {
          stream.surge.value = director.surge;
          stream.object.visible = presence > 1e-3 && (sky.clock < WARM || stream.alive(f.time));
        }
      },
      onCall(call) {
        // `pass`: a QUAD sends one of them out. `hide`: they go home.
        if (call.action === 'pass') director.quad(atlas.stage);
        else if (call.action === 'hide') director.dismissAll();
      },
      setPresence(v) {
        presence = v;
        for (const s of stages) s.setPresence(v);
        stream?.cloud.setPresence(v);
      },
      dispose() {
        sky.unmount(group);
        if (atlas.company === company) atlas.company = null;
        for (const s of stages) s.dispose();
        stream?.cloud.dispose();
      },
    };
  },
};
