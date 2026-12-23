import { describe, expect, it } from 'vitest';
import { seeded } from '@prismfall/sdk';
import { colonies, easeGrowth, growthFor, litAt, settle } from './colony';
import { DRIP_ROOM, DRIP_SLOTS, DripClock, dripSeen, dripSites, dropHeight, fallTime, type DripShape } from './drips';
import { atOnce, Cave, EYE, type Hit } from './field';
import { waterPoints } from './lake';
import { acrossOf } from './scan';
import { besideBoard } from './worms';
import stage from './stage.json';

/** What lives on the roof and falls from it: the glow-worms through a run, the drips, and the water they reach. */
const params = (id: string): Record<string, unknown> => stage.environment.layers.find((l) => l.id === id)!.params;
const cave = Cave.now({ seed: 11, lake: -12.5 });
const founded = colonies(cave, 34, 11);
const wanted = params('glowworms').count as number;
const worms = atOnce(settle(cave, founded, { count: wanted, seed: 5, side: 0.97, up: 0.39, down: 0.43, threads: 0.42, thread: 4.2, bead: 0.3 }));
const every = Array.from({ length: worms.count }, (_, i) => i);
const at = (i: number): readonly [number, number, number] => [worms.place[i * 3]!, worms.place[i * 3 + 1]!, worms.place[i * 3 + 2]!];
const lamps = every.filter((i) => worms.hang[i] === 0 && worms.mirror[i] === 0);

describe('the glow-worms', () => {
  it('sit on the underside of the rock and hang their threads into the air', () => {
    const face: Hit = { x: 0, y: 0, z: 0 };
    expect(lamps.length).toBe(worms.lamps);
    expect(worms.lamps).toBeGreaterThan(wanted * 0.9);
    for (const i of lamps) {
      const [x, y, z] = at(i);
      expect(Math.abs(cave.air(x, y + 0.15, z))).toBeLessThan(0.4);
      expect(cave.normal(x, y + 0.15, z, 0.6, face).y).toBeLessThan(-0.25);
      expect(y).toBeGreaterThan(cave.lake + 5);
    }
    const drops = every.filter((i) => worms.hang[i]! > 0);
    expect(drops.length).toBeGreaterThan(worms.lamps);
    expect(Math.max(...drops.map((i) => worms.hang[i]!))).toBeLessThan(4.3);
    // A few pass a fold of the roof; nearly all hang free.
    expect(drops.filter((i) => cave.air(...at(i)) < -0.3).length / drops.length).toBeLessThan(0.05);
  });

  it('are mirrored in the lake, each exactly under its light and fainter', () => {
    const images = every.filter((i) => worms.mirror[i] === 1);
    expect(images.length).toBeGreaterThan(200);
    for (const i of images) {
      const [x, y, z] = at(i);
      const real = lamps.find((k) => at(k)[0] === x && at(k)[2] === z)!;
      expect(at(real)[1] - cave.lake).toBeCloseTo(cave.lake - y, 1);
      expect(worms.light[i]).toBeLessThan(worms.light[real]!);
      expect(worms.birth[i]).toBe(worms.birth[real]);
    }
  });

  it('leave the sky behind the board nearly dark', () => {
    const across = (i: number): number => acrossOf(at(i)[0], at(i)[2]);
    const light = (from: number, to: number): number => every.filter((i) => Math.abs(across(i)) >= from && Math.abs(across(i)) < to).reduce((sum, i) => sum + worms.light[i]! * besideBoard(across(i), 0.3), 0) / (to - from);
    expect(light(0, 0.2)).toBeLessThan(0.3 * light(0.34, 0.97));
  });

  const lit = (growth: number): number => every.filter((i) => litAt(growth, worms.birth[i]!) > 0.5).length / worms.count;

  it('settle the roof through a run: one colony at nightfall, then more and more, all of them at the end', () => {
    expect(founded.filter((c) => c.from < 0).length).toBe(1);
    expect(lit(0)).toBeGreaterThan(0);
    expect(lit(0)).toBeLessThan(0.02);
    let last = lit(0);
    for (let g = 0.1; g < 1.001; g += 0.1) {
      expect(lit(g)).toBeGreaterThan(last);
      last = lit(g);
    }
    expect(lit(0.35)).toBeLessThan(0.35);
    expect(lit(1)).toBe(1);
    // A light comes up over a while of the run; it is never switched on.
    for (const birth of [0.1, 0.5, 0.95]) {
      expect(litAt(birth / 1.045, birth)).toBeLessThan(1e-3);
      expect(litAt(birth, birth)).toBeLessThan(1);
    }
  });

  it('follow the light and the progress of the run, and a menu shows them all', () => {
    expect(growthFor(0, 0)).toBe(0);
    expect(growthFor(0.05, 0.02)).toBeLessThan(0.05);
    expect(growthFor(1, 1)).toBe(1);
    expect(growthFor(0, 1)).toBe(1);
    let last = -1;
    for (let q = 0.01; q <= 1; q += 0.03) {
      const g = growthFor(q, Math.min(1, q / 0.6));
      expect(g).toBeGreaterThanOrEqual(last);
      last = g;
    }
    // Day comes at three fifths of a run; the last colonies wait for its end.
    expect(growthFor(0.6, 1)).toBeLessThan(0.85);
  });

  it('come slowly and never jump', () => {
    let g = 0;
    for (let i = 0; i < 60 * 30; i++) {
      const next = easeGrowth(g, 1, 1 / 60);
      expect(next - g).toBeLessThan(0.005);
      expect(next).toBeGreaterThanOrEqual(g);
      g = next;
    }
    expect(g).toBeGreaterThan(0.98);
    for (let i = 0; i < 60 * 6; i++) g = easeGrowth(g, 0, 1 / 60);
    expect(g).toBeLessThan(0.05);
  });

  it('are the same for the same seed', () => {
    const again = atOnce(settle(cave, colonies(cave, 34, 11), { count: 300, seed: 5, side: 0.97, up: 0.39, down: 0.43, threads: 0.42, thread: 4.2, bead: 0.3 }));
    const first = atOnce(settle(cave, founded, { count: 300, seed: 5, side: 0.97, up: 0.39, down: 0.43, threads: 0.42, thread: 4.2, bead: 0.3 }));
    expect(Array.from(again.place)).toEqual(Array.from(first.place));
  });
});

