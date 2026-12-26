import { BackSide, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { atan, asin, cameraPosition, cos, cross, float, max, mix, mod, normalize, positionWorld, sin, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, dotCloud, floatUniform, frameUniforms, noBloom, z, type ComponentFactory } from '@prismfall/sdk';
import { calm, f, releaseSands, sandsOf, skyIn, tick, v2, v3, v4, type F, type Sands, type V3 } from './air';
import { picture } from './pictures';
import { EYE, GIZA, HEADING, WHEEL } from './place';
import list from './stars.json';

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** Share of its light the sky keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.55),
  starBrightness: z.number().min(0).default(4.2),
  /** How bright the Milky Way is. */
  way: z.number().min(0).max(4).default(1),
});
type Params = z.infer<typeof schema>;

const DOME = 1900;
const RAD = Math.PI / 180;
/** Seconds of its way that a star is drawn out along while the sky turns. */
const TRAIL = 0.2;

const [CL, SL, CH, SH] = [Math.cos(GIZA.lat * RAD), Math.sin(GIZA.lat * RAD), Math.cos(HEADING * RAD), Math.sin(HEADING * RAD)];
/** Towards the pole of the sky, in the level's axes. */
export const POLE = [-CL * SH, SL, -CL * CH] as const;

/** Which hour circle stands in the south (degrees). */
const south = (g: Sands): F => f(g.wheel.negate().add(WHEEL.from));

/** A direction of the sky (x to the first hour, y to the sixth, z to the pole) as it is seen from the sand, x right, y up, z towards the viewer. */
export function risen(v: V3, stands: F): V3 {
  const a = f(stands.mul(RAD));
  const [c, s] = [f(cos(a)), f(sin(a))];
  const [high, west] = [f(v.x.mul(c).add(v.y.mul(s))), f(v.x.mul(s).sub(v.y.mul(c)))];
  const [north, up] = [f(v.z.mul(CL).sub(high.mul(SL))), f(high.mul(CL).add(v.z.mul(SL)))];
  return v3(vec3(west.negate().mul(CH).sub(north.mul(SH)), up, west.mul(SH).sub(north.mul(CH))));
}
/** The other way round: which hour (degrees) and which height over the equator (radians) one sees in a direction. */
function placeIn(dir: V3, stands: F): { readonly hour: F; readonly dec: F } {
  const ahead = f(dir.z.negate());
  const [east, north] = [f(ahead.mul(SH).add(dir.x.mul(CH))), f(ahead.mul(CH).sub(dir.x.mul(SH)))];
  const [high, pole] = [f(dir.y.mul(CL).sub(north.mul(SL))), f(north.mul(CL).add(dir.y.mul(SL)))];
  return { hour: f(stands.sub(f(atan(east.negate(), high)).div(RAD))), dec: f(asin(pole.clamp(-1, 1))) };
}

/** The colour of a star by its B-V: blue-white, white, yellow, orange. */
function colorOf(bv: number): readonly [number, number, number] {
  const steps = [[-0.3, 0.6, 0.75, 1], [0.2, 0.9, 0.95, 1], [0.65, 1, 0.94, 0.82], [1.1, 1, 0.8, 0.56], [1.7, 1, 0.62, 0.36]] as const;
  let k = 0;
  while (k < steps.length - 2 && bv > steps[k + 1]![0]) k++;
  const [a, b] = [steps[k]!, steps[k + 1]!];
  const s = Math.min(1, Math.max(0, (bv - a[0]) / (b[0] - a[0])));
  return [a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s, a[3] + (b[3] - a[3]) * s];
}

/** The stars that one sees with the naked eye, by their place in the sky: four numbers a star, hour and height over the equator (degrees), magnitude, colour. */
export function starsOf(numbers: readonly number[], far = 1600): { positions: Float32Array; sizes: Float32Array; colors: Float32Array } {
  const many = numbers.length / 4;
  const [positions, sizes, colors] = [new Float32Array(many * 3), new Float32Array(many), new Float32Array(many * 3)];
  for (let i = 0; i < many; i++) {
    const [ra, dec, mag, bv] = [numbers[i * 4]! * RAD, numbers[i * 4 + 1]! * RAD, numbers[i * 4 + 2]!, numbers[i * 4 + 3]!];
    positions.set([Math.cos(dec) * Math.cos(ra) * far, Math.cos(dec) * Math.sin(ra) * far, Math.sin(dec) * far], i * 3);
    // The eye tells a bright star from a faint one far less than a light meter would.
    const bright = Math.min(1, Math.max(0, (6.9 - mag) / 5.9));
    colors.set(colorOf(bv).map((v) => v * (0.2 + 1.9 * bright ** 2)), i * 3);
    sizes[i] = (far / 1410) * (1.8 + 5.2 * bright ** 1.9);
  }
  return { positions, sizes, colors };
}

