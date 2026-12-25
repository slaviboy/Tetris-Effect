import { AdditiveBlending, Box3, Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, Quaternion, Vector3, Vector4, type MeshStandardMaterial, type Object3D, type Texture } from 'three/webgpu';
import { cameraPosition, cameraWorldMatrix, clamp, cross, dot, float, int, mix, mrt, normalMap, normalView, normalize, positionWorld, smoothstep, step, texture, transformDirection, uniform, uniformArray, vec2, vec4 } from 'three/tsl';
import { clearFront, dotCloud, floatUniform, sampleModelDots, scaledCount, seeded, z, zColor, type ComponentFactory, type DotNodes, type EnvFrame, type ModelDots } from '@prismfall/sdk';
import { throughNode } from './gas';
import type { F, V3, V4 } from './optics';
import { DEG, axes, fullness, holeSchema, placing, worldAt } from './view';

/**
 * Asteroids the hole has not swallowed yet, real rocks from the project's scans. They go round it
 * far outside the bright gas in wide slow circles that keep clear of the board: down the left of
 * the picture and up the right, out of sight above and below, small ones across the outer disc,
 * larger ones near the edge of the picture. The disc is all the light they have, and it is always
 * behind them, so each is a black shape that hides the gas and the stars, with one bright edge full
 * of glints on the side of the hole. The two largest drift in from outside as the run goes on.
 *
 * Each is drawn twice. Its body is the scan itself, black but for the light that grazes it; over
 * that lie the dots, sampled off the same surface. Who has things drawn as solid 3D models sees the
 * scan alone, in more light. Places and turns are worked out once a frame.
 */
const rockSchema = z.object({
  /** Which of `models` it is. */
  model: z.number().int().min(0).default(0),
  /** Longest side, world units. */
  size: z.number().positive(),
  /** Its circle on the screen: distance from the hole (tangent: 1 is 45 degrees) and where on it the rock starts (degrees; 0 right, 90 up). */
  reach: z.number().min(0.6),
  at: z.number(),
  /** World units from the camera. */
  distance: z.number().min(60),
  /** Seconds of one turn around the hole, and about itself. */
  turn: z.number().positive().default(420),
  spin: z.number().positive().default(80),
  /** The run's light (0..1) at which it drifts into the picture. */
  from: z.number().min(0).max(1).default(0),
});
export type RockSpec = z.infer<typeof rockSchema>;

/** Both scans are closed all round and have no large flat side, which would light up as a whole when it turns to the light. */
const MODELS = ['/content/shared/scans/namaqualand_boulder_05.glb', '/content/shared/scans/namaqualand_rocks_01.glb'];
/**
 * The further out, the slower, as Kepler has it. The four inner ones are equally far from the hole
 * and so equally fast: they keep their distances for ever, and those are chosen so that at any time
 * one or more of them are in the picture.
 */
const ROCKS: z.input<typeof rockSchema>[] = [
  { model: 1, size: 19, reach: 0.8, at: 114, distance: 118, turn: 546, spin: 96 },
  { model: 0, size: 12, reach: 0.68, at: 202, distance: 128, turn: 400, spin: 71 },
  { model: 1, size: 7, reach: 0.64, at: 124, distance: 140, turn: 400, spin: 52 },
  { model: 0, size: 8, reach: 0.66, at: 290, distance: 146, turn: 400, spin: 63 },
  { model: 0, size: 10, reach: 0.74, at: 5, distance: 134, turn: 486, spin: 58 },
  { model: 1, size: 6, reach: 0.63, at: 12, distance: 150, turn: 400, spin: 44 },
  { model: 0, size: 17, reach: 0.84, at: -14, distance: 112, turn: 588, spin: 104, from: 0.35 },
  { model: 1, size: 24, reach: 0.88, at: 138, distance: 125, turn: 630, spin: 128, from: 0.6 },
];

