/**
 * The monarchs of the grove: every insect a small group of dots off the project's scanned butterfly,
 * its two wings hinged on the body and moved in the vertex shader.
 *
 * One mesh for each of four distances (sprays in the corners, the two near trees, the middle ones,
 * the far ones), one instance per insect, one round solid dot per triangle. An instance is sixteen
 * numbers: home, attitude, two random numbers, its tree. What it does with them, rest, waking,
 * take-off, flight and landing, is `motion.ts`, which the tests run on plain numbers; the light on
 * the wings is `light.ts`; what the grove is up to is `director.ts`. Per frame the CPU writes a few
 * dozen numbers and nothing per insect.
 */
import { Color, DoubleSide, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, SkinnedMesh, Vector4, type Node, type Object3D } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, int, length, log, max, mix, modelWorldMatrix, mrt, smoothstep, step, uniform, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { currents, environmentUniforms, frameUniforms, pixelSize, sampleModelDots, scaledCount, seeded, z, zColor, type ComponentFactory, type EnvironmentComponent, type EnvironmentContext } from '@prismfall/sdk';
import { butterflyDots, flatten, plainWings, type FlatButterfly, type WingDot } from './anatomy';
import { CLEAR_SLOTS, Director, LOCK_SLOTS, TEMPER, type Spot, type Temper } from './director';
import { FLOOR, plant, promote, TREES, type Home, type Size } from './grove';
import { asSeen, edgeLight, wingLight, type Lamps, type Pane, type Rgb } from './light';
import { EYE, HABITS, nearestOn, openness, pose, RIVER, RIVER_COMES, STREAM, sunOn, toWorld, trembling, turned, wingAngle, wingFace, wingPoint, type Grove, type Habits, type Insect, type Val, type Vec } from './motion';

type F = Node<'float'>;
type V3 = Node<'vec3'>;
type V4 = Node<'vec4'>;

const quad = (a: number, b: number, c: number, d: number) => z.tuple([z.number(), z.number(), z.number(), z.number()]).default([a, b, c, d]);

