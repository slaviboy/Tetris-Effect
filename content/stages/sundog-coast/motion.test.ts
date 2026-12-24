import { describe, expect, it } from 'vitest';
import { seeded } from '@prismfall/sdk';
import stage from './stage.json';
import {
  BLOWHOLE,
  BLOW_AT,
  BREATH_TIME,
  HEAD,
  Landings,
  PASSING,
  STRIKE,
  TAIL,
  arrival,
  blowAt,
  bodyAt,
  breathAt,
  calmOf,
  glint,
  glintMean,
  liftAt,
  liftOf,
  passingLight,
  puffAt,
  puffPlace,
  restOf,
  ribbonAt,
  smokeAt,
  strikeLight,
  type WhalePose,
} from './motion';

const STEP = 1 / 60;
/** The largest change of `f` over one frame between two times. */
function largestStep(f: (t: number) => number, from: number, to: number, dt = STEP): number {
  let most = 0;
  for (let t = from; t < to; t += dt) most = Math.max(most, Math.abs(f(t + dt) - f(t)));
  return most;
}

describe('a glint', () => {
  it('is short, once a turn, and dark where one crystal hands over to the next', () => {
    expect(glint(0.5, 0.1)).toBe(1);
    expect(glint(3.5, 0.1)).toBeCloseTo(1, 9);
    for (const turn of [0, 1, 7, 0.999]) expect(glint(turn, 0.1)).toBeLessThan(1e-9);
    let mean = 0;
    for (let i = 0; i < 1000; i++) mean += glint(i / 1000, 0.1) / 1000;
    expect(mean).toBeCloseTo(glintMean(0.1), 4);
  });

  it('is one of so many that their sum hardly moves: a display of glints cannot flash', () => {
    // A quarter of the picture's crystals, each with its own phase and period, as the display gives them.
    const rand = seeded(2);
    const all = Array.from({ length: 6000 }, () => [rand(), 2.8 + 4.7 * rand()] as const);
    const sum = (t: number): number => all.reduce((s, [phase, period]) => s + glint(t / period + phase, 0.1), 0);
    const mean = all.length * glintMean(0.1);
    let before = sum(0);
    for (let t = 0; t < 30; t += 1 / 3) {
      const now = sum(t);
      expect(Math.abs(now / mean - 1)).toBeLessThan(0.12);
      expect(Math.abs(now - before) / mean).toBeLessThan(0.1);
      before = now;
    }
  });
});

it('moves at a third of its speed under reduced motion', () => {
  expect(calmOf(false)).toBe(1);
  expect(calmOf(true)).toBeLessThanOrEqual(1 / 3);
});

describe('sea smoke', () => {
  it('leaves the water unseen, climbs, leans further the higher it is, and is gone before it begins again', () => {
    expect(smokeAt(0)).toEqual({ rise: 0, lean: 0, seen: 0 });
    expect(smokeAt(1).rise).toBeCloseTo(1, 9);
    expect(smokeAt(1).lean).toBeCloseTo(1, 9);
    expect(smokeAt(1).seen).toBe(0);
    let before = smokeAt(0);
    for (let a = 0.02; a <= 1; a += 0.02) {
      const now = smokeAt(a);
      expect(now.rise).toBeGreaterThan(before.rise);
      expect(now.lean).toBeGreaterThan(before.lean);
      before = now;
    }
    // Bent over like a feather: slow aside at first, faster in the wind above.
    expect(smokeAt(0.3).lean / smokeAt(0.3).rise).toBeLessThan(smokeAt(0.9).lean / smokeAt(0.9).rise);
  });
});

describe('spindrift', () => {
  it('runs along its ribbon at the pace of the wind and is unseen where it starts over', () => {
    for (let travel = 0; travel < 400; travel += 0.11) {
      const a = ribbonAt(0.37, 1.1, travel, 90);
      const b = ribbonAt(0.37, 1.1, travel + 0.11, 90);
      if (b.along < a.along) {
        expect(a.seen).toBeLessThan(0.01);
        expect(b.seen).toBeLessThan(0.01);
      } else expect((b.along - a.along) * 90).toBeCloseTo(0.11 * 1.1, 6);
      expect(Math.abs(b.seen - a.seen)).toBeLessThan(0.03);
    }
  });
});

