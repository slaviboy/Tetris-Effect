import { Color, DoubleSide, DynamicDrawUsage, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, Quaternion, SkinnedMesh, Vector3, Vector4, type Node, type Object3D } from 'three/webgpu';
import { float, int, max, mix, normalize, sin, step, uniformArray, vec3 } from 'three/tsl';
import { clearFront, dotCloud, floatUniform, sampleModelDots, scaledCount, seeded, z, zVec3, type ComponentFactory, type EnvironmentContext, type ModelDots } from '@prismfall/sdk';
import { litAt } from './colony';
import { answering } from './echo';
import { EYE, type Cave } from './field';
import { colorAt, dotPixels, linearStops, standingLight } from './rock';
import { acrossOf, waterReturns } from './scan';
import { cast, echoLight, hollow, lampLight, lit, pixelsAt, release, unmirror, type EchoNodes, type F, type V3, type V4 } from './shared';

/**
 * Real things in the cave: a cluster of crystals, a boat, a scan of a stalagmite. They obey the law
 * of this world: a model is drawn as points off its own surface, dark until a sound reaches it,
 * coloured by how far away it is and mirrored in the lake, exactly like the rock it stands on. What
 * lies behind it is hidden by its real body, which is drawn black.
 *
 * No such model is in the world yet: no layer of the manifest uses this component.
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
  /** Points at High detail on the one that looks largest, all on the side the player sees; the others get their share by how large they look, and an image in the lake half as many more. */
  count: z.number().int().min(20).max(30_000).default(2600),
  /** Diameter of a point in pixels of a 1080-line picture: near (40 units) and far (300). */
  dot: z.tuple([z.number(), z.number()]).default([4, 2.7]),
  /** Share of its own colours (its texture, times `tint`) in place of the cave's colour by distance. */
  own: z.number().min(0).max(1).default(0.3),
  tint: zHex.default('#ffffff'),
  /** Light that is always there: its outline at night, all of it by day. */
  night: z.number().min(0).max(4).default(0.35),
  day: z.number().min(0).max(4).default(0.95),
  /** How loudly it answers an echo (the rock: 1), and the light that goes on ringing in it afterwards, for how many seconds. */
  echo: z.number().min(0).max(4).default(1),
  rings: z.object({ light: z.number().min(0).max(4), seconds: z.number().min(0.1).max(30) }).default({ light: 0, seconds: 4 }),
  /** Light of its own, which nothing has to wake. */
  glow: z.object({ color: zHex, light: z.number().min(0).max(4) }).default({ color: '#9fe8ff', light: 0 }),
  front: z.number().min(0).max(3).default(0.7),
  /** How far the roof must be settled by glow-worms (0..1, as the run goes) before it is there; 0: always. */
  from: z.number().min(0).max(1).default(0),
  /** What floats rises, falls and leans: world units, degrees, and seconds for one time. */
  bob: z.object({ height: z.number().min(0).max(3), lean: z.number().min(0).max(12), seconds: z.number().min(0.5).max(60) }).default({ height: 0.12, lean: 1.6, seconds: 5.4 }),
  /** A lantern it carries: where (shares of its size to the side, up and ahead of its foot), its colour, its light on what is near, how far that reaches, and how bright the flame is. */
  lamp: z.object({ at: zVec3, color: zHex.default('#ffae57'), light: z.number().min(0).max(8).default(1.6), reach: z.number().min(1).max(200).default(26), flame: z.number().min(0).max(12).default(3.2) }).optional(),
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

/** Each place's share of the points (the largest in the picture: 1), so that all are drawn as closely. */
export function sharesOf(places: readonly Place[]): number[] {
  const looks = places.map((place) => (place.size / Math.max(1, Math.hypot(place.at[0] - EYE.x, EYE.z - place.at[1]))) ** 2);
  const most = Math.max(...looks);
  return looks.map((l) => l / most);
}

export interface FigurePoints {
  readonly place: number[];
  readonly facing: number[];
  /** The model's own colour at each. */
  readonly paint: number[];
  readonly far: number[];
  /** 0 for the thing itself; for its image the share of its light the water returns. */
  readonly mirror: number[];
  /** Which place it belongs to. */
  readonly which: number[];
}

