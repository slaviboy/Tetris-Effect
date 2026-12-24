import { BufferGeometry, Color, DataTexture, DoubleSide, DynamicDrawUsage, Euler, Group, InstancedMesh, LinearFilter, Matrix3, Matrix4, Mesh, MeshBasicNodeMaterial, Quaternion, RedFormat, SkinnedMesh, Vector3, Vector4, type BufferAttribute, type Node, type Object3D } from 'three/webgpu';
import { abs, cross, dFdx, dFdy, dot, float, instanceIndex, int, length, mix, normalize, positionWorld, pow, sign, sin, smoothstep, step, texture, uniformArray, varying, vec2, vec3 } from 'three/tsl';
import { clearFront, dotCloud, floatUniform, sampleModelDots, scaledCount, seeded, z, zVec3, type ComponentFactory, type EnvironmentContext, type ModelDots } from '@prismfall/sdk';
import { litAt } from './colony';
import { answering } from './echo';
import { EYE, type Cave, type Hit } from './field';
import { noPoints, surveyFigure, UNCOVERED, type Body, type Uncovered } from './figureScan';
import { colorAt, dotPixels, held, linearStops, standingLight } from './rock';
import { acrossOf } from './scan';
import { cast, echoLight, hollow, inSlices, lampLight, lit, pixelsAt, release, returned, unmirror, type EchoNodes, type F, type V3, type V4 } from './shared';

/**
 * Real things in the cave: clusters of crystals, a boat, stalagmites, flowstone. They obey the law
 * of this world: a model is surveyed in points like the rock (`figureScan.ts`), dark until a sound
 * reaches it, coloured by how far away it is and mirrored in the lake. What lies behind it is hidden
 * by its real body, which is black, or holds a little of the light its points give (`solid`).
 */

const zHex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** A place a model stands at. */
const zPlace = z.object({
  /** World x and z of its foot. */
  at: z.tuple([z.number(), z.number()]),
  /** What it stands on: the rock, the water, or nothing (then `lift` is the height of its foot in the world). */
  on: z.enum(['rock', 'water', 'air']).default('rock'),
  /** How far above that its foot is (negative sinks it in). */
  lift: z.number().default(0),
  /** Degrees it is turned about its upright, then leans forward, then to its side. */
  turn: zVec3.default([0, 0, 0]),
  /** World units its longest side measures, whatever units the file is in. */
  size: z.number().min(0.05).max(400).default(4),
});
export type Place = z.infer<typeof zPlace>;

const PLACES_MAX = 12;

const schema = z.object({
  src: z.string(),
  /** Where it stands: the same model may stand in several places. */
  places: z.array(zPlace).min(1).max(PLACES_MAX),
  /** How far apart the points of a row stand at High detail, in pixels of a 1080-line picture; its rows stand a third further apart, its edges are drawn closer. */
  apart: z.number().min(1.5).max(20).default(3.6),
  /** Diameter of a point in the same pixels: near (40 units) and far (300); how far the sizes vary, and how much larger an edge's points are. */
  dot: z.tuple([z.number(), z.number()]).default([3.7, 2.7]),
  vary: z.number().min(0).max(1).default(0.3),
  edgeSize: z.number().min(0).max(2).default(0.25),
  /** Share of a colour of its own in place of the cave's colour by distance: `color`, or its texture's, times `tint`. */
  own: z.number().min(0).max(1).default(0.3),
  color: zHex.optional(),
  tint: zHex.default('#ffffff'),
  /** How much a point on an open face keeps of the light an edge gets, and how sharp two faces must meet (0..2: the difference of the ways they face) to have an edge: low for a crystal, high for weathered stone. */
  plain: z.number().min(0).max(1).default(0.5),
  crease: z.number().min(0.05).max(2).default(0.5),
  /** What its body gives back of the light its points get: its colour, and how much. */
  solid: z.object({ color: zHex, light: z.number().min(0).max(2) }).optional(),
  /** Light that is always there: its edges at night, all of it by day; and the distance that light reaches at nightfall and in full daylight, as on the rock. */
  night: z.number().min(0).max(4).default(0.35),
  day: z.number().min(0).max(4).default(0.95),
  reach: z.tuple([z.number(), z.number()]).default([70, 520]),
  /** How loudly it answers an echo (the rock: 1), and the light that goes on ringing in it afterwards, for how many seconds. */
  echo: z.number().min(0).max(4).default(1),
  rings: z.object({ light: z.number().min(0).max(4), seconds: z.number().min(0.1).max(30) }).default({ light: 0, seconds: 4 }),
  /** Light of its own, which nothing has to wake. */
  glow: z.object({ color: zHex, light: z.number().min(0).max(4) }).default({ color: '#9fe8ff', light: 0 }),
  front: z.number().min(0).max(3).default(0.7),
  /** How much brighter than full it can become (the rock: the same). */
  hold: z.number().min(0.05).max(8).default(0.55),
  /** How far the roof must be settled by glow-worms (0..1, as the run goes) before it is there; 0: always. */
  from: z.number().min(0).max(1).default(0),
  /** What floats rises, falls and leans: world units, degrees, and seconds for one time. */
  bob: z.object({ height: z.number().min(0).max(3), lean: z.number().min(0).max(12), seconds: z.number().min(0.5).max(60) }).default({ height: 0.12, lean: 1.6, seconds: 5.4 }),
  /** A lantern it carries: where (shares of its size to the side, up and ahead of its foot), its colour, its light on what is near, how far that reaches, how bright the flame is, and within how many units it lights the thing itself. */
  lamp: z
    .object({
      at: zVec3,
      color: zHex.default('#ffae57'),
      light: z.number().min(0).max(8).default(1.6),
      reach: z.number().min(1).max(200).default(26),
      flame: z.number().min(0).max(12).default(3.2),
      close: z.number().min(0.1).max(50).default(2.2),
    })
    .optional(),
  /** Its image in the lake. */
  mirror: z.boolean().default(true),
  seed: z.number().int().default(1),
});
type Params = z.infer<typeof schema>;

