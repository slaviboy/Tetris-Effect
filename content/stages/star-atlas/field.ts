import type { Group } from 'three/webgpu';
import { fract, mix, sin, smoothstep, step, vec3 } from 'three/tsl';
import { clearFrontMotion, currents, dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, zColor, type ComponentFactory, type DotCloud } from '@prismfall/sdk';
import { addScaled3, direction, normalize3, offAxis, smooth, starColor, type Vec3 } from './celestial';
import { Galaxy, colorIndexAt, fromGalactic, galaxyFrame, magnitudeAt } from './galaxy';
import { cast, fullness, gildedAt, gilt, gleam, goldSchema, hash, light, onGold, overhead, skyOf, tonesOf, type F, type V3 } from './shared';
import { galaxySchema } from './vault';

const zDegrees = z.tuple([z.number(), z.number()]);

export const fieldSchema = z.object({
  /** The part of the sky that is filled: degrees to either side, and from below the horizon to above the picture. */
  width: z.number().positive().default(50),
  height: zDegrees.default([-9, 36]),
  stars: z
    .object({
      count: z.number().int().min(0).max(40000).default(12000),
      /** Faintest magnitude: with the threefold steps of the real sky, `count` and this say how many bright ones there are. */
      limit: z.number().default(8.8),
      /** No random star is brighter than this: those that make a figure are in the catalogue. */
      brightest: z.number().default(3.2),
      /** Units from the eye. */
      distance: z.number().positive().default(700),
      /** Diameter of a star of magnitude 6.5 (units), and how much each magnitude enlarges it. */
      size: z.number().positive().default(0.62),
      growth: z.number().positive().default(1.23),
      /** Light of a star of magnitude 3.5, and how steeply it falls (1: as measured, less: as a film softens it). */
      light: z.number().min(0).default(0.95),
      softness: z.number().positive().default(0.44),
      /** Saturation of the star colours (1: as a black body of that heat glows). */
      colour: z.number().min(0).default(1.05),
      twinkle: z.number().min(0).max(1).default(0.42),
      /** Light by day, times that of the night (gold on blue paper needs more). */
      day: z.number().min(0).default(1.5),
    })
    .prefault({}),
  /** Behind the board: stars this far off the middle and less are thinned to a share, and none is brighter than `faintest`. */
  calm: z.object({ degrees: z.number().default(19), share: z.number().min(0).max(1).default(0.3), faintest: z.number().default(6) }).prefault({}),
  dust: z
    .object({
      count: z.number().int().min(0).max(80000).default(42000),
      distance: z.number().positive().default(680),
      size: z.number().positive().default(0.72),
      light: z.number().min(0).default(0.42),
      /** By day fewer grains, and brighter: gold on blue paper has to outshine the blue, or it turns grey. */
      day: z.number().min(0).default(1.9),
      dayShare: z.number().min(0).max(1).default(0.5),
      /** What is left of it behind the board. */
      behindBoard: z.number().min(0).max(1).default(0.22),
      /** How far the dust drifts on its currents (units), and the size of an eddy. */
      drift: z.number().min(0).default(5),
      eddy: z.number().positive().default(75),
      cool: zColor.default('#a9bfe8'),
      warm: zColor.default('#f0cda4'),
    })
    .prefault({}),
  galaxy: galaxySchema,
  gold: goldSchema,
  seed: z.number().int().default(11),
});
type Params = z.infer<typeof fieldSchema>;

export interface StarField {
  readonly positions: Float32Array;
  readonly sizes: Float32Array;
  readonly colors: Float32Array;
  /** Magnitude of each. */
  readonly magnitudes: Float32Array;
}

