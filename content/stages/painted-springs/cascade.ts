import { clamp, float, fract, max, mix, sin, step, vec3 } from 'three/tsl';
import { clearFront, dotCloud, environmentUniforms, floatUniform, scaledCount, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { bearing, DEG, EYE, lerp, streamAngle, type Basin } from './basin';
import { calmNode, down, f, heatNode, rampNode, truthNode, up, v3 } from './nodes';
import { joinSprings, leaveSprings } from './shared';

/**
 * Water running down the travertine steps, as dots: each crosses one step towards its lip, quickens,
 * slides over and falls to the next. They keep to the rivulets that stain the stone, one below the
 * other down the whole hill, and the water is cooler with every fall, so by night the hill is a
 * staircase of temperatures, white-gold at the summit and violet at its foot.
 */
const schema = z.object({
  /** Dots at High. */
  count: z.number().int().min(0).max(60_000).default(14_000),
  /** Share of them that keep to the rivulets; the rest run over the lips anywhere. */
  gathered: z.number().min(0).max(1).default(0.76),
  /** Apparent diameter in pixels of a 1080-line picture, smallest and largest. */
  pixels: z.tuple([z.number().positive(), z.number().positive()]).default([1.4, 2.9]),
  /** Seconds from one end of a step to the foot of its fall, quickest and slowest. */
  seconds: z.tuple([z.number().positive(), z.number().positive()]).default([2.6, 5.2]),
  /** Share of that time spent on the level. */
  level: z.number().min(0.1).max(0.9).default(0.62),
  heatLight: z.number().min(0).default(0.8),
  dayLight: z.number().min(0).default(0.62),
});
type Params = z.infer<typeof schema>;

export interface Spill {
  readonly count: number;
  /** The place on the lip. */
  readonly positions: Float32Array;
  readonly sizes: Float32Array;
  /** Outward direction (x, z), length of the way to the lip, height of the fall. */
  readonly extra: Float32Array;
  /** Run of the fall, temperature, phase, rate. */
  readonly extraB: Float32Array;
}

/** Finds each dot its place on a lip. */
export function seedSpill(basin: Pick<Basin, 'mound'>, p: Pick<Params, 'gathered' | 'pixels' | 'seconds'>, count: number): Spill {
  const { mound } = basin;
  const rand = seeded(907);
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - rand() * 0.9999)) * Math.cos(Math.PI * 2 * rand());
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const extra = new Float32Array(count * 4);
  const extraB = new Float32Array(count * 4);
  const steps = mound.steps.length;
  // Longer lips carry more water; the last falls lie below the picture and need less.
  const weights = mound.steps.map(([, r], k) => Math.sqrt(r) * (k >= steps - 3 ? 0.35 : 1));
  const total = weights.reduce((a, b) => a + b, 0);
  let i = 0;
  let tries = 0;
  while (i < count && tries < count * 12) {
    tries++;
    let pick = rand() * total;
    let k = 0;
    while (k < steps - 1 && pick > (weights[k] as number)) pick -= weights[k++] as number;
    let angle: number;
    if (rand() < p.gathered) {
      const r = mound.rivulets[Math.floor(rand() * mound.rivulets.length)] as (typeof mound.rivulets)[number];
      if (rand() > r.strength) continue;
      // Where the stream crosses this lip (its distance hardly changes over the width of a bend).
      angle = streamAngle(r, mound.lip(k, r.angle)) + gauss() * r.width * 0.5;
    } else angle = (rand() - 0.5) * 230 * DEG;
    const edge = mound.lip(k, angle);
    const at = mound.world(edge, angle);
    const { azimuth, depth } = bearing(at.x, at.z);
    // Only what the picture (or a headset turned a little) can see.
    if (azimuth > 56 || azimuth < 8 || depth < 24) continue;
    const out = mound.world(edge + 1, angle);
    const length = Math.hypot(out.x - at.x, out.z - at.z) || 1;
    const foot = k === 0 ? 2 : mound.lip(k - 1, angle) + mound.riser;
    const y = (mound.steps[k] as readonly [number, number])[0];
    const below = mound.steps[k + 1]?.[0] ?? mound.foot;
    positions.set([at.x, y + mound.lipHeight + 0.06, at.z], i * 3);
    sizes[i] = (Math.hypot(at.x - EYE.x, y - EYE.y, at.z - EYE.z) / 1410) * lerp(p.pixels[0], p.pixels[1], rand() ** 2.2);
    extra.set([(out.x - at.x) / length, (out.z - at.z) / length, Math.min((edge - foot) * length, 2.5 + rand() * 6), y + mound.lipHeight - below], i * 4);
    extraB.set([mound.riser * length, mound.heat(k) - rand() * 0.05, rand(), 1 / lerp(p.seconds[0], p.seconds[1], rand())], i * 4);
    i++;
  }
  return { count: i, positions: positions.subarray(0, i * 3), sizes: sizes.subarray(0, i), extra: extra.subarray(0, i * 4), extraB: extraB.subarray(0, i * 4) };
}

