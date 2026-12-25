import { AdditiveBlending, BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicNodeMaterial, Vector3, Vector4, type Object3D, type Texture } from 'three/webgpu';
import { attribute, cameraPosition, clamp, cos, dot, exp, float, fract, max, mix, mx_noise_float, normalize, positionWorld, pow, select, sin, smoothstep, sqrt, step, texture, uniform, varying, vec3, vec4 } from 'three/tsl';
import { clearFront, currents, dotCloud, floatUniform, noBloom, sampleModelDots, scaledCount, seeded, z, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { PIXEL, spectrum } from './crystals';
import type { IceField } from './iceField';
import { BLOWHOLE, BLOW_AT, BREATH_TIME, HEAD, TAIL, bodyAt, breathAt, calmOf, type WhalePose } from './motion';
import { blowNode, bodyNode } from './motionNodes';
import { EYE, type Rgb } from './optics';
import { bell, cast, type F, type V3, type V4 } from './opticsNodes';
import { iceOf, nightUndone, release, skyNode, softNode, sundog, tick, windNode } from './shared';

const pair = (a: number, b: number) => z.tuple([z.number().min(0), z.number().min(0)]).default([a, b]);
const zPlace = z.object({
  /** Where on the open water it comes up (x, z), and a place it swims towards. */
  at: z.tuple([z.number(), z.number()]),
  to: z.tuple([z.number(), z.number()]),
});
/** In the left lead near by, and in the right one further out; both are open there for its whole length. */
const PLACES = [
  { at: [-25.5, -12], to: [-33.2, -39] },
  { at: [44, -41], to: [46.9, -69] },
] satisfies z.input<typeof zPlace>[];

const schema = z.object({
  src: z.string().default('/content/shared/creatures/humpback-whale.glb'),
  seed: z.number().int().default(83),
  /** Dots at High detail: on its back and flukes, in its breath, in the water running off its flukes, and on the water it stirs. */
  skin: z.number().int().min(0).max(40_000).default(9000),
  breath: z.number().int().min(0).max(10_000).default(2600),
  drips: z.number().int().min(0).max(5000).default(500),
  wake: z.number().int().min(0).max(5000).default(800),
  /** Its length (world units; three to the metre would be a full-grown one). */
  length: z.number().positive().default(30),
  /** Where it breathes, one after the other (one or two). */
  places: z.array(zPlace).min(1).max(2).default([...PLACES]),
  /** How fast it all goes (1: a whale). */
  pace: z.number().positive().default(1),
  /** Apparent diameter of the smallest and largest dot of its skin and of its breath, in pixels of a 1080-line picture (a large puff is as much light as a small one, only softer). */
  pixels: pair(1.7, 3.6),
  breathPixels: pair(2, 13),
  brightness: z.number().min(0).default(1),
  /** The wet skin: how much of the sky and of the display it mirrors where one looks along it, the shine of the light itself on its back, the light that falls on it and shows its form and markings, and how much of all that the body itself shows under its dots. */
  gloss: z
    .object({
      sky: z.number().min(0).default(1.5),
      arcs: z.number().min(0).default(2),
      light: z.number().min(0).default(2.4),
      form: z.number().min(0).default(0.7),
      body: z.number().min(0).default(0.6),
    })
    .prefault({}),
  /** The same for a player who has things drawn as solid 3D models: there are no dots on it then, and the skin is as dark as a humpback's. */
  solid: z.object({ sky: z.number().min(0), arcs: z.number().min(0), light: z.number().min(0), form: z.number().min(0), body: z.number().min(0) }).default({ sky: 0.42, arcs: 0.4, light: 0.5, form: 0.62, body: 1 }),
  /**
   * The breath: its height and half width at the top (world units), the seconds it blows for, the
   * life of a drop (s), how fast the wind takes it (world units a second) and how far to the side
   * (degrees from straight at the viewer), its light, that of the display in it, how bright a drop
   * flashes once it is a crystal, and the share of time it does.
   */
  blow: z
    .object({
      height: z.number().positive().default(11),
      width: z.number().positive().default(3.4),
      seconds: z.number().positive().default(1),
      life: pair(5.5, 10.5),
      drift: z.number().min(0).default(0.55),
      outward: z.number().min(0).max(90).default(50),
      light: z.number().min(0).default(2.4),
      arcs: z.number().min(0).default(1.6),
      sparkle: z.number().min(0).default(4.2),
      flash: z.number().min(0.01).max(0.3).default(0.17),
    })
    .prefault({}),
  /** How fast water falls from its flukes (world units a second, each second), and the light of the ripples round it. */
  fall: z.number().positive().default(17),
  ripples: z.number().min(0).default(1.1),
});
type Params = z.infer<typeof schema>;

/** How a model of a whale lies in its own space: lengthwise along x, back up. */
export interface WhaleFrame {
  readonly length: number;
  /** Which way along x its head points. */
  readonly head: 1 | -1;
  /** The middle of its body: where it is deepest, `HEAD` of its length behind the nose. */
  readonly x: number;
  readonly y: number;
}

/** Finds nose, flukes and middle of the model by its shape: the flukes are the broad end. */
export function frameOf(p: Float32Array): WhaleFrame {
  let x0 = Infinity;
  let x1 = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    x0 = Math.min(x0, p[i]!);
    x1 = Math.max(x1, p[i]!);
  }
  if (!(x1 > x0)) return { length: 1, head: -1, x: 0, y: 0 };
  const length = x1 - x0;
  let low = 0;
  let high = 0;
  for (let i = 0; i < p.length; i += 3) {
    const t = (p[i]! - x0) / length;
    if (t < 0.08) low = Math.max(low, Math.abs(p[i + 2]!));
    else if (t > 0.92) high = Math.max(high, Math.abs(p[i + 2]!));
  }
  const head = low <= high ? -1 : 1;
  const x = head < 0 ? x0 + HEAD * length : x1 - HEAD * length;
  let bottom = Infinity;
  let top = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    if (Math.abs(p[i]! - x) > length * 0.06) continue;
    bottom = Math.min(bottom, p[i + 1]!);
    top = Math.max(top, p[i + 1]!);
  }
  return { length, head, x, y: top >= bottom ? (top + bottom) / 2 : 0 };
}

