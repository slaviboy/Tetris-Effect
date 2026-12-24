import { Color } from 'three/webgpu';
import { float, fract, length, max, min, mix, pow, sin, smoothstep, sqrt } from 'three/tsl';
import { Noise2, clearFront, dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, zColor, type ComponentFactory, type EnvFrame, type StageGameEvent } from '@prismfall/sdk';
import { Answer } from './gas';
import { lensed, lensedNode, type F, type V2, type V3 } from './optics';
import { DEG, holeSchema, picture } from './view';

/**
 * The sky behind the hole: stars, the Milky Way and one far spiral galaxy, all dots of one cloud,
 * drifting slowly along the band. None of them is seen where it is: the hole bends their light
 * (optics.ts, `lensed`), so a star that drifts towards it slows, slides aside around the shadow and
 * brightens as it goes, and the galaxy, passing behind, is drawn out into arcs. Stars are what a
 * starving hole is seen by; when the disc is fed its light drowns them.
 *
 * Source places are in Schwarzschild radii on a strip along the band: (a, c), a along it and c
 * across. The strip closes on itself out of sight.
 */
const schema = z.object({
  hole: holeSchema,
  /** Dots at High detail: single stars, the Milky Way's, the galaxy's. */
  stars: z.number().int().min(0).max(60_000).default(6_500),
  band: z.number().int().min(0).max(60_000).default(13_600),
  galaxy: z.number().int().min(0).max(20_000).default(3_600),
  seed: z.number().int().default(23),
  /** World-unit diameter of a common star on the picture plane, and of the largest. */
  size: z.number().positive().default(0.34),
  sizeLarge: z.number().positive().default(1.5),
  /** Light of the stars, the band and the galaxy at night, and the share of it left by day. */
  starLight: z.number().min(0).default(1.15),
  bandLight: z.number().min(0).default(1.05),
  galaxyLight: z.number().min(0).default(1.3),
  day: z.number().min(0).max(1).default(0.34),
  /** Einstein radius of the hole (Schwarzschild radii): no star is seen inside it. */
  ring: z.number().positive().default(2.95),
  /** Most a star can brighten near the ring. */
  brightest: z.number().min(1).default(2.6),
  /** Direction of the band (degrees above the horizontal), its half width, and how far the hole wanders across it. */
  angle: z.number().default(25),
  width: z.number().positive().default(0.56),
  sway: z.number().min(0).default(0.9),
  swayPeriod: z.number().positive().default(310),
  /** Drift along the band, Schwarzschild radii a second (below 0 to the left). */
  drift: z.number().default(-0.034),
  /** The galaxy's place at the start (along and across the band), its radius, the lean of its disc and its turn on the sky (degrees). */
  galaxyAt: z.tuple([z.number(), z.number()]).default([5.6, -0.55]),
  galaxyRadius: z.number().positive().default(0.85),
  galaxyLean: z.number().default(58),
  galaxyTurn: z.number().default(-32),
  white: zColor.default('#dfe6ff'),
  blue: zColor.default('#86a4ff'),
  gold: zColor.default('#ffc487'),
  rose: zColor.default('#d98bff'),
  /** How strongly the clear front lights the stars it reaches. */
  clearWave: z.number().min(0).default(1.6),
  /** How far a clear widens the ring (share): the hole is a little heavier. */
  heavier: z.number().min(0).max(0.3).default(0.035),
  bloom: z.number().min(0).max(1).default(0.25),
});
type Params = z.infer<typeof schema>;

/** Half length and half height of the strip of sky (Schwarzschild radii). */
export const STRIP = { along: 8.6, across: 6.6 } as const;

/** Where a star at (a, c) of the strip stands after `drifted` along it, before the hole bends its light. */
export function drifted(a: number, by: number): number {
  const w = STRIP.along * 2;
  const x = (a + by + STRIP.along) / w;
  return (x - Math.floor(x)) * w - STRIP.along;
}

/** Where it is seen: `offset` is how far the band's middle stands from the hole, `angle` its direction in radians. */
export function starSeen(a: number, c: number, by: number, offset: number, angle: number, ring: number): { x: number; y: number } {
  const u = drifted(a, by);
  const v = c + offset;
  const x = u * Math.cos(angle) - v * Math.sin(angle);
  const y = u * Math.sin(angle) + v * Math.cos(angle);
  const beta = Math.max(1e-4, Math.hypot(x, y));
  const k = lensed(beta, ring) / beta;
  return { x: x * k, y: y * k };
}

/** `starSeen` in the shader; `heavy` widens the ring for a moment (1 = as it is). `beta` is how far from the hole the star really stands. */
export function starNode(a: F, c: F, by: F, offset: F, angle: number, ring: number, heavy: F): { x: F; y: F; beta: F } {
  const w = STRIP.along * 2;
  const u = fract(a.add(by).add(STRIP.along).div(w)).mul(w).sub(STRIP.along);
  const v = c.add(offset);
  const x = u.mul(Math.cos(angle)).sub(v.mul(Math.sin(angle)));
  const y = u.mul(Math.sin(angle)).add(v.mul(Math.cos(angle)));
  const beta = max(sqrt(x.mul(x).add(y.mul(y))), 1e-3) as unknown as F;
  const k = lensedNode(beta.div(heavy) as unknown as F, ring).mul(heavy).div(beta);
  return { x: x.mul(k) as unknown as F, y: y.mul(k) as unknown as F, beta };
}

