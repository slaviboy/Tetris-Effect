import { cos, exp, float, fract, mix, pow, sin, smoothstep, vec3 } from 'three/tsl';
import { dotCloud, floatUniform, scaledCount, seeded, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { cast, firstLight, fullLight, fullness, giants, put3, put4, tint, type F, type V3 } from './shared';
import { WIND, spotAt } from './valley';

const schema = z.object({
  /** Which of the land's volcanoes smokes (its place in the list). */
  volcano: z.number().int().min(0).default(0),
  count: z.number().int().min(10).max(20_000).default(3900),
  /** Billows on their way at once, and seconds one takes from the crater until it is gone. */
  billows: z.number().int().min(3).max(120).default(44),
  seconds: z.number().positive().default(78),
  /** How high it rises over the crater, how far the wind carries it, the radius of a billow when it leaves and when it is gone (units). */
  height: z.number().positive().default(44),
  carried: z.number().default(150),
  radius: z.tuple([z.number().positive(), z.number().positive()]).default([3.4, 23]),
  size: z.number().positive().default(1.5),
  /** Colour and light at night, at first light and in the full morning. */
  night: z.object({ color: zColor.default('#6f8fb0'), light: z.number().min(0).default(0.12) }).prefault({}),
  rose: z.object({ color: zColor.default('#f0a0a8'), light: z.number().min(0).default(0.2) }).prefault({}),
  gold: z.object({ color: zColor.default('#ffd9a8'), light: z.number().min(0).default(0.24) }).prefault({}),
  /** The faint glow of the crater on the smoke that has just left it, at night. */
  ember: z.object({ color: zColor.default('#ff8a4a'), light: z.number().min(0).default(0.5) }).prefault({}),
  seed: z.number().int().default(77),
});
type Params = z.infer<typeof schema>;

/** One thin plume over the great volcano: billows that rise, slow down, lean over with the wind and thin out. Far, hazy and quiet. */
export const plume: ComponentFactory<Params> = {
  type: 'giantsPlume',
  version: 1,
  description: 'A thin plume of smoke in dots over the great volcano, leaning with the high wind, with a faint ember glow at its foot by night.',
  schema,
  create(ctx, p) {
    const g = giants(ctx);
    const rand = seeded(p.seed * 3571);
    const volcano = g.valley.volcanoes[Math.min(p.volcano, g.valley.volcanoes.length - 1)];
    const at = volcano ? spotAt(volcano.azimuth, volcano.distance) : spotAt(-30, 640);
    const top = g.valley.height(at.x, at.z) + 2;
    const n = Math.max(1, scaledCount(p.count, ctx.quality.detail, ctx.quality.particles));
    const home = new Float32Array(n * 3);
    const size = new Float32Array(n);
    const extra = new Float32Array(n * 4);
    const extraB = new Float32Array(n * 4);
    const billows = Array.from({ length: p.billows }, (_, i) => ({ phase: (i + 0.7 * rand()) / p.billows, side: rand() * 6.28, wide: 0.65 + 0.5 * rand(), light: 0.65 + 0.5 * rand() }));
    for (let i = 0; i < n; i++) {
      const b = billows[Math.floor(rand() * billows.length)] as (typeof billows)[number];
      // Anywhere in the billow, more towards its skin.
      const u = 2 * rand() - 1;
      const around = rand() * Math.PI * 2;
      const r = Math.pow(rand(), 0.42) * b.wide;
      const flat = Math.sqrt(1 - u * u);
      put3(home, i, Math.cos(around) * flat * r, u * r, Math.sin(around) * flat * r);
      size[i] = p.size * (0.7 + 0.9 * rand() * rand()) * fullness(n / p.count);
      put4(extra, i, b.phase + 0.006 * (rand() - 0.5), b.side, b.light * (0.5 + 0.7 * rand()) * (0.72 + 0.28 * u), rand());
      put4(extraB, i, rand() * 6.28, 0, 0, 0);
    }
    const u = { clock: floatUniform(0), density: floatUniform(1), glow: floatUniform(1), wind: floatUniform(1) };
    const clock = cast<F>(u.clock);
    const day = cast<F>(g.air.day);
    const ageOf = (phase: unknown): F => cast<F>(fract(cast<F>(phase).add(clock.div(p.seconds))));
    const cloud = dotCloud({
      positions: home,
      sizes: size,
      extra,
      extraB,
      seed: p.seed,
      bloom: 0,
      minPixels: 1.4,
      haze: { color: '#000000', density: 1e-5 },
      position: (dot) => {
        const age = ageOf(dot.extra.x);
        const wide = mix(float(p.radius[0]), float(p.radius[1]), pow(age, 0.72));
        // It turns over as it rises, slower and slower.
        const turn = dot.extra.y.add(float(1).sub(exp(age.mul(-2.2))).mul(4));
        const c = cos(turn);
        const s = sin(turn);
        const x = dot.home.x.mul(c).sub(dot.home.y.mul(s).mul(0.5));
        const y = dot.home.y.mul(c).add(dot.home.x.mul(s).mul(0.5));
        const up = float(1).sub(exp(age.mul(-4.2))).mul(p.height);
        const along = age.mul(age.mul(0.5).add(0.5)).mul(p.carried);
        const sway = sin(dot.extra.y.mul(3).add(clock.mul(0.05)).add(age.mul(5))).mul(age).mul(7);
        return cast<V3>(vec3(x.mul(wide).add(along.mul(WIND.x)).add(at.x), y.mul(wide).mul(0.72).add(up).add(sway).add(top), dot.home.z.mul(wide).add(along.mul(WIND.z)).add(sway.mul(0.6)).add(at.z)));
      },
      light: (dot) => {
        const age = ageOf(dot.extra.x);
        const first = firstLight(g);
        const colour = mix(mix(tint(p.night.color, p.night.light), tint(p.rose.color, p.rose.light), first), tint(p.gold.color, p.gold.light), fullLight(g));
        const shown = smoothstep(0, 0.035, age).mul(pow(float(1).sub(age), 1.25));
        const ember = tint(p.ember.color, p.ember.light).mul(exp(age.mul(-17))).mul(float(1).sub(smoothstep(0.1, 0.7, day))).mul(sin(clock.mul(0.7).add(dot.extra.y)).mul(0.2).add(0.8));
        return cast<V3>(colour.mul(dot.extra.z).add(ember.mul(u.glow)).mul(shown));
      },
      scale: (dot) => cast<F>(smoothstep(u.density, u.density.sub(0.02), dot.extra.w)),
      renderOrder: -13,
      name: 'plume:particles',
    });
    return {
      object: cloud.object,
      reactive: { density: u.density, glow: u.glow, wind: u.wind },
      update(f) {
        u.clock.value += Math.min(0.25, f.dt) * Math.max(0.2, u.wind.value) * (ctx.quality.reducedMotion ? 0.6 : 1);
      },
      setPresence(v) {
        cloud.setPresence(v);
      },
      dispose() {
        cloud.dispose();
      },
    };
  },
};
