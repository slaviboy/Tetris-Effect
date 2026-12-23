import { describe, expect, it } from 'vitest';
import { seeded } from '@prismfall/sdk';
import { bloomInk, DropPool, fallHeight, fallSeconds, placeDrop, sideOf } from './drops';
import { inkPlumes } from './plumes';
import { DEG, seenAt } from './sheet';
import stage from './stage.json';
import { headAt, lobeWeight, ringDepth, ringRadius, veilAt } from './vortex';

const layers = (stage as unknown as { environment: { layers: { id: string; params: Record<string, unknown> }[] } }).environment.layers;
const p = inkPlumes.schema.parse(layers.find((l) => l.id === 'blooms')!.params);
const V = p.shape;
const TAU = Math.PI * 2;
const place = () => ({ x: 0, y: 0, z: 0 });
const apart = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** Ages a bloom goes through at its own pace. */
const LAST = (Math.max(...p.life) / Math.min(...p.life)) * p.pace;

describe('a drop of ink in water', () => {
  it('moves without a jump from the splash to its end, in the ring and in the veil', () => {
    const rand = seeded(4);
    const dt = 1 / 60;
    for (let i = 0; i < 160; i++) {
      const [theta, rho, psi, kind, side] = [rand() * TAU, rand(), rand() * TAU, rand() * 6, rand() * 2 - 1];
      const head = [place(), place()] as const;
      const veil = [place(), place()] as const;
      headAt(V, 0, theta, rho, psi, kind, head[0]);
      veilAt(V, 0, theta, rho, side, kind, veil[0]);
      for (let k = 1; k * dt < LAST; k++) {
        const [a, b] = k % 2 ? [head[1], head[0]] : [head[0], head[1]];
        const [c, d] = k % 2 ? [veil[1], veil[0]] : [veil[0], veil[1]];
        headAt(V, k * dt, theta, rho, psi, kind, a);
        veilAt(V, k * dt, theta, rho, side, kind, c);
        // Fastest as the drop goes in, when the core still spins.
        expect(apart(a, b)).toBeLessThan(0.12);
        expect(apart(c, d)).toBeLessThan(0.08);
      }
    }
  });

  it('is one curve round the ring: neighbours stay neighbours but where two lobes part', () => {
    for (const age of [0.5, 3, 7, 12]) {
      let gaps = 0;
      let before = headAt(V, age, 0, 0, 0, 1.3, place());
      for (let i = 1; i <= 720; i++) {
        const here = headAt(V, age, (i / 720) * TAU, 0, 0, 1.3, place());
        if (apart(here, before) > 0.12) gaps++;
        before = here;
      }
      expect(gaps, `at ${age} s`).toBeLessThanOrEqual(V.lobes);
    }
  });

  it('sinks, widens and slows, and never comes up again', () => {
    let speed = Infinity;
    for (let a = 0; a < LAST; a += 0.25) {
      const down = ringDepth(V, a + 0.25) - ringDepth(V, a);
      expect(down).toBeGreaterThan(0);
      expect(down).toBeLessThan(speed);
      speed = down;
      expect(ringRadius(V, a + 0.25)).toBeGreaterThan(ringRadius(V, a));
    }
  });

  it('breaks into smaller rings, no two of the same weight', () => {
    const depths = (age: number, kind: number): number[] => Array.from({ length: V.lobes }, (_, k) => headAt(V, age, (k / V.lobes) * TAU, 0, 0, kind, place()).y);
    const spread = (v: number[]): number => Math.max(...v) - Math.min(...v);
    for (const kind of [0.4, 2.2, 4.1]) {
      expect(spread(depths(V.bulge[0], kind))).toBeLessThan(0.05);
      expect(spread(depths(V.pinch[1], kind))).toBeGreaterThan(0.9);
      const weights = Array.from({ length: V.lobes }, (_, k) => lobeWeight((k / V.lobes) * TAU, kind));
      expect(spread(weights)).toBeGreaterThan(0.5);
      expect(Math.min(...weights)).toBeGreaterThan(-0.1);
    }
    // Each lobe has closed round a middle of its own.
    const ring = Array.from({ length: 60 }, (_, i) => headAt(V, V.pinch[1], ((i / 60 - 0.5) / V.lobes) * TAU * 0.98, 0, 0, 1, place()));
    const middle = ring.reduce((a, b) => ({ x: a.x + b.x / 60, y: a.y + b.y / 60, z: a.z + b.z / 60 }), place());
    for (const q of ring) expect(apart(q, middle)).toBeLessThan(V.small[1] * 1.3);
  });

  it('comes with the splash and thins to nothing by its end', () => {
    for (const life of p.life) {
      expect(bloomInk(-0.1, life)).toBe(0);
      expect(bloomInk(life, life)).toBe(0);
      for (let a = 0; a < life; a += 1 / 60) expect(Math.abs(bloomInk(a + 1 / 60, life) - bloomInk(a, life))).toBeLessThan(0.1);
      expect(bloomInk(0.2, life)).toBeGreaterThan(0.9);
      expect(bloomInk(life * 0.97, life)).toBeLessThan(0.02);
    }
  });
});

