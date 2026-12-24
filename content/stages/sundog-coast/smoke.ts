import { cameraPosition, dot, exp, float, fract, mx_noise_float, normalize, smoothstep, vec3 } from 'three/tsl';
import { clearFrontMotion, currents, dotCloud, floatUniform, scaledCount, seeded, z, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { PIXEL } from './crystals';
import type { IceField } from './iceField';
import { calmOf } from './motion';
import { smokeNode } from './motionNodes';
import { EYE, inPicture, openness, type Calm } from './optics';
import { cast, opennessNode, type F, type V3 } from './opticsNodes';
import { frontLight, iceOf, release, softNode, sundog, tick, windNode } from './shared';

const schema = z.object({
  /** Dots at High detail. */
  count: z.number().int().min(0).max(100_000).default(24_000),
  seed: z.number().int().default(31),
  /** Plumes the smoke rises in, and the share of the dots that lies between them as a low mist on the water. */
  plumes: z.number().int().min(1).max(400).default(44),
  mist: z.number().min(0).max(1).default(0.2),
  /** Width of a plume where it leaves the water and where it thins out (world units, near the viewer). */
  width: z.tuple([z.number().min(0), z.number().min(0)]).default([0.3, 2.2]),
  /** Seconds a dot lives, shortest and longest. */
  life: z.tuple([z.number().positive(), z.number().positive()]).default([8, 15]),
  /** How high a plume rises, lowest and highest (world units, near the viewer; more over the far leads). */
  rise: z.tuple([z.number().min(0), z.number().min(0)]).default([3.5, 10]),
  /** How far to the side (degrees from straight at the viewer) the wind carries it, and how fast (world units a second). */
  outward: z.number().min(0).max(90).default(58),
  speed: z.number().default(0.42),
  /** Eddies that curl it: their size and how far they reach (world units). */
  eddy: z.number().positive().default(8),
  curl: z.number().min(0).default(2.1),
  /** It comes in puffs: how long one lasts (s), and how much of the smoke is between two (0..1). */
  puff: z.object({ seconds: z.number().positive().default(3.4), between: z.number().min(0).max(1).default(0.16) }).prefault({}),
  /** Apparent diameter of the smallest and largest dot, in pixels of a 1080-line picture. */
  pixels: z.tuple([z.number().positive(), z.number().positive()]).default([1.6, 3.8]),
  /** The soft puffs that give a plume its body: their share of its dots, their apparent diameters (pixels) and their light beside that of a fine dot. */
  soft: z
    .object({ share: z.number().min(0).max(1).default(0.24), pixels: z.tuple([z.number().positive(), z.number().positive()]).default([9, 26]), light: z.number().min(0).default(0.13) })
    .prefault({}),
  brightness: z.number().min(0).default(1.3),
  /** How much brighter it is where the light shines through it, and where the display crosses it. */
  through: z.number().min(0).default(1.4),
  arcs: z.number().min(0).default(0.9),
  /** Light a clear adds to it as it passes in the ice below. */
  front: z.number().min(0).default(0.9),
});
type Params = z.infer<typeof schema>;

export interface SmokePlaces {
  readonly count: number;
  /** Where the dot leaves the water. */
  readonly positions: Float32Array;
  readonly sizes: Float32Array;
  /** Its light beside that of a fine dot (all three the same). */
  readonly colors: Float32Array;
  /** Phase (0..1), life (s), rise (world units), scale of its distance. */
  readonly extra: Float32Array;
  /** Its place across the plume (x, z, in plume widths), the plume's own number (0..1), 1 for the mist. */
  readonly extraB: Float32Array;
}

/**
 * Finds the plumes' places on open water and shares the dots out among them: more where a lead
 * steams more, none where only the board would see it.
 */
export function placeSmoke(field: IceField, count: number, calm: Calm, p: Pick<Params, 'seed' | 'plumes' | 'mist' | 'life' | 'rise' | 'pixels' | 'soft'>): SmokePlaces {
  const rand = seeded(p.seed);
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - 0.9999 * rand())) * Math.cos(2 * Math.PI * rand());
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const extra = new Float32Array(count * 4);
  const extraB = new Float32Array(count * 4);
  const weights = field.channels.map((c) => c.length * c.smoke);
  const total = weights.reduce((a, b) => a + b, 0);
  const at: [number, number, number] = [0, 0, 0];
  const next: [number, number, number] = [0, 0, 0];
  /** A place on open water the picture shows, and how far away it is; null when none was found. */
  const water = (steep: number): { x: number; z: number; d: number } | null => {
    for (let tries = total > 0 ? 400 : 0; tries > 0; tries--) {
      let pick = rand() * total;
      let k = 0;
      while (k < weights.length - 1 && pick > weights[k]!) pick -= weights[k++]!;
      const t = rand();
      field.along(k, t, at);
      field.along(k, Math.min(1, t + 0.01), next);
      const run = Math.hypot(next[0] - at[0], next[1] - at[1]) || 1;
      const side = (rand() * 2 - 1) * at[2] * 0.8;
      const x = at[0] - ((next[1] - at[1]) / run) * side;
      const zz = at[1] + ((next[0] - at[0]) / run) * side;
      const dx = x - EYE[0];
      const dz = zz - EYE[2];
      const d = Math.hypot(dx, dz);
      if (d < 24) continue;
      // Seen a little above the water, where most of the smoke hangs.
      const l = Math.hypot(d, field.o.base + 3 - EYE[1]);
      const v = [dx / l, (field.o.base + 3 - EYE[1]) / l, dz / l] as const;
      if (openness(v, calm) < 0.2) continue;
      // A stretch of lead far away is small on screen: it needs fewer, but it must not be bare.
      if (rand() > Math.min(1, (45 / d) ** steep) * (inPicture(v, 2560 / 1080, 1.12) ? 1 : 0.1)) continue;
      // The torn edge of the ice may reach in here.
      if (field.lead(x, zz) > 0) continue;
      return { x, z: zz, d };
    }
    return null;
  };
  let i = 0;
  const put = (x: number, zz: number, d: number, life: number, rise: number, across: number, own: number, mist: boolean): void => {
    const far = 0.8 + d / 220;
    positions[i * 3] = x;
    positions[i * 3 + 1] = field.o.base + 0.05;
    positions[i * 3 + 2] = zz;
    const r = rand();
    const soft = rand() < p.soft.share;
    const [small, large] = soft ? p.soft.pixels : p.pixels;
    sizes[i] = PIXEL * d * (small + (large - small) * (soft ? r : r * r * r));
    colors.fill(soft ? p.soft.light : 1, i * 3, i * 3 + 3);
    extra[i * 4] = rand();
    extra[i * 4 + 1] = life;
    extra[i * 4 + 2] = rise * far;
    extra[i * 4 + 3] = far;
    extraB[i * 4] = gauss() * across;
    extraB[i * 4 + 1] = gauss() * across;
    extraB[i * 4 + 2] = own;
    extraB[i * 4 + 3] = mist ? 1 : 0;
    i++;
  };
  const low = Math.round(count * p.mist);
  const plumes: { x: number; z: number; d: number; life: number; rise: number; own: number; to: number }[] = [];
  let sum = 0;
  for (let k = Math.max(1, Math.min(p.plumes, Math.floor((count - low) / 60))); k > 0; k--) {
    const place = water(0.9);
    if (!place) break;
    const rise = p.rise[0] + (p.rise[1] - p.rise[0]) * rand() ** 1.5;
    // The larger a plume stands in the picture, the more dots it takes to draw it.
    sum += rise * Math.min(1.6, 70 / place.d);
    plumes.push({ ...place, life: p.life[0] + (p.life[1] - p.life[0]) * rand(), rise, own: rand(), to: sum });
  }
  for (const k of plumes) {
    const end = Math.round(((count - low) * k.to) / sum);
    // The dots of a plume keep close to one path; a few climb faster or fall behind.
    while (i < end) put(k.x, k.z, k.d, k.life * (0.92 + 0.16 * rand()), k.rise * (0.8 + 0.4 * rand()), 0.55, k.own, false);
  }
  while (i < count) {
    const place = water(0.9);
    if (!place) break;
    put(place.x, place.z, place.d, p.life[0] + (p.life[1] - p.life[0]) * rand(), 0.35 * p.rise[0] * (0.3 + rand()), 1, rand(), true);
  }
  return { count: i, positions: positions.subarray(0, i * 3), sizes: sizes.subarray(0, i), colors: colors.subarray(0, i * 3), extra: extra.subarray(0, i * 4), extraB: extraB.subarray(0, i * 4) };
}