const schema = z.object({
  /** The butterfly the dots are taken from: its shape, its colours. */
  model: z.string().default('/content/shared/creatures/fluttering-butterfly.glb'),
  seed: z.number().int().default(46),
  /** Insects, times (quality scales them as well; fewer are a little larger). */
  density: z.number().min(0.1).max(2).default(1),
  /** Dots of one insect: in the sprays, on the near trees, on the middle ones, on the far ones. */
  dots: z.object({ fine: z.number().int().min(4).max(60).default(40), near: z.number().int().min(4).max(40).default(18), mid: z.number().int().min(3).max(30).default(11), far: z.number().int().min(3).max(20).default(6) }).prefault({}),
  /** How a wing is dotted: share it covers, share of its dots in the black margin, share that are white spots. */
  wing: z.object({ cover: z.number().min(0.3).max(2).default(1), margin: z.number().min(0).max(0.6).default(0.27), spots: z.number().min(0).max(0.5).default(0.17) }).prefault({}),
  /** Largest radius of their rounds (each has its own below it; close to the board they are small). */
  radius: z.number().min(0.5).max(20).default(7.5),
  /** Times the model's own colours (linear), to push its orange a little to the red or back. */
  tint: z.tuple([z.number(), z.number(), z.number()]).default([1, 0.74, 1]),
  /** How they move: see `Habits` in motion.ts. */
  habits: z
    .object({
      breathPeriod: z.number().positive().default(HABITS.breathPeriod),
      breathLength: z.number().positive().default(HABITS.breathLength),
      flap: z.number().positive().default(HABITS.flap),
      outing: z.number().min(6).default(HABITS.outing),
      wakeShare: z.number().min(0).max(1).default(HABITS.wakeShare),
      wakeFlight: z.number().min(5).default(HABITS.wakeFlight),
      clearRounds: z.number().int().min(1).max(3).default(HABITS.clearRounds),
      lockReach: z.number().positive().default(HABITS.lockReach),
      lockShare: z.number().min(0).max(1).default(HABITS.lockShare),
      riverLap: z.number().min(5).default(HABITS.riverLap),
      riverSpread: z.number().min(0).default(HABITS.riverSpread),
      riverWidth: z.number().positive().default(HABITS.riverWidth),
      streamLap: z.number().min(10).default(HABITS.streamLap),
      streamShare: z.number().min(0).max(1).default(HABITS.streamShare),
      streamWidth: z.number().positive().default(HABITS.streamWidth),
      airReach: z.number().min(0).default(HABITS.airReach),
      airScale: z.number().positive().default(HABITS.airScale),
      sway: z.number().min(0).max(1).default(HABITS.sway),
    })
    .prefault({}),
  /** How much goes on and how the grove answers: see `Temper` in director.ts. */
  temper: z
    .object({
      nightFlight: z.number().min(0).max(1).default(TEMPER.nightFlight),
      dayFlight: z.number().min(0).max(1).default(TEMPER.dayFlight),
      laterFlight: z.number().min(0).max(1).default(TEMPER.laterFlight),
      heatFlight: z.number().min(0).max(1).default(TEMPER.heatFlight),
      musicFlight: z.number().min(0).max(1).default(TEMPER.musicFlight),
      clearShares: quad(...TEMPER.clearShares),
      clearOpens: quad(...TEMPER.clearOpens),
      riverShare: z.number().min(0).max(1).default(TEMPER.riverShare),
      clearLong: z.number().min(3).default(TEMPER.clearLong),
      clearLonger: z.number().min(0).default(TEMPER.clearLonger),
      wakeSeconds: z.number().positive().default(TEMPER.wakeSeconds),
      duskSeconds: z.number().positive().default(TEMPER.duskSeconds),
    })
    .prefault({}),
  light: z
    .object({
      /** Where sun and moon stand: degrees to the right of the board's axis (180 = behind the player), and above the horizon. */
      sunAt: z.tuple([z.number(), z.number()]).default([-12, 58]),
      moonAt: z.tuple([z.number(), z.number()]).default([140, 48]),
      /** Colours as written, and their strengths. */
      sun: zColor.default('#fff0d6'),
      sunStrength: z.number().min(0).default(1),
      moon: zColor.default('#a9bedd'),
      moonStrength: z.number().min(0).default(1.1),
      sky: zColor.default('#8d938c'),
      floor: zColor.default('#6a5644'),
      shadeStrength: z.number().min(0).default(2.2),
      /** The wings' under side, and how far it covers the pattern of the upper one. */
      under: zColor.default('#bd8e50'),
      underShare: z.number().min(0).max(1).default(0.58),
      /** Sun that shines through a wing, against sun it throws back. */
      through: z.number().min(0).default(1.25),
      /** The colour of a tree before the sun reaches it, and how much of their own its insects keep there. */
      dim: zColor.default('#b9c6cc'),
      asleep: z.number().min(0).max(1).default(0.35),
      /** How bright the first sun leaves a tree while the world is still dark, as a share of its light by day. */
      dawn: z.number().min(0).max(1.5).default(0.8),
    })
    .prefault({}),
  /** The faint warm light along the wing edges, at night. */
  glow: z.object({ color: zColor.default('#ffb060'), strength: z.number().min(0).default(0.2), bloom: z.number().min(0).max(1).default(0.35) }).prefault({}),
  /** Share of the sunlight on the wings that blooms. */
  bloom: z.number().min(0).max(1).default(0.06),
  /** How much darker a dot is at its rim: what keeps neighbours apart. */
  rim: z.number().min(0).max(1).default(0.2),
  /** What the distance fades them into, as the terrain's `haze`. */
  haze: z.object({ color: zColor.default('#4f656c'), density: z.number().positive().max(0.05).default(0.006) }).prefault({}),
});

type Params = z.infer<typeof schema>;

/** The unit vector towards something `azimuth` degrees right of the board's axis and `elevation` above the horizon. */
export function towards(azimuth: number, elevation: number): Rgb {
  const a = (azimuth * Math.PI) / 180;
  const e = (elevation * Math.PI) / 180;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
}

