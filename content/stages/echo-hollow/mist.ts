import { Color } from 'three/webgpu';
import { float, length, mix, smoothstep, step, vec3 } from 'three/tsl';
import { clearFront, currents, dotCloud, floatUniform, scaledCount, seeded, z, type ComponentFactory, type EnvironmentContext } from '@prismfall/sdk';
import { EYE, type Cave, type Hit } from './field';
import { cast, echoLight, hollow, inSlices, pixelsAt, release, type F, type V3 } from './shared';

const zHex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const schema = z.object({
  /** Fine points at High detail: the grain one sees drifting. */
  count: z.number().int().min(0).max(60_000).default(6400),
  /** The veil they drift in: wide faint wisps that run together into one soft light. How many at High detail, their height in pixels of a 1080-line picture (each varies), how many times as long they lie, and the light of one. */
  veil: z
    .object({ count: z.number().int().min(0).max(20_000), pixels: z.number().min(1).max(200), long: z.number().min(0).max(12), light: z.number().min(0).max(1) })
    .default({ count: 1800, pixels: 38, long: 2.4, light: 0.032 }),
  /** The part of the picture it lies in: tangents to the side; where on the lake its banks begin and end (tangents down). A thin layer is seen the more the flatter one looks along it, so it is thickest far off and thins out towards the player. */
  side: z.number().min(0.2).max(2).default(0.97),
  down: z.tuple([z.number(), z.number()]).default([0.05, 0.24]),
  /** How high it stands over the water, near and far (world units). */
  height: z.tuple([z.number(), z.number()]).default([3.2, 8]),
  /** Diameter of a fine point in pixels of a 1080-line picture, and its light. */
  dot: z.number().min(0.5).max(12).default(2.3),
  grain: z.number().min(0).max(3).default(0.62),
  near: zHex.default('#8c62ff'),
  far: zHex.default('#3a5cff'),
  /** Its light when nothing sounds (night, day), and the share of an echo's light it shows as one goes through it. */
  rest: z.tuple([z.number(), z.number()]).default([0.13, 0.26]),
  echo: z.number().min(0).max(3).default(0.42),
  front: z.number().min(0).max(3).default(0.3),
  /** Size of a bank and of the curls in it, and how far each carries a point (world units). */
  bank: z.number().min(4).max(400).default(44),
  curl: z.number().min(1).max(200).default(15),
  drift: z.number().min(0).max(30).default(5.5),
  curls: z.number().min(0).max(20).default(1.7),
  /** How fast the banks form and move. */
  pace: z.number().min(0).max(5).default(0.6),
  calmLight: z.number().min(0).max(1).default(0.25),
  seed: z.number().int().default(31),
});
type Params = z.infer<typeof schema>;

/** Where the mist's points hang: `wisps` of the veil first, then fine ones, `wanted` together. In slices, for `inSlices`. */
export function* mistPoints(cave: Cave, wanted: number, wisps: number, p: Params): Generator<void, { place: number[]; sizes: number[]; extra: number[] }> {
  const rand = seeded(p.seed * 97 + 1);
  const place: number[] = [];
  const sizes: number[] = [];
  // Its share of light by where it lies, its sheet, and 1 for a wisp of the veil.
  const extra: number[] = [];
  const hit: Hit = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < wanted * 6 && sizes.length < wanted; i++) {
    if (i % 600 === 599) yield;
    const across = -p.side + 2 * p.side * rand();
    const mid = Math.max(0, Math.min(1, (Math.abs(across) - 0.19) / 0.16));
    const calm = mid * mid * (3 - 2 * mid);
    if (rand() > 0.4 + 0.6 * calm) continue;
    const down = rand() ** 1.2;
    const depth = (EYE.y - cave.lake) / (p.down[0] + (p.down[1] - p.down[0]) * down);
    const left = Math.min(1, (1 - down) / 0.9);
    const thins = left * left * (3 - 2 * left) * Math.min(1, depth / 115);
    const x = EYE.x + across * depth;
    const zz = EYE.z - depth;
    if (cave.air(x, cave.lake + 0.6, zz) < 0.8) continue;
    // Three thin sheets, one over the other, the lowest the thickest.
    const tall = p.height[0] + (p.height[1] - p.height[0]) * Math.min(1, depth / 220);
    const sheet = rand() < 0.55 ? 0.12 : rand() < 0.6 ? 0.42 : 0.8;
    const y = cave.lake + 0.25 + tall * (sheet + (rand() - 0.5) * 0.2);
    // Not where rock stands between it and the player.
    const rise = (y - EYE.y) / depth;
    const away = Math.hypot(x - EYE.x, y - EYE.y, depth);
    const first = cave.look(across, rise, hit);
    if (first > 0 && first < away - 1) continue;
    const wisp = sizes.length < wisps;
    place.push(x, y, zz);
    sizes.push(pixelsAt(wisp ? p.veil.pixels * (0.55 + 0.9 * rand()) : p.dot * (0.6 + 0.8 * rand() * rand() + 0.3 * rand()), away));
    extra.push((p.calmLight + (1 - p.calmLight) * calm) * thins, sheet, wisp ? 1 : 0, 0);
  }
  return { place, sizes, extra };
}

