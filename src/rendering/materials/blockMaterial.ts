import { MeshPhysicalNodeMaterial, Vector2, Vector3, Vector4, type InstancedInterleavedBuffer, type Node, type UniformNode } from 'three/webgpu';
import {
  abs,
  clamp,
  cos,
  cross,
  dot,
  exp,
  float,
  floor,
  fract,
  instancedBufferAttribute,
  length,
  materialClearcoatRoughness,
  materialRoughness,
  max,
  mrt,
  min,
  mix,
  mod,
  normalGeometry,
  normalLocal,
  normalView,
  normalize,
  positionGeometry,
  positionLocal,
  round,
  positionViewDirection,
  sin,
  smoothstep,
  sqrt,
  step,
  transformNormalToView,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { FREE_FALL } from '../../config/timing';
import { CELL_HEIGHT, COLUMN, type GridKind } from '../../game/grid/lattice';
import { frameUniforms, type FloatUniform } from '../shaders/uniforms';
import type { BlockMaterialPreset } from './blockPresets';
import { APOTHEM, cubeShape, prismShape } from './blockShape';
import { buildSurface, type BlockSurface } from './blockSurfaces';
import { markInlay } from './blockMarks';

/** Floats per instance in the packed buffer: [r, g, b, glyph] [state, dropRows, dropTime, lockTime]. */
export const BLOCK_STRIDE = 8;

/**
 * Everything about a block that is a small whole number, in one float: which neighbours it has
 * (four bits), what is special about it (four bits), how many columns it came from the side (-8 to
 * 7), and whether it falls freely or comes down with the rows above a clear.
 */
export function packState(ao: number, mark = 0, shift = 0, falls = false): number {
  return ao + mark * 16 + (Math.max(-8, Math.min(7, shift)) + 8) * 256 + (falls ? 4096 : 0);
}

const FALLS_BIT = 12;
/** A hexagon has two neighbours more than there is room for in the first four bits. */
const MORE_NEIGHBOURS = 13;
const TURNED_BIT = 15;

/**
 * The same for the blocks of a lattice: a bit for the neighbour behind each of its up to six sides
 * (in the order of `besideOf`), and whether it is turned half round (a triangle that points to the left).
 * They never come from the side; `turns` says that a triangle turns round on its way.
 */
export function packShape(beside: number, turned: boolean, mark = 0, falls = false, turns = false): number {
  return packState(beside & 15, mark, turns ? 1 : 0, falls) + (beside >> 4) * 2 ** MORE_NEIGHBOURS + (turned ? 2 ** TURNED_BIT : 0);
}

const HALF = 0.47;
/** How round the edges of a prism are (`prism.ts`). */
const EDGE_RADIUS = 0.113;
/** Fraction of block glow that reaches the bloom pass. */
const BLOOM_SHARE = 0.35;

/**
 * The light of a landing: it reaches about `reach` cells from where the piece came down, arrives
 * `lag` seconds later per cell of distance, takes `rise` seconds to swell and then drains at
 * `drain` per second. A swell, never a flash: nothing in it changes within one frame.
 */
export const LANDING = { reach: 2.6, lag: 0.03, rise: 0.1, drain: 2.6 } as const;

/** How much of a landing's light a block `distance` cells away holds `age` seconds after it (CPU mirror of the shader). */
export function landingLightAt(distance: number, age: number, strength = 1): number {
  const a = age - distance * LANDING.lag;
  if (a <= 0) return 0;
  const x = Math.min(1, a / LANDING.rise);
  const swell = x * x * (3 - 2 * x) * Math.exp(-a * LANDING.drain);
  return Math.exp(-(distance * distance) / (LANDING.reach * LANDING.reach)) * swell * strength;
}

type F = Node<'float'>;
type V3 = Node<'vec3'>;

/**
 * The stack's tone at a block. A slow field of colour lies across the well: bands that lean, a few
 * cells wide. Where a block stands in it turns its hue a little either way, and every clear moves
 * the field on. The change travels: a front leaves the cleared rows and each block takes the new
 * tone, flaring as the front passes it. A fresh board has no spread at all (one colour); it opens
 * up over the first few clears. `seenY` is where the block is seen (falling rows keep the tone of
 * where they are, not of where they will land). Returns the hue turn in radians and the flare.
 */
function stackToneAt(cellCentre: V3, seenY: F, t: F, hueDrift: F): { hueTurn: F; toneFront: F } {
  const tone = frameUniforms.stackTone;
  const toneAge = max(t.sub(tone.y), 0);
  const toneReach = toneAge.mul(26).sub(abs(seenY.sub(tone.x)).add(abs(cellCentre.x).mul(0.4)));
  const toneBlend = smoothstep(0, 2.5, toneReach).mul(step(0, t.sub(tone.y)));
  const toneFront = exp(toneReach.sub(1.2).div(1.6).pow(2).negate()).mul(exp(toneAge.mul(-2.2))).mul(step(0, t.sub(tone.y))).mul(step(0.001, tone.w));
  const field = (phase: F) =>
    sin(phase.add(cellCentre.x.mul(0.52)).add(seenY.mul(0.4)))
      .mul(0.65)
      .add(sin(phase.mul(1.7).sub(cellCentre.x.mul(0.31)).add(seenY.mul(0.74))).mul(0.35))
      .mul(clamp(phase.div(4.5), 0, 1));
  const hueTurn = mix(field(tone.z as unknown as F), field(tone.w as unknown as F), toneBlend).mul(hueDrift);
  return { hueTurn: hueTurn as unknown as F, toneFront: toneFront as unknown as F };
}

/** From the middle of a triangle to the upright axis in the middle of its column, in the well's unit. */
const TO_AXIS = (COLUMN * CELL_HEIGHT.triangle) / 6;

/**
 * A triangle under a row that went turns round while the floor folds over: about the middle of its column, so that
 * a column goes round as one, and lower in between, as the floor is flatter then. `left` is how much of the way is
 * still to go, `way` where its tip points to (1: right, -1: left).
 */
function halfTurn(way: F, left: F): { place(v: V3): V3; normal(v: V3): V3 } {
  const angle = left.mul(Math.PI);
  const [s, c] = [sin(angle), cos(angle)];
  const axis = vec3(way.mul(TO_AXIS), 0, 0);
  const normal = (v: V3): V3 => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))) as unknown as V3;
  return { normal, place: (v) => normal(v.sub(axis).mul(vec3(1, s.mul(-0.5).add(1), 1)) as unknown as V3).add(axis) as unknown as V3 };
}

