import { Color, Group } from 'three/webgpu';
import { dot, float, max, mix, normalize, smoothstep, vec3 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, landNoise, reliefDome, z, type ComponentFactory, type Covered, type ReliefPoint } from '@prismfall/sdk';
import { calm, f, inAir, marsOf, nightDir, releaseMars, sunDir, sunOver, tick, v3, FACTS, type F, type V3 } from './air';
import { EYE } from './place';
import { NIGHT_UP } from './hours';

const schema = z.object({
  /** Share of its light the canyon keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.5),
});
type Params = z.infer<typeof schema>;

const paint = (hex: string): V3 => {
  const c = new Color(hex);
  return v3(vec3(c.r, c.g, c.b));
};

/** `loadRelief` counts heights as the roundness of the earth has them; Mars is half as large, and what is far away lies lower on it by this much. */
const ROUNDER = 1 / (2 * 3_396_190) - 1 / (2 * 6_371_000 * 1.15);

/**
 * The walls of a canyon on Mars: layers of old lava, dark where they break out as ribs and cliffs; between them
 * rust-red dust that has slid down in long chutes; dark sand in the hollows of the floor.
 */
export function rusty(p: ReliefPoint): Covered {
  const { at, far } = p;
  const high = f(p.high.add(far.mul(far).mul(ROUNDER)));
  /** 1 where something of that size is still several points of the picture large. */
  const shown = (size: number): F => f(smoothstep(480, 190, far.div(size)));
  /** Noise drawn out down the slope (`tall` large) or along the layers (`wide` large), metres. */
  const drawn = (wide: number, tall: number, seed: number): F => f(bakedNoise(v3(vec3(at.x.div(wide).add(seed), high.div(tall).add(seed * 0.7), at.z.div(wide).sub(seed)))).mul(shown(Math.min(wide, tall))));
  const steep = f(p.normal.y.oneMinus());
  const big = landNoise(p, 1700, 1);
  const mid = landNoise(p, 420, 2);
  const chutes = f(drawn(240, 1500, 3).mul(0.55).add(drawn(90, 620, 5).mul(0.45)).add(drawn(36, 260, 8).mul(0.3)));
  const layers = f(drawn(5200, 130, 4).mul(0.6).add(drawn(2600, 52, 6).mul(0.4)).add(drawn(900, 21, 9).mul(0.25)));
  const rough = f(landNoise(p, 95, 4).mul(0.55).add(landNoise(p, 30, 7).mul(0.5)));

  // Rock stands out on the ribs and where it is steep; dust lies on all the rest.
  const rock = f(smoothstep(0.05, 0.3, steep.sub(0.2).mul(1.7).sub(p.hollow.mul(0.42)).add(layers.mul(0.3)).sub(chutes.mul(0.22)).add(rough.mul(0.14))));
  const flat = f(smoothstep(0.1, 0.035, steep));
  const sand = f(flat.mul(smoothstep(-0.05, 0.4, big.add(mid.mul(0.5)).add(p.hollow.mul(0.4)))));
  const stone = v3(mix(paint('#937059'), paint('#5a4740'), smoothstep(-0.35, 0.45, layers.add(rough.mul(0.35)))));
  const dust = v3(mix(paint('#c79068'), paint('#a9744f'), smoothstep(-0.5, 0.5, big.add(chutes.mul(0.6)))));
  let albedo = v3(mix(dust, stone, rock));
  albedo = v3(mix(albedo, paint('#85695a'), sand.mul(0.6)));
  albedo = v3(albedo.mul(rough.mul(0.26).add(1)));
  const lean = v3(vec3(chutes.mul(0.95).add(rough.mul(0.5)), layers.mul(0.55), drawn(100, 560, 13).mul(0.8).add(rough.mul(0.45))));
  return { albedo, normal: v3(normalize(p.normal.add(lean.mul(mix(float(0.1), float(0.42), max(rock, smoothstep(0.08, 0.3, steep).mul(0.6))))))), snow: f(float(0)), wood: f(float(0)) };
}

/** Ius Chasma as it is: two walls of the greatest canyon of the solar system, out of heights the U.S. Geological Survey made from photographs taken in orbit (`scripts/build-mars.ts`). */
export const canyonLayer: ComponentFactory<Params> = {
  type: 'marsCanyon',
  version: 1,
  description: 'Ius Chasma in Valles Marineris: the real canyon, lit live, with fog on its floor before sunrise.',
  schema,
  async create(ctx, p) {
    const g = marsOf(ctx);
    const relief = await g.relief;
    const c = g.light.color;
    const brightness = floatUniform(1);
    const group = new Group();
    group.name = 'canyon';
    const dome = reliefDome(
      relief,
      (point, dir) => {
        const cover = rusty(point);
        // Far shadows have wide edges: the dust in the air lights into them.
        const sun = f(max(dot(cover.normal, sunDir(g)), 0).mul(sunOver(g, f(point.beforeSun), 3)));
        const night = f(max(dot(cover.normal, nightDir()), 0).mul(smoothstep(-6, 6, float(NIGHT_UP).sub(point.beforeMoon))));
        const around = v3(c.sky.mul(point.open.mul(cover.normal.y.mul(0.35).add(0.65))).add(c.bounce.mul(0.35)));
        const lit = v3(cover.albedo.mul(c.sun.mul(sun).add(c.night.mul(night)).add(around)));
        const high = f(point.high.add(point.far.mul(point.far).mul(ROUNDER)));
        const air = inAir(g, lit, { far: point.far, high: f(max(high, FACTS.eye - 690)), at: point.at }, dir);
        return asShown(v3(air.mul(brightness).mul(calm(dir, p.calm))), 1.08);
      },
      { eye: EYE },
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
        releaseMars(ctx);
      },
    };
  },
};
