import { BackSide, Group, Mesh, MeshBasicNodeMaterial, Quaternion, SphereGeometry, Vector4 } from 'three/webgpu';
import { cameraPosition, cross, dot, floor, fract, mix, mrt, normalize, positionWorld, screenCoordinate, sin, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, dotCloud, floatUniform, frameUniforms, z, type ComponentFactory } from '@game/sdk';
import { airOf, f, releaseAir, v2, v3, type Air, type F, type V3 } from './air';
import { skyDirection, skyTurned } from './hours';
import { calmNode, skyFires, skyLight } from './nodes';
import { EYE } from './place';
import list from './stars.json';

const DOME = 2230;

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** Small torn clouds of the trade wind: how much of the sky they cover, how fast they drift. */
  cloud: z.object({ cover: z.number().min(0).max(1).default(0.42), drift: z.number().default(0.006) }).prefault({}),
  stars: z.number().min(0).default(2.5),
  /** How much of the light of the sun and of the morning star spreads on the screen. */
  bloom: z.number().min(0).max(1).default(0.3),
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

/** Small clouds, seen from below and flat towards the horizon. */
function clouds(p: Params, dir: V3, t: F, octaves: number): F {
  const up = f(dir.y.max(0));
  const at = v2(dir.xz.div(up.add(0.2)).mul(vec2(0.9, 1.5)));
  const slow = f(t.mul(p.cloud.drift));
  const gone = v2(at.add(vec2(slow.mul(2.2), slow.mul(0.7))));
  let n = f(bakedNoise(v3(vec3(gone.mul(0.8), slow))).mul(0.6));
  n = f(n.add(bakedNoise(v3(vec3(gone.mul(1.9).add(3.7), slow.mul(2).add(5)))).mul(0.34)));
  if (octaves > 2) n = f(n.add(bakedNoise(v3(vec3(gone.mul(4.3).add(8.1), slow.mul(3).add(9)))).mul(0.19)));
  if (octaves > 3) n = f(n.add(bakedNoise(v3(vec3(gone.mul(9.6).add(1.3), slow.mul(4).add(2)))).mul(0.1)));
  const edge = 0.42 - p.cloud.cover * 0.7;
  return f(smoothstep(edge, edge + 0.46, n).mul(smoothstep(0.02, 0.14, up)));
}

/** The eastern sky over the gate, from the evening to the afternoon: one draw call after everything solid; and the stars, which wheel round their pole as the hours go by. */
export const skyLayer: ComponentFactory<Params> = {
  type: 'kingdomSky',
  version: 1,
  description: 'The eastern sky over the gate: real stars, the morning star that rises through the opening, the red before the sun and the sun after it, small clouds of the trade wind.',
  schema,
  create(ctx, p) {
    const air: Air = airOf(ctx);
    const { u } = air;
    const c = u.color;
    const own = { exposure: floatUniform(p.exposure), cloud: floatUniform(1), presence: floatUniform(1) };
    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const t = f(u.time);
    const hour = f(u.hour);

    const bare = skyLight(air, dir);
    // At night the clouds are only darker than the sky; the red light takes them from below; by day they are white.
    const lit = v3(mix(mix(v3(c.middle).mul(0.62).add(v3(c.moon).mul(0.05)), v3(mix(c.glow, c.horizon, 0.35)), smoothstep(0.32, 0.46, hour)), v3(mix(c.horizon, vec3(1, 0.99, 0.97), 0.75)), smoothstep(0.58, 0.8, hour)));
    const veil = f(clouds(p, dir, t, ctx.quality.detail === 'low' ? 2 : 4).mul(own.cloud));
    const fires = skyFires(air, dir);
    let color = v3(mix(bare, lit, veil.mul(0.72)));
    const kept = calmNode(air, dir);
    const shining = v3(fires.mul(veil.mul(-0.7).add(1)));
    color = v3(color.mul(own.exposure).mul(kept).add(shining));
    // A grain finer than a shade of grey keeps the dark gradient from showing in bands.
    const grain = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)).sub(0.5).mul(0.0018);
    const material = new MeshBasicNodeMaterial();
    material.name = 'sky over the gate';
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    material.colorNode = vec4(asShown(v3(color.add(grain).max(0)), 1.05).mul(own.presence), 1);
    material.mrtNode = mrt({ emissive: vec4(shining.min(1.5).mul(p.bloom).mul(own.presence), 1) });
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
        const hidden = f(clouds(p, here, t, 2).mul(own.cloud).mul(0.9).oneMinus());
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
        releaseAir(ctx, air);
      },
    };
  },
};
