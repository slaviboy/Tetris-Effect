import { AdditiveBlending, type Material, type Object3D } from 'three/webgpu';
import { dot, exp, float, max, mix, output, smoothstep, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { environmentUniforms } from '../shaders/environmentUniforms';

/**
 * Daylight: every world begins a run at night and the light comes up as the run goes on.
 *
 * `environmentUniforms.daylight` runs from 0 (night) to 1 (the world as authored). At night:
 *
 * - lit surfaces keep only a small share of their light, tinted towards moonlight. The share is
 *   larger the darker the surface already is, so a world that is dark by day is not crushed to
 *   black while a bright one comes down to the same night;
 * - light itself keeps most of its strength: additive layers (aurora, glowing creatures, embers,
 *   fireflies, neon, stars) and anything far brighter than white (lava, lamps, a sun or moon), so
 *   the dark is populated rather than empty.
 *
 * The grade is applied to every material of a world's layers, after their own lighting and fog,
 * node materials and the classic ones a model brings with it alike; the board, its blocks and the
 * effects on it are not part of a world and are never touched. A material that works out its own
 * night (`environmentUniforms.daylight` in its colour) says so with `userData.ownNight = true` and is
 * left as it is.
 */
export const DAYLIGHT = {
  /** Share of a bright surface's light left at full night. */
  floor: 0.13,
  /** Share of an already dark surface's light left at full night, and the luminance scale between the two. */
  darkShare: 0.55,
  darkScale: 0.07,
  /** Share of an additive layer's light left at full night. */
  lightShare: 0.72,
  /** Moonlight: what the remaining light is tinted by at full night. */
  tint: [0.6, 0.76, 1.2] as const,
  /** Brightness of the strongest channel from which a surface counts as a lamp, and from which it keeps all of its light. */
  lamp: [2.2, 4.5] as const,
  /** Run progress (0..1) by which the world has all its light. */
  fullAt: 0.6,
  /** Lines cleared by which it has all its light whatever the goal (long and endless runs). */
  fullLines: 30,
  /** Seconds of play by which it has all its light even if nothing is cleared (practice, a slow start). */
  fullSeconds: 300,
  /** Seconds the light takes to follow the run (it never steps). */
  ease: 5,
  /** How far one moment of play (the kick, 0..1.2) lifts the night for its second. */
  kickLift: 0.3,
} as const;

/**
 * The light a run has earned (0..1), before easing: by its progress towards its goal, by the lines
 * it has cleared or by the time played, whichever is furthest on (a short goal brings the light up
 * within it, a long or endless run within its first lines, and a run that clears nothing is still
 * not left in the dark). Without a game it is day.
 */
export function daylightTarget(progress: number, playing: boolean, lines = 0, seconds = 0): number {
  if (!playing) return 1;
  const t = Math.min(1, Math.max(0, progress / DAYLIGHT.fullAt, lines / DAYLIGHT.fullLines, seconds / DAYLIGHT.fullSeconds));
  return t * t * (3 - 2 * t);
}

/** One step of the light following its target: slow to come up, quicker to fall for a new run. */
export function easeDaylight(current: number, target: number, dt: number): number {
  const seconds = target >= current ? DAYLIGHT.ease : DAYLIGHT.ease * 0.3;
  return current + (target - current) * (1 - Math.exp(-Math.max(0, dt) / seconds));
}

/** The daylight shown: the eased light plus what the player's kick adds for a moment. */
export function daylightShown(eased: number, kick: number): number {
  return Math.min(1, eased + Math.max(0, kick) * DAYLIGHT.kickLift * (1 - eased));
}

/**
 * A colour as the night leaves it. `light`: the material adds light (additive blending) rather
 * than showing a lit surface.
 */
export function nightGrade(color: Node<'vec3'>, light = false): Node<'vec3'> {
  const day = environmentUniforms.daylight;
  if (light) return color.mul(mix(float(DAYLIGHT.lightShare), float(1), day)) as unknown as Node<'vec3'>;
  // Dark surfaces keep more of their light than bright ones (the curve stays rising throughout).
  const luminance = max(dot(color, vec3(0.2126, 0.7152, 0.0722)), 0);
  const night = float(DAYLIGHT.floor).add(exp(luminance.div(-DAYLIGHT.darkScale)).mul(DAYLIGHT.darkShare - DAYLIGHT.floor));
  const share = mix(night, float(1), day);
  // What is far brighter than white is a light of its own: it keeps shining through the night.
  const shining = smoothstep(DAYLIGHT.lamp[0], DAYLIGHT.lamp[1], max(color.x, max(color.y, color.z)));
  const moon = mix(vec3(...DAYLIGHT.tint), vec3(1, 1, 1), day);
  return color.mul(mix(share, float(1), shining)).mul(mix(moon, vec3(1, 1, 1), shining)) as unknown as Node<'vec3'>;
}

/** A material that can carry an output node: a node material, or a classic one (see installDaylight). */
type Gradable = Material & { outputNode?: Node | null };

const graded = new WeakSet<Material>();
/** The output nodes this module made: a material cloned from a graded one arrives carrying one. */
const grades = new WeakSet<object>();

/**
 * Puts the night grade on every material under `root` that does not have it yet. Returns how many
 * were changed (a material changed after it has been compiled is flagged for a rebuild).
 *
 * Classic materials count too: the models a world loads keep the materials they came with
 * (`MeshStandardMaterial` and the like), which the renderer turns into node materials when it
 * builds them, copying every property across, `outputNode` included. Without it a world's solid
 * creatures and scanned props would stand in full daylight through the night.
 */
export function installDaylight(root: Object3D): number {
  let changed = 0;
  root.traverse((object) => {
    const held = (object as { material?: Material | Material[] }).material;
    if (!held) return;
    for (const material of Array.isArray(held) ? held : [held]) {
      const m = material as Gradable;
      if (!m.isMaterial || graded.has(m)) continue;
      graded.add(m);
      if (m.userData.ownNight === true) continue;
      const own = m.outputNode ?? null;
      if (own && grades.has(own)) continue;
      const src = (own ?? output) as unknown as Node<'vec4'>;
      const node = vec4(nightGrade(src.xyz as unknown as Node<'vec3'>, m.blending === AdditiveBlending), src.w);
      grades.add(node);
      m.outputNode = node;
      m.needsUpdate = true;
      changed++;
    }
  });
  return changed;
}
