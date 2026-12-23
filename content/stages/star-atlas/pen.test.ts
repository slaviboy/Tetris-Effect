import { describe, expect, it } from 'vitest';
import { seeded } from '@prismfall/sdk';
import { Pen, handAt, inkByProgress, inkTime, pressure, script, timeAlong, type PenPace, type StretchInput } from './pen';

const HAND = { speed: 2.2, rest: 0.2, lift: 0.5 };
const PACE: PenPace = { perLine: 1.6, catchUp: 2.5, dry: 3.5, wipe: 0.8, begun: 0.85 };

/** Three figures of a few strokes each, some lines short and some long. */
const LINES: StretchInput[] = [
  { figure: 0, stroke: 0, length: 3 },
  { figure: 0, stroke: 0, length: 1.2 },
  { figure: 0, stroke: 1, length: 4.5 },
  { figure: 1, stroke: 0, length: 0.7 },
  { figure: 1, stroke: 0, length: 2.4 },
  { figure: 2, stroke: 0, length: 6 },
  { figure: 2, stroke: 1, length: 2 },
];
const made = () => script(LINES, 3, HAND, seeded(4));

describe('the hand', () => {
  it('sets off slowly, runs, and slows down before the next star, but never stops or turns back', () => {
    for (const s of made().stretches) {
      let last = handAt(s, 0);
      expect(last).toBeCloseTo(0, 6);
      const speeds: number[] = [];
      for (let i = 1; i <= 200; i++) {
        const now = handAt(s, i / 200);
        speeds.push(now - last);
        expect(now).toBeGreaterThan(last);
        last = now;
      }
      expect(last).toBeCloseTo(1, 6);
      const middle = Math.max(...speeds.slice(60, 140));
      expect(speeds[0] as number).toBeLessThan(middle * 0.75);
      expect(speeds[199] as number).toBeLessThan(middle * 0.75);
    }
  });

  it('knows when it was at each point of the line', () => {
    for (const s of made().stretches) for (const u of [0.02, 0.2, 0.5, 0.77, 0.98]) expect(timeAlong(s, handAt(s, u))).toBeCloseTo(u, 4);
  });

  it('presses thin at the stars and full between them, within bounds', () => {
    for (const s of made().stretches) {
      const at = (x: number): number => pressure(s, x);
      expect(at(0.5)).toBeGreaterThan(at(0) * 1.3);
      for (let i = 0; i <= 50; i++) {
        expect(at(i / 50)).toBeGreaterThan(0.2);
        expect(at(i / 50)).toBeLessThanOrEqual(1.25);
      }
    }
  });
});

describe('the time line', () => {
  it('draws one stretch after the other, figure by figure, with a longer pause where the pen is lifted', () => {
    const s = made();
    let t = 0;
    s.stretches.forEach((x, i) => {
      expect(x.start).toBeGreaterThan(t);
      expect(x.end).toBeGreaterThan(x.start);
      // Every point of a line is drawn after the one before it: a stroke never goes back.
      let moment = -1;
      for (let k = 0; k <= 20; k++) {
        const now = inkTime(x, k / 20);
        expect(now).toBeGreaterThan(moment);
        moment = now;
      }
      expect(inkTime(x, 0)).toBeGreaterThanOrEqual(x.start - 1e-6);
      expect(inkTime(x, 1)).toBeLessThanOrEqual(x.end + 1e-6);
      if (i > 0) expect(x.figure).toBeGreaterThanOrEqual((s.stretches[i - 1] as { figure: number }).figure);
      t = x.end;
    });
    expect(s.total).toBeCloseTo(t, 6);
    expect(s.finished).toHaveLength(3);
    for (let i = 0; i < 3; i++) {
      expect(s.begun[i] as number).toBeLessThan(s.finished[i] as number);
      if (i > 0) expect(s.begun[i] as number).toBeGreaterThan(s.finished[i - 1] as number);
    }
  });

  it('owes each figure by its share of the run, and never less than before', () => {
    const s = made();
    const due = [0, 0.4, 0.8];
    expect(inkByProgress(s, due, 0)).toBeCloseTo(s.finished[0] as number, 6);
    expect(inkByProgress(s, due, 0.4)).toBeCloseTo(s.finished[1] as number, 6);
    expect(inkByProgress(s, due, 0.8)).toBeCloseTo(s.total, 6);
    expect(inkByProgress(s, due, 1)).toBeCloseTo(s.total, 6);
    let last = 0;
    for (let i = 0; i <= 100; i++) {
      const now = inkByProgress(s, due, i / 100);
      expect(now).toBeGreaterThanOrEqual(last - 1e-9);
      expect(now - last).toBeLessThan(s.total * (i === 0 ? 1 : 0.06));
      last = now;
    }
  });
});