/** The points of a model at one place that the player can see, or that the lake can show. */
export function facingPoints(dots: ModelDots, to: Matrix4, which: number, count: number, lake: number, mirrored: boolean, out: FigurePoints): number {
  const p = new Vector3();
  const n = new Vector3();
  let put = 0;
  // Seen in the lake it is looked at from under the water.
  const eyeY = mirrored ? 2 * lake - EYE.y : EYE.y;
  for (let i = 0; i < dots.count && put < count; i++) {
    p.fromArray(dots.positions, i * 3).applyMatrix4(to);
    n.fromArray(dots.normals, i * 3).transformDirection(to);
    // What is under the water shows nothing, neither itself nor an image.
    if (p.y < lake) continue;
    if (n.x * (EYE.x - p.x) + n.y * (eyeY - p.y) + n.z * (EYE.z - p.z) <= 0) continue;
    const y = mirrored ? 2 * lake - p.y : p.y;
    const depth = EYE.z - p.z;
    out.place.push(p.x, y, p.z);
    out.facing.push(n.x, n.y, n.z);
    out.paint.push(dots.colors[i * 3]!, dots.colors[i * 3 + 1]!, dots.colors[i * 3 + 2]!);
    out.far.push(Math.hypot(p.x - EYE.x, y - EYE.y, depth));
    out.mirror.push(mirrored ? waterReturns((y - EYE.y) / Math.max(1, depth)) : 0);
    out.which.push(which);
    put++;
  }
  return put;
}

/** How a floating thing lies at a moment: small turns (radians) and its rise. The shader moves its points by the same numbers. */
export function rocking(time: number, x: number, zz: number, bob: Params['bob'], share: number): { roll: number; pitch: number; lift: number } {
  const w = (Math.PI * 2) / bob.seconds;
  const lean = ((bob.lean * Math.PI) / 180) * share;
  return { roll: lean * Math.sin(w * time + x), pitch: 0.6 * lean * Math.sin(w * 0.77 * time + zz), lift: bob.height * share * Math.sin(w * 1.21 * time + 1) };
}

/** Points of the flame itself. */
const FLAME = 14;

const vec4At = (array: ReturnType<typeof uniformArray>, i: F): V4 => cast<V4>((array as unknown as { element(n: Node<'int'>): unknown }).element(cast<Node<'int'>>(int(i.add(0.5)))));

