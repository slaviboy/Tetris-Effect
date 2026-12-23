import { describe, expect, it } from 'vitest';
import { shareOut, SHOULDER, WING, wingAt, type CraneDots } from './crane';
import { inkCranes } from './cranes';
import { birdAt, SetPiece, stationOf, wayAt, type Vec } from './flight';
import { DEG, seenAt } from './sheet';
import stage from './stage.json';

const layers = (stage as unknown as { environment: { layers: { id: string; params: Record<string, unknown> }[] } }).environment.layers;
const p = inkCranes.schema.parse(layers.find((l) => l.id === 'cranes')!.params);
const options = { flight: p.flight, strokeAfter: p.strokeAfter, stroke: p.stroke, peakAfter: p.peakAfter, cooldown: p.cooldown };
const FLOCK = 6;
const here = (): Vec => ({ x: 0, y: 0, z: 0 });
/** The top edge of the picture (19 degrees up in its middle), as a height on the glass of a level camera. */
const TOP = Math.tan(19 * DEG);

describe('the cranes', () => {
  it('fly round the board: a whole bird with its wings open is outside the calm middle, or above the picture', () => {
    const at = here();
    for (const side of [-1, 1]) {
      for (let i = 0; i < FLOCK; i++) {
        let seconds = 0;
        for (let age = 0; age < p.flight + 4; age += 0.05) {
          const size = p.scale[0] * 1.1;
          if (birdAt('round', side, i, age, p.flight, size / 7, at) <= 0) continue;
          const seen = seenAt(at.x, at.y, at.z);
          const span = Math.atan(((WING + SHOULDER) * size) / Math.hypot(seen.distance, at.y)) / DEG;
          const low = Math.tan((seen.el - span) * DEG) / Math.cos(seen.az * DEG);
          if (low > TOP) continue;
          expect(Math.abs(seen.az) - span, `bird ${i} at ${age.toFixed(2)} s`).toBeGreaterThan(20);
          if (Math.abs(seen.az) < 40) seconds += 0.05;
        }
        // It is worth calling them: each is seen for seconds, and the first ones on a 16:9 screen too.
        expect(seconds, `bird ${i}`).toBeGreaterThan(2);
      }
    }
  });

  it('pass far away on one side only, clear of the middle too', () => {
    const at = here();
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        for (let age = 0; age < p.away + 5; age += 0.1) {
          if (birdAt('away', side, i, age, p.away, p.scale[1] / 7, at) <= 0) continue;
          expect(seenAt(at.x, at.y, at.z).az * side).toBeGreaterThan(21);
        }
      }
    }
  });

  it('move without a jump, and no two in the same place', () => {
    const now = Array.from({ length: FLOCK }, here);
    const before = Array.from({ length: FLOCK }, here);
    const shown = new Float64Array(FLOCK);
    const inPicture = (at: Vec): boolean => {
      const seen = seenAt(at.x, at.y, at.z);
      return Math.abs(seen.az) < 43 && Math.tan(seen.el * DEG) / Math.cos(seen.az * DEG) < TOP;
    };
    let fastest = 0;
    let closest = Infinity;
    for (let age = 0; age < p.flight + 5; age += 1 / 60) {
      for (let i = 0; i < FLOCK; i++) {
        const come = birdAt('round', 1, i, age, p.flight, p.scale[0] / 7, now[i]!);
        if (come > 0 && shown[i]! > 0) fastest = Math.max(fastest, Math.hypot(now[i]!.x - before[i]!.x, now[i]!.y - before[i]!.y, now[i]!.z - before[i]!.z));
        expect(Math.abs(come - shown[i]!)).toBeLessThan(0.05);
        shown[i] = come;
        Object.assign(before[i]!, now[i]!);
      }
      for (let i = 0; i < FLOCK; i++) {
        for (let k = 0; k < i; k++) if (shown[i]! > 0 && shown[k]! > 0 && inPicture(now[i]!) && inPicture(now[k]!)) closest = Math.min(closest, Math.hypot(now[i]!.x - now[k]!.x, now[i]!.y - now[k]!.y, now[i]!.z - now[k]!.z));
      }
    }
    expect(fastest).toBeLessThan(2);
    // More than half the span of their wings between any two that are in the picture.
    expect(closest).toBeGreaterThan((WING + SHOULDER) * p.scale[0] * 1.1);
    expect(new Set(Array.from({ length: FLOCK }, (_, i) => stationOf(i).behind)).size).toBe(FLOCK);
  });

  it('go one way on the right and its mirror image on the left', () => {
    for (let t = 0; t <= 1; t += 0.05) {
      const right = wayAt('round', 1, t, here());
      const left = wayAt('round', -1, t, here());
      expect(left.x).toBeCloseTo(-right.x, 6);
      expect([left.y, left.z]).toEqual([right.y, right.z]);
    }
  });

  it('get enough dots on neck and legs to stay a drawn line', () => {
    // By area a fiftieth of these dots lies on the neck.
    const n = 3000;
    const all: CraneDots = { count: n, place: new Float32Array(n * 3), normal: new Float32Array(n * 3), wing: new Float32Array(n), white: new Float32Array(n) };
    for (let i = 0; i < n; i++) {
      all.place[i * 3] = i % 50 === 0 ? -0.4 : 0;
      all.wing[i] = i % 50 === 0 ? 0 : 1;
      all.white[i] = i / n;
    }
    const some = shareOut(all, 1000);
    expect(some.count).toBe(1000);
    let neck = 0;
    for (let i = 0; i < 1000; i++) if (some.place[i * 3]! < -0.3) neck++;
    expect(neck).toBe(60);
    // The rest still comes from all over the bird.
    expect(some.white.reduce((a, b) => a + b, 0) / 1000).toBeCloseTo(0.5, 1);
  });

  it('beat wings whose tips follow the shoulder, drawn in on the way up', () => {
    let last = wingAt(0, 1);
    for (let a = 0.02; a < 12.6; a += 0.02) {
      const w = wingAt(a, 1);
      expect(Math.abs(w.lift - last.lift)).toBeLessThan(0.02);
      expect(Math.abs(w.bend - last.bend)).toBeLessThan(0.03);
      expect(w.fold).toBeGreaterThanOrEqual(0);
      last = w;
    }
    const peak = (f: (a: number) => number): number => Array.from({ length: 628 }, (_, i) => i / 100).reduce((best, a) => (f(a) > f(best) ? a : best), 0);
    const lag = peak((a) => wingAt(a, 1).lift + wingAt(a, 1).bend) - peak((a) => wingAt(a, 1).lift);
    expect(lag).toBeGreaterThan(0.3);
    expect(lag).toBeLessThan(1.4);
    // A glide holds them out.
    expect(Math.abs(wingAt(1.6, 0).lift - wingAt(4.7, 0).lift)).toBeLessThan(0.01);
  });
});