/** The same places (or directions) in the whale's own terms: x aside, y above its middle line, z along it towards the head, in body lengths. */
export function intoBody(v: Float32Array, f: WhaleFrame, directions = false): Float32Array {
  const out = new Float32Array(v.length);
  const k = directions ? 1 : 1 / f.length;
  for (let i = 0; i < v.length; i += 3) {
    out[i] = f.head * v[i + 2]! * k;
    out[i + 1] = (v[i + 1]! - (directions ? 0 : f.y)) * k;
    out[i + 2] = f.head * (v[i]! - (directions ? 0 : f.x)) * k;
  }
  return out;
}

/** Whether a point of the body ever comes out of the water: its back, and all of its tail. */
export const shows = (above: number, along: number): boolean => above > -0.02 || along < -0.42;
/** Behind this it is flukes. */
const FLUKES = TAIL + 0.1;

/** Places on open water round the way a whale takes: x, z of each, for one of its places. */
export function placeRipples(field: IceField, count: number, length: number, place: Params['places'][number], rand: () => number): Float32Array {
  const out = new Float32Array(count * 2);
  const run = Math.hypot(place.to[0] - place.at[0], place.to[1] - place.at[1]) || 1;
  const dx = (place.to[0] - place.at[0]) / run;
  const dz = (place.to[1] - place.at[1]) / run;
  let i = 0;
  for (let tries = count * 40; i < count && tries > 0; tries--) {
    const along = (-0.45 + 1.75 * rand()) * length;
    const aside = (rand() * 2 - 1) * length * 0.35;
    const x = place.at[0] + dx * along - dz * aside;
    const zz = place.at[1] + dz * along + dx * aside;
    if (field.lead(x, zz) > -0.3) continue;
    out[i * 2] = x;
    out[i * 2 + 1] = zz;
    i++;
  }
  // Whatever found no water lies under the ice, where nobody sees it.
  for (; i < count; i++) {
    out[i * 2] = place.at[0];
    out[i * 2 + 1] = 1e4;
  }
  return out;
}

