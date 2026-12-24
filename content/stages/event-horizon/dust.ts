import { Color } from 'three/webgpu';
import { cos, float, fract, max, mix, pow, sin, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { clearFront, clearFrontMotion, currents, dotCloud, floatUniform, scaledCount, seeded, z, zColor, type ComponentFactory, type EnvFrame } from '@prismfall/sdk';
import { throughNode } from './gas';
import type { F, V2, V3 } from './optics';
import { DEG, fullness, holeSchema, picture, placing } from './view';

/**
 * Dust and ice between us and the hole, the nearest thing in this world, and what feeds it. It
 * falls the way everything here falls: from beside the camera towards the hole, faster the nearer
 * it gets, and turning with the disc, because what it had of sideways motion it keeps. Most of it
 * comes in streams, a few strands side by side, each a string of small clouds that wind in from
 * the corners of the picture; the rest is loose between them. The disc ahead lights it: gold and
 * red at night, blue-white on the left and orange on the right by day. It is gone before it
 * reaches the calm middle.
 *
 * `moteAt` is the fall in closed form (free fall: rho^(3/2) shrinks evenly; the angle follows from
 * the angular momentum); `moteNode` is the same in the shader.
 */
const schema = z.object({
  hole: holeSchema,
  /** Motes at High detail. */
  count: z.number().int().min(0).max(20_000).default(8_000),
  /** World-unit diameter of a common mote, and light of the brightest at night and by day. */
  size: z.number().positive().default(0.2),
  lightNight: z.number().min(0).default(2.2),
  lightDay: z.number().min(0).default(1.7),
  /** Distance from the hole on the screen where a mote appears and where it is gone (tangents: 1 is 45 degrees). */
  from: z.number().positive().default(1.12),
  to: z.number().positive().default(0.5),
  /** How far it turns around the hole on the way (2.1: about a sixth of a turn). */
  swirl: z.number().default(2.1),
  /** Distance from the camera at the start (nearest, furthest) and at the end, world units. */
  near: z.tuple([z.number(), z.number()]).default([30, 62]),
  far: z.number().positive().default(115),
  /** Seconds of the fall, shortest and longest. */
  fall: z.tuple([z.number().positive(), z.number().positive()]).default([22, 38]),
  /** Streams the dust comes in, the most strands one has, and the share of all dust that lies in them. */
  streams: z.number().int().min(1).max(40).default(8),
  strands: z.number().int().min(1).max(12).default(4),
  inStreams: z.number().min(0).max(1).default(0.76),
  /** Where the streams set out, left and right by turns (degrees around the hole; 0 right, 90 up), and how far to each side of that: so that most of their way lies in the picture. */
  enter: z.tuple([z.number(), z.number()]).default([146, -16]),
  fan: z.number().min(0).default(40),
  /** How far shared eddies carry it (tangents), and light of a crystal that catches the disc. */
  drift: z.number().min(0).default(0.012),
  sparkle: z.number().min(0).default(2.2),
  /** Colours on the left and on the right, at night and by day, and what they pass through between them on the left. */
  night: z.tuple([zColor, zColor]).default(['#ffa552', '#d8431a']),
  between: zColor.default('#a86cff'),
  day: z.tuple([zColor, zColor]).default(['#a9c2ff', '#ff9a4c']),
  /** Light a clear's front gives it, and how far it is drawn in as the front passes (tangents). */
  clearWave: z.object({ light: z.number().min(0).default(1.5), pull: z.number().min(0).default(0.035) }).prefault({}),
  bloom: z.number().min(0).max(1).default(0.3),
  seed: z.number().int().default(77),
});
type Params = z.infer<typeof schema>;

/** Seconds after which every mote has fallen a whole number of times, so that the clock can start over unseen. */
export const CYCLE = 720;

/** After the share `s` (0..1) of its fall: how far a mote is from the hole on the screen, and how far it has turned. */
export function moteAt(s: number, from: number, to: number, swirl: number): { rho: number; turned: number } {
  const a = Math.pow(from, 1.5);
  const rho = Math.pow(a - s * (a - Math.pow(to, 1.5)), 2 / 3);
  return { rho, turned: swirl * (1 / Math.sqrt(rho) - 1 / Math.sqrt(from)) };
}

/** `moteAt` for a mote that starts at `from`, in the shader. */
export function moteNode(s: F, from: F, to: number, swirl: number): { rho: F; turned: F } {
  const a = pow(from, 1.5);
  const rho = pow(a.sub(s.mul(a.sub(to ** 1.5))), 2 / 3);
  return { rho: rho as unknown as F, turned: pow(rho, -0.5).sub(pow(from, -0.5)).mul(swirl) as unknown as F };
}

/** Light of a mote along its fall: it fades in where it appears, brightens as it nears the disc and is gone at the end. */
export function moteLight(s: number): number {
  const ramp = (a: number, b: number): number => {
    const t = Math.min(1, Math.max(0, (s - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  return ramp(0, 0.14) * (1 - ramp(0.8, 1)) * (0.55 + 0.9 * s * s);
}

export interface Motes {
  /** (share of its fall at clock 0, angle around the hole at the start, distance from the camera at the start). */
  readonly home: Float32Array;
  readonly sizes: Float32Array;
  /** (falls in a cycle, where it starts on the screen, own light, rate of its sparkle). */
  readonly kind: Float32Array;
}

const TAU = 2 * Math.PI;

/**
 * Lays the dust out in streams. All strands of a stream fall at one pace and on one curve, a little
 * apart, so the stream keeps its form on the way; along a strand the dust lies in clouds, and the
 * strand itself waves a little. Both patterns run down it with the dust, and both close on
 * themselves, so nothing is seen where the first of it follows the last.
 */
export function layDust(count: number, p: Pick<Params, 'size' | 'from' | 'near' | 'fall' | 'streams' | 'strands' | 'inStreams' | 'enter' | 'fan' | 'seed'>): Motes {
  const rand = seeded(p.seed);
  const home = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const kind = new Float32Array(count * 4);
  const blur = (): number => rand() + rand() + rand() - 1.5;
  const falls = (): number => Math.round(CYCLE / (p.fall[0] + (p.fall[1] - p.fall[0]) * rand()));
  const strands = Array.from({ length: p.streams }, (_, i) => {
    // Spread over the fan by even steps, each a little off its place.
    const place = (Math.floor(i / 2) + 0.15 + 0.7 * rand()) / Math.ceil(p.streams / 2);
    const stream = { angle: ((p.enter[i % 2] as number) + p.fan * (2 * place - 1)) * DEG, falls: falls(), from: p.from * (1 + 0.12 * rand()), depth: rand() };
    return Array.from({ length: 1 + Math.floor(p.strands * (0.35 + 0.65 * rand())) }, () => ({
      ...stream,
      angle: stream.angle + blur() * 0.09,
      depth: stream.depth + blur() * 0.14,
      // Whole numbers of waves and of clouds: from the end of the strand back to its beginning.
      wave: { far: 0.01 + 0.03 * rand(), n: 1 + Math.floor(4 * rand()), at: rand() },
      clouds: { n: 3 + Math.floor(7 * rand()), at: rand(), deep: 0.55 + 0.4 * rand() },
      light: 0.45 + 0.75 * rand(),
    }));
  }).flat();
  for (let i = 0; i < count; i++) {
    const strand = rand() < p.inStreams ? strands[Math.floor(rand() * strands.length)] : undefined;
    let birth = rand();
    let angle = rand() * TAU;
    let depth = rand();
    if (strand) {
      for (let k = 0; k < 12; k++) {
        const thick = 0.5 + 0.5 * Math.cos(TAU * (strand.clouds.n * birth + strand.clouds.at));
        if (rand() < 1 - strand.clouds.deep * (1 - thick * thick)) break;
        birth = rand();
      }
      angle = strand.angle + strand.wave.far * Math.sin(TAU * (strand.wave.n * birth + strand.wave.at)) + blur() * 0.013;
      depth = Math.min(1, Math.max(0, strand.depth + blur() * 0.1));
    }
    home.set([birth, angle, p.near[0] + (p.near[1] - p.near[0]) * depth], i * 3);
    sizes[i] = p.size * (0.6 + 0.6 * rand() + (rand() < 0.04 ? 0.8 : 0));
    // Few are bright: most is only just there.
    const own = strand ? strand.light * (0.35 + 0.65 * rand() ** 1.6) : 0.16 + 0.6 * rand() ** 2.6;
    kind.set([strand ? strand.falls : falls(), strand ? strand.from : p.from * (1 + 0.2 * rand()), own, 0.25 + 1.3 * rand()], i * 4);
  }
  return { home, sizes, kind };
}

export const horizonDust: ComponentFactory<Params> = {
  type: 'horizonDust',
  version: 1,
  description: 'Dust and ice near the camera, falling towards the hole in winding streams, lit by the disc.',
  schema,
  create(ctx, p) {
    const q = ctx.quality;
    const view = picture(p.hole, q.reducedMotion);
    const calmer = q.reducedMotion ? 0.33 : 1;
    const { x: cx, y: cy } = placing(p.hole);
    const count = p.count > 0 ? scaledCount(p.count, q.detail, q.particles) : 0;
    const motes = layDust(count, { ...p, size: p.size * fullness(p.count, count) });
    const u = { phase: floatUniform(0), clock: floatUniform(0), fed: floatUniform(1), speed: floatUniform(1), sparkle: floatUniform(1), drift: floatUniform(1) };
    const f = (n: { value: number }): F => n as unknown as F;
    const paint = (hex: string): V3 => uniform(new Color(hex)) as unknown as V3;
    const [nightLeft, nightRight, between, dayLeft, dayRight] = [paint(p.night[0]), paint(p.night[1]), paint(p.between), paint(p.day[0]), paint(p.day[1])];
    let known: { screen: V2; s: F; side: F } | null = null;
    const cloud = dotCloud({
      name: 'dust:particles',
      positions: motes.home,
      sizes: motes.sizes,
      extra: motes.kind,
      seed: p.seed,
      bloom: p.bloom,
      renderOrder: -6,
      near: [18, 30],
      haze: { color: '#000000', density: 1e-6 },
      position: (d) => {
        const s = fract(d.home.x.add(d.extra.x.mul(f(u.phase)))) as unknown as F;
        const { rho, turned } = moteNode(s, d.extra.y as unknown as F, p.to, p.swirl);
        const angle = d.home.y.add(turned);
        // It draws away from us as it falls.
        const distance = mix(d.home.z, float(p.far), pow(s, 1.4)) as unknown as F;
        const out = vec2(cos(angle), sin(angle));
        const flat = out.mul(rho).add(vec2(cx, cy)) as unknown as V2;
        const eddy = currents(vec3(flat.mul(6), distance.mul(0.05)) as unknown as V3, f(u.clock).mul(0.16) as unknown as F).xy.mul(f(u.drift)).mul(p.drift);
        const pulled = clearFrontMotion(view.place(flat, distance)).mul(p.clearWave.pull);
        const screen = flat.add(eddy).sub(out.mul(pulled)) as unknown as V2;
        known = { screen, s, side: smoothstep(-0.55, 0.55, cos(angle)) as unknown as F };
        return view.place(screen, distance);
      },
      light: (d, at) => {
        const { screen, s, side } = known as NonNullable<typeof known>;
        // Each mote turns in its own time, so that in between there are motes of both colours.
        const turn = smoothstep(d.seed.mul(0.4), d.seed.mul(0.4).add(0.6), f(u.fed)) as unknown as F;
        const color = mix(throughNode(nightLeft, between, dayLeft, turn), mix(nightRight, dayRight, turn), side);
        // `moteLight`.
        const there = smoothstep(0, 0.14, s).mul(float(1).sub(smoothstep(0.8, 1, s))).mul(s.mul(s).mul(0.9).add(0.55));
        const spark = pow(max(sin(f(u.clock).mul(d.extra.w).add(d.seed.mul(60))), 0), 22).mul(f(u.sparkle)).mul(p.sparkle);
        const lit = d.extra.z.add(spark.mul(0.35)).mul(mix(float(p.lightNight), float(p.lightDay), f(u.fed)));
        return color.mul(lit).mul(there).mul(clearFront(at).mul(p.clearWave.light).add(1)).mul(view.calm(screen)) as unknown as V3;
      },
    });
    let clock = 0;
    let fed = -1;
    return {
      object: cloud.object,
      reactive: { brightness: cloud.reactive.brightness, density: cloud.reactive.density, speed: u.speed, sparkle: u.sparkle, drift: u.drift },
      update(frame: EnvFrame) {
        const dt = Math.min(0.1, Math.max(0, frame.dt));
        clock = (clock + dt * u.speed.value * calmer) % CYCLE;
        view.update(frame.time);
        const aim = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
        fed = fed < 0 ? aim : fed + (aim - fed) * (1 - Math.exp(-dt / 1.6));
        u.phase.value = clock / CYCLE;
        u.clock.value += dt * calmer;
        u.fed.value = fed;
      },
      setPresence: cloud.setPresence,
      dispose: cloud.dispose,
    };
  },
};
