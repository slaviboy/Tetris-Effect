import { Vector4, type Node } from 'three/webgpu';
import { cameraPosition, exp, float, fract, length, max, mix, pow, sin, smoothstep, uniform, vec3 } from 'three/tsl';
import {
  clearFront,
  clearFrontMotion,
  colorUniform,
  dotCloud,
  environmentUniforms,
  floatUniform,
  frameUniforms,
  scaledCount,
  seeded,
  z,
  zColor,
  type ComponentFactory,
  type DotNodes,
} from '@prismfall/sdk';

/**
 * The starter layer: a sea of dots around and below the board. It is here to be replaced by what
 * your level is about, and it shows once how a layer does everything that is asked of one:
 * parameters with their meaning, night and day, the calm space behind the board, the answers to a
 * landing, a clear and a QUAD, targets for the music, quality, reduced motion, and cleaning up.
 */

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;
/** TSL's own types are narrower than what its functions give back; this says what a node is. */
const as = <T>(n: unknown): T => n as T;
const range = (a: number, b: number) => z.tuple([z.number(), z.number()]).default([a, b]);

/** Where the game's camera stands. The board is 10 wide and 20 high around the origin, and the view goes towards -z. */
export const EYE = { x: 0, y: 1.5, z: 31 } as const;

export const fieldSchema = z.object({
  /** Dots at High detail. */
  count: z.number().int().min(0).max(150_000).default(72_000),
  /** Height of the still surface, and between which distances from the viewer it lies (one unit is one block). */
  level: z.number().default(-13),
  away: range(34, 640),
  /** How far to each side of the view it reaches (degrees). A 21:9 screen shows 42. */
  fan: z.number().min(10).max(80).default(54),
  /** Diameter of a dot at the nearest and at the farthest (units). At 2560 x 1080 a pixel is distance / 1410. */
  size: range(0.12, 1.7),
  /** The swell: how high, how long from crest to crest (units), how fast it comes (units a second). */
  swell: z.object({ height: z.number().default(1.8), length: z.number().positive().default(58), speed: z.number().default(6) }).prefault({}),
  /** Its colour at night and by day, and the colour of its crests. Colours come out darker and more saturated than written: write them pale. */
  night: zColor.default('#a4c8ff'),
  day: zColor.default('#d4eaff'),
  crest: zColor.default('#ffe9cc'),
  light: z.number().min(0).default(1.35),
  /** The calm space behind the board: up to `inner` degrees off the view a dot keeps only `share` of its light, from `outer` on all of it. */
  calm: z.object({ inner: z.number().default(9), outer: z.number().default(23), share: z.number().min(0).max(1).default(0.26) }).prefault({}),
  /** The ring a landing sends out: height (units), speed (units a second), width (units), and after how many seconds it is gone. */
  landing: z.object({ height: z.number().default(0.8), speed: z.number().default(24), width: z.number().positive().default(6), seconds: z.number().positive().default(2.8) }).prefault({}),
  /** A QUAD: one great wave comes in from the horizon on both sides of the board. */
  quad: z.object({ height: z.number().default(24), seconds: z.number().positive().default(9), light: z.number().default(3.6) }).prefault({}),
});
export type FieldParams = z.infer<typeof fieldSchema>;

/** The dots' homes: as thick near by as far off in the picture, x across and z along. `half` is half the fan's width there. */
export function strew(p: Pick<FieldParams, 'away' | 'fan'>, count: number, seed = 7): { x: number; z: number; away: number }[] {
  const rand = seeded(seed);
  const [near, far] = p.away;
  const wide = Math.tan((p.fan * Math.PI) / 180);
  return Array.from({ length: count }, () => {
    const away = near * Math.pow(far / near, Math.pow(rand(), 0.8));
    return { x: EYE.x + (rand() * 2 - 1) * away * wide, z: EYE.z - away, away };
  });
}

/** How far the QUAD's wave has come: its distance from the viewer after `age` seconds, from the horizon to where the field begins. */
export function waveAt(p: Pick<FieldParams, 'away' | 'quad'>, age: number): number {
  const t = Math.min(1, Math.max(0, age / p.quad.seconds));
  const [near, far] = p.away;
  return far * Math.pow(near / far, t);
}

