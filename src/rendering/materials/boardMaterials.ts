import { Color, DoubleSide, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Vector2, Vector3, type InstancedBufferAttribute, type Node, type UniformNode } from 'three/webgpu';
import {
  abs,
  attribute,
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
  positionLocal,
  positionViewDirection,
  sin,
  smoothstep,
  step,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { COLUMN, HEX_SIDE, type GridKind, type LatticeKind } from '../../game/grid/lattice';
import { INSIDE } from '../board/lineGeometry';
import { frameUniforms, noBloom, type ColorUniform, type FloatUniform } from '../shaders/uniforms';

/** Half size of the ghost's unit box. */
const GHOST_HALF = 0.5;
/** Thickness of the ghost's line in a cell, and how much larger than its cell the box is drawn, so that the lines of neighbours join. */
const GHOST_LINE = 0.075;
export const GHOST_SCALE = 1.06;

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
 * strongly the line shows; the second number of a cell's attribute dims it (the piece that is not
 * steered, where two fall at once).
 */
export function createGhostMaterial(mask: InstancedBufferAttribute): { material: MeshBasicNodeMaterial; color: ColorUniform; opacity: FloatUniform } {
  const color = uniform(new Vector3(1, 1, 1));
  const opacity = uniform(0.5);
  const p = positionGeometry;
  const cell = instancedBufferAttribute(mask, 'vec4') as unknown as Node<'vec4'>;
  const bit = (i: number) => mod(floor(cell.x.add(0.5).div(2 ** i)), 2);
  const lo = vec2(mix(float(-GHOST_HALF), float(-GHOST_HALF - 1), bit(0)), mix(float(-GHOST_HALF), float(-GHOST_HALF - 1), bit(2)));
  const hi = vec2(mix(float(GHOST_HALF), float(GHOST_HALF + 1), bit(1)), mix(float(GHOST_HALF), float(GHOST_HALF + 1), bit(3)));
  const radius = 0.17;
  const q = abs(p.xy.sub(lo.add(hi).mul(0.5))).sub(hi.sub(lo).mul(0.5).sub(radius));
  // Signed distance to the rounded silhouette: negative inside it.
  const sd = length(max(q, 0)).add(min(max(q.x, q.y), 0)).sub(radius);
  const width = GHOST_LINE;
  const line = smoothstep(-width - 0.014, -width + 0.004, sd).mul(smoothstep(0.004, -0.012, sd));
  // A faint glow inside the line, so it reads as light and not as a drawn frame.
  const glow = smoothstep(-0.36, -width, sd).mul(smoothstep(0.004, -0.012, sd)).mul(0.1);
  // Only the face towards the camera: the box's sides would double the line in perspective.
  const front = step(GHOST_HALF - 0.004, p.z);
  const alpha = clamp(line.mul(opacity.mul(0.7).add(0.62)).add(glow.mul(opacity.mul(1.4))), 0, 1).mul(front).mul(cell.y);
  const material = new MeshBasicNodeMaterial();
  material.colorNode = vec4(mix(color, vec3(1, 1, 1), 0.82).mul(1.25), alpha as unknown as Node<'float'>);
  material.transparent = true;
  material.depthWrite = false;
  noBloom(material);
  return { material, color, opacity };
}

/** How far outside the edge of its cells the outer border of a ghost's line runs. */
export const GHOST_OUT = (GHOST_SCALE - 1) / 2;
/** How far inwards the glow of a band reaches: not as far as in a square, so that it does not meet itself in a narrow corner. */
const BAND_GLOW = 0.24;
export const GHOST_IN = BAND_GLOW * GHOST_SCALE - GHOST_OUT;

/** How much light a ghost is filled with where its piece fits the ground. */
const GHOST_FILL = 0.19;

/**
 * The same line around a piece of hexagons or triangles: a band that follows its outline (`Band`),
 * with the same thickness, softness and light as around squares. What is filled glows softly in the
 * colour of the piece.
 */
