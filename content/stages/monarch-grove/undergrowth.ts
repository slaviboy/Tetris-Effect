/**
 * What lies and hangs between the trunks: a floor of needles and moss in dots, and the mist
 * that stands over it. Both keep out of the way of the board: the litter lies still, and the mist
 * thins to nothing towards the middle of the picture.
 */
import { AdditiveBlending, Color, InstancedBufferAttribute, Sprite, SpriteNodeMaterial, type Node } from 'three/webgpu';
import { abs, cameraPosition, cameraWorldMatrix, exp, float, instancedBufferAttribute, length, mix, mrt, mx_noise_float, sin, smoothstep, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { clearFront, dotCloud, environmentUniforms, frameUniforms, scaledCount, seeded, z, zColor, zVec3, type ComponentFactory } from '@prismfall/sdk';
import { EYE } from './motion';
import { NIGHT } from './light';

type F = Node<'float'>;
type V3 = Node<'vec3'>;

const rgb = (hex: string, strength = 1): V3 => {
  const c = new Color(hex);
  return vec3(c.r * strength, c.g * strength, c.b * strength) as unknown as V3;
};

/** Undoes the host's night for light that is given as it is to be seen (see `NIGHT`). */
const undone = (): V3 => {
  const day = environmentUniforms.daylight;
  return vec3(1, 1, 1).div(mix(float(NIGHT.share), float(1), day).mul(mix(vec3(...NIGHT.tint), vec3(1, 1, 1), day))) as unknown as V3;
};

// --- The litter --------------------------------------------------------------------------------

const litterSchema = z.object({
  count: z.number().int().min(0).max(60000).default(9500),
  /** Distances from the eye it lies between, and the half-width of the picture it fills (degrees). */
  near: z.number().positive().default(24),
  far: z.number().positive().default(150),
  spread: z.number().min(5).max(80).default(47),
  /** Share of it that is needles (thin strokes lying every way); the rest is moss and the scales of cones. */
  needles: z.number().min(0).max(1).default(0.72),
  /** Thickness and length of a needle or a sprig of them, and sizes of the rest. */
  thick: z.tuple([z.number().positive(), z.number().positive()]).default([0.05, 0.09]),
  length: z.tuple([z.number().min(0), z.number().min(0)]).default([0.3, 0.95]),
  size: z.tuple([z.number().positive(), z.number().positive()]).default([0.1, 0.22]),
  /** Their colours: fallen needles, and moss with the browns of cones in it. */
  needleColors: z.array(zColor).min(1).max(8).default(['#8a6440', '#6f4f34', '#a07848', '#5c4630']),
  mossColors: z.array(zColor).min(1).max(8).default(['#4f5f38', '#5d6a40', '#42513a', '#6b5138']),
  /** Light on it by day where the sun comes through the crowns, and in between; and by the moon. */
  sun: z.number().min(0).default(1.5),
  shade: z.number().min(0).default(0.8),
  moon: zColor.default('#8fa6c4'),
  moonStrength: z.number().min(0).default(0.32),
  haze: z.object({ color: zColor, density: z.number().positive().max(0.05) }).default({ color: '#4f656c', density: 0.006 }),
  seed: z.number().int().default(5),
});

/** The litter as dots: where each lies, how thick it is, its colour, and the way and length it is drawn out along. */
export interface Litter {
  readonly positions: Float32Array;
  readonly sizes: Float32Array;
  readonly colors: Float32Array;
  readonly along: Float32Array;
}

/** Lays `count` of them out: as dense in the distance as at the feet, seen from the game's camera. */
export function litter(count: number, p: Pick<z.infer<typeof litterSchema>, 'near' | 'far' | 'spread' | 'needles' | 'thick' | 'length' | 'size' | 'needleColors' | 'mossColors' | 'seed'>, ground: (x: number, z: number) => number): Litter {
  const rand = seeded(p.seed * 7919);
  const between = ([a, b]: readonly [number, number], t: number): number => a + (b - a) * t;
  const needles = p.needleColors.map((c) => new Color(c));
  const moss = p.mossColors.map((c) => new Color(c));
  const out = { positions: new Float32Array(count * 3), sizes: new Float32Array(count), colors: new Float32Array(count * 3), along: new Float32Array(count * 4) };
  for (let i = 0; i < count; i++) {
    const a = ((rand() * 2 - 1) * p.spread * Math.PI) / 180;
    // Even over the picture: the ground's height on screen goes with one over the distance.
    const d = 1 / (1 / p.near + (1 / p.far - 1 / p.near) * Math.pow(rand(), 0.8));
    const x = Math.sin(a) * d;
    const zz = EYE.z - Math.cos(a) * d;
    // Moss grows in cushions; needles lie everywhere, thinner upon it.
    const cushion = Math.sin(x * 0.31 + 1.3) + Math.sin(zz * 0.27 + x * 0.09) + Math.sin(x * 0.83 - zz * 0.61) * 0.6 + (rand() - 0.5) * 0.9;
    const needle = rand() < p.needles + (cushion > 0.8 ? -0.45 : 0.1);
    const palette = needle ? needles : moss;
    const c = palette[Math.floor(rand() * palette.length)]!;
    const size = between(needle ? p.thick : p.size, Math.pow(rand(), 1.6));
    const tone = 0.7 + 0.6 * rand();
    out.positions.set([x, ground(x, zz) + size * 0.5, zz], i * 3);
    out.sizes[i] = size;
    out.colors.set([c.r * tone, c.g * tone, c.b * tone], i * 3);
    // Mostly across the view: one that pointed at the eye would be drawn into the ground.
    const way = rand() * Math.PI * 2;
    const long = needle ? between(p.length, rand()) : size * 0.35;
    out.along.set([Math.cos(way) * long, 0, Math.sin(way) * long * 0.4, 0], i * 4);
  }
  return out;
}

export const groveLitter: ComponentFactory<z.infer<typeof litterSchema>> = {
  type: 'groveLitter',
  version: 1,
  description: 'Fallen needles and cushions of moss on the forest floor, in dots, with the sun coming through the crowns in slow patches.',
  schema: litterSchema,
  create(ctx, p) {
    const count = scaledCount(p.count, ctx.quality.detail, ctx.quality.particles);
    const laid = litter(count, p, (x, zz) => ctx.ground.height(x, zz));
    const t = frameUniforms.time;
    const cloud = dotCloud({
      positions: laid.positions,
      sizes: laid.sizes,
      colors: laid.colors,
      extra: laid.along,
      stretch: (dot) => dot.extra.xyz as unknown as V3,
      seed: p.seed,
      blend: 'solid',
      haze: p.haze,
      minPixels: 1.2,
      name: 'litter:particles',
      light: (dot, at) => {
        const day = environmentUniforms.daylight;
        const patch = sin(at.x.mul(0.27).add(t.mul(0.05))).add(sin(at.z.mul(0.23).sub(t.mul(0.043)).add(at.x.mul(0.11)))).add(sin(at.x.mul(0.61).sub(at.z.mul(0.37))).mul(0.6));
        const sun = smoothstep(0.7, 1.9, patch).mul(p.sun).add(p.shade).mul(day);
        const pale = dot.color.dot(vec3(0.3, 0.5, 0.2));
        const moon = mix(dot.color, vec3(pale, pale, pale), 0.6).mul(rgb(p.moon, p.moonStrength * 3)).mul(undone()).mul(day.oneMinus());
        return dot.color.mul(sun).add(moon) as unknown as V3;
      },
    });
    return { object: cloud.object, reactive: { brightness: cloud.reactive.brightness }, setPresence: (v) => cloud.setPresence(v), dispose: () => cloud.dispose() };
  },
};

// --- The mist ----------------------------------------------------------------------------------

const bank = z.object({
  /** Middle and extents of where its veils stand (world units). */
  center: zVec3,
  spread: zVec3,
  count: z.number().int().min(1).max(60),
  /** Widths and heights of the veils. */
  width: z.tuple([z.number().positive(), z.number().positive()]).default([36, 70]),
  height: z.tuple([z.number().positive(), z.number().positive()]).default([9, 18]),
});

const mistSchema = z.object({
  banks: z.array(bank).min(1).max(8),
  /** Its light under the moon and in the sun, and how strong each is. */
  moon: zColor.default('#4f78a4'),
  moonStrength: z.number().min(0).default(0.2),
  sun: zColor.default('#d8dcc8'),
  sunStrength: z.number().min(0).default(0.07),
  /** Height over which it rises out of the ground (nothing cuts it off in a line). */
  rise: z.number().positive().default(5),
  /** It is gone inside the first angle from the board's axis and whole outside the second (degrees). */
  clear: z.tuple([z.number().min(0), z.number().min(0)]).default([12, 26]),
  /** Units a second it drifts. */
  drift: z.number().default(0.35),
  /** How much a clear's front lights it as it passes. */
  clearGlow: z.number().min(0).default(0.6),
  seed: z.number().int().default(3),
});

/** The veils of all banks, seven numbers each: place and lot; width, height and the ground they stand on. */
export function mistVeils(banks: readonly z.infer<typeof bank>[], seed: number, ground: (x: number, z: number) => number): { at: Float32Array; form: Float32Array; count: number } {
  const rand = seeded(seed * 7919);
  const at: number[] = [];
  const form: number[] = [];
  for (const b of banks) {
    for (let i = 0; i < b.count; i++) {
      const [x, y, zz] = [b.center[0] + (rand() - 0.5) * b.spread[0], b.center[1] + (rand() - 0.5) * b.spread[1], b.center[2] + (rand() - 0.5) * b.spread[2]];
      const wide = b.width[0] + (b.width[1] - b.width[0]) * rand();
      // The highest ground along it, its wandering included: it rises from there, so nothing cuts it.
      let foot = -Infinity;
      for (let k = -4; k <= 4; k++) foot = Math.max(foot, ground(x + (k / 4) * wide * 0.72, zz));
      at.push(x, y, zz, rand());
      form.push(wide, b.height[0] + (b.height[1] - b.height[0]) * rand(), foot);
    }
  }
  return { at: new Float32Array(at), form: new Float32Array(form), count: at.length / 4 };
}

export const groveMist: ComponentFactory<z.infer<typeof mistSchema>> = {
  type: 'groveMist',
  version: 1,
  description: 'Low veils of mist between the trees, pale blue under the moon and thin and warm in the sun, thinning to nothing towards the board.',
  schema: mistSchema,
  create(ctx, p) {
    const veils = mistVeils(p.banks, p.seed, (x, zz) => ctx.ground.height(x, zz));
    const a = instancedBufferAttribute<'vec4'>(new InstancedBufferAttribute(veils.at, 4), 'vec4');
    const form = instancedBufferAttribute<'vec3'>(new InstancedBufferAttribute(veils.form, 3), 'vec3');
    const size = form.xy;
    const u = { strength: uniform(1), presence: uniform(1) };
    const t = frameUniforms.time;
    const material = new SpriteNodeMaterial();
    // Each veil wanders to and fro about its place.
    const place = a.xyz.add(vec3(sin(t.mul(p.drift * 0.05).add(a.w.mul(40))).mul(size.x.mul(0.22)), sin(t.mul(0.07).add(a.w.mul(70))).mul(0.6), 0)) as unknown as V3;
    material.positionNode = place;
    material.scaleNode = size;
    const q = uv().sub(0.5).mul(2);
    const soft = exp(q.dot(q).mul(-2.6)).mul(smoothstep(1, 0.55, length(q)));
    const n = (s: number, slow: number): F => mx_noise_float(vec3(q.mul(vec2(s, s * 0.45)).add(a.w.mul(17)), t.mul(slow).add(a.w.mul(9)))) as unknown as F;
    const torn = n(1.7, 0.035).mul(0.42).add(n(3.9, 0.05).mul(0.2)).add(0.62).clamp(0, 1.3);
    // Where this corner is (a sprite's own world position is its middle).
    const corner = uv().sub(0.5).mul(size);
    const across = cameraWorldMatrix.mul(vec4(corner, 0, 0)).xyz;
    const world = varying(place.add(across));
    const foot = varying(form.z);
    const above = smoothstep(foot.sub(0.4), foot.add(p.rise), world.y);
    // Angle from the board's axis, seen from the game's eye.
    const off = abs(world.x.sub(EYE.x)).div(world.z.negate().add(EYE.z).max(1));
    const clear = smoothstep(Math.tan((p.clear[0] * Math.PI) / 180), Math.tan((p.clear[1] * Math.PI) / 180), off);
    const near = smoothstep(9, 26, length(world.sub(cameraPosition)));
    const day = environmentUniforms.daylight;
    const front = varying(clearFront(place)).mul(p.clearGlow).add(1);
    const tint = mix(rgb(p.moon, p.moonStrength), rgb(p.sun, p.sunStrength), day);
    const light = tint.mul(soft).mul(torn).mul(above).mul(clear).mul(near).mul(front).mul(u.strength).mul(u.presence);
    material.colorNode = vec4(light, 1);
    material.mrtNode = mrt({ emissive: vec4(light.mul(0.1), 1) });
    material.blending = AdditiveBlending;
    material.transparent = true;
    material.depthWrite = false;
    material.fog = false;
    const sprite = new Sprite(material);
    sprite.count = veils.count;
    sprite.frustumCulled = false;
    // Behind everything else that adds light.
    sprite.renderOrder = -12;
    sprite.name = 'grove-mist';
    return {
      object: sprite,
      reactive: { strength: u.strength },
      setPresence(v) {
        u.presence.value = v;
        sprite.visible = v > 1e-3;
      },
      dispose() {
        material.dispose();
        sprite.geometry.dispose();
      },
    };
  },
};
