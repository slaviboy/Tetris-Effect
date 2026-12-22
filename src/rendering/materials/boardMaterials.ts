import { Color, DoubleSide, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Vector3, type InstancedBufferAttribute, type Node } from 'three/webgpu';
import {
  abs,
  clamp,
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
  mod,
  mrt,
  normalView,
  positionGeometry,
  positionViewDirection,
  smoothstep,
  step,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { frameUniforms, noBloom, type ColorUniform, type FloatUniform } from '../shaders/uniforms';

/** Half size of the ghost's unit box. */
const GHOST_HALF = 0.5;

/**
 * Depth-only pre-pass for the ghost, so the translucent ghost colours only its front-most surface;
 * otherwise the inner side faces of neighbouring cells add up into notches and seams.
 */
export function createGhostDepthMaterial(): MeshBasicNodeMaterial {
  const material = new MeshBasicNodeMaterial();
  material.colorWrite = false;
  material.depthWrite = true;
  // In the transparent pass (render order 1000), after the semi-transparent back plate: an
  // opaque-pass pre-pass would depth-reject the plate behind the ghost and show the world through.
  material.transparent = true;
  noBloom(material);
  return material;
}

/**
 * Ghost piece: nothing but a line around the piece's outer silhouette, where it will land. Each
 * cell works out the silhouette inside itself from its neighbours (per-cell mask: bits left, right,
 * down, up): its own square, carried on through the sides that have a neighbour, with the free
 * corners rounded; the line is the band just inside that border. Drawn on the front of a unit box
 * (not the block geometry), slightly enlarged so the cells' lines join. Ghost visibility sets how
 * strongly the line shows.
 */
export function createGhostMaterial(mask: InstancedBufferAttribute): { material: MeshBasicNodeMaterial; color: ColorUniform; opacity: FloatUniform } {
  const color = uniform(new Vector3(1, 1, 1));
  const opacity = uniform(0.5);
  const p = positionGeometry;
  const m = (instancedBufferAttribute(mask, 'vec4') as unknown as Node<'vec4'>).x;
  const bit = (i: number) => mod(floor(m.div(2 ** i)), 2);
  const lo = vec2(mix(float(-GHOST_HALF), float(-GHOST_HALF - 1), bit(0)), mix(float(-GHOST_HALF), float(-GHOST_HALF - 1), bit(2)));
  const hi = vec2(mix(float(GHOST_HALF), float(GHOST_HALF + 1), bit(1)), mix(float(GHOST_HALF), float(GHOST_HALF + 1), bit(3)));
  const radius = 0.17;
  const q = abs(p.xy.sub(lo.add(hi).mul(0.5))).sub(hi.sub(lo).mul(0.5).sub(radius));
  // Signed distance to the rounded silhouette: negative inside it.
  const sd = length(max(q, 0)).add(min(max(q.x, q.y), 0)).sub(radius);
  const width = 0.075;
  const line = smoothstep(-width - 0.014, -width + 0.004, sd).mul(smoothstep(0.004, -0.012, sd));
  // A faint glow inside the line, so it reads as light and not as a drawn frame.
  const glow = smoothstep(-0.36, -width, sd).mul(smoothstep(0.004, -0.012, sd)).mul(0.1);
  // Only the face towards the camera: the box's sides would double the line in perspective.
  const front = step(GHOST_HALF - 0.004, p.z);
  const alpha = clamp(line.mul(opacity.mul(0.7).add(0.62)).add(glow.mul(opacity.mul(1.4))), 0, 1).mul(front);
  const material = new MeshBasicNodeMaterial();
  material.colorNode = vec4(mix(color, vec3(1, 1, 1), 0.82).mul(1.25), alpha as unknown as Node<'float'>);
  material.transparent = true;
  material.depthWrite = false;
  noBloom(material);
  return { material, color, opacity };
}

export interface PlateUniforms {
  readonly tint: ColorUniform;
  readonly accent: ColorUniform;
  readonly grid: FloatUniform;
  readonly opacity: FloatUniform;
}

/** Back plate of the well: dark glass with a fine grid, danger tint and beat shimmer along the floor. */
export function createPlateMaterial(): { material: MeshBasicNodeMaterial; u: PlateUniforms } {
  const u: PlateUniforms = {
    tint: uniform(new Vector3(0.006, 0.006, 0.018)),
    accent: uniform(new Vector3(0.45, 0.55, 1)),
    grid: uniform(1),
    // Semi-transparent: the world shows through the playfield, dimmed (the stack still reads).
    opacity: uniform(0.6),
  };
  const st = uv().mul(vec2(10, 20));
  const cell = fract(st);
  const lineW = 0.035;
  const gx = smoothstep(lineW, 0, min(cell.x, cell.x.oneMinus()));
  const gy = smoothstep(lineW, 0, min(cell.y, cell.y.oneMinus()));
  const gridLine = max(gx, gy).mul(u.grid);
  const vy = uv().y;
  const floorGlow = exp(vy.mul(-9)).mul(0.35);
  const danger = frameUniforms.danger.mul(smoothstep(0.55, 1, vy)).mul(0.5);
  const accent = u.accent;
  const base = u.tint.add(accent.mul(gridLine.mul(0.035))).add(accent.mul(floorGlow.mul(0.06))).add(vec3(0.9, 0.15, 0.25).mul(danger));
  const material = new MeshBasicNodeMaterial();
  material.colorNode = vec4(base, u.opacity);
  material.transparent = true;
  material.depthWrite = true;
  noBloom(material);
  return { material, u };
}

/** Frame rails: dark satin metal with an emissive inner light line in the stage accent colour. */
export function createFrameMaterial(): { material: MeshStandardNodeMaterial; accent: ColorUniform; glow: FloatUniform } {
  const accent = uniform(new Vector3(0.45, 0.55, 1));
  const glow = uniform(1);
  const material = new MeshStandardNodeMaterial();
  material.color = new Color(0.012, 0.012, 0.02);
  material.roughness = 0.32;
  material.metalness = 0.85;
  material.envMapIntensity = 0.25;
  const ndv = clamp(dot(normalView, positionViewDirection), 0, 1);
  const pulse = float(0.55);
  const danger = mix(accent, vec3(1, 0.25, 0.35), frameUniforms.danger.mul(0.85));
  material.emissiveNode = danger.mul(ndv.pow(6).mul(0.32).add(0.035)).mul(pulse).mul(glow);
  return { material, accent, glow };
}

/**
 * The well drawn in light: one thin luminous line in the stage accent (the same accent and glow
 * the rails use, so the level tint, the level-up surge and the danger tint carry over). For worlds
 * whose blocks are light themselves; a heavy frame around them reads as furniture.
 */
export function createFrameLineMaterial(accent: ColorUniform, glow: FloatUniform): MeshBasicNodeMaterial {
  const tint = mix(accent, vec3(1, 0.25, 0.35), frameUniforms.danger.mul(0.85));
  // Lifted a little towards white so a deep accent still reads as a line of light.
  const color = mix(tint, vec3(1, 1, 1), 0.22).mul(glow.mul(0.3).add(0.62));
  const material = new MeshBasicNodeMaterial();
  material.colorNode = vec4(color, 1);
  material.mrtNode = mrt({ emissive: vec4(color.mul(0.45), 1) });
  material.fog = false;
  return material;
}

/** Soft dark ellipse behind the well that keeps the playfield readable over busy worlds. */
export function createDimMaterial(): { material: MeshBasicNodeMaterial; strength: FloatUniform } {
  const strength = uniform(0.25);
  const d = length(uv().sub(0.5).mul(vec2(1.6, 1)));
  const alpha = smoothstep(0.5, 0.12, d).mul(strength);
  const material = new MeshBasicNodeMaterial();
  material.colorNode = vec4(vec3(0.02, 0.015, 0.05), alpha);
  material.transparent = true;
  material.depthWrite = false;
  material.side = DoubleSide;
  noBloom(material);
  return { material, strength };
}