const schema = z.object({
  hole: holeSchema,
  /** Dots of all rocks together at High detail. */
  count: z.number().int().min(0).max(40_000).default(7_500),
  models: z.array(z.string()).min(1).max(4).default(MODELS),
  /** The rocks: at most eight. */
  rocks: z.array(rockSchema).max(8).prefault(ROCKS),
  /** Seconds a rock takes to drift in from outside the picture, or back. */
  arrives: z.number().positive().default(45),
  /** Diameter of a dot, in pixels at 2560 x 1080. */
  dot: z.number().positive().default(1.9),
  /** Light of the lit edge at night and by day: of the dots, and of the scanned surface under them. */
  lightNight: z.number().min(0).default(3.4),
  lightDay: z.number().min(0).default(4),
  surface: z.number().min(0).default(0.13),
  /** How much deeper than scanned the surface's own bumps are lit. */
  relief: z.number().min(0).default(2.6),
  /** Light of the side that is turned away from the disc. */
  fill: z.number().min(0).default(0.045),
  /** How uneven the dots' own faces are (0 = as smooth as the rock): it makes them glint as it turns. */
  rough: z.number().min(0).max(1).default(0.3),
  /** How far from behind the light falls on a rock: 0 from the side of the hole (one half of it is lit), 1 from half way behind, 2 a thin line is left. */
  behind: z.number().min(0).default(1),
  /** Colours of the disc's light on the left and on the right, at night and by day, what it passes through between them on the left, and of the dark side. */
  night: z.tuple([zColor, zColor]).default(['#ffa888', '#f45a3a']),
  between: zColor.default('#b07cff'),
  day: z.tuple([zColor, zColor]).default(['#a9c2ff', '#ffa888']),
  shade: zColor.default('#5a5f8c'),
  /** The same rocks for a player who has things drawn as solid 3D models, without dots on them: more light on the stone itself, from less far behind, a little more on the side that is turned away, and its bumps as they are. */
  solid: z.object({ surface: z.number().min(0), fill: z.number().min(0), behind: z.number().min(0), relief: z.number().min(0) }).default({ surface: 0.3, fill: 0.3, behind: 0.5, relief: 1.1 }),
  clearWave: z.number().min(0).default(0.9),
  bloom: z.number().min(0).max(1).default(0.15),
  seed: z.number().int().default(19),
});
type Params = z.infer<typeof schema>;

/**
 * How much of the disc's light a face takes that looks along `normal` at `here` (0..1). The light
 * falls from behind the rock as we see it and from the side of the hole, so the same edge is lit
 * wherever in the picture the rock stands; were it a lamp in the hole, those far out would turn
 * their whole lit half to us and look like cut-out photographs. `behind` as in the schema.
 */
export function litShare(normal: Vector3, here: Vector3, hole: Vector3, viewer: Vector3, behind: number): number {
  const sight = here.clone().sub(viewer).normalize();
  const to = hole.clone().sub(here);
  const from = to.addScaledVector(sight, -to.dot(sight)).normalize().addScaledVector(sight, behind).normalize();
  return Math.min(1, Math.max(0, normal.dot(from)));
}

/** `litShare` in the shader. */
export function litNode(normal: V3, here: V3, hole: V3, viewer: V3, behind: number): F {
  const sight = normalize(here.sub(viewer));
  const to = hole.sub(here);
  const from = normalize(normalize(to.sub(sight.mul(dot(to, sight)))).add(sight.mul(behind)));
  return clamp(dot(normal, from), 0, 1) as unknown as F;
}

/** How much further out than its circle a rock waits before it arrives (tangents): beyond any picture. */
const AWAY = 0.9;

/**
 * Where a rock stands on the screen after `clock` seconds on its circle (tangents from the view
 * axis); it circles as the disc does. `away` 1 is where it waits, 0 is on its circle.
 */
export function rockAt(r: Pick<RockSpec, 'reach' | 'at' | 'turn'>, clock: number, centre: { readonly x: number; readonly y: number }, away = 0, out: { x: number; y: number } = { x: 0, y: 0 }): { x: number; y: number } {
  const a = r.at * DEG + (2 * Math.PI * clock) / r.turn;
  const reach = r.reach + AWAY * away * away * (3 - 2 * away);
  out.x = centre.x + reach * Math.cos(a);
  out.y = centre.y + reach * Math.sin(a);
  return out;
}

/** The dots each rock gets: by the space it takes up in the picture. */
export function shareDots(rocks: readonly Pick<RockSpec, 'size' | 'distance'>[], count: number): number[] {
  const seen = rocks.map((r) => (r.size / r.distance) ** 2);
  const all = seen.reduce((a, b) => a + b, 0);
  return seen.map((s) => (all > 0 ? Math.floor((count * s) / all) : 0));
}

