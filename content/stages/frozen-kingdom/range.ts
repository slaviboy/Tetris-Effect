import { Group } from 'three/webgpu';
import { float, max, mix, normalize, smoothstep, vec3 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, landLit, landNoise, linear, reliefDome, z, type ComponentFactory, type Covered, type ReliefPoint } from '@prismfall/sdk';
import { EYE, auroraLight, f, gorgeOf, inAir, moonDir, releaseGorge, sideOf, sunDir, tick, underClouds, v3, type F, type V3 } from './air';

const schema = z.object({
  /** Share of its light the range keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.6),
});
type Params = z.infer<typeof schema>;

const paint = (hex: string): V3 => {
  const c = linear(hex);
  return v3(vec3(c.x, c.y, c.z));
};

/**
 * A wall of granite in winter. Dark streaks run down it; its ledges lie across, and hold snow; what is
 * not steep is white, and where snow hangs on a slope it has turned to ice and breaks into blue steps.
 */
function granite(p: ReliefPoint): Covered {
  const { at, high, far } = p;
  /** Noise that is drawn out down the wall (`tall` large) or along it (`wide` large), in metres. */
  const raw = (wide: number, tall: number, seed: number): F => f(bakedNoise(v3(vec3(at.x.div(wide).add(seed), high.div(tall).add(seed * 0.7), at.z.div(wide).sub(seed)))));
  /** 1 where something of that size is still several points of the picture large. */
  const shown = (size: number): F => f(smoothstep(430, 170, far.div(size)));
  const drawn = (wide: number, tall: number, seed: number): F => f(raw(wide, tall, seed).mul(shown(Math.min(wide, tall))));

  const steep = f(p.normal.y.oneMinus());
  const big = landNoise(p, 330, 1);
  const cracks = f(drawn(64, 420, 2).mul(0.5).add(drawn(27, 190, 3).mul(0.5)).add(drawn(12, 60, 5).mul(0.4)));
  const ledges = f(drawn(120, 62, 6).mul(0.42).add(drawn(48, 27, 7).mul(0.42)).add(drawn(19, 11, 9).mul(0.42)).add(drawn(8, 6, 12).mul(0.3)));
  const rough = f(landNoise(p, 21, 4).mul(0.6).add(landNoise(p, 7, 6).mul(0.6)));

  // Snow lies where it is not too steep, in every gully, and on the ledges of the steepest wall.
  const wall = f(smoothstep(0.2, 0.5, steep));
  const hold = f(float(0.34).sub(steep.sub(0.3).mul(2.5).max(-0.42)).add(p.hollow.mul(1.05)).add(ledges.mul(wall.mul(0.85).add(0.14))).add(big.mul(0.22)).sub(cracks.mul(0.2)).add(high.sub(1900).div(5200)));
  const snow = f(smoothstep(-0.05, 0.09, hold));

  const grey = v3(mix(paint('#b9ab9c'), paint('#8f8683'), smoothstep(-0.4, 0.5, big)));
  let rock = v3(mix(grey, paint('#575050'), smoothstep(0.02, 0.6, cracks.negate().add(p.hollow.mul(0.4)))));
  rock = v3(rock.mul(rough.mul(0.42).add(ledges.mul(0.25)).add(1)).mul(smoothstep(0.1, 0.62, cracks).mul(-0.4).add(1)));
  const hangs = f(smoothstep(0.16, 0.32, steep).mul(smoothstep(0.6, 0.44, steep)).mul(smoothstep(-0.12, 0.34, p.hollow.add(landNoise(p, 150, 5).mul(0.6)))));
  const steps = f(max(drawn(40, 12, 11), landNoise(p, 14, 4)).mul(0.75).add(0.55));
  const white = v3(mix(paint('#ecf2fa').mul(rough.mul(0.08).add(1)), paint('#79b4d8').mul(steps), hangs.mul(0.8)));
  // The faces between the cracks lean this way and that, and a ledge has a lit upper and a dark lower side.
  const lean = v3(vec3(cracks.mul(0.9).add(rough.mul(0.5)), ledges.mul(0.6), drawn(13, 60, 13).mul(0.8).add(rough.mul(0.4))));
  return { albedo: v3(mix(rock, white, snow)), normal: v3(normalize(p.normal.add(lean.mul(mix(float(0.66), float(0.18), snow))))), snow, wood: f(float(0)) };
}

/**
 * The walls of the gorge: the real Great Gorge of the Ruth Glacier in Alaska, a mile deep, computed
 * from the survey's heights (scripts/build-relief.ts). Granite where it is steep, snow on every ledge,
 * blue ice where it hangs in a gully.
 */
export const rangeLayer: ComponentFactory<Params> = {
  type: 'iceRange',
  version: 1,
  description: 'Granite walls under snow: real land, lit by the moon, the aurora and a low sun.',
  schema,
  async create(ctx, p) {
    const g = gorgeOf(ctx);
    const relief = await g.relief;
    const c = g.light.color;
    const brightness = floatUniform(1);
    const group = new Group();
    const dome = reliefDome(
      relief,
      (point, dir) => {
        const cover = granite(point);
        const lit = landLit(
          point,
          cover,
          { toward: sunDir(g), degrees: f(g.sunUp), color: v3(c.sun.mul(underClouds(g, point.at))) },
          { toward: moonDir(g), degrees: f(g.moonUp), color: v3(c.moon) },
          v3(c.sky.add(auroraLight(g).mul(0.5))),
        );
        const air = inAir(g, v3(mix(lit, c.sky.mul(0.8), point.wet)), point, dir);
        return asShown(v3(air.mul(brightness).mul(mix(float(p.calm), 1, sideOf(dir)))), 1.1);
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
        releaseGorge(ctx);
      },
    };
  },
};
