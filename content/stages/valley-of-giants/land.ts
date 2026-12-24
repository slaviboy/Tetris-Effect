import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { asin, atan, attribute, cameraPosition, dot, exp, float, floor, fract, int, length, max, mix, mx_noise_float, normalWorld, normalize, positionWorld, reflect, smoothstep, step, uniformArray, vec3, vec4 } from 'three/tsl';
import { Noise2, floatUniform, noBloom, z, zColor, type ComponentFactory, type EnvironmentContext } from '@prismfall/sdk';
import { calmSlope, cast, firstLight, frontLight, fullLight, giants, groundWave, keepDark, ringSlope, riverShore, skyColour, sq, throughAir, throughTheNight, tint, wholeSky, type F, type Giants, type V2, type V3 } from './shared';
import { DEFAULT_LAND, DEFAULT_RIVER, DEFAULT_VOLCANOES, DEG, EYE, createValley, direction, spotAt, type Valley } from './valley';

const lit = (color: string, strength: number) => z.object({ color: zColor.default(color), strength: z.number().min(0).default(strength) }).prefault({});

const schema = z.object({
  /** Where the river runs, how wide it is and how deep it lies (see RiverParams in valley.ts). */
  river: z
    .object({
      middle: z.number().default(DEFAULT_RIVER.middle),
      swing: z.number().default(DEFAULT_RIVER.swing),
      wavelength: z.number().positive().default(DEFAULT_RIVER.wavelength),
      dwell: z.number().min(0).max(0.25).default(DEFAULT_RIVER.dwell),
      bend: z.number().default(DEFAULT_RIVER.bend),
      width: z.number().positive().default(DEFAULT_RIVER.width),
      vary: z.number().min(0).max(0.6).default(DEFAULT_RIVER.vary),
      level: z.number().default(DEFAULT_RIVER.level),
      depth: z.number().positive().default(DEFAULT_RIVER.depth),
      bank: z.number().positive().default(DEFAULT_RIVER.bank),
    })
    .prefault({}),
  /** Height of the plain, its swells and unevenness, and the low hills all round the horizon. */
  land: z
    .object({
      base: z.number().default(DEFAULT_LAND.base),
      relief: z.tuple([z.number().min(0), z.number().min(0)]).default([...DEFAULT_LAND.relief]),
      hills: z.object({ distance: z.number().positive().default(DEFAULT_LAND.hills.distance), height: z.number().min(0).default(DEFAULT_LAND.hills.height), vary: z.number().min(0).max(1).default(DEFAULT_LAND.hills.vary) }).prefault({}),
    })
    .prefault({}),
  /** The volcanoes on the horizon: bearing (degrees from the middle of the board), distance, height, radius of the foot, crater (share of the radius; 0: a rounded summit). */
  volcanoes: z
    .array(z.object({ azimuth: z.number(), distance: z.number().positive(), height: z.number().min(0), radius: z.number().positive(), crater: z.number().min(0).max(0.4).default(0) }))
    .max(12)
    .default([...DEFAULT_VOLCANOES]),
  seed: z.number().int().default(38),
  /** What lies there, as plain daylight would show it: ferns, drier patches, the wet bank, the mountains' rock. */
  colors: z.object({ fern: zColor.default('#3f8a44'), dry: zColor.default('#6e8c50'), bank: zColor.default('#4a4238'), rock: zColor.default('#6a5a68') }).prefault({}),
  /** The light on it at night, at first light and in the full morning, the sun's own from its bearing and height (degrees), and the share of it that comes through to the ground under the ferns in front. */
  light: z
    .object({
      night: lit('#7fb0cc', 0.32),
      rose: lit('#8a98b8', 0.62),
      gold: lit('#b2b6d0', 0.74),
      sun: z.object({ color: zColor.default('#ffb45c'), strength: z.number().min(0).default(1.5), bearing: z.number().default(56), height: z.number().default(10) }).prefault({}),
      shade: z.number().min(0).max(1).default(0.3),
    })
    .prefault({}),
  /** Share of the light lost to the air per unit of distance: the far plain and the mountains fade into the sky behind them. Nearer than about `from` (units) the air is clean. */
  haze: z.object({ density: z.number().min(0).max(0.02).default(0.0016), from: z.number().min(0).default(90) }).prefault({}),
  /** A veil of ground mist over the low plain: colour and strength at night, at first light and in the full morning, height (units), how fast it drifts. The mist in dots lies over it. */
  veil: z.object({ night: lit('#4c7688', 0.6), rose: lit('#86687f', 0.48), gold: lit('#d2ae9a', 0.42), height: z.number().positive().default(5), drift: z.number().min(0).default(0.014) }).prefault({}),
  /** The river: the colour of its depth by night and by day, its ripples, how much light it keeps back behind the board, and the rings of the giants' feet (tilt of the water, light on it). */
  water: z
    .object({
      night: zColor.default('#081722'),
      day: zColor.default('#3a4448'),
      chop: z.number().min(0).max(0.4).default(0.028),
      calm: z.number().min(0).max(1).default(0.35),
      rings: z.object({ tilt: z.number().min(0).default(0.34), light: z.number().min(0).default(0.3), color: zColor.default('#bfe0e8') }).prefault({}),
    })
    .prefault({}),
  /** Light a clear leaves on the ground between the ferns as it passes, at night and by day, and the wave through the ground after a QUAD. */
  clearWave: z.object({ night: zColor.default('#7fe6cc'), day: zColor.default('#e6e27a'), sheen: z.number().min(0).default(0.1) }).prefault({}),
  groundWave: z.object({ color: zColor.default('#ffd49a'), light: z.number().min(0).default(0.14) }).prefault({}),
  /** By day: how much of what the picture's tone curve takes from dark colours is given back (0..1), so that shaded ground stays green. */
  keepDark: z.number().min(0).max(1).default(0.85),
});
type Params = z.infer<typeof schema>;

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** The land's mesh: rings around the player's feet, fine where the player looks. Built in slices, so that the game goes on meanwhile. */
export async function buildLand(valley: Valley, o: { readonly front: number; readonly fine: number; readonly coarse: number; readonly growth: number }, wait: () => Promise<void> = pause): Promise<{ position: Float32Array; mountain: Float32Array; index: Uint32Array; columns: number; rows: number }> {
  const bearings: number[] = [];
  for (let a = -o.front; a < o.front - 1e-6; a += o.fine) bearings.push(a);
  for (let a = o.front; a < 360 - o.front - 1e-6; a += o.coarse) bearings.push(a);
  const reach: number[] = [];
  for (let r = 3; r < 420; r *= o.growth) reach.push(r);
  for (let r = 420; r <= 866; r += 7.4) reach.push(r);
  const columns = bearings.length;
  const rows = reach.length;
  const position = new Float32Array(columns * rows * 3);
  const mountain = new Float32Array(columns * rows);
  const turned = bearings.map((a) => [Math.sin(a * DEG), Math.cos(a * DEG)] as const);
  for (let i = 0; i < rows; i++) {
    const r = reach[i] as number;
    for (let j = 0; j < columns; j++) {
      const [s, c] = turned[j] as readonly [number, number];
      const x = EYE.x + s * r;
      const zz = EYE.z - c * r;
      const k = i * columns + j;
      position[k * 3] = x;
      position[k * 3 + 1] = valley.height(x, zz);
      position[k * 3 + 2] = zz;
      mountain[k] = r > 300 ? valley.mountain(x, zz) : 0;
    }
    if (i % 24 === 23) await wait();
  }
  const index = new Uint32Array((rows - 1) * columns * 6);
  let n = 0;
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < columns; j++) {
      const a = i * columns + j;
      const c = i * columns + ((j + 1) % columns);
      const b = a + columns;
      const d = c + columns;
      index.set([a, c, b, b, c, d], n);
      n += 6;
    }
  }
  return { position, mountain, index, columns, rows };
}

