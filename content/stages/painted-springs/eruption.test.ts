import { describe, expect, it } from 'vitest';
import { airTime, apexTime, arrivalAt, carry, EruptionClock, Fountains, habitSchema, JET, launchSpeed, rise, SLOTS, strengthAt, surgeAt, type Eruption } from './eruption';
import { GRAND, SPOUTER, springsGeysers } from './geysers';

const G = 12.5;
const K = 0.13;
const full: Eruption = { start: 10, length: 9.6, strength: 1, warn: 4 };

/** The largest jump of a function between two moments 1/240 s apart. */
function jump(of: (t: number) => number, from: number, to: number): number {
  let most = 0;
  let before = of(from);
  for (let t = from; t <= to; t += 1 / 240) {
    const v = of(t);
    most = Math.max(most, Math.abs(v - before));
    before = v;
  }
  return most;
}

describe('an eruption', () => {
  it('is nothing before its warning and after its end, and never jumps between', () => {
    for (const e of [full, { ...full, length: 4.6, strength: 0.44, warn: 0 }, { ...full, length: JET.attack + JET.release, warn: 1.6 }]) {
      expect(strengthAt(e, e.start - e.warn - 0.01)).toBe(0);
      expect(strengthAt(e, e.start + e.length + 0.01)).toBe(0);
      expect(jump((t) => strengthAt(e, t), 0, 40)).toBeLessThan(0.02);
    }
  });

  it('wells up in the vent before it goes, far below its strength', () => {
    let most = 0;
    for (let t = full.start - full.warn + 0.5; t < full.start; t += 0.02) {
      const s = strengthAt(full, t);
      expect(s).toBeGreaterThan(0);
      most = Math.max(most, s);
    }
    expect(most).toBeLessThanOrEqual(JET.simmer + 1e-9);
    // Without a warning it stays quiet until it starts.
    expect(strengthAt({ ...full, warn: 0 }, full.start - 0.5)).toBe(0);
  });

  it('comes in surges that grow, and reaches its strength', () => {
    // The quick spurts taken out, the surges are what is left.
    const smoothAt = (t: number): number => {
      let sum = 0;
      for (let i = -10; i <= 10; i++) sum += strengthAt(full, t + (i / 10) * (JET.spurt / 2));
      return sum / 21;
    };
    const crests: number[] = [];
    for (let t = full.start; t < full.start + full.length; t += 0.05) if (smoothAt(t) > smoothAt(t - 0.05) && smoothAt(t) >= smoothAt(t + 0.05)) crests.push(smoothAt(t));
    expect(crests.length).toBeGreaterThanOrEqual(3);
    expect(crests[1]).toBeGreaterThan(crests[0]!);
    let top = 0;
    for (let t = full.start; t < full.start + full.length; t += 0.01) top = Math.max(top, strengthAt(full, t));
    expect(top).toBeGreaterThan(0.9);
    expect(top).toBeLessThanOrEqual(1);
    for (let s = 0; s < 40; s += 0.05) expect(surgeAt(s)).toBeGreaterThan(0.3);
  });
});

describe('a drop in flight', () => {
  it('gets as high as it was thrown for and comes back to the vent', () => {
    for (const height of [15, 32, 42, 69]) {
      const v = launchSpeed(height, G, K);
      const top = apexTime(v, G, K);
      expect(rise(v, G, K, top)).toBeCloseTo(height, 3);
      expect(rise(v, G, K, top - 0.1)).toBeLessThan(height);
      expect(rise(v, G, K, top + 0.1)).toBeLessThan(height);
      const air = airTime(v, G, K);
      expect(air).toBeGreaterThan(top);
      expect(rise(v, G, K, air)).toBeCloseTo(0, 3);
      expect(rise(v, G, K, 0)).toBeCloseTo(0, 9);
    }
  });

  it('needs more speed for more height, and the air costs it some', () => {
    expect(launchSpeed(40, G, K)).toBeGreaterThan(launchSpeed(20, G, K));
    expect(launchSpeed(40, G, K)).toBeGreaterThan(Math.sqrt(2 * G * 40));
    expect(launchSpeed(40, G, 0.6)).toBeGreaterThan(launchSpeed(40, G, K));
  });

  it('gives its own way sideways up to the wind', () => {
    const drag = 0.85;
    expect(carry(5, 2, drag, 0)).toBeCloseTo(0, 9);
    expect(carry(5, 2, drag, 0.01) / 0.01).toBeCloseTo(5, 1);
    expect(carry(5, 2, drag, 20) - carry(5, 2, drag, 19)).toBeCloseTo(2, 4);
    expect(carry(0, -2, drag, 6)).toBeLessThan(0);
  });
});

