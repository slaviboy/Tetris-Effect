import { Noise2, seeded } from '@prismfall/sdk';
import { LAST_STABLE } from './optics';

/**
 * The grains of the disc as they are born. Scattered evenly they would read as noise; gas that has
 * been sheared for an age lies in threads. So most grains are laid out along arcs, bright at the
 * head and thinning towards the tail, the arcs themselves crowded into ringlets with gaps between
 * them, and only the rest fills in evenly. The fall through the disc (gas.ts) does the rest: it
 * draws every arc out as it carries it in.
 */
export interface GrainsSpec {
  readonly count: number;
  /** Outer edge of the disc, Schwarzschild radii. */
  readonly outer: number;
  /** Share of the grains that lie in threads. */
  readonly threads: number;
  /** Share of the grains in a few long strands that reach far around the hole. */
  readonly strands: number;
  /** Share of the grains that are large, faint and soft: the glow of the gas between the threads. */
  readonly glow: number;
  /** Share of the grains falling inside the last stable orbit. */
  readonly plunge: number;
  /** World-unit diameter of a grain, and of a soft one. */
  readonly size: number;
  readonly glowSize: number;
  readonly seed: number;
}

export interface Grains {
  readonly count: number;
  /** Where in its fall it stands at clock 0 (0..1), its starting azimuth, its height over the plane (standard deviations). */
  readonly home: Float32Array;
  readonly sizes: Float32Array;
  /** (short, falling, soft, light): how many times shorter its fall is than the longest; 1 inside the last stable orbit; 1 for a soft one; its own brightness. */
  readonly kind: Float32Array;
  /** (wake, stir, -, -): the share of gas in the disc at which it lights up; how far the turbulence carries it. */
  readonly wake: Float32Array;
}

/** Falls that start at the outer edge, half way in and three quarters in (by the logarithm of the radius): the inner disc is the densest. */
const FALLS = [
  { short: 1, share: 0.54 },
  { short: 2, share: 0.27 },
  { short: 4, share: 0.19 },
] as const;

const TAU = Math.PI * 2;

export function layGrains(o: GrainsSpec): Grains {
  const count = Math.max(1, Math.floor(o.count));
  const rand = seeded(o.seed);
  const noise = new Noise2(o.seed * 7 + 3);
  const home = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const kind = new Float32Array(count * 4);
  const wake = new Float32Array(count * 4);
  const span = Math.log(o.outer / LAST_STABLE);
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - rand() * 0.9999)) * Math.cos(TAU * rand());
  let n = 0;
  const put = (birth: number, start: number, lift: number, size: number, short: number, falling: number, soft: number, light: number, wakes: number, stir: number): void => {
    if (n >= count) return;
    home[n * 3] = birth - Math.floor(birth);
    home[n * 3 + 1] = start;
    home[n * 3 + 2] = lift;
    sizes[n] = size;
    kind.set([short, falling, soft, light], n * 4);
    wake.set([wakes, stir, 0, 0], n * 4);
    n++;
  };
  const fallOf = (): number => {
    const r = rand();
    return r < FALLS[0].share ? 1 : r < FALLS[0].share + FALLS[1].share ? 2 : 4;
  };
  /** Ringlets: where threads crowd, along the fall. */
  const ringlet = (short: number): number => {
    for (let k = 0; k < 24; k++) {
      const s = rand();
      const v = noise.fbm(s * 13 + short * 31, short * 5.7, 3) * 1.5 + noise.get(s * 47, short * 11.3) * 0.35;
      if (rand() < 0.42 + v) return s;
    }
    return rand();
  };

  // Threads, and a few strands that go far around. A thread must be fine and its grains close, or a
  // few hundred of them on top of each other are noise again: about a grain for every 3 pixels of
  // its length, one or two across, and dark between.
  const lay = (budget: number, strand: boolean): void => {
    const until = Math.min(count, n + Math.floor(budget));
    while (n < until) {
      const short = strand ? (rand() < 0.7 ? 1 : 2) : fallOf();
      const s = ringlet(short);
      const r = LAST_STABLE * Math.exp((span / short) * (1 - s));
      // Length along the orbit in Schwarzschild radii, and the grains it takes to draw it.
      const length = strand ? 7 + 15 * rand() : 0.8 + 4.2 * rand() ** 1.6;
      const arc = Math.min(TAU * 0.92, length / r);
      const grains = Math.round(12 + length * (strand ? 78 : 62) * (0.75 + 0.5 * rand()));
      // Spread in the logarithm of the radius; the difference in speed turns it into length.
      const width = ((strand ? 0.0016 : 0.0009) + 0.0032 * rand() ** 2) * (short / span);
      const pitch = (0.003 + 0.009 * rand()) * arc * short;
      const start = TAU * rand();
      const bright = Math.exp(gauss() * 0.55) * (strand ? 0.9 : 1);
      const wakes = rand();
      const lift = gauss() * 0.9;
      const big = rand() < 0.22 ? 1.25 : 1;
      for (let i = 0; i < grains && n < until; i++) {
        // 0 at the head, which leads; grains crowd there.
        const a = rand() ** 1.25;
        const light = bright * (1 - a) ** 0.5 * (0.6 + 0.65 * rand());
        const size = o.size * big * (0.78 + 0.4 * rand() + (rand() < 0.05 ? 0.8 * rand() + 0.35 : 0));
        put(s - pitch * a + gauss() * width, start - arc * a, lift + gauss() * 0.06, size, short, 0, 0, light, Math.min(0.999, Math.max(0, wakes + gauss() * 0.04)), 0.9 + 0.2 * rand());
      }
    }
  };
  lay(count * o.strands, true);
  lay(count * o.threads, false);

  // Three streams that run from the edge into the hole.
  const falling = Math.min(count, n + Math.floor(count * o.plunge));
  while (n < falling) {
    const stream = Math.floor(rand() * 3);
    const spread = gauss() * (rand() < 0.7 ? 0.05 : 0.3);
    put(rand(), (stream / 3) * TAU + spread, gauss() * 0.5, o.size * (0.7 + 0.4 * rand()), 4, 1, 0, 0.5 + 0.9 * rand() ** 2, rand() * 0.55, 0.3);
  }

  // The glow of the gas, only where it is dense: far out, soft dots would hang apart like lamps.
  const soft = Math.min(count, n + Math.floor(count * o.glow));
  while (n < soft) {
    const short = rand() < 0.55 ? 2 : 4;
    put(ringlet(short), TAU * rand(), gauss() * 0.8, o.glowSize * (0.55 + 0.9 * rand()), short, 0, 1, 0.6 + 0.8 * rand(), rand(), 1);
  }

  // Everything else lies evenly, a fine dust between the threads.
  while (n < count) {
    put(rand(), TAU * rand(), gauss(), o.size * (0.62 + 0.4 * rand()), fallOf(), 0, 0, 0.22 + 0.5 * rand() ** 2, rand(), 0.8 + 0.6 * rand());
  }
  return { count, home, sizes, kind, wake };
}