describe('the pen', () => {
  const run = (p: Pen, seconds: number, gild = 0, dt = 1 / 60): number[] => {
    const seen: number[] = [];
    for (let t = 0; t < seconds; t += dt) {
      p.update(dt, gild);
      seen.push(p.drawn);
    }
    return seen;
  };

  it('draws only what the run has earned, forwards only', () => {
    const p = new Pen(made(), PACE);
    expect(run(p, 2).at(-1)).toBe(0);
    p.owe(3);
    const seen = run(p, 20);
    seen.forEach((v, i) => expect(v).toBeGreaterThanOrEqual(i > 0 ? (seen[i - 1] as number) : 0));
    expect(seen.at(-1)).toBeCloseTo(3, 4);
    // Owing less than before takes nothing back.
    p.owe(1);
    expect(run(p, 1).at(-1)).toBeCloseTo(3, 4);
  });

  it('goes on by the lines cleared: more lines, more strokes', () => {
    const drawn = (lines: number): number => {
      const p = new Pen(made(), PACE);
      p.clear(lines);
      run(p, 30);
      return p.drawn;
    };
    expect(drawn(1)).toBeCloseTo(PACE.perLine, 3);
    expect(drawn(2)).toBeCloseTo(2 * PACE.perLine, 3);
    expect(drawn(4)).toBeCloseTo(4 * PACE.perLine, 3);
    // And never beyond the last stroke.
    const p = new Pen(made(), PACE);
    p.clear(400);
    run(p, 60);
    expect(p.drawn).toBeCloseTo(p.script.total, 3);
    expect(p.figures).toBe(3);
  });

  it('draws a QUAD faster than a single line, but still as a hand draws', () => {
    const speed = (lines: number): number => {
      const p = new Pen(made(), PACE);
      p.clear(lines);
      p.update(1 / 60, 0);
      return p.drawn * 60;
    };
    expect(speed(4)).toBeGreaterThan(speed(1) * 1.5);
    expect(speed(4)).toBeLessThan(8);
  });

  it('counts a figure as finished only when its last stroke is drawn', () => {
    const p = new Pen(made(), PACE);
    p.owe((p.script.finished[0] as number) - 0.05);
    run(p, 20);
    expect(p.has(0)).toBe(false);
    p.owe(p.script.finished[0] as number);
    run(p, 5);
    expect(p.has(0)).toBe(true);
    expect(p.has(1)).toBe(false);
  });

  it('dries behind the hand and gilds no further than it has drawn', () => {
    const p = new Pen(made(), PACE);
    p.clear(3);
    for (let i = 0; i < 60; i++) {
      p.update(1 / 30, 99);
      expect(p.dry).toBeLessThanOrEqual(p.drawn + 1e-9);
      expect(p.gilded).toBeLessThanOrEqual(p.drawn + 1e-9);
    }
    run(p, 40, 99);
    expect(p.dry).toBeCloseTo(p.drawn, 2);
    expect(p.gilded).toBeCloseTo(p.drawn, 2);
  });

  it('wipes the sheet for a new run and begins the first figure again', () => {
    const p = new Pen(made(), PACE);
    p.complete();
    expect(p.has(2)).toBe(true);
    p.restart();
    expect(p.has(0)).toBe(false);
    run(p, PACE.wipe * 0.5);
    expect(p.wash).toBeLessThan(0.7);
    expect(p.drawn).toBeCloseTo(p.script.total, 6);
    run(p, PACE.wipe * 2);
    expect(p.wash).toBe(1);
    expect(p.drawn).toBeCloseTo((p.script.finished[0] as number) * PACE.begun, 3);
    expect(p.gilded).toBe(0);
  });
});
