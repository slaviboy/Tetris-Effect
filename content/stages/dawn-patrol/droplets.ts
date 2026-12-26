import { Group } from 'three/webgpu';
import { cameraPosition, dot, exp, float, fract, length, max, mix, mrt, normalize, pow, sin, smoothstep, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { bakedNoise, clearFront, currents, dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { EYE, airOf, as, releaseAir, type F, type V2, type V3, type V4 } from './air';
import { lerp } from './hours';
import { calmNode, clearAir, lampLight, mistLight, mistTop, type Top } from './nodes';

const pair = (a: number, b: number) => z.tuple([z.number(), z.number()]).default([a, b]);

export const dropletSchema = z.object({
  /**
   * Wisps: large soft dots that lift off the mist, drift with it and thin out again. How many at
   * High detail, between which distances, how large at the nearest and at the farthest (units), how
   * much longer than high, how much each covers, how high they climb in their life, and how long it is.
   */
  wisps: z.object({ count: z.number().int().min(0).max(1500).default(330), away: pair(64, 900), size: pair(9, 58), long: z.number().min(0).default(1.6), cover: pair(0.1, 0.3), climb: pair(1.5, 7), life: pair(24, 46) }).prefault({}),
  /** Droplets: fine dots that ride on the mist's top. How many at High detail, between which distances, how large (many small ones, a few large), how high the loose ones hang over it (units), and their light. */
  fine: z.object({ count: z.number().int().min(0).max(120_000).default(56_000), away: pair(34, 620), size: pair(0.055, 0.2), loose: z.number().min(0).default(2.6), light: z.number().min(0).default(0.5) }).prefault({}),
  /** How much of a burner's light they catch, and the coming sun when it stands behind them. */
  lamp: z.number().min(0).default(1.5),
  backlit: z.number().min(0).default(1.1),
  /** How far the eddies in the air carry a droplet, and how large those are (units). */
  eddies: z.object({ reach: z.number().min(0).default(2.2), size: z.number().positive().default(26) }).prefault({}),
});
export type DropletParams = z.infer<typeof dropletSchema>;

/** Half the width of the fan the dots live in, as degrees off the view. */
const FAN = 56;
const TAN = Math.tan((FAN * Math.PI) / 180);

/** Works something out on the first call and gives the same nodes back ever after: the hooks of a cloud share what they need of a dot. */
export function once<A, B>(make: (a: A) => B): (a: A) => B {
  let made: { value: B } | null = null;
  return (a) => (made ??= { value: make(a) }).value;
}

/** Places over the valley, as thick near by as far off in the picture: x across, z along, and how far away. */
export function strew(count: number, near: number, far: number, seed: number, even: number): { x: number; z: number; away: number }[] {
  const rand = seeded(seed);
  return Array.from({ length: count }, () => {
    const away = near * Math.pow(far / near, Math.pow(rand(), even));
    const half = away * TAN;
    return { x: EYE.x + (rand() * 2 - 1) * half, z: EYE.z - away, away };
  });
}

/**
 * What is loose in the mist: wisps that lift off it, and fine droplets that ride on its waves and
 * catch the light of the burners and of the coming sun. They drift with the wind; who leaves the
 * picture on one side comes back on the other, unseen. Two draw calls.
 */
export const dropletLayer: ComponentFactory<DropletParams> = {
  type: 'dawnDroplets',
  version: 1,
  description: 'Wisps that lift off the mist and droplets that ride on its waves, lit by the burners and the coming sun.',
  schema: dropletSchema,
  async create(ctx, p) {
    const air = await airOf(ctx);
    const { u } = air;
    const c = u.color;
    const time = as<F>(frameUniforms.time);
    const calm = ctx.quality.reducedMotion ? 0.33 : 1;
    const share = (n: number): number => scaledCount(n, ctx.quality.detail, ctx.quality.particles);
    const own = { light: floatUniform(1), stir: floatUniform(1), wisps: floatUniform(1) };
    const rand = seeded(29);
    const between = ([a, b]: readonly [number, number], t = rand()): number => lerp(a, b, t);

    /** A dot's place in the plan: its home, carried on by the wind, and back at the other side of the fan. `extra.x` = half the fan there. */
    const carried = (d: DotNodes, drift: V2): { at: V2; edge: F } => {
      const half = as<F>(d.extra.x);
      const across = as<F>(fract(d.home.x.add(drift.x).div(half.mul(2)).add(0.5)).sub(0.5).mul(2));
      return { at: as<V2>(vec2(across.mul(half), d.home.z)), edge: as<F>(smoothstep(1, 0.93, across.abs())) };
    };

    const wisps = (() => {
      const homes = strew(share(p.wisps.count), p.wisps.away[0], p.wisps.away[1], 83, 0.85);
      const n = homes.length;
      const positions = new Float32Array(n * 3);
      const sizes = new Float32Array(n);
      const extra = new Float32Array(n * 4);
      const extraB = new Float32Array(n * 4);
      homes.forEach((h, i) => {
        const far = Math.log(h.away / p.wisps.away[0]) / Math.log(p.wisps.away[1] / p.wisps.away[0]);
        const size = between(p.wisps.size, far) * (0.6 + 0.8 * rand());
        positions.set([h.x, 0, h.z], i * 3);
        sizes[i] = size;
        extra.set([h.away * TAN, rand(), between(p.wisps.life), between(p.wisps.climb) * (0.6 + far)], i * 4);
        extraB.set([between(p.wisps.cover), rand() * 60, 0, 0], i * 4);
      });
      const read = once((d: DotNodes) => {
        const t = as<F>(fract(time.mul(calm).div(d.extra.z).add(d.extra.y)));
        const { at, edge } = carried(d, as<V2>(u.drift[1]));
        const top = mistTop(air, at, false);
        const life = as<F>(t.mul(t.oneMinus()).mul(4));
        return { t, at, edge, top, life: as<F>(life.mul(float(2).sub(life))) };
      });
      let seed = as<F>(float(0));
      const cloud = dotCloud({
        positions,
        sizes,
        extra,
        extraB,
        seed: 3,
        blend: 'normal',
        haze: { color: '#000000', density: 1e-7 },
        maxPixels: 520,
        near: [30, 66],
        renderOrder: -2,
        name: 'wisps:particles',
        position: (d) => {
          const { t, at, top } = read(d);
          return vec3(at.x, top.y.add(t.mul(d.extra.w)).add(d.size.mul(0.12)), at.y) as never;
        },
        scale: (d) => read(d).t.mul(0.5).add(0.75) as never,
        stretch: (d, at) => {
          const flat = normalize(at.xz.sub(cameraPosition.xz));
          return vec3(flat.y.negate(), 0, flat.x).mul(d.size.mul(p.wisps.long)) as never;
        },
        opacity: (d) => {
          seed = as<F>(varying(d.extraB.y));
          return read(d).life.mul(d.extraB.x).mul(read(d).edge) as never;
        },
        light: (d, at) => {
          const { top } = read(d);
          const to = as<V3>(at.sub(cameraPosition));
          const dir = as<V3>(normalize(to));
          const flat = as<V3>(normalize(vec3(dir.x, 0, dir.z)));
          const soft = { ...top, slope: as<V2>(top.slope.mul(0.3)), streaks: as<F>(float(0.5)), crest: as<F>(top.crest.mul(0.4).add(0.5)) } satisfies Top;
          const light = mistLight(air, at, dir, soft);
          const clear = clearAir(air, as<F>(length(to)));
          return mix(c.far, light, clear).mul(own.light).mul(calmNode(air, flat)) as never;
        },
      });
      // A dot of this size would show as a disc: these are soft to the rim, with rags in them that drift.
      const material = cloud.object.material;
      const paint = as<V4>(material.colorNode);
      const q = uv().sub(0.5).mul(2);
      const soft = exp(dot(q, q).mul(-2.9)).sub(Math.exp(-2.9)).max(0);
      const rags = smoothstep(-0.5, 0.55, bakedNoise(vec3(q.x.mul(1.3 + p.wisps.long).add(seed), q.y.mul(1.6), time.mul(0.06 * calm).add(seed))).add(bakedNoise(vec3(q.x.mul(3.1 + p.wisps.long * 2).sub(seed), q.y.mul(3.4), time.mul(0.09 * calm))).mul(0.45)));
      const cover = paint.w.mul(soft).mul(rags).mul(own.wisps);
      material.colorNode = vec4(paint.xyz, cover);
      material.mrtNode = mrt({ emissive: vec4(0, 0, 0, cover) });
      return cloud;
    })();

    const fine = (() => {
      const homes = strew(share(p.fine.count), p.fine.away[0], p.fine.away[1], 89, 0.72);
      const n = homes.length;
      const positions = new Float32Array(n * 3);
      const sizes = new Float32Array(n);
      const extra = new Float32Array(n * 4);
      homes.forEach((h, i) => {
        const small = Math.pow(rand(), 4);
        positions.set([h.x, 0, h.z], i * 3);
        sizes[i] = between(p.fine.size, small) * Math.pow(h.away / p.fine.away[0], 0.72);
        // How high it hangs: most lie on the mist, a few are loose above it.
        extra.set([h.away * TAN, -Math.log(1 - rand() * 0.98) * p.fine.loose * 0.36, rand(), 0.5 + rand() * 0.8], i * 4);
      });
      const read = once((d: DotNodes) => {
        const { at, edge } = carried(d, as<V2>(u.drift[1]));
        const top = mistTop(air, at, false);
        return { at, edge, top };
      });
      return dotCloud({
        positions,
        sizes,
        extra,
        seed: 5,
        bloom: 0.12,
        haze: { color: '#000000', density: 1 / (air.p.haze * 1.3) },
        near: [22, 40],
        renderOrder: 0,
        name: 'droplets:particles',
        position: (d) => {
          const { at, top } = read(d);
          const home = vec3(at.x, top.y.add(d.extra.y).add(0.12), at.y);
          const flow = currents(as<V3>(home.div(p.eddies.size)), as<F>(time.mul(0.35 * calm))).mul(vec3(1, 0.3, 1)).mul(as<F>(own.stir).mul(p.eddies.reach * calm)).mul(d.extra.y.div(p.fine.loose).min(1).mul(0.8).add(0.2));
          return home.add(flow) as never;
        },
        light: (d, at) => {
          const { edge, top } = read(d);
          const dir = as<V3>(normalize(at.sub(cameraPosition)));
          const flat = as<V3>(normalize(vec3(dir.x, 0, dir.z)));
          const ahead = pow(max(dot(dir, u.key), 0), 8).mul(p.backlit);
          // Crests carry more of them than hollows, and bands of thicker mist pass through.
          const bands = bakedNoise(vec3(at.x.mul(0.021).sub(time.mul(0.03)), at.z.mul(0.03), time.mul(0.02))).mul(0.7).add(0.62).max(0.05);
          const glint = pow(sin(time.mul(d.extra.w.mul(1.6)).add(d.extra.z.mul(63))).mul(0.5).add(0.5), 6).mul(1.4).add(0.6);
          const sky = as<V3>(as<V3>(c.crest).mul(0.55).add(as<V3>(c.key).mul(ahead)));
          const lamps = lampLight(air, at, null).mul(p.lamp);
          const swept = as<V3>(c.crest).mul(clearFront(at).mul(1.5));
          const light = as<V3>(sky.add(lamps).add(swept).mul(top.crest.mul(0.85).add(0.25)).mul(bands).mul(glint).mul(edge).mul(as<F>(own.light).mul(p.fine.light)).mul(calmNode(air, flat)));
          // By day the mist itself is bright: the droplets only shine against the sun.
          return light.mul(mix(float(1), ahead.mul(0.5).add(0.3), as<F>(u.hour))) as never;
        },
      });
    })();
    // The hours are this world's own: the host's night stays away from them.
    for (const cloud of [wisps, fine]) cloud.object.material.userData.ownNight = true;
    const group = new Group();
    group.add(wisps.object, fine.object);
    return {
      object: group,
      reactive: { light: own.light, stir: own.stir, wisps: own.wisps, brightness: fine.reactive.brightness, density: fine.reactive.density, size: fine.reactive.size },
      setPresence(value) {
        wisps.setPresence(value);
        fine.setPresence(value);
      },
      dispose() {
        wisps.dispose();
        fine.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