export function createGhostBandMaterial(color: ColorUniform, opacity: FloatUniform): MeshBasicNodeMaterial {
  const across = attribute<'vec2'>('across', 'vec2');
  // As if the cells were drawn enlarged, like the boxes of the squares.
  const sd = across.x.sub(GHOST_OUT).div(GHOST_SCALE);
  const line = smoothstep(-GHOST_LINE - 0.014, -GHOST_LINE + 0.004, sd).mul(smoothstep(0.004, -0.012, sd));
  const glow = smoothstep(-BAND_GLOW, -GHOST_LINE, sd).mul(smoothstep(0.004, -0.012, sd)).mul(0.1);
  const filled = step(across.x, INSIDE / 2);
  const fill = filled.mul(opacity.mul(0.7).add(0.65)).mul(GHOST_FILL);
  const alpha = clamp(line.mul(opacity.mul(0.7).add(0.62)).add(glow.mul(opacity.mul(1.4))).add(fill), 0, 1).mul(across.y);
  const material = new MeshBasicNodeMaterial();
  const white = mix(float(0.82), float(0.06), filled);
  material.colorNode = vec4(mix(color, vec3(1, 1, 1), white).mul(1.25), alpha as unknown as Node<'float'>);
  material.transparent = true;
  material.depthWrite = false;
  // In a well that has turned over it is seen from behind.
  material.side = DoubleSide;
  noBloom(material);
  return material;
}

export interface PlateUniforms {
  readonly tint: ColorUniform;
  readonly accent: ColorUniform;
  readonly grid: FloatUniform;
  readonly opacity: FloatUniform;
  /** Columns and rows of the grid; for a lattice the size of the box around it, in cells that are one high. */
  readonly cells: UniformNode<'vec2', Vector2>;
  /** Time stands still: rime creeps in from the walls (0..1). */
  readonly frost: FloatUniform;
  /** Which way a well of triangles lies (`src/game/grid/lattice.ts`), or how far it is from one way to the other. */
  readonly fold: FloatUniform;
}

/** Half the thickness of a line of the plate's grid, where it has run out. */
const GRID_LINE = 0.035;

export function plateUniforms(): PlateUniforms {
  return {
    tint: uniform(new Vector3(0.006, 0.006, 0.018)),
    accent: uniform(new Vector3(0.45, 0.55, 1)),
    grid: uniform(1),
    // Semi-transparent: the world shows through the playfield, dimmed (the stack still reads).
    opacity: uniform(0.6),
    cells: uniform(new Vector2(10, 20)),
    frost: uniform(0),
    fold: uniform(0),
  };
}

/** How far a point of the plate is from the nearest edge of a cell of a lattice, in cells. `st` counts from the lower left of the box around the well. */
function latticeEdge(grid: LatticeKind, st: Node<'vec2'>, fold: FloatUniform): Node<'float'> {
  if (grid === 'hexagon') {
    // Hexagons stand in two sets, every other column half a cell higher: the nearer middle is that of this one.
    const from = (x: number, y: number): Node<'vec2'> => mod(st.sub(vec2(x, y)).add(vec2(COLUMN, 0.5)), vec2(COLUMN * 2, 1)).sub(vec2(COLUMN, 0.5)) as unknown as Node<'vec2'>;
    const [a, b] = [from(HEX_SIDE, 0.5), from(HEX_SIDE + COLUMN, 1)];
    const at = abs(mix(b, a, step(dot(a, a), dot(b, b))));
    return float(0.5).sub(max(at.y, at.x.mul(COLUMN).add(at.y.mul(0.5)))) as unknown as Node<'float'>;
  }
  // Upright lines between the columns, and in every column two sets that lean: the other way in the next one, and flat
  // halfway from one fold to the other.
  const line = (v: Node<'float'>): Node<'float'> => abs(fract(v.add(0.5)).sub(0.5)).mul(COLUMN) as unknown as Node<'float'>;
  const column = st.x.div(COLUMN);
  const way = mod(floor(column), 2).mul(-2).add(1).mul(fold.mul(-2).add(1));
  const lean = fract(column).sub(0.5).mul(way).sub(0.5).mul(0.5);
  return min(line(column as unknown as Node<'float'>), min(line(st.y.add(lean) as unknown as Node<'float'>), line(st.y.sub(lean) as unknown as Node<'float'>))) as unknown as Node<'float'>;
}

