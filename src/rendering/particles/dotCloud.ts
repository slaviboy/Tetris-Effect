import { AdditiveBlending, Color, InstancedBufferAttribute, NormalBlending, Sprite, SpriteNodeMaterial, type Node } from 'three/webgpu';
import { atan, cameraPosition, cameraViewMatrix, clamp, exp, float, instancedBufferAttribute, length, max, mix, modelWorldMatrix, mrt, smoothstep, step, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { pixelSize } from '../shaders/pixels';
import { seenAlong } from '../shaders/stroke';
import { frameUniforms } from '../shaders/uniforms';

/**
 * A cloud of dots (SDK 1.10): the worlds' own medium, for anything a world draws in points that is
 * not a model's surface (that is the `model` layer) and not a drifting volume (that is
 * `particles`): a cave seen by its echo, mountains in ink, a disc of falling gas, a constellation,
 * the lit windows of a passing town.
 *
 * One draw call: every dot is a camera-facing round point with a home, a size, a colour, a random
 * number and up to eight free values. Where it is now, how bright and how large are TSL hooks
 * evaluated once per dot (in the vertex stage), so a cloud of a hundred thousand moves with no
 * per-frame CPU work. What every such cloud gets wrong when written by hand is done here:
 *
 * - a dot never shrinks below `minPixels` on screen (it would flicker) and, held there, gives off
 *   only the light its true size would (so far dots fade rather than pile up);
 * - additive dots fade with the scene fog by their own distance, solid ones fog like any surface,
 *   or both by the world's own `haze`;
 * - dots about to touch the lens fade out (`near`);
 * - the crossfade between worlds (`setPresence`), and at most four vertex buffers.
 *
 * The night grade needs nothing: the host applies it to every material of a world.
 */

type F = Node<'float'>;
type V3 = Node<'vec3'>;
type V4 = Node<'vec4'>;

/** What the hooks are given for each dot. */
export interface DotNodes {
  /** Its place as given in `positions`, in the cloud's own space. */
  readonly home: V3;
  /** Its diameter as given in `sizes` (world units). */
  readonly size: F;
  /** Its colour as given in `colors` (linear RGB; white without). */
  readonly color: V3;
  /** A random number, 0..1, its own and stable. */
  readonly seed: F;
  /** The four free values given in `extra` (zero without). */
  readonly extra: V4;
  /** The four free values given in `extraB` (zero without). */
  readonly extraB: V4;
}

export interface DotCloudOptions {
  /** Three numbers a dot: its home. */
  readonly positions: Float32Array;
  /** World-unit diameter, one for all or one a dot. */
  readonly sizes: Float32Array | number;
  /** Three numbers a dot, linear RGB (values above 1 are light); default white. */
  readonly colors?: Float32Array;
  /** Four free numbers a dot for the hooks (a phase, a distance along something, a group). */
  readonly extra?: Float32Array;
  readonly extraB?: Float32Array;
  /** Seed of the dots' random numbers. */
  readonly seed?: number;
  /**
   * `additive`: points of light (the default; for the night, for water and for anything that
   * glows). `normal`: soft dots of colour laid over what is behind them, unsorted. `solid`: round
   * dots that hide what is behind them, for dense clouds that must read as a surface.
   */
  readonly blend?: 'additive' | 'normal' | 'solid';
  /** Share of the light sent to bloom (0..1). Default 0.25 for additive, 0 for the others. */
  readonly bloom?: number;
  /** Smallest and largest apparent diameter in pixels. */
  readonly minPixels?: number;
  readonly maxPixels?: number;
  /** A dot held at `minPixels` keeps the light of its true size (default); false keeps it as bright as a large one (stars). */
  readonly dimAtFloor?: boolean;
  /** Distances from the camera over which a dot appears (nothing hangs in the lens). */
  readonly near?: readonly [number, number];
  /** The world's own distance haze, as the terrain's `haze`, in place of the scene fog. */
  readonly haze?: { readonly color: string; readonly density: number };
  /** Where the dot is now (default: at home). */
  readonly position?: (dot: DotNodes) => V3;
  /** Its light now, linear RGB (default: its colour). `at` is where it is now. */
  readonly light?: (dot: DotNodes, at: V3) => V3;
  /** Times its size (default 1; 0 hides it). */
  readonly scale?: (dot: DotNodes, at: V3) => F;
  /** Its opacity, 0..1, for `normal` dots (default 1). */
  readonly opacity?: (dot: DotNodes, at: V3) => F;
  /** A world-space vector the dot is drawn out along: rain, sparks, a fast current. */
  readonly stretch?: (dot: DotNodes, at: V3) => V3;
  readonly renderOrder?: number;
  readonly name?: string;
}

export interface DotCloud {
  readonly object: Sprite;
  readonly count: number;
  /** `brightness`, `size` and `density` (share of the dots shown): a component's `reactive` targets as they are. */
  readonly reactive: { readonly brightness: { value: number }; readonly size: { value: number }; readonly density: { value: number } };
  setPresence(presence: number): void;
  dispose(): void;
}

/** mulberry32, as `seeded` (kept here so the dot renderer stands on its own). */
function randoms(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Packs the per-dot data: home and size, colour and random number. Exported for its test. */
export function packDots(o: Pick<DotCloudOptions, 'positions' | 'sizes' | 'colors' | 'seed'>): { count: number; place: Float32Array; paint: Float32Array } {
  const given = Math.floor(o.positions.length / 3);
  // An empty cloud still needs one (invisible) dot: a zero-length vertex buffer is an error.
  const n = Math.max(1, given);
  const place = new Float32Array(n * 4);
  const paint = new Float32Array(n * 4);
  const rand = randoms((o.seed ?? 1) * 7919);
  for (let i = 0; i < given; i++) {
    place[i * 4] = o.positions[i * 3] as number;
    place[i * 4 + 1] = o.positions[i * 3 + 1] as number;
    place[i * 4 + 2] = o.positions[i * 3 + 2] as number;
    place[i * 4 + 3] = typeof o.sizes === 'number' ? o.sizes : (o.sizes[i] ?? 0);
    paint[i * 4] = o.colors ? (o.colors[i * 3] ?? 1) : 1;
    paint[i * 4 + 1] = o.colors ? (o.colors[i * 3 + 1] ?? 1) : 1;
    paint[i * 4 + 2] = o.colors ? (o.colors[i * 3 + 2] ?? 1) : 1;
    paint[i * 4 + 3] = rand();
  }
  return { count: given, place, paint };
}

/** Free values, padded to four a dot. */
function packExtra(values: Float32Array | undefined, count: number): Float32Array | null {
  if (!values) return null;
  const out = new Float32Array(Math.max(1, count) * 4);
  out.set(values.subarray(0, Math.min(values.length, out.length)));
  return out;
}

const attr = (data: Float32Array): V4 => instancedBufferAttribute<'vec4'>(new InstancedBufferAttribute(data, 4), 'vec4') as unknown as V4;

export function dotCloud(o: DotCloudOptions): DotCloud {
  const { count, place, paint } = packDots(o);
  const extra = packExtra(o.extra, count);
  const extraB = packExtra(o.extraB, count);
  const a = attr(place);
  const b = attr(paint);
  const zero = vec4(0, 0, 0, 0) as unknown as V4;
  const dot: DotNodes = { home: a.xyz as unknown as V3, size: a.w as unknown as F, color: b.xyz as unknown as V3, seed: b.w as unknown as F, extra: extra ? attr(extra) : zero, extraB: extraB ? attr(extraB) : zero };
  const u = { brightness: uniform(1), size: uniform(1), density: uniform(1), presence: uniform(1) };
  const blend = o.blend ?? 'additive';
  const additive = blend === 'additive';

  const at = (o.position ? o.position(dot) : dot.home) as V3;
  const world = modelWorldMatrix.mul(vec4(at, 1)).xyz;
  const dist = length(world.sub(cameraPosition));
  const pixel = pixelSize(dist as unknown as F);

  // Its size: never below the pixel floor, never a disc in the lens; 0 stays 0.
  const own = dot.size
    .mul(o.scale ? o.scale(dot, at) : float(1))
    .mul(u.size)
    .mul(step(dot.seed, u.density))
    .max(0);
  const shown = own.max(pixel.mul(o.minPixels ?? 1.15)).min(pixel.mul(o.maxPixels ?? 90)).mul(step(1e-5, own));
  const share = clamp(own.div(max(shown, 1e-6)), 0, 1);
  const flux = (o.dimAtFloor ?? true) ? share.mul(share) : float(1);

  const [near0, near1] = o.near ?? [1.5, 5];
  const arrived = smoothstep(near0, near1, dist);
  const depth = o.haze ? dist.mul(o.haze.density) : dist.mul(frameUniforms.fogDensity);
  const clear = exp(depth.mul(depth).negate());

  const light = (o.light ? o.light(dot, at) : dot.color) as V3;
  const fade = flux.mul(arrived).mul(u.presence);
  const material = new SpriteNodeMaterial();
  material.positionNode = at;
  // Drawn out along a world vector: the dot turns to it on screen and grows by its apparent length.
  if (o.stretch) {
    const seen = seenAlong(cameraViewMatrix.mul(vec4(world, 1)).xyz as unknown as V3, cameraViewMatrix.mul(vec4(o.stretch(dot, at), 0)).xyz as unknown as V3);
    material.rotationNode = atan(seen.y, seen.x.add(1e-6));
    material.scaleNode = vec2(shown.add(length(seen).mul(step(1e-5, own))), shown);
  } else {
    material.scaleNode = shown;
  }
  const r = length(uv().sub(0.5).mul(2));
  if (additive) {
    // A soft point with a bright core.
    const shape = smoothstep(1, 0, r).pow(2.2).add(smoothstep(0.38, 0, r).mul(1.1));
    const glow = varying(light.mul(u.brightness).mul(fade).mul(clear)).mul(shape);
    material.colorNode = vec4(glow, 1);
    material.mrtNode = mrt({ emissive: vec4(glow.mul(o.bloom ?? 0.25), 1) });
    material.blending = AdditiveBlending;
    material.transparent = true;
    material.depthWrite = false;
    material.fog = false;
  } else {
    const haze = o.haze ? mix(uniform(new Color(o.haze.color)) as unknown as V3, light.mul(u.brightness), clear) : light.mul(u.brightness);
    const rgb = varying(haze as unknown as V3);
    // `haze` takes the place of the scene fog.
    material.fog = !o.haze;
    if (blend === 'solid') {
      const inside = step(r, 1).mul(step(0.5, varying(arrived.mul(u.presence))));
      material.colorNode = vec4(rgb, inside);
      material.alphaTest = 0.5;
      material.transparent = false;
      material.depthWrite = true;
      material.mrtNode = mrt({ emissive: vec4(rgb.mul(o.bloom ?? 0), 1) });
    } else {
      const alpha = varying(fade.mul(o.opacity ? o.opacity(dot, at) : float(1))).mul(smoothstep(1, 0.45, r));
      material.colorNode = vec4(rgb, alpha);
      material.transparent = true;
      material.depthWrite = false;
      material.blending = NormalBlending;
      material.mrtNode = mrt({ emissive: vec4(rgb.mul(o.bloom ?? 0), alpha) });
    }
  }

  const sprite = new Sprite(material);
  sprite.count = Math.max(1, count);
  sprite.visible = count > 0;
  sprite.frustumCulled = false;
  sprite.renderOrder = o.renderOrder ?? (additive ? 2 : blend === 'normal' ? 1 : 0);
  sprite.name = o.name ?? 'dots:particles';
  return {
    object: sprite,
    count,
    reactive: { brightness: u.brightness, size: u.size, density: u.density },
    setPresence(v) {
      u.presence.value = v;
      sprite.visible = count > 0 && v > 1e-3;
    },
    dispose() {
      material.dispose();
      sprite.geometry.dispose();
    },
  };
}

/** For the hooks: a constant vector as a node (`vec3` with the type the hooks return). */
export const dotVec3 = (x: number | F, y: number | F, z: number | F): V3 => vec3(x as F, y as F, z as F) as unknown as V3;
