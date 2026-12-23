import { describe, expect, it } from 'vitest';
import { horizonDisc } from './disc';
import { HEAT_STOPS, PLUNGE, abundance, arms, fallen, feedFront, feedLight, generation, heatColor, knots, orbit, orbitSpeed, plungeRadius, reach, swell, temperature, type Generation, type HeatColors } from './gas';
import { layGrains } from './grains';
import { LAST_STABLE, seen, shift } from './optics';
import { holeSchema } from './view';

const gas = { period: 40, fall: 260, outer: 9 };
const { span } = reach(gas);
const feed = { ember: 0.62, lanes: 0.045, emberReach: 4.5 };
const generations = (clock: number): Generation[] => ([0, 1] as const).map((i) => generation(i, clock, 76, { age: 0, weight: 0, a: 0, b: 0 }));

describe('the orbits of the gas', () => {
  it('are faster inside, as Kepler has it', () => {
    let last = Infinity;
    for (let r = 3; r <= 15; r += 0.5) {
      const w = orbitSpeed(r, gas.period);
      expect(w).toBeLessThan(last);
      expect(w * w * r ** 3).toBeCloseTo(orbitSpeed(3, gas.period) ** 2 * 27, 6);
      last = w;
    }
    expect((2 * Math.PI) / orbitSpeed(3, gas.period)).toBeCloseTo(gas.period, 9);
  });

  it('sweep the angle that stepping through the fall would sweep', () => {
    for (const short of [1, 2, 4]) {
      const g = { birth: 0.1, short, start: 0.7 };
      const upto = 0.7 / short;
      const steps = 20_000;
      let phi = orbit(g, 0, gas).phi;
      for (let i = 0; i < steps; i++) phi += (orbitSpeed(orbit(g, ((i + 0.5) / steps) * upto, gas).r, gas.period) * upto * gas.fall) / steps;
      expect(orbit(g, upto, gas).phi).toBeCloseTo(phi, 3);
    }
  });

  it('carry every grain from its outer edge to the last stable orbit, and give it back outside', () => {
    for (const short of [1, 2, 4]) {
      const g = { birth: 0, short, start: 0 };
      expect(orbit(g, 0, gas).r).toBeCloseTo(3 * Math.exp(span / short), 6);
      expect(orbit(g, 0.9999 / short, gas).r).toBeCloseTo(LAST_STABLE, 2);
      // The clock of the fall closes on itself: after a whole fall every grain is where it was.
      expect(fallen({ birth: 0.37, short }, 1)).toBeCloseTo(0.37, 9);
    }
  });

  it('part grains that start side by side: a clump draws out into an arc', () => {
    const apart = (phase: number): number => Math.abs(orbit({ birth: 0.02, short: 1, start: 0 }, phase, gas).phi - orbit({ birth: 0, short: 1, start: 0 }, phase, gas).phi);
    expect(apart(0.8)).toBeGreaterThan(apart(0.4) * 1.5);
    expect(apart(0.4)).toBeGreaterThan(apart(0.05) * 1.3);
  });

  it('end in a fall from the last stable orbit through the horizon', () => {
    expect(plungeRadius(PLUNGE.from)).toBeGreaterThan(LAST_STABLE * 0.92);
    expect(plungeRadius(PLUNGE.to)).toBeCloseTo(1, 9);
    let last = Infinity;
    for (let a = PLUNGE.from; a <= PLUNGE.to; a += 0.1) {
      expect(plungeRadius(a)).toBeLessThan(last);
      last = plungeRadius(a);
    }
  });
});

