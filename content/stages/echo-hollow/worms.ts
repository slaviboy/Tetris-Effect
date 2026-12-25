import { Color } from 'three/webgpu';
import { cos, dot, float, length, mix, normalize, sin, step, vec3 } from 'three/tsl';
import { clearFront, currents, dotCloud, floatUniform, scaledCount, z, type ComponentFactory, type EnvironmentContext } from '@prismfall/sdk';
import { settle } from './colony';
import { EYE } from './field';
import { acrossOf } from './scan';
import { cast, echoLight, hollow, inSlices, lit, other, pixelsAt, release, unmirror, water, type F, type V3 } from './shared';

const zHex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const schema = z.object({
  /** Lights on the roof at High detail; their threads and reflections are about five times as many points. */
  count: z.number().int().min(0).max(20_000).default(2700),
  /** The part of the picture they are looked for in, as tangents from the eye. */
  picture: z.object({ side: z.number().min(0.3).max(2), down: z.number().min(0.1).max(1.5), up: z.number().min(0.1).max(1.5) }).default({ side: 0.97, down: 0.43, up: 0.39 }),
  /** Share of the nearer lights that hang threads, the longest thread and the space between its drops (world units). */
  threads: z.number().min(0).max(1).default(0.42),
  thread: z.number().min(0).max(20).default(4.2),
  bead: z.number().min(0.05).max(3).default(0.3),
  /** The two ends of their colour. */
  green: zHex.default('#4dffd0'),
  blue: zHex.default('#4db4ff'),
  glow: z.number().min(0).max(6).default(1.7),
  /** How much of its size a light keeps, for all of them at once. */
  size: z.number().min(0.2).max(4).default(1),
  /** Slow waves of light that wander through the colonies: how deep, how long (world units), how many seconds each takes. */
  wave: z.number().min(0).max(1).default(0.42),
  waveLength: z.number().min(2).max(400).default(46),
  waveSeconds: z.number().min(1).max(200).default(10),
  /** What an echo, and the world's clear front, add as they pass: disturbed larvae burn brighter. */
  roused: z.number().min(0).max(5).default(0.75),
  front: z.number().min(0).max(5).default(0.9),
  /** How far the end of a long thread swings (world units). */
  sway: z.number().min(0).max(5).default(0.5),
  /** Light of those behind the board. */
  calmLight: z.number().min(0).max(1).default(0.3),
  seed: z.number().int().default(5),
});
type Params = z.infer<typeof schema>;

/** Light of what is seen `across` (a tangent, to either side): `least` behind the board, all of it beside it. */
export function besideBoard(across: number, least: number): number {
  const t = Math.max(0, Math.min(1, (Math.abs(across) - 0.19) / 0.15));
  return least + (1 - least) * t * t * (3 - 2 * t);
}

/**
 * Glow-worms on the roof: cold steady lights in colonies, silk threads strung with drops under the
 * nearer ones, and their images in the lake. They settle through the run (colony.ts), so that the
 * roof the player began under in the dark is a sky by the end of it.
 */
export const echoGlowworms: ComponentFactory<Params> = {
  type: 'echoGlowworms',
  version: 1,
  description: 'Glow-worm colonies that settle the roof through a run: cold lights, threads of drops, their images in the lake.',
  schema,
  async create(ctx: EnvironmentContext, p) {
    const h = await hollow(ctx);
    const all = await inSlices(settle(h.cave, h.colonies, { count: scaledCount(p.count, ctx.quality.detail, ctx.quality.particles), seed: p.seed, side: p.picture.side, up: p.picture.up, down: p.picture.down, threads: p.threads, thread: p.thread, bead: p.bead }));
    const n = all.count;
    const sizes = new Float32Array(n);
    const extra = new Float32Array(n * 4);
    const extraB = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      sizes[i] = pixelsAt(all.pixels[i]! * p.size, all.far[i]!);
      extra.set([all.light[i]!, all.birth[i]!, all.hue[i]!, all.hang[i]!], i * 4);
      extraB.set([all.mirror[i]!, besideBoard(acrossOf(all.place[i * 3]!, all.place[i * 3 + 2]!), p.calmLight), 0, 0], i * 4);
    }
    const time = cast<F>(ctx.uniforms.time);
    const eye = vec3(EYE.x, EYE.y, EYE.z);
    const u = { glow: floatUniform(1), wave: floatUniform(p.wave), sway: floatUniform(p.sway), twinkle: floatUniform(0.14) };
    const green = new Color(p.green);
    const blue = new Color(p.blue);
    const cloud = dotCloud({
      positions: all.place,
      sizes,
      extra,
      extraB,
      seed: p.seed,
      bloom: 0.34,
      name: 'echo-glowworms:particles',
      // A faint light far away is still a light, as a star is.
      dimAtFloor: false,
      minPixels: 1.05,
      position: (d) => {
        // Threads swing together with their neighbours, the end most.
        const reach = d.extra.w.mul(1 / Math.max(0.1, p.thread));
        const air = currents(cast<V3>(vec3(d.home.x, 0, d.home.z).div(13)), cast<F>(time.mul(0.8)));
        const swing = vec3(air.x, 0, air.z).mul(reach.mul(reach).mul(u.sway)).mul(h.u.calmMotion);
        // On solid rock they sit a little proud of it, or it would hide half of them.
        const proud = h.solid ? normalize(eye.sub(d.home)).mul(length(eye.sub(d.home)).mul(0.012)) : vec3(0, 0, 0);
        return cast<V3>(d.home.add(swing).add(water(h, d.home, time).mul(d.extraB.x)).add(proud));
      },
      light: (d) => {
        const real = unmirror(d.home, h.options.lake);
        const k = (Math.PI * 2) / p.waveLength;
        const roll = sin(dot(real, vec3(k * 0.82, k * 0.2, k * 0.55)).sub(time.mul((Math.PI * 2) / p.waveSeconds)).add(cos(real.x.mul(k * 0.37)).mul(1.4)));
        const own = sin(time.mul(other(d.seed, 17.3).mul(0.6).add(0.25)).add(d.seed.mul(60)));
        const steady = roll.mul(u.wave).add(own.mul(u.twinkle)).add(1);
        const { crest } = echoLight(h, real);
        const roused = crest.min(1.3).mul(p.roused).add(clearFront(real).mul(p.front)).add(1);
        // Drops on the silk catch their light a moment at a time.
        const drop = step(0.01, d.extra.w);
        const caught = mix(float(1), sin(time.mul(other(d.seed, 41.9).mul(1.1).add(0.5)).add(d.seed.mul(90))).mul(0.35).add(0.75), drop);
        const color = mix(vec3(green.r, green.g, green.b), vec3(blue.r, blue.g, blue.b), d.extra.z);
        return cast<V3>(color.mul(d.extra.x).mul(lit(h, cast<F>(d.extra.y))).mul(steady.max(0.1)).mul(roused).mul(caught).mul(u.glow).mul(p.glow).mul(d.extraB.y));
      },
      scale: (d) => cast<F>(step(1e-3, lit(h, cast<F>(d.extra.y)))),
    });
    return {
      object: cloud.object,
      reactive: { ...cloud.reactive, glow: u.glow, wave: u.wave, sway: u.sway, twinkle: u.twinkle },
      update(frame) {
        h.tick(frame);
      },
      setPresence: cloud.setPresence,
      dispose() {
        cloud.dispose();
        release(ctx, h);
      },
    };
  },
};
