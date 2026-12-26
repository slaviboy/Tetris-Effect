import { Group } from 'three/webgpu';
import { float, mix, sin, smoothstep, vec3 } from 'three/tsl';
import { bakedNoise, dotCloud, floatUniform, scaledCount, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { calm, f, lightAt, releaseWood, seenAt, smooth, tick, v3, woodOf, type F, type V3 } from './air';
import { EYE, FLOOR, SCALE, groundAt, seen } from './place';

const schema = z.object({
  /** Fireflies over the ferns, and those that only come up when a QUAD wakes the wood. */
  flies: z.number().int().min(0).max(200).default(46),
  woken: z.number().int().min(0).max(400).default(110),
  /** Dust that glitters in the shafts by day. */
  dust: z.number().int().min(0).max(1500).default(420),
});
type Params = z.infer<typeof schema>;

/** Places for them: `at` degrees to a side and never before the board, `away` metres. */
export function placesOf(count: number, seed: number, nearest: number, furthest: number, least: number): readonly { readonly x: number; readonly ahead: number; readonly chance: number }[] {
  const rnd = seeded(seed);
  return Array.from({ length: count }, () => {
    const away = nearest + (furthest - nearest) * rnd() ** 1.5;
    const side = rnd() < 0.42 ? -1 : 1;
    return { ...seen(side * (least + (43 - least) * rnd()), away), chance: rnd() };
  });
}

/** Fireflies at night, dust in the shafts of light by day. */
export const fliesLayer: ComponentFactory<Params> = {
  type: 'wildFlies',
  version: 1,
  description: 'Fireflies over the ferns at night, more of them after a QUAD, and dust that glitters in the shafts of light by day.',
  schema,
  async create(ctx, p) {
    const g = woodOf(ctx);
    const c = g.light.color;
    const brightness = floatUniform(1);
    const dance = floatUniform(0);
    /** 1 at night .. 0 when the sun is up. */
    const night = floatUniform(1);
    const usual = Math.round(p.flies * (g.reduced ? 0.6 : 1));
    const flies = usual + scaledCount(p.woken, ctx.quality.detail, ctx.quality.particles);
    const rnd = seeded(91);
    // Each is two dots: the light itself, and the glow round it in the mist.
    const [positions, sizes, extra] = [new Float32Array(flies * 6), new Float32Array(flies * 2), new Float32Array(flies * 8)];
    placesOf(flies, 14, 4.4, 17, 14).forEach((q, i) => {
      const high = 0.25 + 1.75 * rnd() ** 1.6;
      const [phase, pace] = [rnd() * 6.283, 0.45 + 0.75 * rnd()];
      for (let k = 0; k < 2; k++) {
        const j = i * 2 + k;
        positions.set([EYE.x + q.x * SCALE, FLOOR + (groundAt(q.x, q.ahead) + high) * SCALE, EYE.z - q.ahead * SCALE], j * 3);
        sizes[j] = (k === 0 ? 0.036 : 0.3) * SCALE * (0.8 + 0.4 * q.chance);
        // Its own time, how quickly it comes and goes, whether it only comes when called, and which of the two dots it is.
        extra.set([phase, pace, i < usual ? 0 : 0.15 + 0.85 * rnd(), k], j * 4);
      }
    });
    const cloud = dotCloud({
      positions,
      sizes,
      extra,
      seed: 4,
      bloom: 0.35,
      near: [8, 14],
      maxPixels: 120,
      renderOrder: 5,
      name: 'flies:particles',
      position: (d) => {
        const own = f(d.extra.x);
        const slow = v3(vec3(own.mul(7.7), own.mul(3.1), g.time.mul(0.075)));
        const way = v3(vec3(bakedNoise(slow), bakedNoise(v3(slow.add(vec3(5.1, 0.7, 0)))).mul(0.45), bakedNoise(v3(slow.add(vec3(1.3, 4.9, 0))))).mul(1.5 * SCALE));
        const flit = v3(vec3(sin(g.time.mul(2.3).add(own.mul(3))), sin(g.time.mul(1.7).add(own.mul(5))), sin(g.time.mul(2.9).add(own.mul(2)))).mul(float(0.05).add(dance.mul(0.09))).mul(SCALE));
        // Woken, they rise out of the ferns.
        const up = f(g.called.mul(d.extra.z.mul(1.1).add(0.25)).mul(SCALE));
        const gust = f(g.gusting.mul(0.35 * SCALE).mul(d.home.x.sign()));
        return v3(d.home.add(way).add(flit).add(vec3(gust, up, 0))) as never;
      },
      light: (d, at) => {
        const s = seenAt(v3(at));
        const own = f(d.extra.x);
        // It glows up, fades, and is dark for a while; after a QUAD they all shine together.
        const pulse = f(smoothstep(0.15, 0.95, sin(g.time.mul(d.extra.y).add(own.mul(5)))));
        const awake = f(mix(pulse, 1, g.called.mul(0.8)));
        const comes = f(mix(float(1), smoothstep(d.extra.z.mul(0.75), d.extra.z.mul(0.75).add(0.2), g.called), smoothstep(0, 0.1, d.extra.z)));
        const wide = f(d.extra.w);
        const strength = f(awake.mul(comes).mul(night).mul(mix(float(1.5), 0.085, wide)).mul(g.gusting.mul(0.8).add(1)));
        const color: V3 = v3(mix(vec3(1, 0.95, 0.7), c.fly, wide.mul(0.75).add(0.25)));
        return color.mul(strength).mul(g.air!.at(s).w).mul(calm(s.dir, 0.25)).mul(brightness) as never;
      },
    });

    const motes = scaledCount(p.dust, ctx.quality.detail, ctx.quality.particles);
    const [home, grain, own] = [new Float32Array(motes * 3), new Float32Array(motes), new Float32Array(motes * 4)];
    placesOf(motes, 37, 2.4, 10, 13).forEach((q, i) => {
      home.set([EYE.x + q.x * SCALE, FLOOR + (0.2 + 2.6 * rnd()) * SCALE, EYE.z - q.ahead * SCALE], i * 3);
      grain[i] = (0.007 + 0.009 * rnd() ** 3) * SCALE;
      own.set([rnd() * 6.283, 0.4 + rnd(), rnd(), 0], i * 4);
    });
    const dust = dotCloud({
      positions: home,
      sizes: grain,
      extra: own,
      seed: 9,
      bloom: 0.06,
      near: [5, 10],
      renderOrder: 5,
      name: 'dust:particles',
      position: (d) => {
        const slow = v3(vec3(d.extra.x.mul(5.3), d.extra.x.mul(2.1), g.time.mul(0.05)));
        const way = v3(vec3(bakedNoise(slow), bakedNoise(v3(slow.add(vec3(3.7, 1.1, 0)))).mul(0.7), bakedNoise(v3(slow.add(vec3(0.9, 6.1, 0))))).mul(0.9 * SCALE));
        const gust = f(g.gusting.mul(0.6 * SCALE).mul(d.home.x.sign()));
        return v3(d.home.add(way).add(vec3(gust, gust.abs().mul(0.3), 0))) as never;
      },
      light: (d, at) => {
        const s = seenAt(v3(at));
        // A grain turns, and only when it lies right it flashes.
        const glint: F = f(smoothstep(0.2, 1, sin(g.time.mul(d.extra.y.mul(1.6)).add(d.extra.x.mul(4)))).mul(0.8).add(0.2));
        return v3(c.fly.mul(lightAt(g, s.at, 0, true).mul(glint).mul(night.oneMinus().mul(0.75).add(0.12)).mul(0.9)).mul(g.air!.at(s).w).mul(calm(s.dir, 0.25))).mul(brightness) as never;
      },
    });

    const group = new Group();
    group.name = 'flies';
    group.add(cloud.object, dust.object);
    return {
      object: group,
      reactive: { brightness, dance },
      update(frame) {
        tick(ctx, g, frame);
        night.value = 1 - smooth(0.24, 0.5, g.day.value);
        cloud.object.visible = night.value > 0.003;
      },
      setPresence(v) {
        cloud.setPresence(v);
        dust.setPresence(v);
      },
      dispose() {
        cloud.dispose();
        dust.dispose();
        releaseWood(ctx);
      },
    };
  },
};
