import { cameraPosition, float, fract, int, max, mix, normalize, sin, smoothstep, step, vec2, vec3 } from 'three/tsl';
import { clearFrontMotion, dotCloud, floatUniform, scaledCount, seeded, z, zColor, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { light, type Rgb } from './light';
import { clock, fall, gustNode, mirrored, once } from './nodes';
import { lanternSites, walkingPaths } from './placing';
import { as, LAMPS, landOf, valley, type F, type V2, type V3, type V4 } from './valley';
import { Walkers } from './walkers';

const pair = (a: number, b: number) => z.tuple([z.number(), z.number()]).default([a, b]);

export const lanternSchema = z.object({
  /** The lanterns that are carried along the banks at night: how many on each hill, between which distances and degrees off the board's axis (33 shows on a 16:9 screen), and the shortest bank they walk on (units). */
  walkers: z
    .object({ each: z.number().int().min(0).max(LAMPS / 2).default(6), reach: pair(47, 165), cone: pair(21.5, 32.5), least: z.number().default(9), light: z.number().min(0).default(1.7), size: z.number().positive().default(0.8) })
    .prefault({}),
  /** How they walk: see `WalkRules` in walkers.ts. */
  walk: z
    .object({
      speed: pair(0.95, 1.7),
      stretch: pair(7, 26),
      rest: pair(2.5, 8),
      carried: z.number().default(1.35),
      lowered: z.number().default(0.72),
      stride: z.number().positive().default(1.05),
      bob: z.number().min(0).default(0.05),
      cord: z.number().positive().default(0.42),
      swing: z.number().min(0).default(2.6),
    })
    .prefault({}),
  /** The lanterns of a QUAD: how many at High detail, between which distances, how close together people stand near by (units), their size and light, and how high they stand over the bank. */
  feast: z
    .object({ count: z.number().int().min(0).max(2000).default(620), reach: pair(40, 215), apart: z.number().positive().default(1.25), size: pair(0.5, 0.74), light: z.number().min(0).default(1.35), glow: z.number().min(0).default(0.17), high: z.number().default(0.5) })
    .prefault({}),
  /** Some of them rise on the warm air: what share, how high (units), how long they take up and down (seconds), and how far the air carries them aside. */
  rising: z.object({ share: z.number().min(0).max(1).default(0.34), high: pair(1.6, 6), up: z.number().positive().default(4.2), down: z.number().positive().default(6.5), aside: z.number().min(0).default(0.7) }).prefault({}),
  /** Each has its reflection: points of light in the water, drawn out towards the viewer (units), and how bright. */
  mirror: z.object({ dots: z.number().int().min(0).max(12).default(5), long: z.number().min(0).default(2.1), light: z.number().min(0).default(0.42) }).prefault({}),
  /** Colours of a flame's heart, of the lit paper, and of the redder ones among them. */
  colors: z.tuple([zColor, zColor, zColor]).default(['#fff0cc', '#ffb45e', '#ff8a48']),
});
export type LanternParams = z.infer<typeof lanternSchema>;

const KIND = { heart: 0, paper: 1, glow: 2, mirror: 3 } as const;

/** How far up its way a rising lantern is, `t` seconds after it left the bank: 0 on it, 1 at the top, 0 again. Mirrored in the shader. */
export function riseAt(up: number, down: number, t: number): number {
  const ease = (a: number, b: number): number => {
    const c = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return c * c * (3 - 2 * c);
  };
  return ease(0, up) * (1 - ease(up * 1.15, up * 1.15 + down));
}

/**
 * The lanterns. At night some are carried along the banks; after a QUAD hundreds are lit, bank after
 * bank from the lowest step to the highest, each with its reflection in the water before it, and a
 * few rise a little on the warm air before they settle again. A lantern is a handful of dots: the
 * flame's heart, the lit paper round it, a faint glow. One draw call; what the carried ones throw on
 * the water, the banks, the rice, the mist and the rain is in those layers.
 */
export const monsoonLanterns: ComponentFactory<LanternParams> = {
  type: 'monsoonLanterns',
  version: 1,
  description: 'Lanterns carried along the narrow banks at night, and hundreds lit from the lowest step to the highest after a QUAD.',
  schema: lanternSchema,
  create(ctx, p) {
    const v = valley(ctx);
    const { land } = landOf(v, 'monsoonLanterns');
    const rand = seeded(97);
    const between = ([a, b]: readonly [number, number]): number => a + (b - a) * rand();
    const calm = ctx.quality.reducedMotion ? 0.33 : 1;
    const paths = walkingPaths(land, p.walkers.each, { near: p.walkers.reach[0], far: p.walkers.reach[1], from: p.walkers.cone[0], to: p.walkers.cone[1], least: p.walkers.least }).slice(0, LAMPS);
    // Those by the water nearest the viewer set out first, one on each hill in turn.
    const order = [...paths].sort((a, b) => paths.filter((q) => q.side === a.side).indexOf(a) - paths.filter((q) => q.side === b.side).indexOf(b));
    const walkers = new Walkers(order, p.walk, 101);

    const home: number[] = [];
    const sizes: number[] = [];
    const colors: number[] = [];
    const extra: number[] = [];
    const extraB: number[] = [];
    const [heart, paper, red] = p.colors.map(light) as unknown as [Rgb, Rgb, Rgb];
    /** One dot: which kind, its light, which walker it belongs to (-1: a lantern of the QUAD), and the numbers of its lantern. */
    const dot = (at: readonly [number, number, number], size: number, color: Rgb, kind: number, shine: number, walker: number, own: readonly [number, number, number], rise = 0): void => {
      home.push(...at);
      sizes.push(size);
      colors.push(color[0] * shine, color[1] * shine, color[2] * shine);
      extra.push(kind, walker, own[0], own[1]);
      extraB.push(own[2], rise, 0, 0);
    };

    /** Between the lit paper (0) and the redder ones (1). */
    const tone = (t: number): Rgb => [paper[0] + (red[0] - paper[0]) * t, paper[1] + (red[1] - paper[1]) * t, paper[2] + (red[2] - paper[2]) * t];

    // A carried lantern: offsets from where it hangs.
    walkers.lanterns.fill(0);
    for (let i = 0; i < walkers.count; i++) {
      const s = p.walkers.size;
      const l = p.walkers.light;
      dot([0, 0, 0], s * 0.62, heart, KIND.heart, l * 2.4, i, [0, 0, 0]);
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2 * 2;
        dot([Math.cos(a) * s * 0.17, (k / 8 - 0.5) * s * 0.5, Math.sin(a) * s * 0.17], s * 0.62, paper, KIND.paper, l * 0.42, i, [0, 0, 0]);
      }
      dot([0, 0, 0], s * 3.8, tone(0.4), KIND.glow, l * p.feast.glow, i, [0, 0, 0]);
    }

    // The lanterns of a QUAD: [when it is lit, 0 lowest .. 1 highest; its own whim], and the water it is mirrored in.
    const f = p.feast;
    const sites = lanternSites(land, scaledCount(f.count, ctx.quality.detail, ctx.quality.particles), { near: f.reach[0], far: f.reach[1], apart: f.apart, seed: 103, height: f.high });
    for (const s of sites) {
      const whim = rand();
      const size = between(f.size) * Math.pow(Math.max(1, s.away / 62), 0.55);
      const own = tone(Math.pow(rand(), 1.6));
      const rise = rand() < p.rising.share ? between(p.rising.high) * Math.pow(Math.max(1, s.away / 80), 0.5) : 0;
      const water = s.water ?? 0;
      const when = [s.order, whim, water] as const;
      const at = [s.x, s.y, s.z] as const;
      dot(at, size * 0.6, heart, KIND.heart, f.light * 2.1, -1, when, rise);
      dot([s.x, s.y + size * 0.16, s.z], size, own, KIND.paper, f.light * 0.75, -1, when, rise);
      dot([s.x, s.y - size * 0.14, s.z], size * 0.86, own, KIND.paper, f.light * 0.6, -1, when, rise);
      dot(at, size * 4, tone(0.6), KIND.glow, f.light * f.glow, -1, when, rise);
      if (s.water === null) continue;
      const far = Math.pow(Math.max(1, s.away / 62), 0.8);
      for (let i = 0; i < p.mirror.dots; i++) {
        // Brightest where the lantern itself is mirrored, thinning towards the viewer.
        const t = (i + rand() * 0.6) / Math.max(1, p.mirror.dots);
        dot([s.x, s.y, s.z], size * (0.7 - t * 0.25), tone(0.75), KIND.mirror, p.mirror.light * f.light * (1 - t * 0.75), -1, when, rise);
        extraB[extraB.length - 2] = (t * 1.25 - 0.22) * p.mirror.long * far;
        extraB[extraB.length - 1] = rand() * 6.283;
      }
    }

    const u = { light: floatUniform(1) };
    const feast = v.director.p.feast;
    const g = as<V4>(v.u.feast);
    const lift = (since: F): F => {
      const { up, down } = p.rising;
      return as<F>(smoothstep(0, up, since).mul(fall(up * 1.15, up * 1.15 + down, since)));
    };
    const read = once((d: DotNodes) => {
      const kind = as<F>(d.extra.x);
      const carried = as<F>(step(-0.5, d.extra.y));
      const lamp = as<V4>(v.u.lamps.element(int(max(d.extra.y, 0).add(0.5))));
      const order = d.extra.z;
      const whim = d.extra.w;
      // When it is lit, and when it goes out (`burns` in director.ts).
      const on = as<F>(g.x.add(feast.first).add(order.mul(feast.last - feast.first)));
      const off = as<F>(g.y.add(whim.mul(feast.out - 1.6)));
      const quad = smoothstep(on, on.add(0.9), clock).mul(float(1).sub(smoothstep(off, off.add(1.6), clock))).mul(step(whim, g.w));
      // The few of a vigil: others than those that go out first after a QUAD.
      const w = as<V4>(v.u.vigil);
      const set = w.x.add(feast.first).add(order.mul(feast.last - feast.first));
      const taken = w.y.add(whim.mul(feast.out - 1.6));
      const few = smoothstep(set, set.add(0.9), clock).mul(float(1).sub(smoothstep(taken, taken.add(1.6), clock))).mul(step(fract(whim.mul(7.13)), w.z));
      const burns = as<F>(max(quad, few));
      // Some rise; a second QUAD sends them up again, and others with them.
      const first = lift(as<F>(clock.sub(on).sub(whim.mul(2.4).add(0.7)))).mul(step(whim, g.w));
      const again = lift(as<F>(clock.sub(g.z).sub(order.mul(2.2)).sub(whim.mul(1.5)))).mul(step(-900, g.z));
      const high = as<F>(max(first, again.mul(1.25)).mul(d.extraB.y).mul(calm));
      const mirror = as<F>(step(KIND.mirror - 0.5, kind));
      return { kind, carried, lamp, order, whim, burns, high, mirror };
    });

    const cloud = dotCloud({
      positions: new Float32Array(home),
      sizes: new Float32Array(sizes),
      colors: new Float32Array(colors),
      extra: new Float32Array(extra),
      extraB: new Float32Array(extraB),
      seed: 13,
      bloom: 0.3,
      maxPixels: 130,
      name: 'lanterns:particles',
      position: (d) => {
        const o = read(d);
        // The air a rising lantern is in moves it, and a gust or a clear's front rocks them all.
        const turn = clock.mul(0.55).add(o.whim.mul(37));
        const loose = o.high.div(o.high.add(1.2));
        const rock = clearFrontMotion(d.home).mul(0.35).add(gustNode(v, d.home).mul(0.3)).mul(calm);
        const drift = vec3(sin(turn).add(sin(turn.mul(1.7).add(2)).mul(0.5)).mul(p.rising.aside).mul(loose).add(sin(clock.mul(3.1).add(o.whim.mul(20))).mul(rock)), o.high, sin(turn.mul(0.8).add(1)).mul(p.rising.aside * 0.7).mul(loose));
        const own = as<V3>(d.home.add(drift));
        // Its reflection: on the way from the eye to the lantern's mirror image, drawn out towards the viewer.
        const water = d.extraB.x;
        const spot = mirrored(own, as<F>(water));
        const toEye = as<V2>(normalize(cameraPosition.xz.sub(spot.xz)));
        const ripple = sin(clock.mul(2.3).add(d.extraB.w)).mul(d.size.mul(0.09));
        const near = vec2(spot.x, spot.z).add(toEye.mul(d.extraB.z)).add(vec2(toEye.y.negate(), toEye.x).mul(ripple));
        // Lifted off the water by its own radius, or the water would hide its lower half.
        const lying = vec3(near.x, water.add(d.size.mul(0.45)), near.y);
        const still = mix(own, lying, o.mirror);
        return mix(still, o.lamp.xyz.add(d.home), o.carried) as never;
      },
      // A light in rippled water is drawn out towards whoever looks at it.
      stretch: (d) => {
        const o = read(d);
        const toEye = normalize(cameraPosition.xz.sub(d.home.xz));
        return vec3(toEye.x, 0, toEye.y).mul(d.size.mul(3.2).mul(o.mirror)) as never;
      },
      scale: (d) => {
        const o = read(d);
        const lit = mix(o.burns, o.lamp.w, o.carried);
        return smoothstep(0, 0.35, lit).mul(step(0.004, lit)) as never;
      },
      light: (d) => {
        const o = read(d);
        // A flame is never still, but it does not flicker like a fault either.
        const own = o.whim.mul(50).add(o.carried.mul(d.extra.y.mul(7)));
        const flame = sin(clock.mul(5.3).add(own)).mul(sin(clock.mul(3.1).add(own.mul(1.7)))).mul(0.09).add(sin(clock.mul(1.13).add(own.mul(2.3))).mul(0.06)).add(0.93);
        const shimmer = sin(clock.mul(4.1).add(d.extraB.w.mul(3))).mul(0.35).add(0.75);
        const lit = mix(o.burns, o.lamp.w, o.carried);
        // High above it, the water shows it fainter.
        const reflected = mix(float(1), shimmer.mul(fall(0.5, 5, o.high)), o.mirror);
        return d.color.mul(lit).mul(flame).mul(reflected).mul(as<F>(u.light)) as never;
      },
    });

    let presence = 1;
    return {
      object: cloud.object,
      reactive: { light: u.light, brightness: cloud.reactive.brightness },
      update(frame) {
        const d = v.director;
        const day = frame.game.daylight ?? 1;
        walkers.update(frame.dt * (ctx.quality.reducedMotion ? 0.6 : 1), d.walkers * walkers.count, d.feasting(frame.time));
        // What the other layers see of them: their light, less by day.
        const late = Math.min(1, Math.max(0, (day - 0.4) / 0.5));
        const night = 1 - 0.8 * late * late * (3 - 2 * late);
        for (let i = 0; i < LAMPS; i++) {
          if (i < walkers.count) v.lampValues[i]?.set(walkers.lanterns[i * 4] as number, walkers.lanterns[i * 4 + 1] as number, walkers.lanterns[i * 4 + 2] as number, (walkers.lanterns[i * 4 + 3] as number) * night * frame.presence);
          else v.lampValues[i]?.set(0, -1000, 0, 0);
        }
        // Nothing to draw while none is carried and none is set out.
        const out = Math.max(d.feast.end, d.vigil.end) + feast.out + 0.2;
        cloud.object.visible = home.length > 0 && presence > 1e-3 && (frame.time < out || v.lampValues.some((l) => l.w > 1e-3));
      },
      setPresence(value) {
        presence = value;
        cloud.setPresence(value);
      },
      dispose() {
        for (const l of v.lampValues) l.set(0, -1000, 0, 0);
        cloud.dispose();
      },
    };
  },
};
