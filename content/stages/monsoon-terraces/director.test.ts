import { describe, expect, it } from 'vitest';
import { along, burns, directorSchema, DROPS, GUST, gustAt, litAt, MonsoonDirector, runOf, spillAt, spillReaches, type Place, type RunSignals } from './director';
import stage from './stage.json';

const p = directorSchema.parse(stage.environment.layers.find((l) => l.type === 'monsoonWeather')!.params);
const calm: RunSignals = { time: 0, dt: 1 / 60, progress: 0, daylight: 0, heat: 0, danger: 0, intensity: 0, motion: 0 };
/** Runs a director for `seconds` and hands every step to `each`. */
const run = (d: MonsoonDirector, from: number, seconds: number, s: Partial<RunSignals> = {}, each?: (time: number) => void, hz = 60): number => {
  const n = Math.round(seconds * hz);
  for (let i = 1; i <= n; i++) {
    const time = from + i / hz;
    d.update({ ...calm, ...s, time, dt: 1 / hz });
    each?.(time);
  }
  return from + n / hz;
};
const place = (azimuth: number): Place => ({ x: azimuth, y: -15, z: -40, azimuth, room: 2 });
const waters: [Place[], Place[]] = [[-22, -25, -27, -31].map(place), [22, 24, 28, 32].map(place)];

describe('the run', () => {
  it('thins the rain, plants the fields, raises steam and sends the walkers home', () => {
    const at = (progress: number): MonsoonDirector => {
      const d = new MonsoonDirector(p);
      run(d, 0, 0.1, { progress });
      return d;
    };
    let before = at(0);
    expect(before.rain).toBeCloseTo(1);
    for (const progress of [0.2, 0.4, 0.6, 0.8, 1]) {
      const d = at(progress);
      expect(d.rain).toBeLessThan(before.rain);
      expect(d.planted).toBeGreaterThanOrEqual(before.planted);
      expect(d.steam).toBeGreaterThanOrEqual(before.steam);
      before = d;
    }
    expect(before.rain).toBeLessThan(0.05);
    expect(before.planted).toBe(1);
    expect(before.walkers).toBe(0);
    expect(at(0.3).walkers).toBe(1);
  });

  it('goes by the daylight where that says more: long runs, and the menus', () => {
    expect(runOf(0, 0)).toBeCloseTo(0);
    expect(runOf(0, 1)).toBeCloseTo(0.6);
    expect(runOf(0.9, 1)).toBe(0.9);
    // The host turns 0..0.6 of a run into a soft daylight; this turns it back.
    for (const t of [0.1, 0.3, 0.5]) {
      const s = t / 0.6;
      expect(runOf(0, s * s * (3 - 2 * s))).toBeCloseTo(t, 6);
    }
  });

  it('follows the run without a jump', () => {
    const d = new MonsoonDirector(p);
    run(d, 0, 1);
    let rain = d.rain;
    run(d, 1, 12, { progress: 0.7 }, () => {
      expect(Math.abs(d.rain - rain)).toBeLessThan(0.02);
      rain = d.rain;
    });
    expect(rain).toBeCloseTo(along(p.rain.run, 0.7), 1);
  });
});

