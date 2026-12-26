import { BackSide, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry } from 'three/webgpu';
import { dot, float, floor, fract, length, max, mix, mrt, normalize, positionWorldDirection, pow, screenCoordinate, sin, smoothstep, sqrt, step, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { bakedNoise, clearFront, frameUniforms, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { airOf, as, releaseAir, type F, type V2, type V3 } from './air';
import { colorOf as skyColor, skyDirection } from './hours';
import { calmNode, rgb, skyLight } from './nodes';

const RAD = Math.PI / 180;

export const skySchema = z.object({
  /** Stars: how many of all places have one, their light, and how much they twinkle (0..1). */
  stars: z.object({ amount: z.number().min(0).max(1).default(0.5), light: z.number().min(0).default(1), twinkle: z.number().min(0).max(1).default(0.4) }).prefault({}),
  /** High thin cloud, lit from below before the sun is up: how much of the sky it covers, its light, how fast it drifts. */
  cloud: z.object({ cover: z.number().min(0).max(1).default(0.55), light: z.number().min(0).default(0.8), drift: z.number().default(0.004) }).prefault({}),
  /** The last thin moon, over the place where the sun will rise: degrees right and up, its radius (degrees), the share that is lit, light. */
  moon: z.object({ azimuth: z.number().default(18.5), elevation: z.number().default(12.5), size: z.number().positive().default(0.95), phase: z.number().min(0).max(1).default(0.07), light: z.number().min(0).default(1.6), ash: z.number().min(0).default(0.055), color: zColor.default('#fff0d8') }).prefault({}),
  /** The sun's disc: its radius (degrees) and light. */
  sun: z.object({ size: z.number().positive().default(0.85), light: z.number().min(0).default(7), color: zColor.default('#ffe2a8') }).prefault({}),
});
export type SkyParams = z.infer<typeof skySchema>;

const hash3 = (id: V3): V3 => as<V3>(fract(sin(vec3(dot(id, vec3(127.1, 311.7, 74.7)), dot(id, vec3(269.5, 183.3, 246.1)), dot(id, vec3(113.5, 271.9, 124.6)))).mul(43758.5453)));

/** Stars: two sizes in jittered cells of the sky, few bright and many faint. */
function stars(p: SkyParams, dir: V3): V3 {
  const layer = (density: number, cells: number, gain: number, steep: number): V3 => {
    const at = as<V3>(dir.mul(cells));
    const r = hash3(as<V3>(floor(at)));
    const off = as<F>(length(fract(at).sub(r.mul(0.6).add(0.2))));
    const there = step(1 - p.stars.amount * density, r.x);
    const blink = sin(as<F>(frameUniforms.time).mul(r.z.mul(2.2).add(0.8)).add(r.y.mul(40))).mul(p.stars.twinkle * 0.5).add(1 - p.stars.twinkle * 0.5);
    return as<V3>(mix(vec3(0.74, 0.84, 1.15), vec3(1.15, 0.94, 0.78), r.z).mul(there.mul(pow(r.y, steep)).mul(smoothstep(0.17, 0, off)).mul(blink).mul(gain)));
  };
  return as<V3>(layer(0.42, 310, 1.05, 4).add(layer(0.1, 120, 2.1, 2.6)).mul(p.stars.light));
}

/** Coordinates on a disc in the sky, 1 at its rim: right, up; and whether it is ahead at all. */
function onDisc(dir: V3, to: V3, right: V3, over: V3, radius: number): { x: F; y: F; rr: F; ahead: F } {
  const k = 1 / Math.sin(radius * RAD);
  const x = as<F>(dot(dir, right).mul(k));
  const y = as<F>(dot(dir, over).mul(k));
  return { x, y, rr: as<F>(x.mul(x).add(y.mul(y))), ahead: as<F>(step(0.5, dot(dir, to))) };
}

/** Thin high cloud in long ripples across the wind. */
function cloud(p: SkyParams, dir: V3, octaves: number): F {
  const up = as<F>(dir.y.max(0));
  const at = as<V2>(dir.xz.div(up.add(0.16)).mul(vec2(1.25, 2.3)));
  const slow = as<F>(frameUniforms.time).mul(p.cloud.drift);
  const bent = as<V2>(at.add(vec2(bakedNoise(vec3(at.mul(0.55), slow)), bakedNoise(vec3(at.mul(0.55), slow.add(9.3)))).mul(0.55)).add(vec2(slow.mul(3), 0)));
  let n = as<F>(bakedNoise(vec3(bent, slow.mul(1.4))).mul(0.62));
  n = as<F>(n.add(bakedNoise(vec3(bent.mul(vec2(2.1, 3.4)).add(3.7), slow.mul(2).add(5))).mul(0.34)));
  if (octaves > 2) n = as<F>(n.add(bakedNoise(vec3(bent.mul(vec2(4.7, 8.5)).add(8.1), slow.mul(3).add(9))).mul(0.17)));
  if (octaves > 3) n = as<F>(n.add(bakedNoise(vec3(bent.mul(vec2(11, 19)).add(1.3), slow.mul(4).add(2))).mul(0.08)));
  const edge = 0.42 - p.cloud.cover * 0.62;
  return as<F>(smoothstep(edge, edge + 0.75, n).mul(smoothstep(0.015, 0.12, up)));
}

/** The dome: gradient, glow, cloud, stars, the last of the moon, the sun. One draw call, after everything solid. */
export const skyLayer: ComponentFactory<SkyParams> = {
  type: 'dawnSky',
  version: 1,
  description: 'The sky from the last of the night to the morning: stars, a thin old moon, high cloud that takes fire, the sun.',
  schema: skySchema,
  async create(ctx, p) {
    const air = await airOf(ctx);
    const { u } = air;
    const own = { light: uniform(1), stars: uniform(1), cloud: uniform(1), presence: uniform(1) };
    const dir = as<V3>(normalize(positionWorldDirection));
    const hour = as<F>(u.hour);

    let color = skyLight(air, dir);
    const near = as<F>(max(dot(dir, u.sun), 0));
    const cover = as<F>(cloud(p, dir, ctx.quality.detail === 'low' ? 2 : 4).mul(own.cloud));
    // Lit from the place where the sun is: red from below at first, then gold, and at last white.
    const reach = pow(near, 3).mul(0.85).add(0.15);
    const fire = as<V3>(mix(u.color.middle, u.color.glow, reach.mul(smoothstep(0.04, 0.4, hour))).mul(1.18).add(as<V3>(u.color.key).mul(pow(near, 9).mul(0.3))));
    color = as<V3>(mix(color, fire, cover.mul(p.cloud.light)));
    const open = as<F>(cover.mul(0.9).oneMinus());

    const dark = as<F>(smoothstep(0.02, 0.62, hour).oneMinus());
    const high = smoothstep(0.035, 0.2, dir.y);
    color = as<V3>(color.add(stars(p, dir).mul(open.mul(open)).mul(dark.mul(dark)).mul(high).mul(own.stars)));

    // The old moon rises shortly before the sun and is lit from below, where the sun is.
    const to = skyDirection(p.moon.azimuth, p.moon.elevation);
    const right = skyDirection(p.moon.azimuth + 90, 0);
    const over = right.clone().cross(to);
    const m = onDisc(dir, rgb(to.x, to.y, to.z), rgb(right.x, right.y, right.z), rgb(over.x, over.y, over.z), p.moon.size);
    const face = smoothstep(0.94, 1.03, sqrt(m.rr)).oneMinus().mul(m.ahead);
    const cosine = 2 * p.moon.phase - 1;
    const sine = Math.sqrt(Math.max(0, 1 - cosine * cosine));
    const lit = smoothstep(-0.02, 0.2, m.x.mul(sine * 0.32).sub(m.y.mul(sine * 0.947)).add(sqrt(float(1).sub(m.rr).max(0)).mul(cosine)));
    const moonColor = as<V3>(uniform(skyColor(p.moon.color)));
    const moonThere = as<F>(smoothstep(0.35, 0.95, hour).mul(0.86).oneMinus());
    const moon = as<V3>(moonColor.mul(face.mul(lit.mul(p.moon.light).add(dark.mul(p.moon.ash))).mul(moonThere).mul(open)));
    color = as<V3>(color.add(moon));

    // The sun: a disc in the haze, brighter as it climbs out of it.
    const r = as<F>(sqrt(float(1).sub(near.mul(near)).max(0)).div(Math.sin(p.sun.size * RAD)));
    const disc = smoothstep(0.86, 1.06, r).oneMinus().mul(step(0.5, near)).mul(smoothstep(-0.012, 0.006, dir.y));
    const sun = as<V3>(uniform(skyColor(p.sun.color)).mul(disc.mul(p.sun.light).mul(u.risen).mul(cover.mul(0.5).oneMinus())));

    // A big clear lifts the light low over the horizon as its front arrives there.
    const flat = as<V3>(normalize(vec3(dir.x, 0, dir.z).add(vec3(0, 0, -1e-3))));
    const arrived = clearFront(as<V3>(frameUniforms.waveOrigin.add(flat.mul(560))));
    color = as<V3>(color.add(as<V3>(u.color.horizon).mul(arrived.mul(dir.y.max(0).mul(-9).exp()).mul(0.22))));
    color = as<V3>(color.mul(own.light).mul(calmNode(air, dir)).add(sun));
    // A grain finer than a shade of grey keeps the dark gradient from showing in bands.
    const grain = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)).sub(0.5).mul(0.0016);

    const material = new MeshBasicNodeMaterial();
    material.name = 'dawn sky';
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    material.colorNode = vec4(color.add(grain).max(0).mul(own.presence), 1);
    material.mrtNode = mrt({ emissive: vec4(sun.mul(0.5).add(moon.mul(0.35)).mul(own.presence), 1) });
    const dome = new Mesh(new SphereGeometry(2250, 48, 24), material);
    dome.renderOrder = -4;
    dome.frustumCulled = false;
    const group = new Group();
    group.add(dome);
    return {
      object: group,
      reactive: { light: own.light, stars: own.stars, cloud: own.cloud },
      setPresence(value) {
        own.presence.value = value;
      },
      dispose() {
        dome.geometry.dispose();
        material.dispose();
        releaseAir(ctx, air);
      },
    };
  },
};
