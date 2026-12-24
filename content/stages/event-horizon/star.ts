import { Color, Vector4 } from 'three/webgpu';
import { cos, float, length, max, mix, sin, smoothstep, step, uniform } from 'three/tsl';
import { dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, zColor, type ComponentFactory, type EnvFrame, type StageGameEvent } from '@prismfall/sdk';
import { heatColorNode, type HeatColors } from './gas';
import { beamingNode, seenNode, shiftNode, type F, type SeenNodes, type V2, type V3, type V4 } from './optics';
import { besideNode, drawn, layTide, streamWidth, stretched, threaded, tideAt, tideNode, tideTexture, type TideSpec } from './tide';
import { DEG, WARM, fullness, holeSchema, picture } from './view';

/**
 * A QUAD's answer: a star falls in over the upper left edge of the picture, is drawn out into a
 * bundle of threads as it passes under the board, and opens like a fan (tide.ts). One half leaves
 * over the right in a wide arc; the other wraps around the hole, over the board and down the left,
 * every thread on its own orbit, and joins the disc. A QUAD that comes while a star is still at
 * work lets the old stream go out and sends another.
 *
 * The same flight at the size of a comet is the world's own visitor (`on: "calls"`, `head: 1`): a
 * lump of ice that the hole only bends, on a plane of its own, with its dust trailing after it.
 */
const schema = z.object({
  hole: holeSchema,
  /** What sends it: a QUAD or a perfect clear (and any `pass` or `burst` of an event), or events only. */
  on: z.enum(['quad', 'calls']).default('quad'),
  /** Grains of the star at High detail. */
  count: z.number().int().min(100).max(30_000).default(13_000),
  size: z.number().positive().default(0.46),
  /** Radius of the star, Schwarzschild radii. */
  radius: z.number().positive().default(0.2),
  /** Nearest distance to the hole (Schwarzschild radii), and its azimuth: 270 is straight under the board. */
  near: z.number().min(2.3).default(3.6),
  turn: z.number().default(268),
  /** Degrees its orbit is turned every other time (180: it comes by on the other side), and how much each may differ from the last. */
  swap: z.number().default(0),
  vary: z.number().min(0).default(8),
  /** Degrees the plane of its orbit leans out of the disc's: of tilt and of roll. */
  lean: z.tuple([z.number(), z.number()]).default([0, 0]),
  /** The star's clock: Schwarzschild radii that light crosses in a second. Larger is faster. */
  clock: z.number().positive().default(6),
  /** How far around the hole before its nearest point it starts (degrees): out of the picture. */
  appears: z.number().positive().max(200).default(146),
  /** Energy of the fastest and of the most tightly bound thread: how wide the fan opens. */
  freed: z.number().min(0).max(0.5).default(0.12),
  bound: z.number().min(0).max(0.14).default(0.06),
  /** Seconds between the head of the stream and its end: how long it is. */
  length: z.number().min(0).max(4).default(2),
  /** Where along it most of the gas is: 0 in the middle, 1 at the head, with a tail that thins and widens behind, as a comet's. */
  head: z.number().min(0).max(1).default(0),
  /** How many times as long as a star's the drawing out takes, and how much earlier it starts: a comet has its tail before it comes into the picture. */
  early: z.number().min(1).default(1),
  /** Threads it is drawn into, and the width of the bundle against the star. */
  threads: z.number().int().min(2).max(120).default(18),
  thin: z.number().positive().max(1).default(0.5),
  /** Seconds in which the disc takes hold of the bound half, and the orbits it ends on (Schwarzschild radii). */
  grip: z.number().positive().default(1.7),
  inner: z.number().min(3.2).default(4),
  outer: z.number().min(3.4).default(6.4),
  /** Seconds after the nearest point at which that half slows to the disc's pace, and how long it takes. */
  slows: z.number().min(0).default(4),
  slowing: z.number().positive().default(5),
  /** One turn of the disc at its inner edge; keep it equal to the disc's. */
  period: z.number().positive().default(40),
  /** Light of a grain in the whole star; in the stream as it passes the hole, all threads close together; and once the fan has opened. */
  light: z.number().min(0).default(0.5),
  streamLight: z.tuple([z.number().min(0), z.number().min(0)]).default([2.2, 4.4]),
  /** Soft strokes among the grains: their share, width (world units) and light against a grain's; they are the glow of the gas. */
  glow: z.number().min(0).max(0.5).default(0.1),
  glowSize: z.number().positive().default(3),
  glowLight: z.number().min(0).default(0.045),
  /** Seconds of flight a grain, and a soft stroke, is drawn out over. */
  streak: z.tuple([z.number().min(0), z.number().min(0)]).default([0.012, 0.1]),
  /** Colour of the star, and of its edge while it is whole. The stream takes the disc's colours from cold to hot, at this temperature, but keeps this much of its own. */
  color: zColor.default('#ffdca8'),
  limb: zColor.default('#ff8a3a'),
  keeps: z.number().min(0).max(1).default(0.3),
  heat: z.number().positive().default(0.98),
  colors: z.tuple([zColor, zColor, zColor, zColor, zColor, zColor, zColor]).default(['#6b1206', '#d42e0d', '#ff6a20', '#ff9148', '#9a5cff', '#7f9aff', '#cfdaff']),
  /** Seconds after its nearest point at which the bound gas starts to be lost in the disc, and how long that takes. */
  joins: z.number().positive().default(4.6),
  fades: z.number().positive().default(3.6),
  /** Seconds before another star may take its place. */
  cooldown: z.number().min(0).default(6),
  bloom: z.number().min(0).max(1).default(0.5),
  seed: z.number().int().default(57),
});
type Params = z.infer<typeof schema>;

