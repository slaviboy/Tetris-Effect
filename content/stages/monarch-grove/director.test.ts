import { describe, expect, it } from 'vitest';
import { CLEAR_SLOTS, Director, LOCK_SLOTS, TEMPER, type Company, type Moment } from './director';
import { TREES } from './grove';

const company: Company = {
  riverLasts: 15.8,
  breathPeriod: 7.83,
  clusters: [
    [[-15, 2, -5], [-18, -3, -7]],
    [[16, 2, -9], [20, 5, -12]],
  ],
};
const calm: Moment = { dt: 1 / 60, daylight: 0, progress: 0, heat: 0, intensity: 0.5, phrase: -1 };
const made = (): Director => new Director(TEMPER, company);
/** Lets `seconds` pass. */
const live = (d: Director, seconds: number, m: Partial<Moment> | ((t: number) => Partial<Moment>) = {}): void => {
  for (let t = 0; t < seconds; t += 1 / 60) d.update({ ...calm, ...(typeof m === 'function' ? m(t) : m) });
};
const share = (d: Director): number => d.trees.reduce((s, t) => s + t.active, 0) / d.trees.length;

describe('the sun in the grove', () => {
  it('wakes tree after tree, the ones against the light first and the nearest last', () => {
    const d = made();
    const woke = new Map<number, number>();
    live(d, 60, (t) => {
      d.trees.forEach((s, i) => {
        if (s.awake && !woke.has(i)) woke.set(i, t);
      });
      return { daylight: t / 60 };
    });
    const order = [...woke.keys()].map((i) => TREES[i]!.dawn);
    expect(order).toHaveLength(TREES.length);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // Never two in the same moment.
    const times = [...woke.values()];
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThan(0.5);
    const first = TREES[[...woke.keys()][0]!]!;
    const last = TREES[[...woke.keys()].at(-1)!]!;
    expect(first.size).not.toBe('near');
    expect(['near', 'fine']).toContain(last.size);
  });

  it('comes down a tree at the pace it is given, and leaves it in the evening', () => {
    const d = made();
    live(d, 1, { daylight: 0 });
    live(d, TEMPER.wakeSeconds / 2, { daylight: 0.07 });
    const i = TREES.findIndex((t) => t.id === 'left-deep');
    expect(d.trees[i]!.front).toBeCloseTo(0.5, 1);
    expect(d.trees[i]!.lift).toBeCloseTo(TEMPER.wakeSeconds / 2, 1);
    live(d, TEMPER.wakeSeconds, { daylight: 0.07 });
    expect(d.trees[i]!.front).toBeGreaterThan(1);
    // The light that stands still leaves it awake; the light that falls puts it to sleep, without a jump.
    live(d, 2, { daylight: 0.07 });
    expect(d.trees[i]!.awake).toBe(true);
    const front = d.trees[i]!.front;
    live(d, 1 / 60, { daylight: 0.069 });
    expect(d.trees[i]!.awake).toBe(false);
    expect(front - d.trees[i]!.front).toBeLessThan(0.01);
  });

  it('is gone from the whole wood seconds after a run has begun from the menus, when the night has fallen', () => {
    const d = made();
    live(d, 5, { daylight: 1 });
    // The host's light, falling towards the night of a new run (`easeDaylight`).
    const light = (t: number): number => Math.exp(-t / 1.5);
    live(d, 1.5, (t) => ({ daylight: light(t) }));
    // Half-way down the trees still stand in the last of it.
    for (const s of d.trees) {
      expect(s.front).toBeGreaterThan(0.3);
      expect(s.front).toBeLessThan(0.7);
    }
    live(d, 1.5, (t) => ({ daylight: light(1.5 + t) }));
    for (const s of d.trees) {
      expect(s.front).toBe(0);
      expect(s.awake).toBe(false);
    }
    // The first lines then bring the sun to the trees whose hour it is, and to no others.
    const now = 0.15;
    live(d, 1, { daylight: now });
    d.trees.forEach((s, i) => expect(s.awake, TREES[i]!.id).toBe(TREES[i]!.dawn <= now));
    expect(d.trees.filter((s) => s.awake).length).toBeGreaterThan(0);
  });

  it('is simply there when a world opens by day (the menus), with nothing startled', () => {
    const d = made();
    live(d, 1 / 60, { daylight: 1 });
    for (const t of d.trees) {
      expect(t.front).toBeGreaterThan(1);
      expect(t.lift).toBeGreaterThan(100);
      expect(t.active).toBeGreaterThan(0.2);
    }
    // And a new run begins at night: all asleep at once, behind the transition.
    live(d, 1 / 60, { daylight: 0 });
    for (const t of d.trees) expect(t.front).toBe(0);
  });
});

describe('how many are in the air', () => {
  it('a few at night, many by day, more as the run goes on, never all', () => {
    const at = (m: Partial<Moment>): number => {
      const d = made();
      live(d, 30, m);
      return share(d);
    };
    const night = at({ daylight: 0 });
    const day = at({ daylight: 1, progress: 0.6 });
    const late = at({ daylight: 1, progress: 1 });
    const hot = at({ daylight: 1, progress: 1, heat: 1, intensity: 1 });
    expect(night).toBeLessThan(0.03);
    expect(day).toBeGreaterThan(night * 10);
    expect(late).toBeGreaterThan(day);
    expect(hot).toBeGreaterThan(late);
    expect(hot).toBeLessThan(0.65);
  });
});

