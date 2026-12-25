import { float, length, max, min, mix, smoothstep, sqrt, vec2, vec3 } from 'three/tsl';
import { bakedNoise, linear } from '@prismfall/sdk';
import { f, v2, v3, type F, type Gorge, type V2, type V3 } from './air';

/**
 * The aurora over the gorge. Each curtain is an upright sheet of light that hangs over the ground at
 * some distance; where that distance changes quickly from one direction to the next one looks along
 * the sheet, and it is bright: those are the folds. Its lower edge is sharp, a hundred kilometres up;
 * above it stand the rays, green, and violet where they end. Distances are in units of that height.
 */

interface Curtain {
  readonly seed: number;
  /** How far away it hangs. The lower edge of one at 5 stands 11 degrees high. */
  readonly far: number;
  readonly light: number;
  /** How long its rays are. */
  readonly tall: number;
}
const CURTAINS: readonly Curtain[] = [
  { seed: 1.3, far: 4.6, light: 1, tall: 1 },
  { seed: 6.1, far: 3.5, light: 0.75, tall: 1.35 },
  { seed: 11.7, far: 6.6, light: 0.6, tall: 0.8 },
];

const color = (hex: string): V3 => {
  const c = linear(hex);
  return v3(vec3(c.x, c.y, c.z));
};

/** The light of the aurora in a direction. */
export function auroraIn(g: Gorge, dir: V3, curtains = 3): V3 {
  const flat = f(max(length(dir.xz), 1e-3));
  const slope = f(dir.y.div(flat));
  const ahead = v2(dir.xz.div(flat));
  // The same a little to the side, to see how the sheet leans.
  const TURN = 0.012;
  const beside = v2(vec2(ahead.x.sub(ahead.y.mul(TURN)), ahead.y.add(ahead.x.mul(TURN))));
  const t = g.auroraTime;
  const wild = f(g.breakup);
  let sum: V3 = v3(vec3(0, 0, 0));
  for (const c of CURTAINS.slice(0, curtains)) {
    const noise = (u: V2, size: number, speed: number, k: number): F => f(bakedNoise(v3(vec3(u.x.mul(size).add(t.mul(speed)), t.mul(speed * 0.45).add(c.seed + k), u.y.mul(size).sub(t.mul(speed * 0.6))))));
    const bend = (u: V2): F => f(noise(u, 1.7, 0.006, 0).mul(0.62).add(noise(u, 4.3, 0.014, 2.3).mul(0.3)).add(noise(u, 11, 0.035, 4.1).mul(wild.mul(0.06).add(0.075))));
    const here = bend(ahead);
    const leans = f(bend(beside).sub(here).div(TURN));
    const far = f(here.exp().mul(c.far));
    const high = f(slope.mul(far));
    const plan = v2(ahead.mul(far));
    // Looking along the sheet there is more of it in the line of sight.
    const along = f(min(sqrt(leans.mul(leans).add(1)), 4.2).mul(0.62));

    // The rays: stripes across the sheet that wander along it.
    const ray = (size: number, speed: number, k: number): F => f(bakedNoise(v3(vec3(plan.x.mul(size).add(t.mul(speed)), t.mul(speed * 0.6).add(c.seed + k), plan.y.mul(size)))));
    const broad = ray(3.1, 0.05, 6.2);
    const fine = ray(9.5, 0.12, 8.8);
    const rays = f(smoothstep(-0.5, 0.6, broad.mul(0.75).add(fine.mul(0.55))).mul(0.85).add(0.15));
    const patches = f(smoothstep(-0.42, 0.3, bakedNoise(v3(vec3(plan.x.mul(0.62).add(t.mul(0.011)), c.seed + 14.4, plan.y.mul(0.62))))));

    const edge = f(high.sub(1).add(fine.mul(0.02)));
    const from = f(smoothstep(-0.03, 0.05, edge));
    const long = f(broad.mul(0.45).add(0.75).mul(c.tall).mul(wild.mul(0.4).add(1)));
    const body = f(edge.max(0).div(long).mul(-1.5).exp());
    const rim = f(edge.div(0.085).pow(2).negate().exp().mul(0.55));
    const up = f(smoothstep(0.15, 1.5, edge.div(long)));
    // Green at the edge, violet where the rays end; when it breaks up it gets a hem of pink violet.
    const hue = v3(mix(mix(color('#38ffa4'), color('#2fd8ff'), smoothstep(0, 0.7, up).mul(0.35)), color('#8a4dff'), smoothstep(0.35, 1, up)));
    const light = f(from.mul(body.add(rim)).mul(rays).mul(patches).mul(along).mul(c.light));
    const hem = f(smoothstep(-0.11, -0.025, edge).mul(smoothstep(0.05, -0.02, edge)).mul(rays).mul(patches).mul(along).mul(wild).mul(c.light));
    sum = v3(sum.add(hue.mul(light)).add(color('#f04dff').mul(hem.mul(0.75))));
  }
  // Low over the ridges the air takes some of it; straight overhead the sheets would run together.
  return v3(sum.mul(smoothstep(0.03, 0.16, slope)).mul(smoothstep(2.6, 1, slope)).mul(g.aurora).mul(float(0.62)));
}
