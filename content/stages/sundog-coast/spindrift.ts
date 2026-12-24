import { cameraPosition, dot, exp, float, fract, max, mx_noise_float, normalize, smoothstep, vec3 } from 'three/tsl';
import { clearFrontMotion, currents, dotCloud, floatUniform, scaledCount, seeded, z, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { PIXEL } from './crystals';
import { onIce, type IceField } from './iceField';
import { calmOf } from './motion';
import { ribbonNode } from './motionNodes';
import { DEG, EYE } from './optics';
import { cast, opennessNode, type F, type V3 } from './opticsNodes';
import { frontLight, iceOf, release, sundog, tick } from './shared';

const schema = z.object({
  /** Dots at High detail, and the ribbons they run in. */
  count: z.number().int().min(0).max(100_000).default(26_000),
  ribbons: z.number().int().min(1).max(200).default(14),
  seed: z.number().int().default(43),
  /** The ribbons pass between these distances from the viewer and between these azimuths left and right (degrees). */
  distance: z.tuple([z.number().positive(), z.number().positive()]).default([46, 130]),
  azimuth: z.tuple([z.number().min(0).max(90), z.number().min(0).max(90)]).default([18, 40]),
  /** Shortest and longest ribbon (world units). */
  length: z.tuple([z.number().positive(), z.number().positive()]).default([70, 130]),
  /** Half width of a ribbon, narrowest and widest, and how high the snow blows above the ice (world units). */
  width: z.tuple([z.number().positive(), z.number().positive()]).default([0.14, 0.5]),
  height: z.number().min(0).default(0.7),
  /** How fast the wind blows (world units a second). */
  speed: z.number().min(0).default(6.5),
  /** How far the ribbons snake, and over what length (world units). */
  snake: z.number().min(0).default(3),
  bend: z.number().positive().default(26),
  /** The snow comes in gusts: their length (world units) and how much blows between them (0..1). */
  gust: z.object({ length: z.number().positive().default(20), between: z.number().min(0).max(1).default(0.14) }).prefault({}),
  /** Apparent diameter of the smallest and largest dot, in pixels of a 1080-line picture, and how far a fast one is drawn out (s of its way). */
  pixels: z.tuple([z.number().positive(), z.number().positive()]).default([1.5, 3.4]),
  streak: z.number().min(0).default(0.05),
  brightness: z.number().min(0).default(1.15),
  /** How much of the snow is left over open water: the rest falls into it. */
  wet: z.number().min(0).max(1).default(0.1),
  /** Light a clear adds to it as it passes in the ice below. */
  front: z.number().min(0).default(1.2),
});
type Params = z.infer<typeof schema>;

export interface DriftPlaces {
  readonly count: number;
  /** The start of a dot's way: x, height, z. */
  readonly positions: Float32Array;
  readonly sizes: Float32Array;
  /** Phase, pace, length of its ribbon, the ribbon's own number (0..1; negative on the left, where the wind leans left). */
  readonly extra: Float32Array;
  /** The two longest stretches of open water its ribbon crosses: from, to, from, to (0..1 along it; 2 where there is none). */
  readonly extraB: Float32Array;
}

/** The two longest stretches of water on a line across the ice: from, to, from, to in shares of it (2, 2: none). */
export function waterOn(field: IceField, x: number, z: number, dx: number, dz: number, length: number): [number, number, number, number] {
  const found: [number, number][] = [];
  const steps = Math.ceil(length);
  let from = -1;
  for (let k = 0; k <= steps + 1; k++) {
    const q = k / steps;
    const wet = k <= steps && field.lead(x + dx * length * q, z + dz * length * q) < 0;
    if (wet && from < 0) from = q;
    if (!wet && from >= 0) {
      found.push([from, Math.min(1, q)]);
      from = -1;
    }
  }
  found.sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
  return [...(found[0] ?? ([2, 2] as const)), ...(found[1] ?? ([2, 2] as const))];
}

/** Lays the ribbons along the wind left and right of the board and shares the dots out among them. */
export function placeDrift(field: IceField, spread: number, count: number, p: Pick<Params, 'seed' | 'ribbons' | 'distance' | 'azimuth' | 'length' | 'width' | 'height' | 'pixels'>): DriftPlaces {
  const rand = seeded(p.seed);
  const { base } = field.o;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const extra = new Float32Array(count * 4);
  const extraB = new Float32Array(count * 4);
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - 0.9999 * rand())) * Math.cos(2 * Math.PI * rand());
  const spot: [number, number] = [0, 0];
  const ribbons = Math.max(1, Math.min(p.ribbons, Math.floor(count / 60)));
  let i = 0;
  for (let k = 0; k < ribbons; k++) {
    const side = k % 2 === 0 ? -1 : 1;
    // Closer together near the viewer, as the picture sees them.
    const f = (Math.floor(k / 2) + rand()) / Math.max(1, Math.ceil(ribbons / 2));
    const d = p.distance[0] * (p.distance[1] / p.distance[0]) ** f;
    onIce(side * (p.azimuth[0] + (p.azimuth[1] - p.azimuth[0]) * rand()), Math.atan2(EYE[1] - base, d) / DEG, base, spot);
    const length = p.length[0] + (p.length[1] - p.length[0]) * rand();
    const wx = side * Math.sin(spread * DEG);
    const wz = Math.cos(spread * DEG);
    // Most of its way lies further off than the place it was chosen by.
    const cx = spot[0] - wx * length * 0.66;
    const cz = spot[1] - wz * length * 0.66;
    const far = 0.7 + d / 130;
    const width = (p.width[0] + (p.width[1] - p.width[0]) * rand()) * far;
    const pace = 0.8 + 0.45 * rand();
    const wet = waterOn(field, cx, cz, wx, wz, length);
    const end = Math.round((count * (k + 1)) / ribbons);
    for (; i < end; i++) {
      const across = gauss() * width;
      // Densest on the ice itself, a thin veil above it.
      const h = -Math.log(1 - 0.985 * rand()) * 0.36 * p.height * (0.6 + 0.4 * far);
      positions[i * 3] = cx + wz * across;
      positions[i * 3 + 1] = base + 0.2 + h;
      positions[i * 3 + 2] = cz - wx * across;
      const r = rand();
      sizes[i] = PIXEL * d * (p.pixels[0] + (p.pixels[1] - p.pixels[0]) * r * r);
      extra[i * 4] = rand();
      // Dots of a ribbon keep nearly together: they shear past each other slowly.
      extra[i * 4 + 1] = pace * (0.94 + 0.12 * rand());
      extra[i * 4 + 2] = length;
      extra[i * 4 + 3] = (side * (k + 0.5)) / ribbons;
      extraB.set(wet, i * 4);
    }
  }
  return { count: i, positions, sizes, extra, extraB };
}