/** A manifest colour as light: what is written is what is seen at strength 1. */
const rgb = (hex: string, strength: number): Rgb => {
  const c = new Color(hex);
  return [c.r * strength, c.g * strength, c.b * strength];
};

/** The manifest's light as the shader's constants. */
export function lamps(l: Params['light'], glow: Params['glow']): Lamps {
  return {
    sunAt: towards(...l.sunAt),
    moonAt: towards(...l.moonAt),
    sun: rgb(l.sun, l.sunStrength),
    moon: rgb(l.moon, l.moonStrength),
    sky: rgb(l.sky, l.shadeStrength),
    floor: rgb(l.floor, l.shadeStrength),
    under: rgb(l.under, 1),
    underShare: l.underShare,
    through: l.through,
    glow: rgb(glow.color, 1),
    dim: rgb(l.dim, 1.6),
    asleep: l.asleep,
    dawn: l.dawn,
  };
}

/** Insects at a quality, against High. */
export const share = (detail: 'low' | 'medium' | 'high' | 'ultra', particles: number, density: number): number => Math.min(1.4, scaledCount(1000, detail, particles * density) / 1000);

/** What reduced motion leaves of it all: of the opening waves, of how far and fast anything goes, of the share in flight. */
export const restraint = (reducedMotion: boolean): { readonly breath: number; readonly calm: number; readonly flight: number } => (reducedMotion ? { breath: 0.6, calm: 0.33, flight: 0.3 } : { breath: 1, calm: 1, flight: 1 });

export const SIZES: readonly Size[] = ['far', 'mid', 'near', 'fine'];

/** Every home of the grove at a quality, by butterfly size (the same insects every time). */
export function homes(p: Pick<Params, 'seed' | 'radius' | 'light'>, density: number): Record<Size, Home[]> {
  const rand = seeded(p.seed * 7919);
  const sun = towards(...p.light.sunAt);
  const out = {} as Record<Size, Home[]>;
  for (const size of SIZES) out[size] = plant(size, { density, radius: p.radius, sun }, rand);
  promote(out.near, out.fine);
  return out;
}

/** Radius of a cluster, how far apart two of them are at least, and how many a side has. */
const BUNCH = { radius: 2.6, apart: 5.5, most: 5 } as const;

/** The clusters a landing wakes, left and right: the fullest bunches on the near trees, those next to the board first. */
export function clusters(near: readonly Home[]): [Spot[], Spot[]] {
  const side = (sign: number): Spot[] => {
    const here = near.filter((h) => h.x * sign > 0 && h.lie === 0 && h.y > FLOOR + 4 && h.y < EYE.y + Math.hypot(h.x, EYE.z - h.z) * 0.3);
    const bunch = (h: Home): Home[] => here.filter((o) => (o.x - h.x) ** 2 + (o.y - h.y) ** 2 + (o.z - h.z) ** 2 < BUNCH.radius ** 2);
    const edge = here.reduce((least, h) => Math.min(least, Math.abs(h.x)), Infinity);
    // The fullest first; one that hangs further from the board has to be fuller to count.
    const ranked = here.map((h) => ({ h, full: bunch(h).length / (1 + 0.07 * (Math.abs(h.x) - edge)) })).sort((a, b) => b.full - a.full);
    const spots: Spot[] = [];
    for (const { h, full } of ranked) {
      if (spots.length >= BUNCH.most || full < (ranked[0]?.full ?? 0) * 0.35) break;
      if (spots.some((s) => Math.hypot(s[0] - h.x, s[1] - h.y, s[2] - h.z) < BUNCH.apart)) continue;
      const all = bunch(h);
      const mean = (of: (o: Home) => number): number => all.reduce((sum, o) => sum + of(o), 0) / all.length;
      spots.push([mean((o) => o.x), mean((o) => o.y), mean((o) => o.z)]);
    }
    return spots.sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]));
  };
  return [side(-1), side(1)];
}

