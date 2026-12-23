import { describe, expect, it } from 'vitest';
import { FAR_TRACK, VIEW } from './country';
import { COACH, expressLayer } from './express';
import { TIMETABLE, topSpeed } from './journey';
import { Traffic, coachesFor } from './traffic';
import { REACH, TunnelRun, lampSpacing, wallAt, type TunnelOptions } from './tunnelRun';
import { lampGap, wallStretches } from './tunnel';

const DT = 1 / 60;
const ENGINE = expressLayer.schema.parse({}).engine;
const TRAINS = { coach: COACH, engine: ENGINE, speed: 23, coaches: [3, 5, 8, 12], longest: 14 } as const;

describe('a train on the far track', () => {
  it('is as long as the clear was big', () => {
    expect([1, 2, 3, 4].map((n) => coachesFor(n, TRAINS))).toEqual([3, 5, 8, 12]);
    expect(coachesFor(9, TRAINS)).toBe(12);
    expect(coachesFor(4, { coaches: [3, 5, 8, 99], longest: 14 })).toBe(14);
  });

  it('comes in at the right, passes, and is gone before it is put away', () => {
    const t = new Traffic(TRAINS);
    expect(t.busy).toBe(false);
    expect(t.send(5)).toBe(true);
    const train = t.trains.find((x) => x.active)!;
    expect(train.head).toBe(t.edge);
    let last = train.head;
    let seconds = 0;
    while (t.busy) {
      t.step(DT, 13);
      seconds += DT;
      if (!train.active) break;
      expect(last - train.head).toBeCloseTo(36 * DT, 9);
      last = train.head;
    }
    // The end of its last coach had left on the other side.
    expect(last + ENGINE + 5 * COACH - 36 * DT).toBeLessThan(-t.edge + 1e-6);
    expect(seconds).toBeCloseTo((2 * t.edge + ENGINE + 5 * COACH) / 36, 1);
  });

  it('grows only at its end that is still out of sight', () => {
    const t = new Traffic(TRAINS);
    t.send(3);
    const train = t.trains.find((x) => x.active)!;
    t.step(0.5, 13);
    expect(t.send(8)).toBe(true);
    expect(train.coaches).toBe(8);
    expect(t.trains.filter((x) => x.active).length).toBe(1);
    // It never becomes longer than there are coaches for.
    for (let i = 0; i < 6; i++) t.send(12);
    expect(train.coaches).toBe(TRAINS.longest);
    expect(t.send(12)).toBe(false);
    // Once its end is in the picture the next clear sends another; a third has to wait.
    while (t.rear(train) > t.edge + 2) t.step(DT, 13);
    const { coaches } = train;
    expect(t.send(3)).toBe(true);
    expect(train.coaches).toBe(coaches);
    expect(t.trains.every((x) => x.active)).toBe(true);
    while (t.trains.some((x) => x.active && t.rear(x) > t.edge + 2)) t.step(DT, 13);
    if (t.trains.every((x) => x.active)) expect(t.send(3)).toBe(false);
  });

  it('has a number of its own, for its own lit windows', () => {
    const t = new Traffic(TRAINS);
    const numbers: number[] = [];
    for (let i = 0; i < 4; i++) {
      t.send(3);
      numbers.push(t.trains.find((x) => x.active)!.number);
      while (t.busy) t.step(0.1, 19);
    }
    expect(new Set(numbers).size).toBe(4);
  });
});

const TUNNEL: TunnelOptions = { close: 2.1, inside: 3.8, open: 2.3, extend: 3.4, longest: 12, rest: 26, quick: [1.1, 0.9, 1.6] };
/** Lets a passage run its course: how long it took, and when the land was changed. */
function pass(run: TunnelRun, dt = DT): { seconds: number; changed: number[]; covered: boolean } {
  let seconds = 0;
  const changed: number[] = [];
  let covered = true;
  while (run.running) {
    if (run.step(dt)) {
      changed.push(seconds);
      if (!run.dark || run.cover < 1) covered = false;
    }
    seconds += dt;
  }
  return { seconds, changed, covered };
}

