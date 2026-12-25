import { Group } from 'three/webgpu';
import { float, mix, vec3 } from 'three/tsl';
import { asShown, floatUniform, landCover, landLit, linear, reliefDome, z, type ComponentFactory } from '@prismfall/sdk';
import { EYE, f, gapAt, inAir, moonDir, opened, releaseValley, sideOf, sunDir, tick, underClouds, v3, valleyOf, type V3 } from './air';

const schema = z.object({
  /** Metres above the sea where snow stays and where the forest ends. */
  snowline: z.number().default(3060),
  woodline: z.number().default(2880),
  /** Share of its light the range keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.62),
});
type Params = z.infer<typeof schema>;

const paint = (hex: string): V3 => {
  const [r, g, b] = linear(hex);
  return v3(vec3(r!, g!, b!));
};

/**
 * The range: the real eastern front of the Tetons as one sees it over Jenny Lake, computed from the
 * survey's heights (scripts/build-relief.ts). Rock, snow and forest follow from height, slope and
 * hollows; the moon and the sun light it, with the shadows of its own ridges.
 */
export const rangeLayer: ComponentFactory<Params> = {
  type: 'alpineRange',
  version: 1,
  description: 'The mountains over the lake: real land, lit by the moon and by the rising sun.',
  schema,
  async create(ctx, p) {
    const valley = valleyOf(ctx);
    const relief = await valley.relief;
    const c = valley.light.color;
    const brightness = floatUniform(1);
    const group = new Group();
    const dome = reliefDome(
      relief,
      (point, dir) => {
        const cover = landCover(point, {
          rock: paint('#a59b92'),
          rockDark: paint('#5c5655'),
          scree: paint('#9d958a'),
          snow: paint('#f1f5fb'),
          wood: paint('#4a6a34'),
          woodDark: paint('#16261a'),
          meadow: paint('#76803c'),
          snowline: f(float(p.snowline)),
          snowSoft: 330,
          woodline: f(float(p.woodline)),
          woodSoft: 300,
        });
        const gap = gapAt(valley, dir);
        const open = f(mix(underClouds(valley, point.at), 1, gap).mul(opened(valley, dir)));
        const lit = landLit(
          point,
          cover,
          { toward: sunDir(valley), degrees: f(valley.sunUp), color: v3(c.sun.mul(open)) },
          { toward: moonDir(valley), degrees: f(valley.moonUp), color: v3(c.moon.mul(open)) },
          v3(c.sky.mul(gap.mul(0.5).add(1)).mul(valley.sweep.mul(-0.25).add(1))),
        );
        // The last of the lake, behind the one that is drawn before the range: it mirrors the foot of the slopes.
        const water = v3(c.water.mul(0.5).add(c.low.mul(0.1)));
        const air = inAir(valley, v3(mix(lit, water, point.wet)), point, dir);
        return asShown(v3(air.mul(brightness).mul(mix(float(p.calm), 1, sideOf(dir)))));
      },
      { eye: [EYE.x, EYE.y, EYE.z] },
    );
    group.add(dome.object);
    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        tick(ctx, valley, frame);
      },
      onGameEvent(e) {
        if (e.kind === 'clear' && (e.lines >= 4 || e.perfectClear)) valley.sweepAge = 0;
      },
      setPresence: dome.setPresence,
      dispose() {
        dome.dispose();
        releaseValley(ctx);
      },
    };
  },
};
