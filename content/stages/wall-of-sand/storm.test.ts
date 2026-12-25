import { describe, expect, test } from 'vitest';
import { APART, COURSE, GLOWS, GUST, GUSTS, Gusts, Glows, PACE, Storm, along, comeBy, flicker, glowAt, gustShape, type Comfort } from './storm';

/** Always the same random numbers. */
const dice = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const ALL: Comfort = { events: 1, still: false };

describe('the course of the storm', () => {
  test('the wall comes nearer all the time and never steps back', () => {
    let last = Infinity;
    for (let i = 0; i <= 200; i++) {
      const at = along(COURSE.front, i / 200);
      expect(at).toBeLessThanOrEqual(last);
      last = at;
    }
  });

  test('at 60 % of a run, where the menu takes its picture, it stands high over a clear plain; at three quarters it is over the board; at the end the air is clear again', () => {
    expect(along(COURSE.front, 0.6)).toBeGreaterThan(450);
    expect(along(COURSE.dust, 0.6)).toBe(0);
    expect(along(COURSE.front, 0.75)).toBeLessThan(0);
    expect(along(COURSE.dust, 0.75)).toBeGreaterThan(0.9);
    expect(along(COURSE.dust, 1)).toBeLessThan(0.06);
    // The sand is there when the wall arrives, not before it and not after it.
    const arrives = Array.from({ length: 1000 }, (_, i) => i / 1000).find((x) => along(COURSE.front, x) < 60)!;
    expect(along(COURSE.dust, arrives)).toBeGreaterThan(0.3);
  });

  test('the hour tells how far a run has come', () => {
    for (const p of [0, 0.1, 0.3, 0.45, 0.6]) {
      const t = p / 0.6;
      expect(comeBy(t * t * (3 - 2 * t))).toBeCloseTo(p, 5);
    }
  });
});

describe('the storm in a run', () => {
  const run = (storm: Storm, seconds: number, progress: (t: number) => number, daylight: (t: number) => number, each?: (t: number) => void): void => {
    for (let i = 0; i < seconds * 30; i++) {
      storm.step(1 / 30, progress(i / 30), daylight(i / 30));
      each?.(i / 30);
    }
  };

  test('follows the run, and a sudden jump of it does not throw the wall over the board', () => {
    const storm = new Storm();
    run(storm, 20, () => 0.001, () => 0);
    expect(storm.at).toBeLessThan(0.02);
    let last = storm.at;
    run(storm, 60, () => 0.7, () => 1, () => {
      expect(storm.at).toBeGreaterThanOrEqual(last);
      expect(storm.at - last).toBeLessThan((PACE.fastest / 30) * 1.01);
      last = storm.at;
    });
    expect(storm.at).toBeGreaterThan(0.55);
    expect(storm.at).toBeLessThanOrEqual(0.7);
  });

  test('a new run lets it go and it comes up again on the horizon', () => {
    const storm = new Storm();
    run(storm, 100, () => 0.9, () => 1);
    expect(storm.at).toBeGreaterThan(0.85);
    const seen: number[] = [];
    run(storm, 12, () => 0.001, () => 0, () => seen.push(storm.here));
    expect(Math.min(...seen)).toBe(0);
    expect(storm.here).toBe(1);
    expect(storm.at).toBeLessThan(0.02);
    // While anything of it is to be seen it does not jump.
  });

  test('a run without an end has one storm after another', () => {
    const storm = new Storm();
    let over = 0;
    let was = storm.at;
    run(storm, 1100, () => 0, () => 1, () => {
      if (was < 0.72 && storm.at >= 0.72) over++;
      if (storm.at < was) expect(storm.here).toBe(0);
      was = storm.at;
    });
    expect(over).toBeGreaterThanOrEqual(2);
  });
});

