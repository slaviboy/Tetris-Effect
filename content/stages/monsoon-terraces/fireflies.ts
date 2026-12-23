import { float, fract, mix, mx_noise_float, sin, smoothstep, vec3 } from 'three/tsl';
import { clearFront, clearFrontMotion, currents, dotCloud, floatUniform, scaledCount, seeded, z, zColor, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { clock, fall, now, once, tint } from './nodes';
import { hours } from './light';
import { overFields } from './placing';
import { as, hourNow, landOf, valley, type F, type V3 } from './valley';

const pair = (a: number, b: number) => z.tuple([z.number(), z.number()]).default([a, b]);

export const fireflySchema = z.object({
  /** How many at High detail, between which distances, and their size (units). */
  count: z.number().int().min(0).max(4000).default(520),
  reach: pair(42, 118),
  size: pair(0.17, 0.28),
  color: zColor.default('#dcff7e'),
  light: z.number().min(0).default(2),
  /** Seconds from one light to the next, the share of it they are lit, and how far neighbours are out of step (0 all at once, 1 each in its own time). */
  beat: z.number().positive().default(2.7),
  lit: z.number().min(0.05).max(0.95).default(0.42),
  apart: z.number().min(0).max(1).default(0.22),
  /** Their dance: how large the eddies are they ride (units), how far that carries them, and how fast. */
  dance: z.object({ size: z.number().positive().default(8), reach: z.number().min(0).default(1.5), speed: z.number().min(0).default(0.55) }).prefault({}),
  /** Hard rain keeps this share of them in the grass; and how high the front of a clear sends them up (units). */
  shelter: z.number().min(0).max(1).default(0.5),
  startle: z.number().min(0).default(1.8),
});
export type FireflyParams = z.infer<typeof fireflySchema>;

/**
 * How brightly a firefly shines at `t` (0..1) of its beat: a quick rise, a slow fading, then dark.
 * Mirrored in the shader.
 */
export function flashAt(t: number, lit: number): number {
  const ease = (a: number, b: number): number => {
    const c = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return c * c * (3 - 2 * c);
  };
  return ease(0, lit * 0.28) * (1 - ease(lit * 0.34, lit));
}

/**
 * Fireflies over the young rice. In this part of the world whole companies of them light up
 * together: each keeps its neighbours' time, and the light passes from one company to the next over
 * the hill. They stay low, and go when the day comes. One draw call.
 */
export const monsoonFireflies: ComponentFactory<FireflyParams> = {
  type: 'monsoonFireflies',
  version: 1,
  description: 'Fireflies over the rice that light up together, company by company, until the dawn.',
  schema: fireflySchema,
  create(ctx, p) {
    const v = valley(ctx);
    const { land } = landOf(v, 'monsoonFireflies');
    const rand = seeded(127);
    const calm = ctx.quality.reducedMotion ? 0.33 : 1;
    const all = overFields(land, scaledCount(p.count, ctx.quality.detail, ctx.quality.particles), { near: p.reach[0], far: p.reach[1], seed: 131 });
    const home = new Float32Array(all.length * 3);
    const sizes = new Float32Array(all.length);
    const extra = new Float32Array(all.length * 4);
    all.forEach((o, i) => {
      home.set([o.x, o.y, o.z], i * 3);
      sizes[i] = p.size[0] + rand() * (p.size[1] - p.size[0]);
      // [its place in the common beat, its own way of dancing, its own light, 0].
      extra.set([(rand() + rand() - 1) * p.apart, rand() * 40, 0.55 + rand() * 0.75, 0], i * 4);
    });
    const u = { light: floatUniform(1), dance: floatUniform(1) };
    const read = once((d: DotNodes) => {
      // The common beat travels: whoever lights up sets off the next.
      const place = mx_noise_float(d.home.mul(vec3(0.021, 0, 0.021))).mul(1.5);
      const t = as<F>(fract(clock.div(p.beat).add(place).add(d.extra.x)));
      const flash = as<F>(smoothstep(0, p.lit * 0.28, t).mul(fall(p.lit * 0.34, p.lit, t)));
      return { flash };
    });
    const cloud = dotCloud({
      positions: home,
      sizes,
      extra,
      seed: 17,
      bloom: 0.4,
      name: 'fireflies:particles',
      position: (d) => {
        const q = p.dance;
        const swim = currents(as<V3>(d.home.div(q.size).add(vec3(d.extra.y.mul(0.05), 0, 0))), as<F>(clock.mul(q.speed * 2))).mul(vec3(1, 0.6, 1)).mul(as<F>(u.dance).mul(q.reach * calm));
        // Each also bobs in its own small loops.
        const loop = vec3(sin(clock.mul(1.3).add(d.extra.y)), sin(clock.mul(1.9).add(d.extra.y.mul(2.1))).mul(0.7), sin(clock.mul(1.1).add(d.extra.y.mul(1.4)))).mul(0.24 * calm);
        const up = clearFrontMotion(d.home).mul(p.startle).mul(d.seed.mul(0.7).add(0.3));
        return d.home.add(swim).add(loop).add(vec3(0, up, 0)) as never;
      },
      scale: (d) => {
        // Rain keeps some of them in the grass.
        const out = float(1).sub(as<F>(v.u.rain).min(1).mul(p.shelter));
        return smoothstep(d.seed, d.seed.add(0.06), out.mul(1.06)).mul(now[0].oneMinus()) as never;
      },
      light: (d, at) => {
        const o = read(d);
        const ember = mix(float(0.03), float(1), o.flash);
        return tint(p.color).mul(ember.add(clearFront(at).mul(0.5))).mul(d.extra.z).mul(as<F>(u.light)).mul(now[0].oneMinus()).mul(p.light) as never;
      },
    });
    let presence = 1;
    return {
      object: cloud.object,
      reactive: { light: u.light, dance: u.dance, density: cloud.reactive.density },
      update() {
        // By day there are none to draw.
        cloud.object.visible = all.length > 0 && presence > 1e-3 && hours(hourNow.value)[0] < 1;
      },
      setPresence(value) {
        presence = value;
        cloud.setPresence(value);
      },
      dispose: cloud.dispose,
    };
  },
};
