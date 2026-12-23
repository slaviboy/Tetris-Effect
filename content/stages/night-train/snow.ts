import { exp, float, fract, mix, smoothstep, step, uniform, vec3 } from 'three/tsl';
import { clearFront, clearFrontMotion, currents, dotCloud, environmentUniforms, frameUniforms, scaledCount, seeded, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { PERIOD, VIEW, shares } from './country';
import { follow, lerp, mod } from './maths';
import { as, calm, heightNode, inSight, lineOf, mapReader, node, paint, real, regionNode, releaseLine, seen, tick, wrapOf, type F, type V3 } from './shared';

const schema = z.object({
  /** Flakes in the air at High detail when it snows as hard as it can. */
  flakes: z.number().int().min(0).max(40_000).default(8200),
  /** Dots of the snow that blows low over the ground in long streams. */
  spindrift: z.number().int().min(0).max(20_000).default(3400),
  size: z.number().positive().default(1),
  brightness: z.number().min(0).default(1.1),
  /** Units a second a flake falls, and the wind over the land (a headwind in the mountains): units a second in each region. */
  fall: z.number().positive().default(2.7),
  wind: z.array(z.number()).length(6).default([1.5, 0.6, 3.4, 11, 4, 1.5]),
  /** How far the eddies carry a flake when the train runs slowly, and when it runs fast; and how wide an eddy is. */
  swirl: z.tuple([z.number().min(0), z.number().min(0)]).default([4.2, 1.3]),
  eddy: z.number().positive().default(17),
  /** Seconds of its own motion that a flake is drawn out along. */
  shutter: z.number().min(0).max(0.1).default(0.021),
  /** Spindrift in each region (0..1). */
  drift: z.array(z.number().min(0).max(1)).length(6).default([0.3, 0.14, 0.85, 1, 0.2, 0.22]),
  /** The light of our own windows on the flakes that pass close by. */
  windowColor: zColor.default('#ffbe74'),
  calm: z.number().min(0).max(1).default(0.12),
});
type Params = z.infer<typeof schema>;

/** The nearest a flake comes to the eye: always behind the board's plane, never across the blocks. */
export const NEAREST = VIEW + 5;
const FARTHEST = 178;

/** Half the height of the air a flake falls through at a distance: a little more than the picture shows. */
export const airAbove = (d: number): number => 0.47 * d + 3;

export interface Flakes {
  readonly positions: Float32Array;
  readonly sizes: Float32Array;
  readonly extra: Float32Array;
  readonly count: number;
}

/** Homes of the flakes and of the spindrift: along their own stretch, in height, in depth. */
export function flakeHomes(flakes: number, spindrift: number): Flakes {
  const n = flakes + spindrift;
  const rnd = seeded(733);
  const positions = new Float32Array(n * 3);
  const sizes = new Float32Array(n);
  /** Spindrift or not, 1 / its stretch, half its air's height (or its height over the ground), how fast it falls. */
  const extra = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const low = i >= flakes;
    const d = low ? VIEW + 3 + 130 * Math.pow(rnd(), 1.7) : NEAREST * Math.pow(FARTHEST / NEAREST, Math.pow(rnd(), 0.8));
    positions.set([rnd(), rnd(), d], i * 3);
    const near = Math.exp(-(d - NEAREST) / 40);
    sizes[i] = (d / 1410) * (1.7 + (low ? 1.2 : 3) * near) * lerp(0.7, 1.6, Math.pow(rnd(), 3));
    extra.set([low ? 1 : 0, wrapOf(d, 6), low ? 0.12 + 1.5 * Math.pow(rnd(), 2.6) : airAbove(d), lerp(0.75, 1.3, rnd())], i * 4);
  }
  return { positions, sizes, extra, count: n };
}

/**
 * Snowfall that streams past at the train's own speed and curls into eddies when it slows, and
 * the thin snow that the wind drives over ice and fields in long moving streams.
 */
