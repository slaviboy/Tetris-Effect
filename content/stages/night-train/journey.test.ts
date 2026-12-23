import { describe, expect, it } from 'vitest';
import { EDGE, FRONT, FRONTS, LAND_FAR, REGION_COUNT, VIEW, regionAtNumber } from './country';
import { Journey, TIMETABLE, morningOf, storyOf, topSpeed, wantedSpeed, type Signals } from './journey';

const DT = 1 / 60;
const QUIET: Signals = { progress: 0, daylight: 0, intensity: 0.45, calm: 0, heat: 0, pace: 1 };
/** The menus: a full day, no run. */
const MENU: Signals = { ...QUIET, daylight: 1 };
const fronts = (j: Journey): number[] => Array.from({ length: FRONTS }, (_, i) => j.frontAt(i));

/** The region at places all over the picture, near and far. */
function picture(j: Journey): number[] {
  const out: number[] = [];
  for (const d of [VIEW, 45, 80, 150, 300, LAND_FAR + VIEW]) for (let i = -8; i <= 8; i++) out.push(regionAtNumber((i / 8) * EDGE * d, d, j.from, fronts(j)));
  return out;
}

/** Lets `seconds` pass; `of` gives the signals at a moment. */
function travel(j: Journey, seconds: number, of: (t: number) => Partial<Signals>, each?: (t: number) => void): void {
  for (let i = 0; i < seconds / DT; i++) {
    j.step(DT, { ...QUIET, ...of(i * DT) });
    each?.(i * DT);
  }
}

describe('the speed', () => {
  it('follows the music and the play between slow and fast', () => {
    const at = (s: Partial<Signals>): number => wantedSpeed(TIMETABLE, { ...QUIET, ...s }, false);
    expect(at({ intensity: 0, calm: 1 })).toBe(TIMETABLE.slow);
    expect(at({ intensity: 1, heat: 1 })).toBe(TIMETABLE.fast);
    expect(at({ intensity: 0.8 })).toBeGreaterThan(at({ intensity: 0.4 }));
    expect(at({ intensity: 0.5, heat: 0.8 })).toBeGreaterThan(at({ intensity: 0.5 }));
    // However the pace is bound, there is a highest speed.
    expect(at({ intensity: 1, heat: 1, pace: 9 })).toBe(topSpeed(TIMETABLE));
  });

  it('changes gently however suddenly the music does', () => {
    const j = new Journey();
    let [speed, way, change] = [j.speed, j.distance, 0];
    let most = 0;
    let jerk = 0;
    travel(j, 90, (t) => ({ intensity: Math.floor(t / 7) % 2, calm: Math.floor(t / 11) % 2, heat: Math.floor(t / 5) % 2 }), () => {
      const now = (j.speed - speed) / DT;
      most = Math.max(most, Math.abs(now));
      jerk = Math.max(jerk, Math.abs(now - change));
      // The way is the speed added up: nothing is ever skipped.
      expect(j.distance - way).toBeCloseTo(((speed + j.speed) / 2) * DT, 9);
      [speed, way, change] = [j.speed, j.distance, now];
    });
    expect(most).toBeLessThanOrEqual(TIMETABLE.accel + 1e-6);
    expect(most).toBeGreaterThan(TIMETABLE.accel * 0.5);
    expect(jerk).toBeLessThan(0.05);
    expect(j.speed).toBeGreaterThan(0);
  });

  it('is about a fifth under reduced motion', () => {
    const way = (reduced: boolean): number => {
      const j = new Journey(TIMETABLE, reduced);
      travel(j, 60, () => ({ intensity: 0.7 }));
      return j.distance;
    };
    expect(way(true) / way(false)).toBeCloseTo(TIMETABLE.reduced, 1);
  });
});