/**
 * Sea smoke: where the sea lies open it is forty degrees warmer than the air and steams. The smoke
 * leaves the water in plumes, each a thread of dots on one path, fine ones in a body of soft ones:
 * it climbs, leans aside as it rises into faster air, curls in eddies the whole plume shares, widens
 * and thins out, and it comes in puffs. It glows where the light comes through it and takes the colours of the display where the
 * sundogs and the ring stand behind it. The formulas are `smokeAt` in motion.ts.
 */
export const smoke: ComponentFactory<Params> = {
  type: 'sundogSmoke',
  version: 1,
  description: 'Sundog Coast: sea smoke in dots rising from the open leads in curling plumes, leaning with the wind, lit through by the low light.',
  schema,
  create(ctx, p) {
    const s = sundog(ctx);
    const placed = placeSmoke(iceOf(s), scaledCount(p.count, ctx.quality.detail, ctx.quality.particles), s.o.calm, p);
    const calmer = calmOf(ctx.quality.reducedMotion);
    const clock = floatUniform(0);
    const height = floatUniform(1);
    const wind = floatUniform(1);
    const time = cast<F>(ctx.uniforms.time);

    const ageOf = (d: DotNodes): F => cast<F>(fract(clock.div(d.extra.y).add(d.extra.x)));
    const cloud = dotCloud({
      positions: placed.positions,
      sizes: placed.sizes,
      colors: placed.colors,
      extra: placed.extra,
      extraB: placed.extraB,
      seed: p.seed,
      bloom: 0.12,
      renderOrder: 2,
      name: 'sundog:smoke:particles',
      position: (d) => {
        const a = ageOf(d);
        const way = smokeNode(a);
        const rise = way.rise.mul(d.extra.z).mul(height);
        const lean = way.lean.mul(d.extra.y).mul(d.extra.w).mul(wind).mul(p.speed * calmer);
        const wide = a.mul(p.width[1] - p.width[0]).add(p.width[0]).mul(d.extra.w);
        const up = d.home.add(vec3(d.extraB.x.mul(wide), rise, d.extraB.y.mul(wide))).add(windNode(d.home.x as F, p.outward).mul(lean));
        // It curls more the longer it has been in the air.
        const curl = currents(cast<V3>(up.div(p.eddy).div(d.extra.w)), cast<F>(time.mul(0.42 * calmer))).mul(p.curl).mul(d.extra.w).mul(a.mul(1.25).add(0.05));
        // A clear's front lifts and pushes it outward as it rolls through.
        const front = clearFrontMotion(up);
        return up.add(curl).add(vec3(up.x.sign().mul(1.6), 1.6, 0).mul(front)) as never;
      },
      light: (d, at) => {
        const a = ageOf(d);
        const w = cast<V3>(normalize(at.sub(cameraPosition)));
        // Dots born at the same time are bright together: a puff climbs its plume.
        const born = clock.sub(a.mul(d.extra.y));
        const n = mx_noise_float(vec3(d.extraB.z.mul(91), d.home.x.mul(d.extraB.w).div(9), born.div(p.puff.seconds)));
        const puff = smoothstep(-0.12, 0.4, n).mul(1 - p.puff.between).add(p.puff.between);
        const { seen } = smokeNode(a);
        const behind = exp(float(1).sub(dot(w, s.nodes.dir)).mul(-9)).mul(p.through).add(0.55);
        const lit = cast<V3>(s.u.smoke).mul(behind).add(softNode(w, s).mul(p.arcs));
        return lit.mul(d.color).mul(seen.mul(puff).mul(opennessNode(w, s.o.calm))).mul(frontLight(at, time).mul(p.front).add(1)).mul(p.brightness) as never;
      },
      scale: (d) => ageOf(d).mul(1.2).add(0.7) as never,
    });

    return {
      object: cloud.object,
      reactive: { ...cloud.reactive, height, wind },
      update(frame) {
        tick(s, ctx, frame);
        clock.value += Math.min(0.1, frame.dt) * calmer;
      },
      setPresence: cloud.setPresence,
      dispose() {
        cloud.dispose();
        release(ctx, s);
      },
    };
  },
};
