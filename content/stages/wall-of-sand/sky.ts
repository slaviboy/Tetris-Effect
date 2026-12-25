import { BackSide, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry, Vector3 } from 'three/webgpu';
import { cameraPosition, dot, exp, float, max, mix, mrt, normalize, positionWorld, pow, sin, smoothstep, vec3, vec4 } from 'three/tsl';
import { bakedNoise, dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { skyDirection } from './hours';
import { EYE, WIND, airOf, as, asShown, dustColor, f, lumpNode, releaseAir, tick, v3, type F, type V3 } from './shared';

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** Share of its light the sky keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.6),
  stars: z.number().int().min(0).max(20_000).default(3400),
  starBrightness: z.number().min(0).default(1.5),
  /** Long thin cloud high up, by day (0 = none). */
  cloud: z.number().min(0).max(2).default(0.55),
});
type Params = z.infer<typeof schema>;

const DOME = 1800;

/** Stars as they are: a few bright ones, many faint, thicker along a band. */
export function stars(count: number, seed = 19): { positions: Float32Array; sizes: Float32Array; colors: Float32Array } {
  const rnd = seeded(seed);
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const dir = new Vector3();
  const band = skyDirection(62, 34).normalize();
  const px = 1600 / 1410;
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 40; k++) {
      const front = rnd() < 0.75;
      skyDirection(front ? (rnd() * 2 - 1) * 56 : rnd() * 360, (Math.asin(rnd()) * 180) / Math.PI, dir);
      const off = dir.dot(band);
      if (rnd() < 0.3 + 0.7 * Math.exp(-((off / 0.2) ** 2))) break;
    }
    dir.multiplyScalar(1600).toArray(positions, i * 3);
    const bright = rnd() ** 6;
    const l = 0.16 + 1.7 * bright;
    const warm = rnd();
    const tint: readonly [number, number, number] = warm < 0.16 ? [1, 0.76, 0.54] : warm < 0.55 ? [0.94, 0.95, 1] : [0.66, 0.79, 1];
    colors.set([tint[0] * l, tint[1] * l, tint[2] * l], i * 3);
    sizes[i] = px * (1.25 + 2.1 * bright);
  }
  return { positions, sizes, colors };
}