/** For the tests: the layer's parameters with their defaults. */
export const figureParams = (given: z.input<typeof schema>): Params => schema.parse(given);

/** The height a place's foot is at. */
export const footOf = (place: Place, cave: Pick<Cave, 'floor' | 'lake'>): number => (place.on === 'air' ? 0 : place.on === 'water' ? cave.lake : cave.floor(place.at[0], place.at[1])) + place.lift;

/** Stands a model at a place: from its file's own space to the world, its foot down and its longest side `size` long. */
export function standing(place: Place, foot: number, low: readonly [number, number, number], high: readonly [number, number, number]): Matrix4 {
  const longest = Math.max(1e-6, high[0] - low[0], high[1] - low[1], high[2] - low[2]);
  const rad = Math.PI / 180;
  const turn = new Quaternion().setFromEuler(new Euler(place.turn[1] * rad, place.turn[0] * rad, place.turn[2] * rad, 'YXZ'));
  const scale = place.size / longest;
  return new Matrix4()
    .compose(new Vector3(place.at[0], foot, place.at[1]), turn, new Vector3(scale, scale, scale))
    .multiply(new Matrix4().makeTranslation(-(low[0] + high[0]) / 2, -low[1], -(low[2] + high[2]) / 2));
}

/** The triangles of all parts of a model in one, in its file's own space. A part without normals is one of flat faces: each looks its own way. */
export function bodyOf(scene: Object3D): Body {
  scene.updateWorldMatrix(true, true);
  const home = new Matrix4().copy(scene.matrixWorld).invert();
  const positions: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  const v = new Vector3();
  scene.traverse((o) => {
    if (!(o instanceof Mesh) || o instanceof SkinnedMesh || !o.geometry.attributes.position) return;
    const geometry = o.geometry.attributes.normal ? o.geometry : flatFaces(o.geometry);
    const { position, normal } = geometry.attributes as { position: BufferAttribute; normal: BufferAttribute };
    const own = new Matrix4().copy(home).multiply(o.matrixWorld);
    const turn = new Matrix3().getNormalMatrix(own);
    const from = positions.length / 3;
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(own);
      positions.push(v.x, v.y, v.z);
      v.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
      normals.push(v.x, v.y, v.z);
    }
    const list = geometry.index;
    const n = list ? list.count : position.count;
    for (let i = 0; i < n; i++) index.push(from + (list ? list.getX(i) : i));
  });
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), index: Uint32Array.from(index) };
}

/** A copy of a shape in which every triangle has its own corners and faces its own way. */
function flatFaces(geometry: BufferGeometry): BufferGeometry {
  const bare = new BufferGeometry().setAttribute('position', geometry.attributes.position!).setIndex(geometry.index);
  const flat = geometry.index ? bare.toNonIndexed() : bare.clone();
  flat.computeVertexNormals();
  return flat;
}

