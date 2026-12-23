import { describe, expect, it } from 'vitest';
import { DEFAULT_LAND } from './landShape';
import { lanternSchema } from './lanterns';
import { walkingPaths } from './placing';
import { Terraces } from './terraces';
import { Walkers } from './walkers';

const rules = lanternSchema.parse({}).walk;
const paths = walkingPaths(new Terraces(DEFAULT_LAND), 6, { near: 47, far: 165, from: 21.5, to: 32.5, least: 9 });
const fresh = (): Walkers => new Walkers(paths, rules, 101);
/** Where walker `i`'s lantern is: x, y, z, light. */
const lamp = (w: Walkers, i: number): [number, number, number, number] => [w.lanterns[i * 4]!, w.lanterns[i * 4 + 1]!, w.lanterns[i * 4 + 2]!, w.lanterns[i * 4 + 3]!];
/** Least distance on the ground from a place to a path. */
const toPath = (x: number, z: number, i: number): number => {
  const p = paths[i]!.points;
  let least = Infinity;
  for (let k = 0; k + 5 < p.length; k += 3) {
    const [ax, az, bx, bz] = [p[k]!, p[k + 2]!, p[k + 3]!, p[k + 5]!];
    const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / Math.max(1e-6, (bx - ax) ** 2 + (bz - az) ** 2)));
    least = Math.min(least, Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z));
  }
  return least;
};

describe('those who carry lanterns', () => {
  it('stay on their bank for as long as anyone watches, and never jump', () => {
    const w = fresh();
    w.update(1 / 60, 12, false);
    let before = [...w.lanterns];
    let far = 0;
    let quickest = 0;
    for (let f = 0; f < 60 * 240; f++) {
      w.update(1 / 60, 12, false);
      for (let i = 0; i < w.count; i++) {
        const [x, y, z] = lamp(w, i);
        quickest = Math.max(quickest, Math.hypot(x - before[i * 4]!, y - before[i * 4 + 1]!, z - before[i * 4 + 2]!) * 60);
        if (f % 30 === 0) far = Math.max(far, toPath(x, z, i));
      }
      before = [...w.lanterns];
    }
    // The cord is less than half a unit long.
    expect(far).toBeLessThan(0.45);
    // Walking pace, and the swing of the cord on top of it for a moment.
    expect(quickest).toBeLessThan(5);
    expect([...w.lanterns].every(Number.isFinite)).toBe(true);
  });

  it('walk, rest and turn round, each in their own time', () => {
    const w = fresh();
    const walked = Array.from({ length: w.count }, () => 0);
    const rested = Array.from({ length: w.count }, () => 0);
    const reach = Array.from({ length: w.count }, () => [Infinity, -Infinity] as [number, number]);
    let all = 0;
    let none = 0;
    const seconds = 300;
    let last = Array.from({ length: w.count }, (_, i) => lamp(w, i));
    for (let s = 0; s < seconds; s++) {
      for (let f = 0; f < 30; f++) w.update(1 / 30, 12, false);
      const now = Array.from({ length: w.count }, (_, i) => lamp(w, i));
      const moving = now.map((o, i) => Math.hypot(o[0] - last[i]![0], o[2] - last[i]![2]) > 0.45);
      moving.forEach((m, i) => (m ? walked[i]!++ : rested[i]!++));
      if (moving.every(Boolean)) all++;
      if (!moving.some(Boolean)) none++;
      now.forEach((o, i) => {
        const p = paths[i]!.points;
        const [ax, az, bx, bz] = [p[0]!, p[2]!, p.at(-3)!, p.at(-1)!];
        const t = ((o[0] - ax) * (bx - ax) + (o[2] - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2);
        reach[i] = [Math.min(reach[i]![0], t), Math.max(reach[i]![1], t)];
      });
      last = now;
    }
    for (let i = 0; i < w.count; i++) {
      expect(walked[i]! / seconds, `walker ${i}`).toBeGreaterThan(0.4);
      expect(rested[i]! / seconds, `walker ${i}`).toBeGreaterThan(0.08);
      // They use most of their bank.
      expect(reach[i]![1] - reach[i]![0], `walker ${i}`).toBeGreaterThan(0.5);
    }
    expect(all / seconds).toBeLessThan(0.15);
    expect(none / seconds).toBeLessThan(0.02);
  });

  it('go at a walk', () => {
    // A unit is about two feet here: the banks are 0.8 wide.
    expect(rules.speed[1]).toBeLessThan(2);
    // Two steps and a half a second at most.
    expect(rules.speed[1] / rules.stride).toBeLessThan(2.5);
  });

  it('stand still and lower their lanterns while the lanterns of a QUAD burn', () => {
    const w = fresh();
    for (let f = 0; f < 60 * 20; f++) w.update(1 / 60, 12, false);
    for (let f = 0; f < 60 * 3; f++) w.update(1 / 60, 12, true);
    const start = Array.from({ length: w.count }, (_, i) => lamp(w, i));
    for (let f = 0; f < 60 * 6; f++) w.update(1 / 60, 12, true);
    for (let i = 0; i < w.count; i++) {
      const [x, , z] = lamp(w, i);
      // What is left is the swing of the cord, dying down.
      expect(Math.hypot(x - start[i]![0], z - start[i]![2])).toBeLessThan(0.3);
    }
    const swing: number[] = [];
    for (let f = 0; f < 60 * 8; f++) {
      const before = [...w.lanterns];
      w.update(1 / 60, 12, true);
      swing.push(Math.max(...Array.from({ length: w.count }, (_, i) => Math.hypot(w.lanterns[i * 4]! - before[i * 4]!, w.lanterns[i * 4 + 2]! - before[i * 4 + 2]!))));
    }
    expect(Math.max(...swing.slice(-60)) * 60).toBeLessThan(0.25);
  });

  it('are lit and put out one after another', () => {
    const w = fresh();
    for (let f = 0; f < 60 * 8; f++) w.update(1 / 60, 4.5, false);
    const light = Array.from({ length: w.count }, (_, i) => lamp(w, i)[3]);
    for (const i of [0, 1, 2, 3]) expect(light[i]).toBeCloseTo(1, 2);
    expect(light[4]).toBeCloseTo(0.5, 2);
    for (let i = 5; i < w.count; i++) expect(light[i]).toBeLessThan(0.01);
  });

  it('take a long frame without a jerk, and a pause without running away', () => {
    const w = fresh();
    for (let f = 0; f < 300; f++) w.update(1 / 60, 12, false);
    const before = Array.from({ length: w.count }, (_, i) => lamp(w, i));
    w.update(4, 12, false);
    for (let i = 0; i < w.count; i++) {
      const o = lamp(w, i);
      expect(Math.hypot(o[0] - before[i]![0], o[2] - before[i]![2])).toBeLessThan(1.2);
      expect(o.every(Number.isFinite)).toBe(true);
    }
  });

  it('do the same again from the same seed', () => {
    const [a, b] = [fresh(), fresh()];
    for (let f = 0; f < 900; f++) {
      a.update(1 / 60, 12, false);
      b.update(1 / 60, 12, false);
    }
    expect([...a.lanterns]).toEqual([...b.lanterns]);
  });
});