export const echoFigures: ComponentFactory<Params> = {
  type: 'echoFigures',
  version: 1,
  description: 'Real models in the echo cave: points off their surface, lit by the echoes like the rock and mirrored in the lake.',
  schema,
  async create(ctx: EnvironmentContext, p) {
    const h = await hollow(ctx);
    const lake = h.options.lake;
    const gltf = await ctx.assets.loadGLTF(p.src);
    const count = scaledCount(p.count, ctx.quality.detail, ctx.quality.particles);
    // A little more than twice as many: half of a body faces away.
    const dots = sampleModelDots(gltf.scene, Math.round(count * 2.6), p.seed);
    const points: FigurePoints = { place: [], facing: [], paint: [], far: [], mirror: [], which: [] };
    const feet = Array.from({ length: PLACES_MAX }, () => new Vector4(0, 0, 0, 0));
    const shares = sharesOf(p.places);
    const stands = p.places.map((place, i) => {
      const foot = footOf(place, h.cave);
      const to = standing(place, foot, dots.min, dots.max);
      const mine = Math.max(12, Math.round(count * shares[i]!));
      feet[i]!.set(place.at[0], foot, place.at[1], place.on === 'water' ? 1 : 0);
      facingPoints(dots, to, i, mine, lake, false, points);
      if (p.mirror) facingPoints(dots, to, i, Math.round(mine / 2), lake, true, points);
      return { place, foot, to };
    });

    // The flame: a few points where the lantern hangs, and their image.
    const carrier = stands[0]!;
    const flameAt = new Vector3();
    if (p.lamp) {
      const turn = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(carrier.to));
      flameAt.set(...p.lamp.at).multiplyScalar(carrier.place.size).applyQuaternion(turn).add(new Vector3(carrier.place.at[0], carrier.foot, carrier.place.at[1]));
    }
    const rand = seeded(p.seed * 71 + 3);
    const body = points.far.length;
    if (p.lamp) {
      for (let i = 0; i < FLAME * (p.mirror ? 2 : 1); i++) {
        const image = i >= FLAME;
        const s = 0.012 * carrier.place.size;
        const y = flameAt.y + s * (rand() * 2.4 - 0.6);
        points.place.push(flameAt.x + s * (rand() - 0.5), image ? 2 * lake - y : y, flameAt.z + s * (rand() - 0.5));
        points.facing.push(0, 0, 1);
        points.paint.push(1, 1, 1);
        points.far.push(Math.hypot(flameAt.x - EYE.x, flameAt.y - EYE.y, EYE.z - flameAt.z));
        points.mirror.push(image ? 0.5 : 0);
        points.which.push(0);
      }
    }
    const n = points.far.length;
    const stops = linearStops(h.options.colors);
    const tint = new Color(p.tint);
    const flame = new Color(p.lamp?.color ?? '#ffffff');
    const sizes = new Float32Array(n);
    const colors = new Float32Array(n * 3);
    const extra = new Float32Array(n * 4);
    const extraB = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const far = points.far[i]!;
      const burns = i >= body;
      sizes[i] = pixelsAt(burns ? 7 : dotPixels(p.dot, far) * (0.75 + 0.5 * rand()), far);
      const c = colorAt(stops, far);
      const own = [tint.r, tint.g, tint.b];
      for (let k = 0; k < 3; k++) colors[i * 3 + k] = burns ? [flame.r, flame.g, flame.b][k]! : c[k]! + (own[k]! * points.paint[i * 3 + k]! - c[k]!) * p.own;
      const [nx, ny, nz] = [points.facing[i * 3]!, points.facing[i * 3 + 1]!, points.facing[i * 3 + 2]!];
      const across = Math.abs(acrossOf(points.place[i * 3]!, points.place[i * 3 + 2]!));
      const t = Math.max(0, Math.min(1, (across - 0.2) / 0.17));
      extra.set([points.mirror[i]!, burns ? -1 : standingLight(nx, ny, nz, 1), 0.3 + 0.7 * t * t * (3 - 2 * t), points.which[i]!], i * 4);
      extraB.set([nx, ny, nz, 0], i * 4);
    }

    const time = cast<F>(ctx.uniforms.time);
    const u = { glow: floatUniform(1), answer: floatUniform(1) };
    const places = uniformArray(feet, 'vec4');
    const eye = vec3(EYE.x, EYE.y, EYE.z);
    const glow = new Color(p.glow.color);
    const share = h.u.calmMotion;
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
        const much = share.mul(foot.w);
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
        const toEye = normalize(eye.sub(real));
        const rim = max(n3.dot(toEye), 0).oneMinus();
        const outline = rim.mul(rim);
        const rest = mix(outline.mul(p.night), shade.mul(outline.mul(0.6).add(0.7)).mul(p.day), h.u.day);
        const heard = light.mul(p.echo).mul(shade.mul(0.6).add(0.4)).mul(outline.mul(0.6).add(0.7)).mul(u.answer);
        const all = rest.add(heard).add(clearFront(real).mul(p.front));
        const own = vec3(glow.r, glow.g, glow.b).mul(p.glow.light).mul(outline.mul(0.8).add(0.4)).mul(u.glow);
        const lampOn = lampLight(h, real, n3).mul(1.4);
        const thing = d.color.mul(all).add(own).add(lampOn);
        // A small flame never burns quite still.
        const flicker = sin(time.mul(5.1).add(d.seed.mul(6))).mul(0.1).add(sin(time.mul(8.7).add(1)).mul(0.06)).add(1);
        const flameNow = d.color.mul(p.lamp?.flame ?? 0).mul(flicker);
        const mirrored = step(1e-4, d.extra.x);
        return cast<V3>(mix(thing, flameNow, burns).mul(d.extra.z).mul(mix(float(1), d.extra.x, mirrored)).mul(p.from > 0 ? lit(h, cast<F>(float(p.from))) : float(1)));
      },
      scale: () => (p.from > 0 ? cast<F>(step(1e-3, lit(h, cast<F>(float(p.from))))) : cast<F>(float(1))),
    });

    // Its body, black: what is behind it is not seen through it.
    const object = new Group();
    object.name = 'echo-figures';
    const black = new MeshBasicNodeMaterial();
    black.color.set(0x000000);
    black.fog = false;
    // A mirrored body has its faces the other way round.
    black.side = DoubleSide;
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
      const mesh = new InstancedMesh(part.geometry, black, stances.length);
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
      const there = (p.from <= 0 || litAt(h.u.growth.value, p.from) > 0.5) && presence > 0.4;
      stances.forEach(({ stand, image }, i) => {
        const afloat = stand.place.on === 'water';
        // What stands on rock is put there once.
        if (stood && !afloat) return;
        const [x, zz] = stand.place.at;
        const y = stand.foot;
        const { roll, pitch, lift } = rocking(now, x, zz, p.bob, afloat ? share.value : 0);
        // The same small turn about its foot as the points make.
        lie.set(1, -roll, 0, roll * y, roll, 1, -pitch, -roll * x + pitch * zz + lift, 0, pitch, 1, -pitch * y, 0, 0, 0, 1);
        if (image) lie.premultiply(under);
        lie.multiply(stand.to);
        for (const b of bodies) b.mesh.setMatrixAt(i, now4.multiplyMatrices(lie, b.own));
      });
      for (const b of bodies) {
        if (!stood || floats) b.mesh.instanceMatrix.needsUpdate = true;
        b.mesh.visible = there;
      }
      stood = true;
      if (!p.lamp) return;
      const { roll, pitch, lift } = rocking(now, carrier.place.at[0], carrier.place.at[1], p.bob, carrier.place.on === 'water' ? share.value : 0);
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
        cloud.setPresence(v);
      },
      dispose() {
        if (p.lamp) h.u.lamp.value.w = 0;
        cloud.dispose();
        // The bodies share the file's own geometry.
        for (const b of bodies) b.mesh.dispose();
        black.dispose();
        ctx.assets.release(p.src);
        release(ctx, h);
      },
    };
  },
};
