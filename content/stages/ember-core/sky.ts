import { BackSide, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { cameraPosition, dot, float, length, max, mix, mrt, normalize, positionWorld, pow, sin, smoothstep, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, dotCloud, floatUniform, frameUniforms, scaledCount, starField, towards, z, type ComponentFactory } from '@prismfall/sdk';
import { HEARTH, f, glowIn, releaseVolcano, sideOf, sunDir, tick, v3, volcanoOf, type F, type V3, type Volcano } from './air';
import { CAMERA, SUN } from './place';

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** Share of its light the sky keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.6),
  stars: z.number().int().min(0).max(20_000).default(5200),
  starBrightness: z.number().min(0).default(2.2),
  /** How much of the glow of the lava the clouds catch. */
  glow: z.number().min(0).max(4).default(1),
});
type Params = z.infer<typeof schema>;

const DOME = 1900;
/** Metres the clouds hang over the viewer: low enough that the fountains light them from below. */
const CEILING = 230;
/** The pole of the Milky Way. */
const MILKY = { azimuth: 62, up: 28 } as const;

/** How thick the clouds are in a direction, 0 (a gap) .. 1; and where on the ceiling one looks, in metres. */
function cloudsIn(g: Volcano, dir: V3): { readonly thick: F; readonly at: V3 } {
  const over = v3(dir.div(max(dir.y.add(0.045), 0.05)).mul(CEILING));
  const q = v3(vec3(over.x.add(g.wind.x).div(520), 0.7, over.z.add(g.wind.y).div(390)));
  const n = f(bakedNoise(q).mul(0.62).add(bakedNoise(v3(q.mul(2.7).add(3.1))).mul(0.34)).add(bakedNoise(v3(q.mul(6.9).add(7.7))).mul(0.17)));
  const edge = f(float(0.62).sub(g.clouds.mul(1.05)));
  return { thick: f(smoothstep(edge, edge.add(0.62), n)), at: over };
}

/** The sky over the valley: stars and low clouds that glow over the fountains; dawn, whose pink stands opposite the sun; a clear morning. */
export const skyLayer: ComponentFactory<Params> = {
  type: 'eruptionSky',
  version: 1,
  description: 'The sky over a new volcano: stars, low clouds lit red from below by its fountains, dawn and a clear morning.',
  schema,
  create(ctx, p) {
    const g = volcanoOf(ctx);
    const c = g.light.color;
    const group = new Group();
    group.name = 'sky';
    const presence = floatUniform(1);
    const exposure = floatUniform(p.exposure);
    /** The red in the clouds: the music lifts it slowly. */
    const glow = floatUniform(p.glow);

    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const up = f(dir.y.clamp(-0.05, 1));
    /** 1 on the side of the sun, 0 opposite it. */
    const side = f(dot(normalize(vec3(dir.x, 0, dir.z)), towards(SUN, f(float(0)))).mul(0.5).add(0.5));
    const dawn = f(smoothstep(0.24, 0.5, g.day).mul(smoothstep(0.95, 0.66, g.day)));

    let sky: V3 = v3(mix(c.upper, c.zenith, smoothstep(0.24, 0.75, up)));
    sky = v3(mix(sky, c.low, smoothstep(0.34, 0.09, up)));
    sky = v3(mix(sky, c.base, smoothstep(0.1, -0.01, up)));
    // On the sun's side dawn is yellow, not pink.
    sky = v3(sky.add(c.sun.mul(side.pow(4)).mul(dawn).mul(smoothstep(0.5, 0, up)).mul(0.22)));

    const { thick, at } = cloudsIn(g, dir);
    const veil = f(thick.mul(smoothstep(0.02, 0.09, up)));
    const body = f(smoothstep(0.35, 1, thick));
    const lit = v3(mix(c.cloud, c.shade, body.mul(0.65)).add(c.sun.mul(side.pow(3)).mul(0.1)));
    // From below: strongest right over the vents, out to the sides it falls off as light does.
    const off = f(length(at.xz.sub(vec2(HEARTH[0], HEARTH[2] - CAMERA[2]))).div(CEILING));
    const under = v3(v3(g.above).mul(f(float(1).div(off.mul(off).add(1)).pow(1.15))).mul(thick.mul(0.75).add(0.12)).mul(glow).mul(1.15));
    sky = v3(mix(sky, lit, veil.mul(0.9)).add(under.mul(smoothstep(0.01, 0.12, up))));
    sky = v3(sky.add(glowIn(g, dir, f(float(1500))).mul(0.16)));

    const sun = f(dot(dir, sunDir(g)).max(0));
    const shines = f(smoothstep(-2, 4, g.sunUp));
    const disc = f(smoothstep(0.99985, 0.99992, sun));
    sky = v3(sky.add(c.sun.mul(pow(sun, 700).mul(0.8).add(pow(sun, 60).mul(0.2)).add(pow(sun, 8).mul(0.06)).add(disc.mul(4))).mul(shines)));

    const shown = v3(sky.mul(exposure).mul(mix(float(p.calm), 1, sideOf(dir, 8, 24))));
    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(asShown(shown, 1.08).mul(presence), 1);
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    material.mrtNode = mrt({ emissive: vec4(c.sun.mul(disc).mul(0.5).mul(presence), 1) });
    const dome = new Mesh(new SphereGeometry(DOME, 48, 24), material);
    dome.position.set(...CAMERA);
    dome.renderOrder = 900;
    dome.frustumCulled = false;
    dome.name = 'sky';
    group.add(dome);

    const night = f(smoothstep(0.42, 0.08, g.day));
    const cloud = dotCloud({
      ...starField(scaledCount(p.stars, ctx.quality.detail, ctx.quality.particles), { seed: 29, pole: MILKY }),
      seed: 9,
      bloom: 0.2,
      renderOrder: -30,
      name: 'stars:particles',
      position: (d) => d.home as never,
      light: (d) => {
        const here = v3(normalize(d.home));
        const tremble = f(sin(f(frameUniforms.time).mul(d.seed.mul(3).add(1.4)).add(d.seed.mul(90))).mul(0.5).add(0.5).mul(smoothstep(0.7, 0.05, here.y)).mul(0.55));
        const clear = f(cloudsIn(g, here).thick.mul(1.5).oneMinus().max(0));
        return d.color.mul(tremble.oneMinus().mul(clear).mul(smoothstep(0.03, 0.2, here.y)).mul(mix(0.45, 1, sideOf(here)))).mul(night.mul(p.starBrightness)) as never;
      },
    });
    group.add(cloud.object);

    return {
      object: group,
      reactive: { exposure, glow, starlight: cloud.reactive.brightness },
      update(frame) {
        tick(ctx, g, frame);
        cloud.object.visible = g.day.value < 0.44;
      },
      setPresence(v) {
        presence.value = v;
        cloud.setPresence(v);
      },
      dispose() {
        cloud.dispose();
        dome.geometry.dispose();
        material.dispose();
        releaseVolcano(ctx);
      },
    };
  },
};