/** The layer's parameters as the orbits need them; `slower` stretches all of its time (reduced motion). */
export function tideSpec(p: Omit<Params, 'hole'>, slower = 1): TideSpec {
  return {
    near: p.near,
    clock: p.clock / slower,
    turn: p.turn * DEG,
    appears: p.appears * DEG,
    freed: p.freed,
    bound: p.bound,
    length: p.length * slower,
    grip: p.grip * slower,
    inner: p.inner,
    outer: p.outer,
    slows: p.slows * slower,
    slowing: p.slowing * slower,
    period: p.period,
    lasts: (p.joins + p.fades + p.length + 0.5) * slower,
  };
}

/** What the shader is told of each grain of the star. */
export interface StarGrains {
  /** Its place in the whole star, -1..1: along the orbit, across it (away from the hole), out of its plane. */
  readonly home: Float32Array;
  readonly sizes: Float32Array;
  /** (energy -1..1, place along the stream 0..1, own light, soft). */
  readonly kind: Float32Array;
  /** Its thread's place in the bundle: across the orbit, out of its plane. */
  readonly thread: Float32Array;
}

/**
 * The grains of the star: a ball with a bright heart and a soft edge, whose grains gather into
 * threads when it is drawn out. A thread's energy is its depth in the star as the hole sees it, and
 * all its grains share it: that is what keeps it a thread. Between the halves there is a gap, so
 * they part. A comet is laid out along its way from the first: most of it at the head, in a small
 * round cloud, and behind that a tail that is dense along its middle and thins out to all sides.
 */
