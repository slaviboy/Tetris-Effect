import { Color, Group, Vector4 } from 'three/webgpu';
import { acos, cos, exp, float, max, mix, sin, smoothstep, step, uniform, vec3 } from 'three/tsl';
import { currents, dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, zColor, type ComponentFactory, type DotNodes, type EnvFrame, type StageGameEvent } from '@prismfall/sdk';
import { Clumps, clumpNode } from './clumps';
import {
  Answer,
  abundanceNode,
  armsNode,
  feasting,
  feedFront,
  feedLightNode,
  generation,
  heatColorNode,
  knotsNode,
  orbitNode,
  orbitSpeed,
  packGeneration,
  plungeNode,
  reach,
  type FeedSpec,
  type GasSpec,
  type Generation,
  type HeatColors,
} from './gas';
import { layGrains } from './grains';
import { SHADOW, beamingNode, impactAroundNode, seenNode, shiftNode, type F, type SeenNodes, type V2, type V3, type V4 } from './optics';
import { WARM, fullness, holeSchema, picture } from './view';

/**
 * The accretion disc: a hundred thousand grains, each on its own orbit, seen as the hole bends
 * their light (optics.ts), carried and patterned as gas.ts says. Three clouds: the disc; the thin
 * second image of its underside with the photon ring, around the shadow; and the clumps that fall
 * in when a piece lands.
 */

/** Seven colours from cold to hot; where they stand is `HEAT_STOPS` in gas.ts. */
const colors = (...hex: [string, string, string, string, string, string, string]) =>
  z.tuple([zColor, zColor, zColor, zColor, zColor, zColor, zColor]).default(hex);

