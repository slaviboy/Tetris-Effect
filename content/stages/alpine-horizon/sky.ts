import { BackSide, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry, Vector3 } from 'three/webgpu';
import { cameraPosition, dot, float, max, mix, mrt, normalize, positionWorld, pow, sin, smoothstep, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, dotCloud, floatUniform, frameUniforms, scaledCount, seeded, towards, z, type ComponentFactory } from '@prismfall/sdk';
import { EYE, f, gapAt, moonDir, releaseValley, sideOf, sunDir, tick, v3, valleyOf, type F, type V3 } from './air';

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** Share of its light the sky keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.62),
  stars: z.number().int().min(0).max(20_000).default(8000),
  starBrightness: z.number().min(0).default(2.6),
  /** How much of the sky the high clouds take (0 = none). */
  cloud: z.number().min(0).max(2).default(1),
});
type Params = z.infer<typeof schema>;

const DOME = 1900;
const RAD = Math.PI / 180;
/** The pole of the Milky Way: the band itself leans over the picture from low at the left to high at the right. */
const MILKY = { azimuth: 128, up: 32 } as const;

/** Stars as they are: a few bright ones, many faint, and thicker along the Milky Way, which stands over the range. */
export function stars(count: number, seed = 23): { positions: Float32Array; sizes: Float32Array; colors: Float32Array } {
  const rnd = seeded(seed);
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const dir = new Vector3();
  const at = (azimuth: number, up: number, out: Vector3): Vector3 => out.set(Math.sin(azimuth * RAD) * Math.cos(up * RAD), Math.sin(up * RAD), -Math.cos(azimuth * RAD) * Math.cos(up * RAD));
  const pole = at(MILKY.azimuth, MILKY.up, new Vector3()).normalize();
  const px = 1600 / 1410;
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 40; k++) {
      at(rnd() < 0.78 ? (rnd() * 2 - 1) * 58 : rnd() * 360, Math.asin(rnd() * 0.98 + 0.02) / RAD, dir);
      const off = dir.dot(pole);
      if (rnd() < 0.24 + 0.76 * Math.exp(-((off / 0.17) ** 2))) break;
    }
    dir.multiplyScalar(1600).toArray(positions, i * 3);
    const bright = rnd() ** 6;
    const l = 0.15 + 1.75 * bright;
    const warm = rnd();
    const tint: readonly [number, number, number] = warm < 0.16 ? [1, 0.78, 0.56] : warm < 0.55 ? [0.95, 0.96, 1] : [0.68, 0.8, 1];
    colors.set([tint[0] * l, tint[1] * l, tint[2] * l], i * 3);
    sizes[i] = px * (1.45 + 2.9 * bright);
  }
  return { positions, sizes, colors };
}

/**
 * The sky over the range: stars, then the shadow of the earth sinking under a band of rose, then
 * high clouds that catch fire before the summits do and whiten in the morning.
 */