describe('the feeding of the hole', () => {
  const depths = Array.from({ length: 23 }, (_, i) => (span * i) / 22);

  it('leaves a starving hole a thin ring and dark lanes', () => {
    expect(abundance(0, 0, span, feed)).toBeCloseTo(feed.ember, 3);
    expect(abundance(Math.log(6 / 3), 0, span, feed)).toBeCloseTo(feed.lanes, 6);
    const alight = (fed: number): number => depths.reduce((sum, d) => sum + abundance(d, fed, span, feed) * Math.exp(2 * d), 0);
    expect(alight(0) / alight(1)).toBeLessThan(0.15);
  });

  it('never takes gas away as the run goes on, and fills the disc by day', () => {
    for (const d of depths) {
      let last = 0;
      for (let fed = 0; fed <= 1.0001; fed += 0.02) {
        const v = abundance(d, fed, span, feed);
        expect(v).toBeGreaterThanOrEqual(last - 1e-9);
        expect(v).toBeLessThanOrEqual(1 + 1e-9);
        last = v;
      }
      expect(last).toBeGreaterThan(0.95);
    }
  });

  it('comes from outside: the outer gas is there first, and a dark lane closes before the old ring', () => {
    const arrives = (d: number): number => {
      for (let fed = 0; fed <= 1; fed += 0.005) if (abundance(d, fed, span, feed) > 0.5) return fed;
      return 1;
    };
    const [far, middle, lane] = [span, span * 0.7, Math.log(5 / 3)].map(arrives) as [number, number, number];
    expect(far).toBeLessThan(middle);
    expect(middle).toBeLessThan(lane);
    expect(lane).toBeLessThan(0.85);
  });
});

describe('the colours of the gas', () => {
  const p = horizonDisc.schema.parse({}) as { colors: string[]; heatNight: number; heatDay: number };
  const channel = (hex: string, i: number): number => (parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255) ** 2.2;
  const colors: HeatColors = p.colors.map((hex) => [channel(hex, 0), channel(hex, 1), channel(hex, 2)] as const);
  const tilt = holeSchema.parse({}).tilt * (Math.PI / 180);
  const at = (r: number, phi: number, heat: number): [number, number, number] => heatColor(temperature(Math.log(r / 3), shift(r, seen(r, phi, 0, tilt).x, Math.sin(tilt)), heat), colors);

  it('are embers at night, on both sides', () => {
    for (const phi of [0, Math.PI]) {
      const [r, g, b] = at(3.2, phi, p.heatNight);
      expect(r).toBeGreaterThan(g * 1.8);
      expect(g).toBeGreaterThan(b * 1.5);
    }
  });

  it('are blue-white at the inner edge that comes towards us by day, orange outside and on the right', () => {
    const inner = at(3.1, Math.PI, p.heatDay);
    expect(inner[2]).toBeGreaterThan(inner[0]);
    for (const [r, phi] of [
      [8, Math.PI],
      [5, 0],
      [8, 0],
    ] as const) {
      const c = at(r, phi, p.heatDay);
      expect(c[0]).toBeGreaterThan(c[2] * 2.5);
    }
  });

  it('leave violet, the colour of the blocks, a narrow band', () => {
    // Violet: more red and blue than green, and blue well up.
    const violet = Array.from({ length: 200 }, (_, i) => 3 + (6 * i) / 199).filter((r) => {
      const [red, green, blue] = at(r, Math.PI, p.heatDay);
      return blue > red && red > green * 1.7;
    });
    expect(violet.length).toBeGreaterThan(4);
    expect((violet.length / 200) * 6).toBeLessThan(1.6);
  });

  it('are never grey, whatever the heat', () => {
    for (let t = HEAT_STOPS[0]; t < 1.05; t += 0.01) {
      const c = heatColor(t, colors);
      expect(1 - Math.min(...c) / Math.max(...c)).toBeGreaterThan(0.3);
    }
  });
});

