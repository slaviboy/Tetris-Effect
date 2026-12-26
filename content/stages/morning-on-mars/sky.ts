import { BackSide, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { cameraPosition, cos, dot, float, length, max, mix, mrt, normalize, positionWorld, sin, smoothstep, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, dotCloud, floatUniform, frameUniforms, scaledCount, starField, towards, z, type ComponentFactory } from '@prismfall/sdk';
import { calm, f, marsOf, releaseMars, skyIn, sunDir, tick, v3, type F } from './air';
import { EYE } from './place';

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** Share of its light the sky keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.5),
  stars: z.number().int().min(0).max(20_000).default(6500),
  starBrightness: z.number().min(0).default(2.2),
  /** How strongly the high clouds shine. */
  pearl: z.number().min(0).max(3).default(1),
});
type Params = z.infer<typeof schema>;

const DOME = 1900;
/** The band of the Milky Way leans from the right wall of the canyon to the left. */
const MILKY = { azimuth: 128, up: 30 } as const;
/** The morning star of Mars is the earth, and close beside it one sees the moon. Degrees to the right and up. */
export const EARTH = { azimuth: -27.5, up: 15.6 } as const;
export const MOON = { azimuth: -27.22, up: 15.74 } as const;

/**
 * The sky of Mars: stars and the earth as the morning star, thin high clouds that shine like
 * mother-of-pearl long before sunrise, a small white sun in a blue glow, and by day dust the colour of
 * butterscotch.
 */
