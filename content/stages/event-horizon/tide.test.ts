import { describe, expect, it } from 'vitest';
import { seeded } from '@prismfall/sdk';
import { orbitSpeed } from './gas';
import { seen } from './optics';
import manifest from './stage.json';
import { Coming, horizonStar, layStar, tideSpec } from './star';
import { apsidal, barker, beside, drawn, layTide, streamWidth, stretched, threaded, tideAt, type TideTable } from './tide';
import { calmAt, onScreen } from './view';

const DEG = Math.PI / 180;
const layer = (id: string) => horizonStar.schema.parse(manifest.environment.layers.find((l) => l.id === id)?.params);
const star = layer('star');
const comet = layer('comet');
const table = layTide(tideSpec(star));
const ENERGIES = Array.from({ length: 33 }, (_, i) => i / 16 - 1);
/** Where a grain is seen, as tangents from the view axis, with the disc swung as far as it goes (`swing` -1..1). */
function place(p: typeof star, tide: TideTable, t: number, e: number, swing = 0, turn = 0): [number, number] {
  const { r, phi } = tideAt(tide, t, e);
  const s = seen(r, phi + turn * DEG, 0, (p.hole.tilt + p.lean[0] + swing * p.hole.swing[0]) * DEG);
  return onScreen(p.hole, (p.hole.roll + p.lean[1] + swing * p.hole.swing[1]) * DEG, s.x, s.y);
}

describe('the orbits of a torn star', () => {
  it('are Newton\'s parabola far from the hole, as Barker\'s equation has it', () => {
    const near = 300;
    const clock = 800;
    const far = layTide({ ...tideSpec(star), near, clock, turn: 0, appears: 120 * DEG, freed: 0, bound: 0 });
    const pace = (2 * near ** 1.5) / clock;
    for (const share of [1, 0.6, 0.3, 0.05]) {
      const t = -far.lead * share;
      const d = barker(t, pace);
      expect(tideAt(far, t, 0).r / (near * (1 + d * d))).toBeCloseTo(1, 2);
      expect(Math.abs(tideAt(far, t, 0).phi - 2 * Math.atan(d))).toBeLessThan(0.012);
    }
    // The equation it solves.
    const d = barker(3.7, 1.9);
    expect(d + d ** 3 / 3).toBeCloseTo(3.7 / 1.9, 9);
  });

  it('sweep further round near it, by the elliptic integral of the geodesic', () => {
    expect(apsidal(300)).toBeCloseTo(1, 2);
    expect(apsidal(star.near)).toBeGreaterThan(1.25);
    expect(apsidal(2.0001)).toBeGreaterThan(3);
    // Followed back to 205 degrees before its nearest point, a star is far out, and what is left to sweep from there is known.
    const wide = layTide({ ...tideSpec(star), appears: 205 * DEG });
    const L = Math.sqrt(star.near ** 2 / (star.near - 1));
    const { r } = tideAt(wide, -wide.lead, 0);
    expect((205 + (2 * L) / Math.sqrt(r) / DEG) / (180 * apsidal(star.near))).toBeCloseTo(1, 1.7);
  });

  it('keep the order of the stream: what was nearer the hole stays nearer, and ahead', () => {
    for (let t = -table.lead; t < star.joins + star.fades; t += 0.1) {
      for (let i = 1; i < ENERGIES.length; i++) {
        const inner = tideAt(table, t, ENERGIES[i - 1] as number);
        const outer = tideAt(table, t, ENERGIES[i] as number);
        expect(outer.r).toBeGreaterThanOrEqual(inner.r - 1e-6);
        expect(inner.phi).toBeGreaterThanOrEqual(outer.phi - 0.02);
      }
    }
  });

  it('part it: half is flung out of the picture, half goes round and settles to the pace of the disc', () => {
    const end = star.joins + star.fades;
    for (const e of [0.3, 0.6, 1]) expect(tideAt(table, star.joins, e).r).toBeGreaterThan(9);
    for (const e of [-1, -0.9, -0.8]) {
      const at = tideAt(table, end, e);
      expect(at.r).toBeGreaterThan(3);
      expect(at.r).toBeLessThan(5);
      const pace = (tideAt(table, end + 0.2, e).phi - at.phi) / 0.2;
      expect(pace / orbitSpeed(at.r, star.period)).toBeLessThan(1.7);
      const before = (tideAt(table, star.slows + 0.2, e).phi - tideAt(table, star.slows, e).phi) / 0.2;
      expect(pace).toBeLessThan(before / 3);
      // Nearly once around by then, or more: up the right, over the board and down the left again.
      expect(at.phi - star.turn * DEG).toBeGreaterThan(1.6 * Math.PI);
    }
  });

  it('never jump', () => {
    for (let t = -table.lead; t < star.joins + star.fades; t += 0.05) {
      for (const e of ENERGIES) {
        const a = tideAt(table, t, e);
        const b = tideAt(table, t + 0.05, e);
        expect(Math.hypot(b.r - a.r, a.r * (b.phi - a.phi))).toBeLessThan(0.05 * star.clock * 1.01);
      }
    }
  });
});

