import { BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  abs,
  cos,
  dot,
  float,
  floor,
  length,
  mix,
  mrt,
  mx_cell_noise_float,
  mx_noise_float,
  mx_worley_noise_vec2,
  normalWorldGeometry,
  normalize,
  output,
  positionLocal,
  positionView,
  positionWorld,
  sin,
  smoothstep,
  step,
  transformNormalToView,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { z } from 'zod';
import type { ComponentFactory } from '../../../sdk/types';
import { createHeightfield, heightNormal, heightfieldSchema } from '../terrain/heightfield';
import { colorUniform, floatUniform, zColor } from './common';
import { revealMask } from './reveal';
import { clearFront } from '../../shaders/clearFront';
import { glintField } from '../../shaders/glints';

const schema = z.object({
  height: heightfieldSchema.prefault({}),
  /** Mesh layout: a wedge fanning out from the viewer, dense near and coarse far away. */
  mesh: z
    .object({
      apex: z.tuple([z.number(), z.number()]).default([0, 34]),
      near: z.number().positive().default(12),
      far: z.number().positive().default(900),
      rows: z.number().int().min(8).max(600).default(220),
      cols: z.number().int().min(8).max(600).default(240),
      /** Half-width growth per unit distance (covers ultrawide views with camera sway). */
      spread: z.number().positive().default(1.4),
    })
    .prefault({}),
  colors: z
    .object({
      low: zColor.default('#6e4128'),
      high: zColor.default('#dba062'),
      rock: zColor.default('#7d4e34'),
      /** Optional snow above `snowLine` (world y). */
      snow: zColor.optional(),
      snowLine: z.number().default(1e6),
      sparkle: zColor.default('#ffe3ad'),
    })
    .prefault({}),
  /** Wind ripples (sand) or wind-carved grooves (snow). */
  ripples: z
    .object({
      strength: z.number().min(0).default(0.35),
      wavelength: z.number().positive().default(1.4),
      direction: z.number().default(20),
      speed: z.number().default(0.04),
      fadeDistance: z.number().positive().default(140),
    })
    .prefault({}),
  sparkle: z.number().min(0).default(0.5),
  roughness: z.number().min(0).max(1).default(0.93),
  /** Slope (0 flat .. 1 vertical) above which rock shows through. */
  rockSlope: z.number().min(0).max(1).default(0.42),
  /** Reactive warm glow along crests and ridges. */
  glow: z.object({ color: zColor.default('#ff9a4a'), strength: z.number().min(0).default(0) }).prefault({}),
  /** Heat shimmer on distant terrain (0 = off). */
  heatHaze: z.number().min(0).max(1).default(0),
  /** Molten lava pooling in the low ground below world height `y`. */
  lava: z.object({ strength: z.number().min(0).default(0), y: z.number().default(-18), color: zColor.default('#ff6a1a'), hot: zColor.default('#ffd27a'), speed: z.number().default(0.05) }).prefault({}),
  /** Underwater caustics: drifting cells of focused sunlight on the ground (strength 0 = off). */
  caustics: z
    .object({
      strength: z.number().min(0).default(0),
      scale: z.number().positive().default(0.12),
      speed: z.number().default(0.35),
      color: zColor.default('#9ff6ff'),
      /**
       * `cells`: a drifting net of cell borders (the original look). `waves` (since SDK 1.8): the
       * light a rippling surface really focuses on the ground, worked out from the surface's
       * curvature: bright curved threads that slide, split and join as the waves pass.
       */
      style: z.enum(['cells', 'waves']).default('cells'),
    })
    .prefault({}),
  /**
   * The world clear wave (since SDK 1.5; 0 = off): as a clear's front rolls over the ground,
   * `glint` sets off a sweep of sparkling grains (near and mid distance) and `sheen` lifts the light
   * on the ground it crosses, most on crests and ripple faces, in `color` (default `colors.sparkle`).
   */
  clearWave: z.object({ glint: z.number().min(0).default(0), sheen: z.number().min(0).default(0), color: zColor.optional() }).prefault({}),
  /**
   * The ground's own distance haze (since SDK 1.8): it fades into `color` at `density` exactly as
   * the scene fog would with those values, and takes no scene fog. For a world whose air or water
   * should be brighter or thinner in the distance than the fog that also falls on the blocks. Left
   * out, the ground takes the scene fog as before.
   */
  haze: z.object({ color: zColor, density: z.number().positive().max(0.1) }).optional(),
});

type Params = z.infer<typeof schema>;

/**
 * Large procedural terrain (dunes, ridged mountains, rolling hills, mesas) built once on the CPU.
 * It provides the stage's ground height, so creatures and props stand exactly on it. The shader adds
 * wind ripples, glints, slope rock and snow, distance-faded to stay clean at any resolution.
 */
export const terrainComponent: ComponentFactory<Params> = {
  type: 'terrain',
  version: 1,
  description: 'Procedural terrain (dunes, mountains, hills, mesas) with wind ripples and glints; provides ground height.',
  schema,
  create(ctx, p) {
    const height = createHeightfield(p.height);
    const { apex, near, far, spread } = p.mesh;
    const detail = ctx.quality.detail === 'low' ? 0.5 : ctx.quality.detail === 'medium' ? 0.75 : 1;
    const rows = Math.max(8, Math.round(p.mesh.rows * detail));
    const cols = Math.max(8, Math.round(p.mesh.cols * detail));
    const count = rows * cols;
    const positions = new Float32Array(count * 3);
    const normals = new Float32Array(count * 3);
    const data = new Float32Array(count * 2);
    let minH = Infinity;
    let maxH = -Infinity;
    const heights = new Float32Array(count);
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      const d = near * Math.pow(far / near, t);
      const z = apex[1] - d;
      const half = d * spread + 20;
      for (let c = 0; c < cols; c++) {
        const x = apex[0] + (c / (cols - 1) - 0.5) * 2 * half;
        const h = height(x, z);
        const i = r * cols + c;
        positions.set([x, h, z], i * 3);
        // Normal sampling widens with distance so far terrain stays smooth (no sparkle aliasing).
        const n = heightNormal(height, x, z, Math.max(0.4, d * 0.004));
        normals.set(n, i * 3);
        heights[i] = h;
        minH = Math.min(minH, h);
        maxH = Math.max(maxH, h);
      }
    }
    const range = Math.max(1e-3, maxH - minH);
    for (let i = 0; i < count; i++) {
      data[i * 2] = (heights[i]! - minH) / range;
      data[i * 2 + 1] = 1 - normals[i * 3 + 1]!;
    }
    const index = new Uint32Array((rows - 1) * (cols - 1) * 6);
    let k = 0;
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        index.set([a, b, d, b, e, d], k);
        k += 6;
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(normals, 3));
    geometry.setAttribute('terrain', new BufferAttribute(data, 2));
    geometry.setIndex(new BufferAttribute(index, 1));
    geometry.computeBoundingSphere();

    const u = {
      glow: floatUniform(p.glow.strength),
      ripple: floatUniform(p.ripples.strength),
      sparkle: floatUniform(p.sparkle),
      presence: floatUniform(1),
      music: floatUniform(0),
      /** Overall light on the ground (bindable: dims it with a darkening sky). */
      light: floatUniform(1),
    };
    const time = ctx.uniforms.time;
    const tdata = attribute<'vec2'>('terrain', 'vec2');
    const h01 = tdata.x;
    const slope = tdata.y;
    const wp = positionWorld;
    const camDist = length(wp.sub(cameraPosition));

    // Wind ripples: a travelling sine field along the wind, meandering with noise, strongest on
    // gentle slopes, faded with distance before it could alias.
    const a = (p.ripples.direction * Math.PI) / 180;
    const wind = vec2(Math.cos(a), Math.sin(a));
    const rc = dot(wp.xz, wind).div(p.ripples.wavelength).add(mx_noise_float(vec3(wp.x.mul(0.07), 0.3, wp.z.mul(0.07))).mul(2.2)).add(time.mul(p.ripples.speed));
    const rfade = smoothstep(p.ripples.fadeDistance, p.ripples.fadeDistance * 0.25, camDist);
    const flat = smoothstep(p.rockSlope, 0, slope);
    const rwave = sin(rc.mul(Math.PI * 2));
    const tilt = cos(rc.mul(Math.PI * 2)).mul(u.ripple).mul(rfade).mul(flat);
    const nWorld = normalize(normalWorldGeometry.sub(vec3(wind.x, 0, wind.y).mul(tilt)));

    const low = colorUniform(p.colors.low);
    const high = colorUniform(p.colors.high);
    const rock = colorUniform(p.colors.rock);
    // Strata in rock faces; sand grain variation; ripple troughs slightly darker.
    const strata = sin(wp.y.mul(1.7).add(mx_noise_float(vec3(wp.x.mul(0.05), wp.z.mul(0.05), 1.7)).mul(2))).mul(0.5).add(0.5);
    const grain = mx_noise_float(vec3(wp.x.mul(0.9), 0, wp.z.mul(0.9))).mul(0.5).add(0.5);
    const sand = mix(low, high, smoothstep(0.05, 0.85, h01.add(grain.mul(0.08)))).mul(float(1).sub(rwave.mul(0.06).mul(rfade).mul(flat)));
    const rocky = rock.mul(float(0.75).add(strata.mul(0.35)));
    const rockMix = smoothstep(p.rockSlope, p.rockSlope + 0.18, slope.add(grain.mul(0.06)));
    let albedo = mix(sand, rocky, rockMix);
    if (p.colors.snow) {
      const snowAmt = smoothstep(p.colors.snowLine, p.colors.snowLine + 6, wp.y.add(grain.mul(3))).mul(smoothstep(0.75, 0.35, slope));
      albedo = mix(albedo, colorUniform(p.colors.snow), snowAmt);
    }

    // Glints: sparse cells that flash as the view moves, gone with distance.
    const cell = floor(wp.xz.mul(9));
    const seed = mx_cell_noise_float(vec3(cell, 0.5));
    const twinkle = sin(time.mul(2.2).add(seed.mul(60)).add(cameraPosition.x.mul(0.8))).mul(0.5).add(0.5);
    const glint = step(0.985, seed).mul(twinkle.pow(4)).mul(smoothstep(60, 8, camDist)).mul(flat).mul(u.sparkle);
    const crest = smoothstep(0.55, 1, h01).mul(u.glow).mul(float(0.6).add(u.music.mul(0.8)));
    let emissive = colorUniform(p.colors.sparkle).mul(glint.mul(1.6)).add(colorUniform(p.glow.color).mul(crest));
    // Light from the clear wave: on the ground itself, kept mostly out of bloom (no halo).
    let waveLight: Node<'vec3'> | null = null;
    if (p.clearWave.glint > 0 || p.clearWave.sheen > 0) {
      // The clear front passing over the ground: a band of sparkling grains (point glints a few
      // pixels across at every distance) and a soft sheen that favours crests and the lit faces of
      // the ripples. Light only; the sand does not move.
      const front = clearFront(wp);
      const waveColor = colorUniform(p.clearWave.color ?? p.colors.sparkle);
      const grains = glintField(wp.xz, front.min(1).mul(0.3), time, 8);
      const glints = grains.mul(front).mul(flat).mul(p.clearWave.glint * 2.6);
      const facing = float(0.35).add(h01.mul(0.45)).add(rwave.mul(0.2).mul(rfade).mul(flat));
      const sheen = front.mul(facing).mul(p.clearWave.sheen * 0.22);
      waveLight = waveColor.mul(glints.add(sheen));
    }
    if (p.lava.strength > 0) {
      // Lava: crusted, slowly flowing glow in the valleys; brighter seams pulse with the music.
      const flow = mx_noise_float(vec3(wp.x.mul(0.04).add(time.mul(p.lava.speed)), wp.z.mul(0.04), time.mul(p.lava.speed * 0.5)));
      // Dark crust plates drifting on the melt; warped so the cracks wander organically.
      const lw = vec3(mx_noise_float(vec3(wp.x.mul(0.05), wp.z.mul(0.05), 1.3)), mx_noise_float(vec3(wp.z.mul(0.05), wp.x.mul(0.05), 4.1)), 0).mul(1.4);
      const crust = mx_worley_noise_vec2(vec3(wp.x.mul(0.16).add(time.mul(p.lava.speed)), wp.z.mul(0.16), time.mul(p.lava.speed * 1.5)).add(lw));
      const seams = smoothstep(0.14, 0, crust.y.sub(crust.x));
      const molten = smoothstep(p.lava.y + 0.8, p.lava.y - 0.6, wp.y.add(flow.mul(0.9)));
      const heat = molten.mul(seams.mul(0.7).add(0.35)).mul(float(0.85).add(u.music.mul(0.4)));
      const lavaColor = mix(colorUniform(p.lava.color), colorUniform(p.lava.hot), seams.mul(molten));
      emissive = emissive.add(lavaColor.mul(heat).mul(p.lava.strength));
      albedo = mix(albedo, albedo.mul(0.2), molten);
    }
    if (p.caustics.strength > 0 && p.caustics.style === 'waves') {
      // Light focused by a rippling surface. The surface is a sum of travelling waves; refraction
      // moves each ray sideways in proportion to the surface's slope, so the light reaching the
      // ground is thinned or gathered by how much that map stretches area: 1 / |det(I + H)|, with
      // H the surface's second derivatives (scaled by the depth). Where the determinant passes
      // through zero the light piles up into the bright curved threads of a real caustic. Two
      // such sheets at different sizes are laid over each other, as wind ripples ride on swell.
      const ct = time.mul(p.caustics.speed);
      // No swell is a perfect train of straight crests: the ground coordinates are bent a little by
      // slow noise first, so the threads wander instead of lining up in rows.
      const bend = (p.caustics.scale / 0.17) * 0.05;
      const bent = vec3(
        wp.x.add(mx_noise_float(vec3(wp.x.mul(bend), wp.z.mul(bend), ct.mul(0.13))).mul(5.5)),
        0,
        wp.z.add(mx_noise_float(vec3(wp.z.mul(bend), wp.x.mul(bend), ct.mul(0.11).add(9))).mul(5.5)),
      );
      const sheet = (size: number, shift: number, drift: number): Node<'float'> => {
        const k0 = (2 * Math.PI * (p.caustics.scale / 0.17)) / size;
        // [direction (degrees), wavelength (world units at scale 0.17), curvature amplitude, pace]
        const waves: [number, number, number, number][] = [
          [12, 5.1, 0.36, 1.0],
          [77, 7.3, 0.33, 0.8],
          [141, 3.9, 0.28, 1.3],
          [198, 9.6, 0.27, 0.7],
          [256, 4.6, 0.25, 1.15],
          [318, 12, 0.2, 0.6],
          [44, 6.1, 0.3, 0.9],
          [109, 8.4, 0.26, 0.75],
          [171, 5.6, 0.24, 1.05],
        ];
        let hxx: Node<'float'> = float(0);
        let hzz: Node<'float'> = float(0);
        let hxz: Node<'float'> = float(0);
        for (const [deg, wavelength, amp, pace] of waves) {
          const a = ((deg + shift) * Math.PI) / 180;
          const k = k0 / wavelength;
          const cx = Math.cos(a);
          const cz = Math.sin(a);
          const wave = sin(bent.x.mul(cx * k).add(bent.z.mul(cz * k)).sub(ct.mul(pace * drift * Math.sqrt(k) * 2.2)).add(deg * 0.37)).mul(amp);
          hxx = hxx.sub(wave.mul(cx * cx));
          hzz = hzz.sub(wave.mul(cz * cz));
          hxz = hxz.sub(wave.mul(cx * cz));
        }
        return abs(hxx.add(1).mul(hzz.add(1)).sub(hxz.mul(hxz)));
      };
      const swell = sheet(1, 0, 1);
      const ripple = sheet(0.4, 31, 1.4);
      // Where the map folds (the determinant near zero) the light is a thin bright thread; around
      // it lies a softer pool of gathered light. Between the threads nothing is added (the pool
      // term dips below zero there, which only narrows the pools: the sum is clamped below).
      const thread = (det: Node<'float'>, eps: number): Node<'float'> => float(1).div(det.add(eps)) as Node<'float'>;
      const sharp = thread(swell, 0.07).mul(0.085).sub(0.07).clamp(0, 1.3).add(thread(ripple, 0.09).mul(0.05).sub(0.04).clamp(0, 0.7));
      const pool = thread(swell, 0.4).sub(0.75).mul(0.34).clamp(-0.1, 0.6);
      const lines = sharp.add(pool);
      // Far away the threads are finer than a pixel: they settle into their average.
      const fade = smoothstep(260, 40, camDist).mul(normalWorldGeometry.y.clamp(0, 1));
      emissive = emissive.add(colorUniform(p.caustics.color).mul(lines.mul(fade).mul(p.caustics.strength).mul(float(1).add(u.music.mul(0.4)))).max(0));
    } else if (p.caustics.strength > 0) {
      // Domain-warped Worley borders at two scales, multiplied: wavy, broken threads of focused light
      // rather than a regular cell network.
      const ct = time.mul(p.caustics.speed);
      const s1 = p.caustics.scale;
      const warp = vec3(mx_noise_float(vec3(wp.x.mul(s1 * 0.45), wp.z.mul(s1 * 0.45), ct.mul(0.5))), mx_noise_float(vec3(wp.z.mul(s1 * 0.45), wp.x.mul(s1 * 0.45), ct.mul(0.5).add(7))), 0).mul(1.1);
      const c1 = mx_worley_noise_vec2(vec3(wp.x.mul(s1), wp.z.mul(s1), ct).add(warp));
      const c2 = mx_worley_noise_vec2(vec3(wp.x.mul(s1 * 1.9).add(3.1), wp.z.mul(s1 * 1.9), ct.mul(1.4)).sub(warp.mul(0.7)));
      const lines = smoothstep(0.09, 0, c1.y.sub(c1.x)).mul(smoothstep(0.22, 0.02, c2.y.sub(c2.x)).mul(0.8).add(0.2)).mul(mx_noise_float(vec3(wp.x.mul(0.02), wp.z.mul(0.02), ct.mul(0.2))).mul(0.5).add(0.6));
      const fade = smoothstep(220, 30, camDist).mul(normalWorldGeometry.y.clamp(0, 1));
      emissive = emissive.add(colorUniform(p.caustics.color).mul(lines.mul(fade).mul(p.caustics.strength).mul(float(1).add(u.music.mul(0.5)))));
    }
    emissive = emissive.mul(u.presence);
    let bloomSource = emissive.mul(0.6);
    if (waveLight) {
      const lit = waveLight.mul(u.presence);
      emissive = emissive.add(lit);
      // A glint may bloom a little; the broad sheen hardly at all.
      bloomSource = bloomSource.add(lit.mul(0.15));
    }

    const material = new MeshStandardNodeMaterial();
    material.colorNode = vec4(albedo.mul(u.light), 1);
    material.normalNode = transformNormalToView(nWorld);
    material.roughnessNode = mix(float(p.roughness), float(0.6), rockMix.mul(0.4));
    material.metalness = 0;
    material.emissiveNode = emissive;
    material.mrtNode = mrt({ emissive: vec4(bloomSource, 1) });
    if (p.haze) {
      // Exponential-squared fog on view depth towards the world's own colour, read as the scene
      // fog's colour is (not through `colorUniform`), so the same two values give the same picture.
      const depth = positionView.z.negate().mul(p.haze.density);
      material.fog = false;
      material.outputNode = vec4(mix(output.rgb, uniform(new Color(p.haze.color)), depth.mul(depth).negate().exp().oneMinus()), output.a);
    } else material.fog = true;
    // Stage crossfades reveal the ground outward from the playfield instead of fading it to black.
    material.opacityNode = revealMask(u.presence);
    material.alphaTest = 0.5;
    if (p.heatHaze > 0) {
      // Heat shimmer: distant ground wavers slightly, strongest low on the horizon.
      const far01 = smoothstep(60, 400, length(positionLocal.xz.sub(vec2(apex[0], apex[1]))));
      const wobble = sin(time.mul(3.1).add(positionLocal.x.mul(0.35)).add(positionLocal.z.mul(0.21))).mul(far01).mul(p.heatHaze * 0.35);
      material.positionNode = positionLocal.add(vec3(0, wobble, 0));
    }
    const mesh = new Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.renderOrder = -8;
    ctx.ground.provide(height);
    return {
      object: mesh,
      reactive: u,
      update(frame) {
        u.music.value = frame.audio.bass * 0.6 + frame.audio.beatPulse * 0.4;
      },
      setPresence(v) {
        u.presence.value = v;
      },
      dispose() {
        ctx.ground.provide(null);
        geometry.dispose();
        material.dispose();
      },
    };
  },
};