/**
 * Spindrift: dry snow streaming low over the ice in long ribbons, out of the light and past the
 * player on both sides. All dots of a ribbon run one way; the ribbons snake together, because they
 * are bent by one field of eddies; the snow comes in gusts that travel along them; and what blows out
 * over a lead falls into it, so that the water stays black. `ribbonAt` in motion.ts is where a dot is
 * on its way.
 */
export const spindrift: ComponentFactory<Params> = {
  type: 'sundogSpindrift',
  version: 1,
  description: 'Sundog Coast: snow blowing low over the ice in long shared ribbons that snake and gust.',
  schema,
  create(ctx, p) {
    const s = sundog(ctx);
    const spread = s.o.wind.spread;
    const placed = placeDrift(iceOf(s), spread, scaledCount(p.count, ctx.quality.detail, ctx.quality.particles), p);
    const calmer = calmOf(ctx.quality.reducedMotion);
    const travel = floatUniform(0);
    const speed = floatUniform(1);
    const snake = floatUniform(1);
    const time = cast<F>(ctx.uniforms.time);
    const alongOf = (d: DotNodes): V3 => cast<V3>(vec3(d.extra.w.sign().mul(Math.sin(spread * DEG)), 0, Math.cos(spread * DEG)));

    const wayOf = (d: DotNodes): F => cast<F>(fract(d.extra.x.add(travel.mul(d.extra.y).div(d.extra.z))));
    const cloud = dotCloud({
      positions: placed.positions,
      sizes: placed.sizes,
      extra: placed.extra,
      extraB: placed.extraB,
      seed: p.seed,
      bloom: 0.15,
      renderOrder: 2,
      name: 'sundog:spindrift:particles',
      position: (d) => {
        const c = d.home.add(alongOf(d).mul(wayOf(d).mul(d.extra.z)));
        const wide = currents(cast<V3>(vec3(c.x.div(p.bend), 0.7, c.z.div(p.bend))), cast<F>(time.mul(0.3 * calmer))).mul(p.snake).mul(snake).mul(calmer);
        const fine = currents(cast<V3>(c.div(5)), cast<F>(time.mul(0.8 * calmer))).mul(0.24);
        const front = clearFrontMotion(c);
        // The snow hugs the ice; a front whirls it up.
        return c.add(vec3(wide.x.add(fine.x), fine.y.abs().mul(0.6).add(front.mul(2).mul(d.seed.add(0.3))), wide.z.add(fine.z))) as never;
      },
      light: (d, at) => {
        const q = wayOf(d);
        const w = cast<V3>(normalize(at.sub(cameraPosition)));
        const over = (from: F, to: F): F => cast<F>(smoothstep(from.sub(0.01), from.add(0.05), q).mul(float(1).sub(smoothstep(to.sub(0.02), to.add(0.03), q))));
        const water = max(over(d.extraB.x as F, d.extraB.y as F), over(d.extraB.z as F, d.extraB.w as F)).mul(1 - p.wet);
        const seen = ribbonNode(q).mul(float(1).sub(water));
        // Gusts run along a ribbon a little slower than the snow in them.
        const n = mx_noise_float(vec3(q.mul(d.extra.z).sub(travel.mul(0.72)).div(p.gust.length), d.extra.w.mul(37), time.mul(0.08)));
        const gust = smoothstep(-0.12, 0.42, n).mul(1 - p.gust.between).add(p.gust.between);
        const behind = exp(float(1).sub(dot(w, s.nodes.dir)).mul(-7)).mul(1.1).add(0.6);
        const tone = cast<V3>(s.u.smoke).mul(0.6).add(cast<V3>(s.u.light).mul(0.4));
        return tone.mul(seen.mul(gust).mul(behind).mul(opennessNode(w, s.o.calm))).mul(frontLight(at, time).mul(p.front).add(1)).mul(p.brightness) as never;
      },
      stretch: (d) => alongOf(d).mul(speed.mul(p.speed * p.streak * calmer)) as never,
    });

    return {
      object: cloud.object,
      reactive: { ...cloud.reactive, speed, snake },
      update(frame) {
        tick(s, ctx, frame);
        travel.value += Math.min(0.1, frame.dt) * p.speed * Math.max(0, speed.value) * calmer;
      },
      setPresence: cloud.setPresence,
      dispose() {
        cloud.dispose();
        release(ctx, s);
      },
    };
  },
};