describe('the drips', () => {
  const lake = params('lake') as { every: number; sites: number };
  const shape: DripShape = { swell: 1.3, gravity: 22, spread: 5.6, rings: 5.2 };
  const sites = dripSites(cave, lake.sites, seeded(23));

  it('fall from long stalactites into open water, on both sides of the board and never behind it', () => {
    expect(sites.length).toBeGreaterThanOrEqual(8);
    for (const s of sites) {
      expect(Math.abs(acrossOf(s.x, s.z))).toBeGreaterThan(0.31);
      expect(cave.floor(s.x, s.z)).toBeLessThan(cave.lake - 0.5);
      expect(s.tip).toBeGreaterThan(cave.lake + 8);
      expect(cave.air(s.x, cave.lake + 0.5, s.z)).toBeGreaterThan(2.4);
    }
    expect(sites.filter((s) => s.x < 0).length).toBeGreaterThanOrEqual(3);
    expect(sites.filter((s) => s.x > 0).length).toBeGreaterThanOrEqual(3);
  });

  it('fall where the player sees them, and each apart from the others', () => {
    for (const s of sites) {
      const { fall, rings } = dripSeen(cave, s.x, s.z, s.tip);
      expect(fall).toBeGreaterThanOrEqual(0.75);
      expect(rings).toBeGreaterThanOrEqual(0.6);
      for (const o of sites) if (o !== s) expect(Math.hypot(o.x - s.x, o.z - s.z)).toBeGreaterThanOrEqual(DRIP_ROOM);
    }
    // Some of them near enough that the rings are more than a dash on the water.
    expect(sites.filter((s) => EYE.z - s.z < 95).length).toBeGreaterThanOrEqual(3);
  });

  it('fall as water does', () => {
    for (const s of sites) {
      const t = fallTime(s.tip, cave.lake, shape.gravity);
      expect(dropHeight(s.tip, 0, shape.gravity)).toBe(s.tip);
      expect(dropHeight(s.tip, t, shape.gravity)).toBeCloseTo(cave.lake);
      expect(dropHeight(s.tip, t / 2, shape.gravity) - cave.lake).toBeCloseTo(0.75 * (s.tip - cave.lake));
    }
  });

  /** Landings of so many seconds: when, and where. */
  const listen = (seed: number, seconds: number, rate = 1): { t: number; x: number }[] => {
    const clock = new DripClock(sites, shape, cave.lake, lake.every, seeded(seed));
    const heard: { t: number; x: number }[] = [];
    for (let i = 0; i < seconds * 30; i++) {
      clock.update(1 / 30, rate, (d) => heard.push({ t: i / 30, x: d.x }));
      expect(clock.drips.filter((d) => d.strength > 0).length).toBeLessThanOrEqual(DRIP_SLOTS);
    }
    return heard;
  };

  it('keep an irregular time of their own, the same for the same seed', () => {
    const heard = listen(7, 900);
    expect(listen(7, 120)).toEqual(heard.filter((d) => d.t < 120));
    expect(listen(8, 120)).not.toEqual(heard.filter((d) => d.t < 120));
    const gaps = heard.slice(1).map((d, i) => d.t - heard[i]!.t);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    expect(mean).toBeGreaterThan(lake.every * 0.7);
    expect(mean).toBeLessThan(lake.every * 1.35);
    const spread = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length) / mean;
    expect(spread, 'nothing like a clock').toBeGreaterThan(0.3);
    expect(Math.max(...gaps)).toBeGreaterThan(1.7 * mean);
    // Never the same stone twice running, and all of them in time.
    expect(new Set(heard.map((d) => d.x)).size).toBe(sites.length);
  });

  it('stop when the world is told to be still', () => {
    expect(listen(7, 60, 0)).toEqual([]);
  });

  it('share the water with the rings of the player\'s landings', () => {
    const clock = new DripClock(sites, shape, cave.lake, lake.every, seeded(1));
    let rings = 0;
    for (let i = 0; i < 20; i++) if (clock.touch(17, -32, 0.5)) rings++;
    expect(rings).toBe(DRIP_SLOTS);
    for (let i = 0; i < 6 * 30; i++) clock.update(1 / 30, 0, () => expect.unreachable('a ring is no drop'));
    expect(clock.touch(17, -32, 0.5)).toBe(true);
  });
});

