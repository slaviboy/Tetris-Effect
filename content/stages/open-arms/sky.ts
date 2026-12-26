import { BackSide, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { atan, cameraPosition, dot, exp, float, floor, fract, max, mix, mrt, normalize, pow, positionWorld, screenCoordinate, sin, smoothstep, sqrt, step, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, dotCloud, floatUniform, frameUniforms, z, zColor, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir, v2, v3, type Air, type F, type V3 } from './air';
import { colorOf as lightOf, skyDirection } from './hours';
import { calmNode, levelOf, skyLight } from './nodes';
import { EYE } from './place';
import list from './stars.json';

const RAD = Math.PI / 180;
const DOME = 2230;

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** High ripples of cloud: how much of the sky they cover, their light, how fast they drift. */
  cloud: z.object({ cover: z.number().min(0).max(1).default(0.5), light: z.number().min(0).max(1).default(0.8), drift: z.number().default(0.005) }).prefault({}),
  /** Cumulus far out over the ocean: how high it towers over the horizon (as the tangent of the angle), and its light. */
  far: z.object({ high: z.number().min(0).default(0.05), light: z.number().min(0).max(1).default(0.85) }).prefault({}),
  stars: z.number().min(0).default(3.4),
  /** The sun's disc: its radius (degrees), its light. It comes up left of the picture. */
  sun: z.object({ size: z.number().positive().default(0.8), light: z.number().min(0).default(7), color: zColor.default('#ffe2a8') }).prefault({}),
});
type Params = z.infer<typeof schema>;

/** The colour of a star by its B-V: blue-white, white, yellow, orange. */
export function starColor(bv: number): readonly [number, number, number] {
  const steps = [[-0.3, 0.6, 0.75, 1], [0.2, 0.9, 0.95, 1], [0.65, 1, 0.94, 0.82], [1.1, 1, 0.8, 0.56], [1.7, 1, 0.62, 0.36]] as const;
  let k = 0;
  while (k < steps.length - 2 && bv > steps[k + 1]![0]) k++;
  const [a, b] = [steps[k]!, steps[k + 1]!];
  const s = Math.min(1, Math.max(0, (bv - a[0]) / (b[0] - a[0])));
  return [a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s, a[3] + (b[3] - a[3]) * s];
}

/** The stars over the sea at midnight: four numbers a star, degrees right of straight ahead and over the horizon, magnitude, colour. */
export function starsOf(numbers: readonly number[], far: number): { positions: Float32Array; sizes: Float32Array; colors: Float32Array } {
  const many = Math.floor(numbers.length / 4);
  const [positions, sizes, colors] = [new Float32Array(many * 3), new Float32Array(many), new Float32Array(many * 3)];
  for (let i = 0; i < many; i++) {
    const [side, up, mag, bv] = [numbers[i * 4]!, numbers[i * 4 + 1]!, numbers[i * 4 + 2]!, numbers[i * 4 + 3]!];
    const at = skyDirection(side, up);
    positions.set([EYE[0] + at.x * far, EYE[1] + at.y * far, EYE[2] + at.z * far], i * 3);
    // The eye tells a bright star from a faint one far less than a light meter would.
    const bright = Math.min(1, Math.max(0, (6.6 - mag) / 5.6));
    colors.set(starColor(bv).map((v) => v * (0.16 + 1.9 * bright ** 2)), i * 3);
    sizes[i] = (far / 1410) * (1.7 + 4.8 * bright ** 1.9);
  }
  return { positions, sizes, colors };
}

