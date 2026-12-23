import { Group } from 'three/webgpu';
import { cameraPosition, cameraWorldMatrix, dot, exp, float, fract, mix, mrt, mx_noise_float, normalize, positionView, sin, smoothstep, uv, varying, vec3, vec4 } from 'three/tsl';
import { clearFront, clearFrontMotion, currents, dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, zColor, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { groundMap } from './groundMap';
import { clock, gustNode, LAMPLIGHT, lampsNode, mistLight, now, once, rgb, tint, under, written } from './nodes';
import { climbs, dewLines, type Climb } from './placing';
import { seenAt } from './terraces';
import { as, landOf, valley, type F, type V2, type V3, type V4 } from './valley';

const pair = (a: number, b: number) => z.tuple([z.number(), z.number()]).default([a, b]);

export const mistSchema = z.object({
  /**
   * The body of the mist: large faint dots, soft to the rim and with wisps in them. How many at High
   * detail, how high they are (units) and how much longer than high they lie, how much each covers,
   * how much brighter than the haze of the distance they are (at night, by day), how high over the
   * ground they begin, over what height above the ground they thin out to nothing where they touch
   * it, and from how many degrees off the board's axis there are any and from how many all of them.
   */
  veil: z
    .object({
      count: z.number().int().min(0).max(3000).default(780),
      size: pair(7, 17),
      long: z.number().min(0).default(1.35),
      cover: pair(0.05, 0.14),
      light: pair(2.1, 1.4),
      high: pair(1, 7),
      soft: z.number().positive().default(4.5),
      aside: pair(17, 30),
    })
    .prefault({}),
  /** The grains in it, in streams: how many at High detail, in how many streams, how wide a stream is (units), their size (many small ones, a few large and faint) and light. */
  grains: z.object({ count: z.number().int().min(0).max(40_000).default(12_000), streams: z.number().int().min(1).max(400).default(76), wide: z.number().positive().default(2.1), size: pair(0.09, 0.62), light: z.number().min(0).default(0.36), high: pair(0.4, 3) }).prefault({}),
  /** Where it moves: between which distances the body of it begins, and the grains; how far a dot climbs in its life (units), and how long it lives (seconds). */
  reach: pair(84, 320),
  streams: pair(56, 190),
  climb: pair(16, 42),
  life: pair(26, 48),
  /** Eddies that carry it: how large (units) and how far they carry a dot. */
  eddies: z.object({ size: z.number().positive().default(30), reach: z.number().min(0).default(4.6) }).prefault({}),
  /** Steam off the wet banks in the morning sun: dots at High detail, how high it rises and how long it lasts, size at first and at the end, light. */
  steam: z.object({ count: z.number().int().min(0).max(12_000).default(3600), rise: pair(1.4, 4.2), life: pair(4, 8), size: pair(0.16, 0.75), light: z.number().min(0).default(0.3), far: z.number().default(130) }).prefault({}),
  /** Share of the grains' light that is left by day. */
  day: z.number().min(0).max(1).default(0.4),
  /** Colour of the grains at night, at dawn and by day, and of the steam. */
  colors: z.tuple([zColor, zColor, zColor]).default(['#8fb0dc', '#f0b6b0', '#e6f1f0']),
  steamColor: zColor.default('#fff3dc'),
  /** How much brighter under the moon, the dawn and the sun; and lit by a lantern close by. */
  backlit: z.number().min(0).default(1.5),
  lamp: z.number().min(0).default(1.2),
  /** What a clear's front and a gust do to it: units it is pushed aside. */
  push: z.number().min(0).default(3.2),
});
export type MistParams = z.infer<typeof mistSchema>;

/** Share of its full strength a dot of mist has at `t` (0..1) of its life: it gathers, and thins out again. */
export const lifeOf = (t: number): number => {
  const c = Math.max(0, Math.min(1, t));
  const e = 4 * c * (1 - c);
  return e * (2 - e);
};
const lifeNode = (t: F): F => {
  const e = as<F>(t.mul(t.oneMinus()).mul(4));
  return as<F>(e.mul(float(2).sub(e)));
};

const KIND = { grain: 0, steam: 1 } as const;

/**
 * Mist that climbs the hills: large faint dots, and fine grains running through them in streams, all
 * carried by the same slow eddies; and by day the steam that rises off the wet banks. Every dot
 * begins low, follows the slope up and thins out before it begins again, so nothing is ever seen to
 * start or to end. Two draw calls.
 */
export const monsoonMist: ComponentFactory<MistParams> = {
  type: 'monsoonMist',
  version: 1,
  description: 'Mist drifting up the terraces in slow shared eddies, grains of light streaming through it, and steam off the banks by day.',
  schema: mistSchema,
  create(ctx, p) {
    const v = valley(ctx);
    const { land, look } = landOf(v, 'monsoonMist');
    const share = (n: number): number => scaledCount(n, ctx.quality.detail, ctx.quality.particles);
    const calm = ctx.quality.reducedMotion ? 0.33 : 1;
    const rand = seeded(71);
    const u = { drift: floatUniform(1), light: floatUniform(1) };
    const between = ([a, b]: readonly [number, number], t = rand()): number => a + (b - a) * t;
    /** Roughly normal, within -1..1. */
    const about = (): number => (rand() + rand() + rand() - 1.5) / 1.5;

    /** Along its way: `extra` = [way x, y, z, phase], `extraB.x` = how the middle of the way lies above the straight line, `extraB.y` = seconds of life. */
    const along = (d: DotNodes): { t: F; at: V3 } => {
      const t = as<F>(fract(clock.mul(calm).div(d.extraB.y).add(d.extra.w)));
      const bow = t.mul(t.oneMinus()).mul(4).mul(d.extraB.x);
      const at = as<V3>(d.home.add(d.extra.xyz.mul(t)).add(vec3(0, bow, 0)));
      return { t, at };
    };
    /** What moves it aside: the eddies, a gust across the valley, and the front of a clear, outward. */
    const carried = (at: V3, size: number, reach: number): V3 => {
      const flow = currents(as<V3>(at.div(size)), as<F>(clock.mul(calm * 0.42))).mul(vec3(1, 0.42, 1)).mul(as<F>(u.drift).mul(reach * calm));
      const out = normalize(at.xz.sub(frameUniforms.waveOrigin.xz)) as unknown as V2;
      const shoved = out.mul(clearFrontMotion(at).mul(p.push));
      return as<V3>(flow.add(vec3(shoved.x.add(as<F>(v.u.gust.y).mul(gustNode(v, at)).mul(p.push * calm)), 0, shoved.y)));
    };

    const ground = groundMap(land);
    const veil = (() => {
      const [none, all] = p.veil.aside;
      const ways = climbs(land, share(p.veil.count), { near: p.reach[0], far: p.reach[1], cone: none, length: p.climb, across: 0, seed: 73 });
      const n = ways.length;
      const home = new Float32Array(n * 3);
      const sizes = new Float32Array(n);
      const extra = new Float32Array(n * 4);
      const extraB = new Float32Array(n * 4);
      ways.forEach((w, i) => {
        const near = Math.min(1, w.away / 120);
        home.set([w.x, w.y + between(p.veil.high), w.z], i * 3);
        sizes[i] = between(p.veil.size, rand() * near) * Math.pow(Math.max(1, w.away / 150), 0.6);
        extra.set([w.dx, w.dy, w.dz, rand()], i * 4);
        // It thins towards the board, or it would end there in an upright line.
        const off = (Math.abs(seenAt(w.x + w.dx / 2, 0, w.z + w.dz / 2).azimuth) - none) / Math.max(1e-3, all - none);
        const left = Math.max(0, Math.min(1, off));
        extraB.set([w.mid, between(p.life), between(p.veil.cover) * left * left * (3 - 2 * left), 0], i * 4);
      });
      const read = once(along);
      /** It spreads as it climbs. */
      const swell = (d: DotNodes): F => as<F>(read(d).t.mul(0.55).add(0.75));
      let own = as<F>(float(0));
      const cloud = dotCloud({
        positions: home,
        sizes,
        extra,
        extraB,
        seed: 3,
        blend: 'normal',
        haze: { color: '#000000', density: 1e-7 },
        maxPixels: 420,
        near: [20, 44],
        renderOrder: 1,
        name: 'mist:particles',
        position: (d) => {
          const { at } = read(d);
          return at.add(carried(at, p.eddies.size, p.eddies.reach)) as never;
        },
        scale: (d) => swell(d) as never,
        // Mist lies in banks: longer than it is high.
        stretch: (d, at) => {
          const flat = normalize(at.xz.sub(cameraPosition.xz));
          return vec3(flat.y.negate(), 0, flat.x).mul(d.size.mul(swell(d)).mul(p.veil.long)) as never;
        },
        opacity: (d) => {
          own = as<F>(varying(d.seed));
          return lifeNode(read(d).t).mul(d.extraB.z) as never;
        },
        light: (_d, at) => {
          const flat = as<V3>(normalize(vec3(at.x.sub(cameraPosition.x), 0, at.z.sub(cameraPosition.z))));
          const lamp = rgb(LAMPLIGHT).mul(lampsNode(v, at, 6).mul(p.lamp * 0.25));
          return written(as<V3>(mistLight(v, look, flat).mul(as<F>(u.light).mul(mix(float(p.veil.light[0]), float(p.veil.light[1]), now[0].mul(0.5).add(now[1].mul(0.5))))).add(lamp))) as never;
        },
      });
      // A dot of this size would show as a disc: these are soft to the rim, and what is in them drifts.
      const material = cloud.object.material;
      const paint = as<V4>(material.colorNode);
      const q = uv().sub(0.5).mul(2);
      const rr = dot(q, q);
      const soft = exp(rr.mul(-2.7)).sub(Math.exp(-2.7)).max(0);
      const wisps = smoothstep(-0.62, 0.5, mx_noise_float(vec3(q.x.mul(1.25 * (1 + p.veil.long)).add(own.mul(57)), q.y.mul(1.7), clock.mul(0.07 * calm).add(own.mul(23)))));
      // And where one reaches the land it is gone, or the banks would cut it off in straight lines.
      const spot = as<V3>(cameraWorldMatrix.mul(vec4(positionView.xyz, 1)).xyz);
      const free = smoothstep(0.3, p.veil.soft, spot.y.sub(ground.height(spot)));
      const cover = paint.w.mul(soft).mul(wisps).mul(free);
      material.colorNode = vec4(paint.xyz, cover);
      material.mrtNode = mrt({ emissive: vec4(0, 0, 0, cover) });
      return cloud;
    })();

    const fine = (() => {
      const home: number[] = [];
      const sizes: number[] = [];
      const extra: number[] = [];
      const extraB: number[] = [];
      const streams = climbs(land, p.grains.streams, { near: p.streams[0], far: p.streams[1], cone: 23, length: p.climb, across: 0.42, seed: 79 });
      const total = streams.length > 0 ? share(p.grains.count) : 0;
      // Longer ways and nearer ones carry more.
      const weight = (w: Climb): number => Math.hypot(w.dx, w.dz) / Math.pow(w.away, 0.4);
      const sum = streams.reduce((s, w) => s + weight(w), 0);
      for (const w of streams) {
        const n = Math.round((total * weight(w)) / sum);
        const wide = p.grains.wide * Math.pow(w.away / 90, 0.7);
        const life = between(p.life) * 0.7;
        for (let i = 0; i < n; i++) {
          home.push(w.x + about() * wide * 1.6, w.y + between(p.grains.high) * (0.5 + 0.5 * rand()), w.z + about() * wide * 1.6);
          const own = between(p.grains.size, Math.pow(rand(), 3.2));
          sizes.push(own * Math.pow(Math.max(1, w.away / 70), 0.75));
          const stray = 1 + about() * 0.25;
          extra.push(w.dx * stray, w.dy * stray, w.dz * stray, rand());
          extraB.push(w.mid, life * (0.8 + rand() * 0.4), KIND.grain, (0.5 + rand() * 0.9) * Math.min(1, Math.pow((p.grains.size[0] * 1.6) / own, 0.9)));
        }
      }
      // Steam stands over the banks, more over some stretches than over others.
      const banks = dewLines(land, share(p.steam.count), { near: 40, far: p.steam.far, apart: 0.9, high: 0.1, seed: 89 });
      for (const b of banks) {
        const rise = between(p.steam.rise);
        home.push(b.x, b.y, b.z);
        sizes.push(between(p.steam.size) * 0.6 + p.steam.size[1] * 0.2);
        extra.push(about() * 1.2, rise, about() * 0.8, rand());
        extraB.push(0, between(p.steam.life), KIND.steam, 0.45 + 0.55 * Math.max(0, Math.sin(b.along * 0.21 + b.level * 1.9)) + rand() * 0.3);
      }
      const read = once(along);
      const ratio = p.steam.size[0] / p.steam.size[1];
      return dotCloud({
        positions: new Float32Array(home),
        sizes: new Float32Array(sizes),
        extra: new Float32Array(extra),
        extraB: new Float32Array(extraB),
        seed: 4,
        bloom: 0.08,
        name: 'grains:particles',
        position: (d) => {
          const { t, at } = read(d);
          const steam = d.extraB.z;
          // Grains also have small quick eddies of their own; steam bends with the wind the higher it gets.
          const streaming = carried(at, p.eddies.size, p.eddies.reach).add(currents(as<V3>(at.div(p.eddies.size * 0.24)), clock).mul(p.eddies.reach * 0.2 * calm));
          const curl = currents(as<V3>(d.home.mul(vec3(0.16, 0.3, 0.16)).add(vec3(0, t.mul(-1.4), 0))), as<F>(clock.mul(0.5)))
            .mul(t.mul(1.1 * calm))
            .add(vec3(as<F>(v.u.wind).mul(t.mul(t)).mul(2.2 * calm), 0, 0));
          return at.add(mix(streaming, curl, steam)) as never;
        },
        scale: (d) => {
          const { t } = read(d);
          return mix(float(1), t.mul(1 - ratio).add(ratio).mul(1.5), d.extraB.z).mul(mix(float(1), smoothstep(0.01, 0.06, as<F>(v.u.steam)), d.extraB.z)) as never;
        },
        light: (d, at) => {
          const { t } = read(d);
          const [toDawn, toDay] = now;
          const color = as<V3>(mix(mix(tint(p.colors[0]), tint(p.colors[1]), toDawn), tint(p.colors[2]), toDay));
          const moon = under(at, look.moon.azimuth, 18).mul(toDawn.oneMinus());
          const sun = under(at, look.sun.azimuth, 9).mul(toDawn);
          // Bands of brighter and thinner mist pass along the streams.
          const bands = sin(at.x.mul(0.13).add(at.y.mul(0.4)).sub(clock.mul(0.35))).mul(0.3).add(0.75);
          const grain = color.mul(lifeNode(t).mul(d.extraB.w).mul(bands).mul(moon.add(sun).mul(p.backlit).add(0.55)).mul(p.grains.light)).mul(clearFront(at).mul(1.2).add(1)).mul(as<F>(u.light)).mul(mix(float(1), float(p.day), toDay));
          const vapour = tint(p.steamColor).mul(t.oneMinus().mul(smoothstep(0, 0.14, t)).mul(d.extraB.w).mul(as<F>(v.u.steam)).mul(sun.mul(1.6).add(0.45)).mul(p.steam.light));
          const lamp = rgb(LAMPLIGHT).mul(lampsNode(v, at, 3.4).mul(p.lamp * p.grains.light));
          return mix(grain, vapour, d.extraB.z).add(lamp) as never;
        },
      });
    })();

    const group = new Group();
    group.add(veil.object, fine.object);
    return {
      object: group,
      reactive: { drift: u.drift, light: u.light, density: fine.reactive.density },
      setPresence(value) {
        veil.setPresence(value);
        fine.setPresence(value);
      },
      dispose() {
        veil.dispose();
        fine.dispose();
        ground.dispose();
      },
    };
  },
};