/** A colour turned about the grey axis by `turn` radians (its hue moves, its lightness stays). */
function turnHue(rgb: V3, turn: F): V3 {
  const grey = vec3(0.57735, 0.57735, 0.57735);
  return rgb.mul(cos(turn)).add(cross(grey, rgb).mul(sin(turn))).add(grey.mul(dot(grey, rgb).mul(cos(turn).oneMinus()))) as unknown as V3;
}

/**
 * The light of the last landings at a block standing at (x, y) in board space: where a piece comes
 * down its light swells for a moment and spills into the blocks around it, then drains (LANDING).
 * Eased under flash reduction.
 */
function landingSpill(x: F, y: F, t: F): F {
  const one = (l: Node<'vec4'>): F => {
    const d = length(vec2(x.sub(l.x), y.sub(l.y)));
    const age = t.sub(l.z).sub(d.mul(LANDING.lag));
    const swell = smoothstep(0, LANDING.rise, age).mul(exp(max(age, 0).mul(-LANDING.drain)));
    return exp(d.mul(d).mul(-1 / (LANDING.reach * LANDING.reach))).mul(swell).mul(l.w) as unknown as F;
  };
  return one(frameUniforms.landing0).add(one(frameUniforms.landing1)).add(one(frameUniforms.landing2)).mul(frameUniforms.flashLimit.mul(0.4).add(0.6)) as unknown as F;
}