export interface SkyDots {
  readonly count: number;
  /** (a, c, light). */
  readonly home: Float32Array;
  readonly sizes: Float32Array;
  readonly colors: Float32Array;
  /** (layer: 0 star, 1 band, 2 galaxy; depth for the clear front 0..1; pulse rate; -). */
  readonly kind: Float32Array;
}

/** Lays out the sky. The band has a bright heart, clumps and dark rifts; the galaxy two arms and a warm core. */
export function laySky(p: Pick<Params, 'seed' | 'size' | 'sizeLarge' | 'width' | 'galaxyAt' | 'galaxyRadius' | 'galaxyLean' | 'galaxyTurn' | 'white' | 'blue' | 'gold' | 'rose'>, stars: number, band: number, galaxy: number): SkyDots {
  const count = Math.max(1, stars + band + galaxy);
  const rand = seeded(p.seed);
  const noise = new Noise2(p.seed + 90);
  const home = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const kind = new Float32Array(count * 4);
  const white = new Color(p.white);
  const blue = new Color(p.blue);
  const gold = new Color(p.gold);
  const rose = new Color(p.rose);
  const c = new Color();
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - rand() * 0.9999)) * Math.cos(2 * Math.PI * rand());
  let n = 0;
  const put = (a: number, y: number, light: number, size: number, layer: number): void => {
    home.set([a, y, light], n * 3);
    sizes[n] = size;
    colors.set([c.r, c.g, c.b], n * 3);
    kind.set([layer, rand(), 0.1 + 0.5 * rand(), 0], n * 4);
    n++;
  };
  for (let i = 0; i < stars; i++) {
    // Few bright, many faint: the brightness of stars follows a power law.
    const m = Math.min(1, 0.12 * (1 - rand()) ** -0.62);
    const h = rand();
    c.copy(white).lerp(blue, h < 0.55 ? 0.7 * rand() : 0.1).lerp(gold, h > 0.82 ? 0.85 : 0);
    put((rand() * 2 - 1) * STRIP.along, (rand() * 2 - 1) * STRIP.across, 0.3 + 1.5 * m, p.size + (p.sizeLarge - p.size) * m ** 2.2, 0);
  }
  for (let i = 0; i < band; i++) {
    let a = 0;
    let y = 0;
    // Dust lies along the middle in long torn lanes; dots are sparse there, and crowd beside them.
    for (let k = 0; k < 14; k++) {
      a = (rand() * 2 - 1) * STRIP.along;
      const swollen = 1 + 0.5 * Math.exp(-(((a - 1.6) / 2.2) ** 2));
      y = gauss() * p.width * swollen * (rand() < 0.24 ? 1.9 : 0.8);
      const lane = Math.exp(-(((y - 0.16 * Math.sin(a * 0.9)) / 0.3) ** 2));
      const rift = lane * (0.55 + noise.fbm(a * 1.7, y * 3.4 + 7, 3)) + 0.5 * Math.max(0, noise.fbm(a * 0.9 + 31, y * 2.1, 3));
      if (rand() > rift * 1.25 - 0.1 && rand() < 0.5 + 0.5 * swollen - 0.28 * Math.abs(a / STRIP.along)) break;
    }
    const heart = Math.exp(-((y / (p.width * 0.75)) ** 2));
    c.copy(blue).lerp(white, 0.35 + 0.4 * rand()).lerp(gold, heart * 0.55 * rand()).lerp(rose, rand() < 0.1 ? 0.6 : 0);
    put(a, y, (0.35 + 0.75 * rand() ** 2) * (0.55 + 0.65 * heart), p.size * (0.75 + 0.5 * rand()), 1);
  }
  const lean = Math.cos(p.galaxyLean * DEG);
  const turn = p.galaxyTurn * DEG;
  for (let i = 0; i < galaxy; i++) {
    const core = rand() < 0.3;
    // Two arms, logarithmic spirals, with their stars spread about them.
    const t = core ? Math.abs(gauss()) * 0.13 : 0.08 + 0.92 * rand() ** 0.8;
    const arm = (i % 2) * Math.PI + 3.9 * Math.log(0.12 + t) + gauss() * (rand() < 0.75 ? 0.24 : 0.9);
    const x = p.galaxyRadius * t * Math.cos(core ? rand() * 2 * Math.PI : arm);
    const y0 = p.galaxyRadius * t * Math.sin(core ? rand() * 2 * Math.PI : arm);
    const y = y0 * lean + (core ? gauss() * 0.03 * p.galaxyRadius : 0);
    c.copy(core ? gold : blue).lerp(white, 0.25 + 0.35 * rand()).lerp(rose, !core && rand() < 0.12 ? 0.7 : 0);
    put(p.galaxyAt[0] + x * Math.cos(turn) - y * Math.sin(turn), p.galaxyAt[1] + x * Math.sin(turn) + y * Math.cos(turn), (core ? 0.75 : 0.95 - 0.5 * t) * (0.45 + 0.8 * rand()), p.size * (0.7 + 0.45 * rand()), 2);
  }
  return { count, home, sizes, colors, kind };
}