const schema = z.object({
  hole: holeSchema,
  /** Grains of the disc at High detail. */
  count: z.number().int().min(100).max(140_000).default(96_000),
  /** Shares of them that lie in threads, in long strands, in the soft glow between them, and inside the last stable orbit. The rest is fine dust. */
  threads: z.number().min(0).max(1).default(0.48),
  strands: z.number().min(0).max(1).default(0.22),
  glow: z.number().min(0).max(0.4).default(0.09),
  plunge: z.number().min(0).max(0.2).default(0.03),
  /** World-unit diameters on the picture plane (a pixel is about 0.21 there at 2560 x 1080). */
  size: z.number().positive().default(0.44),
  glowSize: z.number().positive().default(2.6),
  /** Light of one soft grain against a fine one, and how far it reaches along the orbit (world units at the inner edge): alone it is a faint brush stroke, not a dot. */
  glowLight: z.number().min(0).default(0.035),
  glowStreak: z.number().min(0).default(16),
  /** How far a grain is drawn out along its path at the inner edge (world units on the picture plane), as its speed blurs it. */
  streak: z.number().min(0).default(0.7),
  seed: z.number().int().default(11),
  /** Outer edge, Schwarzschild radii (the inner one is the last stable orbit, 3). */
  outer: z.number().min(4).max(20).default(9),
  /** Seconds of one turn at the inner edge; further out Kepler's law makes them longer. */
  period: z.number().positive().default(40),
  /** Seconds a grain takes to fall from the outer edge to the inner. */
  fall: z.number().positive().default(260),
  /** Half thickness against the radius, and how far eddies carry the gas (Schwarzschild radii). */
  thickness: z.number().min(0).max(0.3).default(0.022),
  turbulence: z.number().min(0).max(1).default(0.1),
  /** Size of those eddies, Schwarzschild radii, and how fast they turn over. */
  eddies: z.number().positive().default(2.4),
  eddySpeed: z.number().min(0).default(0.35),
  /** The two spiral arms: brightening of the gas as it passes through, how far they wrap, and their pace against the inner edge. */
  arms: z.number().min(0).default(0.9),
  armsWrap: z.number().default(7),
  armsSpeed: z.number().default(0.34),
  /** The knots that wind up: contrast by day and at night, and seconds of a generation. */
  knots: z.number().min(0).max(3).default(0.75),
  knotsNight: z.number().min(0).max(3).default(1.15),
  knotLife: z.number().positive().default(76),
  /** What a starving hole keeps, and how the gas comes back. */
  feed: z
    .object({
      ember: z.number().min(0).max(1).default(0.62),
      lanes: z.number().min(0).max(1).default(0.045),
      emberReach: z.number().min(3.2).max(9).default(4.5),
    })
    .prefault({}),
  /** Temperature at the inner edge, unshifted, starving and full (1 = blue; the approaching side stands a quarter higher). */
  heatNight: z.number().positive().default(0.47),
  heatDay: z.number().positive().default(1.02),
  /** Cold to hot. */
  colors: colors('#6b1206', '#d42e0d', '#ff6a20', '#ff9148', '#9a5cff', '#7f9aff', '#cfdaff'),
  /** Light of a grain at the inner edge, and how it falls outwards (a power of the radius). */
  light: z.number().min(0).default(1.5),
  lightNight: z.number().min(0).default(1.7),
  falloff: z.number().default(0.45),
  /** Doppler brightening: the power of the shift, and how it is held back. */
  beaming: z.number().min(0).max(4).default(2),
  beamingLimit: z.number().min(0).max(2).default(0.75),
  /** Share of the light sent to bloom. */
  bloom: z.number().min(0).max(1).default(0.45),
  /** The second image and the photon ring around the shadow. */
  ring: z
    .object({
      count: z.number().int().min(0).max(30_000).default(8_000),
      /** Share that are glints of the photon ring itself. */
      glints: z.number().min(0).max(1).default(0.4),
      size: z.number().positive().default(0.4),
      light: z.number().min(0).default(0.75),
      glintLight: z.number().min(0).default(1.6),
      /** Width of the photon ring against its radius. */
      width: z.number().min(0).default(0.012),
    })
    .prefault({}),
  /** A landing sends a clump of gas down from its side. */
  clump: z
    .object({
      grains: z.number().int().min(8).max(600).default(260),
      size: z.number().positive().default(0.7),
      light: z.number().min(0).default(3.4),
      /** How much paler than the disc's gas it is, being denser and hotter (0..1), and how far a grain is drawn out along its way when it has fallen (world units on the picture plane). */
      pale: z.number().min(0).max(1).default(0.4),
      streak: z.number().min(0).default(2.4),
      /** Seconds of the fall, and of the time it takes to be lost in the disc. */
      fall: z.number().positive().default(2.7),
      linger: z.number().positive().default(2.6),
      /** Where it starts and where it joins, Schwarzschild radii. */
      from: z.number().positive().default(5.8),
      to: z.number().positive().default(3.7),
    })
    .prefault({}),
  /** A clear sends a wave down the disc: where it is first seen (Schwarzschild radii; 6.4 is the edge of a wide picture), seconds from there to the inner edge, light it gives for one line and for each more. An event's `pass` sends a weak one, its `burst` lets clumps go. */
  wave: z
    .object({
      from: z.number().min(4).default(6.4),
      travel: z.number().positive().default(2.2),
      light: z.number().min(0).default(0.7),
      perLine: z.number().min(0).default(0.3),
      width: z.number().positive().default(0.9),
      /** How far it lifts the gas (times its thickness). */
      lift: z.number().min(0).default(1.4),
      /** Light of the inner edge when it arrives. */
      arrival: z.number().min(0).default(0.35),
      /** Light of the weak wave an event sends. */
      called: z.number().min(0).default(0.4),
    })
    .prefault({}),
  /** A QUAD's star reaches the disc: seconds until its gas arrives, how long the disc glows from it, and how much brighter and hotter. */
  feast: z
    .object({
      delay: z.number().min(0).default(7),
      rise: z.number().positive().default(2.6),
      fall: z.number().positive().default(8),
      light: z.number().min(0).default(0.35),
      heat: z.number().min(0).default(0.14),
    })
    .prefault({}),
});
type Params = z.infer<typeof schema>;

const linearOf = (hex: string): [number, number, number] => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};

/** Strength of a clear's feeding wave. */
export function waveStrength(lines: number, light: number, perLine: number): number {
  return light + perLine * Math.max(0, Math.min(4, lines) - 1);
}

const WAVES = 4;

