import { describe, expect, it } from 'vitest';
import type { EnvironmentContext } from '@prismfall/sdk';
import { bearing, EYE, project } from './basin';
import { seedMotes, seedStrands, springsHeat } from './heat';
import { joinSprings } from './shared';

const p = springsHeat.schema.parse({});
const springs = joinSprings({ ground: {}, quality: { reducedMotion: false } } as unknown as EnvironmentContext);
const { basin, field } = springs;
const strands = seedStrands(basin, field, p);

describe('the strands of heat', () => {
  it('rise from every pool and every vent', () => {
    for (const q of basin.pools) expect(strands.filter((s) => Math.hypot(s.x - q.x, s.z - q.z) < q.radius).length, q.id).toBeGreaterThanOrEqual(2);
    for (const v of basin.vents) expect(strands.some((s) => Math.hypot(s.x - v.x, s.z - v.z) < 0.01), v.id).toBe(true);
    // Most of them where the most warm water is.
    const great = basin.pools[0]!;
    expect(strands.filter((s) => Math.hypot(s.x - great.x, s.z - great.z) < great.radius).length).toBeGreaterThan(strands.length * 0.2);
  });

  it('leave the water or the ground, not the air and not the rock', () => {
    for (const s of strands) expect(Math.abs(s.y - basin.height(s.x, s.z))).toBeLessThan(0.9);
  });

  it('climb higher the hotter the water', () => {
    const great = basin.pools[0]!;
    const over = strands.filter((s) => Math.hypot(s.x - great.x, s.z - great.z) < great.radius).sort((a, b) => a.heat - b.heat);
    const third = Math.floor(over.length / 3);
    const mean = (list: typeof over): number => list.reduce((a, s) => a + s.height, 0) / list.length;
    expect(mean(over.slice(-third))).toBeGreaterThan(mean(over.slice(0, third)) * 1.15);
    for (const s of strands) {
      expect(s.heat).toBeGreaterThan(0);
      expect(s.heat).toBeLessThanOrEqual(1);
      expect(s.weight).toBeGreaterThan(0);
    }
  });

  it('stand beside the board: none starts behind it, and the close ones come up from below the picture', () => {
    for (const s of strands) expect(Math.abs(bearing(s.x, s.z).azimuth)).toBeGreaterThan(12);
    for (const [x, z] of p.near) {
      expect(Math.abs(bearing(x, z).azimuth)).toBeGreaterThan(25);
      expect(project(x, basin.height(x, z), z, 2560 / 1080).y).toBeLessThan(-1);
    }
    expect(p.near.some(([x]) => x < 0) && p.near.some(([x]) => x > 0)).toBe(true);
  });

  it('drift away from the board with the wind', () => {
    for (const s of strands) {
      const w = springs.windAt(s.x, s.z);
      expect(Math.sign(w.x)).toBe(Math.sign(s.x));
    }
  });
});

describe('the motes', () => {
  it('are as many as asked for, all of them real, one and a half to four and a half pixels wide', () => {
    for (const n of [0, 1, 977, 9000]) {
      const m = seedMotes(springs, p, n);
      expect(m.count).toBe(n);
      for (const a of [m.positions, m.sizes, m.colors, m.extra, m.extraB]) expect(a.every(Number.isFinite)).toBe(true);
      for (let i = 0; i < n; i++) {
        const pixels = (m.sizes[i]! / Math.hypot(m.positions[i * 3]! - EYE.x, m.positions[i * 3 + 1]! + m.extra[i * 4 + 1]! * 0.4 - EYE.y, m.positions[i * 3 + 2]! - EYE.z)) * 1410;
        expect(pixels).toBeGreaterThan(1.5);
        expect(pixels).toBeLessThan(4.7);
      }
    }
  });

  it('of one strand keep together: they share its place, its wind and its turn', () => {
    const m = seedMotes(springs, p, 6000);
    const groups = new Map<string, Set<string>>();
    for (let i = 0; i < m.count; i++) {
      const at = `${m.positions[i * 3]},${m.positions[i * 3 + 1]},${m.positions[i * 3 + 2]}`;
      const shared = `${m.colors[i * 3]},${m.colors[i * 3 + 1]},${m.extraB[i * 4 + 2]},${m.extra[i * 4 + 3]}`;
      groups.set(at, (groups.get(at) ?? new Set()).add(shared));
    }
    expect(groups.size).toBeGreaterThan(40);
    for (const g of groups.values()) expect(g.size).toBe(1);
  });
});
