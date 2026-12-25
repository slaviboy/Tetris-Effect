import { BackSide, Group, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, SRGBColorSpace, SphereGeometry, TextureLoader, type Node } from 'three/webgpu';
import { cameraPosition, cross, dot, float, max, mix, mrt, normalize, positionWorld, sin, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, dotCloud, floatUniform, frameUniforms, scaledCount, starField, z, type ComponentFactory } from '@prismfall/sdk';
import { eveOf, f, lampGlow, moonDir, moonOut, releaseEve, sideOf, tick, v2, v3, type F, type V3 } from './air';
import { MOON } from './hours';
import { EYE } from './place';

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** Share of its light the sky keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.6),
  stars: z.number().int().min(0).max(20_000).default(6400),
  starBrightness: z.number().min(0).default(2),
  moon: z.number().min(0).max(4).default(1),
});
type Params = z.infer<typeof schema>;

const DOME = 1900;
const MOON_MAP = '/content/shared/textures/full-moon.webp';

/** The winter sky in the north: snow clouds, stars and a full moon, and at noon the earth's own shadow under a belt of rose. */
export const skyLayer: ComponentFactory<Params> = {
  type: 'christmasSky',
  version: 1,
  description: 'The sky of a winter night in the far north: snow clouds that open, stars, a full moon, and the rose belt over the shadow of the earth at noon.',
  schema,
  async create(ctx, p) {
    const g = eveOf(ctx);
    const c = g.light.color;
    const group = new Group();
    const presence = floatUniform(1);
    const exposure = floatUniform(p.exposure);
    /** The light that stands over the mountains: the music lifts it slowly. */
    const glow = floatUniform(0);
    const url = ctx.assets.url(MOON_MAP);
    if (!url) throw new Error('full-moon.webp is missing');
    const map = await new TextureLoader().loadAsync(url);
    map.colorSpace = SRGBColorSpace;
    map.minFilter = LinearMipmapLinearFilter;

    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const up = f(dir.y.clamp(-0.05, 1));
    let sky: V3 = v3(mix(c.upper, c.zenith, smoothstep(0.3, 0.82, up)));
    sky = v3(mix(sky, c.low, smoothstep(0.36, 0.13, up)));
    sky = v3(mix(sky, c.base, smoothstep(0.125, 0.03, up)));
    sky = v3(sky.mul(glow.mul(smoothstep(0.5, 0.05, up)).add(1)));

    // ---- The moon: a photograph of it, with the light it throws into the cold air
    const toMoon = moonDir();
    const right = v3(normalize(cross(toMoon, vec3(0, 1, 0))));
    const above = v3(cross(right, toMoon));
    const size = Math.sin((MOON.wide * Math.PI) / 180);
    // A little turned, as it stands in the north.
    const [a0, b0] = [f(dot(dir, right).div(size)), f(dot(dir, above).div(size))];
    const [co, si] = [Math.cos(0.42), Math.sin(0.42)];
    const [a, b] = [f(a0.mul(co).add(b0.mul(si))), f(b0.mul(co).sub(a0.mul(si)))];
    const r2 = f(a.mul(a).add(b.mul(b)));
    const disc = f(smoothstep(1, 0.95, r2).mul(smoothstep(0, 0.2, dot(dir, toMoon))));
    const face = texture(map, v2(vec2(a, b).mul(0.5).add(0.5)).clamp(0, 1)) as unknown as Node<'vec4'>;
    const shine = f(moonOut(g).mul(p.moon));
    // By day it is a pale disc in the rose; at night it is the brightest thing there is.
    const dark = f(smoothstep(0.95, 0.35, g.day));
    const moonlight = v3(face.rgb.pow(1.35).mul(vec3(1, 0.965, 0.88)).mul(mix(float(1.7), 4.6, dark)));
    const near = f(dot(dir, toMoon).max(0));
    sky = v3(sky.add(c.moon.mul(near.pow(1400).mul(0.85).add(near.pow(130).mul(0.34)).add(near.pow(16).mul(0.14))).mul(shine).mul(dark.mul(0.75).add(0.25))));
    sky = v3(mix(sky, sky.mul(0.3).add(moonlight), disc.mul(shine.min(1)).mul(smoothstep(0.95, 0.6, g.overcast))));

    // ---- Clouds: the snow falls out of them; when they open, rags of them drift past the moon
    const over = v3(dir.div(max(up.add(0.16), 0.16)));
    const q = v3(vec3(over.x.add(g.wind.x.div(210)), 0, over.z.add(g.wind.y.div(210))));
    const n1 = f(bakedNoise(v3(vec3(q.x.mul(0.62), 2.2, q.z.mul(0.62)))));
    const n2 = f(bakedNoise(v3(vec3(q.x.mul(1.9).add(n1.mul(0.5)), 5.1, q.z.mul(1.9)))));
    const n3 = f(bakedNoise(v3(vec3(q.x.mul(5.2), 7.7, q.z.mul(5.2)))));
    const body = f(n1.mul(0.62).add(n2.mul(0.34)).add(n3.mul(0.14)));
    const thick = f(smoothstep(mix(float(0.34), -1.1, g.overcast), mix(float(0.95), -0.2, g.overcast), body).mul(smoothstep(-0.02, 0.1, up).mul(0.55).add(0.45)));
    const halo = v3(c.moon.mul(near.pow(26).mul(0.9).add(near.pow(5).mul(0.12))).mul(g.overcast.mul(-0.86).add(1)));
    const cloud = v3(mix(c.shade, c.cloud, smoothstep(-0.5, 0.6, body)).add(halo));
    sky = v3(mix(sky, cloud, thick.mul(0.94)));

    // Snowed in, sky and land are one: the same grey all round.
    sky = v3(mix(sky, mix(c.shade, c.cloud, 0.5), g.overcast.mul(smoothstep(0.3, 0.02, up)).mul(0.95)));
    // Lamplight in the snow before it.
    sky = v3(sky.add(lampGlow(g, dir, f(float(260)))));

    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(asShown(v3(sky.mul(exposure).mul(mix(float(p.calm), 1, sideOf(dir)))), 1.1).mul(presence), 1);
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    material.mrtNode = mrt({ emissive: vec4(moonlight.mul(disc).mul(thick.oneMinus()).mul(shine).mul(dark).mul(0.09).mul(presence), 1) });
    const dome = new Mesh(new SphereGeometry(DOME, 48, 24), material);
    dome.position.set(EYE.x, EYE.y, EYE.z);
    dome.renderOrder = 900;
    dome.frustumCulled = false;
    dome.name = 'sky';
    group.add(dome);

    const night = f(smoothstep(0.62, 0.3, g.day));
    const stars = dotCloud({
      ...starField(scaledCount(p.stars, ctx.quality.detail, ctx.quality.particles), { seed: 24, pole: { azimuth: 150, up: 18 } }),
      seed: 12,
      bloom: 0.25,
      renderOrder: -30,
      name: 'stars:particles',
      position: (d) => d.home as never,
      light: (d) => {
        const here = v3(normalize(d.home));
        const tremble: F = f(sin(f(frameUniforms.time).mul(d.seed.mul(3.2).add(1.6)).add(d.seed.mul(90))).mul(0.5).add(0.5).mul(smoothstep(0.7, 0.05, here.y)).mul(0.55));
        // The moon outshines what stands near it.
        const free = f(smoothstep(0.9995, 0.93, dot(here, toMoon)).mul(moonOut(g)));
        return d.color.mul(tremble.oneMinus().mul(smoothstep(0.05, 0.22, here.y)).mul(mix(0.45, 1, sideOf(here))).mul(free)).mul(night.mul(p.starBrightness)) as never;
      },
    });
    group.add(stars.object);

    return {
      object: group,
      reactive: { exposure, glow, starlight: stars.reactive.brightness },
      update(frame) {
        tick(ctx, g, frame);
        stars.object.visible = g.day.value < 0.62 && g.overcast.value < 0.97;
      },
      setPresence(v) {
        presence.value = v;
        stars.setPresence(v);
      },
      dispose() {
        stars.dispose();
        dome.geometry.dispose();
        material.dispose();
        map.dispose();
        releaseEve(ctx);
      },
    };
  },
};