/** High thin cloud in long ripples. */
function ripples(p: Params, dir: V3, t: F, octaves: number): F {
  const up = f(dir.y.max(0));
  const at = v2(dir.xz.div(up.add(0.13)).mul(vec2(1.05, 2.1)));
  const slow = f(t.mul(p.cloud.drift));
  const bent = v2(at.add(vec2(bakedNoise(v3(vec3(at.mul(0.5), slow))), bakedNoise(v3(vec3(at.mul(0.5), slow.add(9.3))))).mul(0.6)).add(vec2(slow.mul(3), 0)));
  let n = f(bakedNoise(v3(vec3(bent, slow.mul(1.4)))).mul(0.62));
  n = f(n.add(bakedNoise(v3(vec3(bent.mul(vec2(2.3, 3.6)).add(3.7), slow.mul(2).add(5)))).mul(0.34)));
  if (octaves > 2) n = f(n.add(bakedNoise(v3(vec3(bent.mul(vec2(5.1, 9)).add(8.1), slow.mul(3).add(9)))).mul(0.17)));
  if (octaves > 3) n = f(n.add(bakedNoise(v3(vec3(bent.mul(vec2(12, 20)).add(1.3), slow.mul(4).add(2)))).mul(0.08)));
  const edge = 0.42 - p.cloud.cover * 0.62;
  return f(smoothstep(edge, edge + 0.75, n).mul(smoothstep(0.03, 0.17, up)));
}

/** How thick the cumulus over the horizon is in a direction: `side` in radians, `rise` as a tangent. */
function towers(p: Params, side: F, rise: F, t: F): F {
  const drift = f(t.mul(0.0004));
  const heap = f(bakedNoise(v3(vec3(side.mul(3.1).add(drift), 1.7, t.mul(0.002)))).mul(0.55).add(bakedNoise(v3(vec3(side.mul(8.3).add(drift.mul(2)), 5.2, t.mul(0.003)))).mul(0.45)));
  const top = f(smoothstep(-0.45, 0.6, heap).mul(p.far.high));
  const puff = f(bakedNoise(v3(vec3(side.mul(27), rise.mul(38), t.mul(0.004)))).mul(0.6).add(bakedNoise(v3(vec3(side.mul(66).add(3), rise.mul(92), t.mul(0.006)))).mul(0.4)));
  return f(smoothstep(-0.12, 0.32, top.sub(rise).div(p.far.high).add(puff.mul(0.42))).mul(smoothstep(0, 0.008, rise)));
}

