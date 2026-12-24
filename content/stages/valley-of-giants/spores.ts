import { cameraPosition, exp, float, length, log, max, mix, pow, sin, smoothstep, step, vec3 } from 'three/tsl';
import { currents, dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { bent } from './ferns';
import { cast, fullness, giants, groundWave, put3, put4, sq, tint, type F, type Giants, type Tip, type V2, type V3 } from './shared';
import { WIND, azimuthOf, distanceOf, ramp, spotAt, type Valley } from './valley';

const schema = z.object({
  /** Dots in all, and the share of them that rest on the tips of the ferns; the others lie in the meadow, further out as well. */
  count: z.number().int().min(10).max(30_000).default(6300),
  onTips: z.number().min(0).max(1).default(0.5),
  /** Diameter (units): the finest and the largest near the player. */
  size: z.tuple([z.number().positive(), z.number().positive()]).default([0.06, 0.13]),
  /** Colour and light of a resting one at night and by day, and how brightly dew sparkles in the morning. */
  night: z.object({ color: zColor.default('#b6f2b4'), light: z.number().min(0).default(0.5) }).prefault({}),
  day: z.object({ color: zColor.default('#fff1c4'), light: z.number().min(0).default(0.42) }).prefault({}),
  dew: z.number().min(0).default(2.3),
  /** What a clear front does: how high it lifts them (units, a clear of full strength), after how many seconds they are highest, how much brighter they are up there. */
  rise: z.object({ height: z.number().min(0).default(6.5), seconds: z.number().positive().default(1.5), light: z.number().min(0).default(3.4) }).prefault({}),
  /** What the wave after a QUAD does to them, as a share of what a clear front of full strength does. */
  thrown: z.number().min(0).default(0.9),
  /** How far the wind carries them while they are up (units). */
  carried: z.number().min(0).default(3.4),
  /** Points of light on the river's ripples: how many, their size (units), their colour and light at night and by day, when they gather under the brightest part of the sky (its bearing and width, degrees). */
  glints: z
    .object({
      count: z.number().int().min(0).max(10_000).default(1300),
      size: z.number().positive().default(0.13),
      night: z.object({ color: zColor.default('#a8d4ec'), light: z.number().min(0).default(0.42) }).prefault({}),
      day: z.object({ color: zColor.default('#ffe6b4'), light: z.number().min(0).default(1.7) }).prefault({}),
      bearing: z.number().default(27),
      width: z.number().positive().default(15),
    })
    .prefault({}),
  seed: z.number().int().default(41),
});
type Params = z.infer<typeof schema>;

/**
 * How high a spore stands, as a share of the most, `age` seconds after the front has reached it: up
 * within `seconds`, and slowly down again. Zero before the front and with an even start.
 */
export const riseAt = (age: number, seconds: number): number => {
  if (age <= 0) return 0;
  const t = age / seconds;
  return t * t * Math.exp(2 - 2 * t);
};

/** When the clear front that left the board at `start` reaches a point `distance` units from it. */
export function frontArrives(start: number, distance: number, shape: { readonly x: number; readonly y: number; readonly z: number }): number {
  return start + (Math.log(Math.max(distance, shape.x) / shape.x) * shape.y) / shape.z;
}

/** The same two in the shader, summed over the fronts under way. */
function risen(home: V3, time: F, seconds: number): F {
  const shape = frameUniforms.waveShape;
  const d = max(length(home.sub(frameUniforms.waveOrigin)), shape.x);
  const x = log(d.div(shape.x)).mul(shape.y);
  let sum = cast<F>(float(0));
  for (const slot of [frameUniforms.wave0, frameUniforms.wave1, frameUniforms.wave2, frameUniforms.wave3]) {
    const t = max(time.sub(slot.x).sub(x.div(shape.z)).div(seconds), 0);
    // A small clear's front dies away before it is far out.
    const reaches = float(1).sub(smoothstep(slot.z.mul(0.55), slot.z, x));
    // A small one lifts them less, but no one can miss it.
    sum = cast<F>(sum.add(t.mul(t).mul(exp(t.mul(-2).add(2))).mul(pow(max(slot.y, 1e-6), 0.6)).mul(reaches)));
  }
  return cast<F>(sum.min(1.35).mul(frameUniforms.waveMotion));
}

export interface SporeLayout {
  readonly count: number;
  readonly home: Float32Array;
  readonly size: Float32Array;
  /** Where it belongs (reach of its frond on a tip, 0 in the meadow, -1 on the river), the walkers its fern asks for, the fern's phase, own phase. */
  readonly a: Float32Array;
  /** Foot of the fern (x, z), how high it goes (share), own light. */
  readonly b: Float32Array;
}

export function laySpores(p: Pick<Params, 'onTips' | 'size' | 'glints'>, tips: readonly Tip[], valley: Valley, count: number, glints: number, seed: number): SporeLayout {
  const rand = seeded(seed * 8179);
  const n = Math.max(1, count) + Math.max(0, glints);
  const out: SporeLayout = { count: n, home: new Float32Array(n * 3), size: new Float32Array(n), a: new Float32Array(n * 4), b: new Float32Array(n * 4) };
  // The tips are listed near ones first; those near the player get more of them.
  for (let i = 0; i < n; i++) {
    if (i >= n - glints) {
      for (let tries = 0; tries < 60; tries++) {
        const d = 38 + 250 * Math.pow(rand(), 1.35);
        const az = -44 + 90 * rand();
        const at = spotAt(az, d);
        if (valley.shore(at.x, at.z) > -0.7 && tries < 59) continue;
        put3(out.home, i, at.x, valley.river.level + 0.06, at.z);
        out.size[i] = p.glints.size * (0.6 + 0.8 * rand()) * Math.max(0.8, Math.pow(d / 60, 0.8));
        put4(out.a, i, -1, 0, az, rand() * 6.28);
        put4(out.b, i, at.x, at.z, 0, valley.shore(at.x, at.z) > 0 ? 0 : (0.5 + 0.7 * rand()) * ramp(11, 19, Math.abs(az)));
        break;
      }
      continue;
    }
    const size = p.size[0] + (p.size[1] - p.size[0]) * Math.pow(rand(), 2.4);
    const high = 0.35 + 0.65 * rand();
    const own = 0.4 + 0.8 * rand();
    if (tips.length > 0 && rand() < p.onTips) {
      const t = tips[Math.floor(Math.pow(rand(), 1.35) * tips.length)] as Tip;
      put3(out.home, i, t.x, t.y + 0.05, t.z);
      out.size[i] = size * (1 + 0.6 * ramp(50, 120, distanceOf(t.x, t.z)));
      put4(out.a, i, t.reach, t.asks, t.phase, rand() * 6.28);
      put4(out.b, i, t.foot[0], t.foot[1], high, own);
      continue;
    }
    for (let tries = 0; tries < 20; tries++) {
      const side = rand() < 0.55 ? -1 : 1;
      const d = 40 + 210 * Math.pow(rand(), 1.5);
      const at = spotAt(side * (14.5 + 31 * rand()), d);
      if (valley.shore(at.x, at.z) < 0.5 && tries < 19) continue;
      put3(out.home, i, at.x, valley.height(at.x, at.z) + 0.5 + 2.2 * rand() * rand(), at.z);
      out.size[i] = size * Math.max(1, Math.pow(d / 60, 0.8));
      put4(out.a, i, 0, 0, 0, rand() * 6.28);
      put4(out.b, i, at.x, at.z, high, own * ramp(12, 20, Math.abs(azimuthOf(at.x, at.z))));
      break;
    }
  }
  return out;
}

const swayed = (g: Giants, home: V3, foot: V2, reach: F, asks: F, phase: F, time: F): V3 => (g.sway ? bent(g, home, foot, cast<F>(float(1)), reach, asks, phase, time, g.sway) : home);

/** Spores and dew: they rest on the tips of the ferns, sparkle in the morning, and go up like a sigh when a clear front passes through the meadow. */
export const spores: ComponentFactory<Params> = {
  type: 'giantsSpores',
  version: 1,
  description: 'Spores and dew on the ferns’ tips and in the meadow, faint lights at night and sparkling dew by day, which a clear front lifts in a wave; and glints on the river’s ripples.',
  schema,
  create(ctx, p) {
    const g = giants(ctx);
    const time = cast<F>(ctx.uniforms.time);
    const day = cast<F>(g.air.day);
    const much = (count: number): number => scaledCount(count, ctx.quality.detail, ctx.quality.particles);
    const laid = laySpores(p, g.tips, g.valley, much(p.count), much(p.glints.count), p.seed);
    const larger = fullness(much(p.count) / p.count);
    const u = { brightness: floatUniform(1), dew: floatUniform(1), rise: floatUniform(1), glints: floatUniform(1) };
    const lifted = (home: V3): F => risen(home, time, p.rise.seconds);
    const cloud = dotCloud({
      positions: laid.home,
      sizes: laid.size.map((size) => size * larger),
      extra: laid.a,
      extraB: laid.b,
      seed: p.seed,
      bloom: 0.2,
      minPixels: 1.25,
      position: (dot) => {
        const tip = step(0.01, dot.extra.x);
        const rest = mix(dot.home, swayed(g, dot.home, cast<V2>(dot.extraB.xy), cast<F>(dot.extra.x), cast<F>(dot.extra.y), cast<F>(dot.extra.z), time), tip);
        const far = cast<F>(length(cast<V3>(dot.home.sub(cameraPosition))));
        const up = lifted(dot.home).mul(u.rise).add(groundWave(g, far, time).mul(p.thrown)).mul(dot.extraB.z);
        const c = currents(cast<V3>(dot.home.div(9).add(vec3(0, up.mul(0.4), 0))), cast<F>(time.mul(0.9).add(dot.extra.w)));
        // Those in the meadow hang a hand's breadth over the leaves and stir; those on a tip let go only when they are lifted.
        const loose = up.min(1).mul(1.6).add(float(1).sub(tip).mul(0.55));
        const carried = up.mul(p.carried);
        const land = step(-0.5, dot.extra.x);
        return cast<V3>(rest.add(land.mul(vec3(c.x.mul(loose).add(carried.mul(WIND.x)), up.mul(p.rise.height).add(c.y.mul(loose).mul(0.5)), c.z.mul(loose).add(carried.mul(WIND.z))))));
      },
      light: (dot) => {
        const up = lifted(dot.home).add(groundWave(g, cast<F>(length(cast<V3>(dot.home.sub(cameraPosition)))), time).mul(p.thrown)).min(1.2);
        const colour = mix(tint(p.night.color, p.night.light), tint(p.day.color, p.day.light), day);
        const breath = sin(time.mul(dot.seed.mul(0.9).add(0.5)).add(dot.extra.w)).mul(0.35).add(0.65);
        // Dew: each drop catches the light for a moment as it trembles.
        const facing = sin(time.mul(dot.seed.mul(1.7).add(0.55)).add(dot.extra.w.mul(5))).mul(0.5).add(0.5);
        const spark = facing.pow(26).mul(p.dew).mul(u.dew).mul(smoothstep(0.25, 0.8, day)).mul(step(0.45, dot.seed));
        const spore = colour.mul(breath.add(spark).add(up.mul(p.rise.light).mul(frameUniforms.waveLight)));
        // On the river: ripples run across and light up where two of them meet.
        const a = sin(dot.home.x.mul(1.7).add(dot.home.z.mul(0.6)).sub(time.mul(1.9)).add(dot.extra.w.mul(0.45)));
        const b = sin(dot.home.x.mul(-0.7).add(dot.home.z.mul(1.35)).sub(time.mul(1.5)).add(dot.extra.w.mul(0.3)));
        const crest = max(a.add(b).mul(0.5), 0).pow(5);
        const toward = exp(sq(dot.extra.z.sub(p.glints.bearing).div(p.glints.width)).negate()).mul(0.85).add(0.15);
        const glint = mix(tint(p.glints.night.color, p.glints.night.light), tint(p.glints.day.color, p.glints.day.light).mul(toward), day).mul(crest).mul(u.glints);
        return cast<V3>(mix(glint, spore, step(-0.5, dot.extra.x)).mul(dot.extraB.w).mul(u.brightness));
      },
      // Up in the air they are seen one by one.
      scale: (dot) => cast<F>(lifted(dot.home).mul(step(-0.5, dot.extra.x)).min(1).mul(0.7).add(1)),
      renderOrder: 1.8,
      name: 'spores:particles',
    });
    return {
      object: cloud.object,
      reactive: { brightness: u.brightness, dew: u.dew, rise: u.rise, glints: u.glints, density: cloud.reactive.density },
      setPresence(v) {
        cloud.setPresence(v);
      },
      dispose() {
        cloud.dispose();
      },
    };
  },
};