/**
 * How soft blocks give way. A landing presses the stack down where it hits and the push swings back
 * and forth, less and less, further out later; a clear sends the same through whole rows. The floor
 * does not move, the walls hold it in, and a piece in the air leans behind its own moves. For the eye only: the grid
 * knows nothing of it.
 */
function give(at: V3, soft: F, half: Node<'vec2'>, lean: Node<'vec4'>): V3 {
  const t = frameUniforms.time;
  const held = clamp(at.y.add(half.y).mul(0.45), 0, 1);
  const one = (l: Node<'vec4'>): V3 => {
    const dx = at.x.sub(l.x);
    const d = length(vec2(dx, at.y.sub(l.y)));
    const age = max(t.sub(l.z).sub(d.mul(0.022)), 0);
    const w = exp(d.mul(d).mul(-1 / 14)).mul(exp(age.mul(-3.5))).mul(sin(age.mul(17.5))).mul(l.w.mul(0.5).add(0.5));
    return vec3(clamp(dx, -2, 2).mul(w).mul(0.17), w.mul(-0.56).mul(held), 0) as unknown as V3;
  };
  const c = frameUniforms.softClear;
  const away = abs(at.y.sub(c.x));
  const cAge = max(t.sub(c.y).sub(away.mul(0.03)), 0);
  const cWave = exp(away.mul(-0.32)).mul(exp(cAge.mul(-3.4))).mul(sin(cAge.mul(17))).mul(c.z);
  const rows = vec3(at.x.mul(cWave).mul(0.035), cWave.mul(-0.42).mul(held), 0);
  // The piece in the air: the further from its middle, the more it lags.
  const lag = float(0.55).add(at.y.sub(lean.y).mul(0.3));
  const leaning = vec3(lean.z.mul(lag), lean.w.mul(lag), 0);
  const moved = one(frameUniforms.landing0).add(one(frameUniforms.landing1)).add(one(frameUniforms.landing2)).add(rows).mul(soft).mul(frameUniforms.blockMotion).add(leaning) as unknown as V3;
  const wall = half.x.sub(0.03);
  return vec3(clamp(at.x.add(moved.x), wall.negate(), wall).sub(at.x).mul(step(0.001, soft)), moved.y, 0) as unknown as V3;
}

/** An explosion is felt before anything flies: a push runs outwards through the blocks left standing. */
function blastPush(at: V3): V3 {
  const t = frameUniforms.time;
  const one = (b: Node<'vec4'>): V3 => {
    const to = vec2(at.x.sub(b.x), at.y.sub(b.y));
    const d = max(length(to), 0.001);
    const age = t.sub(b.z);
    const front = d.sub(age.mul(26));
    const push = exp(front.mul(front).mul(-0.16)).mul(exp(max(age, 0).mul(-7))).mul(exp(d.mul(-0.16))).mul(step(0, age)).mul(b.w).mul(0.5);
    return vec3(to.div(d).mul(push), 0) as unknown as V3;
  };
  return one(frameUniforms.blast0).add(one(frameUniforms.blast1)).add(one(frameUniforms.blast2)).mul(frameUniforms.blockMotion) as unknown as V3;
}

