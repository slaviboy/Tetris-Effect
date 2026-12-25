import { Color, Group, Vector3, Vector4, type Node, type Object3D } from 'three/webgpu';
import { abs, clamp, cos, cross, float, floor, int, length, max, mix, normalize, sin, smoothstep, step, uniform, uniformArray, vec3 } from 'three/tsl';
import { currents, dotCloud, floatUniform, sampleModelDots, scaledCount, seeded, z, type ComponentFactory, type EnvironmentContext, type ModelDots } from '@prismfall/sdk';
import { EYE } from './field';
import { huntAt, huntingWay, LANE_POINTS, laneOf, LANES, LEFT, MOUTHS, RIGHT, STREAM, StreamClock, type Hunt, type P3 } from './flight';
import { cast, echoLight, hollow, other, release, returned, seenFrom, water, type F, type V3, type V4 } from './shared';
import { batBody, solidBats } from './solidBats';

const zHex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const schema = z.object({
  /** The bat (its pose at rest, wings spread, is what the points are taken from). */
  src: z.string().default('/content/shared/creatures/bat.glb'),
  /** The same bat as a still model in two sizes (`scripts/still-model.ts`), for a player who has things drawn as solid 3D models; it looks along +x. How bright its fur and wings are taken, and the light that shines through its wings. */
  still: z.object({ src: z.string(), light: z.number().min(0).max(10), through: z.number().min(0).max(10) }).default({ src: '/content/shared/creatures/bat-still.glb', light: 4, through: 2 }),
  /** Bats in the great stream at High detail, and points in each. */
  stream: z.number().int().min(0).max(1200).default(240),
  streamDots: z.number().int().min(6).max(400).default(72),
  /** Bats that can cross on their own at once, and points in each. */
  hunters: z.number().int().min(0).max(8).default(4),
  hunterDots: z.number().int().min(6).max(2000).default(260),
  /** Points of a bat's image in the lake, as a share of its own (0: none). */
  image: z.number().min(0).max(1).default(0.34),
  /** Wingspan in world units: in the stream (each varies), and of a single bat. */
  span: z.tuple([z.number(), z.number()]).default([2.1, 3.1]),
  hunterSpan: z.number().min(0.2).max(20).default(5.2),
  /** World units a second. */
  speed: z.number().min(4).max(120).default(52),
  hunterSpeed: z.number().min(4).max(120).default(33),
  /** Seconds between the first bat of the stream leaving the gallery and the last. */
  pour: z.number().min(0.2).max(30).default(4.4),
  /** How far bats spread from the middle of their lane, in the gallery and near the player (world units). */
  spread: z.tuple([z.number(), z.number()]).default([10, 4]),
  /** Where a bat of the stream comes out of the dark, in world units flown from the mouth of the gallery (negative: before it). The gallery runs along the line of sight: lit in there, the whole flock would lie on one spot of the picture. */
  emerge: z.tuple([z.number(), z.number()]).default([-4, 34]),
  /** Wing beats a second and how far the wings swing (radians); how much of its span a wing gives up as it is drawn in on the way up, and how far its tip reaches forward on the way down (half spans). */
  beats: z.number().min(0.5).max(20).default(5.2),
  swing: z.number().min(0).max(1.5).default(0.72),
  fold: z.number().min(0).max(0.9).default(0.34),
  sweep: z.number().min(0).max(1).default(0.26),
  /** How far the nose stands up in flight and how far the bat rolls from side to side (radians), and how much it jinks (world units). */
  pitch: z.number().min(-1).max(1).default(0.42),
  roll: z.number().min(0).max(1.5).default(0.6),
  jink: z.number().min(0).max(10).default(1.5),
  /** Diameter of a point as a share of the bat's span, and its largest on screen in pixels (a bat close by is not a handful of discs). */
  dot: z.number().min(0.005).max(0.5).default(0.085),
  largest: z.number().min(1).max(60).default(8),
  /** Light left hanging where the wing tips of a single bat have just been: the share of its points, how many seconds back they reach, and how bright the freshest are. */
  trail: z.object({ share: z.number().min(0).max(0.9), seconds: z.number().min(0).max(3), light: z.number().min(0).max(3) }).default({ share: 0.36, seconds: 0.5, light: 0.6 }),
  /** Warm, near and far: the one thing in the cave that is, so that they stand out from the lit rock. */
  near: zHex.default('#ffcf94'),
  far: zHex.default('#ff9a86'),
  /** A bat's light: what it always has, what each of its calls gives it, and the share of the cave's echoes it returns. */
  glow: z.number().min(0).max(5).default(0.9),
  call: z.number().min(0).max(5).default(1.8),
  echo: z.number().min(0).max(5).default(1.0),
  /** Distances between which a bat fades from its full light to `least` of it: far off they are sparks. */
  dusk: z.object({ from: z.number().min(0), to: z.number().min(1), least: z.number().min(0).max(1) }).default({ from: 60, to: 170, least: 0.3 }),
  /** Echo a single bat's call leaves on the rock: seconds between two, strength, reach, afterglow. */
  sonar: z.object({ every: z.number().min(0.1).max(10), strength: z.number().min(0).max(4), reach: z.number().min(0).max(200), linger: z.number().min(0.05).max(10) }).default({ every: 0.62, strength: 0.42, reach: 26, linger: 0.45 }),
  seed: z.number().int().default(3),
});
type Params = z.infer<typeof schema>;

