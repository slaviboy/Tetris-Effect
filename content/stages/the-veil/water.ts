import { bakedNoise, clearFrontMotion, floatUniform, stillLake, z, type ComponentFactory } from '@prismfall/sdk';
import { float, length, mix, smoothstep, vec3 } from 'three/tsl';
import { dawned, f, inMist, metres, releaseWood, seenAt, sideOf, tick, v2, v3, wakeSlope, woodOf } from './air';
import { EYE, SCALE, WATER } from './place';

const schema = z.object({
  /** How the water is stirred when nothing happens (the slope of its ripples). */
  stirred: z.number().min(0).max(0.1).default(0.004),
  resolution: z.number().min(0.2).max(1).default(0.66),
  /** Share of its light the water keeps under the board. */
  calm: z.number().min(0).max(1).default(0.55),
});
type Params = z.infer<typeof schema>;

/** Where a landing touches the water: under the board, so many metres ahead, and how many metres over a column reaches. */
export const TOUCH = { ahead: 9.4, wide: 0.72 } as const;

/** The water in the wood: black glass that has every tree a second time. A landing sends a ring over it, and so does every step of the giant. */
export const waterLayer: ComponentFactory<Params> = {
  type: 'veilWater',
  version: 1,
  description: 'The still black water of the drowned wood, with the rings of landings and of the giant’s steps.',
  schema,
  create(ctx, p) {
    const g = woodOf(ctx);
    const c = g.light.color;
    const stirred = floatUniform(p.stirred);
    const brightness = floatUniform(1);
    const sparkle = floatUniform(0);
    const lake = stillLake(ctx, {
      y: WATER,
      radius: 480 * SCALE,
      middle: [0, EYE.z],
      resolution: p.resolution,
      lift: 2.4,
      stirred: (at) => {
        // A breath of air goes over it in patches; between them it lies like glass.
        const m = metres(at);
        const patch = smoothstep(0, 0.55, bakedNoise(v3(vec3(m.x.sub(g.time.mul(0.3)).div(15), g.time.mul(0.03), m.z.div(6)))));
        return f(stirred.mul(patch.mul(2.4).add(0.35)).add(clearFrontMotion(at).mul(0.018)));
      },
      lean: (at) => v2(wakeSlope(g, at).mul(0.05)),
      below: () => v3(c.water),
      over: (color, q) => {
        const seen = seenAt(q.at);
        // Rings and ripples catch the light on their slopes.
        const glint = f(length(q.slope).mul(sparkle.mul(3).add(1.4)));
        const wet = v3(color.mul(glint.add(1)).add(c.halo.mul(glint.mul(mix(float(0.1), 0.2, dawned(g))))));
        // Little mist lies on the water at one's feet: there one sees how deep it is.
        const air = inMist(g, wet, seen);
        const foot = f(smoothstep(6, 26, seen.far));
        return v3(mix(wet, air, foot.mul(0.75).add(0.25)).mul(brightness).mul(mix(float(p.calm), 1, sideOf(q.dir))));
      },
    });
    return {
      object: lake.object,
      reactive: { stirred, brightness, sparkle },
      update(frame) {
        tick(ctx, g, frame);
        lake.update(Math.min(frame.dt, 0.1));
      },
      onGameEvent(e) {
        if (e.kind !== 'lock' && e.kind !== 'hardDrop') return;
        const x = ((e.column ?? 4.5) - 4.5) * TOUCH.wide * SCALE;
        const strength = (e.kind === 'hardDrop' ? 1 : 0.55) * (g.reduced ? 0.4 : 1);
        for (const rings of [lake.rings, g.rings]) rings.send(EYE.x + x, EYE.z - TOUCH.ahead * SCALE, strength);
        // The lights close by take fright, and flare.
        g.flareAt.value = EYE.x + x * 3.4;
        g.flare.value = Math.min(1, g.flare.value + strength * 0.7);
      },
      setPresence: lake.setPresence,
      dispose() {
        lake.dispose();
        releaseWood(ctx);
      },
    };
  },
};
