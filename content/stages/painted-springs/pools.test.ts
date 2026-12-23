import { describe, expect, it } from 'vitest';
import { basinSchema, bearing, createBasin, EYE } from './basin';
import { buildWater, burstPlace, GRAIN, poolShares, seedGrains, springsPools } from './pools';
import { createField, fieldSchema, MAP_RHO } from './thermal';

const basin = createBasin(basinSchema.parse({}));
const field = createField(fieldSchema.parse({}));
const p = springsPools.schema.parse({});
const [great, near] = [basin.pools[0]!, basin.pools[1]!];

describe('the dots’ share of each pool', () => {
  it('goes by how large it looks', () => {
    const shares = poolShares(basin.pools);
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    for (const s of shares) expect(s).toBeGreaterThan(0.005);
    expect(Math.max(...shares)).toBe(shares[0]);
    expect([...shares].sort((a, b) => b - a)[1]).toBe(shares[1]);
  });
});

describe('the grains', () => {
  const n = 14_000;
  const g = seedGrains(basin, field, p, n);
  const kind = (i: number): number => Math.floor(g.colors[i * 3 + 2]! / 10);
  const of = (k: number): number[] => Array.from({ length: n }, (_, i) => i).filter((i) => kind(i) === k);
  const mean = (list: number[], value: (i: number) => number): number => list.reduce((a, i) => a + value(i), 0) / list.length;
  const [from, to, radius] = [(i: number) => g.extra[i * 4 + 1]!, (i: number) => g.extra[i * 4 + 2]!, (i: number) => g.extraB[i * 4 + 3]!];

  it('are all there, in the kinds asked for', () => {
    expect(g.count).toBe(n);
    for (const a of [g.positions, g.sizes, g.colors, g.extra, g.extraB]) expect(a.every(Number.isFinite)).toBe(true);
    const all = p.mix.reduce((a, b) => a + b, 0);
    p.mix.forEach((m, k) => expect(of(k).length / n).toBeCloseTo(m / all, 1));
  });

  it('go outwards with the water, and stay on the map of their pool', () => {
    for (let i = 0; i < n; i++) {
      expect(from(i)).toBeGreaterThanOrEqual(0);
      expect(to(i)).toBeGreaterThan(from(i));
      expect(to(i) / radius(i)).toBeLessThan(MAP_RHO);
      expect(g.extraB[i * 4 + 2]!).toBeGreaterThan(0);
    }
  });

  it('cool on their way', () => {
    for (const k of [GRAIN.filament, GRAIN.overflow]) expect(mean(of(k), (i) => g.colors[i * 3]!)).toBeGreaterThan(mean(of(k), (i) => g.colors[i * 3 + 1]!) + 0.05);
    for (let i = 0; i < n; i++) for (const t of [g.colors[i * 3]!, g.colors[i * 3 + 1]!]) expect(t >= 0 && t <= 1).toBe(true);
  });

  it('keep to their places: filaments in the water, overflow beyond the rim, bubbles over the vent', () => {
    for (const i of of(GRAIN.filament)) expect(to(i) / radius(i)).toBeLessThan(1);
    for (const i of of(GRAIN.overflow)) {
      expect(from(i) / radius(i)).toBeGreaterThan(0.89);
      expect(to(i) / radius(i)).toBeGreaterThan(1.1);
    }
    for (const i of of(GRAIN.bubble)) expect(to(i) / radius(i)).toBeLessThan(0.36);
    // The colonies hardly move.
    for (const i of of(GRAIN.colony)) expect((to(i) - from(i)) / radius(i)).toBeLessThan(0.06);
    // Bubbles come from the hottest water.
    expect(mean(of(GRAIN.bubble), (i) => g.colors[i * 3]!)).toBeGreaterThan(mean(of(GRAIN.colony), (i) => g.colors[i * 3]!) + 0.3);
  });

  it('are fine: one and a half to three and a half pixels', () => {
    for (let i = 0; i < n; i++) {
      const pixels = (g.sizes[i]! / Math.hypot(g.positions[i * 3]! - EYE.x, g.positions[i * 3 + 1]! - EYE.y, g.positions[i * 3 + 2]! - EYE.z)) * 1410;
      expect(pixels).toBeGreaterThan(p.pixels[0] - 0.01);
      expect(pixels).toBeLessThan(p.pixels[1] + 0.01);
    }
  });
});

describe('the water', () => {
  const water = buildWater(basin, 1);
  const vertices = water.positions.length / 3;
  const at = (i: number): [number, number, number] => [water.positions[i * 3]!, water.positions[i * 3 + 1]!, water.positions[i * 3 + 2]!];

  it('is one sound mesh that faces the sky', () => {
    expect(water.pool.length / 4).toBe(vertices);
    expect(water.bed.length).toBe(vertices);
    expect(water.index.every((i) => i < vertices)).toBe(true);
    let down = 0;
    for (let t = 0; t < water.index.length; t += 3) {
      const [a, b, c] = [at(water.index[t]!), at(water.index[t + 1]!), at(water.index[t + 2]!)];
      // The vertical part of the face's normal.
      if ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) < -1e-6) down++;
    }
    expect(down).toBe(0);
  });

  it('is level, and colours no wall that rises out of it', () => {
    for (let i = 0; i < vertices; i++) {
      const rho = water.pool[i * 4 + 1]!;
      const [x, y, z] = at(i);
      const q = basin.pools.reduce((best, c) => (Math.hypot(x - c.x, z - c.z) / c.radius < Math.hypot(x - best.x, z - best.z) / best.radius ? c : best));
      expect(water.bed[i]).toBeGreaterThanOrEqual(0);
      expect(water.bed[i]).toBeLessThanOrEqual(1);
      if (rho <= 0.9) {
        expect(y).toBeCloseTo(q.level + 0.12, 1);
        expect(water.bed[i]).toBe(1);
      } else if (rho < 1.5 && Math.abs(basin.height(x, z) - q.level) > 1.2) expect(water.bed[i], `${q.id} at ${rho.toFixed(2)}`).toBe(0);
    }
  });
});

describe('where a bubble bursts for a landing', () => {
  const spots = Array.from({ length: 11 }, (_, column) => [0, 0.5, 1].flatMap((a) => [0, 0.5, 1].map((b) => ({ column, ...burstPlace(basin, column, a, b) })))).flat();

  it('is in the pool on that side of the board', () => {
    for (const s of spots) {
      const q = s.column < 5 ? great : near;
      expect(s.pool).toBe(s.column < 5 ? 0 : 1);
      expect(Math.hypot(s.x - q.x, s.z - q.z)).toBeLessThan(q.radius * 0.95);
    }
  });

  it('is further out for a piece further out', () => {
    const mean = (column: number): number => spots.filter((s) => s.column === column).reduce((a, s) => a + s.x, 0) / 9;
    for (let c = 1; c < 11; c++) expect(mean(c)).toBeGreaterThan(mean(c - 1));
  });

  it('is never behind the board', () => {
    for (const s of spots) expect(Math.abs(bearing(s.x, s.z).azimuth)).toBeGreaterThan(15);
  });
});