export const snowLayer: ComponentFactory<Params> = {
  type: 'nightTrainSnow',
  version: 1,
  description: 'Snow over Night Train: falling flakes that stream with the speed and swirl when it drops, and spindrift running low over the ground.',
  schema,
  async create(ctx, p) {
    const line = await lineOf(ctx);
    const { u } = line;
    const q = ctx.quality;
    const homes = flakeHomes(scaledCount(p.flakes, q.detail, q.particles), scaledCount(p.spindrift, q.detail, q.particles));
    const time = as<F>(frameUniforms.time);
    /** The way the wind has blown along the line (0 .. PERIOD), its speed now, and how much of the train's speed there is. */
    const blown = uniform(0);
    const wind = uniform(0);
    const rush = uniform(0.5);
    const warm = paint(p.windowColor);
    const tile = mapReader(line);
    let found = { stream: float(1) as unknown as F };
    const cloud = dotCloud({
      positions: homes.positions,
      sizes: homes.sizes,
      extra: homes.extra,
      seed: 733,
      minPixels: 1.05,
      haze: { color: '#000000', density: 0.0035 },
      bloom: 0.1,
      renderOrder: -5,
      name: 'night-train:snow:particles',
      position: (dt) => {
        const low = as<F>(dt.extra.x);
        const inverse = as<F>(dt.extra.y);
        const d = as<F>(dt.home.z);
        const a = as<F>(d.sub(VIEW));
        // The air moves over the land, and the land past the window. (Spindrift runs at twice the wind: whole numbers keep it seamless.)
        const x = seen(line, as<F>(dt.home.x.sub(blown.mul(inverse).mul(low.add(1)))), inverse);
        const s = as<F>(x.add(u.along));
        const air = as<F>(dt.extra.z);
        const height = fract(dt.home.y.sub(time.mul(p.fall).mul(dt.extra.w).div(air.mul(2)))).sub(0.5).mul(air.mul(2));
        // The eddies stand over the land and stay behind with it.
        const carried = as<V3>(currents(as<V3>(vec3(x.add(u.miles).div(p.eddy), height.div(p.eddy), a.div(p.eddy))), as<F>(time.mul(0.55))).mul(mix(float(p.swirl[0]), float(p.swirl[1]), rush)));
        const region = regionNode(line, x, d);
        const ground = heightNode(line, s, a, region);
        // Streams of spindrift: a slow pattern of the relief's own drifts, running down the wind.
        const pattern = node(tile(real(as<F>(s.sub(blown.mul(2)).mul(2))), real(as<F>(a.mul(7)))).drift);
        found = { stream: as<F>(smoothstep(-0.02, 0.42, pattern)) };
        const w = shares(real(region)).map((r) => node(r));
        const amount = p.drift.reduce<F>((sum, k, i) => as<F>(sum.add(w[i]!.mul(k))), as<F>(float(0)));
        found.stream = as<F>(found.stream.mul(amount));
        const falling = as<V3>(vec3(x, height.add(1), a.negate()).add(carried).add(vec3(0, clearFrontMotion(as<V3>(vec3(x, height, a.negate()))).mul(1.4), 0)));
        const skimming = as<V3>(vec3(x, ground.add(air.mul(found.stream.mul(0.8).add(0.2))).add(carried.y.mul(0.08)), a.negate()));
        const at = as<V3>(mix(falling, skimming, low));
        // Never nearer than its own nearest place: an eddy must not carry a flake over the board.
        return as<V3>(vec3(at.x, at.y, at.z.min(-3)));
      },
      light: (dt, at) => {
        const low = as<F>(dt.extra.x);
        const a = as<F>(at.z.negate());
        const moon = u.color.snow.mul(u.moonlight.mul(0.35).add(0.55));
        const near = exp(a.div(-5)).mul(smoothstep(3, -7, at.y)).mul(float(1).sub(u.hour.mul(0.8)));
        const lit = moon.add(warm.mul(near).mul(0.8));
        // Against the sky they are fainter than the stars; against the land they are the brightest thing there is.
        const aloft = float(1).sub(smoothstep(0, 9, at.y.sub(1).div(a.add(VIEW)).mul(100)).mul(0.5));
        const strength = mix(aloft, found.stream.mul(0.62), low);
        return as<V3>(lit.mul(strength).mul(clearFront(at).mul(0.8).add(1)).mul(environmentUniforms.music.detail.mul(0.35).add(0.85)).mul(calm(at, p.calm)).mul(u.gain));
      },
      // As it snows harder more flakes are in the air, each coming and going gently.
      scale: (dt) => as<F>(mix(smoothstep(dt.seed.sub(0.06), dt.seed.add(0.02), u.snowfall.mul(1.02)), step(0.02, found.stream), dt.extra.x)),
      stretch: (dt) => as<V3>(vec3(u.speed.add(wind.mul(dt.extra.x.add(1))).negate(), float(1).sub(dt.extra.x).mul(-p.fall), 0).mul(p.shutter)),
    });
    cloud.reactive.brightness.value = p.brightness;
    cloud.reactive.size.value = p.size;

    const sight = inSight(line, cloud.object);
    let way = 0;
    let now = 0;
    return {
      object: cloud.object,
      reactive: { ...cloud.reactive },
      update(frame) {
        tick(line, frame);
        sight.look();
        // The wind of the country the train is in, taken up and let go over several seconds; less of it under reduced motion.
        const k = Math.floor(mod(line.journey.story, 6));
        const t = mod(line.journey.story, 6) - k;
        const goal = lerp(p.wind[k]!, p.wind[(k + 1) % 6]!, Math.max(0, t * 2 - 1)) * (q.reducedMotion ? 0.25 : 1) * (0.75 + 0.5 * frame.music.intensity);
        now += (goal - now) * follow(frame.dt, 4);
        way = mod(way + now * frame.dt, PERIOD);
        blown.value = way;
        wind.value = now;
        rush.value += (Math.min(1, line.journey.speed / Math.max(1, line.journey.timetable.fast)) - rush.value) * follow(frame.dt, 2);
      },
      setPresence(v) {
        cloud.setPresence(v);
        sight.setPresence(v);
      },
      dispose() {
        cloud.dispose();
        releaseLine(ctx, line);
      },
    };
  },
};