describe('what a QUAD sets going', () => {
  it('sends the flight, then the stroke, then a new peak behind it', () => {
    const plan = new SetPiece(options);
    expect(plan.quad(100, 1)).toBe(true);
    const pass = plan.passes.find((q) => !q.begun)!;
    expect(pass.start).toBe(100);
    expect(plan.strokeAt(pass, 100.5)).toBeNull();
    expect(plan.peakDue(pass, 100 + p.peakAfter - 0.1)).toBe(false);
    expect(plan.peakDue(pass, 100 + p.peakAfter + 0.1)).toBe(true);
    // The peak begins while the stroke still hides its place.
    expect(plan.strokeAt(pass, 100 + p.peakAfter)!.body).toBeGreaterThan(0.9);
    expect(plan.over(pass)).toBeLessThan(100 + 20);
  });

  it('draws one stroke from side to side: it never runs back, and it thins away without a jump', () => {
    const plan = new SetPiece(options);
    plan.quad(0, 1);
    const pass = plan.passes.find((q) => !q.begun)!;
    let across = 0;
    let body = 0;
    for (let t = 0; t < plan.over(pass) + 1; t += 1 / 60) {
      const s = plan.strokeAt(pass, t);
      expect(Math.abs((s?.body ?? 0) - body)).toBeLessThan(0.08);
      body = s?.body ?? 0;
      if (!s) continue;
      expect(s.across).toBeGreaterThanOrEqual(across);
      across = s.across;
    }
    expect(across).toBeCloseTo(1, 6);
    expect(body).toBe(0);
  });

  it('takes a second QUAD from the other side, holds a third back, and never draws two strokes at once', () => {
    const plan = new SetPiece(options);
    expect(plan.quad(10, 1)).toBe(true);
    expect(plan.quad(13, 1)).toBe(true);
    expect(plan.quad(14, 1)).toBe(false);
    const [a, b] = plan.passes;
    expect(a!.side).toBe(-b!.side);
    expect(a!.peak).not.toBe(b!.peak);
    expect(Math.abs(a!.start - b!.start)).toBeGreaterThan(3);
    for (let t = 0; t < 60; t += 0.1) expect([plan.strokeAt(a!, t), plan.strokeAt(b!, t)].filter((s) => s && s.body > 0).length).toBeLessThanOrEqual(1);
    // When both have left the stage the next one is welcome.
    expect(plan.quad(Math.max(plan.over(a!), plan.over(b!)) + 1, 1)).toBe(true);
  });

  it('leaves the four peaks one after the other, and begins again', () => {
    const plan = new SetPiece(options);
    const peaks: number[] = [];
    for (let k = 0; k < 6; k++) {
      plan.quad(k * 60, 1);
      peaks.push(plan.passes.find((q) => q.start === k * 60)!.peak);
    }
    expect(peaks).toEqual([1, 2, 3, 4, 1, 2]);
    plan.clear();
    plan.quad(1000, 1);
    expect(plan.passes.find((q) => q.start === 1000)!.peak).toBe(1);
  });
});