/** Looks up the model's own colour near a place on it, from dots strewn over it (`sampleModelDots`). */
export function paintOf(dots: Pick<ModelDots, 'count' | 'positions' | 'colors' | 'min' | 'max'>): (x: number, y: number, z: number) => readonly [number, number, number] {
  const cell = Math.max(dots.max[0] - dots.min[0], dots.max[1] - dots.min[1], dots.max[2] - dots.min[2], 1e-6) / 14;
  const at = (x: number, y: number, zz: number): number[] => [Math.floor((x - dots.min[0]) / cell), Math.floor((y - dots.min[1]) / cell), Math.floor((zz - dots.min[2]) / cell)];
  const key = (i: number, j: number, k: number): number => (i + 8) * 1024 + (j + 8) * 32 + (k + 8);
  const bins = new Map<number, number[]>();
  for (let i = 0; i < dots.count; i++) {
    const [a, b, c] = at(dots.positions[i * 3]!, dots.positions[i * 3 + 1]!, dots.positions[i * 3 + 2]!) as [number, number, number];
    const bin = bins.get(key(a, b, c));
    if (bin) bin.push(i);
    else bins.set(key(a, b, c), [i]);
  }
  return (x, y, zz) => {
    const [a, b, c] = at(x, y, zz) as [number, number, number];
    let [best, most] = [-1, Infinity];
    for (let i = a - 1; i <= a + 1; i++)
      for (let j = b - 1; j <= b + 1; j++)
        for (let k = c - 1; k <= c + 1; k++)
          for (const d of bins.get(key(i, j, k)) ?? []) {
            const off = (dots.positions[d * 3]! - x) ** 2 + (dots.positions[d * 3 + 1]! - y) ** 2 + (dots.positions[d * 3 + 2]! - zz) ** 2;
            if (off < most) [best, most] = [d, off];
          }
    return best < 0 ? [0.5, 0.5, 0.5] : [dots.colors[best * 3]!, dots.colors[best * 3 + 1]!, dots.colors[best * 3 + 2]!];
  };
}

/** How a floating thing lies at a moment: small turns (radians) and its rise. The shader moves its points by the same numbers. */
export function rocking(time: number, x: number, zz: number, bob: Params['bob'], share: number): { roll: number; pitch: number; lift: number } {
  const w = (Math.PI * 2) / bob.seconds;
  const lean = ((bob.lean * Math.PI) / 180) * share;
  return { roll: lean * Math.sin(w * time + x), pitch: 0.6 * lean * Math.sin(w * 0.77 * time + zz), lift: bob.height * share * Math.sin(w * 1.21 * time + 1) };
}

/** Points of the flame itself. */
const FLAME = 14;
/** Pixels of a 1080-line picture to one unit at the distance of one unit (`pixelsAt`). */
const PIXEL = 1407;
/** How wide a bundle of lines of sight is that asks the rock once how far it is open (a tangent). */
const BUNDLE = 0.02;

const vec4At = (array: ReturnType<typeof uniformArray>, i: F): V4 => cast<V4>((array as unknown as { element(n: Node<'int'>): unknown }).element(cast<Node<'int'>>(int(i.add(0.5)))));

