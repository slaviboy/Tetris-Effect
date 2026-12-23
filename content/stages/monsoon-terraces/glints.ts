import { exp, float, mix, mx_noise_float, pow, sin, smoothstep, vec2, vec3 } from 'three/tsl';
import { clearFront, dotCloud, floatUniform, scaledCount, seeded, z, zColor, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { clock, gustNode, LAMPLIGHT, lampsNode, now, once, rgb, tint, under } from './nodes';
import { dewLines, glitterPlaces } from './placing';
import { as, landOf, valley, type F, type V3 } from './valley';

const pair = (a: number, b: number) => z.tuple([z.number(), z.number()]).default([a, b]);
const three = (a: string, b: string, c: string) => z.tuple([zColor, zColor, zColor]).default([a, b, c]);

export const glintSchema = z.object({
  /** Drops in the wet grass along every bank: how many at High detail, how far apart near by (units), between which distances, how high they hang, size and light. */
  dew: z
    .object({ count: z.number().int().min(0).max(60_000).default(17_000), apart: z.number().positive().default(0.1), reach: pair(37, 205), high: z.number().min(0).default(0.42), size: pair(0.07, 0.17), light: z.number().min(0).default(1.15) })
    .prefault({}),
  /** The glitter of the moon and of the sun on the steps below them: how many points for each at High detail, how wide the path of light is (degrees to each side), how far above and below its middle it reaches (degrees), size and light. */
  glitter: z
    .object({ count: z.number().int().min(0).max(30_000).default(4600), wide: z.number().positive().default(7.5), tall: z.number().positive().default(6.5), size: pair(0.07, 0.16), light: z.number().min(0).default(0.9) })
    .prefault({}),
  /** Waves of light that run along the banks as the wind shakes the grass: how large (units), how fast, and how much darker it is between them. */
  waves: z.object({ size: z.number().positive().default(17), speed: z.number().default(3.6), deep: z.number().min(0).max(1).default(0.72) }).prefault({}),
  /** Colours at night, at dawn and by day. */
  colors: three('#b7cdf2', '#ffc3b4', '#fff6e2'),
  /** How much more of the light there is towards the moon, the dawn and the sun; lit by a lantern close by; and by a clear's front. */
  backlit: z.number().min(0).default(2.1),
  lamp: z.number().min(0).default(2.4),
  sheen: z.number().min(0).default(1.4),
  /** Share of the night's light that is left by day, when only the drops against the sun still shine. */
  day: z.number().min(0).max(1).default(0.45),
});
export type GlintParams = z.infer<typeof glintSchema>;

const KIND = { dew: 0, moon: 1, sun: 2 } as const;

/**
 * Points of light that draw the terraces: the drops that hang in the grass along every bank, so that
 * each step is a string of small lights following the hill, and the glitter of the moon (by day of
 * the sun) broken up on the water below it. They shine as the wind moves them, in waves that run
 * along the banks. One draw call.
 */
export const monsoonGlints: ComponentFactory<GlintParams> = {
  type: 'monsoonGlints',
  version: 1,
  description: 'Drops in the grass along every bank and the glitter of moon and sun on the steps: the terraces drawn in points of light.',
  schema: glintSchema,
  create(ctx, p) {
    const v = valley(ctx);
    const { land, look } = landOf(v, 'monsoonGlints');
    const share = (n: number): number => scaledCount(n, ctx.quality.detail, ctx.quality.particles);
    const rand = seeded(113);
    const sizeOf = ([a, b]: readonly [number, number], away: number, steep: number): number => (a + (b - a) * Math.pow(rand(), steep)) * Math.pow(Math.max(1, away / 60), 0.7);
    const home: number[] = [];
    const sizes: number[] = [];
    const extra: number[] = [];
    for (const d of dewLines(land, share(p.dew.count), { near: p.dew.reach[0], far: p.dew.reach[1], apart: p.dew.apart, high: p.dew.high, seed: 107 })) {
      home.push(d.x, d.y, d.z);
      sizes.push(sizeOf(p.dew.size, d.away, 3));
      // [kind, along the bank, its own phase, its own light].
      extra.push(KIND.dew, d.along + d.level * 7.3, rand() * 6.283, 0.35 + rand() * rand() * 1.3);
    }
    const half = share(p.glitter.count);
    for (const [kind, body] of [
      [KIND.moon, look.moon],
      [KIND.sun, look.sun],
    ] as const) {
      for (const d of glitterPlaces(land, half, { azimuth: body.azimuth, wide: p.glitter.wide, near: 38, far: 190, seed: 109 + kind })) {
        home.push(d.x, d.y + 0.05, d.z);
        sizes.push(sizeOf(p.glitter.size, Math.hypot(d.x, d.z - 31), 2));
        extra.push(kind, 0, rand() * 6.283, 0.5 + rand());
      }
    }

    const u = { sparkle: floatUniform(1), sheen: floatUniform(p.sheen) };
    const read = once((d: DotNodes) => {
      const sun = as<F>(smoothstep(KIND.moon + 0.4, KIND.sun - 0.4, d.extra.x));
      const water = as<F>(smoothstep(KIND.dew + 0.4, KIND.moon - 0.4, d.extra.x));
      return { sun, water };
    });

    const cloud = dotCloud({
      positions: new Float32Array(home),
      sizes: new Float32Array(sizes),
      extra: new Float32Array(extra),
      seed: 15,
      bloom: 0.2,
      name: 'glints:particles',
      light: (d, at) => {
        const o = read(d);
        const [toDawn, toDay] = now;
        const night = toDawn.oneMinus();
        const color = as<V3>(mix(mix(tint(p.colors[0]), tint(p.colors[1]), toDawn), tint(p.colors[2]), toDay));
        // Wind shakes the grass in waves, and every drop glints when its own turn comes.
        const w = p.waves;
        const wave = mx_noise_float(vec3(at.xz.sub(vec2(clock.mul(w.speed), clock.mul(w.speed * 0.4))).div(w.size), clock.mul(0.1)));
        const passing = mix(float(1), smoothstep(-0.32, 0.4, wave), w.deep);
        const turns = pow(sin(clock.mul(d.seed.mul(0.9).add(0.35)).add(d.extra.z)).mul(0.5).add(0.5), 4);
        const towards = under(at, look.moon.azimuth, 12)
          .mul(night)
          .mul(v.u.open.mul(0.75).add(0.25))
          .add(under(at, look.sun.azimuth, 9).mul(toDawn));
        const share = mix(float(1), float(p.day), toDay);
        const dew = passing
          .mul(turns.mul(1.35).add(0.4))
          .mul(towards.mul(p.backlit).add(1.05))
          .mul(share)
          .mul(gustNode(v, at).mul(0.9).add(1))
          .mul(p.dew.light);
        // The glitter: brightest at the mirror image of the moon, each point a moment's flash of a ripple.
        const below = at.y.sub(1.3).div(at.xz.sub(vec2(0, 31)).length());
        const tall = Math.tan((p.glitter.tall * Math.PI) / 180);
        const image = mix(float(-Math.tan((look.moon.elevation * Math.PI) / 180)), float(-Math.tan((look.sun.elevation * Math.PI) / 180)), o.sun);
        const off = below.sub(image).div(tall);
        const flash = pow(sin(clock.mul(d.seed.mul(2.6).add(1.7)).add(d.extra.z)).mul(0.5).add(0.5), 9);
        // In the dusk of a QUAD the moon has the water to itself again.
        const dusk = as<F>(v.u.hush);
        const hour = mix(night.mul(v.u.open).max(dusk.mul(0.9)), toDay.mul(dusk.oneMinus()), o.sun);
        const glitter = exp(off.mul(off).negate()).mul(flash).mul(hour).mul(p.glitter.light * 1.6);
        const lamp = rgb(LAMPLIGHT).mul(lampsNode(v, at, 3).mul(p.lamp).mul(turns.mul(0.8).add(0.5)));
        const front = clearFront(at).mul(u.sheen);
        return color
          .mul(mix(dew, glitter, o.water).mul(as<F>(u.sparkle)).add(front.mul(turns.mul(0.6).add(0.4)).mul(0.6)))
          .add(lamp)
          .mul(d.extra.w) as never;
      },
    });
    return {
      object: cloud.object,
      reactive: { sparkle: u.sparkle, sheen: u.sheen, density: cloud.reactive.density },
      setPresence: cloud.setPresence,
      dispose: cloud.dispose,
    };
  },
};
