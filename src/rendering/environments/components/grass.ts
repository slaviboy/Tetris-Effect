import { BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedBufferAttribute, Mesh, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu';
import {
  attribute,
  cameraPosition,
  clamp,
  cos,
  dot,
  exp,
  float,
  floor,
  fract,
  instancedBufferAttribute,
  length,
  max,
  min,
  mix,
  mrt,
  mx_noise_float,
  normalize,
  output,
  positionView,
  sign,
  sin,
  smoothstep,
  step,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { z } from 'zod';
import type { ComponentFactory, GroundField } from '../../../sdk/types';
import { clearFront, clearFrontMotion } from '../../shaders/clearFront';
import { environmentUniforms } from '../../shaders/environmentUniforms';
import { colorUniform, floatUniform, scaledCount, seeded, zColor, zVec3 } from './common';
import { Noise2 } from '../terrain/heightfield';

const schema = z.object({
  /** Blades at full detail (the quality level scales it). */
  count: z.number().int().min(200).max(200000).default(90000),
  /** Where the viewer stands on the ground plane (x, z) and the way they look (degrees, 0 = towards -z). */
  viewer: z.tuple([z.number(), z.number()]).default([0, 29]),
  heading: z.number().default(0),
  /** Half-angle of the fan of ground that is planted, either side of the heading (degrees). */
  fan: z.number().min(5).max(180).default(52),
  /** Nearest and furthest blades, as distances from the viewer (the near limit keeps the playfield clear). */
  near: z.number().min(0).default(37),
  far: z.number().positive().default(360),
  /**
   * How quickly the planting thins with distance: blades per area fall as distance^-(thinning + 1),
   * while each far blade is drawn broader, so the field looks evenly grown from near to far.
   */
  thinning: z.number().min(0).max(2).default(0.72),
  /** Blade height range and blade width at the near edge (world units). */
  height: z.tuple([z.number().positive(), z.number().positive()]).default([1.1, 2.4]),
  width: z.number().positive().default(0.06),
  /** The least width a blade is drawn at, per unit of distance from the camera (0.0012 is about a pixel and a half). */
  minWidth: z.number().min(0).max(0.01).default(0.0012),
  /** Blades to a tussock, and the tussock's radius at the near edge. */
  tuft: z.number().int().min(1).max(24).default(8),
  tuftRadius: z.number().min(0).default(0.34),
  /** Share of blades that end in a seed plume. */
  plumes: z.number().min(0).max(1).default(0.2),
  /** Ground steeper than this (rise over run) stays bare. */
  maxSlope: z.number().positive().default(0.9),
  colors: z
    .object({
      root: zColor.default('#2c2a10'),
      blade: zColor.default('#6f8130'),
      dry: zColor.default('#b3923f'),
      tip: zColor.default('#ecd27e'),
      plume: zColor.default('#f6e6b8'),
    })
    .prefault({}),
  /** Share of the field that has dried to straw, in broad drifting-edged patches (0 = all green). */
  dryness: z.number().min(0).max(1).default(0.55),
  /**
   * The sun: the direction to it, its colour, how strongly it lights the blades it falls on, and
   * how strongly it glows through blades seen against it (what makes a field shine at a low sun).
   */
  sun: z
    .object({
      direction: zVec3.default([0.5, 0.17, -1]),
      color: zColor.default('#ffd98a'),
      strength: z.number().min(0).default(0.75),
      through: z.number().min(0).default(1.25),
    })
    .prefault({}),
  /** Sky light on the blades. */
  ambient: zColor.default('#8794a8'),
  /**
   * Wind: where it blows to (degrees on the ground plane, 0 = +x), how far it lays the grass over
   * (bindable as `wind`), how fast its gusts travel and how large they are (world units), and the
   * quick flutter of single blades.
   */
  wind: z
    .object({
      direction: z.number().default(18),
      strength: z.number().min(0).max(1.5).default(0.42),
      speed: z.number().min(0).default(9),
      gust: z.number().positive().default(46),
      flutter: z.number().min(0).default(0.05),
    })
    .prefault({}),
  /** The pale side of the blades a gust turns up: what makes the wind's waves visible (bindable as `sheen`). */
  sheen: z.number().min(0).default(0.5),
  /**
   * Cloud shadows: how much of the sun a passing cloud takes from the field (0 = none), how broad
   * the patches are (world units) and how fast they drift downwind.
   */
  shade: z.object({ strength: z.number().min(0).max(1).default(0.45), size: z.number().positive().default(170), speed: z.number().min(0).default(5) }).prefault({}),
  /**
   * The world clear wave (0 = off): as a clear's front rolls out over the field it lays the grass
   * over, away from the board, by `push`, and lights it by `sheen` in `color` (default the tip colour).
   */
  clearWave: z.object({ push: z.number().min(0).default(0.7), sheen: z.number().min(0).default(0.5), color: zColor.optional() }).prefault({}),
  /** How much the player's kick lifts the wind for its moment. */
  play: z.number().min(0).default(0.9),
  /** How much of the light shining through the blades reaches the bloom (kept low: a field, not a lamp). */
  bloom: z.number().min(0).max(1).default(0.08),
  /** The field's own distance haze, as the terrain's (give both the same values). */
  haze: z.object({ color: zColor, density: z.number().positive().max(0.1) }).optional(),
  seed: z.number().default(5),
});

type Params = z.infer<typeof schema>;

/** How finely a blade's dryness is stored beside its tone (see plantGrass). */
export const DRY_STEPS = 200;

/** Where along a blade its rows of vertices sit (more of them where a plume swells). */
const ROWS = [0, 0.3, 0.55, 0.75, 0.9, 1] as const;

export function bladeGeometry(): BufferGeometry {
  const position: number[] = [];
  const blade: number[] = [];
  const index: number[] = [];
  ROWS.forEach((t, i) => {
    for (const side of [-1, 1]) {
      position.push(side * 0.05, t, 0);
      blade.push(side, t);
    }
    if (i > 0) {
      const a = (i - 1) * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('blade', new BufferAttribute(new Float32Array(blade), 2));
  g.setIndex(index);
  return g;
}

/**
 * Plants the field: tussocks in a fan in front of the viewer, thinning with distance, each blade
 * on the ground under it, nearest first. Returns the two per-blade attributes and how many blades
 * were planted: `A` = (x, y, z of the root, the heading of the blade's width), `B` = (height,
 * width, dryness (0..DRY_STEPS, whole) + tone (0..0.98), plume (0 or 1) + lean (0..0.98)). Bare
 * where the ground is under water or steeper than `maxSlope`.
 */
export function plantGrass(p: Params, ground: Pick<GroundField, 'height' | 'surface'>, blades: number): { A: Float32Array; B: Float32Array; count: number } {
  const rand = seeded(p.seed * 7919 + 13);
  const tufts = Math.ceil(blades / p.tuft);
  const A = new Float32Array(blades * 4);
  const B = new Float32Array(blades * 4);
  const head = (p.heading * Math.PI) / 180;
  const fan = (p.fan * Math.PI) / 180;
  // (never exactly 1: the distance below is the inverse of a power law)
  const q = Math.abs(1 - p.thinning) < 1e-3 ? 1e-3 : 1 - p.thinning;
  const nearQ = Math.pow(Math.max(1e-3, p.near), q);
  const farQ = Math.pow(p.far, q);
  const slopeAt = (x: number, zz: number): number => {
    const e = 0.6;
    const dx = ground.height(x + e, zz) - ground.height(x - e, zz);
    const dz = ground.height(x, zz + e) - ground.height(x, zz - e);
    return Math.hypot(dx, dz) / (2 * e);
  };
  // The tussocks first, then sorted nearest first: drawn in that order the near blades are in the
  // depth buffer before the far ones behind them are shaded, which is most of the field's cost.
  const centres: { d: number; x: number; z: number }[] = [];
  for (let tries = 0; centres.length < tufts && tries < tufts * 4; tries++) {
    // Distance from the viewer with density falling as d^-thinning along it (and so faster by area).
    const d = Math.pow(nearQ + rand() * (farQ - nearQ), 1 / q);
    const az = head + (rand() * 2 - 1) * fan;
    const x = p.viewer[0] + Math.sin(az) * d;
    const z = p.viewer[1] - Math.cos(az) * d;
    if (ground.surface(x, z) > ground.height(x, z) + 0.05 || slopeAt(x, z) > p.maxSlope) continue;
    centres.push({ d, x, z });
  }
  centres.sort((a, b) => a.d - b.d);
  // Where the field has dried to straw: broad patches with ragged edges, fixed for the world.
  const patches = new Noise2(p.seed * 31 + 7);
  let made = 0;
  for (const { d, x: cx, z: cz } of centres) {
    if (made >= blades) break;
    // Far tussocks are drawn broader (they stay a pixel or two wide) and a little taller; the
    // field's near and far edges are grown short, so it has no hard line.
    const lod = d / Math.max(1, p.near);
    const edge = Math.min(1, (d - p.near) / 5 + 0.35) * Math.min(1, ((p.far - d) / p.far) * 5);
    const radius = p.tuftRadius * Math.pow(lod, 0.9);
    const size = 0.75 + rand() * 0.5;
    const patch = patches.get(cx * 0.013, cz * 0.013) * 0.65 + patches.get(cx * 0.05 + 31.7, cz * 0.05 + 17.3) * 0.35;
    for (let k = 0; k < p.tuft && made < blades; k++) {
      const r = Math.sqrt(rand()) * radius;
      const a = rand() * Math.PI * 2;
      const x = cx + Math.cos(a) * r;
      const zz = cz + Math.sin(a) * r;
      const inner = 1 - r / Math.max(1e-3, radius);
      const tall = p.height[0] + (p.height[1] - p.height[0]) * Math.pow(rand(), 1.5) * (0.55 + inner * 0.45);
      const h = tall * size * Math.min(1.5, Math.pow(lod, 0.22)) * edge;
      const w = p.width * Math.pow(lod, 0.82) * (0.7 + rand() * 0.6);
      // A blade leans out of its tussock; its width lies across the lean.
      const lean = 0.1 + (1 - inner) * 0.3 + rand() * 0.14;
      const plume = rand() < p.plumes && tall > (p.height[0] + p.height[1]) * 0.5 ? 1 : 0;
      const tone = rand();
      const edge0 = Math.min(1, Math.max(0, (patch + (tone - 0.5) * 0.5 + (p.dryness - 0.5) * 1.1 + 0.25) / 0.5));
      const dry = edge0 * edge0 * (3 - 2 * edge0);
      A.set([x, ground.height(x, zz) - 0.04, zz, a + Math.PI / 2 + (rand() - 0.5) * 0.9], made * 4);
      B.set([h, w, Math.round(dry * DRY_STEPS) + tone * 0.98, plume + Math.min(0.98, lean)], made * 4);
      made++;
    }
  }
  return { A, B, count: made };
}

/**
 * Tall grass on the terrain: tussocks of single blades, each one bent as an arc by its own lean
 * and by the wind. The wind is a field of gusts that travels over the ground, so the grass moves
 * in waves you can follow across the hills, and a blade laid over shows its pale side. Blades are
 * dark at the root and light at the tip, lit by the sun where it falls on them and glowing where
 * it is seen through them; some carry a seed plume. The planting follows the viewer: fine and
 * dense near, sparser and broader far away, in a fan in front of them (nothing is grown behind).
 * A line clear's front lays the grass over as it passes, and the player's kick lifts the wind.
 *
 * One draw call; two packed per-instance attributes; lit per vertex and planted nearest first, so
 * the field costs little to fill. Put it after the terrain it grows on.
 */
export const grassComponent: ComponentFactory<Params> = {
  type: 'grass',
  version: 1,
  description: 'Wind-blown tall grass on the terrain: tussocks of blades in travelling gusts, lit through by a low sun.',
  schema,
  create(ctx, p) {
    const blades = Math.max(200, scaledCount(p.count, ctx.quality.detail, 1));
    const { A, B, count: made } = plantGrass(p, ctx.ground, blades);

    const geometry = bladeGeometry();
    const u = {
      presence: floatUniform(1),
      wind: floatUniform(p.wind.strength),
      sheen: floatUniform(p.sheen),
      /** Overall light on the field (bindable: dims it under a darkening sky). */
      light: floatUniform(1),
    };
    const iA = instancedBufferAttribute<'vec4'>(new InstancedBufferAttribute(A, 4), 'vec4');
    const iB = instancedBufferAttribute<'vec4'>(new InstancedBufferAttribute(B, 4), 'vec4');
    const b = attribute<'vec2'>('blade', 'vec2');
    const side = b.x;
    const t = b.y;
    const root = iA.xyz;
    const yaw = iA.w;
    const h = iB.x;
    const w = iB.y;
    const tone = fract(iB.z).div(0.98);
    const dry = floor(iB.z).div(DRY_STEPS);
    const lean = fract(iB.w);
    const plume = floor(iB.w);
    const calm = ctx.quality.reducedMotion ? 0.3 : 1;
    const time = ctx.uniforms.time.mul(calm);

    // Wind: gusts of two sizes travelling downwind, and each blade's own quick flutter.
    const wa = (p.wind.direction * Math.PI) / 180;
    const wd = vec2(Math.cos(wa), Math.sin(wa));
    const travel = wd.mul(time.mul(p.wind.speed));
    const g1 = mx_noise_float(vec3(root.xz.sub(travel).div(p.wind.gust), time.mul(0.07)));
    const g2 = mx_noise_float(vec3(root.xz.sub(travel.mul(1.6)).div(p.wind.gust * 0.37).add(17.3), time.mul(0.13)));
    const gust = smoothstep(-0.45, 0.6, g1.mul(0.72).add(g2.mul(0.28)));
    const phase = fract(sin(dot(root.xz, vec2(12.9898, 78.233))).mul(43758.5453));
    const flutter = sin(time.mul(phase.mul(2.4).add(3.1)).add(phase.mul(40)))
      .mul(p.wind.flutter)
      .mul(gust.add(0.3));
    const kick = float(1).add(environmentUniforms.play.mul(p.play));
    const blow = u.wind.mul(gust.mul(0.85).add(0.15)).mul(kick).add(flutter);
    // A clear's front lays the grass over, away from the board, as it passes.
    const away = normalize(root.xz.sub(ctx.uniforms.waveOrigin.xz).add(vec2(0.001, 0)));
    const push = p.clearWave.push > 0 ? clearFrontMotion(root).mul(p.clearWave.push * calm) : float(0);

    const across = vec2(cos(yaw), sin(yaw));
    const out = vec2(across.y.negate(), across.x);
    const bendVec = out.mul(lean).add(wd.mul(blow)).add(away.mul(push));
    const bent = min(length(bendVec), 1.15);
    const bendDir = bendVec.div(max(length(bendVec), 1e-4));
    // The blade is an arc of constant length: it bends through `angle` from root to tip.
    const angle = max(bent.mul(1.2), 0.02);
    const reach = h.div(angle);
    const outward = reach.mul(float(1).sub(cos(angle.mul(t))));
    const up = reach.mul(sin(angle.mul(t)));
    // Its width turns most of the way towards the viewer, so no blade is ever seen edge-on.
    const toCam = normalize(cameraPosition.xz.sub(root.xz).add(vec2(0.001, 0)));
    const camSide = vec2(toCam.y.negate(), toCam.x);
    const widthAxis = normalize(mix(across, camSide.mul(sign(dot(across, camSide)).add(0.001)), 0.62));
    const rest = float(1).sub(t).max(0);
    // A ribbon that keeps its width most of the way and comes to a point.
    const taper = float(1).sub(t.mul(t).mul(t)).max(0);
    // (squared by multiplying: a power of a negative base is not a number on a GPU)
    const off = t.sub(0.78).div(0.15);
    const head2 = exp(off.mul(off).negate()).mul(rest.pow(0.25));
    // Never much thinner than a pixel, however far away (a thinner blade only flickers): about
    // 0.0012 world units per unit of distance is a pixel and a half at 900 lines and a 42 degree lens.
    const wide = max(w, length(cameraPosition.sub(root)).mul(p.minWidth));
    const half = wide.mul(0.5).mul(taper.mul(float(1).sub(plume.mul(0.35))).add(plume.mul(head2).mul(1.7)));
    const sideways = widthAxis.mul(side.mul(half));
    const local = vec3(root.x.add(bendDir.x.mul(outward)).add(sideways.x), root.y.add(up), root.z.add(bendDir.y.mul(outward)).add(sideways.y));

    // Everything below is worked out once per vertex and handed to the fragment stage as two
    // colours: a blade is a few pixels wide, so there is nothing to gain from shading its pixels
    // one by one, and a great deal to lose (the field is most of this world's frame).
    // How far over the wind has this blade (0..1), for the pale side it turns up.
    const over = clamp(gust.mul(min(u.wind.mul(kick).mul(2.4), 1.3)).add(push.mul(1.2)), 0, 1.4);
    // Laid towards the sun a blade turns its lit face away; laid away from it, towards it.
    const sunV = new Vector3(...p.sun.direction).normalize();
    const sunFlat = Math.hypot(sunV.x, sunV.z) || 1;
    const tilt = dot(bendDir, vec2(sunV.x / sunFlat, sunV.z / sunFlat)).mul(bent);

    // Colour: dark at the root, the blade's own green or straw above it, pale at the tip.
    const c = p.colors;
    const body = mix(colorUniform(c.blade), colorUniform(c.dry), dry);
    let albedo: Node<'vec3'> = mix(colorUniform(c.root), body, smoothstep(0, 0.42, t));
    albedo = mix(albedo, colorUniform(c.tip), smoothstep(0.5, 1, t).mul(dry.mul(0.45).add(0.3)));
    albedo = mix(albedo, colorUniform(c.plume), plume.mul(smoothstep(0.55, 0.74, t)).mul(0.9));
    albedo = albedo.mul(tone.mul(0.36).add(0.82));
    // Light: little reaches the roots; the sun on the blade's face; the sun through the blade.
    const sunDir = vec3(sunV.x, sunV.y, sunV.z);
    const sunColor = colorUniform(p.sun.color);
    const view = normalize(cameraPosition.sub(local));
    const against = clamp(dot(view, sunDir).negate(), 0, 1);
    const depth = smoothstep(0, 0.5, t).mul(0.42).add(0.58);
    const facing = clamp(float(0.55).sub(tilt.mul(0.5)), 0.15, 1);
    const through = against
      .pow(2.4)
      .mul(smoothstep(0.08, 0.85, t))
      .mul(p.sun.through);
    // Cloud shadows: broad soft patches of shade drifting downwind over the whole field.
    const drift = wd.mul(ctx.uniforms.time.mul(calm * p.shade.speed));
    const cloud = mx_noise_float(vec3(root.xz.sub(drift).div(p.shade.size), 3.7));
    const sunlit = float(1).sub(smoothstep(-0.1, 0.45, cloud).mul(p.shade.strength));
    const lit = colorUniform(p.ambient)
      .mul(0.9)
      .add(sunColor.mul(facing.mul(p.sun.strength)).mul(sunlit))
      .mul(depth);
    // (towards the pale tip colour where the grass has dried: light through a blade is straw and
    // cream there, and stays green where it is green)
    const glow = mix(albedo, colorUniform(c.tip), dry.mul(0.4).add(0.2))
      .mul(sunColor)
      .mul(through)
      .mul(sunlit);
    // The pale side a gust turns up: where the wind has the grass well over it shows as a lighter
    // band, which is how the eye follows a gust across a field.
    const turned = smoothstep(0.2, 1, t)
      .mul(smoothstep(0.3, 0.95, over))
      .mul(u.sheen);
    const pale = mix(colorUniform(c.tip), vec3(1, 1, 1), 0.35);
    const sky = colorUniform(p.ambient);
    let shaded: Node<'vec3'> = albedo
      .mul(lit)
      .add(glow)
      .add(pale.mul(sunColor.mul(sunlit).mul(against.mul(0.45).add(0.35)).add(sky.mul(0.3))).mul(turned));
    let waveGlow: Node<'vec3'> = vec3(0, 0, 0);
    if (p.clearWave.sheen > 0) {
      waveGlow = colorUniform(p.clearWave.color ?? c.tip).mul(clearFront(root).mul(smoothstep(0.2, 1, t)).mul(p.clearWave.sheen * 0.5));
      shaded = shaded.add(waveGlow);
    }
    const color = varying(shaded.mul(u.light));
    const bloom = varying(glow.mul(p.bloom).add(waveGlow.mul(0.15)).mul(u.presence));
    // Stage crossfades reveal the field outward from the viewer with the ground it grows on (the
    // same ragged front as `revealMask`, taken at the blade's root).
    const shown = varying(
      step(
        length(root.sub(cameraPosition))
          .div(1400)
          .add(mx_noise_float(root.mul(0.045)).mul(0.08))
          .add(0.02),
        smoothstep(0, 1, u.presence).mul(1.12),
      ),
    );

    const material = new MeshBasicNodeMaterial();
    material.positionNode = local;
    material.colorNode = vec4(color, 1);
    material.side = DoubleSide;
    material.mrtNode = mrt({ emissive: vec4(bloom, 1) });
    if (p.haze) {
      // The same haze as the terrain's, so the field and the ground under it fade together.
      const far = positionView.z.negate().mul(p.haze.density);
      material.fog = false;
      material.outputNode = vec4(mix(output.rgb, uniform(new Color(p.haze.color)), far.mul(far).negate().exp().oneMinus()), output.a);
    } else material.fog = true;
    material.opacityNode = shown;
    material.alphaTest = 0.5;

    const mesh = new Mesh(geometry, material);
    mesh.count = made;
    mesh.frustumCulled = false;
    mesh.renderOrder = -7;
    return {
      object: mesh,
      reactive: { wind: u.wind, sheen: u.sheen, light: u.light },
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
