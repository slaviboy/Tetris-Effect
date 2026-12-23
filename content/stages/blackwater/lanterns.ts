import { Group, Vector3 } from 'three/webgpu';
import { exp, fract, mix, sin, uniform, vec3 } from 'three/tsl';
import { dotCloud, floatUniform, linear, scaledCount, seeded, z, zColor, zVec3, type ComponentFactory, type DotCloud, type DotNodes } from '@prismfall/sdk';
import { aroundWell, between, clearOfWell, inShader as m, ramp, ringPoint, riverPoint, type F, type Ring, type River, type V3, type Vec } from './water';

const river = z.object({
  center: zVec3,
  radius: zVec3,
  /** World units a second. */
  speed: z.number().positive().default(4.5),
  width: z.number().positive().default(3),
  /** Its share of the fish. */
  share: z.number().positive().default(1),
  clockwise: z.boolean().default(false),
  /** Where its colour lies between `color` and `colorB`. */
  tone: z.number().min(0).max(1).default(0.5),
});

const schema = z.object({
  count: z.number().int().min(10).max(60_000).default(9000),
  rivers: z.array(river).min(1).max(6),
  /** The ring around the well that they wind into. */
  ring: z
    .object({
      center: zVec3.default([0, 0, -38]),
      radius: z.tuple([z.number().positive(), z.number().positive()]).default([24, 46]),
      squash: z.number().positive().default(0.62),
      depth: z.number().min(0).default(24),
      speed: z.number().default(0.2),
    })
    .prefault({}),
  /** How much of them has gathered in the ring, by the run's progress: from nothing at `from` to `most` at `to`. A `reveal` call gathers all of them for `hold` seconds. */
  gather: z.object({ from: z.number().min(0).max(1).default(0.25), to: z.number().min(0).max(1).default(0.85), most: z.number().min(0).max(1).default(0.6), hold: z.number().positive().default(18) }).prefault({}),
  /** Diameter of a light, and the seconds of its way it is drawn out along. */
  size: z.tuple([z.number().positive(), z.number().positive()]).default([0.07, 0.15]),
  streak: z.number().min(0).max(1).default(0.13),
  /** How far the currents carry it off its lane. */
  drift: z.number().min(0).default(2.4),
  color: zColor.default('#38dcff'),
  colorB: zColor.default('#6f7dff'),
  brightness: z.number().min(0).default(1),
  bloom: z.number().min(0).default(0.2),
  /** A flash that runs down the shoal, each fish answering the one ahead: light it adds and how often it starts (a second). */
  wave: z.object({ strength: z.number().min(0).default(1.2), pace: z.number().min(0).default(0.16), color: zColor.default('#d6ecff') }).prefault({}),
  seed: z.number().default(5),
});
type Params = z.infer<typeof schema>;

const TAU = Math.PI * 2;

/** Where along its river each fish keeps: shoals of different sizes with open water between them. */
export function shoals(count: number, seed: number): Float32Array {
  const rand = seeded(seed);
  const normal = (): number => Math.sqrt(-2 * Math.log(1 - rand() * 0.9999)) * Math.cos(TAU * rand());
  const groups = Array.from({ length: 9 }, (_, i) => ({ at: ((i + rand() * 0.8) / 9) * TAU, wide: 0.05 + rand() * 0.16, share: 0.4 + rand() }));
  const total = groups.reduce((s, g) => s + g.share, 0);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    let k = rand() * total * 1.22;
    // About a fifth belongs to no shoal.
    const g = groups.find((x) => (k -= x.share) < 0);
    out[i] = g ? g.at + normal() * g.wide : rand() * TAU;
  }
  return out;
}

const uniform3 = (v: readonly [number, number, number]): Vec<F> => {
  const u = uniform(new Vector3(...v)) as unknown as V3;
  return [u.x as unknown as F, u.y as unknown as F, u.z as unknown as F];
};
const num = (v: number): F => uniform(v) as unknown as F;

/**
 * Rivers of lanternfish: thousands of small lights in shoals that wind through the dark, part
 * around the well, flash one after the other, and gather into a slow ring around it as the run
 * goes on (all of them, for a while, when the music peaks).
 */
