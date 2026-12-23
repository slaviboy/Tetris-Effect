import { mix, sin, smoothstep, vec3 } from 'three/tsl';
import { Noise2, clearFrontMotion, dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { EYE, direction, dot3, normalize3, offAxis, smooth, type Vec3 } from './celestial';
import { cast, fullness, gildedAt, gilt, gleam, goldSchema, hash, light, onGold, skyOf, tonesOf, type F, type V3 } from './shared';

const RAD = Math.PI / 180;
const zPair = z.tuple([z.number(), z.number()]);

export const engravingSchema = z.object({
  /** Dots in all (High): with more, the lines are denser along their length, not more of them. */
  count: z.number().int().min(0).max(60000).default(36000),
  /** Lines of the hatching: degrees between two of them as the viewer sees flat ground, at the horizon and at the foot of the picture, and the distances they lie between. */
  spacing: zPair.default([0.3, 0.72]),
  range: zPair.default([28, 430]),
  /** Degrees to either side. */
  width: z.number().positive().default(47),
  /** How far the hand strays from an even line (share of the spacing), and how high the dots stand off the ground (units). */
  stray: z.number().min(0).default(0.7),
  lift: z.number().default(0.12),
  /** Diameter of a dot a hundred units away; nearer and farther ones in proportion, so that the burin's line is as fine everywhere. */
  size: z.number().positive().default(0.165),
  /** Where the light falls from on the slopes: degrees right of the view axis (beyond 90: from behind the viewer). */
  lightFrom: z.number().default(-112),
  /** The outline along every crest: how firmly it is drawn (1: as a fully lit line). */
  outline: z.number().min(0).default(1.15),
  /** Ink of the night (moonlit chalk) and how bright; brightness of the gold by day. */
  chalk: zColor.default('#8fa9d6'),
  night: z.number().min(0).default(3.2),
  day: z.number().min(0).default(1.5),
  /** The gold a beast's light brings out of the lines below it. */
  lamp: z.number().min(0).default(2.4),
  /** In front of the board: this share is left, full again this many degrees off the middle. */
  calm: z.object({ share: z.number().min(0).max(1).default(0.3), degrees: zPair.default([14, 26]) }).prefault({}),
  gold: goldSchema,
  seed: z.number().int().default(71),
});
type Params = z.infer<typeof engravingSchema>;

/** The land as rays from the eye cross it: heights at steps of distance, each step a little longer than the last. */
interface Survey {
  readonly rays: number;
  readonly steps: number;
  /** Each step lies this much farther out than the one before. */
  readonly ratio: number;
  readonly height: Float32Array;
}

function survey(p: Params, ground: (x: number, z: number) => number, rays = 321, steps = 150): Survey {
  const ratio = (p.range[1] / p.range[0]) ** (1 / (steps - 1));
  const height = new Float32Array(rays * steps);
  for (let i = 0; i < rays; i++) {
    const a = (((i / (rays - 1)) * 2 - 1) * p.width * Math.PI) / 180;
    let r = p.range[0];
    for (let k = 0; k < steps; k++) {
      height[i * steps + k] = ground(EYE[0] + Math.sin(a) * r, EYE[2] - Math.cos(a) * r);
      r *= ratio;
    }
  }
  return { rays, steps, ratio, height };
}

/** Height of the surveyed land between its rays and steps. */
function heightAt(l: Survey, ray: number, step: number): number {
  const i = Math.min(l.rays - 2, Math.max(0, Math.floor(ray)));
  const k = Math.min(l.steps - 2, Math.max(0, Math.floor(step)));
  const u = Math.min(1, Math.max(0, ray - i));
  const v = Math.min(1, Math.max(0, step - k));
  const at = (a: number, b: number): number => l.height[(i + a) * l.steps + k + b] as number;
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
}

/** The finest lines lie 1/2^FINEST of the spacing apart. */
const FINEST = 3;
/** How often a line's number can be halved (up to twice the full lines' rank): the higher, the longer the line stays when they crowd. */
function rank(n: number): number {
  let k = 0;
  for (let v = Math.abs(n); k < FINEST * 2 && v % 2 === 0; v /= 2) k++;
  return k;
}

export interface Hatching {
  readonly positions: Float32Array;
  readonly sizes: Float32Array;
  readonly extra: Float32Array;
  readonly normals: Float32Array;
}

/**
 * The hatching: lines of even distance from the viewer, laid over the ground and so bent by every rise
 * (pure; `ground` is the height at a place in the world). An engraver keeps his lines evenly close on
 * the sheet, not on the land: where a slope turned towards us pulls them apart he sets others between
 * them, where the ground runs away flat he leaves every second one out. That, the lines swelling in
 * the light and breaking off in the shade, and a firm outline along every crest give the hills their
 * form. `extra`: how hard the burin was pressed, how much of it is left before the board, a phase
 * along the line, the distance.
 */
export function hatching(p: Params, count: number, ground: (x: number, z: number) => number): Hatching {
  const noise = new Noise2(p.seed);
  const land = survey(p, ground);
  const fine = 2 ** FINEST;
  // Lines are numbered from the farthest inward, by the angle under which flat ground would be seen
  // there: close together in the distance, wider apart at the viewer's feet.
  const flat = EYE[1] - ground(EYE[0], EYE[2] - 60);
  const distances = Array.from({ length: land.steps }, (_, k) => p.range[0] * land.ratio ** k);
  const under = distances.map((r) => Math.atan(flat / r) / RAD);
  /** Degrees between two full lines on flat ground, at each step and up to the next. */
  const apart = under.map((a, k) => p.spacing[0] + (p.spacing[1] - p.spacing[0]) * smooth(0, 13, (a + (under[k + 1] ?? a)) / 2));
  const numbers = new Array<number>(land.steps).fill(0);
  for (let k = land.steps - 2; k >= 0; k--) numbers[k] = (numbers[k + 1] as number) + (((under[k] as number) - (under[k + 1] as number)) / (apart[k] as number)) * fine;
  const rayStep = (2 * p.width * RAD) / (land.rays - 1);
  const to = direction(p.lightFrom, 29);

  /** Up one column of the picture, from its foot to the horizon: every place in view where a line crosses it, and every outline. */
  const climb = (azimuth: number, draw: (step: number, line: number, weight: number, outline: boolean) => void): void => {
    const ray = ((azimuth / p.width + 1) / 2) * (land.rays - 1);
    const up = (k: number): number => Math.atan((heightAt(land, ray, k) - EYE[1]) / (distances[k] as number)) / RAD;
    let top = up(0);
    let below = top;
    /** The last place in view before the ground dropped out of sight. */
    let crest = -1;
    for (let k = 0; k + 1 < land.steps; k++) {
      const above = up(k + 1);
      const from = numbers[k] as number;
      const until = numbers[k + 1] as number;
      if (above > top) {
        // How far apart two lines stand here on the sheet, compared with flat ground.
        const gap = (((above - below) / (from - until)) * fine) / (apart[k] as number);
        for (let n = Math.floor(from); n > until; n--) {
          const t = (from - n) / (from - until);
          if (below + (above - below) * t < top) continue;
          const need = 0.8 * 2 ** (FINEST - rank(n));
          const weight = smooth(need * 0.85, need * 1.3, gap);
          if (weight > 0.05) draw(k + t, n, weight, false);
        }
        top = above;
        crest = -1;
      } else {
        if (crest < 0) crest = k;
        if (crest > 0 && top - above > 0.16) {
          draw(crest, numbers[crest] as number, 1, true);
          crest = 0;
        }
      }
      below = above;
    }
  };

  /** One dot of a line, or null where the burin was lifted. */
  const dot = (random: () => number, azimuth: number, step: number, line: number, weight: number, outline: boolean): { at: Vec3; size: number; extra: readonly [number, number, number, number]; normal: Vec3 } | null => {
    const n = line / fine;
    const stray = outline ? 0 : p.stray * fine * (noise.fbm(azimuth * 0.09 + n * 0.35, n * 0.21, 2) * 1.6 + noise.get(azimuth * 0.6, n * 3.1) * 0.25);
    const k0 = Math.min(land.steps - 2, Math.floor(step));
    const k = Math.max(0, step + Math.max(-3, Math.min(3, stray / ((numbers[k0] as number) - (numbers[k0 + 1] as number)))));
    const ray = ((azimuth / p.width + 1) / 2) * (land.rays - 1);
    const r = p.range[0] * land.ratio ** k;
    const a = azimuth * RAD;
    // The slope of the ground, outward from the viewer and across.
    const outward = (heightAt(land, ray, k + 1) - heightAt(land, ray, k - 1)) / (r * (land.ratio - 1 / land.ratio));
    const across = (heightAt(land, ray + 1, k) - heightAt(land, ray - 1, k)) / (2 * r * rayStep);
    const normal = normalize3([-(outward * Math.sin(a) + across * Math.cos(a)), 1, outward * Math.cos(a) - across * Math.sin(a)]);
    const lit = Math.max(0, dot3(normal, to));
    // The line swells on the lit slope and breaks off in the shade.
    const hand = 0.82 + 0.75 * noise.fbm(azimuth * 0.3 + n * 17.3, n * 1.3, 3);
    const press = Math.max(0, Math.min(1.25, (outline ? p.outline * (0.35 + 0.65 * lit) : lit * 1.55 - 0.28) * hand)) * weight;
    if (press < 0.1 + 0.16 * random()) return null;
    const x = EYE[0] + Math.sin(a) * r;
    const z = EYE[2] - Math.cos(a) * r;
    const at: Vec3 = [x, heightAt(land, ray, k) + p.lift + r * 0.0009, z];
    const free = p.calm.share + (1 - p.calm.share) * smooth(p.calm.degrees[0], p.calm.degrees[1], offAxis([x - EYE[0], at[1] - EYE[1], z - EYE[2]]));
    const size = p.size * (r / 100) * (0.62 + 0.6 * press) * (0.8 + 0.4 * random());
    return { at, size, extra: [press * (1 - 0.15 * smooth(150, p.range[1], r)), free, azimuth * 0.11 + n * 0.13, r], normal };
  };

  // First a few columns, to see how many dots one takes; then as many columns as the count allows.
  const trial = seeded(p.seed + 1);
  let tried = 0;
  for (let i = 0; i < 40; i++) {
    const azimuth = ((i + 0.5) / 20 - 1) * p.width;
    climb(azimuth, (step, line, weight, outline) => (tried += dot(trial, azimuth, step, line, weight, outline) ? 1 : 0));
  }
  const columns = Math.max(1, Math.round((count * 40) / Math.max(1, tried)));
  const random = seeded(p.seed);
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const extra = new Float32Array(count * 4);
  const normals = new Float32Array(count * 3);
  let made = 0;
  for (let i = 0; i < columns && made < count; i++) {
    const azimuth = ((2 * (i + 0.5)) / columns - 1) * p.width;
    climb(azimuth, (step, line, weight, outline) => {
      // Not all on the column itself: the dots of a line are no soldiers.
      const own = Math.max(-p.width, Math.min(p.width, azimuth + ((random() - 0.5) * 1.8 * p.width) / columns));
      const d = made < count ? dot(random, own, step, line, weight, outline) : null;
      if (!d) return;
      positions.set(d.at, made * 3);
      normals.set(d.normal, made * 3);
      sizes[made] = d.size;
      extra.set(d.extra, made * 4);
      made++;
    });
  }
  return { positions: positions.subarray(0, made * 3), sizes: sizes.subarray(0, made), extra: extra.subarray(0, made * 4), normals: normals.subarray(0, made * 3) };
}

/** The land as an engraver gives it: hatching that follows every rise, chalk by night and gold by day, with the wind in it. */
export const starAtlasEngraving: ComponentFactory<Params> = {
  type: 'starAtlasEngraving',
  version: 1,
  description: 'Engraved hatching over the ground (after a `terrain`): rows of dots bent by the hills, swelling on the lit slopes; the wind and every clear run through them.',
  schema: engravingSchema,
  create(ctx, p) {
    const sky = skyOf(ctx);
    const count = scaledCount(p.count, ctx.quality.detail, ctx.quality.particles);
    const laid = hatching({ ...p, size: p.size * fullness(p.count, count) }, count, (x, zz) => ctx.ground.height(x, zz));
    const tones = tonesOf(p.gold);
    const chalk = light(p.chalk, p.night);
    const u = { glow: floatUniform(1), wind: floatUniform(1), front: floatUniform(1), shimmer: floatUniform(0) };
    const time = frameUniforms.time;
    const cloud = dotCloud({
      name: 'starAtlasEngraving:particles',
      positions: laid.positions,
      sizes: laid.sizes,
      extra: laid.extra,
      seed: p.seed,
      bloom: 0.15,
      minPixels: 1.25,
      haze: { color: '#000000', density: 0.0011 },
      renderOrder: 2,
      position: (dot) => {
        const front = clearFrontMotion(dot.home);
        // The line of a passing front is lifted off the plate and laid down again.
        return cast<V3>(dot.home.add(vec3(0, front.mul(dot.extra.w.mul(0.006).add(0.35)), 0)));
      },
      light: (dot, at) => {
        const press = dot.extra.x;
        // Wind over grass: broad bands of light that wander across the lines, and finer ones in them.
        const broad = sin(dot.extra.z.mul(1.7).sub(time.mul(0.31)).add(sin(dot.extra.w.mul(0.031).add(time.mul(0.12))).mul(1.4)));
        const fine = sin(dot.extra.z.mul(7.3).add(dot.extra.w.mul(0.09)).sub(time.mul(0.83)));
        const wind = broad.mul(0.5).add(0.5).pow(2).mul(0.85).add(fine.mul(0.14)).mul(u.wind).add(0.42);
        const flash = smoothstep(0.95, 1, sin(time.mul(hash(dot.seed, 1).mul(0.9).add(0.4)).add(dot.seed.mul(431)))).mul(u.shimmer.mul(1.6).add(0.8));
        const front = gleam(at).mul(u.front);
        // The day comes over the land from the horizon.
        const nearer = smoothstep(Math.log(p.range[1]), Math.log(p.range[0]), dot.extra.w.log());
        const gild = gildedAt(sky.gild, cast<F>(nearer.mul(0.5).add(hash(dot.seed, 8).mul(0.25))));
        const night = chalk.mul(press).mul(wind.mul(0.8).add(0.3)).mul(flash.mul(1.2).add(1));
        const day = gilt(cast<F>(press.mul(p.day).mul(wind.add(0.15)).mul(flash.mul(2.4).add(1))), tones);
        const lit = gilt(cast<F>(front.mul(press.mul(1.1).add(0.12)).mul(onGold(gild, 1.7))), tones);
        // Under a beast the lines are gold at any hour, the wind still in them.
        const near = sky.lamplight(at);
        const lamp = gilt(cast<F>(near.mul(p.lamp).mul(press.mul(1.1).add(0.12)).mul(wind.mul(0.35).add(0.75)).mul(flash.mul(1.5).add(1))), tones);
        // Gold on chalk blue would be white: where the gold comes, the chalk goes.
        const taken = near.mul(1.7).add(front.mul(1.1)).min(1).mul(0.88).oneMinus();
        return cast<V3>(mix(night, day, gild).mul(u.glow).mul(mix(taken, 1, gild.mul(0.6))).add(lit).add(lamp).mul(dot.extra.y));
      },
      scale: (_, at) => cast<F>(gleam(at).mul(u.front).mul(0.45).add(1)),
    });
    return {
      object: cloud.object,
      reactive: { glow: u.glow, wind: u.wind, front: u.front, shimmer: u.shimmer },
      update(f) {
        sky.step(f);
      },
      setPresence: (v) => cloud.setPresence(v),
      dispose: () => cloud.dispose(),
    };
  },
};