describe('diamond dust lifted by a clear', () => {
  it('rises, hangs and comes back to the ice where it lay', () => {
    for (const hang of [6, 9, 11]) {
      expect(liftAt(0, hang)).toBe(0);
      expect(liftAt(hang, hang)).toBe(0);
      expect(liftAt(hang + 1, hang)).toBe(0);
      // It is up within two seconds, and rises as a breath of air would lift it, not as if thrown.
      expect(Math.max(...[1, 1.5, 2, 2.5].map((t) => liftAt(t, hang)))).toBeGreaterThan(0.7);
      expect(largestStep((t) => liftAt(t, hang), 0, hang + 1)).toBeLessThan(0.02);
      // Most of its time in the air it is sinking, slowly.
      expect(liftAt(hang * 0.6, hang)).toBeGreaterThan(0.3);
    }
  });

  it('goes up with the front: near ice first, the horizon last', () => {
    expect(arrival(10, 25, 900, 3.4)).toBe(0);
    expect(arrival(25, 25, 900, 3.4)).toBe(0);
    expect(arrival(900, 25, 900, 3.4)).toBeCloseTo(3.4, 9);
    let before = -1;
    for (let d = 26; d < 900; d *= 1.2) {
      expect(arrival(d, 25, 900, 3.4)).toBeGreaterThan(before);
      before = arrival(d, 25, 900, 3.4);
    }
  });

  it('is more of it, further out and higher with every line, and no more than the player allows', () => {
    for (let n = 2; n <= 4; n++) {
      const less = liftOf(n - 1, 1);
      const more = liftOf(n, 1);
      expect(more.share).toBeGreaterThan(less.share);
      expect(more.reach).toBeGreaterThan(less.reach);
      expect(more.height).toBeGreaterThan(less.height);
    }
    expect(liftOf(4, 1)).toEqual({ share: 1, reach: 1.05, height: 1 });
    expect(liftOf(4, 0.3).height).toBeCloseTo(0.3, 9);
    expect(liftOf(4, 0).height).toBe(0);
    expect(liftOf(4, 9).height).toBeLessThan(1.2);
  });
});

describe('the light a clear sends through the ice', () => {
  const { near, far, travel } = stage.clearWave;
  /** Strength and reach of a clear of one to four lines, as the game sends them. */
  const CLEARS = [0.32, 0.5, 0.68, 1].map((strength) => ({ strength, reach: 0.55 + 0.75 * strength }));
  /** The share of the front's way at which a place `distance` from the board lies. */
  const way = (distance: number): number => arrival(distance, near, far, travel) / travel;

  it('is seen of a single line too: half as bright as a QUAD’s, only not so far', () => {
    const [one, , , four] = CLEARS;
    const at = (x: number, c: (typeof CLEARS)[number]): number => passingLight(x, x * travel + 1e-6, c.strength, c.reach, travel);
    for (const x of [0.02, 0.2, 0.4, 0.5]) expect(at(x, one!)).toBeGreaterThan(at(x, four!) * 0.5);
    expect(at(0.9, one!)).toBeLessThan(0.05);
    expect(at(0.9, four!)).toBeGreaterThan(0.5);
    expect(passingLight(0.2, 1, 0, 1, travel)).toBe(0);
  });

  it('is in the ice beside the board at once, and at the horizon three seconds later', () => {
    expect(way(20) * travel).toBeLessThan(0.6);
    expect(way(60) * travel).toBeGreaterThan(1);
    expect(way(far) * travel).toBeLessThan(3.5);
  });

  it('swells and drains, and never flashes', () => {
    for (const c of CLEARS)
      for (const x of [0.1, 0.4]) {
        const f = (age: number): number => passingLight(x, age, c.strength, c.reach, travel);
        expect(largestStep(f, 0, 8)).toBeLessThan(0.1);
        const lit = Array.from({ length: 480 }, (_, i) => f(i * STEP)).filter((v) => v > 0.3).length * STEP;
        expect(lit).toBeGreaterThan(0.4);
        expect(f(x * travel + PASSING.after * 4.5)).toBeLessThan(0.02);
      }
  });
});