export interface BlockMaterialHandle {
  readonly material: MeshPhysicalNodeMaterial;
  /** Brightness multiplier for the whole set (active piece lock dimming, pods). */
  readonly intensity: FloatUniform;
  /** Spawn time (s) for the materialize pulse; -1000 disables. */
  readonly spawnTime: FloatUniform;
  readonly glyphs: FloatUniform;
  readonly dropDuration: FloatUniform;
  /** Player's Block glow setting: scales self-illumination. */
  readonly glowScale: FloatUniform;
  /** Surface kind baked into this material (a different surface needs a new material). */
  readonly surface: BlockSurface;
  /** Shape of the blocks, baked in as well: where their edges are, and how their state is packed. */
  readonly grid: GridKind;
  /** Game-over collapse start (frame time, s); -1000 = standing. */
  readonly collapseAt: FloatUniform;
  /** Spin of the collapsing blocks (1 normal, lower with reduced motion). */
  readonly collapseSpin: FloatUniform;
  /**
   * Light the whole set holds whatever its blocks' lock times say: 1 for the falling piece (it is
   * full of light until it locks), part of it for the previews, 0 for the settled stack.
   */
  readonly lit: FloatUniform;
  /** Share of a landing's light this set takes: 1 for the stack and the falling piece, 0 for the previews beside the well. */
  readonly spill: FloatUniform;
  /** Half the columns and half the visible rows: where the walls and the floor of the well are. */
  readonly half: { readonly value: Vector2 };
  /** Blocks are soft: landings, clears and moves run through them as through a jelly (0..1). */
  readonly soft: FloatUniform;
  /** Blocks fade away this many seconds after they landed; 0: they stay. */
  readonly fadeAfter: FloatUniform;
  /** Faded blocks show themselves for a moment from this time on. */
  readonly revealAt: FloatUniform;
  /** How far the set is above its cells, in cells (a piece that hovers and glides). */
  readonly hover: FloatUniform;
  /** A soft piece lags behind its own moves: xy = the middle of the piece, zw = how far. */
  readonly lean: UniformNode<'vec4', Vector4>;
  apply(preset: BlockMaterialPreset): void;
}

/**
 * Bevelled glass/metal block material in TSL (works on WebGPU and WebGL 2).
 * All animation (collapse, lock flash, music glow) is computed on the GPU from per-instance times.
 */