/** The sky over the storm: a deep night with stars, a red morning, a blue day; and nothing but driving sand while the storm is here. */
export const skyLayer: ComponentFactory<Params> = {
  type: 'sandstormSky',
  version: 1,
  description: 'The sky over the desert: stars, the hours of the morning, thin high cloud, and the murk inside the storm.',
  schema,
  create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const group = new Group();
    const presence = floatUniform(1);
    const exposure = floatUniform(p.exposure);

    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const up = f(dir.y.clamp(-0.1, 1));
    let sky: V3 = v3(mix(u.color.low, u.color.upper, smoothstep(0.02, 0.24, up)));
    sky = v3(mix(sky, u.color.zenith, smoothstep(0.16, 0.62, up)));
    // Cirrus, drawn out along the wind high up.
    const over = v3(dir.div(max(up.add(0.16), 0.1)));
    const bow = f(bakedNoise(v3(vec3(over.x.mul(0.5), over.z.mul(0.5), 8.1))).mul(0.9));
    const fibre = (size: number, long: number, seed: number): F => {
      const run = f(over.x.mul(0.49).add(over.z.mul(0.87)).mul(size / long));
      const wide = f(over.x.mul(-0.87).add(over.z.mul(0.49)).add(bow).mul(size));
      return f(bakedNoise(v3(vec3(run.add(u.time.mul(0.003)), wide, seed))));
    };
    const field0 = f(bakedNoise(v3(vec3(over.x.mul(0.62), over.z.mul(0.62), 1.9))));
    const threads = f(fibre(3.1, 3.2, 0.4).mul(0.5).add(fibre(8.4, 5, 3.3).mul(0.34)).add(fibre(21, 7, 6.2).mul(0.2)));
    const veil = f(smoothstep(-0.08, 0.72, threads.add(field0.mul(0.75))).mul(smoothstep(0.05, 0.2, up)).mul(smoothstep(0.4, 0.95, up).oneMinus()));
    sky = v3(mix(sky, u.color.sun.mul(0.5).add(u.color.low.mul(0.4)), veil.mul(0.5 * p.cloud).mul(u.rising)));
    // The sun and the moon stand behind the viewer; who turns round finds a disc and its glow.
    const toward = f(dot(dir, u.light).max(0));
    sky = v3(sky.add(u.color.sun.mul(pow(toward, 400).mul(0.7).add(pow(toward, 14).mul(0.1)))));
    const disc = smoothstep(0.99962, 0.9998, toward);
    sky = v3(sky.add(u.color.sun.mul(disc.mul(2.4))));

    // Inside the storm: its billows roll by, the near ones fast, the far ones slowly.
    const ahead = f(max(dir.z.abs(), 0.3));
    const billow = (away: number, size: number, seed: number): F => {
      const at = v3(vec3(dir.x.div(ahead).mul(away).sub(u.blown.mul(WIND.x)), dir.y.div(ahead).mul(away * 1.5), u.boil.mul(1.4)).div(size).add(seed));
      const bend = vec3(bakedNoise(v3(at.mul(0.8))), bakedNoise(v3(at.mul(0.8).add(5.3))), 0).mul(0.4);
      return f(lumpNode(air, v3(at.add(bend))).x);
    };
    const bank = f(billow(190, 120, 1.37).mul(0.55).add(billow(90, 34, 4.6).mul(0.3)).add(bakedNoise(v3(vec3(dir.x.div(ahead).mul(9).sub(u.blown.mul(WIND.x * 0.1)), dir.y.div(ahead).mul(17), u.time.mul(0.1)))).mul(0.22)).add(0.05));
    const murk = v3(dustColor(air, dir).mul(bank.mul(1.5).add(0.3)));
    // Thin dust is gold in the light, before it is brown.
    sky = v3(mix(sky, u.color.murkLight.mul(0.62).add(u.color.sun.mul(0.13)).mul(up.mul(-0.5).add(1.1)), smoothstep(0.03, 0.34, u.dust).mul(0.8)));
    let flash: F = f(u.shine.mul(0.3).mul(bank.mul(0.8).add(0.7)));
    flash = f(flash.mul(smoothstep(-0.05, 0.3, dir.y).mul(0.6).add(0.4)));
    const thick = f(exp(u.dust.mul(u.dust).mul(-7)).oneMinus());
    sky = v3(mix(sky, murk.add(u.color.glow.mul(flash)), max(thick, smoothstep(0.004, -0.012, dir.y))));

    const side = f(smoothstep(0.15, 0.42, dir.x.abs()));
    const lit = v3(sky.mul(exposure).mul(mix(float(p.calm), 1, side)));
    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(asShown(lit).mul(presence), 1);
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    material.mrtNode = mrt({ emissive: vec4(u.color.sun.mul(disc).mul(0.6).mul(presence), 1) });
    const dome = new Mesh(new SphereGeometry(DOME, 48, 24), material);
    dome.position.set(EYE.x, EYE.y, EYE.z);
    dome.renderOrder = 900;
    dome.frustumCulled = false;
    dome.name = 'sky';
    group.add(dome);

    const field = stars(scaledCount(p.stars, ctx.quality.detail, ctx.quality.particles));
    const night = f(smoothstep(0.62, 0.1, u.day).mul(exp(u.dust.mul(-6))));
    const cloud = dotCloud({
      ...field,
      seed: 7,
      bloom: 0.25,
      renderOrder: -30,
      name: 'stars:particles',
      position: (d) => d.home as never,
      light: (d) => {
        const here = v3(normalize(d.home));
        // Near the horizon they tremble more and lose their light.
        const tremble = f(sin(as<F>(frameUniforms.time).mul(d.seed.mul(3).add(1.4)).add(d.seed.mul(90))).mul(0.5).add(0.5).mul(smoothstep(0.7, 0.05, here.y)).mul(0.5));
        const clear = smoothstep(0.0, 0.16, here.y);
        const middle = mix(0.45, 1, smoothstep(0.14, 0.4, here.x.abs()));
        return d.color.mul(tremble.oneMinus().mul(clear).mul(middle)).mul(night.mul(p.starBrightness)) as never;
      },
    });
    group.add(cloud.object);

    return {
      object: group,
      reactive: { exposure, starlight: cloud.reactive.brightness },
      update(frame) {
        tick(ctx, air, frame);
        cloud.object.visible = u.day.value < 0.62 && u.dust.value < 0.8;
      },
      setPresence(v) {
        presence.value = v;
        cloud.setPresence(v);
      },
      dispose() {
        cloud.dispose();
        dome.geometry.dispose();
        material.dispose();
        releaseAir(ctx);
      },
    };
  },
};
