import { Vector4 } from 'three/webgpu';
import { clamp, int, step, uniformArray, vec3 } from 'three/tsl';
import { currents, dotCloud, scaledCount, seeded, z, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { PIXEL } from './crystals';
import { Landings, puffPlace } from './motion';
import { puffNode } from './motionNodes';
import { EYE } from './optics';
import { cast, type F, type V3, type V4 } from './opticsNodes';
import { iceOf, release, sundog, tick, windNode } from './shared';

const schema = z.object({
  /** Grains at High detail, shared by the last six puffs. */
  count: z.number().int().min(0).max(20_000).default(2700),
  seed: z.number().int().default(71),
  /** Where they rise: distance beside the board of the middle and of the outermost columns, and z (world units). */
  inner: z.number().default(14),
  outer: z.number().default(22.5),
  z: z.number().default(-4),
  /** How far a puff spreads and how high it goes (world units), and how long a grain is in the air (s). */
  spread: z.number().positive().default(5),
  height: z.number().positive().default(4.4),
  life: z.tuple([z.number().positive(), z.number().positive()]).default([1.1, 2.6]),
  /** Size of the puff of a piece only set down beside that of a hard drop from the top (1). */
  gentle: z.number().min(0).max(1).default(0.55),
  pixels: z.tuple([z.number().positive(), z.number().positive()]).default([1.8, 6]),
  /** The soft grains that make it powder and not sparks: their share, their apparent diameters (pixels) and their light beside that of a fine grain. */
  soft: z
    .object({ share: z.number().min(0).max(1).default(0.26), pixels: z.tuple([z.number().positive(), z.number().positive()]).default([11, 30]), light: z.number().min(0).default(0.14) })
    .prefault({}),
  brightness: z.number().min(0).default(1.5),
  /** How fast the wind takes them (world units a second), and how far to the side (degrees from straight at the viewer). */
  drift: z.number().default(1.2),
  outward: z.number().min(0).max(90).default(60),
});
type Params = z.infer<typeof schema>;

const SLOTS = 6;

/**
 * Powder snow: every landing shakes a little of it off the ice on that side of the board. It leaps
 * up and out, hangs a moment in the light and sinks. Small and near, never on the blocks. `puffAt` in
 * motion.ts is a grain's path.
 */
export const puffs: ComponentFactory<Params> = {
  type: 'sundogPuffs',
  version: 1,
  description: 'Sundog Coast: a puff of powder snow beside the board where a piece lands.',
  schema,
  create(ctx, p) {
    const s = sundog(ctx);
    const count = scaledCount(p.count, ctx.quality.detail, ctx.quality.particles);
    const rand = seeded(p.seed);
    const base = iceOf(s).o.base;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const extra = new Float32Array(count * 4);
    const reach = Math.hypot(p.inner, base - EYE[1], p.z - EYE[2]);
    for (let i = 0; i < count; i++) {
      // Its own way out: anywhere round, more grains close in than far out.
      const a = rand() * 2 * Math.PI;
      const r = 0.12 + 0.88 * rand() ** 1.5;
      positions[i * 3] = Math.cos(a) * r;
      // The furthest fly low, the nearest high: a dome.
      positions[i * 3 + 1] = (1.15 - r) * (0.35 + 0.65 * rand());
      positions[i * 3 + 2] = Math.sin(a) * r * 0.6;
      const soft = rand() < p.soft.share;
      const [small, large] = soft ? p.soft.pixels : p.pixels;
      sizes[i] = PIXEL * reach * (small + (large - small) * rand() ** (soft ? 1 : 3));
      colors.fill(soft ? p.soft.light : 1, i * 3, i * 3 + 3);
      extra[i * 4] = i % SLOTS;
      extra[i * 4 + 1] = p.life[0] + (p.life[1] - p.life[0]) * rand();
    }
    // (x, z, start, strength) of the last six landings.
    const landings = Array.from({ length: SLOTS }, () => new Vector4(0, 0, -1000, 0));
    const slots = uniformArray(landings, 'vec4');
    const time = cast<F>(ctx.uniforms.time);
    let next = 0;
    const falls = new Landings(p.gentle);

    const slotOf = (d: DotNodes): V4 => cast<V4>(slots.element(int(d.extra.x)));
    const ageOf = (d: DotNodes): F => cast<F>(clamp(time.sub(slotOf(d).z).div(d.extra.y), 0, 1));
    const cloud = dotCloud({
      positions,
      sizes,
      colors,
      extra,
      seed: p.seed,
      bloom: 0.15,
      renderOrder: 3,
      name: 'sundog:puffs:particles',
      position: (d) => {
        const slot = slotOf(d);
        const t = ageOf(d);
        const { out, up } = puffNode(t);
        const size = slot.w.mul(0.6).add(0.4);
        const at = vec3(slot.x, base + 0.25, slot.y)
          .add(vec3(d.home.x.mul(out).mul(p.spread), d.home.y.mul(up).mul(p.height), d.home.z.mul(out).mul(p.spread)).mul(size))
          .add(windNode(cast<F>(slot.x), p.outward).mul(t.mul(t).mul(d.extra.y).mul(p.drift)));
        return at.add(currents(cast<V3>(at.div(3.5)), cast<F>(time.mul(0.7))).mul(t.mul(0.7))) as never;
      },
      light: (d) => {
        const { seen } = puffNode(ageOf(d));
        return cast<V3>(s.u.smoke).mul(0.65).add(cast<V3>(s.u.light).mul(0.35)).mul(d.color).mul(seen.mul(slotOf(d).w).mul(d.seed.mul(0.8).add(0.6)).mul(p.brightness)) as never;
      },
      scale: (d) => {
        const t = ageOf(d);
        return step(1e-4, t).mul(step(t, 0.999)).mul(t.mul(0.5).add(0.8)) as never;
      },
    });

    const puff = (column: number | undefined, strength: number): void => {
      if (column === undefined) return;
      landings[next]!.set(puffPlace(column, p.inner, p.outer), p.z, ctx.uniforms.time.value, Math.min(1, strength));
      next = (next + 1) % SLOTS;
    };
    return {
      object: cloud.object,
      reactive: { ...cloud.reactive },
      update(frame) {
        tick(s, ctx, frame);
      },
      onGameEvent(e) {
        const strength = falls.of(e, ctx.uniforms.time.value);
        if (strength > 0 && 'column' in e) puff(e.column, strength);
      },
      setPresence: cloud.setPresence,
      dispose() {
        cloud.dispose();
        release(ctx, s);
      },
    };
  },
};
