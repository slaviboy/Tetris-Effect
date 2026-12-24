/**
 * The mist that stands on the ground between the trunks: pale blue under the moon, next to nothing in
 * the sun. It is behind the near firs of the photograph (`wood.ts` gives them their depth) and before
 * the wood, and it thins to nothing towards the board.
 */
import { AdditiveBlending, Color, InstancedBufferAttribute, Sprite, SpriteNodeMaterial, type Node } from 'three/webgpu';
import { abs, cameraPosition, cameraWorldMatrix, exp, instancedBufferAttribute, length, mix, mrt, mx_noise_float, sin, smoothstep, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { clearFront, environmentUniforms, frameUniforms, seeded, z, zColor, zVec3, type ComponentFactory } from '@prismfall/sdk';
import { EYE, GROUND } from './motion';

type F = Node<'float'>;
type V3 = Node<'vec3'>;

const rgb = (hex: string, strength = 1): V3 => {
  const c = new Color(hex);
  return vec3(c.r * strength, c.g * strength, c.b * strength) as unknown as V3;
};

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
  create(_ctx, p) {
    // The ground is painted too: it lies where the photograph shows it.
    const veils = mistVeils(p.banks, p.seed, () => GROUND);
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
