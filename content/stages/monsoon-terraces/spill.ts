import { clamp, float, fract, max, mix, sin, smoothstep, sqrt, step, vec3 } from 'three/tsl';
import { dotCloud, scaledCount, seeded, z, zColor, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { clock, LAMPLIGHT, lampsNode, now, once, rgb, tint, under } from './nodes';
import { lips, type Lip } from './placing';
import { spillNode } from './spillNodes';
import { as, landOf, valley, type F, type V3 } from './valley';

export const spillSchema = z.object({
  /**
   * Places along the banks where water comes over after a clear: how far apart near by (units; wider
   * farther off), between what distances, at most how many at High detail, and drops to each.
   */
  flood: z
    .object({ apart: z.number().positive().default(0.55), near: z.number().default(38), far: z.number().default(175), most: z.number().int().min(0).max(8000).default(2700), drops: z.number().int().min(1).max(16).default(6), light: z.number().min(0).default(1.9) })
    .prefault({}),
  /** Gaps in the banks through which a step always runs over into the next: how many, threads of water to each and drops to a thread. */
  trickles: z
    .object({ count: z.number().int().min(0).max(300).default(74), threads: z.number().int().min(1).max(8).default(4), drops: z.number().int().min(1).max(24).default(9), wide: z.number().min(0).default(0.5), light: z.number().min(0).default(0.6), share: z.number().min(0).max(1).default(0.62) })
    .prefault({}),
  /** Pull on the falling water (units a second squared: less than a stone's, as the steps are taller than they look) and how fast it leaves the bank [slowest, fastest]. */
  gravity: z.number().positive().default(8),
  leaves: z.tuple([z.number().min(0), z.number().min(0)]).default([0.42, 0.85]),
  /** Size of the drops [smallest, largest] and the time the eye holds one. */
  size: z.tuple([z.number().positive(), z.number().positive()]).default([0.075, 0.16]),
  held: z.number().min(0).default(0.05),
  /** Its colour at night, at dawn and by day, how much brighter it is against the moon or the dawn, and lit by a lantern close by. */
  colors: z.tuple([zColor, zColor, zColor]).default(['#a9c4ea', '#f0c4c2', '#f2fbfb']),
  backlit: z.number().min(0).default(1.1),
  lamp: z.number().min(0).default(1.6),
});
export type SpillParams = z.infer<typeof spillSchema>;

/** The way of a drop, in shares of the time it falls: first over the bank, then through the air (0..1), then up again from the water it hit. */
export const WAY = { over: 0.4, splash: 0.5 } as const;

/**
 * Where a drop is, `u` shares of its fall after it left the lip (negative while it still runs over the
 * bank): how far out from the wall, and how far below the lip. `reach` is how far out it lands,
 * `high` how far it falls. Mirrored in the shader below.
 */
export function wayOf(u: number, reach: number, high: number): { out: number; down: number } {
  if (u < 0) return { out: u * reach * 1.4, down: 0 };
  if (u < 1) return { out: u * reach, down: high * u * u };
  const s = Math.min(1, (u - 1) / WAY.splash);
  return { out: reach * (1 + s * 0.5), down: high - 0.16 * high * 4 * s * (1 - s) };
}

/**
 * Water that runs over the lip of a step and falls to the next as strings of drops: always at some
 * gaps in the banks, and after a clear over every bank in turn, from the top of the stair to where
 * the clear's strength ends. One draw call.
 */
export const monsoonSpill: ComponentFactory<SpillParams> = {
  type: 'monsoonSpill',
  version: 1,
  description: 'Water spilling from step to step: a few steady trickles, and after a clear every bank in turn from the top down.',
  schema: spillSchema,
  create(ctx, p) {
    const v = valley(ctx);
    const { land, look } = landOf(v, 'monsoonSpill');
    const rand = seeded(61);
    const home: number[] = [];
    const sizes: number[] = [];
    const extra: number[] = [];
    const extraB: number[] = [];
    const drop = (l: Lip, aside: number, phase: number, always: number, light: number): void => {
      const reach = Math.sqrt((2 * (l.from - l.to)) / p.gravity) * (p.leaves[0] + rand() * (p.leaves[1] - p.leaves[0]));
      home.push(l.x - l.dz * aside, l.from, l.z + l.dx * aside);
      // Farther off a drop stands for several.
      sizes.push((p.size[0] + Math.pow(rand(), 2) * (p.size[1] - p.size[0])) * Math.pow(Math.max(1, l.away / 60), 0.6));
      // [downhill x, downhill z, height of the fall, phase], [height of the water behind the bank, share that always runs, how far out it lands, light].
      extra.push(l.dx, l.dz, l.from - l.to, phase);
      extraB.push(land.levels[l.level] as number, always, reach, light);
    };

    const all = lips(land, { near: p.flood.near, far: p.flood.far, apart: p.flood.apart, cone: 20.5, seed: 31 });
    const share = scaledCount(p.flood.most, ctx.quality.detail, ctx.quality.particles) / Math.max(1, all.length);
    for (const l of all) {
      if (rand() > share) continue;
      const first = rand();
      for (let i = 0; i < p.flood.drops; i++) drop(l, (rand() - 0.5) * 0.35, (first + (i + rand() * 0.5) / p.flood.drops) % 1, 0, p.flood.light);
    }
    // The gaps: spread over the hills, near ones first in line, never two together.
    const gaps: Lip[] = [];
    const wanted = Math.min(p.trickles.count, Math.max(8, Math.round(scaledCount(p.trickles.count, ctx.quality.detail, ctx.quality.particles))));
    const near = all.filter((l) => l.away < 125).map((l) => ({ l, worth: l.away * (0.6 + rand() * 0.4) }));
    for (const { l } of near.sort((a, b) => a.worth - b.worth)) {
      if (gaps.length >= wanted) break;
      if (gaps.every((g) => Math.hypot(g.x - l.x, g.z - l.z) > 5.5 + l.away * 0.03)) gaps.push(l);
    }
    for (const l of gaps) {
      for (let t = 0; t < p.trickles.threads; t++) {
        const aside = p.trickles.threads > 1 ? (t / (p.trickles.threads - 1) - 0.5) * p.trickles.wide + (rand() - 0.5) * 0.08 : 0;
        const first = rand();
        for (let i = 0; i < p.trickles.drops; i++) drop(l, aside, (first + (i + rand() * 0.3) / p.trickles.drops) % 1, p.trickles.share, p.trickles.light);
      }
    }

    const whole = WAY.over + 1 + WAY.splash;
    const read = once((d: DotNodes) => {
      const high = as<F>(d.extra.z);
      const falls = as<F>(sqrt(high.mul(2 / p.gravity)));
      const u = as<F>(fract(clock.div(falls.mul(whole)).add(d.extra.w)).mul(whole).sub(WAY.over));
      const air = as<F>(clamp(u, 0, 1));
      const splash = as<F>(clamp(u.sub(1).div(WAY.splash), 0, 1));
      return { high, falls, u, air, splash };
    });

    const cloud = dotCloud({
      positions: new Float32Array(home),
      sizes: new Float32Array(sizes),
      extra: new Float32Array(extra),
      extraB: new Float32Array(extraB),
      seed: 9,
      bloom: 0.12,
      name: 'spill:particles',
      position: (d) => {
        const o = read(d);
        const reach = d.extraB.z;
        const over = o.u.min(0).mul(1.4);
        const out = over.add(o.air).add(o.splash.mul(0.5)).mul(reach);
        const down = o.high.mul(o.air.mul(o.air)).sub(o.splash.mul(o.splash.oneMinus()).mul(4 * 0.16).mul(o.high));
        // The threads sway a little, and what splashes flies to all sides.
        const aside = sin(clock.mul(1.4).add(d.extra.w.mul(31)).add(o.u.mul(2.4))).mul(0.05).mul(o.air).add(o.splash.mul(d.seed.sub(0.5)).mul(0.6));
        return d.home.add(vec3(d.extra.x.mul(out).sub(d.extra.y.mul(aside)), down.negate().add(0.03), d.extra.y.mul(out).add(d.extra.x.mul(aside)))) as never;
      },
      scale: (d) => {
        const o = read(d);
        const flow = max(d.extraB.y.mul(sin(clock.mul(0.31).add(d.home.x)).mul(0.2).add(0.8)), spillNode(v, land, as<F>(d.extraB.x)));
        return smoothstep(d.seed.mul(0.9), d.seed.mul(0.9).add(0.1), flow).mul(o.splash.mul(0.6).oneMinus()) as never;
      },
      light: (d, at) => {
        const o = read(d);
        const [toDawn, toDay] = now;
        const color = as<V3>(mix(mix(tint(p.colors[0]), tint(p.colors[1]), toDawn), tint(p.colors[2]), toDay));
        const behind = under(at, look.moon.azimuth, 20).mul(toDawn.oneMinus()).add(under(at, look.sun.azimuth, 14).mul(toDawn).mul(0.7));
        // Over the bank it lies flat and is hardly seen; it shines as it breaks up in the air.
        const breaks = mix(float(0.35), float(1), smoothstep(-0.1, 0.5, o.u)).mul(o.splash.oneMinus().mul(0.8).add(0.2));
        const strength = d.extraB.w.mul(breaks);
        return color.mul(strength).mul(behind.mul(p.backlit).add(0.8)).add(rgb(LAMPLIGHT).mul(lampsNode(v, at, 2.4).mul(p.lamp).mul(strength))) as never;
      },
      stretch: (d) => {
        const o = read(d);
        const falling = step(0, o.u).mul(step(o.u, 1));
        const speed = o.air.mul(o.high).mul(2).div(o.falls);
        const forward = d.extraB.z.div(o.falls);
        return vec3(d.extra.x.mul(forward), speed.negate(), d.extra.y.mul(forward)).mul(falling.mul(p.held)) as never;
      },
    });
    return { object: cloud.object, reactive: { brightness: cloud.reactive.brightness }, setPresence: cloud.setPresence, dispose: cloud.dispose };
  },
};
