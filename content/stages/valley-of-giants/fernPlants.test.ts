import { describe, expect, it } from 'vitest';
import { Noise2 } from '@prismfall/sdk';
import { plantFerns } from './fernPlants';
import { ferns } from './ferns';
import { land } from './land';
import { azimuthOf, createValley, distanceOf } from './valley';
import stage from './stage.json';

const of = (type: string): Record<string, unknown> => (stage.environment.layers.find((l) => l.type === type)?.params ?? {}) as Record<string, unknown>;
const ground = land.schema.parse(of('giantsLand'));
const valley = createValley(ground.river, ground.land, ground.volcanoes, new Noise2(ground.seed));
const p = ferns.schema.parse(of('giantsFerns'));

describe('the meadow of real ferns', () => {
  /** A path of the herds, straight across the meadow. */
  const toPath = (_x: number, z: number): number => Math.abs(z + 90);
  const laid = plantFerns(p.plants, valley, p.seed, 1, 4, (x) => (x > 0 ? 1 : 0), toPath);
  const all = [...laid.near.flat(), ...laid.far.flat()];

  it('is four kinds of plants, each list from the nearest to the farthest, the lighter ones behind', () => {
    expect(laid.near).toHaveLength(4);
    expect(laid.far).toHaveLength(4);
    expect(all.length).toBeGreaterThan(1500);
    expect(all.length).toBeLessThan(2400);
    const nearest = (l: readonly { x: number; z: number }[]): number[] => l.map((o) => distanceOf(o.x, o.z));
    for (const list of [...laid.near, ...laid.far]) {
      expect(list.length).toBeGreaterThan(20);
      const d = nearest(list);
      d.forEach((v, i) => expect(v).toBeGreaterThanOrEqual(d[i - 1] ?? 0));
    }
    expect(Math.max(...nearest(laid.near.flat()))).toBeLessThanOrEqual(Math.min(...nearest(laid.far.flat())));
  });

  it('stands on dry ground, with none on the way of the herds and small ones beside it', () => {
    const widths = { beside: 0, away: 0, b: 0, a: 0 };
    for (const o of all) {
      expect(valley.shore(o.x, o.z)).toBeGreaterThan(1.4);
      expect(Math.abs(o.y - valley.height(o.x, o.z))).toBeLessThan(0.4);
      const path = toPath(o.x, o.z);
      expect(path).toBeGreaterThanOrEqual(p.plants.trodden[0]);
      expect(o.data![0]).toBe(o.x > 0 ? 1 : 0);
      if (path < 4.5) [widths.beside, widths.b] = [widths.beside + o.scale!, widths.b + 1];
      else if (path > 9 && path < 30) [widths.away, widths.a] = [widths.away + o.scale!, widths.a + 1];
    }
    expect(widths.b).toBeGreaterThan(5);
    expect(widths.beside / widths.b).toBeLessThan((widths.away / widths.a) * 0.75);
  });

  it('keeps low and in the shade where the board stands', () => {
    const before = all.filter((o) => Math.abs(azimuthOf(o.x, o.z)) < 11);
    expect(before.length).toBeGreaterThan(80);
    for (const o of before) {
      expect(o.scale!).toBeLessThan(8);
      expect(o.data![2]).toBeLessThan(0.72);
    }
    for (const t of laid.tips) expect(Math.abs(azimuthOf(...t.foot))).toBeGreaterThan(11);
  });

  it('lets its spores rise from the fronds, and has fewer of both on a smaller machine', () => {
    for (const t of laid.tips) {
      expect(Math.hypot(t.x - t.foot[0], t.z - t.foot[1])).toBeLessThanOrEqual(t.reach);
      expect(t.y).toBeGreaterThan(valley.height(...t.foot) - 0.2);
    }
    const less = plantFerns(p.plants, valley, p.seed, 0.4, 4, () => 0, toPath);
    expect(less.near.flat().length + less.far.flat().length).toBeLessThan(all.length * 0.5);
    expect(less.tips.length).toBeLessThan(laid.tips.length * 0.5);
  });
});
