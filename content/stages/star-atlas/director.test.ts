import { describe, expect, it } from 'vitest';
import { seeded } from '@prismfall/sdk';
import { Director, type Act, type BeastPlan, type Phase, type Timing } from './director';

const TIMING: Timing = { first: [1, 13], rise: 3, sink: 4, gather: 4.5, dissolve: 4.5, stand: [9, 14], walk: 6, rest: [3, 6], clear: 1.8, call: 1.4, run: 6.5, cooldown: 14 };
/** Three beasts on the left (the third cannot run), two on the right. */
const PLANS: BeastPlan[] = [
  { side: 0, runs: true },
  { side: 0, runs: true },
  { side: 0, runs: false },
  { side: 1, runs: true },
  { side: 1, runs: true },
];
const all = { ready: () => true, busy: 0 };
const DT = 1 / 30;

/** Lets time pass and hands every step to `see`. */
function play(d: Director, seconds: number, see: (d: Director, t: number) => void = () => undefined, input: { ready: (b: number) => boolean; busy: number } = all): void {
  for (let t = 0; t < seconds; t += DT) {
    d.update(DT, input);
    see(d, t);
  }
}
const director = (seed = 3): Director => new Director(PLANS, TIMING, seeded(seed));

describe('the choreography', () => {
  it('tells each turn in the same order: gather, stand, walk, dissolve, away', () => {
    const d = director();
    const story: Phase[] = [];
    play(d, 90, () => {
      const p = d.acts[0].phase;
      if (story.at(-1) !== p) story.push(p);
    });
    expect(story.slice(0, 6)).toEqual(['away', 'gather', 'stand', 'walk', 'dissolve', 'away']);
    for (let i = 1; i < story.length; i++) {
      const next: Record<Phase, Phase> = { away: 'gather', gather: 'stand', stand: 'walk', walk: 'dissolve', dissolve: 'away', run: 'dissolve' };
      expect(story[i]).toBe(next[story[i - 1] as Phase]);
    }
  });

  it('has the first beast on its feet within eight seconds of the start', () => {
    const d = director();
    play(d, 8);
    expect(d.acts[0].phase).toBe('stand');
    expect(d.acts[0].gather).toBe(1);
    expect(d.acts[1].phase).toBe('away');
  });

  it('never leaves the sky empty for long, and shows every beast', () => {
    const d = director();
    const seen = new Set<number>();
    let empty = 0;
    let longest = 0;
    play(d, 600, () => {
      const out = d.acts.filter((a) => a.beast >= 0);
      out.forEach((a) => seen.add(a.beast));
      empty = out.length === 0 ? empty + DT : 0;
      longest = Math.max(longest, empty);
    });
    expect(longest).toBeLessThan(13);
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it('moves everything smoothly: no value jumps from one frame to the next', () => {
    const d = director();
    const before = d.acts.map((a) => ({ ...a }));
    /** How far forward a beast's constellation stands: it is in front, or on its way home behind the next one. */
    const forward = (a: Act, beast: number): number => (a.front === beast ? a.near : a.leaving === beast ? a.left : 0);
    play(d, 240, (_, t) => {
      if (Math.abs(t - 100) < DT / 2) d.quad(all);
      d.acts.forEach((a, side) => {
        const b = before[side] as Act;
        const at = `at ${t.toFixed(1)}`;
        PLANS.forEach((_plan, beast) => expect(Math.abs(forward(a, beast) - forward(b, beast)), `constellation ${beast} ${at}`).toBeLessThan(0.05));
        // A new beast starts from nothing; within one part of its turn the dust is continuous.
        if (a.beast === b.beast && a.beast >= 0 && a.phase === b.phase) for (const k of ['gather', 'scatter'] as const) expect(Math.abs(a[k] - b[k]), `${k} ${at}`).toBeLessThan(0.05);
        Object.assign(b, a);
      });
    });
  });

  it('wakes only constellations that are finished, and the one just finished first', () => {
    const d = director();
    let drawn = 1;
    const input = { ready: (b: number) => b < drawn, busy: 0 };
    play(d, 60, () => expect(d.acts[0].beast).toBeLessThanOrEqual(0), input);
    expect(d.acts[1].beast).toBe(-1);
    // The third is finished now: it is the next to come, before the second.
    const ready = { ready: (b: number) => b === 0 || b === 2, busy: 0 };
    drawn = 3;
    const shown: number[] = [];
    play(
      d,
      80,
      () => {
        const b = d.acts[0].beast;
        if (b >= 0 && shown.at(-1) !== b) shown.push(b);
      },
      ready,
    );
    expect(shown.slice(shown.indexOf(2))[0]).toBe(2);
    expect(shown).not.toContain(1);
  });
});

describe('a QUAD', () => {
  it('sends out whoever is standing, once, and brings it home', () => {
    const d = director();
    play(d, 10);
    const beast = d.acts[0].beast;
    expect(d.quad(all)).toBe(0);
    expect(d.acts[0].phase).toBe('run');
    let last = 0;
    play(d, TIMING.run - 0.1, () => {
      expect(d.acts[0].phase).toBe('run');
      expect(d.acts[0].run).toBeGreaterThanOrEqual(last);
      last = d.acts[0].run;
      expect(d.acts[0].near).toBeGreaterThan(0.99);
    });
    expect(d.acts[0].beast).toBe(beast);
    play(d, TIMING.dissolve);
    expect(d.acts[0].phase).toBe('dissolve');
    play(d, 1);
    expect(d.acts[0].phase).toBe('away');
    expect(d.acts[0].runs).toBe(1);
  });

  it('calls one quickly when nobody is out', () => {
    const d = director();
    play(d, 0.2);
    const side = d.quad(all);
    expect(side).not.toBeNull();
    play(d, TIMING.call + 0.1);
    expect(d.acts[side as 0 | 1].phase).toBe('run');
  });

  it('answers a second QUAD with the other side and a third with a surge, never the same run again', () => {
    const d = director();
    play(d, 10);
    expect(d.quad(all)).toBe(0);
    play(d, 1);
    expect(d.quad(all)).toBe(1);
    play(d, 1);
    expect(d.quad(all)).toBeNull();
    expect(d.surge).toBe(1);
    expect(d.acts[0].runs).toBe(1);
    play(d, 6);
    expect(d.surge).toBe(0);
  });

  it('hurries one that is just gathering, without a jump', () => {
    const d = director();
    play(d, 3);
    const a = d.acts[0];
    const beast = a.beast;
    expect(a.phase).toBe('gather');
    expect(d.quad(all)).toBe(0);
    let last = a.gather;
    play(d, TIMING.call + 0.1, () => {
      expect(a.gather - last).toBeGreaterThanOrEqual(0);
      expect(a.gather - last).toBeLessThan(0.05);
      last = a.gather;
    });
    expect(a.phase).toBe('run');
    expect(a.beast).toBe(beast);
  });

  it('waits for one that is falling back into its stars', () => {
    const d = director();
    const left = { ready: (b: number) => b < 2, busy: 0 };
    const a = d.acts[0];
    while (a.phase !== 'dissolve') d.update(DT, left);
    const going = a.beast;
    expect(d.quad(left)).toBe(0);
    expect(a.beast).toBe(going);
    expect(a.phase).toBe('dissolve');
    play(d, TIMING.dissolve + TIMING.call + 0.2, undefined, left);
    expect(a.phase).toBe('run');
    expect(a.beast).not.toBe(going);
  });

  it('never sends one that cannot run', () => {
    const d = director();
    const only = { ready: (b: number) => b === 2, busy: 0 };
    play(d, 10, () => undefined, only);
    expect(d.acts[0].beast).toBe(2);
    expect(d.quad(only)).toBeNull();
    expect(d.acts[0].phase).toBe('stand');
  });
});

describe('the ends of a run', () => {
  it('clears the stage quickly for a new run and starts over', () => {
    const d = director();
    play(d, 12);
    d.reset();
    play(d, TIMING.clear + 0.1);
    expect(d.acts[0].phase).toBe('away');
    // The constellation has to be back in its place before the next one comes forward.
    play(d, TIMING.sink + TIMING.first[0] + TIMING.gather + 0.5);
    expect(d.acts[0].phase).toBe('stand');
    expect(d.acts[0].beast).toBe(0);
  });

  it('sends everyone home when the game is over', () => {
    const d = director();
    play(d, 12);
    d.dismissAll();
    expect(d.acts.every((a) => a.phase === 'away' || a.phase === 'dissolve')).toBe(true);
  });
});
