import { bakedNoise, clearFrontMotion, floatUniform, stillLake, z, type ComponentFactory } from '@prismfall/sdk';
import { exp, float, mix, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { DEPTHS, depthPicture } from './depths';
import { EYE, FACTS, LAKE, f, gapAt, inAir, releaseValley, sideOf, tick, v3, valleyOf } from './air';

const schema = z.object({
  /** How the water is stirred when nothing happens (the slope of its ripples). */
  stirred: z.number().min(0).max(0.1).default(0.009),
  resolution: z.number().min(0.2).max(1).default(0.62),
  /** Share of its light the lake keeps under the board. */
  calm: z.number().min(0).max(1).default(0.66),
});
type Params = z.infer<typeof schema>;

/** Where a landing touches the lake: under the board, this far before it (world z), and how far over a column reaches. */
const TOUCH = { z: -26, wide: 3.4 } as const;

/** Jenny Lake: glass in the night, with the range in it a second time. A landing sends a ring over it, a clear a breeze. */
export const lakeLayer: ComponentFactory<Params> = {
  type: 'alpineLake',
  version: 1,
  description: 'The lake before the mountains, still enough to mirror them; every landing sends a ring over it.',
  schema,
  create(ctx, p) {
    const valley = valleyOf(ctx);
    const c = valley.light.color;
    const stirred = floatUniform(p.stirred);
    const brightness = floatUniform(1);
    const depths = depthPicture();
    const lake = stillLake(ctx, {
      y: LAKE,
      radius: 2100,
      resolution: p.resolution,
      stirred: (at) => {
        // A breeze goes over it in patches; between them it lies like glass.
        const patch = smoothstep(-0.1, 0.5, bakedNoise(v3(vec3(at.x.div(190), valley.time.mul(0.02), at.z.div(75)))));
        return f(stirred.mul(patch.mul(2.4).add(0.35)).add(clearFrontMotion(at).mul(0.028)));
      },
      // Near the shores it is shallow and clear: the stones go on under it, greener the deeper they lie.
      clear: (at) => {
        const spot = vec2(at.x.sub(DEPTHS.x).div(DEPTHS.wide), at.z.sub(DEPTHS.z).div(DEPTHS.deep));
        const deep = f(texture(depths, spot).level(float(0)).x.negate().max(0));
        return f(exp(deep.mul(-1.15)).mul(smoothstep(4, 2, deep)));
      },
      below: () => v3(c.water),
      over: (color, q) => {
        const point = { seen: f(float(1)), far: q.far, high: f(float(FACTS.water!)), at: v3(q.at.sub(vec3(EYE.x, EYE.y, EYE.z))) };
        const air = inAir(valley, color, point, q.dir);
        const lit = v3(air.mul(gapAt(valley, q.dir).mul(0.12).add(1)));
        return v3(lit.mul(brightness).mul(mix(float(p.calm), 1, sideOf(q.dir))));
      },
    });
    return {
      object: lake.object,
      reactive: { stirred, brightness },
      update(frame) {
        tick(ctx, valley, frame);
        lake.update(Math.min(frame.dt, 0.1));
      },
      onGameEvent(e) {
        if (e.kind === 'lock' || e.kind === 'hardDrop') {
          const column = e.column ?? 4.5;
          if (e.kind === 'hardDrop' || !valley.reduced) lake.rings.send((column - 4.5) * TOUCH.wide, TOUCH.z, e.kind === 'hardDrop' ? 1 : 0.55);
        }
      },
      setPresence: lake.setPresence,
      dispose() {
        lake.dispose();
        depths.dispose();
        releaseValley(ctx);
      },
    };
  },
};

