import { describe, expect, it } from 'vitest';
import { seeded } from '@prismfall/sdk';
import { BREAK_UP, FALL_BOUNDS, fallTime, fallen, glowLight, planBreakUp } from './breakup';
import { fragments } from './fragments';
import stage from './stage.json';
import { CALM_CONE, direction } from './valley';

const params = fragments.schema.parse(stage.environment.layers.find((l) => l.type === 'giantsFragments')?.params);
const head = [params.comet.azimuth, params.comet.elevation] as const;
const plans = Array.from({ length: 300 }, (_, i) => ({ count: 3 + (i % 4), plan: planBreakUp(3 + (i % 4), 1, seeded(i + 1), params.timing, { ...params.bounds, head }) }));
const offAxis = (azimuth: number, elevation: number): number => (Math.acos(-direction(azimuth, elevation)[2]) * 180) / Math.PI;

describe('what a QUAD does to the comet', () => {
  it('sends three to six pieces down, on both sides', () => {
    expect(params.pieces).toBeGreaterThanOrEqual(3);
    expect(params.pieces).toBeLessThanOrEqual(6);
    for (const { count, plan } of plans) {
      expect(plan.pieces).toHaveLength(count);
      expect(plan.pieces.some((p) => p.side === -1)).toBe(true);
      expect(plan.pieces.some((p) => p.side === 1)).toBe(true);
    }
  });

  it('never lets one cross the board or come near it', () => {
    for (const { plan } of plans) {
      for (const p of plan.pieces) {
        for (let s = 0; s <= 1; s += 0.1) {
          const azimuth = p.from[0] + (p.to[0] - p.from[0]) * s;
          const elevation = p.from[1] + (p.to[1] - p.from[1]) * s;
          expect(Math.sign(azimuth)).toBe(p.side);
          expect(offAxis(azimuth, elevation)).toBeGreaterThan(CALM_CONE);
        }
        // Down, and outward.
        expect(p.to[1]).toBeLessThan(p.from[1] - (p.side === 1 ? 5 : 8));
        expect(Math.abs(p.to[0])).toBeGreaterThan(Math.abs(p.from[0]));
      }
      for (const g of plan.glows) expect(Math.abs(g.azimuth)).toBeGreaterThan(CALM_CONE);
    }
  });

  it('keeps the order of events: the pieces, then the light where they went, then, late, the wave', () => {
    for (const { plan } of plans) {
      const { pieces, glows, wave } = plan;
      for (let i = 1; i < pieces.length; i++) expect(pieces[i]!.at).toBeGreaterThan(pieces[i - 1]!.at);
      expect(pieces[0]!.at).toBeGreaterThan(0.3);
      for (const g of glows) {
        const down = Math.min(...pieces.filter((p) => p.side === g.side).map((p) => p.at + p.seconds));
        expect(g.at).toBeGreaterThan(down);
      }
      // The ground carries it slowly: it leaves after the light and is under way for seconds.
      expect(wave.at).toBeGreaterThan(Math.min(...glows.map((g) => g.at)));
      expect(wave.arrives - wave.at).toBeGreaterThan(2.5);
      // The set piece lasts six to fourteen seconds.
      expect(wave.arrives).toBeGreaterThan(6);
      expect(plan.end).toBeLessThan(15);
      expect(plan.end).toBeGreaterThanOrEqual(Math.max(...glows.map((g) => g.at + g.rise + g.fall)));
    }
  });

  it('gives two pieces of one side different lines to fall along', () => {
    for (const { plan } of plans) {
      for (const [side, end] of [[-1, 'from'], [1, 'to']] as const) {
        const own = plan.pieces.filter((p) => p.side === side).map((p) => p[end][0]);
        own.forEach((a, i) => own.slice(i + 1).forEach((b) => expect(Math.abs(a - b)).toBeGreaterThan(0.8)));
      }
    }
  });

  it('lets them come from the comet itself on its own side', () => {
    for (const { plan } of plans) {
      for (const p of plan.pieces) {
        const away = Math.hypot(p.from[0] - head[0], p.from[1] - head[1]);
        if (p.side === 1) expect(away).toBeLessThan(1);
        else expect(away).toBeGreaterThan(40);
      }
    }
  });

  it('is slower, not smaller, for whoever wants less motion', () => {
    const fast = planBreakUp(5, 1, seeded(9));
    const slow = planBreakUp(5, 1, seeded(9), BREAK_UP, FALL_BOUNDS, 1.35);
    expect(slow.pieces.map((p) => p.to)).toEqual(fast.pieces.map((p) => p.to));
    slow.pieces.forEach((p, i) => {
      expect(p.at).toBeCloseTo(fast.pieces[i]!.at * 1.35, 6);
      expect(p.seconds).toBeCloseTo(fast.pieces[i]!.seconds * 1.35, 6);
    });
    expect(slow.wave.arrives - slow.wave.at).toBeCloseTo((fast.wave.arrives - fast.wave.at) * 1.35, 6);
  });

  it('does nothing at all when nothing breaks off', () => {
    const none = planBreakUp(0, 1, seeded(1));
    expect(none.pieces).toHaveLength(0);
    expect(none.glows).toHaveLength(0);
    expect(none.wave.strength).toBe(0);
  });
});

describe('the light on the horizon', () => {
  it('swells and fades: it is never a flash', () => {
    const { glowRise: rise, glowFall: fall } = params.timing;
    expect(rise).toBeGreaterThan(1);
    let before = 0;
    let most = 0;
    for (let t = 0; t <= rise + fall + 0.5; t += 1 / 60) {
      const v = glowLight(t, rise, fall);
      expect(Math.abs(v - before)).toBeLessThan(0.02);
      before = v;
      most = Math.max(most, v);
    }
    expect(most).toBeGreaterThan(0.99);
    expect(before).toBe(0);
    expect(fall).toBeGreaterThan(rise);
  });
});

describe('a falling piece', () => {
  it('is braked on its way down, and its trail knows when it passed', () => {
    let speed = Infinity;
    for (let u = 0.05; u <= 1; u += 0.05) {
      const v = fallen(u) - fallen(u - 0.05);
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(speed);
      speed = v;
      expect(fallTime(fallen(u))).toBeCloseTo(u, 9);
    }
    expect(fallen(1)).toBe(1);
  });
});