describe('a QUAD', () => {
  it('stops the rain, brings a dusk and lights the lanterns from the lowest step to the highest', () => {
    const d = new MonsoonDirector(p);
    let t = run(d, 0, 5);
    d.clear(t, 4, false, 1);
    const quad = t;
    t = run(d, t, 1.5);
    expect(d.falling).toBeLessThan(0.05);
    // The dusk takes its time.
    expect(d.hush).toBeGreaterThan(0.3);
    expect(d.hush).toBeLessThan(0.75);
    t = run(d, t, 5);
    expect(d.hush).toBeGreaterThan(0.9);
    for (let o = 0.05; o <= 1.001; o += 0.05) expect(litAt(p.feast, o)).toBeGreaterThan(litAt(p.feast, o - 0.05));
    expect(litAt(p.feast, 1)).toBeLessThan(10);
    // Half way up they burn when the light is half way up, not before.
    const mid = quad + litAt(p.feast, 0.5);
    expect(burns(p.feast, d.feast, 0.5, 0.3, mid - 0.05)).toBe(0);
    expect(burns(p.feast, d.feast, 0.5, 0.3, mid + 1)).toBe(1);
    // They stay a while, and then the rain comes back.
    t = run(d, t, quad + p.feast.last + p.feast.stay - 0.1 - t);
    expect(d.feasting(t)).toBe(true);
    for (const o of [0, 0.4, 1]) expect(burns(p.feast, d.feast, o, 0.9, t)).toBeGreaterThan(0.99);
    t = run(d, t, 0.2 + p.feast.out);
    expect(d.feasting(t)).toBe(false);
    for (const o of [0, 0.4, 1]) for (const whim of [0, 0.5, 1]) expect(burns(p.feast, d.feast, o, whim, t)).toBeLessThan(0.02);
    run(d, t, p.feast.wet);
    expect(d.falling).toBeGreaterThan(0.9);
    expect(d.hush).toBeLessThan(0.05);
  });

  it('never jumps, whatever comes', () => {
    const d = new MonsoonDirector(p);
    let t = run(d, 0, 3);
    let last = { hush: d.hush, glow: d.glow, falling: d.falling };
    const watch = (): void => {
      expect(Math.abs(d.hush - last.hush)).toBeLessThan(0.02);
      expect(Math.abs(d.glow - last.glow)).toBeLessThan(0.05);
      expect(Math.abs(d.falling - last.falling)).toBeLessThan(0.06);
      last = { hush: d.hush, glow: d.glow, falling: d.falling };
    };
    d.clear(t, 4, false, 1);
    t = run(d, t, 9, {}, watch);
    d.clear(t, 4, true, 1);
    t = run(d, t, 30, { progress: 0.5 }, watch);
    d.clear(t, 4, false, 0.5);
    run(d, t, 30, { progress: 0.9 }, watch);
  });

  it('keeps burning lanterns longer when a second one comes, without lighting them anew', () => {
    const d = new MonsoonDirector(p);
    d.clear(10, 4, false, 1);
    const { start, end } = { ...d.feast };
    d.clear(18, 4, false, 1);
    expect(d.feast.start).toBe(start);
    expect(d.feast.end).toBeGreaterThan(end);
    expect(d.feast.lift).toBe(18);
    for (const t of [19, 20, 21, 22]) d.clear(t, 4, false, 1);
    expect(d.feast.end - d.feast.start).toBeLessThanOrEqual(p.feast.most);
    // Long after, it is a new evening.
    d.clear(100, 4, false, 1);
    expect(d.feast.start).toBe(100);
  });

  it('keeps to what the player wants of sudden events', () => {
    const none = new MonsoonDirector(p);
    none.clear(5, 4, true, 0);
    expect(none.feasting(6)).toBe(false);
    // The water still comes over the banks: that is the answer to the lines.
    expect(none.spills.some((s) => s.start > 4)).toBe(true);
    const half = new MonsoonDirector(p);
    half.clear(5, 4, false, 0.5);
    expect(half.feast.strength).toBe(0.5);
  });
});

describe('water over the banks', () => {
  it('runs from the top step down, further for more lines', () => {
    const [one, two, three, four] = p.spill.to;
    expect(one).toBeGreaterThan(two);
    expect(two).toBeGreaterThan(three);
    expect(three).toBeGreaterThan(four);
    expect(four).toBe(0);
    let last = -1;
    for (let rank = p.spill.from; rank >= 0.02; rank -= 0.03) {
      const at = spillReaches(p.spill, 0, rank);
      expect(at).toBeGreaterThan(last);
      last = at;
      // Dry before, running just after, and dry again later.
      expect(spillAt(p.spill, 0, rank, at - 0.01)).toBe(0);
      if (rank > 0.12) expect(spillAt(p.spill, 0, rank, at + 0.4)).toBeGreaterThan(0.9);
      expect(spillAt(p.spill, 0, rank, at + p.spill.runs + 0.01)).toBe(0);
    }
    // All of it within some five seconds.
    expect(last + p.spill.runs + p.spill.wait).toBeLessThan(6);
    // Nothing above where it begins, nothing below where it ends, and a soft end.
    expect(spillAt(p.spill, one, one - 0.01, 9)).toBe(0);
    expect(spillReaches(p.spill, 0, p.spill.from + 0.01)).toBe(Infinity);
    expect(spillAt(p.spill, one, one + 0.05, spillReaches(p.spill, one, one + 0.05) + 0.4)).toBeLessThan(0.7);
  });

  it('lets a clear’s own water run before the music sends more', () => {
    const d = new MonsoonDirector(p);
    d.overflow(10, 0.4, 0.4);
    const first = d.spills.findIndex((s) => s.start === 10);
    expect(first).toBeGreaterThanOrEqual(0);
    for (const t of [10.5, 11, 11.5]) d.overflow(t, 0.4, 0.4);
    // Every slot gets its turn, and none is cut short.
    for (const s of d.spills) if (s.start > 0) expect([10, 10.5, 11]).toContain(s.start);
  });
});