export const springsCascade: ComponentFactory<Params> = {
  type: 'springsCascade',
  version: 1,
  description: 'Warm water running down travertine steps as dots, from lip to lip, cooler with every fall.',
  schema,
  create(ctx, p) {
    const springs = joinSprings(ctx);
    const { basin, thermal, u } = springs;
    const flow = floatUniform(1);
    const run = floatUniform(11);
    const time = f(ctx.uniforms.time);
    const s = seedSpill(basin, p, scaledCount(p.count, ctx.quality.detail, ctx.quality.particles));
    const cloud = dotCloud({
      positions: s.positions,
      sizes: s.sizes,
      extra: s.extra,
      extraB: s.extraB,
      seed: 31,
      bloom: 0.16,
      minPixels: 1.1,
      haze: { color: '#000000', density: springs.params.hazeDensity },
      renderOrder: -5,
      name: 'springs-cascade:particles',
      position: (d) => {
        const a = fract(run.mul(d.extraB.w).add(d.extraB.z));
        const on = clamp(a.div(p.level), 0, 1);
        const b = clamp(a.sub(p.level).div(1 - p.level), 0, 1);
        const back = on.oneMinus().pow(1.25).mul(d.extra.z);
        // Over the lip it keeps to the outside of the stone, which bulges.
        const reach = b.pow(0.6).mul(d.extraB.x).add(b.mul(0.3)).sub(back);
        const fall = b.mul(0.3).add(b.mul(b).mul(0.7)).mul(d.extra.w);
        // The lip stands a little above the water behind it.
        const rim = up(0.4, 1.3, f(back)).mul(0.2);
        return v3(d.home.add(vec3(d.extra.x.mul(reach), fall.add(rim).negate(), d.extra.y.mul(reach))));
      },
      light: (d, at) => {
        const a = f(fract(run.mul(d.extraB.w).add(d.extraB.z)));
        const falling = step(p.level, a);
        const shown = up(0, 0.14, a).mul(down(0.94, 1, a));
        const t = f(d.extraB.y);
        const glint = max(sin(time.mul(d.seed.mul(2).add(1)).add(d.seed.mul(177))), 0).pow(12);
        const night = heatNode(thermal.heat, t).mul(p.heatLight).mul(falling.mul(0.55).add(0.7));
        const day = mix(rampNode(thermal.rings, t), vec3(0.88, 0.96, 1), falling.mul(0.45).add(0.4)).mul(p.dayLight).mul(falling.mul(0.7).add(0.5)).add(glint.mul(0.35));
        const more = clearFront(at).mul(1.6).add(environmentUniforms.music.detail.mul(0.35)).add(0.85);
        return v3(mix(night, day, truthNode(thermal.reveal, t, f(u.day))).mul(shown).mul(more).mul(mix(0.15, 1, calmNode(at))));
      },
      scale: (d) => f(step(p.level, f(fract(run.mul(d.extraB.w).add(d.extraB.z)))).mul(0.25).add(float(0.95))),
    });
    return {
      object: cloud.object,
      reactive: { ...cloud.reactive, flow },
      update(frame) {
        springs.tick(frame);
        run.value += Math.min(0.1, Math.max(0, frame.dt)) * flow.value * (ctx.quality.reducedMotion ? 0.4 : 1);
      },
      setPresence: cloud.setPresence,
      dispose() {
        cloud.dispose();
        leaveSprings(ctx);
      },
    };
  },
};