/** A bat's points in its own axes: to its right, up and ahead, in half wingspans. */
export function batShape(dots: Pick<ModelDots, 'count' | 'positions' | 'min' | 'max'>, ahead: Readonly<P3> | null): Float32Array {
  const out = new Float32Array(dots.count * 3);
  const size = [0, 1, 2].map((k) => dots.max[k]! - dots.min[k]!);
  // Its wings are the widest thing about it; up is up; what is left is ahead.
  const side = size[0]! > size[2]! ? 0 : 2;
  const front = side === 0 ? 2 : 0;
  const mid = [0, 1, 2].map((k) => (dots.max[k]! + dots.min[k]!) / 2);
  const facing = ahead ? Math.sign(front === 0 ? ahead.x : ahead.z) || 1 : 1;
  const half = Math.max(1e-3, size[side]! / 2);
  for (let i = 0; i < dots.count; i++) {
    out[i * 3] = (dots.positions[i * 3 + side]! - mid[side]!) / half;
    out[i * 3 + 1] = (dots.positions[i * 3 + 1]! - mid[1]!) / half;
    out[i * 3 + 2] = ((dots.positions[i * 3 + front]! - mid[front]!) / half) * facing;
  }
  return out;
}

/** A point of a trail is told by where it lies along the bat: behind this, and as far behind as it is late (0..1). */
const TRAIL_AT = -2;

/** Turns the last `share` of a bat's points into its trail: at the tips of its wings, each a little later than the one before. */
export function trailed(shape: Float32Array, share: number, rand: () => number): Float32Array {
  const n = shape.length / 3;
  const out = shape.slice();
  const late = Math.min(n - 8, Math.round(n * share));
  if (late <= 0) return out;
  /** Height of the tips in this pose, to the left and to the right. */
  const height = [-1, 1].map((side) => {
    let sum = 0;
    let k = 0;
    for (let i = 0; i < n; i++) {
      if (shape[i * 3]! * side < 0.85) continue;
      sum += shape[i * 3 + 1]!;
      k++;
    }
    return k > 0 ? sum / k : 0;
  }) as [number, number];
  for (let i = 0; i < late; i++) {
    const at = (n - 1 - i) * 3;
    const right = i % 2;
    out[at] = (right ? 1 : -1) * (0.9 + 0.1 * rand());
    out[at + 1] = height[right]! + 0.05 * (rand() - 0.5);
    // Closer together near the wing, where they are bright.
    out[at + 2] = TRAIL_AT - ((i + rand()) / late) ** 1.25;
  }
  return out;
}

/** Which way the model looks: from the root of its spine to its head, when it has them by name. */
function facingOf(root: Object3D): P3 | null {
  let head: Object3D | null = null;
  let spine: Object3D | null = null;
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    if (!head && /head/i.test(o.name)) head = o;
    if (!spine && /spine/i.test(o.name)) spine = o;
  });
  if (!head || !spine) return null;
  const a = (head as Object3D).getWorldPosition(new Vector3());
  const b = (spine as Object3D).getWorldPosition(new Vector3());
  return a.sub(b).length() > 1e-4 ? { x: a.x, y: a.y, z: a.z } : null;
}

/** One bat crossing on its own. */
interface Hunter {
  way: Hunt | null;
  s: number;
  speed: number;
  sinceCall: number;
}