export function createBlockMaterial(buffer: InstancedInterleavedBuffer, preset: BlockMaterialPreset, grid: GridKind = 'square'): BlockMaterialHandle {
  const a0 = instancedBufferAttribute<'vec4'>(buffer, 'vec4', BLOCK_STRIDE, 0);
  const a1 = instancedBufferAttribute<'vec4'>(buffer, 'vec4', BLOCK_STRIDE, 4);
  const u = {
    emissive: uniform(preset.emissive),
    core: uniform(preset.core),
    edgeGlow: uniform(preset.edgeGlow),
    edgeColor: uniform(new Vector3(1, 1, 1)),
    edgeUsePiece: uniform(preset.edgeColor ? 0 : 1),
    rim: uniform(preset.rim),
    noise: uniform(preset.surfaceNoise),
    ao: uniform(preset.ao),
    albedo: uniform(preset.albedo),
    musicGlow: uniform(preset.musicGlow),
    saturation: uniform(preset.saturation),
    wobble: uniform(preset.wobble ?? 0),
    hueDrift: uniform(((preset.hueDrift ?? 0) * Math.PI) / 180),
    landing: uniform(preset.landing ?? 0),
  };
  const intensity = uniform(1);
  const spawnTime = uniform(-1000);
  const glyphs = uniform(0);
  const dropDuration = uniform(0.12);
  const glowScale = uniform(0.6);
  const collapseAt = uniform(-1000);
  const collapseSpin = uniform(1);
  const litBase = uniform(0);
  const spillShare = uniform(1);
  const half = uniform(new Vector2(5, 10));
  const soft = uniform(0);
  const fadeAfter = uniform(0);
  const revealAt = uniform(-1000);
  const hover = uniform(0);
  const lean = uniform(new Vector4(0, 0, 0, 0));
  const t = frameUniforms.time;
  // Whole numbers only: a value handed from the vertex to the fragment stage may lose a hair.
  const state = floor(a1.x.add(0.5));
  const bit = (i: number) => mod(floor(state.div(2 ** i)), 2);

  // Per-cell shading uses the raw geometry position: on an InstancedMesh, positionLocal already
  // includes the instance matrix (board space), which put edge glow and crease shading on the
  // board's centre lines instead of each cell's own edges. A block that is turned half round (its
  // matrix turns it) is measured upright, so that it is lit from above like the others.
  const upright = grid === 'triangle' ? bit(TURNED_BIT).mul(-2).add(1) : null;
  const p = (upright ? positionGeometry.mul(vec3(upright, upright, 1)) : positionGeometry) as unknown as V3;
  const shape = grid === 'square' ? cubeShape(p) : prismShape(grid, positionGeometry as unknown as V3, p);
  const edge = smoothstep(HALF - 0.075, HALF - 0.008, float(HALF).sub(shape.border));

  // Crease occlusion from the neighbour bitmask (a cube's bits: left, right, down, up).
  const near = (v: Parameters<typeof smoothstep>[2], half = HALF) => smoothstep((0.12 * half) / HALF, half, v);
  const occl =
    grid === 'square'
      ? max(
          max(bit(0).mul(near(p.x.negate())), bit(1).mul(near(p.x))),
          max(bit(2).mul(near(p.y.negate())), bit(3).mul(near(p.y))),
        )
      : shape.sides.map((side, k) => bit(k < 4 ? k : MORE_NEIGHBOURS + k - 4).mul(near(side, APOTHEM[grid])) as unknown as F).reduce((a, b) => max(a, b) as unknown as F);
  const ao = float(1).sub(occl.mul(u.ao));

  // Row-collapse animation: blocks start `dropRows` higher (or `shift` columns to the side) and
  // ease into place. Blocks that lost their footing fall instead, faster and faster, and rebound a
  // little when they land.
  const shift = mod(floor(state.div(256)), 16).sub(8);
  const falls = grid === 'square' ? step(2 ** FALLS_BIT, state) : bit(FALLS_BIT);
  const dropAge = max(t.sub(a1.z), 0);
  const dropRemain = clamp(dropAge.div(dropDuration), 0, 1).oneMinus().pow(3);
  const fallTime = sqrt(abs(a1.y).mul(2 / FREE_FALL));
  const landed = max(dropAge.sub(fallTime), 0);
  const rebound = exp(landed.mul(-9)).mul(abs(sin(landed.mul(15)))).mul(min(a1.y.mul(0.05), 0.2)).mul(step(0.0001, landed)).mul(frameUniforms.blockMotion);
  const inFall = max(a1.y.sub(dropAge.mul(dropAge).mul(FREE_FALL / 2)), 0).add(rebound);
  const above = mix(a1.y.mul(dropRemain), inFall, falls);
  // Jelly designs squash and rebound for a moment when a block locks; soft blocks all do.
  const sinceLock = t.sub(a1.w);
  const wobbly = max(u.wobble, soft);
  const squash = exp(max(sinceLock, 0).mul(-7)).mul(step(0, sinceLock)).mul(cos(sinceLock.mul(28))).mul(wobbly.mul(0.09));
  // Blocks that fade away shrink into themselves, and come back whole while they are shown.
  const revealed = t.sub(revealAt);
  const glimpse = smoothstep(0, 0.14, revealed).mul(smoothstep(1.15, 0.6, revealed)).mul(step(0, revealed));
  const seen = mix(float(1), max(smoothstep(fadeAfter.add(0.5), fadeAfter, sinceLock), glimpse), step(0.001, fadeAfter));
  const own = p.mul(vec3(squash, squash.negate(), squash).add(1)).mul(seen);
  const place = positionLocal.sub(p);
  // Triangles never come from the side: what is there says that one turns round.
  const turn = upright ? halfTurn(upright as unknown as F, shift.mul(dropRemain) as unknown as F) : null;
  const moved = place.add(turn ? turn.place(own as unknown as V3) : own).add(vec3(turn ? 0 : shift.negate().mul(dropRemain), above.add(hover), 0));
  const lifted = moved.add(give(moved as unknown as V3, soft as unknown as F, half as unknown as Node<'vec2'>, lean as unknown as Node<'vec4'>)).add(blastPush(moved as unknown as V3));

  // Game-over collapse: each block breaks loose (bottom rows first, slightly staggered), tumbles
  // about its own axis, falls with a sideways spread, bounces once on the well floor and shrinks away.
  // The exact instance translation (cell centres sit on half units, so rounding would merge columns).
  const cellCentre = positionLocal.sub(p);
  const hash = (k: Parameters<typeof dot>[1]) => fract(sin(dot(cellCentre, k)).mul(43758.5453));
  const r1 = hash(vec3(127.1, 311.7, 74.7));
  const r2 = hash(vec3(269.5, 183.3, 246.1));
  const r3 = hash(vec3(113.5, 271.9, 124.6));
  const collapsing = step(-500, collapseAt);
  const release = collapseAt.add(cellCentre.y.add(half.y).mul(0.028)).add(r1.mul(0.16));
  const ct = max(t.sub(release), 0).mul(collapsing);
  const gravity = 24;
  const floorY = half.y.negate().add(0.45);
  const vx = r2.sub(0.5).mul(4.2).add(cellCentre.x.mul(0.22));
  const vy = r3.mul(2.6);
  const vz = r1.sub(0.5).mul(3.4);
  const tHit = vy.add(sqrt(vy.mul(vy).add(max(cellCentre.y.sub(floorY), 0).mul(2 * gravity)))).div(gravity);
  const before = step(ct, tHit);
  const after = max(ct.sub(tHit), 0);
  const bounce = vy.negate().add(tHit.mul(gravity)).mul(0.32);
  const fallY = cellCentre.y.add(vy.mul(ct)).sub(ct.mul(ct).mul(gravity / 2));
  const bounceY = max(floorY.add(bounce.mul(after)).sub(after.mul(after).mul(gravity / 2)), floorY);
  const travel = mix(min(ct, tHit).add(after.mul(0.35)), ct, before);
  const offset = vec3(vx.mul(travel), mix(bounceY, fallY, before).sub(cellCentre.y), vz.mul(travel));
  const axis = normalize(vec3(r1, r2, r3).mul(2).sub(1).add(vec3(0.001, 0.002, 0.003)));
  const angle = ct.mul(float(2.2).add(r2.mul(4.5))).mul(collapseSpin);
  const ca = cos(angle);
  const sa = sin(angle);
  const spin = (v: Node<'vec3'>) => v.mul(ca).add(cross(axis, v).mul(sa)).add(axis.mul(dot(axis, v).mul(ca.oneMinus())));
  const shrink = float(1).sub(smoothstep(1.25, 2.1, ct));
  const collapsed = cellCentre.add(spin(p).mul(shrink)).add(offset);

  // Lock flash and spawn materialize pulse: only on surfaces that do not hold a landing's light.
  const flares = clamp(u.landing, 0, 1).oneMinus();
  const flash = exp(max(t.sub(a1.w), 0).mul(-10)).mul(step(0, t.sub(a1.w))).mul(frameUniforms.flashLimit).mul(flares);
  const spawnPulse = exp(max(t.sub(spawnTime), 0).mul(-14)).mul(0.9).mul(flares);

  // View-dependent terms.
  const ndv = clamp(dot(normalView, positionViewDirection), 0, 1);
  const rim = ndv.oneMinus().pow(3).mul(u.rim);
  const core = ndv.pow(2.5).mul(u.core);

  // Micro-surface variation (cheap hash noise on the local position).
  const h = fract(sin(dot(floor(p.mul(37)), vec3(12.9898, 78.233, 37.719))).mul(43758.5453));
  const surface = float(1).sub(h.mul(u.noise));

  // Accessibility glyph inlay on the front face (id 1..7).
  const gid = a0.w;
  const front = smoothstep(HALF - 0.04, HALF - 0.005, p.z);
  const px = p.x;
  const py = p.y;
  const is = (k: number) => step(abs(gid.sub(k)), 0.5);
  const box = (hw: number, hh: number) => step(abs(px), hw).mul(step(abs(py), hh));
  const g1 = box(0.27, 0.05);
  const g2 = step(abs(length(p.xy).sub(0.19)), 0.045);
  const g3 = step(py, 0.2).mul(step(-0.17, py)).mul(step(abs(px), float(0.2).sub(py).mul(0.6)));
  const g4 = step(abs(px.sub(py)), 0.06).mul(box(0.25, 0.25));
  const g5 = step(abs(px.add(py)), 0.06).mul(box(0.25, 0.25));
  const g6 = step(length(p.xy), 0.1);
  const g7 = max(box(0.25, 0.05), box(0.05, 0.25));
  const glyph = is(1).mul(g1).add(is(2).mul(g2)).add(is(3).mul(g3)).add(is(4).mul(g4)).add(is(5).mul(g5)).add(is(6).mul(g6)).add(is(7).mul(g7));
  const glyphMask = clamp(glyph, 0, 1).mul(front).mul(glyphs);

  // The stack's tone (stackToneAt): the block's hue turned by the field of colour across the well.
  const seenY = cellCentre.y.add(above) as unknown as F;
  const { hueTurn, toneFront } = stackToneAt(cellCentre as unknown as V3, seenY, t as unknown as F, u.hueDrift as unknown as F);

  // Illumination: a block is full of light at the moment it locks and the light drains out of it
  // over the next seconds, so the stack shows where the last few pieces went; the tone's front
  // fills it for an instant as well.
  const held = clamp(max(max(exp(max(sinceLock, 0).mul(-1.05)).mul(step(0, sinceLock)), litBase), toneFront.mul(0.85).mul(step(0.0001, u.hueDrift)).mul(frameUniforms.flashLimit)), 0, 1);
  // The light of a landing (landingSpill): the stack answers the player with a soft glow around
  // the spot. Above 1 a block is brighter than full: the piece itself, at the top of the swell.
  const spill = landingSpill(cellCentre.x as unknown as F, seenY, t as unknown as F).mul(u.landing).mul(spillShare);
  const lit = held.add(spill);

  // Piece colour, turned about the grey axis by the stack's tone, with a saturation lift so
  // lighting, clearcoat and bloom can't bleach it.
  const raw = max(turnHue(a0.xyz as unknown as V3, hueTurn), 0);
  const base = max(mix(vec3(dot(raw, vec3(0.2126, 0.7152, 0.0722))), raw, u.saturation), 0);
  // Themed surface pattern; the cell position (rounded instance translation) varies it per block.
  const seed = round(positionLocal.sub(p));
  const surf = buildSurface(preset.surface, { p, faceAt: shape.face, border: shape.border, pixel: shape.pixel, at: cellCentre.add(p) as unknown as V3, seed, cell: floor(cellCentre.add(0.25)), base, ndv, edge, time: t, music: frameUniforms.bass.mul(0.6).add(frameUniforms.beatPulse.mul(0.4)).mul(frameUniforms.reactivity), lit });
  const music = frameUniforms.bass.mul(0.6).add(frameUniforms.beatPulse.mul(0.4)).mul(u.musicGlow).mul(frameUniforms.reactivity);
  // What is special about a block is drawn as light inside it, on a body that steps back for it.
  const sign = markInlay(mod(floor(state.div(16)), 16) as unknown as F, p as unknown as V3, smoothstep(0.35, 0.8, normalGeometry.z) as unknown as F, seed as unknown as V3, t as unknown as F);
  const albedo = surf.albedo.mul(u.albedo).mul(ao).mul(surface).mul(mix(float(1), float(0.3), glyphMask)).mul(sign.body).add(sign.tint);
  // A preset edge colour only tints the piece colour (at most 40 %); pure white edges washed blocks out.
  const edgeTint = mix(mix(base, u.edgeColor, 0.4), base, u.edgeUsePiece);
  const glow = base
    .mul(u.emissive.add(core).add(rim).add(music).add(flash.mul(1.4)).add(spawnPulse))
    .add(edgeTint.mul(edge.mul(u.edgeGlow).mul(float(1).add(music))))
    .add(surf.emissive)
    .mul(ao)
    .mul(mix(float(1), float(0.35), glyphMask))
    .mul(sign.body)
    .mul(intensity)
    .mul(glowScale)
    .add(sign.light)
    .mul(seen);

  const material = new MeshPhysicalNodeMaterial();
  material.positionNode = mix(lifted, collapsed, collapsing);
  material.normalNode = transformNormalToView(mix(turn ? turn.normal(normalLocal as unknown as V3) : normalLocal, spin(normalLocal), collapsing));
  material.colorNode = vec4(albedo, 1);
  if (surf.roughness) material.roughnessNode = surf.roughness;
  if (grid !== 'square') {
    // The glint on a polished edge is thinner than a pixel. Along the edges of a cube that is a clean
    // line; along a slanted edge it would come and go from pixel to pixel. There the edge is as rough
    // as it turns away within one pixel, and its glint a line again.
    const turns = clamp(shape.pixel.div(EDGE_RADIUS * 2), 0, 0.5).mul(smoothstep(EDGE_RADIUS * 1.5, EDGE_RADIUS * 0.5, shape.border));
    material.roughnessNode = clamp((surf.roughness ?? materialRoughness).add(turns), 0, 1);
    material.clearcoatRoughnessNode = clamp(materialClearcoatRoughness.add(turns), 0, 1);
  }
  if (surf.clearcoat) material.clearcoatNode = surf.clearcoat;
  if (surf.specular) material.specularIntensityNode = surf.specular;
  material.emissiveNode = glow;
  // Blocks feed only part of their glow to bloom: full-strength halos merged neighbouring blocks
  // into a bright haze that was tiring to look at. A lit block's light is in the block (its rim
  // and its body), not around it, so being lit sends no more of it to bloom.
  material.mrtNode = mrt({ emissive: vec4(glow.mul(BLOOM_SHARE), 1) });

  const handle: BlockMaterialHandle = {
    material,
    intensity,
    spawnTime,
    glyphs,
    dropDuration,
    glowScale,
    surface: preset.surface,
    grid,
    collapseAt,
    collapseSpin,
    lit: litBase,
    spill: spillShare,
    half,
    soft,
    fadeAfter,
    revealAt,
    hover,
    lean,
    apply(next: BlockMaterialPreset): void {
      material.roughness = next.roughness;
      material.metalness = next.metalness;
      material.clearcoat = next.clearcoat;
      material.clearcoatRoughness = next.clearcoatRoughness;
      material.envMapIntensity = next.envIntensity;
      u.emissive.value = next.emissive;
      u.core.value = next.core;
      u.edgeGlow.value = next.edgeGlow;
      u.edgeUsePiece.value = next.edgeColor ? 0 : 1;
      if (next.edgeColor) u.edgeColor.value.set(next.edgeColor[0], next.edgeColor[1], next.edgeColor[2]);
      u.rim.value = next.rim;
      u.noise.value = next.surfaceNoise;
      u.ao.value = next.ao;
      u.albedo.value = next.albedo;
      u.musicGlow.value = next.musicGlow;
      u.saturation.value = next.saturation;
      u.wobble.value = next.wobble ?? 0;
      u.hueDrift.value = ((next.hueDrift ?? 0) * Math.PI) / 180;
      u.landing.value = next.landing ?? 0;
    },
  };
  handle.apply(preset);
  return handle;
}