const SKIN = 0;
const BREATH = 1;
const DRIP = 2;
const RIPPLE = 3;

/**
 * A humpback comes up to breathe in a lead: its head parts the black water, it blows, its back
 * slides over and arches, and as it goes down its flukes lift clear, streaming, and slip under. The
 * breath freezes as it hangs: the steam becomes diamond dust, falls glittering in the colours of the
 * display and drifts away on the wind. Its skin is wet and dark, with the pale marks a humpback has,
 * and mirrors the sky and the arcs.
 *
 * The body is the shared humpback model, bent and moved by the pure functions `breathAt` and
 * `bodyAt` (motion.ts) instead of its swimming clip, which has no breath in it; the shader does the
 * same from four numbers a frame. It comes on call (`burst`, after `wait` seconds) and is drawn only
 * while it is there. In dots it has some of its light from the points on its skin; drawn as a solid
 * model the skin carries all of it.
 */
export const whale: ComponentFactory<Params> = {
  type: 'sundogWhale',
  version: 1,
  description: 'Sundog Coast: a humpback in dots that comes up in a lead to breathe; its breath freezes into diamond dust. Comes on call (burst).',
  schema,
  async create(ctx, p) {
    const s = sundog(ctx);
    const field = iceOf(s);
    const base = field.o.base;
    const scaled = (n: number): number => scaledCount(n, ctx.quality.detail, ctx.quality.particles);
    const solid = ctx.quality.objects === 'solid';
    const gloss = solid ? p.solid : p.gloss;
    // A solid whale is its skin alone; its breath, the water off its flukes and the ripples are drops and stay so.
    const counts = [solid ? 0 : scaled(p.skin), scaled(p.breath), scaled(p.drips), scaled(p.wake)] as const;

    // ---- The model: dots on its surface and the surface itself, in body lengths. Its picture stays in use.
    const gltf = await ctx.assets.loadGLTF(p.src);
    const taken = sampleModelDots(gltf.scene, Math.ceil(Math.max(counts[SKIN], counts[DRIP]) * 2.4) + 200, p.seed);
    const surface = surfaceOf(gltf.scene);
    const frame = frameOf(surface.positions);
    const points = intoBody(taken.positions, frame);
    const facing = intoBody(taken.normals, frame, true);
    const skin: number[] = [];
    const flukes: number[] = [];
    for (let i = 0; i < taken.count; i++) {
      if (!shows(points[i * 3 + 1]!, points[i * 3 + 2]!)) continue;
      if (points[i * 3 + 2]! < FLUKES) flukes.push(i);
      if (skin.length < counts[SKIN]) skin.push(i);
    }

    // ---- The dots of all four kinds in one cloud.
    const n = skin.length + counts[BREATH] + counts[DRIP] + counts[RIPPLE];
    const rand = seeded(p.seed);
    const gauss = (): number => Math.sqrt(-2 * Math.log(1 - 0.9999 * rand())) * Math.cos(2 * Math.PI * rand());
    const positions = new Float32Array(n * 3);
    const sizes = new Float32Array(n);
    const colors = new Float32Array(n * 3).fill(1);
    // Skin and drips: the way the skin faces, the kind. Breath: start (s), life (s), share of the height. Ripples: x and z at the second place.
    const extra = new Float32Array(n * 4);
    // Two random numbers, the period of a flash (s), 0.
    const extraB = new Float32Array(n * 4);
    const first = p.places[0]!;
    const second = p.places[1] ?? first;
    const reach = distanceTo(first.at, base);
    const between = (r: readonly [number, number], t: number): number => r[0] + (r[1] - r[0]) * t;
    const ink: Rgb = [0, 0, 0];
    let i = 0;
    const next = (kind: number, pixels: number): void => {
      sizes[i] = PIXEL * reach * pixels;
      extra[i * 4 + 3] = kind;
      extraB[i * 4] = rand();
      extraB[i * 4 + 1] = rand();
      extraB[i * 4 + 2] = 1.4 + 3 * rand();
      i++;
    };
    const onBody = (k: number): void => {
      for (let c = 0; c < 3; c++) {
        positions[i * 3 + c] = points[k * 3 + c]!;
        extra[i * 4 + c] = facing[k * 3 + c]!;
        colors[i * 3 + c] = taken.colors[k * 3 + c]!;
      }
    };
    for (const k of skin) {
      onBody(k);
      next(SKIN, between(p.pixels, rand() ** 2));
    }
    for (let k = 0; k < counts[BREATH]; k++) {
      // A bushy column: narrow where it leaves the blowhole, most of it in the crown.
      const share = 0.12 + 0.88 * rand() ** 0.7;
      const wide = 0.18 + 0.82 * share;
      positions[i * 3] = gauss() * 0.5 * wide;
      positions[i * 3 + 1] = gauss() * 0.06;
      positions[i * 3 + 2] = gauss() * 0.5 * wide;
      spectrum(rand(), ink);
      for (let c = 0; c < 3; c++) colors[i * 3 + c] = ink[c]!;
      extra[i * 4] = p.blow.seconds * rand() ** 1.3;
      extra[i * 4 + 1] = between(p.blow.life, rand());
      extra[i * 4 + 2] = share;
      next(BREATH, between(p.breathPixels, rand() ** 2.4));
    }
    for (let k = 0; k < counts[DRIP]; k++) {
      if (flukes.length > 0) onBody(flukes[Math.floor(rand() * flukes.length)]!);
      next(DRIP, between(p.pixels, rand()));
    }
    const near = placeRipples(field, counts[RIPPLE], p.length, first, rand);
    const far = placeRipples(field, counts[RIPPLE], p.length, second, rand);
    for (let k = 0; k < counts[RIPPLE]; k++) {
      positions[i * 3] = near[k * 2]!;
      positions[i * 3 + 2] = near[k * 2 + 1]!;
      extra[i * 4] = far[k * 2]!;
      extra[i * 4 + 1] = far[k * 2 + 1]!;
      next(RIPPLE, between(p.pixels, rand()));
    }

    // ---- What a breath is at this moment.
    const pose: WhalePose = { forward: 0, height: -1, pitch: 0, bend: 0 };
    const poseU = uniform(new Vector4(0, -1, 0, 0));
    /** x, z of the place and the way it swims (x, z). */
    const placeU = uniform(new Vector4(0, 0, 0, -1));
    /** Where it blew, and how fast that place moved on (world units a second). */
    const holeU = uniform(new Vector4(0, 0, 0, 0));
    const age = floatUniform(0);
    const which = floatUniform(0);
    const grow = floatUniform(1);
    const time = cast<F>(ctx.uniforms.time);
    const calmer = calmOf(ctx.quality.reducedMotion);
    const now = cast<V4>(poseU);
    const place = cast<V4>(placeU);
    const hole = cast<V4>(holeU);

    /** `bodyAt` in motion.ts, set down in the world. */
    const bent = (b: V3): V3 => {
      const at = bodyNode(now, cast<F>(b.z), cast<F>(b.y));
      const ahead = at.forward.mul(p.length);
      const up = at.height.mul(p.length);
      const aside = b.x.mul(p.length);
      return cast<V3>(vec3(place.x.add(place.z.mul(ahead)).sub(place.w.mul(aside)), up.add(base), place.y.add(place.w.mul(ahead)).add(place.z.mul(aside))));
    };
    /** The way the skin faces in the same pose. */
    const turned = (b: V3, face: V3): V3 => {
      const angle = now.z.add(now.w.mul(b.z));
      const ahead = cos(angle).mul(face.z).sub(sin(angle).mul(face.y));
      const up = sin(angle).mul(face.z).add(cos(angle).mul(face.y));
      return cast<V3>(vec3(place.z.mul(ahead).sub(place.w.mul(face.x)), up, place.w.mul(ahead).add(place.z.mul(face.x))));
    };
    /**
     * The wet skin at a place that faces `face`, as light: what falls on it from the sky, from the
     * snow all round and past it from the low light behind it, through the colour the animal has
     * there; and what it mirrors, most where one looks along it, so that its contour is drawn by the
     * sky. `film` is the water that runs over it.
     */
    const wetSkin = (at: V3, face: V3, hide: V3, home: V3): V3 => {
      const w = cast<V3>(normalize(at.sub(cameraPosition)));
      const cosine = dot(w, face);
      const v = cast<V3>(normalize(w.sub(face.mul(cosine.mul(2)))));
      const fresnel = pow(float(1).sub(clamp(cosine.negate(), 0, 1)), 5).mul(0.97).add(0.03);
      const sky = skyNode(cast<V3>(normalize(vec3(v.x, max(v.y, 0.01), v.z))), s).mul(smoothstep(-0.12, 0.12, v.y));
      const towards = max(dot(v, s.nodes.dir), 0);
      const shine = pow(towards, 26).add(pow(towards, 5).mul(0.28));
      const above = face.y.mul(0.5).add(0.5);
      const round = smoothstep(-0.35, 0.7, dot(face, s.nodes.dir));
      const below = float(1).sub(above);
      const falls = cast<V3>(s.u.shade)
        .mul(above.mul(above).mul(0.7).add(0.8))
        .add(cast<V3>(s.u.lit).mul(above.mul(above).mul(0.1).add(below.mul(below).mul(0.34)).add(round.mul(round).mul(0.7))));
      const film = mx_noise_float(vec3(home.x.mul(34), home.z.mul(20).add(time.mul(0.7 * calmer)), time.mul(0.45 * calmer))).mul(0.5).add(1);
      return cast<V3>(
        // Nearly black as it is, it would be a hole in the water: the eye is used to the dark.
        falls
          .mul(hide.mul(1.25).add(0.2))
          .mul(gloss.form)
          .add(sky.mul(fresnel.mul(gloss.sky)))
          .add(softNode(v, s).mul(fresnel.mul(gloss.arcs)))
          .add(cast<V3>(s.u.light).mul(shine.mul(fresnel.add(0.02)).mul(gloss.light)))
          .mul(film),
      );
    };
    const is = (d: DotNodes, kind: number) => d.extra.w.sub(kind).abs().lessThan(0.5);
    const breathAge = (d: DotNodes): F => cast<F>(max(age.sub(BLOW_AT).sub(d.extra.x), 0));
    /** Seconds a drop has been falling from the flukes, over and over while they are in the air. */
    const dripAge = (d: DotNodes): F => cast<F>(fract(age.div(0.75).add(d.extraB.x)).mul(0.75));

    const cloud = dotCloud({
      positions,
      sizes,
      colors,
      extra,
      extraB,
      seed: p.seed,
      bloom: 0.2,
      renderOrder: 2,
      name: 'sundog:whale:particles',
      position: (d) => {
        // A dot stands a little off the skin, or half of it would sink into the body.
        const body = bent(d.home).add(turned(d.home, d.extra.xyz as V3).mul(d.size.mul(grow).mul(0.6)));
        const fallen = dripAge(d);
        const dropped = body.sub(vec3(0, fallen.mul(fallen).mul(p.fall / 2), 0));
        // The breath: `blowAt` in motion.ts, then the wind and the eddies have it.
        const a = breathAge(d);
        const { t, up, out } = blowNode(a, cast<F>(d.extra.y));
        const on = hole.w.mul(d.extra.x);
        const crown = hole.xyz
          .add(vec3(place.z.mul(on), 0, place.w.mul(on)))
          .add(vec3(d.home.x.mul(p.blow.width).mul(out), d.extra.z.add(d.home.y).mul(p.blow.height).mul(up), d.home.z.mul(p.blow.width).mul(out)))
          .add(windNode(cast<F>(hole.x), p.blow.outward).mul(a.mul(t.mul(0.7).add(0.3)).mul(p.blow.drift)));
        const breath = crown.add(currents(cast<V3>(crown.div(5)), cast<F>(time.mul(0.5 * calmer))).mul(out.mul(0.9)));
        const ripple = vec3(mix(d.home.x, d.extra.x, which), base + 0.06, mix(d.home.z, d.extra.y, which));
        return select(is(d, SKIN), body, select(is(d, BREATH), breath, select(is(d, DRIP), dropped, ripple))) as never;
      },
      light: (d, at) => {
        const w = cast<V3>(normalize(at.sub(cameraPosition)));
        const arcs = softNode(w, s);
        const glint = bell(cast<F>(fract(time.mul(calmer).div(d.extraB.z).add(d.extraB.y)).sub(0.5).div(p.blow.flash)));

        // ---- Skin: points of what is there, few of them bright, for they lie three deep; and now and then a drop on it catches the light.
        const few = d.extraB.x.mul(d.extraB.x).mul(d.extraB.x);
        const skinLight = wetSkin(at, turned(d.home, d.extra.xyz as V3), cast<V3>(d.color), cast<V3>(d.home)).mul(few.mul(1.3).add(0.06).add(glint.mul(0.7)));

        // ---- Breath: steam with the light coming through it, then crystals that flash.
        const a = breathAge(d);
        const { seen } = blowNode(a, cast<F>(d.extra.y));
        const frozen = smoothstep(0.8, 3.6, a);
        const soft = pow(float(2).div(max(d.size.div(PIXEL * reach), 2)), 1.25);
        const through = exp(float(1).sub(dot(w, s.nodes.dir)).mul(-8)).mul(1.3).add(0.45);
        const steam = cast<V3>(s.u.smoke).mul(through.mul(p.blow.light));
        const crystal = cast<V3>(s.u.light).mul(mix(vec3(1, 1, 1), d.color, s.nodes.sun.z.mul(0.6))).mul(glint.mul(p.blow.sparkle));
        const breathLight = mix(steam, crystal.add(steam.mul(0.35)), frozen).add(arcs.mul(p.blow.arcs)).mul(soft).mul(seen).mul(d.seed.mul(0.8).add(0.6));

        // ---- Water off the flukes: only while they are in the air, less and less of it.
        const running = smoothstep(5, 5.8, age).mul(float(1).sub(smoothstep(6.8, 8.8, age).mul(0.85)));
        const dripLight = cast<V3>(s.u.light)
          .mul(0.8)
          .add(arcs)
          .mul(running.mul(step(d.extraB.y, running)))
          .mul(smoothstep(0, 0.12, dripAge(d)));

        // ---- Ripples: rings that run out from where the body breaks the surface.
        const rx = at.x.sub(place.x);
        const rz = at.z.sub(place.y);
        const along = rx.mul(place.z).add(rz.mul(place.w)).sub(now.x.mul(p.length));
        const aside = rz.mul(place.z).sub(rx.mul(place.w));
        const ring = sqrt(aside.mul(aside).add(along.mul(along).mul(0.3)));
        const crest = pow(max(sin(ring.mul(2.3).sub(age.mul(5))), 0), 4);
        const spread = smoothstep(0, 2.5, age.sub(1).mul(3.4).sub(ring)).mul(exp(ring.div(-8))).mul(float(1).sub(smoothstep(9, 12.5, age)));
        const rippleLight = cast<V3>(s.u.light).mul(0.55).add(cast<V3>(s.u.lit).mul(0.45)).add(arcs).mul(crest.mul(spread).mul(glint.mul(1.4).add(0.35)).mul(p.ripples));

        const all = select(is(d, SKIN), skinLight, select(is(d, BREATH), breathLight, select(is(d, DRIP), dripLight, rippleLight)));
        return all.mul(clearFront(at).mul(0.6).add(1)).mul(p.brightness) as never;
      },
      scale: (d, at) => {
        const a = breathAge(d);
        const inAir = step(1e-3, a).mul(step(a, d.extra.y));
        // Nothing of it hangs above the ice: water that has fallen back is water again.
        const above = step(base + 0.02, at.y);
        return select(is(d, BREATH), inAir.mul(a.mul(0.05).add(0.85)), above).mul(grow) as never;
      },
      stretch: (d) => select(is(d, DRIP), vec3(0, dripAge(d).mul(p.fall * 0.035), 0), vec3(0, 0, 0)) as never,
    });

    // ---- The body under them, drawn like the ice: black, so that it hides its far side and the ice behind it, then the light of its skin.
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(intoBody(surface.positions, frame), 3));
    geometry.setAttribute('normal', new BufferAttribute(intoBody(surface.normals, frame, true), 3));
    geometry.setAttribute('uv', new BufferAttribute(surface.uvs, 2));
    geometry.setIndex(new BufferAttribute(surface.index, 1));
    const home = cast<V3>(attribute<'vec3'>('position', 'vec3'));
    const black = new MeshBasicNodeMaterial();
    black.positionNode = bent(home);
    black.colorNode = vec4(0, 0, 0, 1);
    black.fog = false;
    black.polygonOffset = true;
    black.polygonOffsetFactor = 1;
    black.polygonOffsetUnits = 2;
    noBloom(black);
    const body = new Mesh(geometry, black);
    body.name = 'sundog:whale';
    body.frustumCulled = false;
    const presence = floatUniform(1);
    const skinMaterial = new MeshBasicNodeMaterial();
    skinMaterial.positionNode = bent(home);
    const faces = cast<V3>(normalize(varying(turned(home, cast<V3>(attribute<'vec3'>('normal', 'vec3'))))));
    const hide = surface.picture ? cast<V3>(texture(surface.picture, attribute<'vec2'>('uv', 'vec2')).rgb) : cast<V3>(vec3(0.12, 0.12, 0.13));
    skinMaterial.colorNode = vec4(
      wetSkin(cast<V3>(positionWorld), faces, hide, cast<V3>(varying(home)))
        .mul(clearFront(positionWorld).mul(0.6).add(1))
        .mul(nightUndone())
        .mul(presence.mul(gloss.body)),
      1,
    );
    skinMaterial.transparent = true;
    skinMaterial.blending = AdditiveBlending;
    skinMaterial.depthWrite = false;
    skinMaterial.fog = false;
    noBloom(skinMaterial);
    const lit = new Mesh(geometry, skinMaterial);
    lit.renderOrder = -5;
    lit.name = 'sundog:whale:skin';
    lit.frustumCulled = false;
    const group = new Group();
    group.add(body, lit, cloud.object);
    group.visible = false;

    const end = Math.max(BREATH_TIME, BLOW_AT + p.blow.seconds + p.blow.life[1]);
    const pace = p.pace * calmer;
    let wait = -1;
    let running = false;
    let turn = -1;
    let passed = false;
    const start = (): void => {
      turn = (turn + 1) % p.places.length;
      const at = p.places[turn]!;
      const run = Math.hypot(at.to[0] - at.at[0], at.to[1] - at.at[1]) || 1;
      const dx = (at.to[0] - at.at[0]) / run;
      const dz = (at.to[1] - at.at[1]) / run;
      placeU.value.set(at.at[0], at.at[1], dx, dz);
      which.value = turn;
      grow.value = distanceTo(at.at, base) / reach;
      // Where its blowhole is as it blows, and how fast it swims on meanwhile.
      const later = breathAt(BLOW_AT + 0.5, pose).forward;
      breathAt(BLOW_AT, pose);
      const [ahead, up] = bodyAt(pose, BLOWHOLE, 0.09);
      holeU.value.set(at.at[0] + dx * ahead * p.length, base + up * p.length, at.at[1] + dz * ahead * p.length, ((later - pose.forward) / 0.5) * p.length);
      age.value = 0;
      running = true;
    };

    return {
      object: group,
      reactive: { ...cloud.reactive },
      update(f) {
        tick(s, ctx, f);
        const dt = Math.min(0.1, Math.max(0, f.dt));
        if (wait >= 0) {
          wait -= dt;
          if (wait < 0) start();
        }
        if (running) {
          age.value += dt * pace;
          breathAt(age.value, pose);
          poseU.value.set(pose.forward, pose.height, pose.pitch, pose.bend);
          if (age.value > end) running = false;
        }
        group.visible = running;
      },
      onCall(call) {
        if (call.action !== 'burst' || running || wait >= 0) return;
        // The player's own limit on such visits: none, every other one, or all of them.
        const events = ctx.uniforms.worldEvents.value;
        passed = !passed;
        if (events < 0.25 || (events < 0.75 && !passed)) return;
        const asked = call.params.wait;
        wait = typeof asked === 'number' && asked > 0 ? asked : 0;
      },
      setPresence(k) {
        cloud.setPresence(k);
        presence.value = k;
        body.visible = k > 0.5;
      },
      dispose() {
        cloud.dispose();
        geometry.dispose();
        black.dispose();
        skinMaterial.dispose();
        ctx.assets.release(p.src);
        release(ctx, s);
      },
    };
  },
};

