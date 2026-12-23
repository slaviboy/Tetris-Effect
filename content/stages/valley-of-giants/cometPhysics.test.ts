import { describe, expect, it } from 'vitest';
import { seeded } from '@prismfall/sdk';
import { comet, cometFrame } from './comet';
import { GrowthClock, ION_RAYS, ION_WAVES, cometGrowth, grainAge, grainPlace, growthOf, ionPlace, layDust, synchroneAngle, type DustLayout, type Grain, type Growth, type Place } from './cometPhysics';
import stage from './stage.json';
import { CALM_CONE, DEG } from './valley';

const params = comet.schema.parse(stage.environment.layers.find((l) => l.type === 'giantsComet')?.params);
const curl = params.dust.curl;
const grain = (g: Partial<Grain>): Grain => ({ beta: 1, excess: 0, broke: 1, vx: 0, vy: 0, ...g });

const dust = layDust({ count: 6000, striae: params.dust.striae, coma: params.coma.share, beta: params.dust.beta, spread: params.dust.spread, haze: params.dust.haze }, seeded(5));
/** A laid grain's place in degrees from the nucleus, at growth `g` and with the outflow at `flow`: what `comet.ts` does in its shader. */
function placeOf(d: DustLayout, i: number, g: Growth, flow: number, out: Place = { x: 0, y: 0 }): Place & { coma: boolean; age: number } {
  const life = Math.abs(d.b[i * 4 + 2]!);
  const coma = d.b[i * 4 + 2]! < 0;
  const phase = (((d.a[i * 4]! + flow * (coma ? 1 / life : 1)) % 1) + 1) % 1;
  const age = grainAge(phase, life);
  const reach = g.tail * params.dust.reach;
  const own = coma ? Math.sqrt(g.coma * params.coma.radius * reach * 4 * 0.42) / reach : 1;
  grainPlace(age, { beta: d.a[i * 4 + 1]!, excess: d.a[i * 4 + 2]!, broke: d.a[i * 4 + 3]!, vx: d.b[i * 4]! * own, vy: d.b[i * 4 + 1]! * own }, curl, out);
  return { x: out.x * reach, y: out.y * reach, coma, age };
}

describe('a grain of dust', () => {
  it('lies where the equations of motion put it', () => {
    // Sunlight pushes it evenly away from the sun (x) while the comet turns about the sun: in the
    // comet's frame x'' = 2 beta, and the turning frame drags what moves outward back (y'' = 2 curl x').
    for (const beta of [0.2, 1, 3.4]) {
      let x = 0;
      let y = 0;
      let vx = 0;
      let vy = 0;
      const n = 20_000;
      const dt = 1 / n;
      for (let i = 1; i <= n; i++) {
        const ax = 2 * beta;
        const ay = 2 * curl * (vx + (ax * dt) / 2);
        x += vx * dt + (ax * dt * dt) / 2;
        y += vy * dt + (ay * dt * dt) / 2;
        vx += ax * dt;
        vy += ay * dt;
        if (i % 5000 !== 0) continue;
        const at = grainPlace(i * dt, grain({ beta }), curl);
        expect(at.x).toBeCloseTo(x, 4);
        expect(at.y).toBeCloseTo(y, 3);
      }
    }
  });

  it('shares a straight line with all grains of its age, and a curved one with all of its size', () => {
    for (const age of [0.25, 0.6, 1]) {
      for (const beta of [0.3, 1, 2.5]) {
        const at = grainPlace(age, grain({ beta }), curl);
        expect(Math.atan2(at.y, at.x)).toBeCloseTo(synchroneAngle(age, curl), 9);
      }
    }
    // The older the dust, the further its line has turned back along the orbit: the tail bends one way.
    let before = -1;
    for (let age = 0.1; age <= 1; age += 0.1) {
      const at = grainPlace(age, grain({}), curl);
      const turned = Math.atan2(at.y, at.x);
      expect(turned).toBeGreaterThan(before);
      before = turned;
    }
  });

  it('that breaks up combs its pieces out into a thin straight streak that starts from where it was', () => {
    const broke = 0.4;
    const parent = grainPlace(0.9, grain({ beta: 0.7 }), curl);
    const pieces = [0.5, 1.2, 2.8].map((excess) => grainPlace(0.9, grain({ beta: 0.7, excess, broke }), curl));
    const angle = Math.atan2(pieces[2]!.y - parent.y, pieces[2]!.x - parent.x);
    for (const p of pieces) expect(Math.atan2(p.y - parent.y, p.x - parent.x)).toBeCloseTo(angle, 9);
    // Until then they were one.
    expect(grainPlace(0.39, grain({ beta: 0.7, excess: 2, broke }), curl)).toEqual(grainPlace(0.39, grain({ beta: 0.7 }), curl));
  });

  it('ages evenly from the nucleus to the end of its life', () => {
    expect(grainAge(0, 1)).toBe(0);
    expect(grainAge(1, 0.4)).toBeCloseTo(0.4, 9);
    for (let p = 0.02; p <= 1; p += 0.02) expect(grainAge(p, 1)).toBeGreaterThan(grainAge(p - 0.02, 1));
  });
});