export const horizonSky: ComponentFactory<Params> = {
  type: 'horizonSky',
  version: 1,
  description: 'Stars, the Milky Way and a far galaxy, drifting behind a black hole that bends their light around itself.',
  schema,
  create(ctx, p) {
    const q = ctx.quality;
    const view = picture(p.hole, q.reducedMotion);
    const calmer = q.reducedMotion ? 0.33 : 1;
    const scaled = (n: number): number => (n > 0 ? scaledCount(n, q.detail, q.particles) : 0);
    const dots = laySky(p, scaled(p.stars), scaled(p.band), scaled(p.galaxy));
    const u = { by: floatUniform(0), offset: floatUniform(0), ring: floatUniform(1), night: floatUniform(1), clock: floatUniform(0), glint: floatUniform(1), stars: floatUniform(1) };
    const f = (x: { value: number }): F => x as unknown as F;
    const angle = p.angle * DEG;
    let known: { screen: V2; beta: F } | null = null;
    const cloud = dotCloud({
      name: 'sky:particles',
      positions: dots.home,
      sizes: dots.sizes,
      colors: dots.colors,
      extra: dots.kind,
      seed: p.seed,
      bloom: p.bloom,
      renderOrder: -16,
      haze: { color: '#000000', density: 1e-6 },
      position: (d) => {
        const s = starNode(d.home.x as unknown as F, d.home.y as unknown as F, f(u.by), f(u.offset), angle, p.ring, f(u.ring));
        known = { beta: s.beta, screen: view.sky(s.x, s.y) };
        return view.place(known.screen, p.hole.distance * 1.12);
      },
      light: (d) => {
        const { beta, screen } = known as { screen: V2; beta: F };
        const v = beta.div(p.ring);
        const gain = min(v.mul(v).add(2).div(v.mul(sqrt(v.mul(v).add(4)))), p.brightest);
        const layer = d.extra.x;
        const band = smoothstep(0.5, 0.6, layer);
        const galaxy = smoothstep(1.5, 1.6, layer);
        const own = mix(mix(float(p.starLight), float(p.bandLight), band), float(p.galaxyLight), galaxy);
        // A few stars swell and sink at a time, each at its own pace.
        const pulse = pow(max(sin(f(u.clock).mul(d.extra.z).add(d.seed.mul(60))), 0), 14).mul(f(u.glint)).mul(0.9);
        // The clear front reaches the stars one after another, as if each hung at its own depth.
        const reached = clearFront(view.place(screen, d.extra.y.mul(d.extra.y).mul(700).add(70) as unknown as F));
        const lit = own.mul(d.home.z).mul(gain).mul(pulse.add(1)).mul(reached.mul(p.clearWave).add(1));
        return d.color.mul(lit).mul(f(u.night)).mul(f(u.stars)).mul(view.calm(screen)) as unknown as V3;
      },
      // Nothing of the sky lies where the band is cut off, but the far corners thin out softly.
      scale: () => float(1).sub(smoothstep(9.2, 10.4, length((known as { screen: V2 }).screen).div(Math.tan(p.hole.radius * DEG)))) as unknown as F,
    });

    let by = 0;
    let clock = 0;
    let fed = -1;
    // The hole gains weight within a fifth of a second and settles over the next two.
    const weight = new Answer(0.2, 1.4);
    return {
      object: cloud.object,
      reactive: { brightness: cloud.reactive.brightness, stars: u.stars, glint: u.glint, density: cloud.reactive.density },
      update(frame: EnvFrame) {
        const dt = Math.min(0.1, Math.max(0, frame.dt));
        clock += dt * calmer;
        by = (by + dt * p.drift * calmer) % (STRIP.along * 2);
        view.update(frame.time);
        const aim = Math.min(1, Math.max(0, frame.game.daylight ?? 1));
        fed = fed < 0 ? aim : fed + (aim - fed) * (1 - Math.exp(-dt / 1.6));
        u.by.value = by;
        u.offset.value = p.sway * Math.sin((2 * Math.PI * clock) / p.swayPeriod + 0.5);
        u.clock.value = clock;
        u.night.value = 1 + (p.day - 1) * fed;
        u.ring.value = 1 + p.heavier * weight.update(dt) * frameUniforms.waveMotion.value;
      },
      onGameEvent(e: StageGameEvent) {
        if (e.kind !== 'clear') return;
        weight.raise(e.perfectClear ? 2 : 0.5 + 0.375 * e.lines);
      },
      setPresence: cloud.setPresence,
      dispose: cloud.dispose,
    };
  },
};
