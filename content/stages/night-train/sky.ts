import { AdditiveBlending, BackSide, Color, Group, Mesh, MeshBasicNodeMaterial, SphereGeometry, Vector3 } from 'three/webgpu';
import { abs, cameraPosition, dot, exp, float, length, max, mix, mrt, normalize, pow, positionWorld, screenCoordinate, sin, smoothstep, step, texture, vec2, vec3, vec4 } from 'three/tsl';
import { dotCloud, environmentUniforms, floatUniform, scaledCount, seeded, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { skyDirection } from './hours';
import { clamp01, smooth } from './maths';
import { as, asShown, inSight, lineOf, releaseLine, tick, type F, type V3, type V4 } from './shared';

const schema = z.object({
  /** Times the light of the whole sky. */
  exposure: z.number().min(0).default(1),
  /** How much of its light the sky keeps straight behind the board. */
  calm: z.number().min(0).max(1).default(0.55),
  /** Long high cloud, lit by the moon and later from below by the sun (0 = none). */
  cloud: z.number().min(0).max(2).default(0.8),
  stars: z.number().int().min(0).max(20_000).default(2600),
  /** Stars of the Milky Way, which rises from the right-hand horizon. */
  dust: z.number().int().min(0).max(20_000).default(4600),
  starSize: z.number().positive().default(1.25),
  starBrightness: z.number().min(0).default(1.8),
  /** The Milky Way's course: a point on the horizon and a point it climbs to (degrees right, degrees up), and its width in degrees. */
  way: z.object({ from: z.tuple([z.number(), z.number()]).default([37, -2]), to: z.tuple([z.number(), z.number()]).default([8, 46]), width: z.number().positive().default(7.5) }).prefault({}),
  /** The moon is a disc of dots too: how many, its apparent radius in degrees, its light. */
  moonDots: z.number().int().min(0).max(8000).default(1700),
  moonRadius: z.number().positive().max(6).default(2.1),
  moonBrightness: z.number().min(0).default(0.55),
  moonColor: zColor.default('#fff0d6'),
  sunBrightness: z.number().min(0).default(1),
});
type Params = z.infer<typeof schema>;

/** How far away the stars and the moon are drawn: nearly at the edge of what the camera sees. */
const DOME = 1500;

/** The dark plains of the moon: where they lie on its face (−1..1), how wide, how dark. */
const MARIA: readonly (readonly [number, number, number, number])[] = [
  [-0.26, 0.42, 0.27, 0.75],
  [0.21, 0.38, 0.17, 0.8],
  [0.4, 0.1, 0.22, 0.85],
  [0.7, 0.27, 0.1, 0.8],
  [0.62, -0.1, 0.15, 0.65],
  [0.42, -0.25, 0.1, 0.6],
  [-0.62, 0.16, 0.24, 0.7],
  [-0.5, -0.1, 0.22, 0.55],
  [-0.52, -0.42, 0.11, 0.75],
  [-0.2, -0.36, 0.18, 0.6],
];

/** How bright the full moon's face is at a place on it (x right, y up, −1..1): its plains, and a rim a little softer. */
export function moonFace(x: number, y: number): number {
  const r2 = x * x + y * y;
  if (r2 > 1) return 0;
  let dark = 0;
  for (const [mx, my, w, k] of MARIA) dark = Math.max(dark, k * Math.exp(-((x - mx) ** 2 + (y - my) ** 2) / (w * w)));
  return (1 - 0.72 * dark) * (1 - 0.2 * r2 * r2);
}

/**
 * The plane of the moon's face, and how much narrower it is drawn in it: a lens stretches what stands
 * far from the middle of a picture, away from the middle, and a moon that stays there all night would
 * be an egg. `away` points from the middle of the view (straight ahead) to the moon.
 */
export function moonPlane(moon: Vector3): { away: Vector3; across: Vector3; narrow: number } {
  const narrow = Math.min(1, Math.max(0.2, -moon.z));
  const away = new Vector3(0, 0, 1).addScaledVector(moon, -moon.z);
  if (away.lengthSq() < 1e-8) away.set(1, 0, 0);
  away.normalize();
  return { away, across: moon.clone().cross(away).normalize(), narrow };
}

/** Stars, the Milky Way and the moon: positions on the dome, and what each dot is. */
export function starField(counts: { stars: number; dust: number; moon: number }, p: Pick<Params, 'way' | 'moonRadius' | 'starSize'>, moonAt: readonly [number, number]) {
  const rnd = seeded(61);
  const gauss = (): number => Math.sqrt(-2 * Math.log(Math.max(1e-6, rnd()))) * Math.cos(Math.PI * 2 * rnd());
  const n = counts.stars + counts.dust + counts.moon;
  const positions = new Float32Array(n * 3);
  const sizes = new Float32Array(n);
  const colors = new Float32Array(n * 3);
  /** Kind (0 star, 1 dust, 2 moon), twinkle, how early it appears as the sky clears. */
  const extra = new Float32Array(n * 4);
  const dir = new Vector3();
  const moon = skyDirection(moonAt[0], moonAt[1]);
  const cosMoon = Math.cos((p.moonRadius * 1.25 * Math.PI) / 180);
  /** One pixel at 1080 lines, on the dome. */
  const px = DOME / 1410;
  let at = 0;
  const put = (d: Vector3, size: number, r: number, g: number, b: number, kind: number, x: number, y: number): void => {
    d.clone().multiplyScalar(DOME).toArray(positions, at * 3);
    sizes[at] = size;
    colors.set([r, g, b], at * 3);
    extra.set([kind, x, y, 0], at * 4);
    at++;
  };
  // Most of the stars stand where the window looks; the rest fill the sky for whoever turns around.
  for (let i = 0; i < counts.stars; i++) {
    do {
      const front = rnd() < 0.72;
      const az = front ? (rnd() * 2 - 1) * 52 : rnd() * 360 - 180;
      const up = front ? Math.asin(Math.sin(0.66) * rnd()) : Math.asin(rnd());
      skyDirection(az, (up * 180) / Math.PI - 1, dir);
    } while (dir.dot(moon) > cosMoon);
    const bright = Math.pow(rnd(), 5);
    const warm = rnd();
    const l = 0.2 + bright * 1.5;
    const tint: readonly [number, number, number] = warm < 0.16 ? [1, 0.74, 0.5] : warm < 0.5 ? [0.92, 0.95, 1] : [0.6, 0.76, 1];
    put(dir, px * (1.25 + bright * 2.1) * p.starSize, tint[0] * l, tint[1] * l, tint[2] * l, 0, 0.2 + rnd() * 0.8, rnd());
  }
  // The Milky Way: a band around a great circle, with a dark rift along its middle.
  const from = skyDirection(p.way.from[0], p.way.from[1]);
  const to = skyDirection(p.way.to[0], p.way.to[1]);
  const pole = from.clone().cross(to).normalize();
  const side = pole.clone().cross(from).normalize();
  const width = (p.way.width * Math.PI) / 180;
  for (let i = 0; i < counts.dust; i++) {
    const along = -0.35 + rnd() * 2.1;
    let off = gauss() * 0.55;
    const rift = 0.16 + 0.1 * Math.sin(along * 7.3) + 0.06 * Math.sin(along * 19.1);
    if (Math.abs(off - rift) < 0.13 && rnd() < 0.8) off += off > rift ? 0.22 : -0.22;
    dir.copy(from).multiplyScalar(Math.cos(along)).addScaledVector(side, Math.sin(along)).addScaledVector(pole, off * width).normalize();
    const l = (0.1 + 0.3 * Math.pow(rnd(), 3)) * Math.exp(-off * off * 0.7);
    const warm = rnd() < 0.3;
    put(dir, px * (1.1 + rnd() * 0.7), (warm ? 0.95 : 0.5) * l, (warm ? 0.72 : 0.66) * l, (warm ? 0.6 : 1) * l, 1, 0.3, rnd());
  }
  // The moon: dots spread evenly over its face, brighter where it is.
  const right = new Vector3(0, 1, 0).cross(moon).normalize().negate();
  const up = moon.clone().cross(right).normalize().negate();
  const radius = Math.tan((p.moonRadius * Math.PI) / 180);
  const { away, narrow } = moonPlane(moon);
  const place = new Vector3();
  for (let i = 0; i < counts.moon; i++) {
    const r = Math.sqrt((i + 0.5) / counts.moon) * 0.99;
    const a = i * 2.399963;
    const x = r * Math.cos(a) + (rnd() - 0.5) * 0.012;
    const y = r * Math.sin(a) + (rnd() - 0.5) * 0.012;
    place.copy(right).multiplyScalar(x * radius).addScaledVector(up, y * radius);
    dir.copy(moon).add(place).addScaledVector(away, place.dot(away) * (narrow - 1));
    const l = moonFace(x, y);
    put(dir, (DOME * radius * 3.5) / Math.sqrt(counts.moon), l, l, l, 2, 0, 0);
  }
  return { positions, sizes, colors, extra, count: at };
}

/**
 * The night sky and the morning: a dome graded by the hour, a band of long cloud, stars that stand
 * still while the land goes by, the Milky Way, a moon made of dots at the left and the sun that
 * rises at the right.
 */
export const skyLayer: ComponentFactory<Params> = {
  type: 'nightTrainSky',
  version: 1,
  description: 'The sky over Night Train: graded by the hour, with long cloud, stars, the Milky Way, a dotted moon and the rising sun.',
  schema,
  async create(ctx, p) {
    const line = await lineOf(ctx);
    const { u } = line;
    const group = new Group();
    const presence = floatUniform(1);
    const exposure = floatUniform(p.exposure);
    const cloud = floatUniform(p.cloud);
    const time = as<F>(ctx.uniforms.time);

    // ---- The dome
    const dir = as<V3>(normalize(positionWorld.sub(cameraPosition)));
    const up = as<F>(dir.y.clamp(-0.12, 1));
    const flat = as<V3>(normalize(vec3(dir.x, 0, dir.z)));
    const sunFlat = as<V3>(normalize(vec3(u.sun.x, 0, u.sun.z)));
    const angle = as<F>(abs(dir.x.div(max(dir.z.negate(), 0.05))));
    const sunward = as<F>(dot(flat, sunFlat).max(0));
    let sky = as<V3>(mix(u.color.horizon, u.color.middle, smoothstep(0.0, 0.15, up)));
    sky = as<V3>(mix(sky, u.color.zenith, smoothstep(0.09, 0.4, up)));
    // Below the horizon, where the land has ended, there is only air.
    sky = as<V3>(mix(sky, u.color.haze, smoothstep(0.0005, -0.006, dir.y)));
    // Under the sun the horizon burns; the glow lies low and wide.
    const burn = pow(sunward, 7).mul(exp(up.max(0).mul(-10))).mul(0.95);
    sky = as<V3>(mix(sky, u.color.glow, burn.mul(smoothstep(-0.008, 0.002, dir.y).mul(0.6).add(0.4))));
    // Long cloud: two sets of drifts drawn out along the horizon, thinning towards it and overhead.
    const across = dir.x.div(max(dir.z.abs(), 0.2));
    const band = up.max(0).mul(3.2);
    const drift = time.mul(0.0011);
    const c1 = as<V4>(texture(line.map, vec2(across.mul(0.16).add(drift), band.mul(0.7).add(0.13))).level(float(0))).w;
    const c2 = as<V4>(texture(line.map, vec2(across.mul(0.43).add(drift.mul(1.7)), band.mul(1.9).add(across.mul(0.05)))).level(float(0))).w;
    const veil = smoothstep(0.02, 0.62, c1.mul(0.7).add(c2.mul(0.42)).add(0.12))
      .mul(smoothstep(0.015, 0.07, up))
      .mul(smoothstep(0.4, 0.16, up))
      .mul(cloud)
      .mul(float(1).sub(u.clearing.mul(0.85)));
    const nearMoon = pow(dot(dir, u.moon).max(0), 90).mul(0.55).add(pow(dot(dir, u.moon).max(0), 9).mul(0.1)).mul(u.moonlight);
    const nearSun = pow(sunward, 3).mul(exp(up.max(0).mul(-4))).mul(smoothstep(-1, 0.3, u.sunlight));
    // Cloud near the horizon is lit as the horizon is; higher up the first light on it is rose, never the grey that orange makes on blue.
    const lining = as<V3>(mix(u.color.glow, vec3(1, 0.46, 0.5), smoothstep(0.04, 0.17, up)));
    const cloudLight = as<V3>(
      u.color.middle
        .mul(0.35)
        .add(vec3(0.5, 0.66, 1).mul(nearMoon).mul(0.32))
        .add(lining.mul(nearSun).mul(0.5)),
    );
    sky = as<V3>(sky.add(cloudLight.mul(veil)));
    // The moon lights the air around it. Its face is dots over a faint disc, or a real one with its plains, rays and craters.
    const solid = ctx.quality.objects === 'solid';
    const toMoon = dot(dir, u.moon).max(0);
    const air = pow(toMoon, 900).mul(0.16).add(pow(toMoon, 130).mul(0.05)).mul(u.moonlight);
    const face0 = moonPlane(skyDirection(line.weather.moon[0], line.weather.moon[1]));
    const onFace = as<V3>(dir.div(toMoon.max(0.2)).sub(u.moon));
    const wideMoon = Math.tan((p.moonRadius * Math.PI) / 180);
    const [awayFrom, acrossIt] = [dot(onFace, vec3(face0.away.x, face0.away.y, face0.away.z)).div(face0.narrow * wideMoon), dot(onFace, vec3(face0.across.x, face0.across.y, face0.across.z)).div(wideMoon)];
    const fromCentre = length(vec2(awayFrom, acrossIt));
    const edgeOf = float(1).sub(smoothstep(0.975, 1.0, fromCentre)).mul(step(0.5, toMoon)).mul(u.moonlight);
    sky = as<V3>(sky.add(vec3(0.55, 0.7, 1).mul(air)).add(solid ? vec3(0, 0, 0) : vec3(0.42, 0.56, 0.86).mul(edgeOf.mul(0.035))));
    if (solid) {
      // Upright, as it stands over the fields: x to the right, y up.
      const m = skyDirection(line.weather.moon[0], line.weather.moon[1]);
      const right = new Vector3(0, 1, 0).cross(m).normalize().negate();
      const upwards = m.clone().cross(right).normalize().negate();
      const part = (v: Vector3): F => as<F>(awayFrom.mul(v.dot(face0.away)).add(acrossIt.mul(v.dot(face0.across))));
      const [mx, my] = [part(right), part(upwards)];
      const plains = MARIA.reduce<F>((most, [x, y, w, k]) => as<F>(max(most, exp(mx.sub(x).mul(mx.sub(x)).add(my.sub(y).mul(my.sub(y))).div(-w * w)).mul(k))), as<F>(float(0)));
      const rock = (k: number, dx: number): V4 => as<V4>(texture(line.map, vec2(mx.mul(k).add(dx), my.mul(k).add(dx * 0.7))).level(float(0)));
      const fine = rock(0.31, 0.2).x.mul(0.5).add(rock(0.83, 0.55).w.mul(0.35)).add(rock(1.9, 0.1).x.mul(0.2));
      // The rays of the young crater in the south.
      const [rx, ry] = [mx.add(0.13), my.add(0.68)];
      const rays = pow(sin(as<F>(rx.atan(ry)).mul(7).add(fine.mul(3))).abs(), 9).mul(exp(length(vec2(rx, ry)).mul(-1.9))).mul(0.32).add(exp(length(vec2(rx, ry)).mul(-13)).mul(0.5));
      const plain = plains.add(fine.mul(0.34)).clamp(0, 1);
      const r2 = fromCentre.mul(fromCentre);
      const face1 = float(1).sub(plain.mul(0.62)).add(fine.mul(0.13)).add(rays).mul(float(1).sub(r2.mul(r2).mul(0.26)));
      const tone = as<V3>(mix(vec3(...new Color(p.moonColor).toArray()), vec3(0.72, 0.76, 0.86), plain.mul(0.55)));
      sky = as<V3>(mix(sky, tone.mul(face1).mul(p.moonBrightness * 1.75), edgeOf));
    }
    // The sun, small and very bright once it is up, and the light around it.
    const toSun = dot(dir, u.sun).max(0);
    const risen = smoothstep(-0.12, 0.1, u.sunlight);
    const over = smoothstep(-0.004, 0.012, dir.y);
    const face = smoothstep(0.99985, 0.99992, toSun).mul(risen).mul(over);
    // Its light ends at the horizon too: below it the sea has a path of its own.
    const glare = pow(toSun, 700).mul(0.5).add(pow(toSun, 60).mul(0.2)).mul(risen).mul(smoothstep(-0.013, 0, dir.y));
    const sunColor = as<V3>(mix(vec3(1, 0.42, 0.12), vec3(1, 0.72, 0.34), smoothstep(0, 1, u.sunlight)));
    const sun = as<V3>(sunColor.mul(face.mul(5).add(glare)).mul(p.sunBrightness));
    // Two shades of noise finer than the eye sees keep the gradients from banding.
    const grain = screenCoordinate.x.mul(0.06711056).add(screenCoordinate.y.mul(0.00583715)).fract().mul(52.9829189).fract().sub(0.5);
    const quiet = mix(float(p.calm), float(1), smoothstep(0.1, 0.46, angle));
    const light = asShown(line, as<V3>(sky.mul(quiet).mul(exposure).max(0))).add(sun).add(grain.mul(0.0016)).max(0).mul(u.gain).mul(presence);
    const material = new MeshBasicNodeMaterial();
    material.colorNode = vec4(light, 1);
    material.mrtNode = mrt({ emissive: vec4(sun.mul(presence).mul(0.35), 1) });
    material.blending = AdditiveBlending;
    material.transparent = true;
    material.side = BackSide;
    material.depthWrite = false;
    // The ground is drawn before it and must hide it: light is only ever added.
    material.depthTest = true;
    material.fog = false;
    const dome = new Mesh(new SphereGeometry(DOME * 1.2, 64, 32), material);
    dome.frustumCulled = false;
    dome.renderOrder = -20;
    dome.name = 'night-train:sky';
    group.add(dome);

    // ---- Stars and the moon
    const scale = (n: number): number => scaledCount(n, ctx.quality.detail, ctx.quality.particles);
    const field = starField({ stars: scale(p.stars), dust: scale(p.dust), moon: solid ? 0 : Math.max(300, Math.round(p.moonDots * Math.min(1, 0.4 + 0.6 * ctx.quality.particles))) }, p, line.weather.moon);
    const moonTint = new Color(p.moonColor);
    const stars = dotCloud({
      positions: field.positions,
      sizes: field.sizes,
      colors: field.colors,
      extra: field.extra,
      seed: 61,
      minPixels: 1.2,
      dimAtFloor: false,
      haze: { color: '#000000', density: 1e-7 },
      bloom: 0.22,
      renderOrder: -19,
      name: 'night-train:stars:particles',
      // They stand around whoever looks at them, so they never shift.
      position: (d) => as<V3>(d.home.add(cameraPosition)),
      light: (d, at) => {
        const kind = d.extra.x;
        const isMoon = step(1.5, kind);
        const isDust = step(0.5, kind).mul(float(1).sub(isMoon));
        const height = at.y.div(DOME);
        // Low stars tremble more: their light comes through more air. Slow enough never to flicker.
        const tremble = sin(time.mul(d.seed.mul(2.1).add(0.7)).add(d.seed.mul(97))).mul(d.extra.y).mul(mix(float(0.42), float(0.14), smoothstep(0, 0.4, height)));
        const music = environmentUniforms.music.shimmer.mul(0.5).mul(step(0.7, d.extra.z)).add(1);
        const early = smoothstep(d.extra.z.mul(0.8).add(0.1), d.extra.z.mul(0.8), u.hour.mul(1.45));
        const clear = mix(float(0.62), float(1.15), u.clearing);
        const starLight = as<V3>(d.color.mul(tremble.add(1)).mul(music).mul(early).mul(clear).mul(smoothstep(-0.01, 0.09, height)));
        const dustLight = as<V3>(d.color.mul(early).mul(mix(float(0.42), float(1.1), u.clearing)).mul(smoothstep(0.0, 0.16, height)));
        const moonLight = as<V3>(d.color.mul(vec3(moonTint.r, moonTint.g, moonTint.b)).mul(u.moonlight).mul(p.moonBrightness));
        const quiet = mix(float(p.calm * 0.7), float(1), smoothstep(0.16, 0.42, abs(at.x.div(max(at.z.negate(), 1)))));
        return as<V3>(mix(mix(starLight, dustLight, isDust).mul(p.starBrightness), moonLight, isMoon).mul(quiet).mul(u.gain));
      },
      scale: (d) => as<F>(float(1).sub(smoothstep(0.75, 1, u.hour).mul(step(d.extra.x, 1.5)))),
    });
    group.add(stars.object);
    const sight = inSight(line, group);

    return {
      object: group,
      reactive: { exposure, cloud, stars: stars.reactive.brightness },
      update(frame) {
        tick(line, frame);
        sight.look();
      },
      setPresence(v) {
        presence.value = v;
        stars.setPresence(v);
        sight.setPresence(v);
      },
      dispose() {
        dome.geometry.dispose();
        material.dispose();
        stars.dispose();
        releaseLine(ctx, line);
      },
    };
  },
};

/** The share of a star's light left at an hour, for one that fades at `late` (0..1). The shader's twin is `early` above. */
export const starShare = (hour: number, late: number): number => smooth(late * 0.8 + 0.1, late * 0.8, clamp01(hour) * 1.45);