describe('the ion tail', () => {
  it('is narrow and straight beside the dust', () => {
    const widest = Math.max(...ION_RAYS.map((r) => Math.abs(r.angle)));
    for (const ray of ION_RAYS) {
      for (let s = 0.1; s <= 1; s += 0.1) {
        for (let t = 0; t < 60; t += 7) {
          const at = ionPlace(s, ray.angle, 0.3, params.ions.kink, t);
          expect(Math.abs(Math.atan2(at.y, at.x)) / DEG).toBeLessThan(widest + 3);
        }
      }
    }
    // The dust has turned much further away from the sun's direction by its end.
    expect(synchroneAngle(1, curl) / DEG).toBeGreaterThan(30);
  });

  it('carries its kinks outward', () => {
    for (const w of ION_WAVES) {
      const phase = (s: number, t: number): number => Math.sin(Math.PI * 2 * (w.count * s - (w.rate * t) / 60));
      const dt = 1.5;
      const ds = (w.rate * dt) / 60 / w.count;
      expect(ds).toBeGreaterThan(0);
      expect(phase(0.4 + ds, 10 + dt)).toBeCloseTo(phase(0.4, 10), 9);
    }
  });
});

describe('the growth of the comet', () => {
  const keys = ['tail', 'ion', 'coma', 'grains', 'light'] as const;
  /** Degrees from the nucleus within which 95 of 100 grains of the tail lie. */
  const extent = (growth: number): number => {
    const g = growthOf(growth);
    const all: number[] = [];
    for (let i = 0; i < dust.count; i++) {
      const at = placeOf(dust, i, g, 0.3);
      if (!at.coma) all.push(Math.hypot(at.x, at.y));
    }
    return all.sort((a, b) => a - b)[Math.floor(all.length * 0.95)]!;
  };

  it('only ever goes one way, in every part of it', () => {
    let before = growthOf(0, undefined);
    for (let g = 0.01; g <= 1.0001; g += 0.01) {
      const now = growthOf(g);
      for (const k of keys) expect(now[k], `${k} at ${g.toFixed(2)}`).toBeGreaterThanOrEqual(before[k]);
      before = now;
    }
  });

  it('goes from a smudge by way of one tail and two to a third of the sky', () => {
    // At first about as wide as its coma.
    expect(extent(0)).toBeLessThan(1.6);
    expect(growthOf(0).ion).toBe(0);
    // A fifth of the way: a short tail, no blue one yet.
    expect(extent(0.2)).toBeGreaterThan(3);
    expect(extent(0.2)).toBeLessThan(12);
    expect(growthOf(0.2).ion).toBe(0);
    // Half way: both.
    expect(growthOf(0.5).ion).toBeGreaterThan(0.5);
    // Then: a third of a picture 84 degrees wide.
    expect(extent(0.8)).toBeGreaterThan(28);
  });

  it('follows the run alone while there is one, and the daylight where there is none', () => {
    let before = 0;
    for (let p = 0; p <= 1; p += 0.01) {
      const v = cometGrowth(p, Math.min(1, p / 0.6), params.resting);
      expect(v).toBeGreaterThanOrEqual(before - 1e-9);
      if (p > 0.03) expect(v).toBeCloseTo(p, 9);
      before = v;
    }
    // The menus: full daylight, no run.
    expect(cometGrowth(0, 1, params.resting)).toBeCloseTo(params.resting, 9);
    expect(cometGrowth(0, 0, params.resting)).toBe(0);
  });

  it('is never seen to shrink during a run, whatever the daylight does, and begins small again in the next', () => {
    const clock = new GrowthClock();
    let before = 0;
    let progress = 0;
    for (let i = 0; i < 6000; i++) {
      if (i % 90 === 60) progress = Math.min(1, progress + 0.011);
      // The daylight may be far ahead of the progress (it also comes with time and with lines).
      const v = clock.update(progress, Math.min(1, i / 1800), params.resting, 1 / 60, params.seconds);
      expect(v).toBeGreaterThanOrEqual(before - 1e-9);
      // It swells; it does not jump.
      expect(v - before).toBeLessThan(0.02);
      before = v;
    }
    let v = before;
    for (let i = 0; i < 1200; i++) v = clock.update(0, 0, params.resting, 1 / 60, params.seconds);
    expect(v).toBeLessThan(0.02);
  });
});