/** A model's middle and its longest side, in the space of its root. */
interface Extent {
  readonly middle: Vector3;
  readonly long: number;
}

/** The arrays all rocks share. */
export interface RockDots {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly sizes: Float32Array;
  /** (which rock, own light, -, -). */
  readonly extra: Float32Array;
}

/** World size of a pixel at 2560 x 1080, one unit away. */
const PIXEL = 1 / 1410;

/** Writes one rock's dots, about its middle and `size` units long, into the shared arrays; returns where the next begins. */
export function layRock(dots: ModelDots, extent: Extent, rock: Pick<RockSpec, 'size' | 'distance'>, index: number, p: Pick<Params, 'dot' | 'rough'>, at: number, out: RockDots, rand: () => number): number {
  const k = rock.size / extent.long;
  const middle = extent.middle.toArray();
  const n = new Vector3();
  for (let i = 0; i < dots.count; i++) {
    const o = at + i;
    const size = p.dot * rock.distance * PIXEL * (0.65 + 0.6 * rand() + (rand() < 0.05 ? 0.8 : 0));
    n.fromArray(dots.normals, i * 3);
    for (let e = 0; e < 3; e++) {
      // A dot faces the camera: it stands proud of the surface by its own radius, or the rock would cut it in half.
      out.positions[o * 3 + e] = ((dots.positions[i * 3 + e] as number) - (middle[e] as number)) * k + n.getComponent(e) * size * 0.55;
    }
    n.set(n.x + (rand() - 0.5) * 2 * p.rough, n.y + (rand() - 0.5) * 2 * p.rough, n.z + (rand() - 0.5) * 2 * p.rough).normalize();
    out.normals.set([n.x, n.y, n.z], o * 3);
    out.sizes[o] = size;
    out.extra.set([index, 0.3 + 1.2 * rand() ** 2.2, 0, 0], o * 4);
  }
  return at + dots.count;
}