/** The sky over Giza tonight. With every line time runs back, and the sky with it: the stars draw trails, and the Milky Way wheels from the pyramid to the king. */
export const skyLayer: ComponentFactory<Params> = {
  type: 'gizaSky',
  version: 1,
  description: 'The western sky over Giza: real stars and the Milky Way that turn back with every clear, the rose band before sunrise, a clear morning.',
  schema,
  async create(ctx, p) {
    const g = sandsOf(ctx);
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

    // The Milky Way, by its place in the sky (`build-giza.ts stars`), a little cooler than a camera has it.
    const [west, low, east, high] = list.window as [number, number, number, number];
    const { hour, dec } = placeIn(dir, south(g));
    const middle = (west + east) / 2;
    const beside = f(mod(hour.sub(middle).add(540), 360).sub(180));
    const spot = v2(vec2(beside.div(east - west).add(0.5), float(high).sub(dec.div(RAD)).div(high - low)));
    const edge = f(smoothstep(0.5, 0.47, f(spot.x.sub(0.5).abs())).mul(smoothstep(0.5, 0.47, f(spot.y.sub(0.5).abs()))));
    const way = v3(v4(texture(map, spot)).rgb.sub(0.1).max(0).pow(1.7));
    const cool = v3(mix(way, vec3(way.dot(vec3(0.3, 0.5, 0.2))), 0.45).mul(vec3(0.62, 0.88, 1.5)));
    sky = v3(sky.add(cool.mul(milky).mul(g.starlit.pow(1.4)).mul(smoothstep(0.015, 0.2, up)).mul(edge)));

    // A few threads of cloud, so high that the first light finds them early.
    const over = v3(dir.div(max(up.add(0.12), 0.12)));
    const along = f(over.x.mul(0.86).add(over.z.mul(0.5)).add(g.time.mul(0.0022)));
    const across = f(over.z.mul(0.86).sub(over.x.mul(0.5)));
    const thread = (long: number, wide: number, seed: number): F => f(bakedNoise(v3(vec3(along.div(long), seed, across.div(wide)))));
    const body = f(thread(3.1, 0.7, 1.2).mul(0.7).add(thread(1.1, 0.2, 4.1).mul(0.42)).add(thread(0.4, 0.07, 7.7).mul(0.24)).add(thread(5, 3, 9.2).mul(0.7)));
    const veil = f(smoothstep(0.24, 1.15, body).mul(smoothstep(0.05, 0.2, up)).mul(smoothstep(0.16, 0.5, g.day)).mul(0.42));
    sky = v3(mix(sky, v3(mix(c.low, vec3(1, 0.96, 0.9), smoothstep(0.42, 0.62, g.day).mul(0.75))), veil));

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

    const stands = south(g);
    const long = f(g.turns.mul(RAD * TRAIL));
    const cloud = dotCloud({
      ...starsOf(list.stars),
      seed: 5,
      bloom: 0.2,
      renderOrder: -30,
      // No dust of the scene lies before the stars.
      haze: { color: '#000000', density: 0 },
      name: 'stars:particles',
      position: (d) => risen(d.home, stands).add(vec3(...EYE)) as never,
      stretch: (_d, at) => cross(vec3(...POLE), v3(v3(at).sub(vec3(...EYE)))).mul(long) as never,
      light: (d, at) => {
        const here = v3(normalize(v3(at).sub(vec3(...EYE))));
        const tremble = f(sin(f(frameUniforms.time).mul(d.seed.mul(3).add(1.4)).add(d.seed.mul(90))).mul(0.5).add(0.5).mul(smoothstep(0.6, 0.05, here.y)).mul(0.6));
        // Drawn out, its light lies on more of the picture.
        const thin = f(float(1).div(long.mul(1600).div(d.size.max(0.5)).mul(0.055).add(1)));
        return d.color.mul(tremble.oneMinus().mul(smoothstep(0.02, 0.2, here.y)).mul(calm(here, 0.4))).mul(g.starlit.mul(p.starBrightness)).mul(thin) as never;
      },
    });
    group.add(cloud.object);

    return {
      object: group,
      reactive: { exposure, glow, way: milky, starlight: cloud.reactive.brightness },
      update(frame) {
        tick(ctx, g, frame);
        cloud.object.visible = g.starlit.value > 0.004 && presence.value > 1e-3;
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
        releaseSands(ctx);
      },
    };
  },
};
