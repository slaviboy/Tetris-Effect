import { BackSide, Group, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, Quaternion, SRGBColorSpace, SphereGeometry, TextureLoader, Vector4 } from 'three/webgpu';
import { cameraPosition, cross, dot, float, floor, fract, mix, mrt, normalize, positionWorld, screenCoordinate, sin, smoothstep, sqrt, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, dotCloud, floatUniform, frameUniforms, z, zColor, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir, v2, v3, v4, type Air } from './air';
import { foldedSky } from './folds';
import { colorOf, skyDirection, skyTurned } from './hours';
import { calmNode } from './nodes';
import { EYE } from './place';
import list from './stars.json';

const RAD = Math.PI / 180;
export const DOME = 2230;
/** NASA's photograph of the full moon. */
const MOON_MAP = '/content/shared/textures/full-moon.webp';

const schema = z.object({
  exposure: z.number().min(0).default(1),
  stars: z.number().min(0).default(6),
  /** The moon ahead: its radius (degrees), its light high in the sky and low over the rim. */
  moon: z.object({ size: z.number().positive().default(1.1), high: z.number().min(0).default(3.6), low: z.number().min(0).default(2.6) }).prefault({}),
  /** The sun behind the viewer: its radius (degrees), its light. */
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

/** The stars round the eye: four numbers a star, degrees right of straight ahead and over the horizon, magnitude, colour. */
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

/** The sky over the crater: stars and the setting moon, then a sheet of folded cloud that catches the first sun from below and stands white in a deep blue in the morning. */
export const skyLayer: ComponentFactory<Params> = {
  type: 'foldedSky',
  version: 2,
  description: 'The sky over the lake: real stars, the full moon going down, and high cloud laid in long folds; a QUAD folds it like paper and sends a light through it.',
  schema,
  async create(ctx, p) {
    const air: Air = airOf(ctx);
    const { u } = air;
    const c = u.color;
    const own = { exposure: floatUniform(p.exposure), crests: floatUniform(0), cloud: floatUniform(1), presence: floatUniform(1) };
    const url = ctx.assets.url(MOON_MAP);
    if (!url) throw new Error('full-moon.webp is missing');
    const photo = await new TextureLoader().loadAsync(url);
    photo.colorSpace = SRGBColorSpace;
    photo.minFilter = LinearMipmapLinearFilter;
    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const fine = ctx.quality.detail !== 'low';

    const sky = foldedSky(air, dir, { fine, lift: f(own.crests), much: f(own.cloud) });
    let color = sky.color;

    // The moon itself, behind the folds. Low over the rim it is golden and one can look into it.
    const moonward = v3(u.moon);
    const right = v3(normalize(cross(moonward, vec3(0, 1, 0))));
    const flat = v2(vec2(dot(dir, right), dot(dir, cross(right, moonward))).div(Math.sin(p.moon.size * RAD)));
    const face = v4(texture(photo, flat.mul(0.5).add(0.5)).level(float(0)));
    const round = f(smoothstep(0.94, 1, sqrt(dot(flat, flat))).oneMinus().mul(step(0.5, dot(dir, moonward))).mul(face.a));
    const golden = f(smoothstep(1, 13, u.moonHigh).oneMinus());
    const tone = v3(mix(vec3(1, 0.97, 0.91), vec3(1, 0.76, 0.46), golden).mul(mix(float(p.moon.high), float(p.moon.low), golden)));
    const moonlit = f(round.mul(sky.cover.mul(-0.6).add(1)));
    const disc = v3(face.rgb.mul(tone));
    color = v3(mix(color, disc.add(color.mul(0.3)), moonlit));

    // The sun, for who looks behind them.
    const near = f(dot(dir, v3(u.sun)).max(0));
    const r = f(sqrt(float(1).sub(near.mul(near)).max(0)).div(Math.sin(p.sun.size * RAD)));
    const sun = v3(uniform(colorOf(p.sun.color)).mul(smoothstep(0.86, 1.06, r).oneMinus().mul(step(0.5, near)).mul(p.sun.light).mul(smoothstep(-0.6, 1, u.sunHigh))));

    color = v3(color.mul(own.exposure).mul(calmNode(air, dir)).add(sun));
    // A grain finer than a shade of grey keeps the dark gradient from showing in bands.
    const grain = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)).sub(0.5).mul(0.0018);
    const material = new MeshBasicNodeMaterial();
    material.name = 'folded sky';
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    material.colorNode = vec4(asShown(v3(color.add(grain).max(0)), 1.05).mul(own.presence), 1);
    material.mrtNode = mrt({ emissive: vec4(v3(sun.mul(0.5).add(v3(c.moon).mul(disc).mul(moonlit).mul(0.3))).mul(own.presence), 1) });
    // It ends a little under the horizon: the rest is land and water.
    const dome = new Mesh(new SphereGeometry(DOME, 64, 24, 0, Math.PI * 2, 0, Math.PI * 0.54), material);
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
        // Close to the moon the faint ones drown in its light.
        const moon = f(smoothstep(0.93, 0.995, dot(here, v3(u.moon))).mul(0.85).oneMinus());
        return d.color.mul(tremble.oneMinus().mul(smoothstep(0.02, 0.16, here.y)).mul(moon).mul(calmNode(air, here))).mul(f(u.amount.stars).pow(1.4).mul(p.stars).mul(u.fold.mul(-0.6).add(1))) as never;
      },
    });
    stars.object.position.set(...EYE);
    group.add(stars.object);
    const turn = new Quaternion();

    return {
      object: group,
      reactive: { exposure: own.exposure, crests: own.crests, cloud: own.cloud, starlight: stars.reactive.brightness },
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