describe('the tunnel', () => {
  it('swallows the land from the front, stays, and lets it out the same way', () => {
    const run = new TunnelRun(TUNNEL);
    expect(run.call()).toBe('entered');
    const seen: [number, number][] = [];
    while (run.running) {
      seen.push([run.entrance, run.exit]);
      expect(run.entrance).toBeLessThanOrEqual(run.exit + 1e-9);
      run.step(DT);
    }
    // Both mouths run from right to left, never back.
    for (let i = 1; i < seen.length; i++) {
      expect(seen[i]![0]).toBeLessThanOrEqual(seen[i - 1]![0] + 1e-9);
      expect(seen[i]![1]).toBeLessThanOrEqual(seen[i - 1]![1] + 1e-9);
      // A mouth never jumps: it takes more than half a second across the picture.
      expect(seen[i - 1]![0] - seen[i]![0]).toBeLessThan((2 * REACH * DT) / 0.6);
    }
    expect(seen[0]).toEqual([REACH, REACH]);
  });

  it('hides the whole picture in the moment the land is changed, once', () => {
    for (const dt of [DT, 0.1]) {
      for (const quick of [false, true]) {
        const run = new TunnelRun(TUNNEL);
        run.call(quick);
        const { seconds, changed, covered } = pass(run, dt);
        const [close, inside, open] = quick ? TUNNEL.quick : [TUNNEL.close, TUNNEL.inside, TUNNEL.open];
        expect(changed.length).toBe(1);
        expect(covered).toBe(true);
        expect(Math.abs(changed[0]! - close)).toBeLessThan(dt * 1.5 + 1e-9);
        expect(Math.abs(seconds - close - inside - open)).toBeLessThan(dt * 2);
      }
    }
    // Every pixel is wall then, up to beyond the edges of a 21:9 picture.
    for (let x = -1; x <= 1; x += 0.05) expect(wallAt(x, -REACH, REACH, 0.16)).toBe(1);
    expect(wallAt(0.5, 0.2, 0.9, 0.06)).toBe(1);
    expect([wallAt(-0.2, 0.2, 0.9, 0.06), wallAt(1.2, 0.2, 0.9, 0.06)]).toEqual([0, 0]);
  });

  it('is not left behind by a frame that takes very long', () => {
    const run = new TunnelRun(TUNNEL);
    run.call(true);
    expect(run.step(5)).toBe(true);
    expect(run.dark).toBe(true);
  });

  it('lasts longer for another QUAD inside, but not for ever', () => {
    const run = new TunnelRun(TUNNEL);
    run.call();
    run.step(1);
    expect(run.call()).toBe('extended');
    expect(run.call()).toBe('extended');
    while (run.call() === 'extended');
    const { seconds } = pass(run);
    expect(seconds + 1).toBeCloseTo(TUNNEL.close + TUNNEL.longest + TUNNEL.open, 1);
  });

  it('is kept for later when there has just been one', () => {
    const run = new TunnelRun(TUNNEL);
    run.call();
    pass(run);
    expect(run.call()).toBe('refused');
    run.step(TUNNEL.rest - 1);
    expect(run.call()).toBe('refused');
    run.step(1.1);
    expect(run.call()).toBe('entered');
  });

  it('is there for the first QUAD of a run, however soon after the run began', () => {
    const run = new TunnelRun(TUNNEL);
    run.call();
    pass(run);
    // A new run begins right after the last one ended in a tunnel.
    expect(run.call(true)).toBe('entered');
    pass(run);
    run.step(0.2);
    expect(run.call()).toBe('entered');
  });

  it('stays as long as the music’s own tunnel does', () => {
    const run = new TunnelRun(TUNNEL);
    run.call(false, 9.6);
    expect(pass(run).seconds).toBeCloseTo(TUNNEL.close + 9.6 + TUNNEL.open, 1);
    run.step(TUNNEL.rest + 1);
    run.call(false, 500);
    expect(pass(run).seconds).toBeCloseTo(TUNNEL.close + TUNNEL.longest + TUNNEL.open, 1);
  });

  it('has lamps that pass less than once a second at the highest speed', () => {
    const top = topSpeed(TIMETABLE);
    for (const spacing of [5, 27, 60]) {
      const { gap, count } = lampGap({ spacing, mostPerSecond: 1 }, top, (g) => wallStretches(g, 46));
      expect(gap).toBeGreaterThanOrEqual(lampSpacing(spacing, top, 1) - 1e-9);
      expect(top / gap).toBeLessThanOrEqual(1);
      // The stretches of wall together are longer than the picture is wide there.
      expect(gap * count).toBeGreaterThan(2 * 0.914 * 46 + gap / 2);
    }
  });
});

describe('the far track', () => {
  it('runs where its trains can be seen over the snow', () => {
    // From the window at 1.5: a coach (0.5 to 4.3 over the rails) is below the horizon and above the near bank.
    FAR_TRACK.away.forEach((away, k) => {
      const bed = FAR_TRACK.bed[k]!;
      expect(bed + 4.5).toBeLessThan(1.5);
      expect((1.5 - bed) / (away + VIEW)).toBeLessThan(0.2);
    });
  });
});
