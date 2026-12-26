import { BackSide, Group, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, SRGBColorSpace, SphereGeometry, TextureLoader } from 'three/webgpu';
import { acos, cameraPosition, cross, dot, exp, float, max, mix, mrt, normalize, positionWorld, sin, smoothstep, sqrt, texture, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, dotCloud, floatUniform, frameUniforms, scaledCount, starField, z, type ComponentFactory } from '@prismfall/sdk';
import { dawned, f, lampGlow, mistColour, moonDir, releaseWood, sideOf, sunDir, throughSky, tick, v3, v4, woodOf, type F, type V3 } from './air';
import { EYE, MOON } from './place';

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** Share of its light the sky keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.6),
  stars: z.number().int().min(0).max(20_000).default(2600),
  /** Thin clouds before the moon. */
  cloud: z.number().min(0).max(2).default(1),
});
type Params = z.infer<typeof schema>;

const DOME = 1900;
const MOON_FILE = '/content/shared/textures/full-moon.webp';

/** The sky over the wood: a full moon behind mist and thin cloud, with the coloured ring such air draws round it; later the sun at the same place. */
export const skyLayer: ComponentFactory<Params> = {
  type: 'veilSky',
  version: 2,
  description: 'The sky over the drowned wood: the full moon with its ring in the mist, then a low sun and a clear morning.',
  schema,
  async create(ctx, p) {
    const g = woodOf(ctx);
    const c = g.light.color;
    const group = new Group();
    const presence = floatUniform(1);
    const exposure = floatUniform(p.exposure);
    const starlight = floatUniform(1);
    const url = ctx.assets.url(MOON_FILE);
    const map = url ? await new TextureLoader().loadAsync(url) : null;
    if (map) {
      map.colorSpace = SRGBColorSpace;
      map.minFilter = LinearMipmapLinearFilter;
    }

    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const up = f(dir.y.clamp(-0.05, 1));
    let sky: V3 = v3(mix(c.upper, c.zenith, smoothstep(0.05, 0.55, up)));

    // Thin high clouds, drawn out by the wind.
    const over = v3(dir.div(max(up.add(0.1), 0.1)));
    const q = v3(vec3(over.x.add(g.wind.x.div(120)), 2.2, over.z.add(g.wind.y.div(120))));
    const slow = f(bakedNoise(v3(vec3(q.x.mul(0.5), 7.1, q.z.mul(0.42)))));
    const bent = v3(q.add(vec3(slow.mul(0.55), 0, slow.mul(0.4))));
    const strand = (size: number, long: number, seed: number): F => f(bakedNoise(v3(vec3(bent.x.mul(size / long), seed, bent.z.mul(size)))));
    const body = f(strand(1.3, 2.4, 3.4).mul(0.62).add(strand(3.9, 3, 5.7).mul(0.36)).add(strand(9.5, 3.4, 8.8).mul(0.18)).add(slow.mul(0.45)));
    const cloud = f(smoothstep(-0.06, 0.62, body).mul(smoothstep(0.02, 0.1, up)).mul(p.cloud));

    const toMoon = moonDir();
    const toSun = sunDir(g);
    const near = f(dot(dir, toMoon).clamp(-1, 1));
    const angle = f(acos(near).mul(180 / Math.PI));
    const night = f(dawned(g).oneMinus());

    // Clouds take the light of the moon or of the sun that stands behind them.
    const behind = f(mix(near.max(0).pow(28), f(dot(dir, toSun).max(0)).pow(16), dawned(g)));
    const lit = v3(c.halo.mul(behind.mul(1.05).add(0.12)).add(c.mist.mul(0.7)).add(c.sun.mul(dawned(g).mul(behind).mul(0.08))));
    sky = v3(mix(sky, lit, cloud.mul(0.66)));

    // The moon's disc, and the ring that the droplets of mist draw round it: white, then a brown edge, then faint colours.
    const right = v3(normalize(cross(toMoon, vec3(0, 1, 0))));
    const above = v3(cross(right, toMoon));
    const size = Math.sin((MOON.wide * Math.PI) / 180);
    const [a, b] = [f(dot(dir, right).div(size)), f(dot(dir, above).div(size))];
    const r2 = f(a.mul(a).add(b.mul(b)));
    const on = f(smoothstep(1.06, 0.9, r2).mul(smoothstep(0, 0.2, near)));
    // It stands upright in the picture; now, in the evening, its left side leans down.
    const [cos1, sin1] = [Math.cos(-0.5), Math.sin(-0.5)];
    const spot = vec2(a.mul(cos1).sub(b.mul(sin1)), a.mul(sin1).add(b.mul(cos1)));
    const face = map ? v3(v4(texture(map, spot.mul(0.5).add(0.5).clamp(0.004, 0.996))).rgb) : v3(vec3(0.6));
    const ball = f(sqrt(max(r2.oneMinus(), 0)).mul(0.16).add(0.84));
    const clear = f(cloud.mul(-0.5).add(1).mul(night));
    const ring = (at: number, wide: number): F => f(exp(angle.sub(at).div(wide).pow(2).negate()));
    const reach = (deg: number): F => f(float(1).div(angle.div(deg).pow(3).add(1)));
    const aureole = v3(vec3(reach(3.3), reach(3), reach(2.8)).mul(0.24));
    const second = v3(vec3(ring(6.5, 1), ring(5.6, 0.95), ring(4.9, 0.9)).mul(0.035));
    const halo = v3(aureole.add(second).mul(vec3(0.86, 0.94, 1.12)).mul(night).mul(cloud.mul(0.55).add(0.75)).mul(g.glow));

    // The sun: a pale disc while the mist hides it, too bright to look at later.
    const sun = f(dot(dir, toSun).max(0));
    const shines = f(smoothstep(-2, 3, g.sunUp));
    const disc = f(smoothstep(0.99978, 0.99985, sun).mul(shines));
    const sunGlow = v3(c.sun.mul(sun.pow(900).mul(0.5).add(sun.pow(90).mul(0.13)).add(sun.pow(14).mul(0.04)).mul(shines)));

    const seen = throughSky(g, up);
    // What the mist lets through of the sky. The light itself gets through a good deal further than what is dark.
    let out = v3(mix(mistColour(g, dir), sky, seen));
    const bright = f(seen.pow(0.4));
    out = v3(mix(out, face.pow(1.25).mul(vec3(3, 3.15, 3.35)).mul(ball), on.mul(clear).mul(bright)));
    out = v3(out.add(halo.mul(bright)).add(sunGlow.mul(bright)).add(c.heart.mul(disc).mul(bright).mul(1.6)));
    out = v3(out.add(lampGlow(g, dir, f(float(160)))));

    const shown = v3(out.mul(exposure).mul(mix(float(p.calm), 1, sideOf(dir))));
    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(asShown(shown, 1.08).mul(presence), 1);
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    material.mrtNode = mrt({ emissive: vec4(face.mul(on.mul(clear).mul(0.22)).add(c.heart.mul(disc).mul(0.4)).mul(presence), 1) });
    const dome = new Mesh(new SphereGeometry(DOME, 48, 24), material);
    dome.position.set(EYE.x, EYE.y, EYE.z);
    dome.renderOrder = 900;
    dome.frustumCulled = false;
    dome.name = 'sky';
    group.add(dome);

    const stars = dotCloud({
      ...starField(scaledCount(p.stars, ctx.quality.detail, ctx.quality.particles), { seed: 41, pole: { azimuth: 150, up: 44 } }),
      seed: 8,
      bloom: 0.15,
      renderOrder: -100,
      name: 'stars:particles',
      position: (d) => d.home as never,
      light: (d) => {
        const here = v3(normalize(d.home));
        const tremble = f(sin(f(frameUniforms.time).mul(d.seed.mul(2.4).add(1.2)).add(d.seed.mul(90))).mul(0.3).add(0.7));
        // Only high over the mist, and none where the moon outshines them.
        const free = f(smoothstep(0.17, 0.42, here.y).mul(smoothstep(0.985, 0.86, dot(here, toMoon))));
        return d.color.mul(tremble.mul(free).mul(night).mul(starlight).mul(mix(0.45, 1, sideOf(here)))) as never;
      },
    });
    group.add(stars.object);

    return {
      object: group,
      reactive: { exposure, glow: g.glow, starlight },
      update(frame) {
        tick(ctx, g, frame);
        stars.object.visible = g.day.value < 0.36;
      },
      setPresence(v) {
        presence.value = v;
        stars.setPresence(v);
      },
      dispose() {
        stars.dispose();
        dome.geometry.dispose();
        material.dispose();
        map?.dispose();
        releaseWood(ctx);
      },
    };
  },
};