export function layStar(count: number, p: Pick<Params, 'size' | 'threads' | 'glow' | 'glowSize' | 'head'>, rand: () => number): StarGrains {
  const home = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const kind = new Float32Array(count * 4);
  const thread = new Float32Array(count * 4);
  const energy = (y: number): number => (y < 0 ? -1 : 1) * (0.12 + 0.88 * Math.min(1, Math.abs(y)) ** 0.8);
  const blur = (): number => rand() + rand() + rand() - 1.5;
  const comet = p.head;
  const threads = Array.from({ length: p.threads }, (_, k) => {
    const y = ((k + 0.5) / p.threads) * 2 - 1;
    // Each starts and ends where it likes, and some carry more than others.
    return { y: y * 0.9, z: Math.sqrt(1 - y * y) * (rand() * 2 - 1) * 0.9, e: energy(y), start: rand() * 0.45 * (1 - comet), light: 0.55 + 0.9 * rand() };
  });
  for (let i = 0; i < count; i++) {
    const u = 2 * rand() - 1;
    const w = 2 * Math.PI * rand();
    // Its heart, thinning outwards, and a few grains that stand off its edge.
    const r = rand() < 0.96 ? rand() ** 0.95 : 1 + 0.35 * rand() ** 2;
    const across = r * Math.sqrt(1 - u * u);
    const y = across * Math.cos(w);
    const high = across * Math.sin(w);
    const limb = Math.max(0.25, 1.25 - 0.8 * r * r);
    const soft = rand() < p.glow ? 1 : 0;
    home.set([r * u, y, high], i * 3);
    sizes[i] = soft ? p.glowSize * (0.6 + 0.8 * rand()) : p.size * (0.7 + 0.6 * rand());
    if (rand() < comet) {
      // The round cloud about the head, or somewhere down the tail, which spreads behind it.
      const coma = soft || rand() < 0.16;
      const along = coma ? 1 - 0.02 * rand() : 1 - rand() ** 1.9;
      const wide = coma ? 0.9 * rand() : 0.3 + 2.4 * (1 - along) ** 0.85;
      const jet = !coma && rand() < 0.3 ? threads[Math.floor(rand() * threads.length)] : undefined;
      kind.set([jet ? jet.e * 0.3 : blur() * 0.5, along, (coma ? 0.7 : along ** 1.4) * (0.35 + 0.9 * rand() ** 1.5), soft], i * 4);
      thread.set([(jet ? jet.y * 0.6 + blur() * 0.05 : blur() * 0.8) * wide, (jet ? jet.z * 0.6 + blur() * 0.05 : blur() * 0.8) * wide, 0, 0], i * 4);
      continue;
    }
    // Densest in the middle of its length and thin at both ends.
    const along = (rand() + rand()) / 2;
    const t = rand() < 0.93 ? threads[Math.floor(rand() * threads.length)] : undefined;
    if (t) {
      kind.set([Math.max(-1, Math.min(1, t.e + blur() * 0.012)), t.start + 0.55 * along, t.light * limb * (0.5 + 0.9 * rand()), soft], i * 4);
      thread.set([t.y + blur() * 0.06, t.z + blur() * 0.06, 0, 0], i * 4);
    } else {
      // A few keep to no thread: a fine mist between them.
      kind.set([energy(y), along, limb * (0.3 + 0.5 * rand()), soft], i * 4);
      thread.set([y, high, 0, 0], i * 4);
    }
  }
  return { home, sizes, kind, thread };
}

/** Seconds the old stream takes to go out when another star is called. */
const GOING = 0.8;
/** How far ahead on its orbit a grain's way is taken from (seconds: two columns of the table). */
const STEP_AHEAD = 0.08;

/**
 * When a star comes. One at a time: called while another is still at work, it lets that one go out
 * and comes after it, unless the last call was only just now.
 */
export class Coming {
  /** Seconds from its nearest point (before it below 0); Infinity while there is no star. */
  t = Infinity;
  /** Turn of its orbit, degrees. */
  turn = 0;
  /** What is left of its light: 1, until another is waiting. */
  dim = 1;
  private since = Infinity;
  private comings = 0;
  private another = false;

  /** `lead`: seconds from its appearance to its nearest point; `over`: seconds from there until nothing is left of it. */
  constructor(private readonly o: { readonly lead: number; readonly over: number; readonly cooldown: number; readonly vary: number; readonly swap: number; readonly rand: () => number }) {}

  call(): void {
    if (this.t > this.o.over) this.start();
    else if (this.since > this.o.cooldown) this.another = true;
  }

  update(dt: number): void {
    this.since += dt;
    if (this.another) {
      this.dim -= dt / GOING;
      if (this.dim <= 0) this.start();
    }
    if (this.t <= this.o.over) this.t += dt;
    else this.t = Infinity;
  }

  private start(): void {
    this.t = -this.o.lead;
    // Never quite the same way twice.
    this.turn = (this.o.rand() - 0.5) * this.o.vary + (this.comings++ % 2) * this.o.swap;
    this.since = 0;
    this.another = false;
    this.dim = 1;
  }
}

