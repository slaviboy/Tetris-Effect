import { BackSide, Group, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, Quaternion, SRGBColorSpace, SphereGeometry, TextureLoader, Vector4 } from 'three/webgpu';
import { cameraPosition, cross, dot, exp, float, floor, fract, max, mix, mrt, normalize, pow, positionWorld, screenCoordinate, sin, smoothstep, sqrt, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, dotCloud, floatUniform, frameUniforms, z, zColor, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir, v2, v3, v4, type Air, type F, type V3 } from './air';
import { colorOf as lightOf, skyDirection, skyTurned } from './hours';
import { calmNode, levelOf, skyLight } from './nodes';
import { EYE, MOON } from './place';
import list from './stars.json';

const RAD = Math.PI / 180;
const DOME = 2230;
/** NASA's photograph of the full moon. */
const MOON_MAP = '/content/shared/textures/full-moon.webp';

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** High ripples of cloud: how much of the sky they cover, their light, how fast they drift. */
  cloud: z.object({ cover: z.number().min(0).max(1).default(0.46), light: z.number().min(0).max(1).default(0.85), drift: z.number().default(0.006) }).prefault({}),
  stars: z.number().min(0).default(3.6),
  /** The sun's disc: its radius (degrees), its light. It comes up beside the picture, on the right. */
  sun: z.object({ size: z.number().positive().default(0.8), light: z.number().min(0).default(7), color: zColor.default('#ffe2a8') }).prefault({}),
  /** The moon behind the viewer: its radius (degrees), its light. */
  moon: z.object({ size: z.number().positive().default(0.9), light: z.number().min(0).default(1) }).prefault({}),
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