/** The little pictures of what the rock leaves uncovered (`Uncovered`), one above the other. */
function stack(seen: readonly Uncovered[]): DataTexture {
  const data = new Uint8Array(UNCOVERED * UNCOVERED * seen.length);
  seen.forEach((s, i) => data.set(s.seen, i * UNCOVERED * UNCOVERED));
  const map = new DataTexture(data, UNCOVERED, UNCOVERED * seen.length, RedFormat);
  map.magFilter = map.minFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

/** 1 where the body of an instance is seen at `at`, 0 where rock stands before it. */
function pastTheRock(map: DataTexture, seen: readonly Uncovered[], at: V3): F {
  const boxes = uniformArray(seen.map((s) => new Vector4(...s.box)), 'vec4');
  const which = varying(cast<F>(float(instanceIndex)));
  const box = vec4At(boxes, which);
  const depth = float(EYE.z).sub(at.z);
  const uv = vec2(at.x.sub(EYE.x).div(depth).sub(box.x).div(box.z), at.y.sub(EYE.y).div(depth).sub(box.y).div(box.w)).clamp(0.5 / UNCOVERED, 1 - 0.5 / UNCOVERED);
  return cast<F>(smoothstep(0.35, 0.65, texture(map, vec2(uv.x, uv.y.add(which.add(0.5).floor()).div(seen.length))).r));
}

export const echoFigures: ComponentFactory<Params> = {
  type: 'echoFigures',
  version: 1,
  description: 'Real models in the echo cave: points off their surface, lit by the echoes like the rock and mirrored in the lake.',
  schema,
  async create(ctx: EnvironmentContext, p) {
    const h = await hollow(ctx);
    const lake = h.options.lake;
    const gltf = await ctx.assets.loadGLTF(p.src);
    // Fewer points stand further apart, and are a little larger for it.
    const share = scaledCount(1000, ctx.quality.detail, ctx.quality.particles) / 1000;
    const apart = p.apart / Math.sqrt(share) / PIXEL;
    const body = bodyOf(gltf.scene);
    const dots = sampleModelDots(gltf.scene, 2500, p.seed);
    const paint = paintOf(dots);
    const points = noPoints();
    const paints: number[] = [];
    const feet = Array.from({ length: PLACES_MAX }, () => new Vector4(0, 0, 0, 0));
    const rock: Hit = { x: 0, y: 0, z: 0 };
    // Rock before it hides it, and so does the rock its foot is sunk in.
    // Lines of sight that run side by side share the open part of their way.
    const open = new Map<number, number>();
    const hidden = (across: number, rise: number, far: number): boolean => {
      const [i, j] = [Math.floor(across / BUNDLE), Math.floor(rise / BUNDLE)];
      const key = (i + 512) * 1024 + j + 512;
      let from = open.get(key);
      if (from === undefined) open.set(key, (from = h.cave.clear((i + 0.5) * BUNDLE, (j + 0.5) * BUNDLE, BUNDLE * 0.75) * 0.985 - 0.2));
      const t = from < far ? h.cave.look(across, rise, rock, Math.max(6, from), far) : -1;
      return t > 0 && t < far - 0.3;
    };
    const stands = p.places.map((place) => {
      const foot = footOf(place, h.cave);
      return { place, foot, to: standing(place, foot, dots.min, dots.max) };
    });
    const local = new Vector3();
    const openings: Uncovered[] = [];
    await inSlices(
      (function* () {
        for (const [i, { place, foot, to }] of stands.entries()) {
          feet[i]!.set(place.at[0], foot, place.at[1], place.on === 'water' ? 1 : 0);
          const back = new Matrix4().copy(to).invert();
          for (const mirrored of p.mirror ? [false, true] : [false]) {
            const from = points.far.length;
            // The water blurs what it returns: an image needs fewer points.
            openings.push(surveyFigure(body, to, i, { apart: mirrored ? apart * 1.4 : apart, size: place.size, lake, mirrored, crease: p.crease, seed: p.seed, hidden }, points));
            for (let k = from; k < points.far.length; k++) {
              local.fromArray(points.place, k * 3);
              if (mirrored) local.y = 2 * lake - local.y;
              paints.push(...paint(...local.applyMatrix4(back).toArray()));
            }
            yield;
          }
        }
      })(),
    );

    // The flame: a few points where the lantern hangs, and their image.
    const carrier = stands[0]!;
    const flameAt = new Vector3();
    if (p.lamp) {
      const turn = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(carrier.to));
      flameAt.set(...p.lamp.at).multiplyScalar(carrier.place.size).applyQuaternion(turn).add(new Vector3(carrier.place.at[0], carrier.foot, carrier.place.at[1]));
    }
    const rand = seeded(p.seed * 71 + 3);
    const thing = points.far.length;
    if (p.lamp) {
      for (let i = 0; i < FLAME * (p.mirror ? 2 : 1); i++) {
        const image = i >= FLAME;
        const s = 0.012 * carrier.place.size;
        const y = flameAt.y + s * (rand() * 2.4 - 0.6);
        points.place.push(flameAt.x + s * (rand() - 0.5), image ? 2 * lake - y : y, flameAt.z + s * (rand() - 0.5));
        points.facing.push(0, 0, 1);
        paints.push(1, 1, 1);
        points.edge.push(1);
        points.far.push(Math.hypot(flameAt.x - EYE.x, flameAt.y - EYE.y, EYE.z - flameAt.z));
        points.mirror.push(image ? 0.5 : 0);
        points.which.push(0);
      }
    }
    const n = points.far.length;
    const stops = linearStops(h.options.colors);
    const tint = new Color(p.tint);
    const plain = p.color ? new Color(p.color) : null;
    const grow = Math.min(1.5, share ** -0.42);
    const flame = new Color(p.lamp?.color ?? '#ffffff');
    const sizes = new Float32Array(n);
    const colors = new Float32Array(n * 3);
    const extra = new Float32Array(n * 4);
    const extraB = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const far = points.far[i]!;
      const burns = i >= thing;
      sizes[i] = pixelsAt(burns ? 7 : dotPixels(p.dot, far) * (1 + p.vary * (rand() * 1.5 - 0.75)) * (1 + p.edgeSize * points.edge[i]!) * grow, far);
      const c = colorAt(stops, far);
      const own = plain ? [plain.r, plain.g, plain.b] : [tint.r * paints[i * 3]!, tint.g * paints[i * 3 + 1]!, tint.b * paints[i * 3 + 2]!];
      for (let k = 0; k < 3; k++) colors[i * 3 + k] = burns ? [flame.r, flame.g, flame.b][k]! : c[k]! + (own[k]! - c[k]!) * p.own;
      const [nx, ny, nz] = [points.facing[i * 3]!, points.facing[i * 3 + 1]!, points.facing[i * 3 + 2]!];
      const across = Math.abs(acrossOf(points.place[i * 3]!, points.place[i * 3 + 2]!));
      const t = Math.max(0, Math.min(1, (across - 0.2) / 0.17));
      extra.set([points.mirror[i]!, burns ? -1 : standingLight(nx, ny, nz, 1), 0.3 + 0.7 * t * t * (3 - 2 * t), points.which[i]!], i * 4);
      extraB.set([nx, ny, nz, points.edge[i]!], i * 4);
    }

    const time = cast<F>(ctx.uniforms.time);
    const u = { glow: floatUniform(1), answer: floatUniform(1) };
    const places = uniformArray(feet, 'vec4');
    const eye = vec3(EYE.x, EYE.y, EYE.z);
    const glow = new Color(p.glow.color);
    const lively = h.u.calmMotion;
    const w = (Math.PI * 2) / p.bob.seconds;
    const lean = (p.bob.lean * Math.PI) / 180;
    let echoes: EchoNodes | null = null;
    const cloud = dotCloud({
      positions: Float32Array.from(points.place),
      sizes,
      colors,
      extra,
      extraB,
      seed: p.seed,
      bloom: 0.18,
      minPixels: 1.1,
      name: 'echo-figures:particles',
      position: (d) => {
        const real = unmirror(d.home, lake);
        const n3 = cast<V3>(d.extraB.xyz);
        echoes = echoLight(h, real, n3, p.rings.light > 0 ? p.rings : undefined);
        // `rocking`, for what floats.
        const foot = vec4At(places, cast<F>(d.extra.w));
        const rel = real.sub(foot.xyz);
        const much = lively.mul(foot.w);
        const roll = sin(time.mul(w).add(foot.x)).mul(lean).mul(much);
        const pitch = sin(time.mul(w * 0.77).add(foot.z)).mul(0.6 * lean).mul(much);
        const lift = sin(time.mul(w * 1.21).add(1)).mul(p.bob.height).mul(much);
        const moved = real.add(vec3(roll.mul(rel.y).negate(), roll.mul(rel.x).sub(pitch.mul(rel.z)).add(lift), pitch.mul(rel.y)));
        const mirrored = step(1e-4, d.extra.x);
        const seen = vec3(moved.x, mix(moved.y, float(2 * lake).sub(moved.y), mirrored), moved.z);
        // A little off its body, which would cut the points in half.
        return cast<V3>(seen.add(normalize(eye.sub(seen)).mul(d.size.mul(0.9))));
      },
      light: (d) => {
        const real = unmirror(d.home, lake);
        const n3 = cast<V3>(d.extraB.xyz);
        const { light } = echoes as EchoNodes;
        const burns = step(d.extra.y, -0.5);
        const shade = d.extra.y.max(0);
        const edge = cast<F>(d.extraB.w);
        const sharp = mix(float(p.plain), float(1), edge);
        // As on the rock: the light that stays is on the edges at night, on all of it by day, and the near cave has it first.
        const reach = mix(float(p.reach[0]), float(p.reach[1]), h.u.day).mul(h.u.close.mul(-0.4).add(1));
        const near = smoothstep(reach.mul(0.45), reach, length(real.sub(eye))).oneMinus();
        const night = pow(edge, 1.6).mul(p.night).mul(mix(float(0.35), float(1), near));
        const rest = mix(night, sharp.mul(shade).mul(p.day).mul(mix(float(0.3), float(1), near)), h.u.day);
        const heard = light.mul(p.echo).mul(sharp.mul(0.75).add(0.25)).mul(shade.mul(0.55).add(0.5)).mul(u.answer);
        // Beyond full it rises ever less, so that its colour does not bleach.
        const all = held(cast<F>(rest.add(heard).add(clearFront(real).mul(p.front).mul(sharp))), p.hold);
        const own = vec3(glow.r, glow.g, glow.b).mul(p.glow.light).mul(edge.mul(0.75).add(0.25)).mul(u.glow);
        // What carries the lantern is lit by it close by only: its far end stays in the dark.
        const off = p.lamp ? length(cast<V4>(h.u.lamp).xyz.sub(real)).div(p.lamp.close) : null;
        const lampOn = lampLight(h, real, n3).mul(sharp).mul(off ? off.mul(off).add(1).reciprocal().mul(2.2) : float(1.4));
        const itself = d.color.mul(all).add(own).add(lampOn);
        // A small flame never burns quite still.
        const flicker = sin(time.mul(5.1).add(d.seed.mul(6))).mul(0.1).add(sin(time.mul(8.7).add(1)).mul(0.06)).add(1);
        const flameNow = d.color.mul(p.lamp?.flame ?? 0).mul(flicker);
        const mirrored = step(1e-4, d.extra.x);
        return cast<V3>(mix(itself, flameNow, burns).mul(d.extra.z).mul(mix(float(1), d.extra.x, mirrored)).mul(p.from > 0 ? lit(h, cast<F>(float(p.from))) : float(1)));
      },
      scale: () => (p.from > 0 ? cast<F>(step(1e-3, lit(h, cast<F>(float(p.from))))) : cast<F>(float(1))),
    });

    // Its body: what is behind it is not seen through it.
    const object = new Group();
    object.name = 'echo-figures';
    const flesh = new MeshBasicNodeMaterial();
    flesh.color.set(0x000000);
    flesh.fog = false;
    // A mirrored body has its faces the other way round.
    flesh.side = DoubleSide;
    const there = floatUniform(1);
    const uncovered = p.solid ? stack(openings) : null;
    if (p.solid && uncovered) {
      const at = cast<V3>(positionWorld);
      const image = step(at.y, lake);
      const real = unmirror(at, lake);
      const toEye = normalize(eye.sub(at));
      // Its flat faces, each with a light of its own: that is what makes it a crystal, or planks.
      const flat = normalize(cross(dFdx(at), dFdy(at)));
      const seen = flat.mul(sign(dot(flat, toEye)));
      const n3 = cast<V3>(vec3(seen.x, mix(seen.y, seen.y.negate(), image), seen.z));
      const key = dot(n3, normalize(vec3(-0.6, 0.62, 0.5))).max(0);
      const facet = key.mul(key).mul(0.95).add(pow(dot(seen, toEye).max(0).oneMinus(), 2).mul(0.45)).add(0.08);
      const heard = varying(echoLight(h, real, undefined, p.rings.light > 0 ? p.rings : undefined).light);
      const light = held(cast<F>(heard.mul(p.echo).mul(u.answer).add(mix(float(p.night * 0.3), float(p.day * 0.5), h.u.day))), p.hold);
      const lampOn = p.lamp ? lampLight(h, real, n3).mul(length(cast<V4>(h.u.lamp).xyz.sub(real)).div(p.lamp.close).pow(2).add(1).reciprocal()) : vec3(0, 0, 0);
      const across = abs(at.x.sub(EYE.x).div(eye.z.sub(at.z)));
      const c = new Color(p.solid.color);
      flesh.colorNode = vec3(c.r, c.g, c.b)
        .mul(facet.mul(light).add(lampOn))
        .mul(p.solid.light)
        .mul(smoothstep(0.2, 0.37, across).mul(0.7).add(0.3))
        .mul(mix(float(1), returned(at), image))
        .mul(p.from > 0 ? lit(h, cast<F>(float(p.from))) : float(1))
        .mul(pastTheRock(uncovered, openings, at))
        .mul(there);
    }
    gltf.scene.updateWorldMatrix(true, true);
    const home = new Matrix4().copy(gltf.scene.matrixWorld).invert();
    const parts: Mesh[] = [];
    gltf.scene.traverse((o: Object3D) => {
      if (o instanceof Mesh && !(o instanceof SkinnedMesh)) parts.push(o);
    });
    // One drawing for each part of the model, whatever the number of places, their images included.
    const stances = stands.flatMap((stand) => (p.mirror ? [false, true] : [false]).map((image) => ({ stand, image })));
    const floats = stands.some((s) => s.place.on === 'water');
    const bodies = parts.map((part) => {
      const mesh = new InstancedMesh(part.geometry, flesh, stances.length);
      mesh.name = 'echo-figures:body';
      mesh.frustumCulled = false;
      if (floats) mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      object.add(mesh);
      return { mesh, own: new Matrix4().copy(home).multiply(part.matrixWorld) };
    });
    object.add(cloud.object);

    const under = new Matrix4().makeTranslation(0, 2 * lake, 0).multiply(new Matrix4().makeScale(1, -1, 1));
    const lie = new Matrix4();
    const lampNow = new Vector3();
    let presence = 1;
    let stood = false;
    const now4 = new Matrix4();
    const place = (now: number): void => {
      const shown = (p.from <= 0 || litAt(h.u.growth.value, p.from) > 0.5) && presence > 0.4;
      stances.forEach(({ stand, image }, i) => {
        const afloat = stand.place.on === 'water';
        // What stands on rock is put there once.
        if (stood && !afloat) return;
        const [x, zz] = stand.place.at;
        const y = stand.foot;
        const { roll, pitch, lift } = rocking(now, x, zz, p.bob, afloat ? lively.value : 0);
        // The same small turn about its foot as the points make.
        lie.set(1, -roll, 0, roll * y, roll, 1, -pitch, -roll * x + pitch * zz + lift, 0, pitch, 1, -pitch * y, 0, 0, 0, 1);
        if (image) lie.premultiply(under);
        lie.multiply(stand.to);
        for (const b of bodies) b.mesh.setMatrixAt(i, now4.multiplyMatrices(lie, b.own));
      });
      for (const b of bodies) {
        if (!stood || floats) b.mesh.instanceMatrix.needsUpdate = true;
        b.mesh.visible = shown;
      }
      stood = true;
      if (!p.lamp) return;
      const { roll, pitch, lift } = rocking(now, carrier.place.at[0], carrier.place.at[1], p.bob, carrier.place.on === 'water' ? lively.value : 0);
      const [rx, ry, rz] = [flameAt.x - carrier.place.at[0], flameAt.y - carrier.foot, flameAt.z - carrier.place.at[1]];
      lampNow.set(flameAt.x - roll * ry, flameAt.y + roll * rx - pitch * rz + lift, flameAt.z + pitch * ry);
      const flicker = 1 + 0.07 * Math.sin(5.1 * now) + 0.05 * Math.sin(8.7 * now + 1);
      h.u.lamp.value.set(lampNow.x, lampNow.y, lampNow.z, p.lamp.light * flicker * presence * (p.from > 0 ? litAt(h.u.growth.value, p.from) : 1));
    };
    if (p.lamp) {
      h.u.lampColor.value.set(p.lamp.color);
      h.u.lampReach.value = p.lamp.reach;
    }
    place(0);
    return {
      object,
      reactive: { ...cloud.reactive, glow: u.glow },
      update(frame) {
        h.tick(frame);
        u.answer.value = answering(ctx.uniforms.effectsIntensity.value, ctx.uniforms.flashLimit.value);
        place(ctx.uniforms.time.value);
      },
      setPresence(v) {
        presence = v;
        there.value = v;
        cloud.setPresence(v);
      },
      dispose() {
        if (p.lamp) h.u.lamp.value.w = 0;
        cloud.dispose();
        // The bodies share the file's own geometry.
        for (const b of bodies) b.mesh.dispose();
        flesh.dispose();
        uncovered?.dispose();
        ctx.assets.release(p.src);
        release(ctx, h);
      },
    };
  },
};
