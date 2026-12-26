import { BackSide, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { asin, atan, cameraPosition, max, mix, normalize, positionWorld, sin, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, dotCloud, floatUniform, frameUniforms, noBloom, z, type ComponentFactory } from '@prismfall/sdk';
import { calm, cityOf, f, releaseCity, skyIn, tick, v2, v3, v4, type F } from './air';
import { picture } from './pictures';
import { EYE, NIGHT, towardsSky } from './place';
import list from './stars.json';

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** Share of its light the sky keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.55),
  starBrightness: z.number().min(0).default(2.4),
  /** How bright the Milky Way is. */
  way: z.number().min(0).max(4).default(1),
});
type Params = z.infer<typeof schema>;

const DOME = 1900;
const RAD = Math.PI / 180;

/** The colour of a star by its B-V: blue-white, white, yellow, orange. */
function colorOf(bv: number): readonly [number, number, number] {
  const steps = [[-0.3, 0.6, 0.75, 1], [0.2, 0.9, 0.95, 1], [0.65, 1, 0.94, 0.82], [1.1, 1, 0.8, 0.56], [1.7, 1, 0.62, 0.36]] as const;
  let k = 0;
  while (k < steps.length - 2 && bv > steps[k + 1]![0]) k++;
  const [a, b] = [steps[k]!, steps[k + 1]!];
  const s = Math.min(1, Math.max(0, (bv - a[0]) / (b[0] - a[0])));
  return [a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s, a[3] + (b[3] - a[3]) * s];
}

/** The stars that one sees with the naked eye, each where it stood: four numbers a star, degrees to the right and up, magnitude, colour. */
export function starsOf(numbers: readonly number[], far = 1600): { positions: Float32Array; sizes: Float32Array; colors: Float32Array } {
  const many = numbers.length / 4;
  const [positions, sizes, colors] = [new Float32Array(many * 3), new Float32Array(many), new Float32Array(many * 3)];
  for (let i = 0; i < many; i++) {
    const [side, up, mag, bv] = [numbers[i * 4]!, numbers[i * 4 + 1]!, numbers[i * 4 + 2]!, numbers[i * 4 + 3]!];
    positions.set(towardsSky(side, up).map((v) => v * far), i * 3);
    // The eye tells a bright star from a faint one far less than a light meter would.
    const bright = Math.min(1, Math.max(0, (6.9 - mag) / 5.6));
    colors.set(colorOf(bv).map((v) => v * (0.13 + 1.9 * bright ** 2.4)), i * 3);
    sizes[i] = (far / 1410) * (1.45 + 3.1 * bright ** 2);
  }
  return { positions, sizes, colors };
}

/** The sky over Rome, the other side of the sunrise: stars, the shadow of the earth with a rose band on it, thin clouds in the first light. */
export const skyLayer: ComponentFactory<Params> = {
  type: 'romeSky',
  version: 1,
  description: 'The sky over the river: stars and the Milky Way, a rose band before sunrise, thin clouds by day.',
  schema,
  async create(ctx, p) {
    const g = cityOf(ctx);
    const c = g.light.color;
    const group = new Group();
    group.name = 'sky';
    const presence = floatUniform(1);
    const exposure = floatUniform(p.exposure);
    const glow = floatUniform(0);
    const milky = floatUniform(p.way);
    const map = await picture(ctx, 'milky-way', { plain: true });

    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const up = f(dir.y.clamp(-0.05, 1));
    let sky = v3(skyIn(g, dir).mul(glow.mul(smoothstep(0.5, 0.05, up)).add(1)));
    const night = f(smoothstep(0.42, 0.06, g.day));
    // The Milky Way as it stood over Rome (`build-city.ts stars`), a little cooler than a camera has it.
    const spot = v2(vec2(f(atan(dir.x, dir.z.negate())).div(2 * NIGHT.side * RAD).add(0.5), f(asin(up)).div(-NIGHT.up * RAD).add(1)));
    const way = v3(v4(texture(map, spot)).rgb.pow(2).mul(vec3(0.17, 0.19, 0.27)));
    sky = v3(sky.add(way.mul(milky).mul(night).mul(smoothstep(0.02, 0.22, up)).mul(smoothstep(0.5, 0.47, f(spot.x.sub(0.5).abs())))));

    // Thin high clouds, combed by the wind.
    const over = v3(dir.div(max(up.add(0.12), 0.12)));
    const along = f(over.x.mul(0.8).add(over.z.mul(0.6)).add(g.drift.mul(0.0035)));
    const across = f(over.z.mul(0.8).sub(over.x.mul(0.6)));
    const thread = (long: number, wide: number, seed: number): F => f(bakedNoise(v3(vec3(along.div(long), seed, across.div(wide)))));
    const body = f(thread(2.4, 0.62, 1.2).mul(0.7).add(thread(0.9, 0.2, 4.1).mul(0.42)).add(thread(0.34, 0.07, 7.7).mul(0.24)).add(thread(4, 3, 9.2).mul(0.6)));
    const veil = f(smoothstep(0.12, 1.05, body).mul(smoothstep(0.05, 0.2, up)).mul(mix(0.16, 0.72, smoothstep(0.12, 0.5, g.day))));
    sky = v3(mix(sky, c.cloud, veil));

    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(asShown(v3(sky.mul(exposure).mul(calm(dir, p.calm))), 1.06).mul(presence), 1);
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    noBloom(material);
    const dome = new Mesh(new SphereGeometry(DOME, 48, 24), material);
    dome.position.set(...EYE);
    dome.renderOrder = 900;
    dome.frustumCulled = false;
    dome.name = 'sky';
    group.add(dome);

    const cloud = dotCloud({
      ...starsOf(list),
      seed: 5,
      bloom: 0.2,
      renderOrder: -30,
      name: 'stars:particles',
      position: (d) => d.home as never,
      light: (d) => {
        const here = v3(normalize(d.home));
        const tremble = f(sin(f(frameUniforms.time).mul(d.seed.mul(3).add(1.4)).add(d.seed.mul(90))).mul(0.5).add(0.5).mul(smoothstep(0.6, 0.05, here.y)).mul(0.6));
        return d.color.mul(tremble.oneMinus().mul(smoothstep(0.03, 0.22, here.y)).mul(calm(here, 0.4))).mul(night.mul(p.starBrightness)) as never;
      },
    });
    group.add(cloud.object);

    return {
      object: group,
      reactive: { exposure, glow, way: milky, starlight: cloud.reactive.brightness },
      update(frame) {
        tick(ctx, g, frame);
        cloud.object.visible = g.day.value < 0.43;
      },
      setPresence(v) {
        presence.value = v;
        g.presence.value = v;
        cloud.setPresence(v);
      },
      dispose() {
        cloud.dispose();
        dome.geometry.dispose();
        map.dispose();
        material.dispose();
        releaseCity(ctx);
      },
    };
  },
};