describe('the water', () => {
  const water = atOnce(waterPoints(cave, 1500, { side: 0.97, down: [0.055, 0.435], calm: [0.2, 0.36], calmLight: 0.2, seed: 23 }));

  it('shows its glints where the lake is open and can be seen', () => {
    expect(water.far.length).toBe(1500);
    const hit: Hit = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < water.far.length; i++) {
      const [x, y, z] = [water.place[i * 3]!, water.place[i * 3 + 1]!, water.place[i * 3 + 2]!];
      expect(cave.air(x, y + 0.2, z)).toBeGreaterThan(0.1);
      if (i % 10) continue;
      const depth = EYE.z - z;
      const first = cave.look((x - EYE.x) / depth, (y - EYE.y) / depth, hit);
      expect(first < 0 || first > water.far[i]! - 1).toBe(true);
    }
  });

  it('is calm before the board', () => {
    const calm = (from: number, to: number): number[] => water.calm.filter((_, i) => {
      const a = Math.abs(acrossOf(water.place[i * 3]!, water.place[i * 3 + 2]!));
      return a >= from && a < to;
    });
    expect(Math.max(...calm(0, 0.2))).toBeCloseTo(0.2);
    expect(Math.min(...calm(0.36, 1))).toBeCloseTo(1);
    // By their light together, not only one by one.
    const sum = (a: readonly number[]): number => a.reduce((s, x) => s + x, 0);
    expect(sum(calm(0, 0.2)) / 0.2).toBeLessThan((0.4 * sum(calm(0.36, 0.97))) / 0.61);
  });
});