/** The dome over sea and city: from midnight to the first morning of the year. One draw call, after everything solid; and the stars. */
export const skyLayer: ComponentFactory<Params> = {
  type: 'rioSky',
  version: 1,
  description: 'The southern sky over Rio: real stars of New Year’s midnight, high cloud that takes fire before sunrise, cumulus far out over the ocean.',
  schema,
  create(ctx, p) {
    const air: Air = airOf(ctx);
    const { u } = air;
    const c = u.color;
    const own = { exposure: floatUniform(p.exposure), cloud: floatUniform(1), presence: floatUniform(1) };
    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const t = f(u.time);
    const hour = f(u.hour);
    const sunward = v3(u.sun);

    let color = skyLight(air, dir);
    const near = f(max(dot(dir, sunward), 0));
    const flat = levelOf(dir);
    const towards = f(dot(flat, levelOf(sunward)).mul(0.5).add(0.5));
    // At night the city lights the clouds from below, golden over the houses; before the sun is up they take fire from the left; then they are white.
    const city = f(smoothstep(-0.35, 0.95, dir.x).mul(exp(dir.y.max(0).mul(-5))));
    const nightly = v3(v3(c.horizon).mul(0.75).add(vec3(1, 0.52, 0.2).mul(f(u.amount.lamps).mul(city.mul(0.055).add(0.012)))));
    const early = v3(mix(c.belt, c.glow, smoothstep(0.35, 0.95, towards)).mul(1.12));
    const daily = v3(mix(c.horizon, vec3(1, 0.985, 0.96), 0.72));
    const lit = v3(mix(mix(nightly, early, smoothstep(0.2, 0.46, hour)), daily, smoothstep(0.66, 0.92, hour)));
    const veil = f(ripples(p, dir, t, ctx.quality.detail === 'low' ? 2 : 4).mul(own.cloud));
    color = v3(mix(color, lit, veil.mul(p.cloud.light)));

    // Cumulus on the horizon: its left sides catch the sun.
    const side = f(atan(dir.x, dir.z.negate()));
    const rise = f(dir.y.div(sqrt(dir.x.mul(dir.x).add(dir.z.mul(dir.z))).max(1e-3)));
    const body = towers(p, side, rise, t);
    const beside = towers(p, f(side.sub(0.016)), f(rise.add(0.007)), t);
    const face = f(body.sub(beside).mul(1.5).add(0.42).clamp(0, 1));
    const shaded = v3(mix(c.veil, c.horizon, 0.35).mul(0.82));
    const sunlit = v3(mix(mix(c.horizon, early, 0.8), vec3(1.02, 1, 0.97), smoothstep(0.7, 1, hour)));
    const heap = v3(mix(shaded, sunlit, face.mul(smoothstep(0.1, 0.55, hour).mul(0.9).add(0.1))));
    color = v3(mix(color, heap, body.mul(p.far.light)));

    // Light round the place where the sun stands, and its disc.
    const risen = f(smoothstep(-0.6, 1.2, u.amount.sun));
    color = v3(color.add(v3(c.key).mul(pow(near, 60).mul(0.1).add(pow(near, 9).mul(0.03)).mul(risen))));
    const r = f(sqrt(float(1).sub(near.mul(near)).max(0)).div(Math.sin(p.sun.size * RAD)));
    const disc = f(smoothstep(0.86, 1.06, r).oneMinus().mul(step(0.5, near)).mul(smoothstep(-0.012, 0.004, dir.y)));
    const sun = v3(uniform(lightOf(p.sun.color)).mul(disc.mul(p.sun.light).mul(risen)));

    color = v3(color.mul(own.exposure).mul(calmNode(air, dir)).add(sun));
    // A grain finer than a shade of grey keeps the dark gradient from showing in bands.
    const grain = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)).sub(0.5).mul(0.0018);
    const material = new MeshBasicNodeMaterial();
    material.name = 'sky over Rio';
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    material.colorNode = vec4(asShown(v3(color.add(grain).max(0)), 1.05).mul(own.presence), 1);
    material.mrtNode = mrt({ emissive: vec4(sun.mul(0.5).mul(own.presence), 1) });
    const dome = new Mesh(new SphereGeometry(DOME, 48, 24), material);
    dome.position.set(...EYE);
    dome.renderOrder = 900;
    dome.frustumCulled = false;
    dome.name = 'sky';
    const group = new Group();
    group.name = 'sky';
    group.add(dome);

    const stars = dotCloud({
      ...starsOf(list.stars, 2150),
      seed: 5,
      bloom: 0.2,
      renderOrder: -30,
      haze: { color: '#000000', density: 0 },
      name: 'stars:particles',
      light: (d, at) => {
        const here = v3(normalize(v3(at).sub(vec3(...EYE))));
        const low = f(smoothstep(0.35, 0.03, here.y));
        const tremble = f(sin(f(frameUniforms.time).mul(d.seed.mul(3.1).add(1.7)).add(floor(d.seed.mul(91)))).mul(0.5).add(0.5).mul(low).mul(0.62));
        const hidden = f(ripples(p, here, t, 2).mul(own.cloud).mul(0.9).oneMinus());
        return d.color.mul(tremble.oneMinus().mul(smoothstep(0.012, 0.16, here.y)).mul(hidden).mul(calmNode(air, here))).mul(f(u.amount.stars).pow(1.4).mul(p.stars)) as never;
      },
    });
    group.add(stars.object);

    return {
      object: group,
      reactive: { exposure: own.exposure, cloud: own.cloud, starlight: stars.reactive.brightness },
      update() {
        stars.object.visible = u.amount.stars.value > 0.004 && own.presence.value > 1e-3;
      },
      setPresence(v) {
        own.presence.value = v;
        stars.setPresence(v);
      },
      dispose() {
        stars.dispose();
        dome.geometry.dispose();
        material.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