export const lanterns: ComponentFactory<Params> = {
  type: 'blackwaterLanterns',
  version: 1,
  description: 'Shoals of lanternfish in dots: winding rivers of light that part around the well and gather into a ring.',
  schema,
  create(ctx, p) {
    const rand = seeded(p.seed * 4099);
    const total = scaledCount(p.count, ctx.quality.detail, ctx.quality.particles);
    const shares = p.rivers.reduce((s, r) => s + r.share, 0);
    const u = { brightness: floatUniform(1), wave: floatUniform(1), gather: floatUniform(0), eye: floatUniform(31), pace: floatUniform(ctx.quality.reducedMotion ? 0.55 : 1) };
    /** Their own clock, so that its pace can change without a jump. */
    const clock = uniform(0);
    const node = (x: unknown): F => x as F;
    const [r0, r1] = p.ring.radius;
    const ring: Ring<F> = { center: uniform3(p.ring.center), inner: num(Math.min(r0, r1)), outer: num(Math.max(r0, r1)), squash: num(p.ring.squash), depth: num(p.ring.depth), turn: num(p.ring.speed) };
    const a = linear(p.color);
    const b = linear(p.colorB);
    const flash = linear(p.wave.color);
    const group = new Group();
    const clouds: DotCloud[] = [];
    p.rivers.forEach((spec, k) => {
      const n = Math.max(1, Math.round((total * spec.share) / shares));
      const along = shoals(n, p.seed * 31 + k);
      const home = new Float32Array(n * 3);
      const sizes = new Float32Array(n);
      const colors = new Float32Array(n * 3);
      const extra = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const angle = rand() * TAU;
        // Dense in the middle of the shoal, a few strays far out.
        const away = Math.sqrt(-2 * Math.log(1 - rand() * 0.995)) * 0.5;
        home.set([along[i]!, Math.cos(angle) * away * 1.5, Math.sin(angle) * away], i * 3);
        sizes[i] = p.size[0] + (p.size[1] - p.size[0]) * rand() ** 2;
        const tone = Math.min(1, Math.max(0, spec.tone + (rand() - 0.5) * 0.5));
        const own = 0.55 + 0.6 * rand();
        colors.set([(a.x + (b.x - a.x) * tone) * own, (a.y + (b.y - a.y) * tone) * own, (a.z + (b.z - a.z) * tone) * own], i * 3);
        // Its place in the ring: anywhere around, more of them inside, in layers of depth.
        extra.set([rand() * TAU, rand() ** 1.5, rand() - 0.5, rand()], i * 4);
      }
      const mean = (spec.radius[0] + spec.radius[2]) / 2;
      const lane: River<F> = {
        center: uniform3(spec.center),
        radius: uniform3(spec.radius),
        width: num(spec.width),
        phase: uniform3([rand() * TAU, rand() * TAU, rand() * TAU]),
        turn: num(((spec.clockwise ? -1 : 1) * spec.speed) / mean),
      };
      const place = (dot: DotNodes, time: F): V3 => {
        const at: Vec<F> = [node(dot.home.x), node(dot.home.y), node(dot.home.z)];
        // Each fish drops back and catches up a little.
        const ahead = m.add(at[0], m.mul(m.num(0.035), m.sin(m.add(m.mul(time, m.add(m.num(0.2), m.mul(m.num(0.35), dot.seed))), m.mul(dot.seed, m.num(41))))));
        const free = riverPoint(m, lane, { along: ahead, side: at[1], up: at[2] }, time);
        const bound = ringPoint(m, ring, { angle: node(dot.extra.x), out: node(dot.extra.y), deep: node(dot.extra.z) }, time);
        // One after the other they leave their river for the ring.
        const late = m.mul(node(dot.extra.w), m.num(0.62));
        const go = ramp(m, late, m.add(late, m.num(0.38)), node(u.gather));
        const q = between(m, free, bound, go);
        const scale = m.num(1 / 13);
        const c = m.current([m.mul(q[0], scale), m.mul(q[1], scale), m.mul(q[2], scale)], m.mul(time, m.num(0.6)));
        const pull = m.num(p.drift);
        const w = aroundWell(m, [m.add(q[0], m.mul(c[0], pull)), m.add(q[1], m.mul(c[1], pull)), m.add(q[2], m.mul(c[2], pull))], node(u.eye));
        return vec3(w[0], w[1], w[2]) as unknown as V3;
      };
      const now = clock as unknown as F;
      const step = 0.2;
      const cloud = dotCloud({
        positions: home,
        sizes,
        colors,
        extra,
        seed: p.seed + k,
        bloom: p.bloom,
        near: [6, 16],
        position: (dot) => place(dot, now),
        // Drawn out the way it swims.
        stretch: (dot, at) => at.sub(place(dot, m.sub(now, m.num(step)))).mul(p.streak / step) as unknown as V3,
        light: (dot, at) => {
          const blink = sin(clock.mul(dot.seed.mul(2.3).add(1.1)).add(dot.seed.mul(57))).mul(0.3).add(0.7);
          // The flash: a short front running down the river, and a softer one coming behind.
          const run = fract(node(dot.home.x).div(TAU).mul(2).add(clock.mul(p.wave.pace)).add(dot.seed.mul(0.05)));
          const front = exp(run.sub(0.5).div(0.055).pow(2).negate());
          const lit = front.mul(p.wave.strength).mul(u.wave);
          return mix(dot.color, vec3(flash.x, flash.y, flash.z), lit.mul(0.5).min(0.75)).mul(blink.add(lit)).mul(clearOfWell(m, [node(at.x), node(at.y), node(at.z)], node(u.eye))).mul(u.brightness).mul(p.brightness) as unknown as V3;
        },
        name: 'lanterns:particles',
      });
      clouds.push(cloud);
      group.add(cloud.object);
    });
    let called = 0;
    let level = 0;
    const eye = new Vector3();
    return {
      object: group,
      reactive: { brightness: u.brightness, wave: u.wave, pace: u.pace },
      update(frame) {
        clock.value += frame.dt * u.pace.value;
        ctx.view?.cameraPosition(eye);
        if (eye.z > 1) u.eye.value = eye.z;
        called = Math.max(0, called - frame.dt);
        const x = Math.min(1, Math.max(0, ((frame.game?.progress ?? 0) - p.gather.from) / Math.max(1e-6, p.gather.to - p.gather.from)));
        const target = called > 0 ? 1 : p.gather.most * x * x * (3 - 2 * x);
        // They need their time to swim there, and longer to scatter again.
        level += (target - level) * (1 - Math.exp(-frame.dt / (target > level ? 3.2 : 6)));
        u.gather.value = level;
      },
      onCall(call) {
        if (call.action !== 'reveal') return;
        const hold = Number((call.params as Record<string, unknown> | undefined)?.hold);
        called = Math.max(called, Number.isFinite(hold) && hold > 0 ? hold : p.gather.hold);
      },
      setPresence(v) {
        for (const c of clouds) c.setPresence(v);
      },
      dispose() {
        for (const c of clouds) c.dispose();
      },
    };
  },
};