describe('gusts', () => {
  test('one rises within two seconds, dies away, and has no jump', () => {
    const values = Array.from({ length: 400 }, (_, i) => gustShape(i / 20));
    const top = Math.max(...values);
    expect(top).toBeGreaterThan(0.85);
    expect(top).toBeLessThan(1.1);
    expect(values.indexOf(top) / 20).toBeLessThan(3);
    expect(values.at(-1)).toBeLessThan(0.01);
    for (let i = 1; i < values.length; i++) expect(Math.abs(values[i]! - values[i - 1]!)).toBeLessThan(0.08);
    expect(gustShape(-1)).toBe(0);
  });

  test('they come on their own, the more often the harder it blows, and never more at a time than the shaders know', () => {
    const count = (wind: number): number => {
      const gusts = new Gusts(dice(7));
      const starts = new Set<number>();
      for (let t = 0; t < 600; t += 0.1) {
        gusts.step(t, wind);
        expect(gusts.list).toHaveLength(GUSTS);
        gusts.list.forEach((g) => g.start > 0 && starts.add(g.start));
      }
      return starts.size;
    };
    expect(count(1)).toBeGreaterThan(count(0.3) * 1.3);
  });

  test('a clear is felt at once at the far right and later on the left', () => {
    const gusts = new Gusts(dice(3));
    gusts.send(100, 1);
    const reaches = (delay: number): number => {
      for (let t = 100; t < 120; t += 0.05) if (gusts.at(t, delay) > 0.3) return t;
      return Infinity;
    };
    expect(reaches(0)).toBeLessThan(101);
    expect(reaches(130 / GUST.speed)).toBeGreaterThan(reaches(0) + 2);
  });
});

describe('lightning inside the wall', () => {
  /** Every moment a flicker begins in ten minutes, with a QUAD every half minute. */
  const beats = (comfort: Comfort, share = 1): { at: number; az: number }[] => {
    const glows = new Glows(dice(11));
    const all: { at: number; az: number }[] = [];
    let quad = 5;
    for (let t = 0; t < 600; t += 1 / 60) {
      if (t > quad) {
        quad += 30;
        glows.storm(t, 1, comfort);
      }
      for (const g of glows.step(t, share, comfort)) for (const [b] of g.beats) all.push({ at: t + b, az: g.az });
      expect(glows.list).toHaveLength(GLOWS);
    }
    return all.sort((a, b) => a.at - b.at);
  };

  test('never flickers more than three times a second, whatever happens', () => {
    const all = beats(ALL);
    expect(all.length).toBeGreaterThan(200);
    for (let i = 1; i < all.length; i++) expect(all[i]!.at - all[i - 1]!.at).toBeGreaterThan(APART * 0.98);
    expect(1 / APART).toBeLessThan(3);
  });

  test('keeps away from the board', () => {
    for (const g of beats(ALL)) expect(Math.abs(g.az)).toBeGreaterThanOrEqual(15);
  });

  test('is one slow swell of light for who wants no flashes, and quiet for who wants no events', () => {
    const top = (still: boolean): number => Math.max(...Array.from({ length: 300 }, (_, i) => (flicker((i + 1) / 60, still) - flicker(i / 60, still)) * 60));
    expect(top(true)).toBeLessThan(top(false) / 5);
    expect(beats({ events: 1, still: true }).length).toBeLessThan(beats(ALL).length * 0.6);
    const glows = new Glows(dice(11));
    let born = 0;
    for (let t = 0; t < 200; t += 1 / 30) born += glows.step(t, 1, { events: 0, still: false }).length;
    expect(born).toBe(0);
  });

  test('a QUAD wakes it more than anything else, for a few seconds, and leaves nothing behind', () => {
    const light = (quad: boolean): number[] => {
      const glows = new Glows(dice(5));
      return Array.from({ length: 1200 }, (_, i) => {
        const t = i / 60;
        if (quad && i === 60) glows.storm(t, 1, ALL);
        glows.step(t, 0.1, ALL);
        return glows.list.reduce((s, g) => s + glowAt(g, t, false), 0);
      });
    };
    const [calm, quad] = [light(false), light(true)];
    const sum = (v: number[], from: number, to: number): number => v.slice(from * 60, to * 60).reduce((a, b) => a + b, 0);
    expect(sum(quad, 1, 9)).toBeGreaterThan(sum(calm, 1, 9) * 4 + 50);
    expect(Math.max(...quad.slice(17 * 60))).toBeLessThan(0.8);
  });
});