export const horizonRocks: ComponentFactory<Params> = {
  type: 'horizonRocks',
  version: 1,
  description: 'Asteroids from real rock scans, circling far outside the disc: black shapes with one edge lit by it, in dots.',
  schema,
  async create(ctx, p) {
    const q = ctx.quality;
    const calmer = q.reducedMotion ? 0.33 : 1;
    const solid = q.objects === 'solid';
    const { surface, fill, behind, relief } = solid ? p.solid : p;
    const count = p.count > 0 && !solid ? scaledCount(p.count, q.detail, Math.min(1.5, q.particles)) : 0;
    const shares = shareDots(p.rocks, count);
    const wide = p.dot * fullness(p.count, count);
    const n = shares.reduce((a, b) => a + b, 0);
    const laid: RockDots = { positions: new Float32Array(n * 3), normals: new Float32Array(n * 3), sizes: new Float32Array(n), extra: new Float32Array(n * 4) };

    // Eight places (xyz, there or not) and eight turns (quaternions), whether there are as many rocks or not.
    const places = Array.from({ length: 8 }, () => new Vector4(0, -900, 0, 0));
    const turns = Array.from({ length: 8 }, () => new Vector4(0, 0, 0, 1));
    const uPlace = uniformArray(places, 'vec4');
    const uTurn = uniformArray(turns, 'vec4');
    const centre = placing(p.hole);
    const light = uniform(worldAt(p.hole, centre.x, centre.y, p.hole.distance)) as unknown as V3;
    const viewer = uniform(new Vector3(...p.hole.viewer)) as unknown as V3;
    const u = { fed: floatUniform(1), brightness: floatUniform(1), speed: floatUniform(1), presence: floatUniform(1) };
    const f = (v: { value: number }): F => v as unknown as F;
    const paint = (hex: string): V3 => uniform(new Color(hex)) as unknown as V3;
    const [nightLeft, nightRight, between, dayLeft, dayRight, shade] = [paint(p.night[0]), paint(p.night[1]), paint(p.between), paint(p.day[0]), paint(p.day[1]), paint(p.shade)];
    /** The disc's light on a face that looks along `normal` at `here`. */
    const lit = (normal: V3, here: V3): V3 => {
      const side = smoothstep(-60, 60, here.x);
      const glow = mix(throughNode(nightLeft, between, dayLeft, f(u.fed)), mix(nightRight, dayRight, f(u.fed)), side);
      const strong = mix(float(p.lightNight), float(p.lightDay), f(u.fed)).mul(clearFront(here).mul(p.clearWave).add(1));
      return glow.mul(litNode(normal, here, light, viewer, behind).pow(1.3)).mul(strong).add(shade.mul(fill).mul(solid ? normal.y.mul(0.35).add(0.65) : float(1))).mul(f(u.brightness)) as unknown as V3;
    };

    const group = new Group();
    group.name = 'horizon-rocks';
    const rand = seeded(p.seed);
    const bodies: { readonly mesh: InstancedMesh; readonly rocks: readonly number[]; readonly home: Matrix4; readonly long: number }[] = [];
    const materials: MeshBasicNodeMaterial[] = [];
    const loaded: string[] = [];
    let at = 0;
    for (let m = 0; m < p.models.length; m++) {
      const mine = p.rocks.flatMap((r, i) => (r.model % p.models.length === m ? [i] : []));
      if (mine.length === 0) continue;
      const src = p.models[m] as string;
      const root = (await ctx.assets.loadGLTF(src)).scene as Object3D;
      loaded.push(src);
      root.updateWorldMatrix(true, true);
      const toRoot = root.matrixWorld.clone().invert();
      const box = new Box3().setFromObject(root).applyMatrix4(toRoot);
      const size = box.getSize(new Vector3());
      const extent: Extent = { middle: box.getCenter(new Vector3()), long: Math.max(1e-6, size.x, size.y, size.z) };
      // These scans are one even grey all over, so their colours are not read.
      for (const i of mine) at = layRock(sampleModelDots(root, shares[i] as number, p.seed + i * 31, undefined, null), extent, p.rocks[i] as RockSpec, i, { dot: wide, rough: p.rough }, at, laid, rand);
      root.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        const bumps = ((Array.isArray(o.material) ? o.material[0] : o.material) as Partial<MeshStandardMaterial>).normalMap as Texture | null | undefined;
        const face = (bumps ? normalMap(texture(bumps), vec2(relief, relief)) : normalView) as unknown as V3;
        const glow = lit(transformDirection(face, cameraWorldMatrix) as unknown as V3, positionWorld as unknown as V3).mul(surface).mul(f(u.presence));
        const material = new MeshBasicNodeMaterial();
        // Its light is added, as all light in this world is (the night dims a glow less than a wall),
        // but it goes first and leaves its depth, so everything behind the rock stays hidden.
        material.colorNode = vec4(glow, 1);
        material.mrtNode = mrt({ emissive: vec4(glow.mul(p.bloom), 1) });
        material.blending = AdditiveBlending;
        material.transparent = true;
        material.depthWrite = true;
        material.fog = false;
        materials.push(material);
        const mesh = new InstancedMesh(o.geometry, material, mine.length);
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.renderOrder = -20;
        mesh.name = 'rock';
        group.add(mesh);
        const home = new Matrix4().makeTranslation(-extent.middle.x, -extent.middle.y, -extent.middle.z).multiply(toRoot).multiply(o.matrixWorld);
        bodies.push({ mesh, rocks: mine, home, long: extent.long });
      });
      await Promise.resolve();
    }

    const turned = (v: V3, r: V4): V3 => v.add(cross(r.xyz as unknown as V3, cross(r.xyz as unknown as V3, v).add(v.mul(r.w))).mul(2)) as unknown as V3;
    let known: { place: V4; normal: V3 } | null = null;
    const cloud = solid ? null : dotCloud({
      name: 'rocks:particles',
      positions: laid.positions,
      sizes: laid.sizes,
      // The surface's own direction travels where a colour would.
      colors: laid.normals,
      extra: laid.extra,
      seed: p.seed,
      bloom: p.bloom,
      renderOrder: -8,
      haze: { color: '#000000', density: 1e-6 },
      position: (d: DotNodes) => {
        const which = int(d.extra.x.add(0.5));
        const place = uPlace.element(which) as unknown as V4;
        const turn = uTurn.element(which) as unknown as V4;
        known = { place, normal: turned(d.color, turn) };
        return place.xyz.add(turned(d.home, turn)) as unknown as V3;
      },
      // The rock itself hides the dots on its far side; leaving them out saves drawing them.
      scale: (_d, here) => {
        const { place, normal } = known as NonNullable<typeof known>;
        return step(-0.35, dot(normal, normalize(cameraPosition.sub(here)))).mul(place.w) as unknown as F;
      },
      light: (d, here) => lit((known as NonNullable<typeof known>).normal, here).mul(d.extra.y) as unknown as V3,
    });
    if (cloud) group.add(cloud.object);

    // Each tumbles about one axis while that axis turns about another.
    const tumble = p.rocks.map((_, i) => ({ a: new Vector3(Math.sin(i * 2.3 + 1), 1.4, Math.cos(i * 1.7)).normalize(), b: new Vector3(Math.cos(i * 1.1), 0.3, Math.sin(i * 2.9 + 0.4)).normalize() }));
    /** Seconds on its circle, seconds of tumbling, and how far outside it still is (1 = waiting). */
    const states = p.rocks.map(() => ({ clock: 0, spun: 0, away: 0 }));
    const spin = new Quaternion();
    const lean = new Quaternion();
    const seen = { x: 0, y: 0 };
    const spot = new Vector3();
    const scale = new Vector3();
    const matrix = new Matrix4();
    const { eye, ahead, right, up } = axes(p.hole);
    let fed = -1;
    return {
      object: group,
      reactive: { brightness: u.brightness, speed: u.speed },
      update(frame: EnvFrame) {
        const dt = Math.min(0.1, Math.max(0, frame.dt));
        const aim = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
        const first = fed < 0;
        fed = first ? aim : fed + (aim - fed) * (1 - Math.exp(-dt / 1.6));
        u.fed.value = fed;
        for (let i = 0; i < p.rocks.length; i++) {
          const r = p.rocks[i] as RockSpec;
          const s = states[i] as (typeof states)[number];
          const wanted = aim >= r.from;
          s.away = first ? (wanted ? 0 : 1) : Math.min(1, Math.max(0, s.away + (wanted ? -dt : dt) / p.arrives));
          // It sets out at the same place each time it comes.
          s.clock = s.away >= 1 ? 0 : s.clock + dt * u.speed.value * calmer;
          s.spun += dt * u.speed.value * calmer;
          rockAt(r, s.clock, centre, s.away, seen);
          spot.copy(eye).addScaledVector(ahead, r.distance).addScaledVector(right, seen.x * r.distance).addScaledVector(up, seen.y * r.distance);
          (places[i] as Vector4).set(spot.x, spot.y, spot.z, s.away >= 1 ? 0 : 1);
          const w = (2 * Math.PI * s.spun) / r.spin;
          const k = tumble[i] as (typeof tumble)[number];
          spin.setFromAxisAngle(k.a, w + i * 1.9).premultiply(lean.setFromAxisAngle(k.b, w * 0.31 + i));
          (turns[i] as Vector4).set(spin.x, spin.y, spin.z, spin.w);
        }
        for (const b of bodies) {
          for (let j = 0; j < b.rocks.length; j++) {
            const i = b.rocks[j] as number;
            const v = places[i] as Vector4;
            const w = turns[i] as Vector4;
            matrix.compose(spot.set(v.x, v.y, v.z), spin.set(w.x, w.y, w.z, w.w), scale.setScalar((p.rocks[i] as RockSpec).size / b.long)).multiply(b.home);
            b.mesh.setMatrixAt(j, matrix);
          }
          b.mesh.instanceMatrix.needsUpdate = true;
        }
      },
      setPresence(v) {
        u.presence.value = v;
        // While another world fades in behind this one, a black body would cut holes in it.
        for (const b of bodies) b.mesh.visible = v > 0.5;
        cloud?.setPresence(v);
      },
      dispose() {
        cloud?.dispose();
        for (const b of bodies) b.mesh.dispose();
        for (const m of materials) m.dispose();
        for (const src of loaded) ctx.assets.release(src);
      },
    };
  },
};