describe('what the geysers have in the air', () => {
  it('never changes when more is asked of them: a longer eruption grows at its end only', () => {
    const f = new Fountains([12, 12]);
    expect(f.play(0, 5, 1, 8)).toBe('new');
    const at = (t: number): number => f.strength(0, t);
    const before = Array.from({ length: 90 }, (_, i) => at(5 + i / 30));
    expect(f.play(0, 8, 0.9, 9)).toBe('longer');
    before.forEach((v, i) => expect(at(5 + i / 30)).toBe(v));
    // It now lasts nine seconds from the second call.
    expect(f.until(0)).toBeCloseTo(17, 6);
    expect(at(14)).toBeGreaterThan(0.3);
    expect(f.strength(1, 8)).toBe(0);
  });

  it('keeps an earlier eruption playing under a stronger one', () => {
    const f = new Fountains([12]);
    f.play(0, 0, 0.4, 7);
    const earlier = f.strength(0, 2);
    expect(f.play(0, 2.5, 1, 9)).toBe('new');
    expect(f.strength(0, 2)).toBe(earlier);
    // The handover is as smooth as an eruption is.
    expect(jump((t) => f.strength(0, t), 0, 14)).toBeLessThan(0.02);
    expect(f.strength(0, 6)).toBeGreaterThan(0.5);
  });

  it('takes the slot whose spray came down longest ago', () => {
    const f = new Fountains([10]);
    for (let i = 0; i < SLOTS; i++) f.play(0, i * 30, 0.5 + i * 0.1, 6);
    const kept = f.slots.map((s) => s.start);
    f.play(0, SLOTS * 30, 1, 6);
    expect(f.slots.filter((s, i) => s.start !== kept[i]).length).toBe(1);
    expect(f.slots.map((s) => s.start)).not.toContain(0);
  });

  it('answers a call it cannot follow with nothing', () => {
    const f = new Fountains([10]);
    expect(f.play(3, 0, 1, 8)).toBe('none');
    expect(f.play(0, 0, 0, 8)).toBe('none');
    expect(f.strength(0, 2)).toBe(0);
    expect(f.until(0)).toBe(-Infinity);
  });
});

describe('the geysers’ own hours', () => {
  const p = springsGeysers.schema.parse({});
  interface Start { geyser: number; at: number; end: number; warn: number; strength: number }
  /** Twenty minutes of the basin with nobody playing. */
  function watch(arrival: number, amount = 1, seed = p.seed, minutes = 20): Start[] {
    const f = new Fountains(p.habits.map(() => 12));
    const clock = new EruptionClock(p.habits, seed);
    const starts: Start[] = [];
    const known = new Set<string>();
    for (let t = 0; t < minutes * 60; t += 1 / 20) {
      clock.update(t, arrival, f, (g) => g !== SPOUTER, amount);
      f.slots.forEach((e, i) => {
        const key = `${i}:${e.start}`;
        if (e.strength <= 0 || known.has(key)) return;
        known.add(key);
        starts.push({ geyser: Math.floor(i / SLOTS), at: e.start, end: e.start + e.length, warn: e.warn, strength: e.strength });
      });
    }
    return starts;
  }
  const day = watch(1);

  it('are kept by all four, each at its own pace', () => {
    const count = [0, 1, 2, 3].map((g) => day.filter((s) => s.geyser === g).length);
    for (const n of count) expect(n).toBeGreaterThan(7);
    expect(count[SPOUTER]).toBeGreaterThan(count[GRAND]! * 4);
  });

  it('are irregular: no wait is like the one before', () => {
    for (let g = 0; g < 4; g++) {
      const starts = day.filter((s) => s.geyser === g).map((s) => s.at);
      const waits = starts.slice(1).map((t, i) => t - starts[i]!);
      const mean = waits.reduce((a, b) => a + b, 0) / waits.length;
      const spread = Math.sqrt(waits.reduce((a, b) => a + (b - mean) ** 2, 0) / waits.length);
      expect(spread / mean).toBeGreaterThan(0.06);
      const alike = waits.filter((w, i) => i > 0 && Math.abs(w - waits[i - 1]!) < 0.2).length;
      expect(alike / waits.length, `geyser ${g}`).toBeLessThan(0.2);
    }
  });

  it('begin with a warning, and never higher than the geyser goes', () => {
    for (const s of day) {
      expect(s.warn).toBeGreaterThan(1);
      expect(s.strength).toBeGreaterThan(0);
      expect(s.strength).toBeLessThanOrEqual(1);
    }
    // What the grand geyser does by itself leaves the player something to earn.
    for (const s of day.filter((q) => q.geyser === GRAND)) expect(s.strength).toBeLessThan(0.75);
  });

  it('never let two of the large ones play at once', () => {
    const large = day.filter((s) => s.geyser !== SPOUTER).sort((a, b) => a.at - b.at);
    for (let i = 1; i < large.length; i++) expect(large[i]!.at).toBeGreaterThan(large[i - 1]!.end);
  });

  it('wait for the run to have come far enough', () => {
    const early = watch(0, 1, p.seed, 6);
    const woken = new Set(early.map((s) => s.geyser));
    p.habits.forEach((h, g) => expect(woken.has(g), `geyser ${g}`).toBe(h.from <= 0));
  });

  it('are quiet when the player wants no events, and lower when calm', () => {
    expect(watch(1, 0, p.seed, 5)).toEqual([]);
    const calm = watch(1, 0.5, p.seed, 5);
    expect(calm.length).toBeGreaterThan(3);
    for (const s of calm) expect(s.strength).toBeLessThanOrEqual(0.5);
  });

  it('are the same for the same seed only', () => {
    expect(watch(1, 1, p.seed, 5)).toEqual(watch(1, 1, p.seed, 5));
    expect(watch(1, 1, p.seed + 1, 5)).not.toEqual(watch(1, 1, p.seed, 5));
  });

  it('can be set for one geyser alone', () => {
    const h = habitSchema.parse({ every: [2, 3], length: [4, 5], strength: [1, 1] });
    expect(h.from).toBe(0);
    expect(h.warn).toBeGreaterThan(0);
  });
});

describe('how far a run has come', () => {
  it('goes by its progress, by the light where there is no goal, and shows everything in the menus', () => {
    expect(arrivalAt(0.4, 0.9)).toBe(0.4);
    expect(arrivalAt(0, 0)).toBe(0);
    expect(arrivalAt(0, 0.6)).toBe(0.6);
    expect(arrivalAt(0, 1)).toBe(1);
    expect(arrivalAt(1.4, 1)).toBe(1);
  });
});
