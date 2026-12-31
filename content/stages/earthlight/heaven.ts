import { BackSide, Group, LinearFilter, Mesh, MeshBasicNodeMaterial, Quaternion, SphereGeometry, Vector3, Vector4 } from 'three/webgpu';
import { Fn, asin, atan, cameraPosition, cross, dot, exp, float, fract, mix, mrt, normalize, positionWorld, pow, screenCoordinate, smoothstep, sqrt, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, dotCloud, floatUniform, z, zColor, type ComponentFactory, type DotCloud } from '@game/sdk';
import { colorOf, skyTurned, toPole } from './hours';
import { calmNode, greyOf } from './nodes';
import { EYE, HEAVEN, STARS_A_DAY, seenWay, skyWay } from './place';
import { daysOf, f, releaseDays, sharedPicture, v2, v3, v4 } from './state';
import list from './stars.json';

const RAD = Math.PI / 180;
const DOME = 2230;

const schema = z.object({
  exposure: z.number().min(0).default(1),
  /** The Milky Way's glow, its faint stars, and the stars before it. */
  milkyWay: z.number().min(0).default(0.2),
  grain: z.number().min(0).default(3),
  stars: z.number().min(0).default(3.4),
  /** The Earth: its radius (degrees; the real one has 0.95), and how many seconds it needs to turn once. */
  earth: z.object({ size: z.number().positive().default(2.8), turn: z.number().positive().default(300), lamps: z.number().min(0).default(0.8) }).prefault({}),
  /** The sun behind the viewer: its radius (degrees), its light. */
  sun: z.object({ size: z.number().positive().default(0.42), light: z.number().min(0).default(9), color: zColor.default('#fff6ea') }).prefault({}),
});
type Params = z.infer<typeof schema>;

/** The colour of a star by its B-V: blue-white, white, yellow, orange. */
export function starColor(bv: number): readonly [number, number, number] {
  const steps = [[-0.3, 0.6, 0.75, 1], [0.2, 0.9, 0.95, 1], [0.65, 1, 0.94, 0.82], [1.1, 1, 0.8, 0.56], [1.7, 1, 0.62, 0.36]] as const;
  let k = 0;
  while (k < steps.length - 2 && bv > steps[k + 1]![0]) k++;
  const [a, b] = [steps[k]!, steps[k + 1]!];
  const s = Math.min(1, Math.max(0, (bv - a[0]) / (b[0] - a[0])));
  return [a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s, a[3] + (b[3] - a[3]) * s];
}

/** The stars round the eye: four numbers a star, degrees right of straight ahead and over the horizon, magnitude, colour. */
export function starsOf(numbers: readonly number[], far: number): { positions: Float32Array; sizes: Float32Array; colors: Float32Array } {
  const many = Math.floor(numbers.length / 4);
  const [positions, sizes, colors] = [new Float32Array(many * 3), new Float32Array(many), new Float32Array(many * 3)];
  for (let i = 0; i < many; i++) {
    const [side, up, mag, bv] = [numbers[i * 4]! * RAD, numbers[i * 4 + 1]! * RAD, numbers[i * 4 + 2]!, numbers[i * 4 + 3]!];
    positions.set([Math.sin(side) * Math.cos(up) * far, Math.sin(up) * far, -Math.cos(side) * Math.cos(up) * far], i * 3);
    // The eye tells a bright star from a faint one far less than a light meter would.
    const bright = Math.min(1, Math.max(0, (5.9 - mag) / 5));
    colors.set(starColor(bv).map((v) => v * (0.12 + 1.9 * bright ** 2.1)), i * 3);
    sizes[i] = (far / 1410) * (1.5 + 4.2 * bright ** 1.9);
  }
  return { positions, sizes, colors };
}

/** The faint stars of the Milky Way round the eye: three numbers a star, degrees right of straight ahead and over the horizon, and how bright. */
export function grainOf(numbers: readonly number[], far: number): { positions: Float32Array; sizes: Float32Array; colors: Float32Array } {
  const many = Math.floor(numbers.length / 3);
  const [positions, sizes, colors] = [new Float32Array(many * 3), new Float32Array(many), new Float32Array(many * 3)];
  for (let i = 0; i < many; i++) {
    const [side, up, bright] = [numbers[i * 3]! * RAD, numbers[i * 3 + 1]! * RAD, numbers[i * 3 + 2]!];
    positions.set([Math.sin(side) * Math.cos(up) * far, Math.sin(up) * far, -Math.cos(side) * Math.cos(up) * far], i * 3);
    colors.set([[1, 0.86, 0.72], [0.8, 0.9, 1.1], [1, 0.96, 0.92]][i % 3]!.map((v) => v * (0.1 + 0.5 * bright)), i * 3);
    sizes[i] = (far / 1410) * (1.1 + 1.1 * bright);
  }
  return { positions, sizes, colors };
}

/**
 * The axes of the Earth as the viewer sees them: towards the north pole of its sky, and two across it, so that a turn
 * about the first carries the second to the third. From the south pole of the Moon the Earth stands on its head.
 */