describe('the patterns in the gas', () => {
  it('hand over from one generation of knots to the next without a gap or a jump', () => {
    for (let clock = 0; clock < 400; clock += 3.7) {
      const [a, b] = generations(clock) as [Generation, Generation];
      expect(a.weight + b.weight).toBeCloseTo(1, 9);
      // Each winds up for less than its life, and weighs nothing when it starts over.
      expect(Math.min(a.age, b.age)).toBeLessThan(38.1);
    }
    const places = Array.from({ length: 40 }, (_, i) => ({ depth: (span * (i % 8)) / 7, phi: i * 0.61 }));
    let most = 0;
    for (let clock = 0; clock < 240; clock += 1 / 30) {
      const now = generations(clock);
      const next = generations(clock + 1 / 30);
      for (const q of places) most = Math.max(most, Math.abs(knots(q.depth, q.phi, gas.period, next) - knots(q.depth, q.phi, gas.period, now)));
    }
    expect(most).toBeLessThan(0.12);
  });

  it('have no seam where the circle closes', () => {
    const gens = generations(91);
    for (const depth of [0, 0.4, 1]) {
      expect(knots(depth, 2 * Math.PI, gas.period, gens)).toBeCloseTo(knots(depth, 0, gas.period, gens), 6);
      expect(arms(depth, 2 * Math.PI, 1.3, 7)).toBeCloseTo(arms(depth, 0, 1.3, 7), 6);
    }
  });

  it('wind up: the same knot lies ever more slantwise', () => {
    // How fast the pattern turns with depth, at the inner edge: it grows with the age of the knots.
    const slant = (age: number): number => {
      const gen = [{ age, weight: 1, a: 0, b: 0 }];
      const ridge = (depth: number, near: number): number => {
        let best = near;
        for (let d = -0.4; d <= 0.4; d += 0.004) if (knots(depth, near + d, gas.period, gen) > knots(depth, best, gas.period, gen)) best = near + d;
        return best;
      };
      let phi = 0;
      for (let k = 0; k < 628; k++) if (knots(0, k / 100, gas.period, gen) > knots(0, phi, gas.period, gen)) phi = k / 100;
      const from = phi;
      for (let d = 0.01; d <= 0.1; d += 0.01) phi = ridge(d, phi);
      return Math.abs(phi - from) / 0.1;
    };
    expect(slant(30)).toBeGreaterThan(slant(8) + 1);
  });

  it('lay the grains in threads: most have neighbours close along their own orbit', () => {
    const g = layGrains({ count: 8000, outer: 9, threads: 0.5, strands: 0.2, glow: 0.09, plunge: 0.03, size: 0.44, glowSize: 2.6, seed: 11 });
    expect(g.count).toBe(8000);
    let close = 0;
    let looked = 0;
    for (let i = 0; i < 4000; i += 40) {
      looked++;
      const [birth, start] = [g.home[i * 3] as number, g.home[i * 3 + 1] as number];
      for (let k = Math.max(0, i - 60); k < i + 60; k++) {
        if (k === i || g.kind[k * 4] !== g.kind[i * 4]) continue;
        if (Math.abs((g.home[k * 3] as number) - birth) < 0.01 && Math.abs((g.home[k * 3 + 1] as number) - start) < 0.05) {
          close++;
          break;
        }
      }
    }
    expect(close / looked).toBeGreaterThan(0.8);
    for (let i = 0; i < g.count; i++) {
      const [birth, wake] = [g.home[i * 3] as number, g.wake[i * 4] as number];
      expect(birth >= 0 && birth <= 1 && wake >= 0 && wake < 1.0001).toBe(true);
    }
  });
});

describe('the feeding wave of a clear', () => {
  it('leaves the outer edge, falls faster and faster, and arrives when it should', () => {
    expect(feedFront(0, 8.64, 3.3)).toBeCloseTo(8.64, 6);
    expect(feedFront(3.3, 8.64, 3.3)).toBeCloseTo(LAST_STABLE, 6);
    let speed = 0;
    for (let t = 0; t < 3.3; t += 0.1) {
      const v = (feedFront(t, 8.64, 3.3) - feedFront(t + 0.1, 8.64, 3.3)) / 0.1;
      expect(v).toBeGreaterThan(speed);
      speed = v;
    }
  });

  it('lights the gas it has reached and leaves the rest alone', () => {
    expect(feedLight(5, 5, 0.9)).toBeCloseTo(1, 9);
    expect(feedLight(3.2, 5, 0.9)).toBeLessThan(0.001);
    expect(feedLight(6, 5, 0.9)).toBeGreaterThan(0.3);
    expect(feedLight(9, 5, 0.9)).toBeLessThan(0.05);
  });

  it('is an answer that swells and dies away, never a flash', () => {
    expect(swell(-1, 2.6, 8)).toBe(0);
    expect(swell(2.6, 2.6, 8)).toBeCloseTo(1, 9);
    expect(swell(40, 2.6, 8)).toBeLessThan(0.02);
    for (let t = 0; t < 20; t += 1 / 60) expect(Math.abs(swell(t + 1 / 60, 2.6, 8) - swell(t, 2.6, 8))).toBeLessThan(0.02);
  });
});
