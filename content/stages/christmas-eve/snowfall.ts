import { Group, type Material } from 'three/webgpu';
import { abs, atan, dot, exp, float, fract, max, mix, sin, smoothstep, vec3 } from 'three/tsl';
import { asShown, clearFrontMotion, dotCloud, floatUniform, scaledCount, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { eveOf, f, lampLight, moonDir, moonOut, releaseEve, seenFrom, tick, v3, type F } from './air';
import { EYE } from './place';

const schema = z.object({
  /** Flakes in the air (at the high setting). */
  count: z.number().int().min(0).max(60_000).default(36_000),
  size: z.number().min(0.01).max(0.5).default(0.082),
});
type Params = z.infer<typeof schema>;

/** The air the flakes fall through: metres from side to side, up, and away from the viewer. It repeats itself: a flake that falls out below comes in again above. */
const BOX = { wide: 150, high: 62, deep: 118, bottom: -20 } as const;
/** Flakes nearer than the board stay beside it: degrees from straight ahead. */
const BESIDE = [19, 25] as const;
/** The board stands this far before the viewer. */
const BOARD = 31;

/** The snow of Christmas: large slow flakes, dense at first, then a few that never quite stop. They are golden where a lamp is near and silver under the moon. */
export const snowfallLayer: ComponentFactory<Params> = {
  type: 'christmasSnowfall',
  version: 1,
  description: 'Falling snow in the whole space before the viewer, lit by every lamp of the place and blown about by a clear.',
  schema,
  create(ctx, p) {
    const g = eveOf(ctx);
    const c = g.light.color;
    /** How many of the flakes fall, and how fast: for the music. */
    const amount = floatUniform(1);
    const brightness = floatUniform(1);
    const count = scaledCount(p.count, ctx.quality.detail, ctx.quality.particles);
    const rnd = seeded(33);
    const positions = new Float32Array(count * 3);
    const extra = new Float32Array(count * 4);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      // Closer together near the viewer: there they are seen one by one.
      positions.set([rnd() * BOX.wide, rnd() * BOX.high, rnd() ** 1.35 * BOX.deep], i * 3);
      extra.set([rnd(), 0.75 + rnd() * 0.75, rnd() * 6.283, rnd()], i * 4);
      sizes[i] = p.size * (0.7 + rnd() ** 2 * 1.5);
    }
    const fall = ctx.quality.reducedMotion ? 0.55 : 1;
    const wrap = (v: F, size: number): F => f(fract(v.div(size)).mul(size));
    const flakes = dotCloud({
      positions,
      sizes,
      extra,
      seed: 4,
      blend: 'normal',
      minPixels: 1.15,
      maxPixels: 15,
      near: [9, 14],
      renderOrder: 7,
      name: 'snow:particles',
      position: (d) => {
        const t = f(g.time.mul(d.extra.y).mul(fall));
        // Slow swings from side to side while it sinks; all of them drift with the wind.
        const swing = f(sin(t.mul(0.9).add(d.extra.z)).mul(0.8).add(sin(t.mul(2.1).add(d.extra.z.mul(3))).mul(0.25)));
        const x = f(wrap(f(d.home.x.add(swing).add(g.wind.x.mul(0.22)).add(t.mul(0.25))), BOX.wide).sub(BOX.wide / 2));
        const y = f(wrap(f(d.home.y.sub(t.mul(1.35))), BOX.high).add(BOX.bottom));
        const deep = f(d.home.z.add(8).add(sin(t.mul(0.7).add(d.extra.z.mul(2))).mul(0.6)));
        const at = v3(vec3(x.add(EYE.x), y, deep.negate().add(EYE.z)));
        // A clear throws it up and aside.
        const gust = f(clearFrontMotion(at).mul(1.8).add(g.gust.mul(0.6)));
        return at.add(vec3(sin(d.extra.z.add(t)).mul(1.4).add(2.2), sin(d.extra.z.mul(5).add(g.time.mul(3))).mul(0.9).add(0.9), 0).mul(gust)) as never;
      },
      scale: (d, at) => {
        const from = seenFrom(v3(at));
        // Fewer fall when the weather clears.
        const here = smoothstep(0, 0.06, f(g.snowing.mul(amount)).sub(d.extra.x));
        const side = f(abs(atan(from.dir.x, from.dir.z.negate())).mul(180 / Math.PI));
        const before = f(smoothstep(BOARD + 2, BOARD - 2, from.far.mul(from.dir.z.negate())));
        const free = f(mix(float(1), smoothstep(BESIDE[0], BESIDE[1], side), before));
        return here.mul(free) as never;
      },
      opacity: (_d, at) => {
        const { far } = seenFrom(v3(at));
        return f(exp(far.mul(-0.012)).mul(0.92)) as never;
      },
      light: (d, at) => {
        const from = seenFrom(v3(at));
        const lamps = lampLight(g, v3(at));
        // Against the moon each shines a little by itself.
        const towards = f(max(dot(from.dir, moonDir()), 0).pow(14));
        const moon = v3(c.moon.mul(moonOut(g)).mul(towards.mul(1.1).add(0.3)));
        const glitter = f(sin(g.time.mul(d.extra.y.mul(5)).add(d.extra.z.mul(11))).mul(0.5).add(0.5).pow(6));
        return asShown(v3(c.flake.mul(0.8).add(moon).add(lamps.mul(1.15)).add(lamps.mul(glitter).mul(1.6)).mul(brightness))) as never;
      },
    });
    (flakes.object.material as Material).userData.ownNight = true;
    const group = new Group();
    group.add(flakes.object);
    return {
      object: group,
      reactive: { amount, brightness },
      update(frame) {
        tick(ctx, g, frame);
      },
      setPresence: flakes.setPresence,
      dispose() {
        flakes.dispose();
        releaseEve(ctx);
      },
    };
  },
};
