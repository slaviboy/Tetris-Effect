import { MeshPhysicalNodeMaterial, Vector3, type InstancedInterleavedBuffer, type Node } from 'three/webgpu';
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
  max,
  mrt,
  min,
  mix,
  mod,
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
import { frameUniforms, type FloatUniform } from '../shaders/uniforms';
import type { BlockMaterialPreset } from './blockPresets';
import { buildSurface, type BlockSurface } from './blockSurfaces';

/** Floats per instance in the packed buffer: [r, g, b, glyph] [aoMask, dropRows, dropTime, lockTime]. */
export const BLOCK_STRIDE = 8;
const HALF = 0.47;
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
  apply(preset: BlockMaterialPreset): void;
}

/**
 * Bevelled glass/metal block material in TSL (works on WebGPU and WebGL 2).
 * All animation (collapse, lock flash, music glow) is computed on the GPU from per-instance times.
 */
export function createBlockMaterial(buffer: InstancedInterleavedBuffer, preset: BlockMaterialPreset): BlockMaterialHandle {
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
  const t = frameUniforms.time;

  // Per-cell shading uses the raw geometry position: on an InstancedMesh, positionLocal already
  // includes the instance matrix (board space), which put edge glow and crease shading on the
  // board's centre lines instead of each cell's own edges.
  const p = positionGeometry;
  const ap = abs(p);
  const m1 = max(ap.x, max(ap.y, ap.z));
  const mn = min(ap.x, min(ap.y, ap.z));
  const m2 = ap.x.add(ap.y).add(ap.z).sub(m1).sub(mn);
  const edge = smoothstep(HALF - 0.075, HALF - 0.008, m2);

  // Crease occlusion from the neighbour bitmask (bits: left, right, down, up).
  const mask = a1.x;
  const bit = (i: number) => mod(floor(mask.div(2 ** i)), 2);
  const near = (v: Parameters<typeof smoothstep>[2]) => smoothstep(0.12, HALF, v);
  const occl = max(
    max(bit(0).mul(near(p.x.negate())), bit(1).mul(near(p.x))),
    max(bit(2).mul(near(p.y.negate())), bit(3).mul(near(p.y))),
  );
  const ao = float(1).sub(occl.mul(u.ao));

  // Row-collapse animation: blocks start `dropRows` higher and ease down (GPU-timed).
  const dropT = clamp(t.sub(a1.z).div(dropDuration), 0, 1);
  const dropRemain = dropT.oneMinus().pow(3);
  // Jelly designs squash and rebound for a moment when a block locks.
  const sinceLock = t.sub(a1.w);
  const squash = exp(max(sinceLock, 0).mul(-7)).mul(step(0, sinceLock)).mul(cos(sinceLock.mul(28))).mul(u.wobble.mul(0.09));
  const lifted = positionLocal.add(vec3(0, a1.y.mul(dropRemain), 0)).add(positionGeometry.mul(vec3(squash, squash.negate(), squash)));

  // Game-over collapse: each block breaks loose (bottom rows first, slightly staggered), tumbles
  // about its own axis, falls with a sideways spread, bounces once on the well floor and shrinks away.
  // The exact instance translation (cell centres sit on half units, so rounding would merge columns).
  const cellCentre = positionLocal.sub(positionGeometry);
  const hash = (k: Parameters<typeof dot>[1]) => fract(sin(dot(cellCentre, k)).mul(43758.5453));
  const r1 = hash(vec3(127.1, 311.7, 74.7));
  const r2 = hash(vec3(269.5, 183.3, 246.1));
  const r3 = hash(vec3(113.5, 271.9, 124.6));
  const collapsing = step(-500, collapseAt);
  const release = collapseAt.add(cellCentre.y.add(10).mul(0.028)).add(r1.mul(0.16));
  const ct = max(t.sub(release), 0).mul(collapsing);
  const gravity = 24;
  const floorY = -9.55;
  const vx = r2.sub(0.5).mul(4.2).add(cellCentre.x.mul(0.22));
  const vy = r3.mul(2.6);
  const vz = r1.sub(0.5).mul(3.4);
  const tHit = vy.add(sqrt(vy.mul(vy).add(max(cellCentre.y.sub(floorY), 0).mul(2 * gravity)))).div(gravity);
  const before = step(ct, tHit);
  const after = max(ct.sub(tHit), 0);
  const bounce = vy.negate().add(tHit.mul(gravity)).mul(0.32);
  const fallY = cellCentre.y.add(vy.mul(ct)).sub(ct.mul(ct).mul(gravity / 2));
  const bounceY = max(float(floorY).add(bounce.mul(after)).sub(after.mul(after).mul(gravity / 2)), floorY);
  const travel = mix(min(ct, tHit).add(after.mul(0.35)), ct, before);
  const offset = vec3(vx.mul(travel), mix(bounceY, fallY, before).sub(cellCentre.y), vz.mul(travel));
  const axis = normalize(vec3(r1, r2, r3).mul(2).sub(1).add(vec3(0.001, 0.002, 0.003)));
  const angle = ct.mul(float(2.2).add(r2.mul(4.5))).mul(collapseSpin);
  const ca = cos(angle);
  const sa = sin(angle);
  const spin = (v: Node<'vec3'>) => v.mul(ca).add(cross(axis, v).mul(sa)).add(axis.mul(dot(axis, v).mul(ca.oneMinus())));
  const shrink = float(1).sub(smoothstep(1.25, 2.1, ct));
  const collapsed = cellCentre.add(spin(positionGeometry).mul(shrink)).add(offset);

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
  const seenY = cellCentre.y.add(a1.y.mul(dropRemain)) as unknown as F;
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
  const seed = round(positionLocal.sub(positionGeometry));
  const surf = buildSurface(preset.surface, { p, seed, cell: floor(cellCentre.add(0.25)), base, ndv, edge, time: t, music: frameUniforms.bass.mul(0.6).add(frameUniforms.beatPulse.mul(0.4)).mul(frameUniforms.reactivity), lit });
  const music = frameUniforms.bass.mul(0.6).add(frameUniforms.beatPulse.mul(0.4)).mul(u.musicGlow).mul(frameUniforms.reactivity);
  const albedo = surf.albedo.mul(u.albedo).mul(ao).mul(surface).mul(mix(float(1), float(0.3), glyphMask));
  // A preset edge colour only tints the piece colour (at most 40 %); pure white edges washed blocks out.
  const edgeTint = mix(mix(base, u.edgeColor, 0.4), base, u.edgeUsePiece);
  const glow = base
    .mul(u.emissive.add(core).add(rim).add(music).add(flash.mul(1.4)).add(spawnPulse))
    .add(edgeTint.mul(edge.mul(u.edgeGlow).mul(float(1).add(music))))
    .add(surf.emissive)
    .mul(ao)
    .mul(mix(float(1), float(0.35), glyphMask))
    .mul(intensity)
    .mul(glowScale);

  const material = new MeshPhysicalNodeMaterial();
  material.positionNode = mix(lifted, collapsed, collapsing);
  material.normalNode = transformNormalToView(mix(normalLocal, spin(normalLocal), collapsing));
  material.colorNode = vec4(albedo, 1);
  if (surf.roughness) material.roughnessNode = surf.roughness;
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
    collapseAt,
    collapseSpin,
    lit: litBase,
    spill: spillShare,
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