// --- The butterfly ---------------------------------------------------------------------------

/**
 * The surface of the scanned butterfly in the pose it was modelled in, both wings raised in a plain
 * V. The file is shared with other worlds, so its skeleton is put back the way it was.
 */
export function restingSurface(root: Object3D, seed: number): FlatButterfly {
  const kept: { bone: Object3D; p: Object3D['position']; q: Object3D['quaternion']; s: Object3D['scale'] }[] = [];
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    if (!(o instanceof SkinnedMesh)) return;
    for (const bone of o.skeleton.bones) kept.push({ bone, p: bone.position.clone(), q: bone.quaternion.clone(), s: bone.scale.clone() });
    o.skeleton.pose();
  });
  const flat = flatten(sampleModelDots(root, 5000, seed));
  for (const k of kept) {
    k.bone.position.copy(k.p);
    k.bone.quaternion.copy(k.q);
    k.bone.scale.copy(k.s);
  }
  root.updateMatrixWorld(true);
  // Not a butterfly (a test's stand-in, a broken file): the plain wings keep the grove alive.
  return flat.wing.length > 300 && flat.area > 0.06 && flat.area < 0.4 ? flat : flatten(plainWings());
}

// --- Buffers ---------------------------------------------------------------------------------

/** A triangle around the unit circle. */
const CORNERS = [0, 2, -Math.sqrt(3), -1, Math.sqrt(3), -1] as const;

/** One insect as triangles: three vertices a dot, three attributes. */
export function insectGeometry(dots: readonly WingDot[], tint: Rgb): { position: Float32Array; at: Float32Array; paint: Float32Array } {
  const n = dots.length * 3;
  const position = new Float32Array(n * 3);
  const at = new Float32Array(n * 4);
  const paint = new Float32Array(n * 4);
  dots.forEach((d, i) => {
    const key = d.kind === 'spot' ? ([1, 1, 1] as const) : tint;
    for (let c = 0; c < 3; c++) {
      const v = i * 3 + c;
      position.set([CORNERS[c * 2]!, CORNERS[c * 2 + 1]!, d.edge], v * 3);
      at.set([d.u, d.v, d.w, d.side], v * 4);
      paint.set([d.r * key[0], d.g * key[1], d.b * key[2], d.size], v * 4);
    }
  });
  return { position, at, paint };
}

/** The insects' own numbers, sixteen each. */
export function packHomes(list: readonly Home[]): { home: Float32Array; turn: Float32Array; self: Float32Array; path: Float32Array } {
  const n = Math.max(1, list.length);
  const home = new Float32Array(n * 4);
  const turn = new Float32Array(n * 4);
  const self = new Float32Array(n * 4);
  const path = new Float32Array(n * 4);
  list.forEach((h, i) => {
    home.set([h.x, h.y, h.z, h.size], i * 4);
    turn.set([h.out, h.lean, h.deep, h.climb], i * 4);
    self.set([h.a, h.b, h.tree, h.wake], i * 4);
    // On the ground there is no road up a tree: a negative one says so.
    path.set([h.radius, h.lie > 0.5 ? -1 : h.reach, h.tip, h.shade], i * 4);
  });
  return { home, turn, self, path };
}

// --- The material ----------------------------------------------------------------------------

const val = (n: unknown): Val => n as Val;
const vec = (n: V3 | V4): Vec => ({ x: val(n.x), y: val(n.y), z: val(n.z) });
const node = (v: Vec): V3 => vec3(v.x as never, v.y as never, v.z as never) as unknown as V3;