describe('a grain that keeps its place beside its orbit', () => {
  it('stands square to its way: out from the hole where it goes round, sideways where it falls straight in', () => {
    const round = beside({ r: 5, phi: 1 }, { r: 5, phi: 1.001 }, 0.2);
    expect(round.r).toBeCloseTo(5.2, 6);
    expect(round.phi).toBeCloseTo(1, 6);
    const falling = beside({ r: 5, phi: 1 }, { r: 4.99, phi: 1 }, 0.2);
    expect(falling.r).toBeCloseTo(5, 6);
    expect(falling.phi).toBeCloseTo(1.04, 6);
  });

  it('is as far from it all the way, so the star comes in round and not flat', () => {
    for (let t = -table.lead; t < 1; t += 0.1) {
      const at = tideAt(table, t, 0);
      const own = beside(at, tideAt(table, t + 0.08, 0), star.radius);
      expect(Math.hypot(own.r - at.r, at.r * (own.phi - at.phi))).toBeCloseTo(star.radius, 6);
    }
  });
});

describe('where the star passes', () => {
  const [w, bottom, top] = [0.165, -0.325, 0.333];

  it('is outside the picture when it appears, and in it a second or two later', () => {
    const [x, y] = place(star, table, -table.lead, 0);
    expect(Math.abs(x) > 0.92 || y > 0.4).toBe(true);
    // In 21:9 it is seen coming down the left; in 16:9 it comes in over the lower left edge.
    for (const [before, width] of [
      [3.6, 0.88],
      [1.5, 0.66],
    ] as const) {
      const [x2, y2] = place(star, table, -before, 0);
      expect(Math.abs(x2)).toBeLessThan(width);
      expect(Math.abs(y2)).toBeLessThan(0.38);
    }
  });

  it('is around the board, never across it, however the disc leans', () => {
    let covered = 0;
    let all = 0;
    for (const swing of [-1, 0, 1]) {
      for (const turn of [-star.vary / 2, 0, star.vary / 2]) {
        for (let t = -table.lead; t < star.joins + star.fades * 0.8; t += 0.1) {
          for (const e of ENERGIES) {
            if (Math.abs(e) < 0.12) continue;
            const [x, y] = place(star, table, t, e, swing, turn);
            all++;
            if (Math.abs(x) < w && y > bottom && y < top) covered++;
            // Seventeen degrees from the middle at the least, and there it is already held back.
            expect(Math.hypot(x, y)).toBeGreaterThan(Math.tan(17.5 * DEG));
          }
        }
      }
    }
    // A few threads brush the upper edge when the disc leans furthest.
    expect(covered / all).toBeLessThan(0.002);
    expect(calmAt(star.hole, 0, Math.tan(17.5 * DEG))).toBeLessThan(0.65);
  });

  it('leaves the comet to the sides, on both of them', () => {
    const tide = layTide(tideSpec(comet));
    for (const [turn, side] of [
      [0, -1],
      [comet.swap, 1],
    ] as const) {
      let seenAt = 0;
      for (let t = -tide.lead; t < 4; t += 0.05) {
        for (const vary of [-comet.vary / 2, 0, comet.vary / 2]) {
          const [x, y] = place(comet, tide, t, 0, 0, turn + vary);
          if (Math.abs(x) > 0.91 || Math.abs(y) > 0.384) continue;
          expect(Math.hypot(x, y)).toBeGreaterThan(Math.tan(20 * DEG));
          if (vary !== 0) continue;
          expect(Math.sign(x)).toBe(side);
          if (Math.abs(x) < 0.68) seenAt += 0.05;
        }
      }
      // It can be seen for a few seconds, at 16:9 as well.
      expect(seenAt).toBeGreaterThan(2.5);
    }
  });
});

