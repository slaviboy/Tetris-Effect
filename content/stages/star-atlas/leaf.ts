import { Vector4 } from 'three/webgpu';
import { exp, float, fract, int, mix, sin, smoothstep, step, uniformArray, vec3 } from 'three/tsl';
import { clearFront, clearFrontMotion, currents, dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { EYE, addScaled3, direction, offAxis, type Vec3 } from './celestial';
import { cast, gilt, goldSchema, hash, skyOf, tonesOf, type F, type V3, type V4 } from './shared';

const zPair = z.tuple([z.number(), z.number()]);

export const leafSchema = z.object({
  /** Flakes of gold leaf in the air on both sides (High), and the share of them there is at night. */
  count: z.number().int().min(0).max(6000).default(900),
  night: z.number().min(0).max(1).default(0.35),
  /** Where they float: degrees off the middle of the picture at least, and to the side at most; units from the eye. */
  calm: z.number().default(21),
  width: z.number().default(47),
  range: zPair.default([15, 95]),
  size: zPair.default([0.05, 0.17]),
  /** Units a second they sink, and how far the air carries them about. */
  fall: z.number().default(0.24),
  drift: z.number().min(0).default(2.4),
  light: z.number().min(0).default(0.9),
  /** Motes shaken off when a piece lands: how many each time, how far they fly (units), seconds they last. */
  motes: z.object({ count: z.number().int().min(0).max(120).default(36), reach: z.number().positive().default(5.5), life: z.number().positive().default(1.9), light: z.number().min(0).default(0.95) }).prefault({}),
  gold: goldSchema,
  seed: z.number().int().default(83),
});
type Params = z.infer<typeof leafSchema>;

/** Landings whose motes can be in the air at once. */
const PUFFS = 5;
/** The column of air a flake sinks through before it starts again at the top (units). */
const COLUMN = 46;

/** Gold leaf adrift in the air near the viewer, and the motes a landing shakes off beside the board. */
export const starAtlasLeaf: ComponentFactory<Params> = {
  type: 'starAtlasLeaf',
  version: 1,
  description: 'Flakes of gold leaf turning in the air to the left and right, few at night and many by day; a landing shakes a few motes off beside the board.',
  schema: leafSchema,
  create(ctx, p) {
    const sky = skyOf(ctx);
    const random = seeded(p.seed);
    const flakes = scaledCount(p.count, ctx.quality.detail, ctx.quality.particles);
    const each = scaledCount(p.motes.count, ctx.quality.detail, ctx.quality.particles);
    const n = flakes + each * PUFFS;
    const home = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const extra = new Float32Array(n * 4);
    for (let i = 0; i < flakes; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      let place: Vec3 = [0, 0, 0];
      const depth = p.range[0] + (p.range[1] - p.range[0]) * random() ** 1.6;
      for (let k = 0; k < 30; k++) {
        const d = direction(side * (p.calm + (p.width - p.calm) * random()), -16 + 36 * random());
        place = addScaled3(EYE, d, depth);
        if (offAxis(d) > p.calm) break;
      }
      home.set(place, i * 3);
      sizes[i] = (p.size[0] + (p.size[1] - p.size[0]) * ((depth - p.range[0]) / (p.range[1] - p.range[0]))) * (0.7 + 0.7 * random());
      // Kind 0: adrift. A flake at the edge of the calm cone must not be carried into it: y, how far it may go.
      extra.set([0, 0.35 + 0.65 * Math.min(1, (offAxis(addScaled3(place, EYE, -1)) - p.calm) / 6), random(), 0], i * 4);
    }
    for (let i = 0; i < each * PUFFS; i++) {
      const o = flakes + i;
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random());
      home.set([Math.cos(a) * r, Math.sin(a) * r, random() - 0.5], o * 3);
      sizes[o] = 0.055 + 0.06 * random();
      extra.set([1, random(), random(), Math.floor(i / Math.max(1, each))], o * 4);
    }
    // Each landing: where its motes start, and when; the side is the sign of x.
    const puffs = Array.from({ length: PUFFS }, () => new Vector4(0, 0, 0, -1000));
    const puffArray = cast<{ element(i: unknown): V4 }>(uniformArray(puffs, 'vec4'));
    let next = 0;
    const tones = tonesOf(p.gold);
    const u = { glow: floatUniform(1), shimmer: floatUniform(0), stir: floatUniform(1), motes: floatUniform(1) };
    const time = frameUniforms.time;
    let age: F = cast<F>(float(0));
    const cloud = dotCloud({
      name: 'starAtlasLeaf:particles',
      positions: home,
      sizes,
      extra,
      seed: p.seed,
      bloom: 0.35,
      minPixels: 1.25,
      maxPixels: 7,
      near: [5, 11],
      renderOrder: 5,
      position: (dot) => {
        // Adrift: sinking slowly round and round through its column of air, carried about by one current.
        const speed = hash(dot.seed, 1).mul(0.6).add(0.7).mul(p.fall);
        const height = fract(dot.extra.z.sub(time.mul(speed).div(COLUMN))).mul(COLUMN).sub(COLUMN / 2 + 1.6);
        const place = vec3(dot.home.x, height, dot.home.z);
        const flow = currents(cast<V3>(place.div(17)), cast<F>(time.mul(0.21))).mul(p.drift).mul(dot.extra.y);
        const front = clearFrontMotion(cast<V3>(place)).mul(u.stir).mul(1.6);
        const adrift = place.add(flow).add(vec3(dot.home.x.sign().mul(front), front.mul(0.6), 0));
        // Shaken off: outward from the side of the board, rising a little and sinking again.
        const puff = puffArray.element(int(dot.extra.w.add(0.5)));
        age = cast<F>(time.sub(puff.w));
        const t = age.max(0);
        const gone = float(1).sub(exp(t.mul(-1.7)));
        const outward = puff.x.sign().mul(dot.extra.y.mul(0.9).add(0.18)).mul(gone).mul(p.motes.reach);
        const flung = puff.xyz.add(dot.home.mul(vec3(0.7, 2.1, 2))).add(vec3(outward, dot.home.y.mul(gone).mul(1.6).add(gone.mul(0.9)).sub(t.mul(t).mul(0.42)), dot.home.z.mul(gone).mul(4)));
        const loose = currents(cast<V3>(flung.div(4)), cast<F>(time.mul(0.6))).mul(t.mul(0.35).min(0.8));
        return cast<V3>(mix(adrift, flung.add(loose), dot.extra.x));
      },
      light: (dot, at) => {
        const turn = sin(time.mul(hash(dot.seed, 2).mul(2.2).add(0.9)).add(dot.seed.mul(523))).abs();
        const flash = turn.pow(12).mul(mix(1.5, 2.3, sky.gild)).mul(u.shimmer.mul(0.8).add(1));
        // The end of the column of air: fading in at the top and out at the bottom.
        const span = smoothstep(-COLUMN / 2 - 1.6, -COLUMN / 2 + 5, at.y).mul(smoothstep(COLUMN / 2 - 1.6, COLUMN / 2 - 9, at.y));
        const adrift = flash.add(0.16).mul(p.light).mul(span).mul(u.glow).add(clearFront(at).mul(0.6));
        const left = float(1).sub(age.div(dot.extra.z.mul(0.5).add(0.5).mul(p.motes.life)));
        const mote = flash.mul(0.6).add(0.45).mul(smoothstep(0, 0.6, left)).mul(p.motes.light).mul(u.motes);
        return gilt(cast<F>(mix(adrift, mote, dot.extra.x)), tones);
      },
      scale: (dot) => {
        const shown = step(dot.seed, mix(p.night, 1, sky.gild));
        const alive = step(0, age).mul(smoothstep(0, 0.07, age)).mul(step(age, p.motes.life));
        return cast<F>(mix(shown, alive, dot.extra.x));
      },
    });
    let clock = 0;
    let stack = 0;
    let last = -10;
    return {
      object: cloud.object,
      reactive: { glow: u.glow, shimmer: u.shimmer, stir: u.stir, motes: u.motes },
      update(f) {
        sky.step(f);
        clock = f.time;
        stack = f.game.stackHeight ?? 0;
      },
      onGameEvent(e) {
        if (e.kind !== 'lock' || clock - last < 0.1 || each === 0) return;
        last = clock;
        const side = (e.column ?? random() * 10) < 5 ? -1 : 1;
        (puffs[next] as Vector4).set(side * (7.6 + random() * 0.8), -9 + 16 * Math.min(1, stack) + random() * 2, 0.4, clock);
        next = (next + 1) % PUFFS;
      },
      setPresence: (v) => cloud.setPresence(v),
      dispose: () => cloud.dispose(),
    };
  },
};
