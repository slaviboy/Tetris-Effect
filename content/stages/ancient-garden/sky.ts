import { BackSide, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { cameraPosition, cross, dot, float, max, mix, mrt, normalize, positionWorld, sin, smoothstep, sqrt, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, dotCloud, floatUniform, frameUniforms, scaledCount, starField, z, type ComponentFactory } from '@prismfall/sdk';
import { f, gardenOf, lampGlow, moonDir, releaseGarden, sideOf, sunDir, tick, v3, type F, type V3 } from './air';
import { MOON } from './hours';
import { EYE } from './place';

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** Share of its light the sky keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.62),
  stars: z.number().int().min(0).max(20_000).default(5200),
  starBrightness: z.number().min(0).default(1.7),
  cloud: z.number().min(0).max(2).default(1),
});
type Params = z.infer<typeof schema>;

const DOME = 1900;

/** The sky over the garden: stars and the thin moon of the month's last days, the first light behind the pagoda, a clear spring morning with a few high clouds. */
export const skyLayer: ComponentFactory<Params> = {
  type: 'gardenSky',
  version: 1,
  description: 'The sky over the garden from a night with a thin moon to a clear spring morning.',
  schema,
  create(ctx, p) {
    const g = gardenOf(ctx);
    const c = g.light.color;
    const group = new Group();
    const presence = floatUniform(1);
    const exposure = floatUniform(p.exposure);
    /** The light that stands over the trees: the music lifts it slowly. */
    const glow = floatUniform(0);

    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const up = f(dir.y.clamp(-0.05, 1));
    const toSun = sunDir(g);
    const sun = f(dot(dir, toSun).max(0));
    /** 1 towards where the sun is, 0 away from it: before sunrise only that side glows. */
    const toward = f(dot(normalize(vec3(dir.x, 0, dir.z)), normalize(vec3(toSun.x, 0, toSun.z))).mul(0.5).add(0.5).pow(3));
    const dawn = f(smoothstep(0.1, 0.3, g.day).mul(smoothstep(1, 0.66, g.day)));
    const reach = f(mix(float(1), toward.mul(1.05).add(0.22), dawn));

    let sky: V3 = v3(mix(c.upper, c.zenith, smoothstep(0.24, 0.8, up)));
    sky = v3(mix(sky, c.low, smoothstep(0.32, 0.07, up).mul(reach)));
    sky = v3(mix(sky, c.base, smoothstep(0.15, 0, up).mul(reach)));
    sky = v3(sky.mul(glow.mul(smoothstep(0.5, 0.05, up)).add(1)));
    const night = f(smoothstep(0.4, 0.05, g.day));

    // High thin clouds, combed by the wind.
    const over = v3(dir.div(max(up.add(0.09), 0.09)));
    const q = v3(vec3(over.x.add(g.wind.x.div(150)), 0, over.z.add(g.wind.y.div(150))));
    const field = f(bakedNoise(v3(vec3(q.x.mul(0.42), 4.4, q.z.mul(0.5)))));
    const bent = v3(q.add(vec3(field.mul(0.6), 0, field.mul(0.35))));
    const comb = (size: number, long: number, seed: number): F => f(bakedNoise(v3(vec3(bent.x.mul(0.8).add(bent.z.mul(0.6)).mul(size / long), seed, bent.z.mul(0.8).sub(bent.x.mul(0.6)).mul(size)))));
    const body = f(comb(1.5, 2.6, 1.4).mul(0.6).add(comb(4.6, 4.4, 3.3).mul(0.34)).add(comb(12, 5, 6.2).mul(0.17)).add(field.mul(0.6)).add(0.1));
    const veil = f(smoothstep(0.02, 0.7, body).mul(smoothstep(0.03, 0.14, up)).mul(smoothstep(0.1, 0.42, g.day).mul(0.75).add(0.25)).mul(0.72 * p.cloud));
    const thick = f(smoothstep(0.2, 0.8, body));
    const lit = v3(mix(c.cloud, c.shade, thick.mul(toward.oneMinus().mul(0.55).add(0.15))).add(c.sun.mul(sun.pow(12).mul(0.3))));
    sky = v3(mix(sky, lit, veil));

    // The sun, large in the mist while it is low.
    const shines = f(smoothstep(-3, 5, g.sunUp));
    const lowSun = f(smoothstep(24, 5, g.sunUp));
    const disc = f(smoothstep(mix(float(0.99985), 0.99958, lowSun), mix(float(0.99989), 0.99966, lowSun), sun));
    sky = v3(sky.add(c.sun.mul(sun.pow(700).mul(0.7).add(sun.pow(70).mul(0.22)).add(sun.pow(9).mul(0.085)).mul(shines).add(disc.mul(2.4)))));

    // The moon of the last days before the new one: a thin bow of light on the side where the sun will rise, the rest of it grey with the light of the earth.
    const toMoon = moonDir();
    const right = v3(normalize(cross(toMoon, vec3(0, 1, 0))));
    const above = v3(cross(right, toMoon));
    const size = Math.sin((MOON.wide * Math.PI) / 180);
    const [a, b] = [f(dot(dir, right).div(size)), f(dot(dir, above).div(size))];
    const r2 = f(a.mul(a).add(b.mul(b)));
    const ball = f(sqrt(max(r2.oneMinus(), 0)));
    const on = f(smoothstep(1, 0.93, r2).mul(smoothstep(0, 0.2, dot(dir, toMoon))));
    // Lit from below and from the left, and from behind: only the edge.
    const bow = f(smoothstep(0.02, 0.3, a.mul(-0.52).add(b.mul(-0.62)).add(ball.mul(-0.585))));
    const maria = f(bakedNoise(v3(vec3(a.mul(1.7), b.mul(1.7), 8.3))).mul(0.4).add(0.8));
    const moonLeft = f(smoothstep(0.62, 0.3, g.day));
    sky = v3(mix(sky, sky.mul(0.55).add(vec3(0.028, 0.036, 0.062).mul(maria)), on.mul(moonLeft).mul(0.85)));
    sky = v3(sky.add(vec3(1, 0.93, 0.8).mul(bow.mul(on).mul(2.3).mul(moonLeft))));
    const near = f(dot(dir, toMoon).max(0));
    sky = v3(sky.add(c.moon.mul(near.pow(900).mul(0.5).add(near.pow(60).mul(0.2)))));

    // Lantern light in the mist before it.
    sky = v3(sky.add(lampGlow(g, dir, f(float(120))).mul(f(g.mist.mul(0.016).add(0.006)).mul(0.6))));

    const shown = v3(sky.mul(exposure).mul(mix(float(p.calm), 1, sideOf(dir))));
    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(asShown(shown, 1.1).mul(presence), 1);
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    material.mrtNode = mrt({ emissive: vec4(c.sun.mul(disc).mul(0.5).add(vec3(1, 0.93, 0.8).mul(bow.mul(on).mul(moonLeft).mul(0.35))).mul(presence), 1) });
    const dome = new Mesh(new SphereGeometry(DOME, 48, 24), material);
    dome.position.set(EYE.x, EYE.y, EYE.z);
    dome.renderOrder = 900;
    dome.frustumCulled = false;
    dome.name = 'sky';
    group.add(dome);

    const cloud = dotCloud({
      ...starField(scaledCount(p.stars, ctx.quality.detail, ctx.quality.particles), { seed: 17, pole: { azimuth: 120, up: 24 } }),
      seed: 5,
      bloom: 0.2,
      renderOrder: -30,
      name: 'stars:particles',
      position: (d) => d.home as never,
      light: (d) => {
        const here = v3(normalize(d.home));
        const tremble = f(sin(f(frameUniforms.time).mul(d.seed.mul(3).add(1.4)).add(d.seed.mul(90))).mul(0.5).add(0.5).mul(smoothstep(0.7, 0.05, here.y)).mul(0.5));
        const behind = f(smoothstep(0.9995, 0.9992, dot(here, toMoon)));
        return d.color.mul(tremble.oneMinus().mul(smoothstep(0.06, 0.24, here.y)).mul(mix(0.45, 1, sideOf(here))).mul(behind)).mul(night.mul(p.starBrightness)) as never;
      },
    });
    group.add(cloud.object);

    return {
      object: group,
      reactive: { exposure, glow, starlight: cloud.reactive.brightness },
      update(frame) {
        tick(ctx, g, frame);
        cloud.object.visible = g.day.value < 0.4;
      },
      setPresence(v) {
        presence.value = v;
        cloud.setPresence(v);
      },
      dispose() {
        cloud.dispose();
        dome.geometry.dispose();
        material.dispose();
        releaseGarden(ctx);
      },
    };
  },
};