const element = (array: ReturnType<typeof uniformArray>, i: F): V4 => cast<V4>((array as unknown as { element(n: Node<'int'>): unknown }).element(cast<Node<'int'>>(int(i.add(0.5)))));

/**
 * The bats: unseen while they hang, and then one crosses, far and quick, its calls lighting crumbs
 * of rock along its way; or, after a QUAD, the light of the echo reaches the left gallery and they
 * pour out of it, part, and go by on both sides of the board. They pass behind columns and are
 * mirrored in the lake like everything here. Every one is drawn in points off the same scanned bat,
 * and all of it moves in the vertex shader; only a single bat's place is worked out here.
 */
export const echoBats: ComponentFactory<Params> = {
  type: 'echoBats',
  version: 1,
  description: 'Bats in points of light: single ones that cross and call, and a stream that pours from a gallery around the board.',
  schema,
  async create(ctx: EnvironmentContext, p) {
    const h = await hollow(ctx);
    const file = h.solid ? p.still.src : p.src;
    const gltf = await ctx.assets.loadGLTF(file);
    let shapeSmall: Float32Array = new Float32Array(0);
    let shapeLarge: Float32Array = new Float32Array(0);
    const reduced = ctx.quality.reducedMotion;
    const detail = ctx.quality.detail;
    const hunters = p.hunters;
    const solid = h.solid ? { near: batBody(gltf.scene, 'near'), far: batBody(gltf.scene, 'middle') } : null;
    if (!solid) {
      const ahead = facingOf(gltf.scene);
      shapeSmall = batShape(sampleModelDots(gltf.scene, p.streamDots, p.seed), ahead);
      shapeLarge = trailed(batShape(sampleModelDots(gltf.scene, Math.max(24, scaledCount(p.hunterDots, detail, 1)), p.seed + 1), ahead), p.trail.share, seeded(p.seed * 29 + 1));
      ctx.assets.release(file);
    }
    const small = shapeSmall.length / 3;
    const large = shapeLarge.length / 3;
    // Their images: the first points of each (they come in no order), never those of a trail.
    const smallImage = Math.round(small * p.image);
    const largeImage = Math.round(large * (1 - p.trail.share) * p.image);
    const count = scaledCount(p.stream, detail, ctx.quality.particles * (reduced ? 0.4 : 1));
    const n = count * (small + smallImage) + hunters * (large + largeImage);
    /** Its points grow smaller towards the tips of its wings; those of a trail stay fine. */
    const taper = (side: number, ahead: number): number => (ahead < TRAIL_AT * 0.75 ? 0.85 : 1.25 - 0.6 * Math.abs(side));
    const rand = seeded(p.seed * 613 + 9);
    /** Every bat by itself, and the same for its image in the lake: what the solid ones are placed by. */
    const each: { extra: number[]; extraB: number[] } = { extra: [], extraB: [] };
    const place = new Float32Array(Math.max(1, n) * 3);
    const sizes = new Float32Array(Math.max(1, n));
    // Lane (or -1 - hunter), when it leaves (0..1 of the pour), its place in the lane to the side and up.
    const extra = new Float32Array(Math.max(1, n) * 4);
    // Its speed (below zero: this is its image in the lake), its wing beat, half its span, and a number of its own.
    const extraB = new Float32Array(Math.max(1, n) * 4);
    let at = 0;
    for (let b = 0; b < count; b++) {
      const lane = laneOf(b);
      const leaves = rand() ** 0.85;
      const angle = rand() * Math.PI * 2;
      const off = Math.sqrt(rand());
      const half = (p.span[0] + (p.span[1] - p.span[0]) * rand()) / 2;
      const speed = 0.9 + 0.2 * rand();
      const beat = 0.85 + 0.3 * rand();
      const own = rand();
      const where = [lane, leaves, Math.cos(angle) * off, Math.sin(angle) * off * 0.8];
      each.extra.push(...where, ...where);
      each.extraB.push(speed, beat, half, own, -speed, beat, half, own);
      for (let k = 0; k < small + smallImage; k++, at++) {
        const i = k < small ? k : k - small;
        place.set([shapeSmall[i * 3]!, shapeSmall[i * 3 + 1]!, shapeSmall[i * 3 + 2]!], at * 3);
        sizes[at] = p.dot * half * 2 * (0.8 + 0.5 * rand()) * taper(shapeSmall[i * 3]!, shapeSmall[i * 3 + 2]!) * (k < small ? 1 : 1.3);
        extra.set([lane, leaves, Math.cos(angle) * off, Math.sin(angle) * off * 0.8], at * 4);
        extraB.set([k < small ? speed : -speed, beat, half, own], at * 4);
      }
    }
    for (let b = 0; b < hunters; b++) {
      for (let k = 0; k < large + largeImage; k++, at++) {
        const i = k < large ? k : k - large;
        place.set([shapeLarge[i * 3]!, shapeLarge[i * 3 + 1]!, shapeLarge[i * 3 + 2]!], at * 3);
        sizes[at] = p.dot * p.hunterSpan * 0.62 * (0.8 + 0.5 * rand()) * taper(shapeLarge[i * 3]!, shapeLarge[i * 3 + 2]!) * (k < large ? 1 : 1.4);
        extra.set([-1 - b, 0, 0, 0], at * 4);
        extraB.set([k < large ? 1 : -1, 1, p.hunterSpan / 2, b * 0.37 + 0.1], at * 4);
      }
    }

    const lanes = uniformArray(
      // The fourth number: how long the lane is, and in its second point how far along it the mouth.
      STREAM.flatMap((lane) => lane.points.map((q, i) => new Vector4(q.x, q.y, q.z, i === 1 ? lane.mouth : lane.length))),
      'vec4',
    );
    // Where each single bat is (w: how much of it is seen), where it was half a trail ago and a whole one, and which way it flies.
    const held = (z0: number): Vector4[] => Array.from({ length: Math.max(1, hunters) }, () => new Vector4(0, 0, z0, 0));
    const heldPlace = held(-100);
    const heldBefore = held(-100);
    const heldLong = held(-100);
    const heldWay = held(1);
    const hunterPlace = uniformArray(heldPlace, 'vec4');
    const hunterBefore = uniformArray(heldBefore, 'vec4');
    const hunterLong = uniformArray(heldLong, 'vec4');
    const hunterWay = uniformArray(heldWay, 'vec4');
    const slowest = Math.max(...STREAM.map((l) => l.length)) / (p.speed * 0.9);
    const stream = new StreamClock(slowest + p.pour + 0.5);
    const u = { glow: floatUniform(1), age: uniform(-1), strength: uniform(0) };
    /** The gallery the running wave leaves. */
    const gallery = floatUniform(LEFT);
    const time = cast<F>(ctx.uniforms.time);
    const near = new Color(p.near);
    const far = new Color(p.far);

    /** Where a dot's bat is, which way it flies and how much of it is to be seen. */
    interface Flying {
      readonly body: V3;
      readonly way: V3;
      readonly shown: F;
    }
    let known: Flying | null = null;
    /** How late a point is, 0 on the bat itself .. 1 at the end of its trail. */
    const lateness = (home: V3): F => cast<F>(home.z.negate().add(TRAIL_AT).clamp(0, 1).mul(step(home.z, TRAIL_AT * 0.75)));
    const flying = (e: V4, eb: V4, late: F): Flying => {
      if (known) return known;
      const inStream = step(-0.5, e.x);
      const lane = e.x.max(0).add(gallery.mul(LANES));
      const length0 = element(lanes, cast<F>(lane.mul(LANE_POINTS))).w;
      const mouth = element(lanes, cast<F>(lane.mul(LANE_POINTS).add(1))).w;
      const since = u.age.sub(e.y.mul(p.pour));
      const share = since.mul(abs(eb.x)).mul(p.speed).div(length0);
      const s = clamp(share, 0, 1).mul(LANE_POINTS - 3).min(LANE_POINTS - 3 - 1e-3);
      const i = floor(s);
      const t = s.sub(i);
      const from = lane.mul(LANE_POINTS).add(i);
      const a = element(lanes, cast<F>(from)).xyz;
      const b = element(lanes, cast<F>(from.add(1))).xyz;
      const c = element(lanes, cast<F>(from.add(2))).xyz;
      const d = element(lanes, cast<F>(from.add(3))).xyz;
      // Catmull-Rom, as `curve` in flight.ts, and its slope.
      const k1 = c.sub(a);
      const k2 = a.mul(2).sub(b.mul(5)).add(c.mul(4)).sub(d);
      const k3 = b.sub(c).mul(3).add(d).sub(a);
      const on = b.add(k1.add(k2.add(k3.mul(t)).mul(t)).mul(t).mul(0.5));
      const slopeOn = k1.add(k2.mul(t.mul(2))).add(k3.mul(t.mul(t).mul(3)));
      const wayS = normalize(slopeOn.add(vec3(0, 0, 1e-4)));
      const rightS = normalize(cross(wayS, vec3(0, 1, 0)));
      const wide = mix(float(p.spread[0]), float(p.spread[1]), smoothstep(0.1, 0.6, share));
      const apart = rightS.mul(e.z.mul(wide)).add(vec3(0, 1, 0).mul(e.w.mul(wide)));
      // Each jinks after what it hears: quick eddies, its own.
      const dart = currents(cast<V3>(vec3(eb.w.mul(40), e.y.mul(23), eb.w.mul(17)).add(on.mul(0.03))), cast<F>(time.mul(4.2))).mul(p.jink * (reduced ? 0.4 : 1));
      const inLane = on.add(apart).add(dart);
      const past = share.mul(length0).sub(mouth);
      const flown = smoothstep(p.emerge[0], p.emerge[1], past).mul(step(share, 0.996)).mul(step(eb.w, u.strength));

      const id = e.x.negate().sub(1).max(0);
      const hp = element(hunterPlace, cast<F>(id));
      const hw = element(hunterWay, cast<F>(id));
      // Along the way it really came: a curve through three places of its flight.
      const was = hp.xyz
        .mul(late.oneMinus().mul(late.mul(-2).add(1)))
        .add(element(hunterBefore, cast<F>(id)).xyz.mul(late.mul(late.oneMinus()).mul(4)))
        .add(element(hunterLong, cast<F>(id)).xyz.mul(late.mul(late.mul(2).sub(1))));
      known = {
        body: cast<V3>(mix(was, inLane, inStream)),
        way: cast<V3>(normalize(mix(hw.xyz, wayS, inStream))),
        shown: cast<F>(mix(hp.w, flown, inStream)),
      };
      return known;
    };

    /** Where a place on a bat (its right, up and ahead, in half spans) is in the world at a moment `late` ago, and in the lake for an image. */
    const flown = (home: V3, e: V4, eb: V4, late: F): V3 => {
      const f = flying(e, eb, late);
      const half = eb.z;
      // Everything as it was when this point was shed.
      const then = time.sub(late.mul(p.trail.seconds));
      // It rolls as it hunts, now on one wing and now on the other: seen from the side, that is what shows them.
      const level = normalize(cross(f.way, vec3(0, 1, 0)));
      const over = cross(level, f.way);
      const roll = sin(then.mul(1.9).mul(eb.y).add(eb.w.mul(37))).mul(p.roll);
      const right = level.mul(cos(roll)).add(over.mul(sin(roll)));
      const up = over.mul(cos(roll)).sub(level.mul(sin(roll)));
      // The wings beat about the shoulder; the tips lag, so the wing bends as it is drawn through the air.
      const side = home.x;
      const out = abs(side);
      const phase = then.mul(Math.PI * 2 * p.beats).mul(eb.y).add(eb.w.mul(51)).sub(out.mul(1.1));
      const beat = sin(phase);
      const rising = cos(phase);
      const angle = beat.mul(p.swing).add(0.12).mul(smoothstep(0.08, 0.5, out).mul(0.55).add(0.45));
      // Drawn in on the way up, spread and reaching forward on the way down.
      const wing = side.mul(cos(angle)).mul(rising.max(0).mul(p.fold).mul(smoothstep(0.2, 1, out)).oneMinus());
      const along = home.z.mul(step(TRAIL_AT * 0.75, home.z));
      // Nose up: from in front the skin of the wings is seen, not their edge alone.
      const lift = home.y.mul(Math.cos(p.pitch)).add(along.mul(Math.sin(p.pitch))).add(out.mul(sin(angle))).sub(beat.mul(0.1));
      const ahead = along.mul(Math.cos(p.pitch)).sub(home.y.mul(Math.sin(p.pitch))).sub(rising.mul(p.sweep).mul(out.mul(out)));
      const real = f.body.add(right.mul(wing).add(up.mul(lift)).add(f.way.mul(ahead)).mul(half));
      // Its image hangs as far under the lake as it flies over it.
      const under = cast<V3>(vec3(real.x, float(2 * h.options.lake).sub(real.y), real.z));
      return cast<V3>(mix(real, under.add(water(h, under, time)), step(eb.x, 0)));
    };

    // Points or solid bats, never both: where a bat flies is worked out for one of them only (`known`).
    const cloud = solid ? null : dotCloud({
      positions: place.subarray(0, Math.max(0, n) * 3),
      sizes: sizes.subarray(0, Math.max(0, n)),
      extra,
      extraB,
      seed: p.seed,
      bloom: 0.2,
      minPixels: 1.05,
      maxPixels: p.largest,
      near: [9, 20],
      name: 'echo-bats:particles',
      position: (d) => flown(d.home, d.extra, d.extraB, lateness(d.home)),
      scale: (d, seenAt) => {
        const late = lateness(d.home);
        return cast<F>(step(0.02, flying(d.extra, d.extraB, late).shown).mul(late.mul(-0.45).add(1)).mul(seenFrom(h, seenAt)));
      },
      // Images are drawn out by the water, as those of the rock are.
      stretch: (d) => cast<V3>(vec3(0, step(d.extraB.x, 0).mul(d.size).mul(0.9), 0)),
      light: (d, seenAt) => {
        const late = lateness(d.home);
        const f = flying(d.extra, d.extraB, late);
        const { light } = echoLight(h, f.body);
        // Its own calls light it: a quick run of them, each rising fast and fading before the next.
        const run = time.mul(other(d.extraB.w as unknown as F, 7.3).mul(1.6).add(2.1)).add(d.extraB.w.mul(9));
        const since = run.sub(floor(run));
        const calls = since.negate().mul(4.2).exp().mul(smoothstep(0, 0.16, since));
        const away = length(f.body.sub(vec3(EYE.x, EYE.y, EYE.z)));
        const dusk = mix(float(1), float(p.dusk.least), smoothstep(p.dusk.from, p.dusk.to, away));
        const color = mix(vec3(near.r, near.g, near.b), vec3(far.r, far.g, far.b), smoothstep(45, 190, away));
        // Behind the board they are only a stir in the dark.
        const across = abs(f.body.x).div(max(float(EYE.z).sub(f.body.z), 1));
        const calm = mix(float(0.22), float(1), smoothstep(0.2, 0.36, across));
        // The leading edge and the head catch more than the skin of the wing; a trail pales as it hangs.
        const edge = smoothstep(-0.25, 0.45, d.home.z).mul(0.7).add(0.5);
        const hangs = late.oneMinus().mul(late.oneMinus()).mul(p.trail.light);
        const own = mix(edge, hangs, step(d.home.z, TRAIL_AT * 0.75));
        const image = mix(float(1), returned(seenAt).mul(1.6), step(d.extraB.x, 0));
        return cast<V3>(color.mul(calls.mul(p.call).add(p.glow).mul(dusk).add(light.mul(p.echo))).mul(own).mul(calm).mul(f.shown).mul(image).mul(u.glow));
      },
    });

    const wings = solid
      ? solidBats(ctx, h, {
          near: solid.near,
          far: solid.far,
          stream: each,
          alone: {
            extra: Array.from({ length: hunters }, (_, b) => [-1 - b, 0, 0, 0, -1 - b, 0, 0, 0]).flat(),
            extraB: Array.from({ length: hunters }, (_, b) => [1, 1, p.hunterSpan / 2, b * 0.37 + 0.1, -1, 1, p.hunterSpan / 2, b * 0.37 + 0.1]).flat(),
          },
          at: (home, e, eb) => flown(home, e, eb, cast<F>(float(0))),
          flying: (e, eb) => flying(e, eb, cast<F>(float(0))),
          light: p.still.light,
          through: p.still.through,
          dusk: p.dusk,
          glow: cast<F>(u.glow),
        })
      : null;
    const object = new Group();
    object.name = 'echo-bats';
    if (wings) object.add(...wings.meshes);
    if (cloud) object.add(cloud.object);

    const flock: Hunter[] = Array.from({ length: hunters }, () => ({ way: null, s: 0, speed: 1, sinceCall: 0 }));
    const pos: P3 = { x: 0, y: 0, z: 0 };
    const next: P3 = { x: 0, y: 0, z: 0 };
    /** Where bat `i` is, `ago` seconds before now: it never flies quite straight. */
    const placeOf = (b: Hunter, i: number, time0: number, ago: number, out: P3): P3 => {
      huntAt(b.way!, b.s - (b.speed * ago) / b.way!.length, out);
      const wob = (time0 - ago) * 3.1 + i * 2.4;
      out.y += 0.7 * Math.sin(wob) + 0.35 * Math.sin(wob * 2.3 + 1);
      return out;
    };
    const send = (): boolean => {
      const free = flock.find((b) => !b.way);
      if (!free) return false;
      free.way = huntingWay(rand, (x, y, zz) => h.cave.air(x, y, zz));
      free.s = 0;
      free.speed = p.hunterSpeed * (0.85 + 0.35 * rand()) * (reduced ? 0.6 : 1);
      free.sinceCall = p.sonar.every * rand();
      return true;
    };
    /** Bats still to be let go, and seconds to the next: a call for several sends them one after another. */
    let waiting = 0;
    let gap = 0;
    /** Seconds the light of a clear needs to the mouth of each gallery, less those the first bats need from its depth: they come out as it arrives. */
    const waits = MOUTHS.map((m, g) => Math.max(0, Math.hypot(m.x, m.y + 6, m.z) / h.options.echo.speed - Math.min(...STREAM.slice(g * LANES, (g + 1) * LANES).map((l) => l.mouth)) / (p.speed * 1.1)));
    /** The gallery wave number `n` (from 1) leaves: they take turns, unless a call names one. */
    let named: unknown = null;
    const galleryOf = (n: number): number => (named === 'left' ? LEFT : named === 'right' ? RIGHT : n % 2 ? LEFT : RIGHT);
    h.bats = {
      stream,
      get gallery() {
        return gallery.value;
      },
      get alone() {
        return flock.reduce((n, b) => n + (b.way ? 1 : 0), 0);
      },
    };
    return {
      object,
      reactive: { ...cloud?.reactive, glow: u.glow },
      update(frame) {
        h.tick(frame);
        const dt = Math.min(0.1, Math.max(0, frame.dt));
        stream.update(dt);
        gallery.value = galleryOf(stream.waves);
        u.age.value = stream.flying ? stream.age : -1;
        u.strength.value = stream.flying ? stream.strength : 0;
        if (waiting > 0 && (gap -= dt) <= 0) {
          send();
          waiting--;
          gap = 0.35 + 0.8 * rand();
        }
        flock.forEach((b, i) => {
          const where = heldPlace[i]!;
          if (!b.way) {
            where.w = 0;
            return;
          }
          b.s += (b.speed * dt) / b.way.length;
          if (b.s >= 1) {
            b.way = null;
            where.w = 0;
            return;
          }
          placeOf(b, i, frame.time, p.trail.seconds, next);
          heldLong[i]!.set(next.x, next.y, next.z, 0);
          placeOf(b, i, frame.time, p.trail.seconds / 2, next);
          heldBefore[i]!.set(next.x, next.y, next.z, 0);
          placeOf(b, i, frame.time, 0, pos);
          placeOf(b, i, frame.time, -0.05, next);
          // Comes out of the dark and goes back into it.
          where.set(pos.x, pos.y, pos.z, Math.min(1, b.s * 14, (1 - b.s) * 14));
          heldWay[i]!.set(next.x - pos.x, next.y - pos.y, next.z - pos.z + 1e-5, 0);
          b.sinceCall += dt;
          if (b.sinceCall >= p.sonar.every) {
            b.sinceCall -= p.sonar.every;
            h.echo.send('own', { x: pos.x, y: pos.y, z: pos.z, strength: p.sonar.strength, reach: p.sonar.reach, linger: p.sonar.linger });
          }
        });
      },
      onCall(info) {
        const events = ctx.uniforms.worldEvents.value;
        if (events <= 0) return;
        if (info.action === 'pass') {
          const several = typeof info.params.count === 'number' ? Math.max(1, Math.min(hunters, Math.round(info.params.count))) : 1;
          waiting = Math.min(hunters, waiting + several);
        } else if (info.action === 'burst') {
          // While a wave is out or on its way the next one only follows on, whatever it asks for.
          if (!(stream.age < stream.lasts)) named = info.params.from ?? null;
          stream.call(waits[galleryOf(stream.waves + 1)]!, Math.min(1, Math.max(0.4, info.strength)) * (events < 1 ? 0.5 : 1));
        }
      },
      setPresence(v) {
        cloud?.setPresence(v);
        wings?.setPresence(v);
      },
      dispose() {
        h.bats = null;
        cloud?.dispose();
        wings?.dispose();
        if (solid) ctx.assets.release(file);
        release(ctx, h);
      },
    };
  },
};