describe('what a clear sets off', () => {
  it('grows with the lines', () => {
    const slot = (lines: number): { share: number; open: number; long: number } => {
      const d = made();
      d.clear(lines, 1);
      return d.clears.find((c) => c.share > 0)!;
    };
    const [one, two, three] = [slot(1), slot(2), slot(3)];
    expect(one.share).toBeLessThan(two.share);
    expect(two.share).toBeLessThan(three.share);
    expect(one.open).toBeLessThan(two.open);
    expect(two.open).toBeLessThan(three.open);
    expect(one.long).toBeLessThan(three.long);
  });

  it('is a river for four lines, a second one with the other half, and never a river cut short', () => {
    const d = made();
    d.clear(4, 1);
    expect(d.rivers.filter((r) => r.share > 0)).toHaveLength(1);
    const first = { ...d.rivers[0] };
    live(d, 4);
    d.clear(4, 1);
    expect(d.rivers.filter((r) => r.share > 0)).toHaveLength(2);
    expect(d.rivers[0]).toEqual(first);
    const second = { ...d.rivers[1] };
    live(d, 4);
    // Both halves are out: a third QUAD lifts as many as three lines do, and leaves the rivers alone.
    d.clear(4, 1);
    expect(d.rivers[0]).toEqual(first);
    expect(d.rivers[1]).toEqual(second);
    expect(d.clears.filter((c) => c.share === TEMPER.clearShares[2])).toHaveLength(1);
    live(d, company.riverLasts);
    d.clear(4, 1);
    expect(d.rivers[0].start).toBeGreaterThan(first.start);
  });

  it('is never overwritten while anyone it lifted is still up', () => {
    const d = made();
    for (let i = 0; i < CLEAR_SLOTS + 3; i++) {
      d.clear(1, 1);
      live(d, 0.2);
    }
    const starts = d.clears.map((c) => c.start);
    expect(new Set(starts).size).toBe(CLEAR_SLOTS);
    d.clear(2, 1);
    expect(d.clears.map((c) => c.start)).toEqual(starts);
    live(d, 9);
    d.clear(2, 1);
    expect(d.clears.map((c) => c.start)).not.toEqual(starts);
  });

  it('follows the comfort settings: less of it, or nothing', () => {
    const off = made();
    off.clear(4, 0);
    off.lock(2, 0);
    expect(off.rivers.every((r) => r.share === 0)).toBe(true);
    expect(off.clears.every((c) => c.share === 0)).toBe(true);
    expect(off.locks.every((l) => l.start < 0)).toBe(true);
    const quarter = made();
    quarter.clear(4, 0.25);
    expect(quarter.rivers[0].share).toBeCloseTo(TEMPER.riverShare / 4, 6);
    expect(Math.max(...quarter.clears.map((c) => c.open))).toBeLessThan(0.6);
  });
});

describe('what a landing sets off', () => {
  it('is a shiver on the side the piece came down, each time in another cluster', () => {
    const d = made();
    d.lock(1, 1);
    d.lock(8, 1);
    d.lock(2, 1);
    const felt = d.locks.filter((l) => l.start > 0);
    expect(felt.map((l) => Math.sign(l.x))).toEqual([-1, 1, -1]);
    expect(felt[0]!.x).not.toBe(felt[2]!.x);
  });

  it('waits for a free place rather than cutting one off', () => {
    const d = made();
    for (let i = 0; i < LOCK_SLOTS + 2; i++) d.lock(1, 1);
    const kept = d.locks.map((l) => l.start);
    live(d, 1);
    d.lock(1, 1);
    expect(d.locks.map((l) => l.start)).toEqual(kept);
    live(d, 3);
    d.lock(1, 1);
    expect(d.locks.map((l) => l.start)).not.toEqual(kept);
  });
});

describe('the breath', () => {
  const wrapped = (v: number): number => ((((v % 1) + 1.5) % 1) - 0.5);

  it('comes into step with the music and stays there, without ever jumping or standing still', () => {
    const d = made();
    const period = 7.826;
    let last = d.turn;
    let slowest = Infinity;
    let fastest = 0;
    let t = 0;
    for (; t < 60; t += 1 / 60) {
      d.update({ ...calm, phrase: (((t + 3.1) / period) % 1 + 1) % 1 });
      const pace = (d.turn - last) * 60 * company.breathPeriod;
      slowest = Math.min(slowest, pace);
      fastest = Math.max(fastest, pace);
      last = d.turn;
    }
    expect(Math.abs(wrapped((t + 3.1) / period - d.turn))).toBeLessThan(0.02);
    expect(slowest).toBeGreaterThan(0.65);
    expect(fastest).toBeLessThan(1.35);
  });

  it('goes on by itself without music, and through a pause in time', () => {
    const d = made();
    const from = d.turn;
    live(d, company.breathPeriod);
    expect(d.turn - from).toBeCloseTo(1, 1);
    const at = d.turn;
    d.update({ ...calm, dt: 0, phrase: 0.4 });
    expect(d.turn).toBe(at);
  });
});