describe('the story of a run', () => {
  it('reaches the regions at their own share of the run', () => {
    const { arrivals } = TIMETABLE;
    expect(storyOf(0, arrivals)).toBe(0);
    arrivals.forEach((at, k) => {
      expect(Math.floor(storyOf(at - 1e-6, arrivals))).toBe(k);
      expect(storyOf(at, arrivals)).toBe(k + 1);
    });
    expect(storyOf(1, arrivals)).toBeLessThan(REGION_COUNT);
  });

  it('is night until the lake, and full morning only at the coast', () => {
    for (let k = 0; k <= 2.5; k += 0.1) expect(morningOf(k)).toBe(0);
    for (let k = 0; k < 5.98; k += 0.02) expect(morningOf(k + 0.02)).toBeGreaterThanOrEqual(morningOf(k));
    expect(morningOf(4.5)).toBeLessThan(0.5);
    expect(morningOf(5.9)).toBe(1);
    expect(morningOf(5.9 + REGION_COUNT)).toBe(1);
  });

  it('goes through the six regions in order, in one picture that never jumps', () => {
    const j = new Journey();
    const seen: number[] = [];
    let last = picture(j);
    let hour = 0;
    travel(j, 400, (t) => ({ progress: Math.min(1, t / 380), daylight: Math.min(1, t / 230), intensity: 0.6 }), () => {
      const now = picture(j);
      // A border passes at the speed of the land: nothing in the picture changes by more than that in one frame.
      now.forEach((r, i) => expect(Math.abs(r - last[i]!)).toBeLessThan(0.05));
      last = now;
      const middle = Math.round(now[8]!);
      if (seen[seen.length - 1] !== middle) seen.push(middle);
      expect(j.pending).toBeNull();
      expect(j.morning).toBeGreaterThanOrEqual(hour - 1e-9);
      hour = j.morning;
    });
    expect(seen).toEqual([0, 1, 2, 3, 4, 5]);
    expect(j.morning).toBeGreaterThan(0.95);
  });

  it('lays a border where nobody can see it', () => {
    const j = new Journey();
    travel(j, 2, () => ({}));
    let laid = 0;
    let before = 0;
    let last = picture(j);
    travel(j, 200, (t) => ({ progress: t / 200, daylight: 1 }), () => {
      const now = picture(j);
      if (j.newest > before) {
        laid++;
        before = j.newest;
        // Its nearest edge is still beyond the right of the picture.
        expect(j.frontAt(j.fronts.length - 1)).toBeCloseTo(FRONT.lead, 0);
        now.forEach((r, i) => expect(Math.abs(r - last[i]!)).toBeLessThan(0.05));
      }
      last = now;
    });
    expect(laid).toBe(5);
  });

  it('keeps two borders apart in a run that hurries', () => {
    const j = new Journey();
    travel(j, 1, () => ({}));
    // Two regions become due together: the second waits for its turn (and one more than that would be a leap).
    travel(j, 60, (t) => ({ progress: Math.min(0.28, t / 20), daylight: 0.5 }));
    travel(j, 60, (t) => ({ progress: Math.min(0.43, 0.28 + t / 20), daylight: 0.8 }), () => {
      for (let i = 1; i < j.fronts.length; i++) expect(j.fronts[i]! - j.fronts[i - 1]!).toBeGreaterThanOrEqual(TIMETABLE.stretch - 1e-6);
    });
    expect(j.newest).toBe(2);
  });
});

describe('what can only happen in the dark', () => {
  it('waits with the night of a new run until a tunnel hides the land', () => {
    const j = new Journey();
    travel(j, 20, () => ({ progress: 0.8, daylight: 1 }));
    expect(j.from).toBe(5);
    expect(j.morning).toBeGreaterThan(0.6);
    j.step(DT, { ...QUIET, progress: 0, daylight: 0 });
    expect(j.pending).toBe(REGION_COUNT);
    // The coast and its morning stay until then.
    const before = picture(j);
    travel(j, 1, () => ({}));
    expect(picture(j).map(Math.round)).toEqual(before.map(Math.round));
    j.arrive();
    expect(j.pending).toBeNull();
    expect(j.from).toBe(0);
    expect(j.morning).toBe(0);
    expect(picture(j).every((r) => r === 0)).toBe(true);
  });

  it('arrives by itself when there is no tunnel', () => {
    const j = new Journey();
    travel(j, 5, () => ({ progress: 0.8, daylight: 1 }));
    travel(j, 7, () => ({}));
    expect(j.pending).toBeNull();
    expect(j.from).toBe(0);
  });

  it('is a leap of more than one region', () => {
    const j = new Journey();
    travel(j, 2, () => ({ progress: 0.05, daylight: 0.05 }));
    travel(j, 0.1, () => ({ progress: 0.5, daylight: 0.8 }));
    expect(Math.floor(j.pending!)).toBe(3);
  });

  it('leaps to the next region for a QUAD, but never past the coast of this run', () => {
    const j = new Journey();
    travel(j, 2, () => ({ progress: 0.3, daylight: 0.4 }));
    expect(j.from).toBe(2);
    const hour = j.morning;
    j.leap();
    expect(j.from).toBe(3);
    // The land is another; the hour goes on as the run does.
    j.step(DT, { ...QUIET, progress: 0.3, daylight: 0.4 });
    expect(j.morning).toBeCloseTo(hour, 2);
    for (let i = 0; i < 5; i++) j.leap();
    expect(j.from).toBe(5);
  });

  it('does not lay the region a leap has already brought', () => {
    const j = new Journey();
    travel(j, 2, () => ({ progress: 0.3, daylight: 0.4 }));
    j.leap();
    travel(j, 40, (t) => ({ progress: 0.3 + t * 0.004, daylight: 0.6 }));
    expect(j.fronts.length).toBe(0);
    expect(j.from).toBe(3);
  });
});

describe('without a run', () => {
  it('starts where the timetable says, and travels on by its own clock', () => {
    const j = new Journey();
    j.step(DT, MENU);
    expect(j.story).toBe(TIMETABLE.start);
    travel(j, TIMETABLE.regionSeconds, () => MENU);
    expect(j.story).toBeCloseTo(TIMETABLE.start + 1, 1);
  });

  it('comes from the coast’s morning into the evening of the next fields, not into sudden night', () => {
    const j = new Journey({ ...TIMETABLE, start: 5.8, regionSeconds: 30 });
    let last = -1;
    let least = 1;
    travel(j, 60, () => MENU, () => {
      if (last >= 0) expect(Math.abs(j.morning - last)).toBeLessThan(0.01);
      last = j.morning;
      least = Math.min(least, last);
    });
    expect(least).toBeLessThan(0.05);
    expect(j.story).toBeGreaterThan(REGION_COUNT);
  });

  it('goes on when nothing measures the run, once it has been patient', () => {
    const j = new Journey();
    travel(j, TIMETABLE.patience - 5, () => ({}));
    expect(j.story).toBe(0);
    travel(j, 5 + TIMETABLE.regionSeconds, () => ({}));
    expect(j.story).toBeGreaterThan(0.8);
  });
});
