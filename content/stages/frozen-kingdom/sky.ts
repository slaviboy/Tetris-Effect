import { BackSide, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { Fn, If, cameraPosition, dot, float, max, mix, mrt, normalize, positionWorld, pow, sin, smoothstep, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, dotCloud, floatUniform, frameUniforms, scaledCount, starField, towards, z, type ComponentFactory } from '@prismfall/sdk';
import { EYE, FACTS, f, gorgeOf, moonDir, releaseGorge, sideOf, sunDir, tick, v3, type F, type V3 } from './air';
import { auroraIn } from './aurora';

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** Share of its light the sky keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.55),
  stars: z.number().int().min(0).max(20_000).default(7000),
  starBrightness: z.number().min(0).default(2.4),
  aurora: z.number().min(0).max(3).default(1),
  /** How much of the sky the thin clouds take (0 = none). */
  cloud: z.number().min(0).max(2).default(1),
});
type Params = z.infer<typeof schema>;

const DOME = 1900;
/** The pole of the Milky Way: its band leans over the gap from the right wall to the left. */
const MILKY = { azimuth: -118, up: 36 } as const;

/**
 * The sky over the gorge: stars and the aurora; the first light over the far ridges, beside the dome;
 * a low sun with long thin clouds; a clear, cold blue.
 */