/**
 * Mist on the lake: a faint veil and fine points in it, in thin sheets that gather into banks and
 * come apart again, carried by slow shared eddies. It has almost no light of its own; an echo that
 * goes through it shows it whole for a moment.
 */
export const echoMist: ComponentFactory<Params> = {
  type: 'echoMist',
  version: 1,
  description: 'Mist over an underground lake, in fine points that drift in shared eddies and light up as an echo goes through.',
  schema,
  async create(ctx: EnvironmentContext, p) {
    const h = await hollow(ctx);
    const wisps = scaledCount(p.veil.count, ctx.quality.detail, Math.min(1.5, ctx.quality.particles));
    const { place, sizes, extra } = await inSlices(mistPoints(h.cave, (h.solid ? 0 : scaledCount(p.count, ctx.quality.detail, ctx.quality.particles)) + wisps, wisps, p));
    /** The banks' own clock: `pace` can change without anything jumping. */
    const clock = floatUniform(0);
    const u = { glow: floatUniform(1), thickness: floatUniform(1), pace: { value: p.pace }, stir: floatUniform(1) };
    const near = new Color(p.near);
    const far = new Color(p.far);
    const own = cast<F>(clock);
    const cloud = dotCloud({
      positions: Float32Array.from(place),
      sizes: Float32Array.from(sizes),
      extra: Float32Array.from(extra),
      seed: p.seed,
      bloom: 0.12,
      minPixels: 1.05,
      maxPixels: 140,
      name: 'echo-mist:particles',
      // A wisp lies flat on the air.
      stretch: (d) => cast<V3>(vec3(d.size.mul(p.veil.long).mul(d.extra.z), 0, 0)),
      position: (d) => {
        const wide = currents(cast<V3>(d.home.div(p.bank)), own).mul(vec3(1, 0.16, 1)).mul(p.drift);
        const fine = currents(cast<V3>(d.home.add(wide).div(p.curl)), cast<F>(own.mul(1.7).add(3))).mul(vec3(1, 0.4, 1)).mul(p.curls);
        return cast<V3>(d.home.add(wide.add(fine).mul(h.u.calmMotion).mul(u.stir)));
      },
      light: (d, at) => {
        // Banks: where the slow field turns one way the mist is thick, elsewhere almost none. They lie along the water, wider than they are deep.
        const field = currents(cast<V3>(vec3(d.home.x.mul(0.55), d.extra.y.mul(20), d.home.z).div(p.bank * 1.3)), cast<F>(own.mul(0.8).add(11)));
        const thick = smoothstep(-0.22, 0.42, field.x.add(field.z.mul(0.5)));
        const { light, crest } = echoLight(h, at);
        const away = length(d.home.sub(vec3(EYE.x, EYE.y, EYE.z)));
        const color = mix(vec3(near.r, near.g, near.b), vec3(far.r, far.g, far.b), smoothstep(60, 200, away));
        const rest = mix(float(p.rest[0]), float(p.rest[1]), h.u.day);
        const lightNow = rest.add(light.mul(p.echo)).add(crest.mul(p.echo * 0.5)).add(clearFront(at).mul(p.front));
        const share = mix(float(p.grain), float(p.veil.light), step(0.5, d.extra.z));
        return cast<V3>(color.mul(lightNow).mul(thick.mul(u.thickness).add(0.06)).mul(u.glow).mul(share).mul(d.extra.x));
      },
    });
    return {
      object: cloud.object,
      reactive: { ...cloud.reactive, glow: u.glow, thickness: u.thickness, pace: u.pace, stir: u.stir },
      update(frame) {
        h.tick(frame);
        clock.value += Math.min(0.1, Math.max(0, frame.dt)) * u.pace.value * (ctx.quality.reducedMotion ? 0.4 : 1);
      },
      setPresence: cloud.setPresence,
      dispose() {
        cloud.dispose();
        release(ctx, h);
      },
    };
  },
};
