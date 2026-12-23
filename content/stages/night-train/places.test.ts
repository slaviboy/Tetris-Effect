import { describe, expect, it } from 'vitest';
import { PERIOD, REGION_COUNT, VIEW } from './country';
import { Journey } from './journey';
import { DOTS_A_PLACE, POOLS, lampsOf, lateness, lightsOf } from './lights';
import { BOATS, DEEPEST, FARM, LANES, MOST_HOUSES, NOTHING, RINK, Settlements, VILLAGE, WIDEST, farShore, mostInView, placeOn, settlementAt } from './settlements';

const plots = (lane: number): number => PERIOD / LANES[lane]!.plot;
/** Half of what a 21:9 picture shows at a distance from the eye. */
const seen = (d: number): number => 0.914 * d;

describe('where people live', () => {
  it('is the same every time the train passes', () => {
    for (let lane = 0; lane < LANES.length; lane++) {
      expect(plots(lane)).toBe(Math.round(plots(lane)));
      for (let k = 0; k < plots(lane); k++) {
        expect(settlementAt(lane, k + plots(lane), 1.3)).toEqual(settlementAt(lane, k, 1.3));
        const { s, a } = placeOn(lane, k);
        // Wholly on its own plot and in its own lane.
        const { plot, near, far } = LANES[lane]!;
        expect(s).toBeGreaterThanOrEqual(k * plot + WIDEST);
        expect(s).toBeLessThanOrEqual((k + 1) * plot - WIDEST);
        expect(a).toBeGreaterThanOrEqual(near + DEEPEST / 2);
        expect(a).toBeLessThanOrEqual(far - DEEPEST / 2);
      }
    }
  });

  it('suits the country', () => {
    const kinds = (region: number): Set<number> => {
      const out = new Set<number>();
      for (let lane = 0; lane < LANES.length; lane++) for (let k = 0; k < plots(lane); k++) out.add(settlementAt(lane, k, region).kind);
      out.delete(NOTHING);
      return out;
    };
    expect(kinds(0)).toEqual(new Set([FARM, VILLAGE]));
    expect(kinds(1)).toEqual(new Set([VILLAGE]));
    expect(kinds(2)).toEqual(new Set([BOATS, RINK, VILLAGE]));
    expect(kinds(5)).toEqual(new Set([BOATS]));
    // The valley of villages has the most lights, the mountains the fewest.
    const lights = Array.from({ length: REGION_COUNT }, (_, region) => {
      let sum = 0;
      for (let lane = 0; lane < LANES.length; lane++) for (let k = 0; k < plots(lane); k++) sum += lightsOf(settlementAt(lane, k, region));
      return sum;
    });
    expect(Math.max(...lights.filter((_, k) => k !== 2))).toBe(lights[1]);
    expect(lights[3]).toBeLessThan(lights[1]! * 0.25);
  });

  it('keeps a village by the lake on dry land', () => {
    for (let k = 0; k < plots(2); k++) {
      const hills = Math.sin(k) * 0.9;
      const o = settlementAt(2, k, 2, () => hills);
      if (o.kind === VILLAGE) expect(o.a).toBeGreaterThan(farShore(hills) + 10);
    }
  });

  it('has room in the shader for every light it has', () => {
    for (let lane = 0; lane < LANES.length; lane++)
      for (let k = 0; k < plots(lane); k++)
        for (let region = 0; region < REGION_COUNT; region++) {
          const o = settlementAt(lane, k, region);
          expect(o.houses).toBeLessThanOrEqual(MOST_HOUSES);
          expect(o.radius).toBeLessThanOrEqual(WIDEST);
          expect(lampsOf(o)).toBeLessThanOrEqual(POOLS.lamp);
          expect(lightsOf(o)).toBeLessThanOrEqual(POOLS.window + POOLS.lamp + POOLS.church);
          if (o.church) expect(o.kind).toBe(VILLAGE);
        }
    expect(DOTS_A_PLACE * mostInView()).toBeLessThan(16_000);
  });
});

describe('the settlements in view', () => {
  it('come and go outside the picture, for a whole round of the country', () => {
    const journey = new Journey();
    const view = new Settlements(mostInView(), (s, a) => Math.sin(s * 0.01 + a));
    let last = new Map<unknown, number>();
    let most = 0;
    let met = 0;
    for (let i = 0; journey.distance < PERIOD; i++) {
      journey.step(0.1, { progress: 0, daylight: 1, intensity: 0.6, calm: 0, heat: 0, pace: 1 });
      const fronts = Array.from({ length: 6 }, (_, k) => journey.frontAt(k)).filter((x) => x < 1e5);
      view.update(journey.distance, journey.from, fronts);
      const now = new Map<unknown, number>();
      for (const o of view.slots) if (o) now.set(o, o.s - journey.distance);
      most = Math.max(most, now.size);
      const outside = (o: { what: { a: number; radius: number } }, x: number): boolean => Math.abs(x) - o.what.radius > seen(o.what.a + VIEW);
      for (const [o, x] of now) {
        if (last.has(o)) continue;
        met++;
        if (i > 0) expect(outside(o as never, x), `appears at ${x}`).toBe(true);
      }
      for (const [o, x] of last) if (!now.has(o)) expect(outside(o as never, x), `vanishes at ${x}`).toBe(true);
      last = now;
    }
    expect(met).toBeGreaterThan(50);
    expect(most).toBeLessThanOrEqual(mostInView());
    expect(mostInView()).toBeLessThanOrEqual(24);
  });

  it('are forgotten when the country changes in the dark', () => {
    const view = new Settlements(mostInView());
    view.update(1000, 1, []);
    const { version } = view;
    expect(view.slots.some(Boolean)).toBe(true);
    view.clear();
    expect(view.slots.every((o) => o === null)).toBe(true);
    view.update(1000, 5, []);
    expect(view.slots.filter(Boolean).every((o) => o!.what.kind === BOATS)).toBe(true);
    expect(view.version).toBeGreaterThan(version);
  });

  it('go to bed, and a few are up before the morning', () => {
    let last = lateness(0, 0.62);
    for (let k = 0; k <= 12; k += 0.01) {
      const now = lateness(k, 0.62);
      expect(now).toBeGreaterThanOrEqual(0);
      expect(now).toBeLessThanOrEqual(0.62);
      expect(Math.abs(now - last)).toBeLessThan(0.01);
      last = now;
    }
    expect(lateness(3.5, 0.62)).toBeCloseTo(0.62, 6);
    expect(lateness(5.9, 0.62)).toBeLessThan(lateness(4, 0.62));
  });
});