function buildMaterial(p: Params, flat: FlatButterfly, habits: Habits) {
  const u = {
    time: uniform(0),
    turn: uniform(0),
    breath: uniform(1),
    bask: uniform(1),
    wind: uniform(1),
    calm: uniform(1),
    glow: uniform(p.glow.strength),
    glints: uniform(0),
    brightness: uniform(1),
    presence: uniform(1),
    rivers: uniform(new Vector4(-1000, 0, -1000, 0)),
    clears: Array.from({ length: CLEAR_SLOTS }, () => uniform(new Vector4(-1000, 0, 0, 4))),
    locks: Array.from({ length: LOCK_SLOTS }, () => uniform(new Vector4(0, 500, 0, -1000))),
  };
  /** Of each tree: how far the sun is down it, the share in flight, seconds since it woke. */
  const trees = TREES.map(() => new Vector4(0, 0, 1000, 0));
  /** And where it joins the river and the stream, and whether it does. */
  const ways = TREES.map((t) => new Vector4(nearestOn(RIVER, Math.abs(t.x), 0, t.z, RIVER_COMES), nearestOn(STREAM, Math.abs(t.x), 0, t.z), t.size === 'far' ? 0 : 1, 0));

  const at = attribute('dotAt', 'vec4') as unknown as V4;
  const paint = attribute('dotPaint', 'vec4') as unknown as V4;
  const corner = attribute('position', 'vec3') as unknown as V3;
  const home = attribute('bugHome', 'vec4') as unknown as V4;
  const turn = attribute('bugTurn', 'vec4') as unknown as V4;
  const self = attribute('bugSelf', 'vec4') as unknown as V4;
  const path = attribute('bugPath', 'vec4') as unknown as V4;
  const treeIndex = int(self.z.add(0.5));
  const state = uniformArray(trees, 'vec4').element(treeIndex) as unknown as V4;
  const way = uniformArray(ways, 'vec4').element(treeIndex) as unknown as V4;

  // When a clear's front gets here: the world's own wave, read the way its other layers read it.
  const shape = frameUniforms.waveShape;
  const arrive = log(max(length(home.xyz.sub(frameUniforms.waveOrigin)), shape.x).div(shape.x)).mul(shape.y).div(shape.z);

  const insect: Insect = {
    home: vec(home),
    size: val(home.w),
    out: val(turn.x),
    lean: val(turn.y),
    lie: val(step(path.y, -0.5)),
    climb: val(turn.w),
    a: val(self.x),
    b: val(self.y),
    wake: val(self.w),
    radius: val(path.x),
    reach: val(path.y),
    tip: val(path.z),
    shade: val(path.w),
    front: val(state.x),
    active: val(state.y),
    lift: val(state.z),
    join: val(way.x),
    joinStream: val(way.y),
    roams: val(way.z),
    deep: val(turn.z),
    arrive: val(arrive),
  };
  const grove: Grove = {
    time: val(u.time),
    turn: val(u.turn),
    breath: val(u.breath),
    bask: val(u.bask),
    wind: val(u.wind),
    calm: val(u.calm),
    clears: u.clears.map((c) => ({ start: val(c.x), share: val(c.y), open: val(c.z), long: val(c.w) })),
    locks: u.locks.map((l) => ({ at: vec(l as unknown as V4), start: val(l.w) })),
    rivers: [
      { start: val(u.rivers.x), share: val(u.rivers.y) },
      { start: val(u.rivers.z), share: val(u.rivers.w) },
    ],
    air: (where, time) => vec(currents(node(where), time as unknown as F)),
  };

  // Once an insect: where it is and how it holds itself. Once a dot: its wing's angle and its place.
  const open = openness(insect, grove, habits);
  const body = pose(insect, grove, habits, open);
  const side = val(at.w);
  const outer = val(at.x.div(Math.max(1e-3, flat.reach)).mul(at.w.abs()).clamp(0, 1));
  const angle = wingAngle(insect, grove, habits, open, trembling(insect, grove, habits), body.aloft, outer);
  const local = wingPoint(side, val(at.x), val(at.y), val(at.z), flat.hinge, angle);
  const world = modelWorldMatrix.mul(vec4(node(toWorld(body, insect.size, local)), 1)).xyz as unknown as V3;

  const toEye = cameraPosition.sub(world);
  const dist = length(toEye) as unknown as F;
  // The crossfade between worlds takes them one by one.
  const here = smoothstep(self.x.mul(0.75), self.x.mul(0.75).add(0.25), u.presence);
  // A dot never falls below a pixel (it would flicker), and nothing hangs in the lens.
  const radius = max(paint.w.mul(home.w), pixelSize(dist).mul(1.2)).mul(0.5).mul(smoothstep(2.5, 6, dist)).mul(here);
  const eyeSpace = cameraViewMatrix.mul(vec4(world, 1));

  const sun = sunOn(insect);
  // The treble: here and there an edge catches the light for a moment, each insect in its own time.
  const glint = u.time.mul(self.x.mul(2.4).add(1.2)).add(self.y.mul(60)).sin().smoothstep(0.9, 1).mul(u.glints);
  const pane: Pane = {
    paint: vec(paint),
    edge: val(corner.z),
    face: turned(body, wingFace(side, angle)),
    eye: vec(toEye.div(max(dist, 1e-3)) as unknown as V3),
    sun,
    shade: insect.shade,
    open: open.max(body.aloft),
    day: val(environmentUniforms.daylight),
    glow: val(u.glow.mul(glint.mul(5).add(1))),
    bright: val(u.brightness),
  };
  const lit = lamps(p.light, p.glow);
  const wing = wingLight(pane, lit);
  const light = node(wing);
  const warm = node(edgeLight(pane, lit));
  const depth = dist.mul(p.haze.density);
  const clear = exp(depth.mul(depth).negate());
  const haze = vec3(...rgb(p.haze.color, 1));
  const colour = varying(mix(haze, light.add(warm), clear) as unknown as V3);
  // What blooms is what is seen: the night has no hold on this output.
  const shine = varying(node(asSeen(wing, pane.day)).mul(p.bloom).mul(sun as unknown as F).add(warm.mul(p.glow.bloom)).mul(clear) as unknown as V3);
  const disc = varying(vec2(corner.x, corner.y));

  const material = new MeshBasicNodeMaterial();
  material.name = 'monarchs:particles';
  material.vertexNode = cameraProjectionMatrix.mul(eyeSpace.add(vec4(corner.xy.mul(radius), 0, 0)));
  const r2 = disc.dot(disc);
  const rim = float(1).sub(r2.mul(p.rim));
  // Round by the alpha test; under multisampling the edge is worked out from the same value.
  material.colorNode = vec4(colour.mul(rim), float(1.5).sub(r2.sqrt()));
  material.alphaTest = 0.5;
  material.alphaToCoverage = true;
  material.transparent = false;
  material.depthWrite = true;
  material.side = DoubleSide;
  material.fog = false;
  material.mrtNode = mrt({ emissive: vec4(shine.mul(step(r2, 1)), 1) });
  return { material, uniforms: u, trees };
}

