import { Vector2, Vector3, Vector4, type Node, type NodeMaterial } from 'three/webgpu';
import { cameraPosition, exp, length, mrt, positionWorld, select, uniform, vec3, vec4 } from 'three/tsl';

const _floatU = (v: number) => uniform(v);
/** Colour uniforms use vec3 (linear RGB) — composes cleanly in TSL. */
const _colorU = (c: Vector3) => uniform(c);
export type FloatUniform = ReturnType<typeof _floatU>;
export type ColorUniform = ReturnType<typeof _colorU>;

/**
 * Per-frame uniforms shared by every material. Updated once per frame by the RenderSystem;
 * shaders read them directly so no buffers are uploaded for animation.
 */
export const frameUniforms = {
  /** Seconds, same clock as performance.now()/1000 (event timestamps use it too). */
  time: uniform(0),
  /** Smoothed music features (0..1) published by the audio analysis (stub until M5). */
  bass: uniform(0),
  mid: uniform(0),
  treble: uniform(0),
  energy: uniform(0),
  flux: uniform(0),
  /** 1 on a beat, decaying. */
  beatPulse: uniform(0),
  barPulse: uniform(0),
  beatPhase: uniform(0),
  sectionIntensity: uniform(0.5),
  /** Gameplay-driven pulses (0..1+). */
  clearPulse: uniform(0),
  /**
   * The stack's tone (read by blocks that hold light): x = board row a clear's ripple starts from,
   * y = its start time, z = the tone before it and w = the tone after it. Every clear moves the
   * tone on; the ripple carries the change through the standing blocks. 0 = a fresh board.
   */
  stackTone: uniform(new Vector4(0, -1000, 0, 0)),
  /**
   * The light of the last three landings (read by blocks that hold light; write them through
   * `emitLanding`): xy = where the piece came down in board space (the middle of its cells),
   * z = when (frame time, s), w = how strong (0..1). The light swells in the piece and spills into
   * the blocks around it, then drains.
   */
  landing0: uniform(new Vector4(0, 0, -1000, 0)),
  landing1: uniform(new Vector4(0, 0, -1000, 0)),
  landing2: uniform(new Vector4(0, 0, -1000, 0)),
  /**
   * The last three explosions in the well: xy = where, z = when, w = how strong (0..1). A push runs
   * outwards through the standing blocks (written through `emitBlast`).
   */
  blast0: uniform(new Vector4(0, 0, -1000, 0)),
  blast1: uniform(new Vector4(0, 0, -1000, 0)),
  blast2: uniform(new Vector4(0, 0, -1000, 0)),
  /** The last clear, for blocks that are soft: x = its row in the well, y = when, z = how strong. */
  softClear: uniform(new Vector4(0, -1000, 0, 0)),
  /** When the well was last laid the other way round at once: x = upside down, y = into its mirror image. */
  wellFlips: uniform(new Vector2(-1000, -1000)),
  /** How far blocks may be moved for show: 1, or less for whoever wants less motion. */
  blockMotion: uniform(1),
  /** Current combo, 0 (none) .. 1 (eight or more). */
  comboLevel: uniform(0),
  danger: uniform(0),
  /** Heat of the run 0..1 (since SDK 1.5; see GameSignals.heat). */
  heat: uniform(0),
  /** Long-release clear signal 0..1 (since SDK 1.5; see GameSignals.clearWave). */
  clearWave: uniform(0),
  /** The active piece across the board, -1 (left wall) .. 1 (right wall), smoothed (since SDK 1.5). */
  pieceX: uniform(0),
  /** Stack height 0..1, smoothed (since SDK 1.5). */
  stackHeight: uniform(0),
  /**
   * World clear fronts (since SDK 1.5; read them through `clearFront()`): the board's world
   * position, four slots of (start time, strength, reach, width), the travel shape (near, 1 / ln
   * (far / near), 1 / travel seconds) and the accessibility-scaled multipliers for light and motion.
   */
  waveOrigin: uniform(new Vector3()),
  wave0: uniform(new Vector4(-1000, 0, 0, 0.05)),
  wave1: uniform(new Vector4(-1000, 0, 0, 0.05)),
  wave2: uniform(new Vector4(-1000, 0, 0, 0.05)),
  wave3: uniform(new Vector4(-1000, 0, 0, 0.05)),
  waveShape: uniform(new Vector3(6, 1 / Math.log(150), 1 / 3.2)),
  waveLight: uniform(1),
  waveMotion: uniform(1),
  /** Global multipliers from settings / accessibility. */
  effectsIntensity: uniform(1),
  flashLimit: uniform(1),
  /** Accessibility screen-effects intensity (0..1); 0 while VR is presenting. */
  screenEffects: uniform(1),
  /** Accessibility world events: 1 full, 0.5 calm, 0 off (creatures and sudden world events). */
  worldEvents: uniform(1),
  /** The Storm intensity setting for weather worlds: 0.55 subtle, 1 normal, 1.35 heavy, 1.7 extreme (SDK 1.6). */
  weatherIntensity: uniform(1),
  reactivity: uniform(1),
  /** Current scene fog density (FogExp2), for materials that fog themselves. */
  fogDensity: uniform(0),
};