export const skyLayer: ComponentFactory<Params> = {
  type: 'alpineSky',
  version: 1,
  description: 'The sky over the mountains: stars, the band of rose before sunrise, high clouds in the first light, a clear morning.',
  schema,
  create(ctx, p) {
    const valley = valleyOf(ctx);
    const c = valley.light.color;
    const group = new Group();
    const presence = floatUniform(1);
    const exposure = floatUniform(p.exposure);
    /** The light that stands low over the ridges: the music lifts it slowly. */
    const glow = floatUniform(0);

    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const up = f(dir.y.clamp(-0.05, 1));
    // The earth's shadow: a blue-grey band on the horizon opposite the sun. It sinks as the sun rises.
    const edge = f(max(float(0.2).sub(valley.sunUp.add(7).max(0).mul(0.026)), -0.03));
    let sky: V3 = v3(mix(c.base, c.low, smoothstep(edge.sub(0.07), edge.add(0.06), up)));
    sky = v3(mix(sky, c.upper, smoothstep(edge.add(0.05), edge.add(0.27), up)));
    sky = v3(mix(sky, c.zenith, smoothstep(0.34, 0.86, up)));
    sky = v3(sky.mul(glow.mul(smoothstep(0.5, 0.05, up)).add(1)));

    const night = f(smoothstep(0.42, 0.06, valley.day));
    // The Milky Way: light of stars too faint to be seen one by one, with dark rifts of dust along its middle.
    const off = f(dot(dir, towards(MILKY.azimuth, f(float(MILKY.up)))).div(0.15));
    const milk = f(off.mul(off).negate().exp());
    const rift = f(smoothstep(-0.25, 0.35, bakedNoise(v3(dir.mul(5.2).add(3))).add(bakedNoise(v3(dir.mul(13).add(8))).mul(0.6)).add(off.abs().mul(0.5))));
    const grainy = f(bakedNoise(v3(dir.mul(31))).mul(0.35).add(0.9));
    sky = v3(sky.add(vec3(0.052, 0.056, 0.078).mul(milk.mul(rift.mul(0.75).add(0.25)).mul(grainy)).mul(night).mul(smoothstep(0.02, 0.28, up))));

    // High clouds: rows of small ones, drawn out by the wind, in fields with clear sky between.
    const over = v3(dir.div(max(up.add(0.1), 0.1)));
    const wind = vec3(valley.wind.x.div(5200), 0, valley.wind.y.div(5200));
    const q = v3(vec3(over.x, 0, over.z).add(wind));
    const bent = v3(q.add(vec3(bakedNoise(v3(q.mul(0.7).add(9.1))), 0, bakedNoise(v3(q.mul(0.7).add(2.7)))).mul(0.4)));
    const field = f(bakedNoise(v3(vec3(bent.x.mul(0.62), 1.7, bent.z.mul(0.8)))));
    const thread = (size: number, long: number, seed: number): F => f(bakedNoise(v3(vec3(bent.x.mul(0.94).add(bent.z.mul(0.34)).mul(size / long), seed, bent.z.mul(0.94).sub(bent.x.mul(0.34)).mul(size)))));
    const threads = f(thread(3.4, 2.6, 0.4).mul(0.5).add(thread(8.6, 3.4, 3.3).mul(0.36)).add(thread(20, 4.2, 6.2).mul(0.22)));
    const body = f(threads.add(field.mul(1.05)).sub(0.1));
    // The night is clear; the clouds come with the morning.
    const many = f(smoothstep(0.1, 0.4, valley.day).mul(0.8).add(0.2));
    const veil = f(smoothstep(0, 0.6, body).mul(smoothstep(0.1, 0.24, up)).mul(smoothstep(0.5, 0.98, up).oneMinus()).mul(many).mul(0.86 * p.cloud));
    const thick = f(smoothstep(0.1, 0.75, body));
    // The first sun comes from below: thin edges glow, thick middles stay in their own shade.
    const burn = f(mix(1, thick.mul(-0.7).add(1.15), smoothstep(12, 0, valley.sunUp)));
    // A QUAD draws them together, and opens one gap through which the light comes down on the range.
    const gap = gapAt(valley, dir);
    const shut = f(valley.sweep.mul(gap.oneMinus()));
    const lit = v3(mix(c.shade, c.cloud, burn.mul(thick.mul(-0.2).add(1)).mul(shut.mul(-0.45).add(1))).mul(gap.mul(0.6).add(1)));
    const closing = f(smoothstep(-0.35, 0.5, body).mul(smoothstep(0.06, 0.2, up)).mul(smoothstep(0.55, 1, up).oneMinus()).mul(0.8));
    sky = v3(mix(sky, lit, mix(veil, max(veil, closing), shut).mul(gap.mul(-0.6).add(1))));

    // The sun and the moon stand behind and beside the viewer; who turns round finds them.
    const sun = f(dot(dir, sunDir(valley)).max(0));
    const moon = f(dot(dir, moonDir(valley)).max(0));
    const sunDisc = f(smoothstep(0.99994, 0.99997, sun));
    const moonDisc = f(smoothstep(0.99994, 0.99996, moon));
    sky = v3(sky.add(c.sun.mul(pow(sun, 700).mul(0.8).add(pow(sun, 24).mul(0.18)).add(sunDisc.mul(3)))));
    sky = v3(sky.add(c.moon.mul(pow(moon, 900).mul(1.2).add(pow(moon, 40).mul(0.25)).add(moonDisc.mul(8)))));

    const shown = v3(sky.mul(exposure).mul(mix(float(p.calm), 1, sideOf(dir))));
    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(asShown(shown).mul(presence), 1);
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    material.mrtNode = mrt({ emissive: vec4(c.sun.mul(sunDisc).add(c.moon.mul(moonDisc)).mul(0.6).mul(presence), 1) });
    const dome = new Mesh(new SphereGeometry(DOME, 48, 24), material);
    dome.position.set(EYE.x, EYE.y, EYE.z);
    dome.renderOrder = 900;
    dome.frustumCulled = false;
    dome.name = 'sky';
    group.add(dome);

    const cloud = dotCloud({
      ...stars(scaledCount(p.stars, ctx.quality.detail, ctx.quality.particles)),
      seed: 7,
      bloom: 0.22,
      renderOrder: -30,
      name: 'stars:particles',
      position: (d) => d.home as never,
      light: (d) => {
        const here = v3(normalize(d.home));
        const tremble = f(sin(f(frameUniforms.time).mul(d.seed.mul(3).add(1.4)).add(d.seed.mul(90))).mul(0.5).add(0.5).mul(smoothstep(0.7, 0.05, here.y)).mul(0.5));
        const clear = smoothstep(0.03, 0.2, here.y);
        return d.color.mul(tremble.oneMinus().mul(clear).mul(mix(0.45, 1, sideOf(here)))).mul(night.mul(p.starBrightness)) as never;
      },
    });
    group.add(cloud.object);

    return {
      object: group,
      reactive: { exposure, glow, starlight: cloud.reactive.brightness },
      update(frame) {
        tick(ctx, valley, frame);
        cloud.object.visible = valley.day.value < 0.42;
      },
      setPresence(v) {
        presence.value = v;
        cloud.setPresence(v);
      },
      dispose() {
        cloud.dispose();
        dome.geometry.dispose();
        material.dispose();
        releaseValley(ctx);
      },
    };
  },
};