describe('the drops', () => {
  it('fall by gravity, from the height they are let go at to the water', () => {
    const all = fallSeconds(p.height);
    expect(all).toBeGreaterThan(0.4);
    expect(all).toBeLessThan(1.4);
    expect(fallHeight(p.height, all)).toBeCloseTo(p.height, 6);
    expect(fallHeight(p.height, 0)).toBeCloseTo(0, 6);
    expect(fallHeight(p.height, all / 2)).toBeCloseTo(p.height * 0.75, 6);
  });

  it('never take more places than there are, and leave some for the landings', () => {
    const pool = new DropPool(p.blooms, p.kept);
    let own = 0;
    for (let i = 0; i < 40; i++) if (pool.take(i * 0.01, 100, true) >= 0) own++;
    expect(own).toBe(p.blooms - p.kept);
    const slots = new Set<number>();
    for (let i = 0; i < 40; i++) {
      const slot = pool.take(1, 50, false);
      if (slot >= 0) slots.add(slot);
      expect(pool.busy(1)).toBeLessThanOrEqual(p.blooms);
    }
    expect(slots.size).toBe(p.kept);
    // Full: a landing may only take what has all but faded.
    expect(pool.take(60, 100, false)).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < p.kept; i++) pool.take(60, 100, false);
    expect(pool.take(60, 100, false)).toBe(-1);
    expect(pool.take(98, 140, false)).toBeGreaterThanOrEqual(0);
    pool.clear();
    expect(pool.busy(60)).toBe(0);
  });

  it('answer a landing on its own side, further out for a piece by the wall', () => {
    expect(sideOf(1, true)).toMatchObject({ side: -1 });
    expect(sideOf(9, true)).toMatchObject({ side: 1 });
    expect(sideOf(0.5, true).out).toBeGreaterThan(sideOf(4, true).out);
    // The middle column belongs to neither: they take turns.
    expect(sideOf(5, true).side).toBe(-sideOf(5, false).side);
    const rand = seeded(8);
    const mean = (out: number): number => Array.from({ length: 200 }, () => placeDrop(p, 1, out, rand, []).x).reduce((a, b) => a + b, 0) / 200;
    expect(mean(1)).toBeGreaterThan(mean(0));
  });

  it('fall into their own water: clear of the board and its boxes, and inside a 16:9 picture', () => {
    const rand = seeded(6);
    // The widest a bloom grows, with the lean and the drift of its last seconds.
    const reach = Math.max(...p.scale) * (V.radius[1] + V.small[1]);
    for (let i = 0; i < 400; i++) {
      const side = i % 2 ? 1 : -1;
      const at = placeDrop(p, side, rand(), rand, []);
      const seen = seenAt(at.x, 0, at.z);
      expect(Math.sign(at.x)).toBe(side);
      expect(seen.distance).toBeGreaterThanOrEqual(p.distance[0] - 1e-6);
      expect(seen.distance).toBeLessThanOrEqual(p.distance[1] + 1e-6);
      expect(Math.abs(seen.az)).toBeLessThanOrEqual(p.az[1] + 1e-6);
      expect(Math.abs(seen.az) - Math.atan(reach / seen.distance) / DEG).toBeGreaterThan(19.5);
    }
    expect(p.az[0]).toBeLessThan(34);
  });

  it('keep apart from the ones that are there', () => {
    const rand = seeded(9);
    let near = 0;
    let far = 0;
    for (let i = 0; i < 100; i++) {
      const other = placeDrop(p, 1, 0.5, rand, []);
      near += Math.abs(placeDrop(p, 1, 0.5, rand, []).x - other.x);
      far += Math.abs(placeDrop(p, 1, 0.5, rand, [other]).x - other.x);
    }
    expect(far).toBeGreaterThan(near * 1.15);
  });
});