export const skyLayer: ComponentFactory<Params> = {
  type: 'marsSky',
  version: 1,
  description: 'The sky of Mars: stars, the earth as the morning star, clouds of mother-of-pearl that flush at a QUAD, a small sun in a blue glow.',
  schema,
  create(ctx, p) {
    const g = marsOf(ctx);
    const c = g.light.color;
    const group = new Group();
    group.name = 'sky';
    const presence = floatUniform(1);
    const exposure = floatUniform(p.exposure);
    const pearl = floatUniform(p.pearl);
    /** The light that stands low over the canyon: the music lifts it slowly. */
    const glow = floatUniform(0);

    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const up = f(dir.y.clamp(-0.05, 1));
    let sky = v3(skyIn(g, dir).mul(glow.mul(smoothstep(0.5, 0.05, up)).add(1)));

    const night = f(smoothstep(0.42, 0.06, g.day));
    const off = f(dot(dir, towards(MILKY.azimuth, f(float(MILKY.up)))).div(0.17));
    const milk = f(off.mul(off).negate().exp());
    const rift = f(smoothstep(-0.25, 0.4, bakedNoise(v3(dir.mul(5.2).add(3))).add(bakedNoise(v3(dir.mul(13).add(8))).mul(0.6)).add(off.abs().mul(0.5))));
    sky = v3(sky.add(vec3(0.03, 0.036, 0.062).mul(milk.mul(rift.mul(0.75).add(0.25))).mul(night).mul(smoothstep(0.02, 0.28, up))));

    // Clouds of ice, far higher than any on earth: long threads in bundles, and waves that run across them.
    const over = v3(dir.div(max(up.add(0.09), 0.09)));
    const along = f(over.x.mul(0.94).add(over.z.mul(0.34)).add(g.drift.mul(0.006)));
    const across = f(over.z.mul(0.94).sub(over.x.mul(0.34)).add(g.drift.mul(0.0016)));
    const patch = f(bakedNoise(v3(vec3(along.mul(0.3), 3.7, across.mul(0.44)))));
    const bend = f(bakedNoise(v3(vec3(along.mul(0.8).add(5), 1.1, across.mul(1.1)))).mul(0.3));
    const thread = (long: number, wide: number, seed: number): F => f(bakedNoise(v3(vec3(along.add(bend).div(long), seed, across.add(bend.mul(0.6)).div(wide)))));
    const strands = f(thread(1.9, 0.38, 1.2).mul(0.6).add(thread(0.72, 0.13, 4.1).mul(0.44)).add(thread(0.27, 0.046, 7.7).mul(0.3)));
    const waved = f(smoothstep(-0.05, 0.4, bakedNoise(v3(vec3(along.mul(1.1), 8.8, across.mul(1.5))))));
    const waves = f(sin(along.mul(0.35).add(across).add(bend.mul(0.7)).mul(66).add(thread(0.5, 0.3, 2.4).mul(4))).mul(waved).mul(0.17));
    const body = f(strands.add(patch.mul(0.62)).add(waves).add(0.06));
    const veil = f(smoothstep(-0.02, 0.66, body).mul(smoothstep(0.09, 0.22, up)).mul(smoothstep(1.02, 0.55, up)));
    // Every thickness has a colour of its own, as on the inside of a shell: they follow the edges.
    const turn = f(body.mul(1.55).add(patch.mul(0.7)).add(up.mul(1.2)).add(g.drift.mul(0.012)).mul(2 * Math.PI));
    // Rose, gold, sea green, blue, violet, and round again.
    const shell = v3(vec3(cos(turn), cos(turn.sub(2.07)), cos(turn.sub(3.77))).mul(vec3(0.44, 0.36, 0.32)).add(vec3(0.55, 0.48, 0.78)));
    const colour = v3(mix(c.cloud.mul(smoothstep(-0.1, 0.9, body).mul(0.5).add(0.6)), shell, g.flush.mul(0.42).add(smoothstep(0.75, 0.2, g.day).mul(0.42))));
    const bright = f(g.pearl.mul(pearl).mul(g.flush.mul(0.95).add(1)).mul(0.62));
    const dusk = f(dot(dir, sunDir(g)).mul(0.5).add(0.5).pow(3).mul(0.75).add(0.4));
    sky = v3(mix(sky, colour, veil.mul(bright).mul(dusk).min(0.85)));

    // The sun is a third smaller than ours, and white.
    const sun = v3(sunDir(g));
    const off0 = f(length(dir.sub(sun)));
    const disc = f(smoothstep(0.0046, 0.0034, off0).mul(smoothstep(-0.4, 0.6, g.sunUp)));
    // Close round it the dust shines white.
    const gleam = f(float(0.00003).div(off0.mul(off0).add(0.00006)).mul(smoothstep(-0.4, 0.6, g.sunUp)));
    sky = v3(sky.add(vec3(1, 0.98, 0.94).mul(disc.mul(4).add(gleam.mul(0.9)))));
    const star = (at0: { readonly azimuth: number; readonly up: number }, size: number): F => {
      const d = f(length(dir.sub(towards(at0.azimuth, f(float(at0.up))))));
      return f(smoothstep(size * 1.25, size * 0.45, d).add(float(size * size * 0.35).div(d.mul(d).add(size * size))));
    };
    const early = f(smoothstep(0.5, 0.24, g.day));
    const planets = v3(vec3(0.62, 0.82, 1.25).mul(star(EARTH, 0.0012)).mul(2.6).add(vec3(1, 0.95, 0.85).mul(star(MOON, 0.0006)).mul(0.9)).mul(early));
    sky = v3(sky.add(planets));

    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(asShown(v3(sky.mul(exposure).mul(calm(dir, p.calm))), 1.08).mul(presence), 1);
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    material.mrtNode = mrt({ emissive: vec4(vec3(1, 0.96, 0.9).mul(disc.mul(0.9).add(gleam.mul(0.12))).add(planets.mul(0.25)).mul(presence), 1) });
    const dome = new Mesh(new SphereGeometry(DOME, 48, 24), material);
    dome.position.set(...EYE);
    dome.renderOrder = 900;
    dome.frustumCulled = false;
    dome.name = 'sky';
    group.add(dome);

    const cloud = dotCloud({
      ...starField(scaledCount(p.stars, ctx.quality.detail, ctx.quality.particles), { seed: 77, pole: MILKY }),
      seed: 5,
      bloom: 0.2,
      renderOrder: -30,
      name: 'stars:particles',
      position: (d) => d.home as never,
      light: (d) => {
        // The air is so thin that they hardly tremble.
        const here = v3(normalize(d.home));
        const tremble = f(sin(f(frameUniforms.time).mul(d.seed.mul(2).add(0.7)).add(d.seed.mul(90))).mul(0.5).add(0.5).mul(smoothstep(0.5, 0.05, here.y)).mul(0.35));
        return d.color.mul(tremble.oneMinus().mul(smoothstep(0.03, 0.2, here.y)).mul(calm(here, 0.4))).mul(night.mul(p.starBrightness)) as never;
      },
    });
    group.add(cloud.object);

    return {
      object: group,
      reactive: { exposure, glow, pearl, starlight: cloud.reactive.brightness },
      update(frame) {
        tick(ctx, g, frame);
        cloud.object.visible = g.day.value < 0.43;
      },
      onGameEvent(e) {
        if (e.kind === 'clear' && (e.lines >= 4 || e.perfectClear)) g.quadAge = 0;
      },
      setPresence(v) {
        presence.value = v;
        g.presence.value = v;
        cloud.setPresence(v);
      },
      dispose() {
        cloud.dispose();
        dome.geometry.dispose();
        material.dispose();
        releaseMars(ctx);
      },
    };
  },
};