/** The water: a strip along the river, a little wider than the water, so that the banks cut its edge. */
export function buildRiver(valley: Valley): { position: Float32Array; index: Uint32Array } {
  const along: number[] = [];
  for (let zz = 64; zz > -452; zz -= 2.6) along.push(zz);
  const across = 11;
  const position = new Float32Array(along.length * across * 3);
  along.forEach((zz, i) => {
    const s = valley.slope(zz);
    const half = (valley.half(zz) + valley.river.bank) * Math.sqrt(1 + s * s);
    for (let j = 0; j < across; j++) {
      const k = (i * across + j) * 3;
      position[k] = valley.centre(zz) + ((2 * j) / (across - 1) - 1) * half;
      position[k + 1] = valley.river.level;
      position[k + 2] = zz;
    }
  });
  const index: number[] = [];
  for (let i = 0; i < along.length - 1; i++) {
    for (let j = 0; j < across - 1; j++) {
      const a = i * across + j;
      const b = a + across;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  return { position, index: Uint32Array.from(index) };
}

/** Bearings the skyline is kept for (degrees either side), and in how many steps. */
export const SKYLINE = { half: 64, steps: 96 } as const;

/** Height of the skyline over the eye's horizon (radians) at even steps of bearing: the river mirrors the mountains by it. */
export function skyline(valley: Valley): number[] {
  const out: number[] = [];
  for (let i = 0; i < SKYLINE.steps; i++) {
    const azimuth = -SKYLINE.half + (2 * SKYLINE.half * i) / (SKYLINE.steps - 1);
    let top = 0;
    for (let r = 420; r <= 860; r += 11) {
      const at = spotAt(azimuth, r);
      top = Math.max(top, Math.atan2(valley.height(at.x, at.z) - EYE.y, r));
    }
    out.push(top);
  }
  return out;
}

/** The land rolls in and out from the player's feet as one world gives way to the next (with alphaTest 0.5). */
function reveal(presence: F, reach: number): F {
  const dist = length(cast<V3>(positionWorld).sub(cameraPosition));
  const edge = mx_noise_float(cast<V3>(positionWorld).mul(0.045)).mul(0.08);
  return cast<F>(step(dist.div(reach).add(edge).add(0.02), smoothstep(0, 1, presence).mul(1.12)));
}

const geometry = (position: Float32Array, index: Uint32Array): BufferGeometry => {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeVertexNormals();
  return g;
};

interface Levels {
  readonly presence: F;
  readonly sheen: F;
  readonly veil: F;
  readonly chop: F;
  readonly rings: F;
}

/** Share of the light after a QUAD that is seen in the air before the mountains: it stands behind them. */
const BEFORE = 0.05;

/** What the two materials share: the way to the point, the haze at its distance, the sky it fades into. */
function air(g: Giants): { wp: V3; dist: F; view: V3; clear: F; far: V3; haze: V3 } {
  const wp = cast<V3>(positionWorld);
  const away = cast<V3>(wp.sub(cameraPosition));
  const dist = cast<F>(length(away));
  const view = cast<V3>(away.div(dist));
  const level = cast<V3>(normalize(vec3(view.x, 0.02, view.z)));
  const clear = throughAir(g, dist);
  const far = skyColour(g, level, BEFORE);
  // Little air has the colour of the whole sky, much of it that of the horizon behind.
  return { wp, dist, view, clear, far, haze: cast<V3>(mix(wholeSky(g), far, smoothstep(0.02, 0.5, float(1).sub(clear)))) };
}

function landMaterial(ctx: EnvironmentContext, p: Params, g: Giants, u: Levels): MeshBasicNodeMaterial {
  const time = cast<F>(ctx.uniforms.time);
  const { wp, dist, clear, haze } = air(g);
  const first = firstLight(g);
  const full = fullLight(g);
  const mountain = cast<F>(attribute<'float'>('mountain', 'float'));
  const n = cast<V3>(normalize(normalWorld));

  // Ferns, drier swells between them, the wet bank along the river, rock on the mountains.
  const broad = mx_noise_float(vec3(wp.x.mul(0.011), 1.3, wp.z.mul(0.011)));
  const small = mx_noise_float(vec3(wp.x.mul(0.083), 5.1, wp.z.mul(0.083)));
  const near = exp(dist.mul(-0.011));
  const tufts = mx_noise_float(vec3(wp.x.mul(0.62), 2.2, wp.z.mul(0.62))).mul(near);
  const shore = riverShore(g.valley.river, cast<F>(wp.x), cast<F>(wp.z));
  const wet = smoothstep(4.2, 0.4, shore.add(small.mul(1.6))).mul(smoothstep(420, 330, dist));
  const plain = mix(tint(p.colors.fern), tint(p.colors.dry), smoothstep(-0.15, 0.6, broad.add(small.mul(0.35))).mul(0.6));
  const ground = mix(mix(plain, tint(p.colors.bank), wet.mul(0.85)), tint(p.colors.rock), smoothstep(0.06, 0.4, mountain));
  // By starlight plants have hardly any colour of their own.
  const grey = dot(ground, vec3(0.2126, 0.7152, 0.0722));
  // Under the ferns lies their own shade, deepest in front.
  const shaded = mix(float(p.light.shade), float(1), smoothstep(34, 110, dist).mul(0.55).add(smoothstep(150, 330, dist).mul(0.45)));
  const albedo = mix(vec3(grey, grey, grey), ground, first.mul(0.62).add(0.38)).mul(tufts.mul(0.5).add(small.mul(0.16)).add(1)).mul(shaded);

  const L = p.light;
  const toSun = direction(L.sun.bearing, L.sun.height);
  const sky = mix(mix(tint(L.night.color, L.night.strength), tint(L.rose.color, L.rose.strength), first), tint(L.gold.color, L.gold.strength), full);
  const sun = max(dot(n, vec3(...toSun)).add(0.06).div(1.06), 0).mul(full).mul(L.sun.strength);
  const light = sky.mul(n.y.mul(0.45).add(0.55)).add(tint(L.sun.color).mul(sun));
  let c = cast<V3>(albedo.mul(light));

  const V = p.veil;
  // The veil lies in the hollows and over the river, thicker with distance, in slow long banks.
  const banks = mx_noise_float(vec3(wp.x.mul(0.009).add(time.mul(p.veil.drift)), time.mul(p.veil.drift * 0.6), wp.z.mul(0.019))).mul(1.15).add(0.62);
  const low = exp(max(wp.y.sub(p.river.level), 0).div(-p.veil.height));
  const thick = low.mul(smoothstep(26, 210, dist)).mul(banks.max(0)).mul(mix(mix(float(V.night.strength), float(V.rose.strength), first), float(V.gold.strength), full)).mul(u.veil);
  c = cast<V3>(mix(c, mix(mix(tint(V.night.color), tint(V.rose.color), first), tint(V.gold.color), full), thick.min(0.8)));

  c = cast<V3>(mix(haze, c, clear));
  const level = tufts.mul(0.8).add(1).mul(float(1).sub(smoothstep(0.06, 0.4, mountain)));
  const passing = frontLight(wp, time);
  c = cast<V3>(c.add(mix(tint(p.clearWave.night), tint(p.clearWave.day, 2.2), first).mul(passing.mul(u.sheen).mul(p.clearWave.sheen).mul(clear).mul(level))));
  // The wave after a QUAD: the plants bow and show their pale sides, a band of light that comes in from the horizon.
  const wave = groundWave(g, cast<F>(length(wp.xz.sub(cameraPosition.xz))), time);
  c = cast<V3>(c.add(tint(p.groundWave.color).mul(wave.mul(p.groundWave.light).mul(level).mul(mix(float(0.45), float(1), first)))));
  // What is lit up keeps its colour at night as well.
  const kept = max(first.mul(p.keepDark), max(passing, wave).min(1));

  const m = new MeshBasicNodeMaterial();
  m.colorNode = vec4(throughTheNight(g, keepDark(c, cast<F>(kept))), 1);
  m.opacityNode = reveal(u.presence, 900);
  m.alphaTest = 0.5;
  m.fog = false;
  noBloom(m);
  return m;
}

function riverMaterial(ctx: EnvironmentContext, p: Params, g: Giants, u: Levels, ridge: { element(i: unknown): F }): MeshBasicNodeMaterial {
  const time = cast<F>(ctx.uniforms.time);
  const { wp, dist, view, clear, far, haze } = air(g);
  const day = cast<F>(g.air.day);
  const at = cast<V2>(wp.xz);
  // Ripples too fine to be seen from afar even out.
  const fine = float(1).div(dist.div(110).add(1));
  const rings = ringSlope(g, at, time).mul(u.rings).mul(p.water.rings.tilt);
  const slope = cast<V2>(calmSlope(at, time, cast<F>(u.chop.mul(fine))).add(rings));
  const n = cast<V3>(normalize(vec3(slope.x.negate(), 1, slope.y.negate())));
  const back = cast<V3>(reflect(view, n));
  const up = cast<V3>(normalize(vec3(back.x, back.y.abs().add(0.004), back.z)));
  const share = float(1).sub(max(dot(n, view.negate()), 0)).pow(5).mul(0.98).add(0.02);

  // What the water shows: the sky, and the mountains standing on their heads in it.
  const sky = skyColour(g, up);
  const bearing = atan(up.x, up.z.negate()).div(DEG).add(SKYLINE.half).div(2 * SKYLINE.half).mul(SKYLINE.steps - 1).clamp(0, SKYLINE.steps - 1.01);
  const i = floor(bearing);
  const top = mix(ridge.element(int(i)), ridge.element(int(i).add(1)), fract(bearing));
  const hill = smoothstep(top.add(0.014), top.sub(0.012), asin(up.y.clamp(-1, 1)));
  const mirrored = mix(sky, far.mul(mix(float(0.55), float(0.68), day)), hill);

  // Behind the board the water keeps back its light.
  const off = atan(view.x, view.z.negate()).div(DEG);
  const calm = float(1).sub(exp(sq(off.div(13)).negate()).mul(p.water.calm));
  let c = cast<V3>(mix(mix(tint(p.water.night), tint(p.water.day), day), mirrored.mul(calm), share));
  // A ripple's face towards the player catches a little light of its own.
  const face = max(rings.y.negate().mul(1.6).add(rings.x.abs().mul(0.3)), 0).min(1);
  c = cast<V3>(c.add(tint(p.water.rings.color).mul(face.mul(p.water.rings.light).mul(calm))));
  c = cast<V3>(mix(haze, c, clear));

  const m = new MeshBasicNodeMaterial();
  m.colorNode = vec4(throughTheNight(g, c), 1);
  m.opacityNode = reveal(u.presence, 900);
  m.alphaTest = 0.5;
  m.fog = false;
  noBloom(m);
  return m;
}

/**
 * The river plain and its mountains, and the river on it: built from `valley.ts`, so that whoever
 * walks, grows or drifts here stands on the same ground. It must be the world's first layer.
 */
export const land: ComponentFactory<Params> = {
  type: 'giantsLand',
  version: 1,
  description: 'The valley: a fern plain, a slow winding river that mirrors sky and mountains, and a chain of volcanoes in the haze. First layer: the others stand on it.',
  schema,
  async create(ctx, p) {
    const g = giants(ctx);
    const valley = createValley(p.river, p.land, p.volcanoes, new Noise2(p.seed));
    g.valley = valley;
    g.air.haze.value = p.haze.density;
    g.air.clear.value = p.haze.from;
    ctx.ground.provide((x, zz) => valley.height(x, zz));
    ctx.ground.setWaterLevel(p.river.level);

    const low = ctx.quality.detail === 'low';
    const built = await buildLand(valley, low ? { front: 52, fine: 0.7, coarse: 5, growth: 1.075 } : { front: 52, fine: 0.36, coarse: 4, growth: 1.043 });
    const u = { presence: floatUniform(1), sheen: floatUniform(1), veil: floatUniform(1), chop: floatUniform(p.water.chop), rings: floatUniform(1) };
    const levels = cast<Levels>(u);

    const group = new Group();
    const ground = geometry(built.position, built.index);
    ground.setAttribute('mountain', new BufferAttribute(built.mountain, 1));
    const groundMaterial = landMaterial(ctx, p, g, levels);
    const plain = new Mesh(ground, groundMaterial);
    plain.name = 'valley:land';
    plain.renderOrder = -8;

    const ridge = cast<{ element(i: unknown): F }>(uniformArray(skyline(valley), 'float'));
    const strip = buildRiver(valley);
    const water = geometry(strip.position, strip.index);
    const waterMaterial = riverMaterial(ctx, p, g, levels, ridge);
    const river = new Mesh(water, waterMaterial);
    river.name = 'valley:river';
    river.renderOrder = -7.5;
    for (const mesh of [plain, river]) {
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
    return {
      object: group,
      reactive: { sheen: u.sheen, veil: u.veil, chop: u.chop, rings: u.rings },
      setPresence(v) {
        u.presence.value = v;
      },
      dispose() {
        ctx.ground.provide(null);
        ctx.ground.setWaterLevel(null);
        ground.dispose();
        water.dispose();
        groundMaterial.dispose();
        waterMaterial.dispose();
      },
    };
  },
};