export function earthAxes(): readonly [north: Vector3, first: Vector3, second: Vector3] {
  return [skyWay(0, 90), skyWay(0, 0), skyWay(90, 0)].map((w) => new Vector3(...seenWay(w))) as unknown as [Vector3, Vector3, Vector3];
}

/** The black sky of the Moon: the Milky Way and the stars, which do not twinkle there, the Earth that never sets, and the sun. */
export const heavenLayer: ComponentFactory<Params> = {
  type: 'lunarSky',
  version: 1,
  description: 'The sky over the south pole of the Moon on the days after 25 June 2025: the Earth, full at first and upside down, before the middle of the Milky Way, real stars that go round the pole once in a month, and the sun behind the viewer.',
  schema,
  async create(ctx, p) {
    const days = daysOf(ctx);
    const { u } = days;
    const own = { exposure: floatUniform(p.exposure), milky: floatUniform(1), globe: floatUniform(1), presence: floatUniform(1) };
    const [milky, day, night] = await Promise.all([sharedPicture(ctx, days, 'milky-way', { round: true }), sharedPicture(ctx, days, 'earth-day', { color: true, round: true, fine: 4 }), sharedPicture(ctx, days, 'earth-night', { round: true })]);
    milky.minFilter = LinearFilter;
    milky.generateMipmaps = false;
    const dir = v3(normalize(positionWorld.sub(cameraPosition)));

    // ---- the Milky Way: the picture lies round the pole's own sky, which turns once in a month
    const rows = toPole().map((v) => uniform(v));
    const turnedBy = uniform(0);
    const spin = uniform(0);
    const [north, first, second] = earthAxes().map((v) => uniform(v)) as [ReturnType<typeof uniform<'vec3', Vector3>>, ReturnType<typeof uniform<'vec3', Vector3>>, ReturnType<typeof uniform<'vec3', Vector3>>];
    const sizeOf = Math.sin(p.earth.size * RAD);
    const sunColor = uniform(colorOf(p.sun.color));

    const shade = Fn(() => {
      const w = v3(vec3(dot(rows[0]!, dir), dot(rows[1]!, dir), dot(rows[2]!, dir)));
      const lon = f(atan(w.x, w.y).div(Math.PI * 2).add(turnedBy));
      const up = f(asin(w.z.clamp(-1, 1)).div(RAD));
      const spot = v2(vec2(fract(lon), float(HEAVEN.to).sub(up).div(HEAVEN.to - HEAVEN.from).clamp(0.001, 0.999)));
      const kept = v3(v4(texture(milky, spot).level(float(0))).rgb);
      // It was kept as a square root. Its darkest part is not quite black in the picture; here it is.
      const bare = v3(kept.mul(kept).sub(0.009).max(0).mul(1.5));
      // An eye sees it nearly without colours; a camera finds them brown. It is somewhere between.
      const river = v3(mix(vec3(greyOf(bare)), bare, 0.62).mul(vec3(0.92, 0.97, 1.12)));
      const heaven = v3(river.mul(own.milky).mul(p.milkyWay).mul(u.amount.stars).mul(smoothstep(-19, -9, up)));

      // ---- the Earth
      const earthward = v3(u.earth);
      const right = v3(normalize(cross(earthward, vec3(0, 1, 0))));
      const over = v3(cross(right, earthward));
      const flat = v2(vec2(dot(dir, right), dot(dir, over)).div(sizeOf));
      const r = f(sqrt(dot(flat, flat)));
      const there = f(step(0.5, dot(dir, earthward)));
      const high = f(sqrt(float(1).sub(r.mul(r)).max(0)));
      const n = v3(normalize(right.mul(flat.x).add(over.mul(flat.y)).sub(earthward.mul(high))));
      const lat = f(asin(dot(n, north).clamp(-1, 1)));
      const place = f(atan(dot(n, second), dot(n, first)).div(Math.PI * 2).add(spin));
      const map = v2(vec2(fract(place), float(0.5).sub(lat.div(Math.PI))));
      // One smaller copy for the whole globe: the seam of the map would show otherwise.
      const land = v3(v4(texture(day, map).level(float(1.6))).rgb);
      const lamps = v3(v4(texture(night, map).level(float(0.6))).rgb);
      const sunny = f(dot(n, v3(u.sun)));
      const lit = f(smoothstep(-0.04, 0.32, sunny).mul(sunny.max(0).pow(0.55)));
      // Air: the seas are blue by it, and its edge shines; where the sun goes down it is red.
      const rim = f(high.oneMinus().pow(3.2));
      const red = f(exp(sunny.sub(0.06).div(0.09).pow(2).negate()));
      const airy = v3(mix(land, vec3(0.32, 0.55, 1.02), rim.mul(0.62).add(0.09)));
      let globe = v3(airy.mul(lit).mul(mix(vec3(1, 1, 1), vec3(1.15, 0.66, 0.42), red.mul(0.7))));
      const half = v3(normalize(v3(u.sun).sub(dir)));
      const sea = f(smoothstep(0.02, 0.1, land.b.sub(land.r)).mul(smoothstep(0.5, 0.2, land.r)));
      globe = v3(globe.add(vec3(1, 0.93, 0.8).mul(pow(dot(n, half).max(0), 60).mul(0.5).mul(sea).mul(lit))));
      globe = v3(globe.add(lamps.mul(lamps).mul(p.earth.lamps).mul(smoothstep(0.02, -0.16, sunny))));
      globe = v3(globe.mul(u.amount.globe).mul(own.globe));
      const disc = f(smoothstep(1.012, 0.972, r).mul(there));
      // The thin light of the air just outside its edge, on the side of the day.
      const outside = v3(vec3(0.24, 0.5, 1).mul(exp(r.sub(1).max(0).mul(-26))).mul(smoothstep(-0.2, 0.5, dot(v3(right.mul(flat.x).add(over.mul(flat.y))).div(r.max(0.01)), v3(u.sun)).add(dot(earthward, v3(u.sun)).negate().mul(0.8)))).mul(0.2).mul(u.amount.globe).mul(there));
      let color = v3(mix(heaven.add(outside.mul(disc.oneMinus())), globe, disc));

      // ---- the sun, for who looks behind them
      const near = f(dot(dir, v3(u.sun)).max(0));
      const q = f(sqrt(float(1).sub(near.mul(near)).max(0)).div(Math.sin(p.sun.size * RAD)));
      const face = f(smoothstep(1.06, 0.9, q).mul(step(0.5, near)));
      color = v3(color.add(sunColor.mul(face.mul(p.sun.light).add(exp(q.mul(-0.42)).mul(0.5).mul(step(0.5, near))))));
      return vec4(color, disc.mul(lit).add(face.mul(2)));
    });
    const shaded = v4(shade());
    // A grain finer than a shade of grey keeps the dark from showing in bands.
    const grain = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)).sub(0.5).mul(0.0014);
    const material = new MeshBasicNodeMaterial();
    material.name = 'the black sky';
    material.side = BackSide;
    material.depthWrite = false;
    material.fog = false;
    material.userData.ownNight = true;
    material.colorNode = vec4(asShown(v3(shaded.rgb.mul(own.exposure).mul(calmNode(days, dir)).add(grain).max(0)), 1.05).mul(own.presence), 1);
    material.mrtNode = mrt({ emissive: vec4(v3(shaded.rgb.mul(shaded.a).mul(0.24)).mul(own.presence), 1) });
    // It ends a little under the horizon: the rest is land.
    const dome = new Mesh(new SphereGeometry(DOME, 64, 24, 0, Math.PI * 2, 0, Math.PI * 0.56), material);
    dome.position.set(...EYE);
    dome.renderOrder = 900;
    dome.frustumCulled = false;
    dome.name = 'sky';
    const group = new Group();
    group.name = 'sky';
    group.add(dome);

    // ---- the stars. There is no air over the Moon: they stand still and are there by day as well.
    const turned = uniform(new Vector4(0, 0, 0, 1));
    const axis = v3(turned.xyz);
    const [stars, grains] = [starsOf(list.stars, 2150), grainOf(list.grain, 2150)].map((these, i) =>
      dotCloud({
        ...these,
        seed: 5 + i,
        bloom: i ? 0 : 0.14,
        minPixels: 1.1,
        renderOrder: -31 + i,
        haze: { color: '#000000', density: 0 },
        name: i ? 'milky way:particles' : 'stars:particles',
        position: (d) => v3(d.home.add(cross(axis, v3(cross(axis, d.home)).add(d.home.mul(turned.w))).mul(2))) as never,
        light: (d, at) => {
          const here = v3(normalize(v3(at)));
          // The Earth stands before them.
          const hidden = f(step(Math.cos(p.earth.size * 1.02 * RAD), dot(here, v3(u.earth))).oneMinus());
          return d.color.mul(hidden).mul(calmNode(days, here)).mul(f(u.amount.stars).mul(i ? own.milky.mul(p.grain) : p.stars)) as never;
        },
      }),
    ) as [DotCloud, DotCloud];
    for (const cloud of [stars, grains]) {
      cloud.object.position.set(...EYE);
      group.add(cloud.object);
    }
    const turn = new Quaternion();
    let spun = 0.36;

    return {
      object: group,
      reactive: { exposure: own.exposure, milky: own.milky, globe: own.globe, starlight: stars.reactive.brightness },
      update(frame) {
        const now = u.day.value;
        skyTurned(now, turn);
        turned.value.set(turn.x, turn.y, turn.z, turn.w);
        // The sky's longitudes grow smaller from day to day; what is looked up in the picture grows by as much.
        turnedBy.value = (now * STARS_A_DAY) / 360;
        spun = (spun + Math.max(0, Math.min(0.1, frame.dt)) / p.earth.turn) % 1;
        spin.value = 0.5 - spun;
      },
      setPresence(v) {
        own.presence.value = v;
        stars.setPresence(v);
        grains.setPresence(v);
      },
      dispose() {
        stars.dispose();
        grains.dispose();
        dome.geometry.dispose();
        material.dispose();
        releaseDays(ctx, days);
      },
    };
  },
};
