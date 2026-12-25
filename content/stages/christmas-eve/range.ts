import { Group } from 'three/webgpu';
import { float, max, mix, normalize, smoothstep, vec3 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, landLit, landNoise, linear, reliefDome, z, type ComponentFactory, type Covered, type ReliefPoint } from '@prismfall/sdk';
import { eveOf, f, inAir, moonDir, moonOut, releaseEve, sideOf, sunDir, tick, v3, type V3 } from './air';
import { EYE, FLOOR_HIGH } from './place';
import { riverAt } from './woods';

const schema = z.object({
  /** Share of its light the range keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.6),
});
type Params = z.infer<typeof schema>;

const paint = (hex: string): V3 => {
  const c = linear(hex);
  return v3(vec3(c.x, c.y, c.z));
};

/** Metres over the floor of the valley where the last trees stand, and over how many metres the wood thins out. */
const WOOD = { line: 215, soft: 130 } as const;

/** Old mountains in deep winter: snow on all that is not a wall, grey layers of rock where the wind has bared the ribs, dark spruces along their feet. */
function winter(p: ReliefPoint): Covered {
  const { at, high } = p;
  const steep = f(p.normal.y.oneMinus());
  const [n1, n2, n3, n4] = [landNoise(p, 520, 1), landNoise(p, 140, 2), landNoise(p, 42, 3), landNoise(p, 14, 4)];
  const rough = f(n1.mul(0.42).add(n2.mul(0.36)).add(n3.mul(0.3)));
  // The rock lies in layers that run across the whole face.
  const layer = f(bakedNoise(v3(vec3(at.x.div(1900), high.div(34).add(n1.mul(1.3)), at.z.div(1900)))).mul(0.6).add(bakedNoise(v3(vec3(at.x.div(700), high.div(12).add(n2), at.z.div(700)))).mul(0.4)));
  const bare = f(smoothstep(0.2, 0.52, steep.add(rough.mul(0.2)).sub(p.hollow.mul(0.42)).add(layer.mul(0.2))));
  const rock = v3(mix(paint('#8a8683'), paint('#4a4a52'), smoothstep(-0.4, 0.5, layer.add(n3.mul(0.5)))));
  let albedo: V3 = v3(mix(paint('#edf2fb').mul(n4.mul(0.05).add(1)), rock.mul(n4.mul(0.35).add(1)), bare.mul(0.86)));
  // Spruces: dark, with white between them and on them.
  const over = f(high.sub(FLOOR_HIGH));
  const wood = f(smoothstep(-0.25, 0.3, float(WOOD.line).sub(over).div(WOOD.soft).add(rough.mul(0.9)).sub(steep.sub(0.3).mul(4).max(0))).mul(0.94));
  const trees = v3(mix(paint('#101a1c'), paint('#5f7486'), smoothstep(-0.05, 0.6, n4.add(n3.mul(0.5)))));
  // The river lies under ice and snow: a white band without a tree.
  const river = f(smoothstep(1.6, -0.4, f(high.sub(riverAt(0)).sub(p.far.mul(0.0035)))).mul(smoothstep(7000, 4500, p.far)));
  albedo = v3(mix(albedo, trees, wood.mul(smoothstep(-0.62, 0, n2.add(n1.mul(0.5)).add(n3.mul(0.22)).add(0.16))).mul(0.9).mul(river.oneMinus())));
  const lean = vec3(n3.mul(0.7).add(n4.mul(0.6)), layer.mul(0.4), landNoise(p, 36, 7).mul(0.7).add(landNoise(p, 12, 8).mul(0.6)));
  return { albedo, normal: v3(normalize(p.normal.add(lean.mul(mix(float(0.13), float(0.44), max(bare, wood.mul(0.5))))))), snow: f(bare.oneMinus().mul(wood.oneMinus())), wood };
}

/** The Gates of the Arctic: the real mountains on both sides of the river, computed from the survey's heights (scripts/build-relief.ts). By the moon, before the dawn, and with the light of a sun that only they see. */
export const rangeLayer: ComponentFactory<Params> = {
  type: 'christmasRange',
  version: 1,
  description: 'The Gates of the Arctic in Alaska under snow: real land, moonlit, then rose with the light of a sun below the horizon.',
  schema,
  async create(ctx, p) {
    const g = eveOf(ctx);
    const relief = await g.relief;
    const c = g.light.color;
    const brightness = floatUniform(1);
    const group = new Group();
    const dome = reliefDome(
      relief,
      (point, dir) => {
        const lit = landLit(
          point,
          winter(point),
          { toward: sunDir(g), degrees: f(g.sunUp), color: v3(c.sun) },
          { toward: moonDir(), degrees: f(float(14.6)), color: v3(c.moon.mul(moonOut(g))) },
          v3(c.sky),
        );
        return asShown(v3(inAir(g, lit, point, dir).mul(brightness).mul(mix(float(p.calm), 1, sideOf(dir)))), 1.1);
      },
      { eye: [EYE.x, EYE.y, EYE.z] },
    );
    group.add(dome.object);
    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence: dome.setPresence,
      dispose() {
        dome.dispose();
        releaseEve(ctx);
      },
    };
  },
};
