import { AdditiveBlending, BackSide, Color, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry, type Node } from 'three/webgpu';
import {
  Fn,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  clamp,
  exp,
  float,
  max,
  mix,
  modelWorldMatrix,
  mx_cell_noise_float,
  mx_noise_float,
  normalize,
  positionLocal,
  positionWorld,
  screenCoordinate,
  sin,
  smoothstep,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { dotCloud, floatUniform, noBloom, scaledCount, seeded, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { DEG, direction } from './optics';
import { altitudeNode, azimuthFromNode, cast, type F, type V3 } from './opticsNodes';
import { nightUndone, quietNode, release, skyNode, softNode, sundog, tick, veilNode, zWorld } from './shared';

const schema = zWorld.extend({
  /** Frost smoke lying on the horizon: its height (degrees) and how thick it is. */
  bank: z.object({ height: z.number().positive().default(1.7), strength: z.number().min(0).max(1).default(0.8) }).prefault({}),
  /** The southern aurora, low and dim at the edges of the night: brightness, height of its foot (degrees), length of its rays (degrees), azimuth (degrees) from which it shows, and its colours. */
  aurora: z
    .object({
      strength: z.number().min(0).default(0.2),
      foot: z.number().default(4.2),
      rays: z.number().positive().default(5.2),
      from: z.number().default(20),
      low: zColor.default('#35e6a6'),
      high: zColor.default('#8d5cff'),
    })
    .prefault({}),
  stars: z
    .object({
      count: z.number().int().min(0).max(20_000).default(4200),
      brightness: z.number().min(0).default(1),
      twinkle: z.number().min(0).max(1).default(0.4),
      /** Stars in the two Magellanic Clouds, misty patches only the southern sky has. */
      clouds: z.number().int().min(0).max(4000).default(620),
    })
    .prefault({}),
  /** Amplitude of the dither against banding in the dark gradient. */
  dither: z.number().min(0).default(0.0011),
});
type Params = z.infer<typeof schema>;

/** Far enough for no parallax, inside the camera's reach. */
const SPHERE = 880;

/** Homes, sizes and colours of the stars: a third of them in the strip of sky the game shows, the rest all round. Exported for the test. */
export function placeStars(count: number, clouds: number, seed: number): { positions: Float32Array; sizes: Float32Array; colors: Float32Array } {
  const rand = seeded(seed);
  const n = count + clouds;
  const positions = new Float32Array(n * 3);
  const sizes = new Float32Array(n);
  const colors = new Float32Array(n * 3);
  const d: [number, number, number] = [0, 0, 0];
  const pixel = (SPHERE * 2 * Math.tan(21 * DEG)) / 1080;
  const patches = [
    [-33, 12.5, 3.1, 1.7],
    [30.5, 15, 1.7, 1.1],
  ] as const;
  for (let i = 0; i < n; i++) {
    let light: number;
    let size: number;
    if (i < count) {
      if (rand() < 0.62) direction((rand() - 0.5) * 108, Math.asin(rand() * Math.sin(27 * DEG)) / DEG, d);
      else direction(rand() * 360, Math.asin(rand()) / DEG, d);
      // Few bright ones, very many faint.
      const m = rand() ** 6;
      light = 0.2 + 2.4 * m;
      size = 1.25 + 1.9 * m;
    } else {
      const [az, el, rx, ry] = patches[i % 3 === 0 ? 1 : 0]!;
      const r = Math.sqrt(-2 * Math.log(1 - 0.98 * rand())) * 0.62;
      const a = rand() * 2 * Math.PI;
      direction(az + (Math.cos(a) * r * rx) / Math.cos(el * DEG), el + Math.sin(a) * r * ry + Math.cos(a) * r * 0.5, d);
      light = 0.1 + 0.16 * rand();
      size = 1.2;
    }
    for (let c = 0; c < 3; c++) positions[i * 3 + c] = d[c]! * SPHERE;
    sizes[i] = size * pixel;
    const warm = rand();
    const tone = i >= count ? [0.8, 0.88, 1] : warm < 0.7 ? [0.72, 0.84, 1] : warm < 0.9 ? [1, 0.96, 0.9] : [1, 0.8, 0.6];
    for (let c = 0; c < 3; c++) colors[i * 3 + c] = tone[c]! * light;
  }
  return { positions, sizes, colors };
}

/**
 * The sky over the ice: the hour's colours, the moon or the sun as a soft disc in the haze, the
 * display's own faint light, a bank of frost smoke along the horizon, and by night the stars with
 * the Magellanic Clouds and a low aurora australis. It carries the settings all layers share.
 */
export const sky: ComponentFactory<Params> = {
  type: 'sundogSky',
  version: 1,
  description: 'Sundog Coast: moonlit to sunlit polar sky with the soft light of the halo display, stars, low aurora and frost smoke on the horizon. Holds the light, colours and arcs all layers share.',
  schema,
  create(ctx, p) {
    const s = sundog(ctx, p);
    const { u } = s;
    const time = cast<F>(ctx.uniforms.time);
    const own = { presence: floatUniform(1), glow: floatUniform(1), display: floatUniform(1), aurora: floatUniform(1), stars: floatUniform(1) };
    const group = new Group();

    const v = cast<V3>(normalize(positionWorld.sub(cameraPosition)));
    const linear = (hex: string): Node<'vec3'> => {
      const c = new Color(hex);
      return vec3(c.r, c.g, c.b);
    };

    const color = Fn(() => {
      const e = altitudeNode(v).toVar();
      const az = azimuthFromNode(v, s.nodes.dir).toVar();
      const quiet = quietNode(v, s).toVar();
      const c = skyNode(v, s).mul(own.glow).toVar();

      // The aurora: two folded curtains whose rays lean and run, brighter where a fold turns edge-on.
      let lights: V3 = cast<V3>(vec3(0, 0, 0));
      for (let k = 0; k < 2; k++) {
        const slow = time.mul(0.021 + k * 0.008);
        const fold = mx_noise_float(vec3(az.mul(0.055), k * 9.3, slow)).add(mx_noise_float(vec3(az.mul(0.17), k * 6.1 + 5, slow.mul(2))).mul(0.3));
        const foot = fold.mul(3.6).add(p.aurora.foot + k * 2.6);
        const bent = az.add(mx_noise_float(vec3(az.mul(0.21), k * 5.1 + 2, slow.mul(2.6))).mul(5));
        // Broad sheets with fine rays in them.
        const ray = clamp(mx_noise_float(vec3(bent.mul(0.5), k * 3.7, time.mul(0.08))).mul(0.6).add(mx_noise_float(vec3(bent.mul(1.9), k * 2.9 + 8, time.mul(0.14))).mul(0.42)).add(0.5), 0, 1);
        const patch = smoothstep(-0.12, 0.5, mx_noise_float(vec3(az.mul(0.04).add(slow.mul(0.6)), k * 7.7 + 4, slow.mul(0.8))));
        const up = e.sub(foot);
        const body = smoothstep(-0.9, 0.9, up).mul(exp(max(up, 0).div(ray.mul(0.9).add(0.5).mul(-p.aurora.rays)))).mul(ray.mul(0.95).add(0.2));
        const tone = mix(linear(p.aurora.low), linear(p.aurora.high), smoothstep(0.6, 7, up));
        lights = cast<V3>(lights.add(tone.mul(body.mul(patch).mul(k === 0 ? 1 : 0.6))));
      }
      const beside = smoothstep(p.aurora.from, p.aurora.from + 12, az.abs());
      c.addAssign(lights.mul(beside.mul(p.aurora.strength).mul(u.aurora).mul(own.aurora)));

      // The display, as far as it is too fine to see as glints.
      c.addAssign(softNode(v, s).mul(veilNode(v, s)).mul(own.display.mul(p.soft.light)));

      // Frost smoke over the far leads hides the foot of the sky.
      const lumps = mx_noise_float(vec3(az.mul(0.07).add(time.mul(0.003)), 3.3, time.mul(0.011)))
        .mul(0.8)
        .add(mx_noise_float(vec3(az.mul(0.31).add(time.mul(0.012)), 8.1, time.mul(0.02))).mul(0.36))
        .add(mx_noise_float(vec3(az.mul(0.8).add(time.mul(0.03)), e.mul(0.7), time.mul(0.05))).mul(0.1));
      const top = max(lumps.add(0.75), 0.15).mul(p.bank.height);
      const inside = float(1).sub(smoothstep(top.mul(-0.1), top.mul(1.5), e)).mul(p.bank.strength);
      c.assign(mix(c, cast<V3>(u.bank).mul(quiet), inside));

      const n = mx_cell_noise_float(vec3(screenCoordinate.xy, 3)).add(mx_cell_noise_float(vec3(screenCoordinate.xy.add(vec2(17.3, 41.9)), 11)));
      return max(c.add(n.sub(1).mul(p.dither)), 0);
    })() as unknown as V3;

    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(color.mul(nightUndone()).mul(own.presence), 1);
    material.transparent = true;
    // Light on black: the ground has already covered what lies in front of it (the depth test).
    material.blending = AdditiveBlending;
    material.vertexNode = Fn(() => {
      const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(modelWorldMatrix.mul(vec4(positionLocal, 1))));
      return vec4(clip.x, clip.y, clip.w, clip.w);
    })();
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    noBloom(material);
    const dome = new Mesh(new SphereGeometry(SPHERE, 64, 32), material);
    dome.renderOrder = -20;
    dome.frustumCulled = false;
    dome.name = 'sundog:sky';
    group.add(dome);

    const count = scaledCount(p.stars.count, ctx.quality.detail, Math.min(1.2, ctx.quality.particles));
    const placed = placeStars(count, count > 0 ? scaledCount(p.stars.clouds, ctx.quality.detail, Math.min(1.2, ctx.quality.particles)) : 0, 23);
    const stars = dotCloud({
      ...placed,
      seed: 5,
      minPixels: 1.25,
      dimAtFloor: false,
      bloom: 0.1,
      // The scene fog ends long before the sky.
      haze: { color: '#000000', density: 1e-7 },
      renderOrder: -19,
      name: 'sundog:stars:particles',
      light: (d, at) => {
        const w = cast<V3>(normalize(at.sub(cameraPosition)));
        const e = altitudeNode(w);
        // Low stars shimmer, and the frost smoke takes the lowest.
        const low = float(1).sub(smoothstep(2, 24, e));
        const beat = sin(time.mul(d.seed.mul(5).add(2.4)).add(d.seed.mul(91))).mul(sin(time.mul(d.seed.mul(2.3).add(1.1)).add(d.seed.mul(37))));
        const shimmer = beat.mul(low.mul(0.6).add(0.25)).mul(p.stars.twinkle).add(1);
        return d.color.mul(shimmer).mul(smoothstep(1.2, 7, e)).mul(quietNode(w, s)).mul(u.stars).mul(own.stars).mul(p.stars.brightness) as never;
      },
    });
    group.add(stars.object);

    return {
      object: group,
      reactive: { glow: own.glow, display: own.display, aurora: own.aurora, stars: own.stars },
      update(frame) {
        tick(s, ctx, frame);
        stars.object.visible = stars.count > 0 && frame.presence > 1e-3 && u.stars.value > 0.004;
      },
      setPresence(v) {
        own.presence.value = v;
        stars.setPresence(v);
      },
      dispose() {
        dome.geometry.dispose();
        material.dispose();
        stars.dispose();
        release(ctx, s);
      },
    };
  },
};