// --- The component ---------------------------------------------------------------------------

export const monarchSwarm: ComponentFactory<Params> = {
  type: 'monarchSwarm',
  version: 1,
  description: 'Thousands of monarch butterflies in dots: they hang on trees that are not drawn, breathe in waves at night, wake as the sun comes down each tree, fly rounds by day, and answer landings, clears and QUADs.',
  schema,
  async create(ctx: EnvironmentContext, p: Params): Promise<EnvironmentComponent> {
    const gltf = await ctx.assets.loadGLTF(p.model);
    let flat: FlatButterfly;
    try {
      flat = restingSurface(gltf.scene, p.seed);
    } finally {
      // Only its surface was wanted.
      ctx.assets.release(p.model);
    }
    const habits: Habits = { ...HABITS, ...p.habits, wakeSeconds: p.temper.wakeSeconds };
    const temper: Temper = p.temper;
    const held = restraint(ctx.quality.reducedMotion);
    const { material, uniforms: u, trees } = buildMaterial(p, flat, habits);
    const planted = homes(p, share(ctx.quality.detail, ctx.quality.particles, p.density));

    const group = new Group();
    group.name = 'monarchs';
    const geometries: InstancedBufferGeometry[] = [];
    for (const size of SIZES) {
      const list = planted[size];
      if (list.length === 0) continue;
      const dots = butterflyDots(flat, { dots: p.dots[size], margin: p.wing.margin, spots: p.wing.spots, cover: p.wing.cover });
      const g = insectGeometry(dots, p.tint);
      const packed = packHomes(list);
      const geometry = new InstancedBufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(g.position, 3));
      geometry.setAttribute('dotAt', new Float32BufferAttribute(g.at, 4));
      geometry.setAttribute('dotPaint', new Float32BufferAttribute(g.paint, 4));
      geometry.setAttribute('bugHome', new InstancedBufferAttribute(packed.home, 4));
      geometry.setAttribute('bugTurn', new InstancedBufferAttribute(packed.turn, 4));
      geometry.setAttribute('bugSelf', new InstancedBufferAttribute(packed.self, 4));
      geometry.setAttribute('bugPath', new InstancedBufferAttribute(packed.path, 4));
      geometry.instanceCount = list.length;
      geometries.push(geometry);
      const mesh = new Mesh(geometry, material);
      mesh.name = `monarchs-${size}`;
      mesh.frustumCulled = false;
      group.add(mesh);
    }

    // The river has let go of the last one when those furthest along it, and last to board, have flown their lap.
    const director = new Director(temper, { riverLasts: habits.riverSpread + habits.riverLap * (1 + RIVER_COMES), breathPeriod: habits.breathPeriod, clusters: clusters([...planted.near, ...planted.fine]) });
    const reactive = {
      /** All light on the wings. */
      brightness: u.brightness,
      /** The warm light along their edges. */
      glow: u.glow,
      /** Edges that catch the light for a moment, here and there (0 = none). */
      glints: uniform(0),
      /** Strength of the opening waves at rest. */
      breath: uniform(1),
      /** How far the sunlit ones open. */
      bask: u.bask,
      /** Share in flight, times. */
      flight: uniform(1),
      /** Strength of the air that carries them. */
      wind: u.wind,
    };

    /** What the player's settings leave of an answer (reduced motion and calm world events lower it). */
    const strength = (): number => Math.min(1, Math.max(0, frameUniforms.waveMotion.value));

    const write = (): void => {
      u.time.value = director.time;
      u.turn.value = director.turn;
      u.glints.value = Math.max(0, reactive.glints.value) * frameUniforms.flashLimit.value;
      u.breath.value = Math.max(0, reactive.breath.value) * held.breath;
      u.calm.value = held.calm;
      const flight = Math.max(0, reactive.flight.value) * held.flight;
      director.trees.forEach((s, i) => trees[i]!.set(s.front, Math.min(0.8, s.active * flight), s.lift, 0));
      director.clears.forEach((c, i) => u.clears[i]!.value.set(c.start, c.share, c.open * frameUniforms.flashLimit.value, c.long));
      director.locks.forEach((l, i) => u.locks[i]!.value.set(l.x, l.y, l.z, l.start));
      const [r0, r1] = director.rivers;
      u.rivers.value.set(r0.start, r0.share, r1.start, r1.share);
    };
    write();

    return {
      object: group,
      reactive,
      update(frame) {
        const music = 0.5 + (frame.music.intensity - 0.5) * Math.min(1, frame.levels.music);
        director.update({ dt: frame.dt, daylight: frame.game.daylight ?? 1, progress: frame.game.progress, heat: frame.game.heat, intensity: frame.music.active ? music : 0.5, phrase: frame.music.active ? frame.music.phrase : -1 });
        write();
      },
      onGameEvent(event) {
        if (event.kind === 'clear') director.clear(event.lines, strength());
        else if (event.kind === 'lock') director.lock(event.column ?? 5, strength());
      },
      onCall(call) {
        // A call-in sends a wave of openings and a few insects up, as a small clear does.
        if (call.action === 'burst') director.clear(Math.max(1, Math.min(3, Number(call.params['lines'] ?? 1))), strength());
      },
      setPresence(v) {
        u.presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        for (const g of geometries) g.dispose();
        material.dispose();
      },
    };
  },
};
