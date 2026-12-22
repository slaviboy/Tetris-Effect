import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu';
import { abs, attribute, cameraPosition, cross, dot, exp, float, length, mix, mrt, mx_noise_float, normalize, positionWorld, smoothstep, vec3, vec4 } from 'three/tsl';
import { z } from 'zod';
import type { ComponentFactory } from '../../../sdk/types';
import { environmentUniforms } from '../../shaders/environmentUniforms';
import { colorUniform, floatUniform, seeded, zColor, zVec3 } from './common';

const schema = z.object({
  /** Rays in the field. Many thin ones read as light; a few wide ones read as stripes. */
  count: z.number().int().min(4).max(400).default(110),
  /** Direction to the sun (the rays run the other way, down from the surface). */
  sun: zVec3.default([0.25, 1, -0.2]),
  /** Where the rays begin: the centre of the patch of surface they fall through, and its size (x, z). */
  center: zVec3.default([0, 46, -90]),
  size: z.tuple([z.number().positive(), z.number().positive()]).default([280, 150]),
  /** How far the light reaches before the water has taken it (world units along the ray). */
  length: z.tuple([z.number().positive(), z.number().positive()]).default([45, 95]),
  /** Ray width range (world units): most are thin, a few are wide. */
  width: z.tuple([z.number().positive(), z.number().positive()]).default([0.7, 6]),
  color: zColor.default('#dffff6'),
  /** Overall brightness (bindable as `intensity`). */
  intensity: z.number().min(0).default(0.16),
  /** How quickly the rays shift as the surface moves (0 = still). */
  shimmer: z.number().min(0).default(0.5),
  /** Sideways sway of each ray at its far end (world units). */
  sway: z.number().min(0).default(1.4),
  /** Nearest distance from the camera at which rays show (they never cross in front of the board). */
  near: z.number().min(0).default(26),
  /** How much of the scene fog dims the far rays (0..1). */
  fog: z.number().min(0).max(1).default(0.5),
  /** How much the player's kick brightens the rays for its moment. */
  play: z.number().min(0).default(0.7),
  seed: z.number().default(7),
});

type Params = z.infer<typeof schema>;

/**
 * Sunlight under water, or through mist or dust: a field of many soft rays falling from a patch of
 * surface along the sun's direction. Every ray is a strip that turns about its own axis to face the
 * viewer; it has a soft profile with finer threads inside it, is brightest where it enters and is
 * taken by the water on the way down, and comes and goes as the surface above it moves, swaying a
 * little at its far end. No two are the same width or strength, and they are parallel, so in
 * perspective they fan out from where the sun is, as real ones do. Additive; one draw call.
 */