/** The stars as a run begins, round the eye: four numbers a star, degrees right of straight ahead and over the horizon, magnitude, colour. */
export function starsOf(numbers: readonly number[], far: number): { positions: Float32Array; sizes: Float32Array; colors: Float32Array } {
  const many = Math.floor(numbers.length / 4);
  const [positions, sizes, colors] = [new Float32Array(many * 3), new Float32Array(many), new Float32Array(many * 3)];
  for (let i = 0; i < many; i++) {
    const [side, up, mag, bv] = [numbers[i * 4]!, numbers[i * 4 + 1]!, numbers[i * 4 + 2]!, numbers[i * 4 + 3]!];
    const at = skyDirection(side, up);
    positions.set([at.x * far, at.y * far, at.z * far], i * 3);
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
  const at = v2(dir.xz.div(up.add(0.12)).mul(vec2(0.95, 1.9)));
  const slow = f(t.mul(p.cloud.drift));
  const bent = v2(at.add(vec2(bakedNoise(v3(vec3(at.mul(0.5), slow))), bakedNoise(v3(vec3(at.mul(0.5), slow.add(9.3))))).mul(0.6)).add(vec2(slow.mul(3), 0)));
  let n = f(bakedNoise(v3(vec3(bent, slow.mul(1.4)))).mul(0.62));
  n = f(n.add(bakedNoise(v3(vec3(bent.mul(vec2(2.3, 3.6)).add(3.7), slow.mul(2).add(5)))).mul(0.34)));
  if (octaves > 2) n = f(n.add(bakedNoise(v3(vec3(bent.mul(vec2(5.1, 9)).add(8.1), slow.mul(3).add(9)))).mul(0.17)));
  if (octaves > 3) n = f(n.add(bakedNoise(v3(vec3(bent.mul(vec2(12, 20)).add(1.3), slow.mul(4).add(2)))).mul(0.08)));
  const edge = 0.42 - p.cloud.cover * 0.62;
  return f(smoothstep(edge, edge + 0.75, n).mul(smoothstep(0.02, 0.16, up)));
}

/** The dome over the mountains, from the night to a clear morning: one draw call after everything solid; and the stars, which wheel round their pole as the hours go by. */
export const skyLayer: ComponentFactory<Params> = {
  type: 'wallSky',
  version: 1,
  description: 'The sky over the Wall on an October night: real stars that turn about the pole, high cloud that takes fire before sunrise, a clear autumn morning.',
  schema,
  async create(ctx, p) {
    const air: Air = airOf(ctx);
    const { u } = air;
    const c = u.color;
    const own = { exposure: floatUniform(p.exposure), cloud: floatUniform(1), presence: floatUniform(1) };
    const url = ctx.assets.url(MOON_MAP);
    if (!url) throw new Error('full-moon.webp is missing');
    const photo = await new TextureLoader().loadAsync(url);
    photo.colorSpace = SRGBColorSpace;
    photo.minFilter = LinearMipmapLinearFilter;
    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const t = f(u.time);
    const hour = f(u.hour);
    const sunward = v3(u.sun);

    let color = skyLight(air, dir);
    const near = f(max(dot(dir, sunward), 0));
    const towards = f(dot(levelOf(dir), levelOf(sunward)).mul(0.5).add(0.5));
    // The moon lights the clouds at night; before the sun is up they take fire from the right; then they are white.
    const nightly = v3(v3(c.horizon).mul(0.8).add(v3(c.moon).mul(0.12)));
    const early = v3(mix(c.belt, c.glow, smoothstep(0.3, 0.9, towards)).mul(1.08));
    const daily = v3(mix(c.horizon, vec3(1, 0.985, 0.96), 0.72));
    const lit = v3(mix(mix(nightly, early, smoothstep(0.26, 0.46, hour)), daily, smoothstep(0.64, 0.92, hour)));
    const veil = f(ripples(p, dir, t, ctx.quality.detail === 'low' ? 2 : 4).mul(own.cloud));
    color = v3(mix(color, lit, veil.mul(p.cloud.light)));

    // Light round the place where the sun stands, and its disc.
    const risen = f(smoothstep(-0.6, 1.2, u.amount.sun));
    color = v3(color.add(v3(c.key).mul(pow(near, 60).mul(0.1).add(pow(near, 9).mul(0.03)).mul(risen))));
    const r = f(sqrt(float(1).sub(near.mul(near)).max(0)).div(Math.sin(p.sun.size * RAD)));
    const disc = f(smoothstep(0.86, 1.06, r).oneMinus().mul(step(0.5, near)).mul(smoothstep(-0.012, 0.004, dir.y)));
    const sun = v3(uniform(lightOf(p.sun.color)).mul(disc.mul(p.sun.light).mul(risen)));

    // The moon, whose light lies on the Wall: behind the viewer's left shoulder.
    const moonward = skyDirection(MOON[0], MOON[1]);
    const right = v3(normalize(cross(vec3(moonward.x, moonward.y, moonward.z), vec3(0, 1, 0))));
    const over = v3(cross(right, vec3(moonward.x, moonward.y, moonward.z)));
    const flat = v2(vec2(dot(dir, right), dot(dir, over)).div(Math.sin(p.moon.size * RAD)));
    const face = v4(texture(photo, flat.mul(0.5).add(0.5)).level(float(0)));
    const beside = f(max(dot(dir, vec3(moonward.x, moonward.y, moonward.z)), 0));
    const there = f(smoothstep(0.94, 1, sqrt(dot(flat, flat))).oneMinus().mul(step(0.5, beside)).mul(face.a));
    const moonlit = f(smoothstep(0.2, 0.5, hour).oneMinus());
    color = v3(mix(color, v3(face.rgb.mul(vec3(1, 0.97, 0.9)).mul(p.moon.light)), there.mul(moonlit)));
    color = v3(color.add(v3(c.moon).mul(exp(beside.oneMinus().mul(-900)).mul(0.5).add(exp(beside.oneMinus().mul(-60)).mul(0.12))).mul(there.oneMinus())));

    color = v3(color.mul(own.exposure).mul(calmNode(air, dir)).add(sun));
    // A grain finer than a shade of grey keeps the dark gradient from showing in bands.
    const grain = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)).sub(0.5).mul(0.0018);
    const material = new MeshBasicNodeMaterial();
    material.name = 'sky over the Wall';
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

    // The stars turn about the pole with the clock.
    const turned = uniform(new Vector4(0, 0, 0, 1));
    const axis = v3(turned.xyz);
    const stars = dotCloud({
      ...starsOf(list.stars, 2150),
      seed: 5,
      bloom: 0.2,
      renderOrder: -30,
      haze: { color: '#000000', density: 0 },
      name: 'stars:particles',
      position: (d) => v3(d.home.add(cross(axis, v3(cross(axis, d.home)).add(d.home.mul(turned.w))).mul(2))) as never,
      light: (d, at) => {
        const here = v3(normalize(v3(at)));
        const low = f(smoothstep(0.03, 0.35, here.y).oneMinus());
        const tremble = f(sin(f(frameUniforms.time).mul(d.seed.mul(3.1).add(1.7)).add(floor(d.seed.mul(91)))).mul(0.5).add(0.5).mul(low).mul(0.62));
        const hidden = f(ripples(p, here, t, 2).mul(own.cloud).mul(0.9).oneMinus());
        return d.color.mul(tremble.oneMinus().mul(smoothstep(0.012, 0.16, here.y)).mul(hidden).mul(calmNode(air, here))).mul(f(u.amount.stars).pow(1.4).mul(p.stars)) as never;
      },
    });
    stars.object.position.set(...EYE);
    group.add(stars.object);
    const turn = new Quaternion();

    return {
      object: group,
      reactive: { exposure: own.exposure, cloud: own.cloud, starlight: stars.reactive.brightness },
      update() {
        skyTurned(u.amount.clock.value, turn);
        turned.value.set(turn.x, turn.y, turn.z, turn.w);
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
        photo.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