export const horizonDisc: ComponentFactory<Params> = {
  type: 'horizonDisc',
  version: 1,
  description: 'An accretion disc in a hundred thousand grains, each on its own orbit, seen as a black hole bends their light; starving at night, fed through the run.',
  schema,
  async create(ctx, p) {
    const q = ctx.quality;
    const calmer = q.reducedMotion ? 0.33 : 1;
    const gas: GasSpec = { period: p.period, fall: p.fall, outer: p.outer };
    const { span } = reach(gas);
    const feed: FeedSpec = p.feed;
    const ramp: HeatColors = p.colors.map(linearOf);
    const view = picture(p.hole, q.reducedMotion);

    const u = {
      phase: floatUniform(0),
      clock: floatUniform(0),
      turned: floatUniform(0),
      whirl: floatUniform(0),
      fed: floatUniform(1),
      heatNow: floatUniform(p.heatDay),
      lightNow: floatUniform(p.light),
      knotsNow: floatUniform(p.knots),
      flare: floatUniform(0),
      feast: floatUniform(0),
      // Bindable.
      brightness: floatUniform(1),
      heat: floatUniform(1),
      thickness: floatUniform(1),
      turbulence: floatUniform(1),
      arms: floatUniform(1),
      edge: floatUniform(1),
      glints: floatUniform(1),
      speed: floatUniform(1),
    };
    const f = (x: { value: number }): F => x as unknown as F;
    const gens = [uniform(new Vector4()), uniform(new Vector4())];
    const waves = Array.from({ length: WAVES }, () => uniform(new Vector4(1000, 0, 0, 0)));

    /** A grain carried to where it is now and seen from here. Built once and shared by the hooks. */
    interface Grain {
      readonly depth: F;
      readonly r: F;
      readonly phi: F;
      readonly fallen: F;
      readonly seen: SeenNodes;
      readonly screen: V2;
      /** A step along its path, in the picture. */
      readonly along: V2;
      /** Light of the feeding waves here. */
      readonly fedLight: F;
      readonly armLight: F;
    }
    const waveWidth = float(p.wave.width);
    const feeding = (r: F, phi: F): F => {
      let sum = float(0) as unknown as F;
      for (const w of waves) sum = sum.add(feedLightNode(r, phi, w as unknown as V4, waveWidth.mul(r.mul(0.12).add(0.5)) as unknown as F)) as unknown as F;
      return sum;
    };
    const carry = (birth: F, start: F, lift: F, short: F, falling: F, stir: F, seed: F): Grain => {
      const on = orbitNode(birth, short, start, f(u.phase), gas);
      const down = plungeNode(birth, short, start.add(f(u.whirl)) as unknown as F, f(u.phase));
      const depth = mix(on.depth, down.depth, falling) as unknown as F;
      const phi0 = mix(on.phi, down.phi, falling) as unknown as F;
      const r0 = mix(on.r, down.r, falling) as unknown as F;
      const armLight = armsNode(depth, phi0, f(u.turned), p.armsWrap);
      const fedLight = feeding(r0, phi0);
      // The inner edge draws in under tension; far out nothing of it is left.
      const pull = exp(max(depth, 0).mul(-2.2)).mul(float(1).sub(f(u.edge)));
      // Eddies stand in space and the gas runs through them, so neighbours sway together.
      const c0 = cos(phi0);
      const s0 = sin(phi0);
      const at = vec3(r0.mul(c0), lift.mul(0.2).add(seed.mul(0.12)), r0.mul(s0)).div(p.eddies) as unknown as V3;
      const eddy = currents(at, f(u.clock).mul(p.eddySpeed) as unknown as F).mul(f(u.turbulence).mul(p.turbulence).mul(stir));
      const r = r0
        .mul(float(1).sub(pull))
        .add(eddy.x.mul(c0).add(eddy.z.mul(s0)).mul(r0.mul(0.12).add(0.4)))
        .sub(fedLight.mul(frameUniforms.waveMotion).mul(0.05)) as unknown as F;
      const phi = phi0.add(eddy.z.mul(c0).sub(eddy.x.mul(s0)).div(r0)) as unknown as F;
      const high = f(u.thickness).mul(p.thickness).mul(r0).mul(fedLight.mul(frameUniforms.waveMotion).mul(p.wave.lift).add(armLight.mul(0.5)).add(1));
      const h = lift.mul(high).add(eddy.y.mul(0.5)) as unknown as F;
      const seen = seenNode(r, cos(phi) as unknown as F, sin(phi) as unknown as F, h, view.tilt);
      const screen = view.screen(seen.x, seen.y);
      const ahead = phi.add(0.02);
      const next = seenNode(r, cos(ahead) as unknown as F, sin(ahead) as unknown as F, h, view.tilt);
      const along = view.screen(next.x, next.y).sub(screen) as unknown as V2;
      return { depth, r, phi, fallen: mix(on.fallen, down.fallen, falling) as unknown as F, seen, screen, along, fedLight, armLight };
    };
    /** Its light, for an image at `x`: heat, shift, beaming and how far out it is. */
    const shine = (g: Grain, x: F): V3 => {
      const s = shiftNode(g.r, x, view.tilt.sin);
      const hot = f(u.heatNow)
        .mul(f(u.heat))
        .mul(g.armLight.mul(0.07).add(g.fedLight.mul(frameUniforms.waveLight).mul(0.12)).add(f(u.flare).mul(0.1)).add(1));
      const t = hot.mul(exp(max(g.depth, 0).mul(-0.75))).mul(s) as unknown as F;
      const strength = exp(g.depth.mul(-p.falloff)).mul(beamingNode(s, p.beaming, p.beamingLimit));
      return heatColorNode(t, ramp).mul(strength) as unknown as V3;
    };
    const near = (depth: F): F => exp(depth.mul(depth).mul(-14)) as unknown as F;

    // --- The disc -----------------------------------------------------------------------------
    const count = scaledCount(p.count, q.detail, q.particles);
    const full = fullness(p.count, count);
    const grains = layGrains({ count, outer: p.outer, threads: p.threads, strands: p.strands, glow: p.glow, plunge: p.plunge, size: p.size * full, glowSize: p.glowSize * full, seed: p.seed });
    let known: Grain | null = null;
    const grainOf = (d: DotNodes): Grain => (known ??= carry(d.home.x as unknown as F, d.home.y as unknown as F, d.home.z as unknown as F, d.extra.x as unknown as F, d.extra.y as unknown as F, d.extraB.y as unknown as F, d.seed));
    /** Alight: enough gas has come this far, it is not just being born or gone, and the shadow does not cover it. */
    const alight = (g: Grain, wake: F, falling: F): F => {
      const share = mix(abundanceNode(max(g.depth, 0) as unknown as F, f(u.fed), span, feed), f(u.fed).mul(0.45).add(0.35), falling);
      const there = smoothstep(0, 0.05, share.mul(1.05).sub(wake));
      const born = smoothstep(0, 0.24, g.fallen).mul(float(1).sub(smoothstep(0.985, 1, g.fallen)));
      const clear = max(step(0, g.seen.toward), smoothstep(SHADOW - 0.03, SHADOW + 0.05, g.seen.b));
      return there.mul(born).mul(clear) as unknown as F;
    };
    const disc = dotCloud({
      name: 'disc:particles',
      positions: grains.home,
      sizes: grains.sizes,
      extra: grains.kind,
      extraB: grains.wake,
      seed: p.seed,
      bloom: p.bloom,
      renderOrder: -12,
      haze: { color: '#000000', density: 1e-6 },
      position: (d) => view.place(grainOf(d).screen),
      stretch: (d) => {
        const g = grainOf(d);
        // `along` is a step of the same angle everywhere; Kepler's angular speed makes it a speed.
        const pace = mix(exp(max(g.depth, 0).mul(-1.5)).mul(p.streak), float(p.glowStreak), d.extra.z);
        return view.across(g.along).mul(pace) as unknown as V3;
      },
      scale: (d) => {
        const g = grainOf(d);
        const on = alight(g, d.extraB.x as unknown as F, d.extra.y as unknown as F);
        // Soft grains are narrow at the inner edge, or they would blur it.
        const wide = mix(float(1), smoothstep(0, 0.5, g.depth).mul(0.6).add(0.4), d.extra.z);
        return on.mul(g.fedLight.mul(0.18).add(1)).mul(wide).mul(step(0.004, on)) as unknown as F;
      },
      light: (d) => {
        const g = grainOf(d);
        const soft = d.extra.z;
        const speed = orbitSpeedNode(g.depth, p.period);
        const n = knotsNode(g.depth, g.phi, speed, gens as unknown as V4[]);
        const knots = exp(n.sub(0.35).mul(f(u.knotsNow)).mul(float(1).sub(soft.mul(0.45)))).min(3.4);
        const lit = knots
          .add(g.armLight.mul(f(u.arms).mul(p.arms)))
          .add(g.fedLight.mul(frameUniforms.waveLight))
          .add(f(u.flare).mul(near(g.depth)).mul(1.3));
        const own = d.extra.w.mul(mix(float(1), f(u.fed).mul(0.75).add(0.25).mul(p.glowLight), soft));
        const wave = f(u.brightness).mul(f(u.lightNow)).mul(f(u.feast).mul(p.feast.light).add(1));
        return shine(g, g.seen.x).mul(lit).mul(own).mul(wave).mul(view.calm(g.screen)) as unknown as V3;
      },
    });
    await Promise.resolve();

    // --- The second image and the photon ring ----------------------------------------------------
    const ringCount = Math.max(1, scaledCount(p.ring.count, q.detail, q.particles));
    const rand = seeded(p.seed * 13 + 5);
    const ringHome = new Float32Array(ringCount * 3);
    const ringKind = new Float32Array(ringCount * 4);
    const ringWake = new Float32Array(ringCount * 4);
    const ringSizes = new Float32Array(ringCount);
    for (let i = 0; i < ringCount; i++) {
      const glint = rand() < p.ring.glints;
      ringHome.set([rand(), Math.PI * 2 * rand(), (rand() + rand() + rand() - 1.5) * 1.2], i * 3);
      // (short, glint, own light, offset from the ring) and (wake, glint rate, glint phase, -).
      const off = (rand() + rand() - 1) * (rand() < 0.75 ? 1 : 3.2);
      ringKind.set([rand() < 0.35 ? 2 : 4, glint ? 1 : 0, 0.35 + 0.9 * rand() ** 2, off], i * 4);
      ringWake.set([rand(), 0.25 + 1.1 * rand(), rand() * 40, 0], i * 4);
      ringSizes[i] = p.ring.size * full * (0.75 + 0.5 * rand());
    }
    interface RingGrain {
      readonly g: Grain;
      readonly x: F;
      readonly screen: V2;
    }
    let knownRing: RingGrain | null = null;
    const ringOf = (d: DotNodes): RingGrain => {
      if (knownRing) return knownRing;
      const g = carry(d.home.x as unknown as F, d.home.y as unknown as F, d.home.z as unknown as F, d.extra.x as unknown as F, float(0) as unknown as F, float(0.6) as unknown as F, d.seed);
      // Round the other side: opposite the first image, close to the shadow.
      const b2 = impactAroundNode(g.r, acos(g.seen.toward.clamp(-1, 1)) as unknown as F);
      const back = b2.div(max(g.seen.b, 1e-3)).negate();
      // A glint runs with the light itself around the ring.
      const turn = d.home.y.add(f(u.clock).mul(d.extraB.y.sub(0.8)).mul(0.05));
      const b = float(SHADOW).mul(d.extra.w.mul(p.ring.width).add(1.006));
      const glint = d.extra.y;
      const x = mix(g.seen.x.mul(back), cos(turn).mul(b), glint) as unknown as F;
      const y = mix(g.seen.y.mul(back), sin(turn).mul(b), glint) as unknown as F;
      return (knownRing = { g, x, screen: view.screen(x, y) });
    };
    const ring = dotCloud({
      name: 'photon-ring:particles',
      positions: ringHome,
      sizes: ringSizes,
      extra: ringKind,
      extraB: ringWake,
      seed: p.seed + 1,
      bloom: p.bloom,
      renderOrder: -11,
      haze: { color: '#000000', density: 1e-6 },
      position: (d) => view.place(ringOf(d).screen),
      scale: (d) => {
        const { g } = ringOf(d);
        const on = alight({ ...g, seen: { ...g.seen, toward: float(1) as unknown as F } }, d.extraB.x as unknown as F, float(0) as unknown as F);
        return mix(on.mul(step(0.004, on)), float(1), d.extra.y) as unknown as F;
      },
      light: (d) => {
        const { g, x, screen } = ringOf(d);
        const glint = d.extra.y;
        const under = shine(g, x).mul(p.ring.light).mul(g.fedLight.mul(frameUniforms.waveLight).add(0.8));
        // The photon ring takes the colour of the inner edge on its own side.
        const edge: Grain = { ...g, depth: float(0.03) as unknown as F, r: float(3.1) as unknown as F };
        const spark = max(sin(f(u.clock).mul(d.extraB.y).add(d.extraB.z)), 0).pow(9);
        const twinkle = spark.mul(f(u.glints)).mul(f(u.flare).add(1)).add(0.1);
        const light = mix(under, shine(edge, x).mul(p.ring.glintLight).mul(twinkle), glint);
        return light.mul(d.extra.z).mul(f(u.brightness)).mul(f(u.lightNow)).mul(view.calm(screen)) as unknown as V3;
      },
    });

    // --- The clumps ----------------------------------------------------------------------------
    const clumps = new Clumps({ ...p.clump, period: p.period, calmer });
    const lumps = clumps.lay(Math.max(12, Math.round(p.clump.grains * Math.min(1.4, scaledCount(100, q.detail, q.particles) / 100))), p.clump.size, p.seed + 7);
    const slots = clumps.slots.map((s) => uniform(s));
    const pale = uniform(new Color('#fff1de')) as unknown as V3;
    let knownClump: { r: F; seen: SeenNodes; screen: V2; along: V2; light: F; depth: F; fallen: F } | null = null;
    const clumpOf = (d: DotNodes): NonNullable<typeof knownClump> => {
      if (knownClump) return knownClump;
      // Which slot this grain belongs to: the sum over all, only one of which counts.
      let slot = vec3(-1, 0, 0) as unknown as V3;
      let bright = float(0) as unknown as F;
      slots.forEach((s, i) => {
        const mine = step(i - 0.5, d.extraB.x).mul(step(d.extraB.x, i + 0.5));
        slot = mix(slot, s.xyz, mine) as unknown as V3;
        bright = mix(bright, s.w, mine) as unknown as F;
      });
      const c = clumpNode(slot.x as unknown as F, slot.y as unknown as F, d.extra, slot.z as unknown as F, clumps.spec);
      const high = d.home.z.mul(c.r).mul(p.thickness).mul(1.2) as unknown as F;
      const seen = seenNode(c.r, cos(c.phi) as unknown as F, sin(c.phi) as unknown as F, high, view.tilt);
      const ahead = c.phi.add(0.02);
      const next = seenNode(c.r, cos(ahead) as unknown as F, sin(ahead) as unknown as F, high, view.tilt);
      const screen = view.screen(seen.x, seen.y);
      return (knownClump = { r: c.r, seen, screen, along: view.screen(next.x, next.y).sub(screen) as unknown as V2, light: c.light.mul(bright) as unknown as F, depth: c.depth, fallen: c.fallen });
    };
    const lump = dotCloud({
      name: 'clumps:particles',
      positions: lumps.home,
      sizes: lumps.sizes,
      extra: lumps.along,
      extraB: lumps.slot,
      seed: p.seed + 2,
      bloom: p.bloom,
      renderOrder: -10,
      haze: { color: '#000000', density: 1e-6 },
      position: (d) => view.place(clumpOf(d).screen),
      stretch: (d) => view.across(clumpOf(d).along).mul(clumpOf(d).fallen).mul(d.extra.w.mul(5).add(1)).mul(p.clump.streak) as unknown as V3,
      scale: (d) => step(0.002, clumpOf(d).light) as unknown as F,
      light: (d) => {
        const c = clumpOf(d);
        const s = shiftNode(c.r, c.seen.x, view.tilt.sin);
        const t = max(f(u.heatNow).mul(f(u.heat)), 0.62).mul(exp(c.depth.mul(-0.75))).mul(s).mul(1.12) as unknown as F;
        return mix(heatColorNode(t, ramp), pale, p.clump.pale).mul(beamingNode(s, p.beaming * 0.6, p.beamingLimit)).mul(c.light).mul(p.clump.light).mul(f(u.brightness)).mul(view.calm(c.screen)) as unknown as V3;
      },
    });

    const group = new Group();
    group.name = 'horizon-disc';
    group.add(disc.object, ring.object, lump.object);

    // --- Once a frame ----------------------------------------------------------------------------
    const start = { at: -1000, strength: 0, side: 0, landed: true };
    const running = Array.from({ length: WAVES }, () => ({ ...start }));
    const gen: Generation = { age: 0, weight: 0, a: 0, b: 0 };
    let clock = 140;
    let stirred = 0;
    let turned = 0;
    let fed = -1;
    // The inner edge brightens over a third of a second and lets go over two.
    const flare = new Answer(0.3, 1.5, 1.6);
    // The last three stars that reached the disc: it keeps glowing from one while the next is on its way.
    const feasts = [-1000, -1000, -1000];
    let now = 0;
    let present = true;
    let rows = 0;
    let waveCount = 0;

    const update = (frame: EnvFrame): void => {
      const dt = Math.min(0.1, Math.max(0, frame.dt));
      now += dt;
      const orbital = dt * u.speed.value * calmer;
      clock += orbital;
      stirred += dt * (0.6 + 0.4 * u.turbulence.value) * calmer;
      turned += orbital * orbitSpeed(3, p.period) * p.armsSpeed;
      view.update(frame.time);
      const aim = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
      fed = fed < 0 ? aim : fed + (aim - fed) * (1 - Math.exp(-dt / 1.6));
      u.phase.value = (clock / p.fall) % 1;
      u.clock.value = stirred;
      u.turned.value = turned % (Math.PI * 2);
      // What falls in turns at its own pace, so it needs its own whole turns.
      u.whirl.value = (turned * 0.55) % (Math.PI * 2);
      u.fed.value = fed;
      const feast = feasting(now, feasts, p.feast.rise, p.feast.fall) * frameUniforms.worldEvents.value;
      u.feast.value = feast;
      const hot = Math.pow(fed, 0.75);
      u.heatNow.value = (p.heatNight + (p.heatDay - p.heatNight) * hot) * (1 + p.feast.heat * feast);
      u.lightNow.value = p.lightNight + (p.light - p.lightNight) * fed;
      u.knotsNow.value = p.knotsNight + (p.knots - p.knotsNight) * fed;
      for (let i = 0; i < 2; i++) packGeneration(generation(i as 0 | 1, clock, p.knotLife, gen), (gens[i] as { value: Vector4 }).value);
      for (let i = 0; i < WAVES; i++) {
        const w = running[i] as typeof start;
        const t = now - w.at;
        const v = (waves[i] as { value: Vector4 }).value;
        if (t < 0 || t > p.wave.travel + 1.6) {
          v.set(1000, 0, 0, 0);
          continue;
        }
        const late = Math.max(0, t - p.wave.travel) / 1.6;
        const early = Math.min(1, t / 0.35);
        v.set(feedFront(t, p.wave.from, p.wave.travel), w.strength * early * (1 - late) * (1 - late), w.side, 0);
        if (!w.landed && t >= p.wave.travel * 0.96) {
          w.landed = true;
          flare.give(p.wave.arrival * w.strength * frameUniforms.flashLimit.value);
        }
      }
      u.flare.value = flare.update(dt);
      clumps.update(dt, frameUniforms.flashLimit.value);
      lump.object.visible = present && (clumps.any || now < WARM);
    };

    /** Sends a feeding wave down the disc, in the slot of the oldest. */
    const feedWave = (strength: number): void => {
      const w = running[waveCount++ % WAVES] as typeof start;
      w.at = now;
      w.strength = strength;
      w.side = Math.PI * (0.15 + 1.3 * waveCount);
      w.landed = false;
    };
    const onGameEvent = (e: StageGameEvent): void => {
      if (e.kind === 'hardDrop') rows = e.rows;
      else if (e.kind === 'lock') {
        clumps.drop(e.column ?? 5, rows);
        rows = 0;
      } else if (e.kind === 'clear') {
        feedWave(waveStrength(e.perfectClear ? 4 : e.lines, p.wave.light, p.wave.perLine));
        if (e.lines >= 4 || e.perfectClear) {
          feasts.shift();
          feasts.push(now + p.feast.delay);
        }
      } else if (e.kind === 'levelUp') flare.give(0.25 * frameUniforms.flashLimit.value);
    };

    return {
      object: group,
      reactive: {
        brightness: u.brightness,
        heat: u.heat,
        thickness: u.thickness,
        turbulence: u.turbulence,
        arms: u.arms,
        edge: u.edge,
        glints: u.glints,
        speed: u.speed,
        density: disc.reactive.density,
      },
      update,
      onGameEvent,
      onCall(call) {
        if (call.action === 'pass') feedWave(p.wave.called * call.strength);
        else if (call.action === 'burst') {
          const n = Math.min(3, Math.max(1, Math.round(Number(call.params.count) || 1)));
          for (let i = 0; i < n; i++) clumps.drop(rand() * 10, 8 * rand());
        }
      },
      setPresence(v) {
        disc.setPresence(v);
        ring.setPresence(v);
        lump.setPresence(v);
        present = v > 1e-3;
      },
      dispose() {
        disc.dispose();
        ring.dispose();
        lump.dispose();
      },
    };
  },
};

/** Kepler's speed at a depth, in the shader. */
function orbitSpeedNode(depth: F, period: number): F {
  return exp(max(depth, 0).mul(-1.5)).mul((Math.PI * 2) / period) as unknown as F;
}