export const fieldLayer: ComponentFactory<FieldParams> = {
  type: 'newLevelField',
  version: 1,
  description: 'A sea of dots around the board: a slow swell, rings under a landing, one great wave for a QUAD.',
  schema: fieldSchema,
  create(ctx, p) {
    // Large movements shrink to a third under reduced motion; the number of dots follows the quality settings.
    const calmer = ctx.quality.reducedMotion ? 0.33 : 1;
    const homes = strew(p, scaledCount(p.count, ctx.quality.detail, ctx.quality.particles));
    const positions = new Float32Array(homes.length * 3);
    const sizes = new Float32Array(homes.length);
    const rand = seeded(11);
    homes.forEach((h, i) => {
      positions.set([h.x, 0, h.z], i * 3);
      const far = Math.log(h.away / p.away[0]) / Math.log(p.away[1] / p.away[0]);
      sizes[i] = p.size[0] * Math.pow(p.size[1] / p.size[0], far) * (0.6 + 0.8 * rand() ** 3);
    });

    const u = {
      /** x, z, age and strength of the latest landing. */
      ring: uniform(new Vector4(0, 0, 99, 0)),
      /** The QUAD's wave: its distance from the viewer, and its strength. */
      wave: floatUniform(p.away[1]),
      strength: floatUniform(0),
      brightness: floatUniform(1),
      swell: floatUniform(1),
      sparkle: floatUniform(1),
    };
    const colors = { night: colorUniform(p.night), day: colorUniform(p.day), crest: colorUniform(p.crest) };
    const time = as<F>(frameUniforms.time);
    const RAD = Math.PI / 180;

    /** What the hooks below need of a dot, worked out once: how high the water stands here, how much of a crest it is, how much of the QUAD's wave. */
    const sea = (d: DotNodes): { height: F; crest: F; wave: F; side: F } => {
      const at = as<V2>(d.home.xz);
      const k = (Math.PI * 2) / p.swell.length;
      const move = time.mul(p.swell.speed * calmer * k);
      const one = sin(at.y.mul(k).add(at.x.mul(k * 0.22)).sub(move));
      const two = sin(at.y.mul(k * 1.9).sub(at.x.mul(k * 0.9)).sub(move.mul(1.3)).add(2));
      const three = sin(at.x.mul(k * 2.7).add(at.y.mul(k * 0.6)).add(move.mul(0.7)));
      const swell = as<F>(one.mul(0.55).add(two.mul(0.28)).add(three.mul(0.17)));
      const from = as<V3>(d.home.sub(vec3(EYE.x, 0, EYE.z)));
      const away = length(from.xz);
      /** 0 straight ahead, where the board stands, 1 at the sides. */
      const side = as<F>(smoothstep(Math.sin(p.calm.inner * RAD), Math.sin(p.calm.outer * RAD), from.x.abs().div(away)));
      const gap = away.sub(u.wave).div(as<F>(u.wave).mul(0.13));
      const wave = as<F>(exp(gap.mul(gap).negate()).mul(as<F>(u.strength)));
      const ring = as<Node<'vec4'>>(u.ring);
      const reach = length(at.sub(ring.xy)).sub(ring.z.mul(p.landing.speed)).div(p.landing.width);
      const rings = exp(reach.mul(reach).negate()).mul(ring.w).mul(max(float(1).sub(ring.z.div(p.landing.seconds)), 0));
      const height = swell
        .mul(as<F>(u.swell).mul(p.swell.height * calmer))
        .add(rings.mul(p.landing.height * calmer))
        .add(clearFrontMotion(d.home).mul(1.4))
        .add(wave.mul(side).mul(p.quad.height * calmer));
      return { height: as<F>(height), crest: as<F>(smoothstep(0.1, 0.95, swell).add(rings.mul(0.8))), wave, side };
    };

    const cloud = dotCloud({
      positions,
      sizes,
      seed: 3,
      bloom: 0.2,
      renderOrder: -5,
      name: 'field:particles',
      position: (d) => vec3(d.home.x, sea(d).height.add(p.level), d.home.z) as never,
      light: (d, at) => {
        const { crest, wave, side } = sea(d);
        const body = as<V3>(mix(as<V3>(colors.night), as<V3>(colors.day), as<F>(environmentUniforms.daylight)));
        // Every dot glints now and then, in its own time; the treble makes them glint more (living.json).
        const glint = pow(sin(time.mul(d.seed.mul(1.3).add(0.5)).add(d.seed.mul(97))).mul(0.5).add(0.5), 8).mul(as<F>(u.sparkle));
        const lit = as<V3>(
          body
            .mul(crest.mul(0.75).add(0.28).add(glint.mul(0.9)))
            .add(as<V3>(colors.crest).mul(crest.mul(crest).mul(0.35).add(clearFront(at).mul(1.3)).add(wave.mul(side).mul(p.quad.light)))),
        );
        // Patches of thicker and thinner light, so that it does not lie there like a net.
        const patch = smoothstep(0.15, 0.9, fract(d.seed.mul(13.7))).mul(0.6).add(0.55);
        const flat = as<V3>(at.sub(cameraPosition));
        const near = smoothstep(p.away[0] * 0.85, p.away[0] * 1.5, length(flat.xz));
        return lit.mul(patch).mul(near).mul(mix(float(p.calm.share), 1, side)).mul(as<F>(u.brightness).mul(p.light)) as never;
      },
    });

    let quad = Infinity;
    let goal = 0;
    return {
      object: cloud.object,
      // The names a manifest or a living.json can bind.
      reactive: { brightness: u.brightness, swell: u.swell, sparkle: u.sparkle, density: cloud.reactive.density },
      update(frame) {
        u.ring.value.z = Math.min(99, u.ring.value.z + frame.dt);
        quad += frame.dt;
        u.wave.value = waveAt(p, quad);
        // The wave grows out of the horizon and runs out before it reaches the board: no jump at either end.
        const t = quad / p.quad.seconds;
        const envelope = t < 1 ? Math.sin(Math.PI * Math.min(1, t * 1.05)) : 0;
        u.strength.value += (Math.max(0, envelope) * goal - u.strength.value) * Math.min(1, frame.dt * 6);
      },
      onGameEvent(event) {
        if (event.kind === 'lock' || event.kind === 'hardDrop') u.ring.value.set((event.column ?? 5) - 5, -4, 0, event.kind === 'hardDrop' ? 1 : 0.6);
        if (event.kind === 'clear' && (event.lines >= 4 || event.perfectClear)) {
          // A second QUAD while the first wave is on its way starts a new one from the horizon, a little higher.
          goal = quad < p.quad.seconds ? 1.25 : 1;
          quad = 0;
        }
      },
      // `living.json` and the manifest's `events` can ask for a ring somewhere out on the water: action "burst".
      onCall(call) {
        if (call.action !== 'burst') return;
        const side = Math.sin(call.time * 12.9898) > 0 ? 1 : -1;
        u.ring.value.set(side * 46, -40, 0, 1.2 * call.strength);
      },
      setPresence: (value) => cloud.setPresence(value),
      dispose: () => cloud.dispose(),
    };
  },
};