export const godRaysComponent: ComponentFactory<Params> = {
  type: 'godRays',
  version: 1,
  description: 'A field of soft, shifting rays of sunlight falling through water or haze, fading with depth.',
  schema,
  create(ctx, p) {
    const rand = seeded(p.seed);
    const down = new Vector3(...p.sun).normalize().multiplyScalar(-1);
    const positions: number[] = [];
    const ray: number[] = [];
    const extra: number[] = [];
    const index: number[] = [];
    const count = Math.max(4, Math.round(p.count * (ctx.quality.detail === 'low' ? 0.5 : ctx.quality.detail === 'medium' ? 0.75 : 1)));
    for (let i = 0; i < count; i++) {
      const top = new Vector3(p.center[0] + (rand() - 0.5) * p.size[0], p.center[1] + (rand() - 0.5) * 4, p.center[2] + (rand() - 0.5) * p.size[1]);
      const reach = p.length[0] + rand() * (p.length[1] - p.length[0]);
      const bottom = top.clone().addScaledVector(down, reach);
      // Most rays are thin and faint; a few are wide or strong.
      const width = p.width[0] + Math.pow(rand(), 2.6) * (p.width[1] - p.width[0]);
      const strength = 0.25 + Math.pow(rand(), 1.8) * 0.75;
      const id = rand() * 100;
      const base = positions.length / 3;
      for (const [q, along] of [
        [top, 0],
        [bottom, 1],
      ] as const) {
        for (const side of [-1, 1]) {
          positions.push(q.x, q.y, q.z);
          ray.push(side, along, width, strength);
          extra.push(id, reach, 0, 0);
        }
      }
      index.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('ray', new BufferAttribute(new Float32Array(ray), 4));
    geometry.setAttribute('rayExtra', new BufferAttribute(new Float32Array(extra), 4));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();

    const u = { presence: floatUniform(1), intensity: floatUniform(p.intensity) };
    const r = attribute<'vec4'>('ray');
    const e = attribute<'vec4'>('rayExtra');
    const side = r.x;
    const along = r.y;
    const id = e.x;
    const time = ctx.uniforms.time.mul(ctx.quality.reducedMotion ? 0.35 : 1);
    const axis = vec3(down.x, down.y, down.z);
    const origin = attribute<'vec3'>('position');
    // The far end sways a little as the surface moves; the ray keeps facing the viewer about its axis.
    const drift = vec3(mx_noise_float(vec3(id, time.mul(0.11 * p.shimmer), 1.7)), 0, mx_noise_float(vec3(id.add(31), time.mul(0.09 * p.shimmer), 4.1))).mul(along.mul(p.sway));
    const centre = origin.add(drift);
    const sideways = normalize(cross(axis, normalize(cameraPosition.sub(centre))));
    // Slightly wider towards its far end, as a real shaft spreads.
    const material = new MeshBasicNodeMaterial();
    material.positionNode = centre.add(sideways.mul(side.mul(r.z).mul(float(0.5).add(along.mul(0.22)))));

    const profile = exp(side.mul(side).mul(-3.4));
    // Finer threads of light inside the ray, sliding slowly along it.
    const threads = mx_noise_float(vec3(side.mul(4.2).add(id.mul(3.7)), along.mul(2.4).sub(time.mul(0.05 * p.shimmer)), id)).mul(0.5).add(0.5);
    // The surface above focuses and scatters the light: each ray comes and goes on its own.
    const pulse = mx_noise_float(vec3(id.mul(1.9), time.mul(0.22 * p.shimmer), 0.3)).mul(0.5).add(0.5);
    const coming = smoothstep(0.3, 0.78, pulse).mul(0.85).add(0.15);
    // Brightest where it enters; the water takes it on the way down.
    // (clamped: a hair past the end the base of the power would be negative, and the pixel not a number)
    const depth = smoothstep(0, 0.05, along).mul(float(1).sub(along).clamp(0, 1).pow(1.5));
    // Seen end-on a ray would pile its light into a blob: fainter the more it points at the viewer.
    const toView = normalize(positionWorld.sub(cameraPosition));
    const facing = float(1).sub(abs(dot(toView, axis)).mul(0.7));
    const distance = length(positionWorld.sub(cameraPosition));
    const nearFade = smoothstep(p.near, p.near + 22, distance);
    const fogged = distance.mul(ctx.uniforms.fogDensity).mul(p.fog);
    // Sunlight: by night only a little of it is left (the host's night grade spares added light).
    const lively = float(1).add(environmentUniforms.play.mul(p.play)).mul(mix(float(0.3), float(1), environmentUniforms.daylight));
    const light = colorUniform(p.color)
      .mul(profile.mul(threads.mul(0.65).add(0.35)).mul(coming).mul(depth).mul(facing).mul(nearFade).mul(r.w))
      .mul(exp(fogged.mul(fogged).negate()))
      .mul(u.intensity)
      .mul(lively)
      .mul(u.presence);
    material.colorNode = vec4(light, 1);
    material.blending = AdditiveBlending;
    material.transparent = true;
    material.depthWrite = false;
    material.fog = false;
    material.side = DoubleSide;
    material.mrtNode = mrt({ emissive: vec4(light.mul(0.25), 1) });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = -4;
    return {
      object: mesh,
      reactive: { intensity: u.intensity },
      setPresence(v) {
        u.presence.value = v;
      },
      dispose() {
        geometry.dispose();
        material.dispose();
      },
    };
  },
};