export const skyLayer: ComponentFactory<Params> = {
  type: 'iceSky',
  version: 1,
  description: 'The polar sky: stars, curtains of aurora that a QUAD breaks up, a sun that comes up low over the far ridges.',
  schema,
  create(ctx, p) {
    const g = gorgeOf(ctx);
    const c = g.light.color;
    const group = new Group();
    const presence = floatUniform(1);
    const exposure = floatUniform(p.exposure);
    /** The light that stands low over the ridges: the music lifts it slowly. */
    const glow = floatUniform(0);
    /** The aurora's light and pace, which the music leads. */
    const aurora = floatUniform(p.aurora);
    const pace = floatUniform(1);

    const dir = v3(normalize(positionWorld.sub(cameraPosition)));
    const up = f(dir.y.clamp(-0.05, 1));
    const sun = f(dot(dir, sunDir(g)).max(0));
    /** 1 towards where the sun is, 0 away from it: before sunrise only that side glows. */
    const toward = f(dot(normalize(vec3(dir.x, 0, dir.z)), towards(FACTS.sun, f(float(0)))).mul(0.5).add(0.5).pow(4));
    const dawn = f(smoothstep(0.1, 0.3, g.day).mul(smoothstep(1, 0.6, g.day)));
    const reach = f(mix(float(1), toward.mul(1.1).add(0.18), dawn));

    let sky: V3 = v3(mix(c.upper, c.zenith, smoothstep(0.26, 0.78, up)));
    sky = v3(mix(sky, c.low, smoothstep(0.3, 0.06, up).mul(reach)));
    sky = v3(mix(sky, c.base, smoothstep(0.13, -0.02, up).mul(reach)));
    sky = v3(sky.mul(glow.mul(smoothstep(0.5, 0.05, up)).add(1)));

    const night = f(smoothstep(0.4, 0.05, g.day));
    // The Milky Way, faint beside the aurora.
    const off = f(dot(dir, towards(MILKY.azimuth, f(float(MILKY.up)))).div(0.15));
    const milk = f(off.mul(off).negate().exp());
    const rift = f(smoothstep(-0.25, 0.35, bakedNoise(v3(dir.mul(5.2).add(3))).add(bakedNoise(v3(dir.mul(13).add(8))).mul(0.6)).add(off.abs().mul(0.5))));
    sky = v3(sky.add(vec3(0.036, 0.044, 0.066).mul(milk.mul(rift.mul(0.75).add(0.25))).mul(night).mul(smoothstep(0.02, 0.28, up))));

    // Long thin clouds that lie across the gap; the sun shines through them from behind.
    const over = v3(dir.div(max(up.add(0.07), 0.07)));
    const q = v3(vec3(over.x.add(g.wind.x.div(4200)), 0, over.z.add(g.wind.y.div(4200))));
    const field = f(bakedNoise(v3(vec3(q.x.mul(0.34), 4.4, q.z.mul(0.62)))));
    const thread = (size: number, long: number, seed: number): F => f(bakedNoise(v3(vec3(q.x.mul(size / long).add(field.mul(0.9)), seed, q.z.mul(size)))));
    const body = f(thread(1.9, 4.2, 1.4).mul(0.55).add(thread(5.6, 6, 3.3).mul(0.32)).add(thread(14, 7, 6.2).mul(0.16)).add(field.mul(0.75)).sub(0.06));
    const many = f(smoothstep(0.12, 0.42, g.day).mul(0.85).add(0.15));
    const veil = f(smoothstep(0.02, 0.62, body).mul(smoothstep(0.06, 0.16, up)).mul(smoothstep(0.95, 0.4, up)).mul(many).mul(0.72 * p.cloud));
    const thick = f(smoothstep(0.15, 0.75, body));
    const lit = v3(mix(c.cloud, c.shade, thick.mul(0.55).mul(toward.oneMinus().mul(0.6).add(0.4))).add(c.sun.mul(pow(sun, 14).mul(0.35))));
    sky = v3(mix(sky, lit, veil));

    // The sun: small, white-hot in the middle, in the glow of the cold air.
    const shines = f(smoothstep(-3, 5, g.sunUp));
    const disc = f(smoothstep(0.99986, 0.99992, sun));
    sky = v3(sky.add(c.sun.mul(pow(sun, 900).mul(0.9).add(pow(sun, 90).mul(0.26)).add(pow(sun, 10).mul(0.075)).mul(shines).add(disc.mul(4)))));
    const moon = f(dot(dir, moonDir(g)).max(0));
    const moonDisc = f(smoothstep(0.99994, 0.99996, moon));
    sky = v3(sky.add(c.moon.mul(pow(moon, 900).mul(1.2).add(pow(moon, 40).mul(0.25)).add(moonDisc.mul(8)))));

    const curtains = ctx.quality.detail === 'low' ? 2 : 3;
    const lights = Fn(() => {
      const sum = vec3(0, 0, 0).toVar();
      // By day nothing of it is worked out.
      If(g.aurora.greaterThan(0.002), () => {
        sum.assign(auroraIn(g, dir, curtains));
      });
      return sum;
    })();
    sky = v3(sky.add(v3(lights).mul(veil.mul(-0.5).add(1))));

    const shown = v3(sky.mul(exposure).mul(mix(float(p.calm), 1, sideOf(dir))));
    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(asShown(shown, 1.1).mul(presence), 1);
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    material.mrtNode = mrt({ emissive: vec4(c.sun.mul(disc).add(c.moon.mul(moonDisc)).mul(0.6).mul(presence), 1) });
    const dome = new Mesh(new SphereGeometry(DOME, 48, 24), material);
    dome.position.set(EYE.x, EYE.y, EYE.z);
    dome.renderOrder = 900;
    dome.frustumCulled = false;
    dome.name = 'sky';
    group.add(dome);

    const cloud = dotCloud({
      ...starField(scaledCount(p.stars, ctx.quality.detail, ctx.quality.particles), { seed: 41, pole: MILKY }),
      seed: 9,
      bloom: 0.22,
      renderOrder: -30,
      name: 'stars:particles',
      position: (d) => d.home as never,
      light: (d) => {
        const here = v3(normalize(d.home));
        const tremble = f(sin(f(frameUniforms.time).mul(d.seed.mul(3).add(1.4)).add(d.seed.mul(90))).mul(0.5).add(0.5).mul(smoothstep(0.7, 0.05, here.y)).mul(0.5));
        return d.color.mul(tremble.oneMinus().mul(smoothstep(0.03, 0.2, here.y)).mul(mix(0.45, 1, sideOf(here)))).mul(night.mul(p.starBrightness)) as never;
      },
    });
    group.add(cloud.object);

    return {
      object: group,
      reactive: { exposure, glow, starlight: cloud.reactive.brightness, aurora, pace },
      update(frame) {
        g.auroraGain = Math.max(0, aurora.value);
        g.auroraPace = Math.max(0, pace.value);
        tick(ctx, g, frame);
        cloud.object.visible = g.day.value < 0.4;
      },
      onGameEvent(e) {
        if (e.kind === 'clear' && (e.lines >= 4 || e.perfectClear)) g.quadAge = 0;
      },
      setPresence(v) {
        presence.value = v;
        cloud.setPresence(v);
      },
      dispose() {
        cloud.dispose();
        dome.geometry.dispose();
        material.dispose();
        releaseGorge(ctx);
      },
    };
  },
};