describe('the light of a landing', () => {
  it('runs out from under the piece, weaker the further it gets, and is gone in a moment', () => {
    /** When it is brightest at a distance, and how bright. */
    const peak = (d: number): readonly [when: number, light: number] => {
      let best: readonly [number, number] = [0, 0];
      for (let t = 0; t < 4; t += STEP / 4) if (strikeLight(d, t, 1) > best[1]) best = [t, strikeLight(d, t, 1)];
      return best;
    };
    const [near, middle, far] = [peak(5), peak(20), peak(45)];
    expect(near[1]).toBeGreaterThan(0.7);
    expect(middle[1]).toBeGreaterThan(0.3);
    expect(far[1]).toBeLessThan(0.12);
    expect(middle[0]).toBeGreaterThan(near[0]);
    expect(far[0]).toBeGreaterThan(middle[0]);
    for (const d of [0, 5, 20]) {
      expect(largestStep((t) => strikeLight(d, t, 1), 0, 4)).toBeLessThan(0.16);
      expect(strikeLight(d, d / STRIKE.speed + STRIKE.after * 4, 1)).toBeLessThan(0.02);
    }
    expect(strikeLight(3, 0.1, 0)).toBe(0);
  });

  it('is counted once for a drop and the lock that ends it, and gently for a piece set down', () => {
    const falls = new Landings(0.55);
    expect(falls.of({ kind: 'hardDrop', rows: 14 }, 10)).toBe(1);
    expect(falls.of({ kind: 'lock' }, 10)).toBe(0);
    expect(falls.of({ kind: 'lock' }, 10.05)).toBe(0);
    // The next one is only set down.
    expect(falls.of({ kind: 'lock' }, 11)).toBe(0.55);
    // From higher up it is heavier; never more than all of it.
    const [low, high, far] = [2, 9, 20].map((rows, i) => falls.of({ kind: 'hardDrop', rows }, 12 + i));
    expect(low!).toBeGreaterThan(0.55);
    expect(high!).toBeGreaterThan(low!);
    expect(far).toBe(1);
    for (const kind of ['clear', 'levelUp', 'hold']) expect(falls.of({ kind }, 20)).toBe(0);
  });
});

describe('the calm middle', () => {
  const run = (rest: number, seconds: number, s: Parameters<typeof restOf>[2]): number => {
    for (let t = 0; t < seconds; t += STEP) rest = restOf(rest, STEP, s);
    return rest;
  };

  it('lifts while nobody plays, slowly, and is back within a second of the start of a run', () => {
    const menu = { daylight: 1, progress: 0, stackHeight: 0 };
    expect(run(0, 1, menu)).toBeLessThan(0.5);
    expect(run(0, 3.2, menu)).toBe(1);
    // A run begins as the light goes; long before it is dark the middle is quiet again.
    expect(run(1, 0.8, { daylight: 0.9, progress: 0, stackHeight: 0 })).toBe(0);
  });

  it('is there for the whole of a run, by day as well', () => {
    for (const s of [
      { daylight: 0, progress: 0, stackHeight: 0 },
      { daylight: 1, progress: 0.9, stackHeight: 0 },
      { daylight: 1, progress: 0, stackHeight: 0.3 },
    ])
      expect(run(0, 20, s)).toBe(0);
  });
});

describe('a puff of powder', () => {
  it('leaps, spreads and settles within its life', () => {
    for (const life of [1.1, 2.6]) {
      expect(puffAt(0, life).seen).toBe(0);
      expect(puffAt(life, life).seen).toBe(0);
      expect(puffAt(life * 0.2, life).up).toBeGreaterThan(0.5);
      expect(puffAt(life * 0.98, life).up).toBeLessThan(0.02);
      expect(puffAt(life * 0.9, life).out).toBeGreaterThan(puffAt(life * 0.3, life).out);
      expect(largestStep((t) => puffAt(t, life).up, 0, life)).toBeLessThan(0.16);
    }
  });

  it('rises on the side the piece landed on, never under the board', () => {
    for (let column = 0; column <= 10; column += 0.5) {
      const x = puffPlace(column, 14, 22.5);
      expect(Math.abs(x)).toBeGreaterThanOrEqual(14);
      expect(Math.abs(x)).toBeLessThanOrEqual(22.5);
      if (column !== 5) expect(Math.sign(x)).toBe(Math.sign(column - 5));
    }
  });
});