/** How far a place on the ice is from the player's eye. */
function distanceTo(at: readonly [number, number], base: number): number {
  return Math.hypot(at[0] - EYE[0], base - EYE[1], at[1] - EYE[2]);
}

/** All of a model's triangles as it stands in its rest pose, in the space of its root, the way they face, and the picture on them. */
function surfaceOf(root: Object3D): { positions: Float32Array; normals: Float32Array; uvs: Float32Array; index: Uint32Array; picture: Texture | null } {
  root.updateWorldMatrix(true, true);
  const toRoot = root.matrixWorld.clone().invert();
  const meshes: Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh) meshes.push(o as Mesh);
  });
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  let picture: Texture | null = null;
  const v = new Vector3();
  for (const mesh of meshes) {
    const start = positions.length / 3;
    const vertices = mesh.geometry.getAttribute('position').count;
    for (let i = 0; i < vertices; i++) {
      // The bones have their say here, then the mesh's own place.
      mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).applyMatrix4(toRoot);
      positions.push(v.x, v.y, v.z);
    }
    const uv = mesh.geometry.getAttribute('uv');
    for (let i = 0; i < vertices; i++) uvs.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    picture ??= (mesh.material as { map?: Texture | null }).map ?? null;
    const own = mesh.geometry.getIndex();
    const corners = own ? own.count : vertices;
    for (let i = 0; i < corners; i++) index.push(start + (own ? own.getX(i) : i));
  }
  // The way each corner faces, from the triangles as they stand; corners that only the picture's seams hold apart face the same way.
  const normals = new Float32Array(positions.length);
  const shared = new Map<string, number>();
  const first = Array.from({ length: positions.length / 3 }, (_, i) => {
    const key = [0, 1, 2].map((c) => Math.round(positions[i * 3 + c]! * 1e3)).join();
    return shared.get(key) ?? (shared.set(key, i), i);
  });
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [first[index[i]!]!, first[index[i + 1]!]!, first[index[i + 2]!]!];
    const e = [0, 1, 2].map((k) => positions[b * 3 + k]! - positions[a * 3 + k]!) as [number, number, number];
    const f = [0, 1, 2].map((k) => positions[c * 3 + k]! - positions[a * 3 + k]!) as [number, number, number];
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    for (const corner of [a, b, c]) for (let k = 0; k < 3; k++) normals[corner * 3 + k]! += n[k]!;
  }
  for (let i = 0; i < first.length; i++) {
    const from = first[i]! * 3;
    const l = first[i] === i ? Math.hypot(normals[from]!, normals[from + 1]!, normals[from + 2]!) || 1 : 1;
    for (let k = 0; k < 3; k++) normals[i * 3 + k] = normals[from + k]! / l;
  }
  return { positions: Float32Array.from(positions), normals, uvs: Float32Array.from(uvs), index: Uint32Array.from(index), picture };
}