/** Back plate of the well: dark glass with a fine grid, danger tint and beat shimmer along the floor. */
export function createPlateMaterial(u: PlateUniforms = plateUniforms(), grid: GridKind = 'square'): { material: MeshBasicNodeMaterial; u: PlateUniforms } {
  const st = uv().mul(u.cells);
  const cell = fract(st);
  const lineW = GRID_LINE;
  const gx = smoothstep(lineW, 0, min(cell.x, cell.x.oneMinus()));
  const gy = smoothstep(lineW, 0, min(cell.y, cell.y.oneMinus()));
  const edges = grid === 'square' ? max(gx, gy) : smoothstep(lineW, 0, latticeEdge(grid, st as unknown as Node<'vec2'>, u.fold));
  const gridLine = edges.mul(u.grid);
  const vy = uv().y;
  const floorGlow = exp(vy.mul(-9)).mul(0.35);
  const danger = frameUniforms.danger.mul(smoothstep(0.55, 1, vy)).mul(0.5);
  const accent = u.accent;
  // Rime: fine needles that grow from the walls towards the middle, thickest along the grid.
  const inside = min(min(st.x, u.cells.x.sub(st.x)), min(st.y, u.cells.y.sub(st.y)));
  const needles = sin(st.x.mul(5.3).add(sin(st.y.mul(3.1)).mul(2.2))).mul(sin(st.y.mul(4.7).add(sin(st.x.mul(2.9)).mul(2.6)))).mul(0.5).add(0.5);
  const rime = smoothstep(u.frost.mul(5.5).add(0.01), 0, inside.add(needles.mul(1.6))).mul(u.frost);
  const base = u.tint
    .add(accent.mul(gridLine.mul(0.035)))
    .add(accent.mul(floorGlow.mul(0.06)))
    .add(vec3(0.9, 0.15, 0.25).mul(danger))
    .add(vec3(0.16, 0.42, 0.62).mul(rime.mul(needles.mul(0.55).add(gridLine.mul(0.9)).add(0.12))));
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

export interface DarknessUniforms {
  /** How dark it is, 0..1. */
  readonly amount: FloatUniform;
  /** How far the light around a piece reaches, in cells. */
  readonly radius: FloatUniform;
  /** The middle of the falling pieces in the well's space; the second one far away when there is none. */
  readonly piece: UniformNode<'vec2', Vector2>;
  readonly other: UniformNode<'vec2', Vector2>;
  /** The whole well shows itself (a clear): 0..1. */
  readonly reveal: FloatUniform;
  /** The top of the well (half its rows). */
  readonly top: FloatUniform;
}

/**
 * Night in the well: a sheet in front of the blocks with a hole of light around the falling piece.
 * Where a piece lands, the light of the landing opens it for a moment as well.
 */
export function createDarknessMaterial(): { material: MeshBasicNodeMaterial; u: DarknessUniforms } {
  const u: DarknessUniforms = { amount: uniform(0), radius: uniform(3.8), piece: uniform(new Vector2(0, 0)), other: uniform(new Vector2(0, 999)), reveal: uniform(0), top: uniform(10) };
  const at = positionLocal.xy;
  const lamp = (c: Node<'vec2'>): Node<'float'> => smoothstep(u.radius, u.radius.mul(0.45), length(at.sub(c))) as unknown as Node<'float'>;
  const flash = (l: Node<'vec4'>): Node<'float'> => {
    const d = length(at.sub(l.xy));
    const age = frameUniforms.time.sub(l.z).sub(d.mul(0.03));
    return exp(d.mul(d).mul(-1 / 9)).mul(smoothstep(0, 0.1, age)).mul(exp(max(age, 0).mul(-2.2))).mul(l.w).mul(0.85) as unknown as Node<'float'>;
  };
  const glow = flash(frameUniforms.landing0).add(flash(frameUniforms.landing1)).add(flash(frameUniforms.landing2));
  const light = clamp(max(max(lamp(u.piece), lamp(u.other)), max(glow, u.reveal)), 0, 1);
  // Above the well it runs out: there is nothing to hide.
  const alpha = u.amount.mul(light.oneMinus()).mul(smoothstep(u.top.add(0.9), u.top.sub(0.1), at.y));
  const material = new MeshBasicNodeMaterial();
  material.colorNode = vec4(vec3(0.0035, 0.0035, 0.009), alpha);
  // What it hides must not shine through as bloom.
  material.mrtNode = mrt({ emissive: vec4(0, 0, 0, alpha) });
  material.transparent = true;
  material.depthWrite = false;
  material.fog = false;
  return { material, u };
}

/**
 * A place to clear (Target Hunt): four corners of light around a cell, breathing, with a faint fill.
 * It stands in front of the blocks, so it is still seen when a block lies there. The attribute holds
 * [when it appeared, when it was hit (or -1), -, -].
 */
export function createTargetMaterial(state: InstancedBufferAttribute): MeshBasicNodeMaterial {
  const cell = instancedBufferAttribute(state, 'vec4') as unknown as Node<'vec4'>;
  const t = frameUniforms.time;
  const age = max(t.sub(cell.x), 0);
  const came = clamp(age.div(0.35), 0, 1);
  const wasHit = step(0, cell.y);
  const gone = clamp(t.sub(cell.y).div(0.3), 0, 1).mul(wasHit);
  const breath = sin(t.mul(4).add(cell.x.mul(3))).mul(0.5).add(0.5);
  const p = positionGeometry.xy;
  // The corners close in on the cell as the target appears, and spring apart when it is hit.
  const half = float(0.47).add(came.oneMinus().pow(2).mul(0.5)).add(gone.mul(0.35)).add(breath.mul(0.025));
  const q = abs(p);
  const edge = abs(max(q.x, q.y).sub(half));
  const corner = step(half.mul(0.42), min(q.x, q.y));
  const line = smoothstep(0.075, 0.035, edge).mul(corner);
  const fill = step(max(q.x, q.y), half).mul(breath.mul(0.1).add(0.14));
  const alpha = clamp(line.add(fill), 0, 1).mul(came).mul(gone.oneMinus());
  const color = vec3(2.6, 1.35, 0.3);
  const material = new MeshBasicNodeMaterial();
  material.colorNode = vec4(color, alpha as unknown as Node<'float'>);
  // Next to nothing of it reaches the bloom pass: a cell that is lit, without a haze around it.
  material.mrtNode = mrt({ emissive: vec4(color.mul(0.03), alpha) });
  material.transparent = true;
  material.depthWrite = false;
  material.fog = false;
  return material;
}

/** Rows that wait to push up: a bar of light beside the well, as high as they are. */
export function createWarningMaterial(): { material: MeshBasicNodeMaterial; strength: FloatUniform } {
  const strength = uniform(0);
  const pulse = sin(frameUniforms.time.mul(7)).mul(0.2).mul(frameUniforms.flashLimit).add(0.8);
  const color = vec3(1.9, 0.32, 0.42).mul(strength).mul(pulse);
  const material = new MeshBasicNodeMaterial();
  material.colorNode = vec4(color, 1);
  material.mrtNode = mrt({ emissive: vec4(color.mul(0.3), 1) });
  material.fog = false;
  return { material, strength };
}