describe('the comet in the picture', () => {
  const { nucleus, away, back } = cometFrame(params.azimuth, params.elevation, params.tilt);
  const offAxis = (x: number, y: number): { off: number; right: number; up: number } => {
    const t = Math.tan(DEG);
    const d = nucleus.clone().addScaledVector(away, x * t).addScaledVector(back, y * t).normalize();
    return { off: Math.acos(-d.z) / DEG, right: d.x, up: d.y };
  };

  it('stands where the picture is free, and its axes are square to one another', () => {
    expect(params.azimuth).toBeGreaterThanOrEqual(26);
    expect(params.azimuth).toBeLessThanOrEqual(34);
    expect(params.elevation).toBeGreaterThanOrEqual(10);
    expect(params.elevation).toBeLessThanOrEqual(17);
    expect(nucleus.dot(away)).toBeCloseTo(0, 9);
    expect(nucleus.dot(back)).toBeCloseTo(0, 9);
    expect(away.dot(back)).toBeCloseTo(0, 9);
  });

  it('keeps every grain of its dust and its ions out of the calm part, at any size', () => {
    const nose = offAxis(0, 0).off;
    for (const growth of [0, 0.4, 0.8, 1]) {
      const g = growthOf(growth);
      for (let i = 0; i < dust.count; i++) {
        for (const flow of [0, 0.37, 0.71]) {
          const at = placeOf(dust, i, g, flow);
          const seen = offAxis(at.x, at.y);
          expect(seen.off).toBeGreaterThan(CALM_CONE);
          expect(seen.right).toBeGreaterThan(0);
          // The tail leads away from the board: at most the coma stands a little nearer than the nucleus.
          if (!at.coma) expect(seen.off).toBeGreaterThan(nose - 1);
        }
      }
      const length = params.ions.reach * (0.35 + 0.65 * g.ion) * (0.5 + 0.5 * g.tail);
      for (const ray of ION_RAYS) for (let s = 0; s <= 1; s += 0.05) {
        const at = ionPlace(s, ray.angle, 0.7, params.ions.kink, 12);
        expect(offAxis(at.x * length, at.y * length).off).toBeGreaterThan(nose - 1);
      }
    }
  });

  it('flows without a jump: a grain that comes round again is out of sight', () => {
    const g = growthOf(1);
    const now: Place = { x: 0, y: 0 };
    for (let i = 0; i < 400; i++) {
      let before = placeOf(dust, i, g, 0);
      for (let f = 0.002; f < 1.1; f += 0.002) {
        const at = placeOf(dust, i, g, f, now);
        const step = Math.hypot(at.x - before.x, at.y - before.y);
        // A new life begins at the nucleus and there its light starts from nothing (see `shown` in comet.ts).
        if (at.age >= before.age) expect(step).toBeLessThan(1.2);
        else expect(before.age / Math.abs(dust.b[i * 4 + 2]!)).toBeGreaterThan(0.98);
        before = at;
      }
    }
  });
});