describe('the grains of the star', () => {
  it('are a ball at rest, with a dense heart, and gather into threads of one energy each', () => {
    const grains = layStar(6000, star, seeded(3));
    const energies = new Map<number, number>();
    let heart = 0;
    let off = 0;
    for (let i = 0; i < 6000; i++) {
      const r = Math.hypot(grains.home[i * 3] as number, grains.home[i * 3 + 1] as number, grains.home[i * 3 + 2] as number);
      expect(r).toBeLessThan(1.351);
      if (r < 0.5) heart++;
      if (r > 1) off++;
      const e = Math.round((grains.kind[i * 4] as number) * 50) / 50;
      energies.set(e, (energies.get(e) ?? 0) + 1);
      // Nothing is left between the halves.
      expect(Math.abs(grains.kind[i * 4] as number)).toBeGreaterThan(0.09);
    }
    // Were it as dense everywhere, an eighth would lie within half its radius. Only a few grains stand off its edge.
    expect(heart / 6000).toBeGreaterThan(0.4);
    expect(off / 6000).toBeLessThan(0.06);
    const thick = [...energies.values()].sort((a, b) => b - a).slice(0, star.threads * 2);
    expect(thick.reduce((a, b) => a + b, 0) / 6000).toBeGreaterThan(0.85);
    // Both halves of it.
    const freed = Array.from({ length: 6000 }, (_, i) => grains.kind[i * 4] as number).filter((e) => e > 0).length;
    expect(freed / 6000).toBeGreaterThan(0.35);
    expect(freed / 6000).toBeLessThan(0.65);
  });

  it('crowd at the head of a comet, whose tail thins and widens behind it', () => {
    const grains = layStar(4000, comet, seeded(5));
    const [head, tail] = [
      { n: 0, light: 0, wide: 0 },
      { n: 0, light: 0, wide: 0 },
    ];
    for (let i = 0; i < 4000; i++) {
      const along = grains.kind[i * 4 + 1] as number;
      const part = along > 0.8 ? head : along < 0.4 ? tail : null;
      if (!part) continue;
      part.n++;
      part.light += grains.kind[i * 4 + 2] as number;
      part.wide += Math.hypot(grains.thread[i * 4] as number, grains.thread[i * 4 + 1] as number);
    }
    expect(head.n).toBeGreaterThan(tail.n * 1.5);
    expect(head.light / head.n).toBeGreaterThan((tail.light / tail.n) * 3);
    expect(tail.wide / tail.n).toBeGreaterThan((head.wide / head.n) * 1.8);
  });

  it('are drawn out as the star nears the hole, and give more light each as it thins', () => {
    let last = 0;
    for (let t = -4; t < 1; t += 0.05) {
      const run = star.length * drawn(t);
      const v = stretched(table, t, run, star.radius * 2);
      expect(v).toBeGreaterThanOrEqual(1);
      if (t < 0) expect(v).toBeGreaterThanOrEqual(last * 0.98);
      last = v;
    }
    expect(stretched(table, -4, 0, star.radius * 2)).toBe(1);
    expect(last).toBeGreaterThan(8);
    expect([threaded(-3), threaded(1)]).toEqual([0, 1]);
    // It thins, and then slowly spreads.
    expect(streamWidth(-4, star.thin)).toBe(1);
    expect(streamWidth(0.6, star.thin)).toBeLessThan(0.6);
    expect(streamWidth(8, star.thin)).toBeGreaterThan(streamWidth(1, star.thin));
  });
});

describe('when a star comes', () => {
  const make = (over: Partial<ConstructorParameters<typeof Coming>[0]> = {}): Coming => new Coming({ lead: 5, over: 8.6, cooldown: 6, vary: 8, swap: 0, rand: seeded(1), ...over });
  const pass = (c: Coming, seconds: number): void => {
    for (let i = 0; i < Math.round(seconds * 30); i++) c.update(1 / 30);
  };

  it('it comes once for a QUAD and is gone when its gas has joined the disc', () => {
    const c = make();
    pass(c, 3);
    expect(c.t).toBe(Infinity);
    c.call();
    expect(c.t).toBe(-5);
    pass(c, 5);
    expect(c.t).toBeCloseTo(0, 6);
    pass(c, 9);
    expect(c.t).toBe(Infinity);
    c.call();
    expect(c.t).toBe(-5);
  });

  it('a second QUAD close on the first changes nothing; a later one lets the old stream go out and sends another', () => {
    const c = make();
    c.call();
    pass(c, 4);
    c.call();
    pass(c, 2);
    expect(c.dim).toBe(1);
    expect(c.t).toBeCloseTo(1, 6);
    pass(c, 1);
    c.call();
    let last = 1;
    let steps = 0;
    while (c.t > 0 && steps++ < 60) {
      c.update(1 / 30);
      if (c.t < 0) break;
      // It fades, it is not cut off.
      expect(last - c.dim).toBeLessThan(0.05);
      last = c.dim;
    }
    expect(last).toBeLessThan(0.06);
    expect(c.t).toBeLessThan(-4.9);
    expect(c.dim).toBe(1);
  });

  it('comets come by on one side and then on the other, never quite alike', () => {
    const c = make({ swap: 180, vary: 24, cooldown: 0 });
    const turns: number[] = [];
    for (let i = 0; i < 6; i++) {
      c.call();
      turns.push(c.turn);
      pass(c, 14);
    }
    turns.forEach((t, i) => expect(Math.abs(t - (i % 2) * 180)).toBeLessThanOrEqual(12));
    expect(new Set(turns).size).toBe(6);
  });

  it('takes longer and goes the same way when motion is reduced', () => {
    const slow = layTide(tideSpec(star, 1.7));
    expect(slow.lead / table.lead).toBeCloseTo(1.7, 1.3);
    for (const [t, e] of [
      [-2, 0],
      [2, 0.5],
      [3, -0.5],
      [6, -1],
    ] as const) {
      expect(tideAt(slow, t * 1.7, e).r / tideAt(table, t, e).r).toBeCloseTo(1, 1.3);
    }
  });
});