/** The random stars: counts, colours and places (pure; the tests look at the counts). */
export function starField(p: Params, count: number): StarField {
  const random = seeded(p.seed);
  const s = p.stars;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const magnitudes = new Float32Array(count);
  const [low, high] = p.height;
  const z0 = Math.sin((low * Math.PI) / 180);
  const z1 = Math.sin((high * Math.PI) / 180);
  // A few open clusters: knots of faint stars that belong together.
  const knots = Array.from({ length: 7 }, () => ({ azimuth: (random() * 2 - 1) * p.width, elevation: 4 + random() * (high - 6), spread: 0.5 + 1.1 * random() }));
  for (let i = 0; i < count; i++) {
    let place: Vec3 = [0, 0, -1];
    let m = 0;
    // Drawn again until it is allowed: few and faint stars behind the board.
    for (let k = 0; k < 40; k++) {
      m = Math.max(s.brightest + 0.6 * random(), magnitudeAt(1 - random(), s.limit));
      const knot = random() < 0.028 && m > 6 ? knots[Math.floor(random() * knots.length)] : undefined;
      if (knot) {
        const r = knot.spread * Math.sqrt(-2 * Math.log(1 - 0.98 * random()));
        const a = random() * Math.PI * 2;
        place = direction(knot.azimuth + r * Math.cos(a), knot.elevation + r * Math.sin(a) * 0.8);
      } else place = direction((random() * 2 - 1) * p.width, (Math.asin(z0 + (z1 - z0) * random()) * 180) / Math.PI);
      const off = offAxis(place);
      if (off >= p.calm.degrees) break;
      if (m >= p.calm.faintest && random() < p.calm.share + (1 - p.calm.share) * smooth(p.calm.degrees * 0.6, p.calm.degrees, off)) break;
    }
    const at = addScaled3([0, 0, 0], place, s.distance * (0.97 + 0.06 * random()));
    positions.set(at, i * 3);
    magnitudes[i] = m;
    sizes[i] = s.size * s.growth ** (6.5 - m);
    const c = starColor(colorIndexAt(random(), random(), m), s.colour);
    const l = s.light * 10 ** (-0.4 * s.softness * (m - 3.5));
    colors.set([c[0] * l, c[1] * l, c[2] * l], i * 3);
  }
  return { positions, sizes, colors, magnitudes };
}

/** The dust of the Milky Way, laid where the band is thick (pure). `extra`: how warm it is, and how far aside of the board. */
export function galaxyDust(p: Params, count: number): { positions: Float32Array; sizes: Float32Array; extra: Float32Array } {
  const random = seeded(p.seed * 31 + 7);
  const galaxy = new Galaxy(p.galaxy.seed);
  const frame = galaxyFrame(p.galaxy);
  const d = p.dust;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const extra = new Float32Array(count * 4);
  const [low, high] = p.height;
  let n = 0;
  for (let tries = 0; n < count && tries < count * 40; tries++) {
    const l = (random() * 2 - 1) * 82;
    const b = (random() * 2 - 1) * 15;
    const thick = galaxy.at(l, b);
    // Outside the band a thin veil, so that it has no edge.
    if (random() > thick * 1.25 + 0.006) continue;
    const at = normalize3(fromGalactic(frame, l, b));
    const el = (Math.asin(at[1]) * 180) / Math.PI;
    const az = (Math.atan2(at[0], -at[2]) * 180) / Math.PI;
    if (Math.abs(az) > p.width || el < low || el > high) continue;
    const aside = smooth(8, 26, offAxis(at));
    if (random() > d.behindBoard + (1 - d.behindBoard) * aside) continue;
    positions.set(addScaled3([0, 0, 0], at, d.distance * (0.96 + 0.08 * random())), n * 3);
    // A few grains are stars almost seen one by one.
    const grain = random();
    sizes[n] = d.size * (0.75 + 0.6 * random() + (grain > 0.97 ? 0.9 : 0));
    extra[n * 4] = Math.min(1, galaxy.bulge(l) * (0.55 + 0.6 * random()) + 0.25 * random());
    extra[n * 4 + 1] = aside;
    extra[n * 4 + 2] = 0.55 + 0.7 * thick + (grain > 0.97 ? 0.8 : 0);
    n++;
  }
  return { positions: positions.subarray(0, n * 3), sizes: sizes.subarray(0, n), extra: extra.subarray(0, n * 4) };
}

