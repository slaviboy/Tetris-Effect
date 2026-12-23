import { describe, expect, it } from 'vitest';
import { HaloDirector, UNFOLDING, comfortOf, runOf, steadyOf, unfoldingTime, type DirectorOptions } from './director';
import { ARCS, arcAt, type Arc } from './optics';

const options: DirectorOptions = { arrivals: { circle: 0.2, cza: 0.4, lateral: 0.6, halo46: 0.8 }, hold: 5, tempo: 1, strength: 1.7 };
const NIGHT = { progress: 0, daylight: 0 };
const DT = 1 / 60;

function run(d: HaloDirector, seconds: number, s = NIGHT, each?: (t: number) => void): void {
  for (let t = 0; t < seconds; t += DT) {
    d.update(DT, s);
    each?.(t + DT);
  }
}
/** Light of an arc, averaged along it. */
const lightOf = (d: HaloDirector, a: Arc): number => [0.05, 0.25, 0.5, 0.75, 0.95].reduce((s, along) => s + arcAt(d.arcs[a], along) / 5, 0);

describe('the display through a run', () => {
  it('starts with a moon, its ring and two moondogs, and nothing else', () => {
    const d = new HaloDirector(options);
    run(d, 1);
    for (const a of ['halo22', 'dogs', 'pillar', 'tangent'] as const) expect(d.arcs[a].steady).toBeGreaterThan(0.3);
    for (const a of ['circle', 'cza', 'lateral', 'halo46'] as const) expect(d.arcs[a].steady).toBe(0);
  });

  it('brings in one more arc at each of its stages', () => {
    for (const [arc, from] of Object.entries(options.arrivals) as [Arc, number][]) {
      expect(steadyOf(arc, from - 0.03, options.arrivals)).toBe(0);
      expect(steadyOf(arc, from + 0.14, options.arrivals)).toBeGreaterThan(0.4);
    }
    // The arcs a clear can still add to are never all there by themselves.
    for (const a of ARCS) expect(steadyOf(a, 1, options.arrivals)).toBeLessThan(0.9);
  });

  it('lets nothing appear at once when the run moves on in steps', () => {
    const d = new HaloDirector(options);
    run(d, 2);
    let before = ARCS.map((a) => d.arcs[a].steady);
    for (const progress of [0.22, 0.45, 0.63, 0.85, 1]) {
      run(d, 6, { progress, daylight: progress }, () => {
        const now = ARCS.map((a) => d.arcs[a].steady);
        now.forEach((x, i) => expect(Math.abs(x - before[i]!)).toBeLessThan(0.02));
        before = now;
      });
    }
    expect(d.arcs.halo46.steady).toBeGreaterThan(0.4);
  });

  it('follows the daylight where a run has no goal, and shows everything once it is day in the menus', () => {
    expect(runOf(0, 0, 0)).toBeCloseTo(0, 6);
    expect(runOf(0, 1, 0)).toBeCloseTo(0.6, 6);
    expect(runOf(0.9, 1, 0)).toBe(0.9);
    let before = -1;
    for (let light = 0; light <= 1; light += 0.02) {
      expect(runOf(0, light, 0)).toBeGreaterThan(before);
      before = runOf(0, light, 0);
    }
    const d = new HaloDirector(options);
    run(d, 45, { progress: 0, daylight: 1 });
    expect(d.run).toBeGreaterThan(0.98);
  });
});

describe('a QUAD', () => {
  it('unfolds arc after arc, the sundogs first, and is complete after about ten seconds', () => {
    const d = new HaloDirector(options);
    run(d, 1);
    d.clear(4);
    const done: Partial<Record<Arc, number>> = {};
    run(d, 12, NIGHT, (t) => {
      for (const a of ARCS) if (done[a] === undefined && d.arcs[a].unfold >= 1) done[a] = t;
    });
    const order = ['dogs', 'circle', 'halo22', 'tangent', 'lateral', 'halo46', 'cza'] as const;
    for (const a of order) expect(done[a]).toBeCloseTo(UNFOLDING[a].delay + UNFOLDING[a].grow, 0);
    expect(done.dogs!).toBeLessThan(done.circle!);
    expect(done.circle!).toBeLessThan(done.halo22!);
    expect(done.halo22!).toBeLessThan(done.lateral!);
    expect(done.lateral!).toBeLessThan(done.cza!);
    expect(unfoldingTime(4)).toBeGreaterThan(8);
    expect(unfoldingTime(4)).toBeLessThan(12);
    expect(d.complete).toBeGreaterThan(0.95);
  });

  it('stands, and then leaves as it was before', () => {
    const d = new HaloDirector(options);
    run(d, 1);
    const before = ARCS.map((a) => lightOf(d, a));
    d.clear(4);
    run(d, unfoldingTime(4) + options.hold - 0.5);
    expect(d.complete).toBeGreaterThan(0.95);
    run(d, 12);
    expect(d.complete).toBe(0);
    ARCS.forEach((a, i) => expect(lightOf(d, a)).toBeCloseTo(before[i]!, 2));
  });

  it('is a slow light: nothing of it steps or flashes', () => {
    const d = new HaloDirector(options);
    run(d, 1);
    d.clear(4);
    let before = ARCS.map((a) => lightOf(d, a));
    run(d, 26, NIGHT, () => {
      const now = ARCS.map((a) => lightOf(d, a));
      // No arc gains more than three times its usual light within a second.
      now.forEach((x, i) => expect(Math.abs(x - before[i]!)).toBeLessThan(3 * DT));
      before = now;
    });
  });

  it('is kept and made richer by a second one inside it, never begun again', () => {
    const one = new HaloDirector(options);
    const two = new HaloDirector(options);
    for (const d of [one, two]) {
      run(d, 1);
      d.clear(4);
      run(d, 11);
    }
    two.clear(4);
    expect(two.arcs.dogs.unfold).toBe(1);
    run(one, 4);
    run(two, 4);
    expect(two.arcs.dogs.extra).toBeGreaterThan(one.arcs.dogs.extra);
    expect(two.arcs.dogs.extra).toBeLessThan(options.strength + 0.4);
    run(one, 5);
    run(two, 5);
    expect(one.complete).toBeLessThan(0.7);
    expect(two.complete).toBeGreaterThan(0.95);
  });
});

describe('a smaller clear', () => {
  it('shows the first steps of the same display, more with every line', () => {
    const shown = (lines: number): Arc[] => {
      const d = new HaloDirector(options);
      run(d, 1);
      d.clear(lines);
      run(d, 4);
      return ARCS.filter((a) => d.arcs[a].extra > 0.05);
    };
    expect(shown(1)).toEqual(['dogs']);
    expect(shown(2)).toEqual(['dogs', 'circle']);
    expect(shown(3).sort()).toEqual(['circle', 'dogs', 'halo22', 'pillar']);
  });

  it('is toned down by the comfort settings', () => {
    const after = (comfort: number): number => {
      const d = new HaloDirector(options);
      run(d, 1);
      d.clear(4, comfort);
      run(d, 10);
      return d.arcs.dogs.extra;
    };
    expect(comfortOf(1, 1)).toBeCloseTo(1, 9);
    expect(comfortOf(0, 1)).toBeCloseTo(0.3, 9);
    expect(comfortOf(1, 0)).toBeLessThan(0.7);
    expect(after(comfortOf(0, 0))).toBeLessThan(after(1) * 0.25);
  });
});