describe('a landing', () => {
  it('lets one drop fall for a hard drop and the landing it ends in', () => {
    const d = new MonsoonDirector(p);
    const a = d.land(5, 2, true, waters);
    const b = d.land(5.016, 2, false, waters);
    expect(b).toBe(a);
    expect(a!.strength).toBe(p.drop.hard);
    expect(d.drops.filter((o) => o.start > 0)).toHaveLength(1);
    expect(d.land(6, 2, false, waters)!.strength).toBe(p.drop.lock);
  });

  it('falls on the side of the piece, farther out towards the edge of the board', () => {
    const mean = (column: number): number => {
      const d = new MonsoonDirector(p);
      let sum = 0;
      for (let i = 0; i < 12; i++) sum += d.land(5 + i, column, false, waters)!.x;
      return sum / 12;
    };
    for (const c of [0, 1.5, 3]) expect(mean(c)).toBeLessThan(-21);
    for (const c of [7, 8.5, 10]) expect(mean(c)).toBeGreaterThan(21);
    // The middle takes the sides in turn.
    expect(Math.abs(mean(5))).toBeLessThan(8);
  });

  it('never hits the same place twice running', () => {
    const d = new MonsoonDirector(p);
    let last = '';
    for (let i = 0; i < 60; i++) {
      const o = d.land(5 + i * 0.7, [2, 2, 0, 4, 1, 9, 9, 7, 5, 5][i % 10], i % 3 === 0, waters)!;
      const at = `${o.x}`;
      expect(at).not.toBe(last);
      last = at;
    }
  });

  it('forgets none that is still falling', () => {
    const d = new MonsoonDirector(p);
    // The fastest hands: five pieces a second.
    for (let i = 0; i < 40; i++) d.land(5 + i * 0.2, i % 10, false, waters);
    const now = 5 + 39 * 0.2;
    expect(d.drops.filter((o) => now - o.start < p.drop.fall).length).toBeGreaterThanOrEqual(3);
    expect(DROPS * 0.2).toBeGreaterThan(p.drop.fall + 0.5);
  });

  it('is quiet where there is no water', () => {
    expect(new MonsoonDirector(p).land(5, 2, false, [[], waters[1]])).toBeNull();
  });
});

describe('wind, and lanterns for the end of the music', () => {
  it('sends one gust at a time, from the left and from the right in turn', () => {
    const d = new MonsoonDirector(p);
    d.blow(10, 0.8);
    const side = d.gust.side;
    d.blow(12, 0.8);
    expect(d.gust.start).toBe(10);
    // It crosses the whole valley and dies down behind itself.
    const lull = (time: number): number => Math.max(...[-90, -40, 0, 40, 90].map((x) => gustAt(d.gust, x, -50, time)));
    let most = 0;
    for (let t = 10; t < 26; t += 0.1) most = Math.max(most, lull(t));
    expect(most).toBeGreaterThan(0.5);
    const past = 10 + (GUST.from * 2 + GUST.trail * 2) / GUST.speed;
    d.blow(past + 0.1, 0.8);
    expect(d.gust.side).toBe(-side);
  });

  it('reaches the near hill before the far one and never jumps', () => {
    const g = { start: 0, side: 1, strength: 1 };
    const peak = (x: number): number => {
      let best = 0;
      let when = 0;
      for (let t = 0; t < 14; t += 0.05) if (gustAt(g, x, -40, t) > best) [best, when] = [gustAt(g, x, -40, t), t];
      return when;
    };
    expect(peak(-60)).toBeLessThan(peak(0));
    expect(peak(0)).toBeLessThan(peak(60));
    for (let t = 0; t < 14; t += 1 / 60) expect(Math.abs(gustAt(g, 20, -40, t + 1 / 60) - gustAt(g, 20, -40, t))).toBeLessThan(0.12);
  });

  it('holds one vigil at a time', () => {
    const d = new MonsoonDirector(p);
    d.watch(10, 0.2, 13);
    d.watch(15, 0.5, 13);
    expect(d.vigil).toEqual({ start: 10, end: 23, share: 0.2 });
    d.watch(23 + p.feast.out + 0.1, 0.3, 5);
    expect(d.vigil.share).toBe(0.3);
  });
});

describe('time', () => {
  it('runs the same at thirty and at a hundred and forty-four frames a second', () => {
    const play = (hz: number): MonsoonDirector => {
      const d = new MonsoonDirector(p);
      let t = run(d, 0, 4, { progress: 0.1 }, undefined, hz);
      d.clear(t, 4, false, 1);
      t = run(d, t, 6, { progress: 0.3, motion: 0.5 }, undefined, hz);
      run(d, t, 9, { progress: 0.5, danger: 1 }, undefined, hz);
      return d;
    };
    const a = play(30);
    const b = play(144);
    for (const k of ['rain', 'dry', 'hush', 'glow', 'planted', 'steam', 'walkers', 'wind'] as const) expect(Math.abs(a[k] - b[k]), k).toBeLessThan(0.02);
  });

  it('survives a long pause', () => {
    const d = new MonsoonDirector(p);
    d.update({ ...calm, time: 1, dt: 1 / 60 });
    d.update({ ...calm, time: 60, dt: 59, progress: 1 });
    for (const k of ['rain', 'hush', 'glow', 'planted', 'steam', 'walkers', 'wind'] as const) {
      expect(Number.isFinite(d[k])).toBe(true);
      expect(d[k]).toBeGreaterThanOrEqual(0);
    }
  });
});