const LANDINGS = [frameUniforms.landing0, frameUniforms.landing1, frameUniforms.landing2] as const;

/** A piece has come down at (x, y) in board space: its light takes the oldest of the three slots. */
export function emitLanding(x: number, y: number, time: number, strength: number): void {
  let oldest = LANDINGS[0];
  for (const l of LANDINGS) if (l.value.z < oldest.value.z) oldest = l;
  oldest.value.set(x, y, time, Math.min(1, Math.max(0, strength)));
}

/** No landing is alight and no explosion is felt (a new game, a board reset). */
export function clearLandings(): void {
  for (const l of [...LANDINGS, ...BLASTS]) l.value.set(0, 0, -1000, 0);
  frameUniforms.softClear.value.set(0, -1000, 0, 0);
  frameUniforms.wellFlips.value.set(-1000, -1000);
}

const BLASTS = [frameUniforms.blast0, frameUniforms.blast1, frameUniforms.blast2] as const;

/** A bomb goes off at (x, y) in the well at `time` (which may lie a moment ahead). */
export function emitBlast(x: number, y: number, time: number, strength: number): void {
  let oldest = BLASTS[0];
  for (const b of BLASTS) if (b.value.z < oldest.value.z) oldest = b;
  oldest.value.set(x, y, time, Math.min(1, Math.max(0, strength)));
}

/**
 * The well lies the other way round from `time` on. Its space goes with it, but what is under way in
 * it (dust, trails, the light of a landing) stays where it was on the screen: see `placeInWell`.
 */
export function flipWell(way: 'turned' | 'mirrored', time: number): void {
  const y = way === 'turned' ? -1 : 1;
  for (const { value } of [...LANDINGS, ...BLASTS]) value.set(-value.x, value.y * y, value.z, value.w);
  frameUniforms.stackTone.value.x *= y;
  frameUniforms.softClear.value.x *= y;
  if (way === 'turned') frameUniforms.wellFlips.value.x = time;
  else frameUniforms.wellFlips.value.y = time;
}

/** Signs to place something in the well with that came into being at `born`: it does not take part in a flip that came later. */
export function placeInWell(born: Node<'float'>): Node<'vec3'> {
  const turned = select(born.lessThan(frameUniforms.wellFlips.x), -1, 1);
  const mirrored = select(born.lessThan(frameUniforms.wellFlips.y), -1, 1);
  return vec3(turned.mul(mirrored), turned, 1);
}

/** The landings still alight at `time` (tests and the review tools). */
export function liveLandings(time: number): { x: number; y: number; age: number; strength: number }[] {
  return LANDINGS.map((l) => ({ x: l.value.x, y: l.value.y, age: time - l.value.z, strength: l.value.w })).filter((l) => l.age >= 0 && l.age < 2 && l.strength > 0);
}

/**
 * Fog for additive materials. Built-in fog mixes towards the fog colour, which on an additive quad
 * adds that colour across the whole quad (visible rectangles under bright fog). Additive light
 * should instead fade with distance: multiply by the fog transmittance and set `material.fog = false`.
 */
export function additiveFog<T extends Node<'vec3'>>(color: T): T {
  const d = length(positionWorld.sub(cameraPosition)).mul(frameUniforms.fogDensity);
  return color.mul(exp(d.mul(d).negate())) as unknown as T;
}

export type FrameUniforms = typeof frameUniforms;

/** Excludes a material from the emissive bloom target (backdrops, plates, translucent helpers). */
export function noBloom<T extends NodeMaterial>(material: T): T {
  material.mrtNode = mrt({ emissive: vec4(0, 0, 0, 1) });
  return material;
}