export const horizonStar: ComponentFactory<Params> = {
  type: 'horizonStar',
  version: 1,
  description: 'A star torn apart by the black hole on a QUAD: drawn into threads, each on its own orbit, half flung out, half wrapped around the hole. Small and called by events: a comet the hole bends.',
  schema,
  create(ctx, p) {
    const q = ctx.quality;
    const view = picture({ ...p.hole, tilt: p.hole.tilt + p.lean[0], roll: p.hole.roll + p.lean[1] }, q.reducedMotion);
    const slower = q.reducedMotion ? 1.7 : 1;
    const tide = tideSpec(p, slower);
    const table = layTide(tide);
    const texture = tideTexture(table);
    const { lead } = table;
    const rand = seeded(p.seed);
    const count = scaledCount(p.count, q.detail, q.particles);
    const full = fullness(p.count, count);
    const grains = layStar(count, { ...p, size: p.size * full, glowSize: p.glowSize * full }, rand);
    // (seconds from its nearest point, light, width, turn of its orbit), and (seconds from the head of the stream to its end, how far it has gathered into threads).
    const star = uniform(new Vector4(1000, 0, 1, 0));
    const stream = uniform(new Vector4(0, 0, 0, 0));
    const state = star as unknown as V4;
    const flow = stream as unknown as V4;
    const brightness = floatUniform(1);
    const heat = floatUniform(1);
    const f = (x: { value: number }): F => x as unknown as F;
    const whole = uniform(new Color(p.color)) as unknown as V3;
    const limb = uniform(new Color(p.limb)) as unknown as V3;
    const ramp: HeatColors = p.colors.map((hex) => {
      const k = new Color(hex);
      return [k.r, k.g, k.b] as const;
    });
    // How long the star takes to cover its own radius when it appears: a grain ahead in the star is that much ahead in time.
    const first = tideAt(table, -lead, 0);
    const second = tideAt(table, -lead + 0.1, 0);
    const lag = (p.radius * 0.1) / Math.hypot(second.r - first.r, first.r * (second.phi - first.phi));

    interface StarGrain {
      readonly t: F;
      readonly r: F;
      readonly bound: F;
      readonly seen: SeenNodes;
      readonly screen: V2;
      /** Its path over the next moment, as it is seen. */
      readonly path: V3;
    }
    let known: StarGrain | null = null;
    const cloud = dotCloud({
      name: 'star:particles',
      positions: grains.home,
      sizes: grains.sizes,
      extra: grains.kind,
      extraB: grains.thread,
      seed: p.seed,
      bloom: p.bloom,
      renderOrder: -9,
      haze: { color: '#000000', density: 1e-6 },
      position: (d) => {
        const e = d.extra.x as unknown as F;
        // Its own time: ahead by its place in the star, and by its place in the stream.
        const t = state.x.add(d.home.x.mul(lag)).add(d.extra.y.mul(flow.x)) as unknown as F;
        const bound = smoothstep(0, 0.12, e.negate()) as unknown as F;
        const wide = state.z.mul(p.radius);
        const across = mix(d.home.y, d.extraB.x, flow.y).mul(wide);
        // Settling, the bound half also flattens into the plane of the disc.
        const flat = float(1).sub(bound.mul(smoothstep(0, tide.grip * 2.5, t)).mul(0.6));
        const high = mix(d.home.z, d.extraB.y, flow.y).mul(wide).mul(flat) as unknown as F;
        // Where it is and where it will be a moment later: that gives its way, and with it the side on which it keeps its place.
        const orbit = tideNode(table, texture, t, e);
        const ahead = tideNode(table, texture, t.add(STEP_AHEAD) as unknown as F, e);
        const own = besideNode(orbit, ahead, across as unknown as F);
        const look = (r: F, phi: F): { seen: SeenNodes; screen: V2 } => {
          const turned = phi.add(state.w);
          const seen = seenNode(r, cos(turned) as unknown as F, sin(turned) as unknown as F, high, view.tilt);
          return { seen, screen: view.screen(seen.x, seen.y) };
        };
        const now = look(own.r, own.phi);
        const next = look(own.r.add(ahead.r).sub(orbit.r) as unknown as F, own.phi.add(ahead.phi).sub(orbit.phi) as unknown as F);
        const at = view.place(now.screen);
        const blur = mix(float(p.streak[0]), float(p.streak[1]), d.extra.w).mul(flow.y.mul(0.9).add(0.1)).div(STEP_AHEAD);
        known = { t, r: own.r, bound, seen: now.seen, screen: now.screen, path: view.place(next.screen).sub(at).mul(blur) as unknown as V3 };
        return at;
      },
      stretch: () => (known as StarGrain).path,
      scale: () => step(1e-3, state.y) as unknown as F,
      light: (d) => {
        const { t, r, bound, seen, screen } = known as StarGrain;
        const s = shiftNode(r, seen.x, view.tilt.sin);
        // Whole, the star has its own colour; torn, more and more that of its heat. The bound half heats up as it settles, the freed half cools as it leaves.
        const out = max(r.div(3), 0.6);
        const cooling = float(0.6).div(out.pow(0.35));
        const heating = f(heat).mul(p.heat).div(out.pow(0.75)).mul(s);
        const warm = mix(cooling, heating, bound.mul(smoothstep(0, tide.grip * 1.8, t))) as unknown as F;
        const torn = smoothstep(0, 3 * slower, t);
        // Towards its edge we see less deep into it, where it is cooler.
        const round = smoothstep(0.35, 1.05, length(d.home)).mul(float(1).sub(flow.y));
        const color = mix(mix(whole, limb, round), heatColorNode(warm, ramp), torn.mul(1 - p.keeps));
        // One half is lost in the disc, the other in the dark.
        const late = state.x.sub(p.joins * slower).div(p.fades * slower);
        const joined = float(1).sub(smoothstep(0, 1, late));
        const gone = float(1).sub(smoothstep(6.5, 11, r)).mul(float(1).sub(smoothstep(0, 1, late.add(0.12))));
        const beam = mix(float(1), beamingNode(s, 1.4, 0.75), torn.mul(0.8));
        const own = d.extra.z.mul(mix(float(1), float(p.glowLight), d.extra.w));
        return color.mul(own).mul(state.y).mul(mix(gone, joined, bound)).mul(beam).mul(f(brightness)).mul(view.calm(screen)) as unknown as V3;
      },
    });

    const coming = new Coming({ lead, over: (p.joins + p.fades + 0.4) * slower, cooldown: p.cooldown * slower, vary: p.vary, swap: p.swap, rand });
    const begin = (): void => {
      if (frameUniforms.worldEvents.value > 0) coming.call();
    };
    let warm = WARM;
    let present = true;
    const update = (frame: EnvFrame): void => {
      const dt = Math.min(0.1, Math.max(0, frame.dt));
      view.update(frame.time);
      coming.update(dt);
      warm -= dt;
      const { t } = coming;
      cloud.object.visible = present && (t !== Infinity || warm > 0);
      const now = (star as unknown as { value: Vector4 }).value;
      if (t === Infinity) {
        now.set(1000, 0, 1, 0);
        return;
      }
      const own = t / (slower * p.early);
      const run = tide.length * drawn(own);
      const come = Math.min(1, Math.max(0, (t + lead) / (0.8 * slower)));
      // As the star is drawn out each of its grains gives more light, or it would fade to nothing; never more than its share.
      const long = Math.min(1, (stretched(table, t, run, p.radius * 2) - 1) / 11);
      const wide = Math.min(1, Math.max(0, (own - 0.4) / 2));
      const gain = (p.light + (p.streamLight[0] + (p.streamLight[1] - p.streamLight[0]) * wide - p.light) * long) * come * come * (3 - 2 * come) * Math.max(0, coming.dim);
      now.set(t, gain * (0.45 + 0.55 * frameUniforms.worldEvents.value) * (0.55 + 0.45 * frameUniforms.flashLimit.value), streamWidth(own, p.thin), coming.turn * DEG);
      (stream as unknown as { value: Vector4 }).value.set(run, threaded(own), 0, 0);
    };
    return {
      object: cloud.object,
      reactive: { brightness, heat },
      update,
      onGameEvent(e: StageGameEvent) {
        if (p.on === 'quad' && e.kind === 'clear' && (e.lines >= 4 || e.perfectClear)) begin();
      },
      onCall(call) {
        if (call.action === 'burst' || call.action === 'pass') begin();
      },
      setPresence(v) {
        cloud.setPresence(v);
        present = v > 1e-3;
      },
      dispose() {
        cloud.dispose();
        texture.dispose();
      },
    };
  },
};