describe('a whale breathing', () => {
  const pose = (t: number): WhalePose => breathAt(t, { forward: 0, height: 0, pitch: 0, bend: 0 });
  /** Height of a point of the body above the water, in body lengths. */
  const height = (t: number, along: number, above = 0): number => bodyAt(pose(t), along, above)[1];

  it('comes from under the water and goes back there', () => {
    for (const t of [0, BREATH_TIME]) for (let along = TAIL; along <= HEAD; along += 0.05) expect(height(t, along, 0.1)).toBeLessThan(0);
  });

  it('brings its blowhole out just as it blows', () => {
    expect(height(BLOW_AT - 0.7, BLOWHOLE, 0.095)).toBeLessThan(0);
    expect(height(BLOW_AT, BLOWHOLE, 0.095)).toBeGreaterThan(0.01);
    expect(height(BLOW_AT, BLOWHOLE, 0.095)).toBeLessThan(0.08);
  });

  it('lifts its flukes clear of the water as its head goes down, and slips under', () => {
    const highest = Math.max(...Array.from({ length: 40 }, (_, i) => height(5.5 + i * 0.1, TAIL)));
    expect(highest).toBeGreaterThan(0.15);
    expect(highest).toBeLessThan(0.4);
    expect(height(7, TAIL)).toBeGreaterThan(0.1);
    expect(height(7, HEAD)).toBeLessThan(-0.4);
    // The flukes are the last to go.
    expect(height(8.6, 0)).toBeLessThan(height(8.6, TAIL));
  });

  it('moves without a jolt and always forward', () => {
    for (const k of ['forward', 'height', 'pitch', 'bend'] as const) {
      const f = (t: number): number => pose(t)[k];
      expect(largestStep(f, 0, BREATH_TIME)).toBeLessThan(0.02);
      // Nor does its speed jump where one key hands over to the next.
      let before = (f(STEP) - f(0)) / STEP;
      for (let t = STEP; t < BREATH_TIME - STEP; t += STEP) {
        const now = (f(t + STEP) - f(t)) / STEP;
        expect(Math.abs(now - before)).toBeLessThan(0.08);
        before = now;
      }
    }
    for (let t = 0; t < BREATH_TIME; t += 0.1) expect(pose(t + 0.1).forward).toBeGreaterThan(pose(t).forward - 1e-9);
  });

  it('bends without stretching', () => {
    for (let t = 0; t <= BREATH_TIME; t += 0.5) {
      const p = pose(t);
      let length = 0;
      let before = bodyAt(p, TAIL, 0);
      for (let i = 1; i <= 200; i++) {
        const now = bodyAt(p, TAIL + ((HEAD - TAIL) * i) / 200, 0);
        length += Math.hypot(now[0] - before[0], now[1] - before[1]);
        before = now;
      }
      expect(length).toBeCloseTo(HEAD - TAIL, 3);
    }
  });

  it('breathes out a plume that hangs while it freezes, and ends unseen', () => {
    for (const life of [5.5, 10.5]) {
      expect(blowAt(0, life).seen).toBe(0);
      expect(blowAt(life, life).seen).toBe(0);
      expect(blowAt(1.2, life).up).toBeGreaterThan(0.85);
      expect(blowAt(life * 0.9, life).up).toBeGreaterThan(0.6);
      expect(blowAt(life * 0.9, life).out).toBeGreaterThan(blowAt(0.4, life).out * 1.5);
      // Until its life is over: then it is unseen, wherever it is.
      expect(largestStep((t) => blowAt(t, life).up, 0, life - 2 * STEP)).toBeLessThan(0.05);
      expect(largestStep((t) => blowAt(t, life).seen, 0, life)).toBeLessThan(0.12);
    }
  });
});