/** The field of stars and the Milky Way: starlight at night, gold on paper by day, one slow drift. */
export const starAtlasField: ComponentFactory<Params> = {
  type: 'starAtlasField',
  version: 1,
  description: 'Random stars with the counts and colours of the real sky, and the Milky Way as drifting dust with dark lanes; gilded as the run goes on.',
  schema: fieldSchema,
  create(ctx, p) {
    const sky = skyOf(ctx);
    const time = frameUniforms.time;
    const tones = tonesOf(p.gold);
    const u = { twinkle: floatUniform(p.stars.twinkle), shimmer: floatUniform(0), front: floatUniform(1), stir: floatUniform(1), ring: floatUniform(1) };
    const count = (n: number): number => scaledCount(n, ctx.quality.detail, ctx.quality.particles);
    const far = { color: '#000000', density: 1e-4 };

    const field = starField(p, count(p.stars.count));
    const stars = dotCloud({
      name: 'starAtlasStars:particles',
      positions: field.positions,
      sizes: field.sizes,
      colors: field.colors,
      seed: p.seed,
      bloom: 0.3,
      dimAtFloor: false,
      haze: far,
      renderOrder: -10,
      light: (dot, at) => {
        const own = cast<F>(dot.color.x.max(dot.color.y).max(dot.color.z));
        // Air makes each star shiver in its own time, the low ones more.
        const beat = sin(time.mul(hash(dot.seed, 1).mul(2.6).add(1.3)).add(dot.seed.mul(97))).mul(sin(time.mul(hash(dot.seed, 2).mul(1.9).add(0.7)).add(dot.seed.mul(41))));
        const low = smoothstep(260, 0, dot.home.y).mul(0.8).add(0.6);
        const alive = beat.mul(u.twinkle).mul(low).add(1);
        // Now and then one leaf of gold among them catches the light.
        const turn = smoothstep(0.965, 1, sin(time.mul(hash(dot.seed, 3).mul(0.5).add(0.22)).add(dot.seed.mul(311)))).mul(sky.gild.mul(0.9).add(u.shimmer));
        const front = gleam(overhead(at)).mul(u.front);
        const ring = sky.ringing(at).mul(u.ring);
        const gold = gilt(cast<F>(own.mul(p.stars.day).mul(alive).mul(turn.mul(2).add(1))), tones);
        const lit = mix(dot.color.mul(alive), gold, gildedAt(sky.gild, cast<F>(hash(dot.seed, 8).mul(0.75))));
        return cast<V3>(lit.add(gilt(cast<F>(front.mul(0.85).mul(onGold(sky.gild, 1.6)).add(ring)), tones).mul(own.mul(0.8).add(0.22).min(1.2))));
      },
      scale: (_, at) => cast<F>(gleam(overhead(at)).mul(u.front).mul(0.5).add(sky.ringing(at).mul(u.ring).mul(0.5)).add(1)),
    });

    const grains = count(p.dust.count);
    const laid = galaxyDust({ ...p, dust: { ...p.dust, size: p.dust.size * fullness(p.dust.count, grains) } }, grains);
    const cool = light(p.dust.cool);
    const warm = light(p.dust.warm);
    const dust = dotCloud({
      name: 'starAtlasDust:particles',
      positions: laid.positions,
      sizes: laid.sizes,
      extra: laid.extra,
      seed: p.seed + 1,
      bloom: 0.1,
      minPixels: 1.2,
      haze: far,
      renderOrder: -12,
      position: (dot) => {
        const flow = currents(cast<V3>(dot.home.div(p.dust.eddy)), cast<F>(time.mul(0.16)));
        const front = clearFrontMotion(overhead(dot.home)).mul(u.stir).mul(12);
        // The front lifts the dust outward from the board as it passes, and lets it fall back.
        return cast<V3>(dot.home.add(flow.mul(p.dust.drift)).add(dot.home.mul(vec3(1, 1, 0)).normalize().mul(front)));
      },
      light: (dot, at) => {
        const grain = dot.extra.z.mul(p.dust.light);
        // Slow clouds of light pass along the band; single grains glint.
        const pass = sin(at.x.mul(0.011).sub(at.y.mul(0.007)).add(time.mul(0.13))).mul(0.18).add(1);
        const glint = step(0.93, dot.seed).mul(smoothstep(0.93, 1, sin(time.mul(hash(dot.seed, 5).mul(0.7).add(0.3)).add(dot.seed.mul(733))))).mul(u.shimmer.mul(2).add(0.9));
        const night = mix(cool, warm, dot.extra.x).mul(grain).mul(glint.mul(1.6).add(1)).mul(pass);
        const day = gilt(cast<F>(grain.mul(p.dust.day).mul(glint.mul(3).add(1)).mul(pass)), tones);
        const front = gleam(overhead(at)).mul(u.front).mul(0.75).add(sky.ringing(at).mul(u.ring).mul(0.8));
        const kept = mix(1, step(fract(dot.seed.mul(29.3)), p.dust.dayShare), sky.gild);
        return cast<V3>(mix(night, day, gildedAt(sky.gild, cast<F>(hash(dot.seed, 8).mul(0.75)))).mul(kept).add(gilt(cast<F>(front.mul(fract(dot.seed.mul(17)).mul(0.6).add(0.4)).mul(onGold(sky.gild, 1.5))), tones).mul(onGold(sky.gild, 1.8)).mul(0.5)));
      },
    });

    const group: Group = sky.mount(stars.object, dust.object);
    group.name = 'starAtlasField';
    const clouds: DotCloud[] = [stars, dust];
    return {
      object: group,
      reactive: { stars: stars.reactive.brightness, dust: dust.reactive.brightness, twinkle: u.twinkle, shimmer: u.shimmer, front: u.front, stir: u.stir },
      update(f) {
        sky.step(f);
      },
      setPresence(v) {
        for (const c of clouds) c.setPresence(v);
      },
      dispose() {
        sky.unmount(group);
        for (const c of clouds) c.dispose();
      },
    };
  },
};
