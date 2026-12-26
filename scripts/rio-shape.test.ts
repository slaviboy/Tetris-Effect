import { describe, expect, it } from 'vitest';
import { EYE_EAST, EYE_NORTH, VIEWER, seen } from '../content/stages/open-arms/place.ts';
import { HOUSE, LIGHT_OF, OPEN, ROUND, TREE, WATER, chanceOf, chances, crossings, deepOf, fillRings, growCrowns, lampsAlong, metresOf, shine, shownAs, spread, standsBefore, waysFrom, type Lamp } from './rio-shape.ts';
import type { Grid, Ring } from './rio-data.ts';

const grid = (wide: number, high: number, res = 1): Grid => ({ west: 0, north: high * res, res, wide, high });
const box = (e0: number, n0: number, e1: number, n1: number): Ring => [[e0, n0], [e1, n0], [e1, n1], [e0, n1], [e0, n0]];

describe('a map drawn from outlines', () => {
  it('fills the cells whose middle lies inside, and leaves a hole out', () => {
    const g = grid(10, 10);
    const cells = new Set<number>();
    fillRings(g, [box(1, 1, 9, 9), box(4, 4, 6, 6)], (c) => cells.add(c));
    expect(cells.size).toBe(64 - 4);
    expect(cells.has(1 * 10 + 1)).toBe(true);
    expect(cells.has(4 * 10 + 4)).toBe(false);
    // What lies partly outside of the map is cut off at its edge.
    const some = new Set<number>();
    fillRings(g, [box(-5, -5, 3, 3)], (c) => some.add(c));
    expect(some.size).toBe(9);
  });
});

describe('the walls of a house', () => {
  const house = [box(10, -5, 20, 5), box(13, -2, 17, 2)];

  it('are met from the nearest to the farthest, each looking at whoever comes', () => {
    // From the origin eastwards: outer wall, the yard, outer wall.
    const met = crossings(house, 0, 0, 1, 0);
    expect(met.map((m) => m.d)).toEqual([10, 13, 17, 20]);
    for (const m of met) {
      expect(m.east).toBeCloseTo(-1, 9);
      expect(m.north).toBeCloseTo(0, 9);
      expect(m.along).toBeGreaterThan(0);
    }
    expect(crossings(house, 0, 50, 1, 0)).toEqual([]);
    // Slanting through a corner: the walls look sideways.
    const slant = crossings([box(10, -5, 20, 5)], 0, 0, Math.sin(1.2), Math.cos(1.2));
    expect(slant.every((m) => m.east * Math.sin(1.2) + m.north * Math.cos(1.2) < 0)).toBe(true);
  });
});

describe('shadows', () => {
  /** Slopes as whole numbers, 100 for a slope of 1. */
  const code = (slope: number): number => Math.min(255, Math.max(0, Math.round(slope * 100)));

  it('fall away from the light, shorter the higher it stands', () => {
    const g = grid(40, 5);
    const h = new Float32Array(200);
    // A tower of ten metres near the western edge, light from the west.
    for (let j = 0; j < 5; j++) h[j * 40 + 5] = 10;
    const stands = standsBefore(h, g, 270, code);
    expect(stands[2 * 40 + 4]).toBe(0);
    expect(stands[2 * 40 + 6]).toBe(255);
    expect(stands[2 * 40 + 15]).toBe(100);
    expect(stands[2 * 40 + 25]).toBe(50);
    // The other way round there is nothing behind it but before it.
    const back = standsBefore(h, g, 90, code);
    expect(back[2 * 40 + 6]).toBe(0);
    expect(back[2 * 40 + 1]).toBe(250);
  });

  it('come from hills beyond the map as well', () => {
    const g = grid(20, 3);
    const flat = new Float32Array(60);
    const beyond = { height: (east: number) => (east < -90 && east > -110 ? 50 : 0), reach: 200, step: 10 };
    expect(Math.max(...standsBefore(flat, g, 270, code))).toBe(0);
    const stands = standsBefore(flat, g, 270, code, beyond);
    expect(stands[1 * 20 + 0]!).toBeGreaterThan(45);
    expect(stands[1 * 20 + 19]!).toBeLessThan(stands[1 * 20]!);
  });

  it('run in every direction of the compass', () => {
    const g = grid(41, 41);
    const h = new Float32Array(41 * 41);
    h[20 * 41 + 20] = 10;
    for (const compass of [0, 45, 111, 200, 300]) {
      const stands = standsBefore(h, g, compass, code);
      const [e, n] = [-Math.sin((compass * Math.PI) / 180), -Math.cos((compass * Math.PI) / 180)];
      let found = 0;
      for (let j = 0; j < 41; j++)
        for (let i = 0; i < 41; i++) {
          if (stands[j * 41 + i]! === 0) continue;
          found++;
          const [x, y] = [i - 20, 20 - j];
          // Nothing but what lies behind the post, seen from the light.
          expect(x * e + y * n, `${compass}: ${x}, ${y}`).toBeGreaterThan(0);
          expect(Math.abs(x * n - y * e)).toBeLessThan(1.3);
        }
      expect(found).toBeGreaterThan(12);
    }
  });
});

describe('blurring', () => {
  it('keeps an even map as it is, up to its edges, and shares a point out', () => {
    expect([...spread(new Float32Array(35).fill(3), 7, 5, 2)].every((v) => Math.abs(v - 3) < 1e-6)).toBe(true);
    const one = new Float32Array(81);
    one[40] = 9;
    const out = spread(one, 9, 9, 1);
    expect(out[40]).toBeCloseTo(1, 6);
    expect(out[30]).toBeCloseTo(1, 6);
    expect(out[29]).toBeCloseTo(0, 6);
    expect(out.reduce((a, b) => a + b, 0)).toBeCloseTo(9, 5);
  });
});

describe('trees', () => {
  const g = grid(120, 60);
  const cells = 120 * 60;
  const setUp = (): { top: Float32Array; kind: Uint8Array; own: Uint8Array; green: Float32Array } => {
    const [kind, green] = [new Uint8Array(cells), new Float32Array(cells)];
    for (let i = 0; i < cells; i++) {
      const x = i % 120;
      green[i] = x < 80 ? 1 : 0;
      kind[i] = x < 10 ? HOUSE : x < 20 ? WATER : OPEN;
    }
    return { top: new Float32Array(cells).fill(5), kind, own: new Uint8Array(cells), green };
  };

  it('grow where it is green, never out of a roof or the water', () => {
    const { top, kind, own, green } = setUp();
    const many = growCrowns(g, new Float32Array(cells).fill(5), green, () => ({ every: 5, wide: [2, 3], tall: [8, 12] }), 7, top, kind, own);
    expect(many).toBeGreaterThan(80);
    let covered = 0;
    for (let i = 0; i < cells; i++) {
      const x = i % 120;
      if (x < 20 || x > 84) expect(own[i]).toBe(0);
      if (kind[i] !== TREE) {
        expect(top[i]).toBe(5);
        continue;
      }
      covered++;
      expect(top[i]!).toBeGreaterThan(5 + 8 * 0.5);
      expect(top[i]!).toBeLessThanOrEqual(5 + 12);
      expect(own[i]!).toBeGreaterThan(0);
    }
    expect(covered).toBeGreaterThan(60 * 60 * 0.4);
    // The same wood every time.
    const again = setUp();
    growCrowns(g, new Float32Array(cells).fill(5), again.green, () => ({ every: 5, wide: [2, 3], tall: [8, 12] }), 7, again.top, again.kind, again.own);
    expect(again.own).toEqual(own);
  });
});

describe('lamps', () => {
  it('stand at even steps, round a corner as well, on both sides of a wide street', () => {
    const at: [number, number, number][] = [];
    lampsAlong([[0, 0], [25, 0], [25, 40]], 10, 3, true, (e, n, turn) => at.push([e, n, turn]));
    // Sixty-five metres, the first after five.
    expect(at).toHaveLength(12);
    expect(at.slice(0, 2)).toEqual([[5, -3, 0], [5, 3, 1]]);
    // After fifteen metres up the second street: to its right is east.
    const last = at.slice(-2);
    expect(last[0]![0]).toBeCloseTo(28, 9);
    expect(last[1]![0]).toBeCloseTo(22, 9);
  });

  it('light the ground round them until a wall stands in the way', () => {
    const g = grid(41, 41);
    const [ground, top, kind] = [new Float32Array(41 * 41), new Float32Array(41 * 41), new Uint8Array(41 * 41)];
    for (let j = 0; j < 41; j++) for (let i = 26; i < 30; i++) [kind[j * 41 + i], top[j * 41 + i]] = [HOUSE, 20];
    const light = new Float32Array(41 * 41);
    const lamp: Lamp = { east: 20.5, north: 20.5, power: 2, white: false };
    shine(g, ground, top, kind, lamp, 8, 18, light);
    expect(light[20 * 41 + 20]).toBeCloseTo(2, 1);
    for (let i = 19; i > 5; i--) expect(light[20 * 41 + i]!).toBeLessThan(light[20 * 41 + i + 1]!);
    expect(light[20 * 41 + 28]).toBe(0);
    expect(light[20 * 41 + 33]).toBe(0);
    expect(light[20 * 41 + 1]).toBe(0);
    // Outside of the map nothing happens.
    shine(g, ground, top, kind, { ...lamp, east: -50 }, 8, 18, light);
  });
});

describe('ways through the streets', () => {
  it('are as long as they are, and go round what is dear', () => {
    const [wide, high] = [30, 20];
    const price = new Float32Array(wide * high).fill(1);
    const start = 10 * wide + 2;
    const free = waysFrom(start, price, wide, high, 4);
    expect(free[start]).toBe(0);
    expect(free[10 * wide + 12]).toBeCloseTo(40, 6);
    expect(free[2 * wide + 10]).toBeCloseTo(8 * 4 * Math.SQRT2, 6);
    // A wall with a gate at its lower end.
    for (let j = 0; j < high - 1; j++) price[j * wide + 8] = 1000;
    const round = waysFrom(start, price, wide, high, 4);
    expect(round[10 * wide + 12]!).toBeGreaterThan(free[10 * wide + 12]! + 20);
    expect(round[10 * wide + 12]!).toBeLessThan(200);
    expect(round.every(Number.isFinite)).toBe(true);
  });
});

describe('numbers in bytes', () => {
  it('come back as they were', () => {
    for (let v = 0; v < 256; v++) expect(shownAs(LIGHT_OF[v]!)).toBe(v);
    for (const m of [150, 900, 4500, 60_000]) expect(metresOf(deepOf(m, [150, 60_000]), [150, 60_000])).toBeCloseTo(m, 6);
    expect(deepOf(1, [150, 60_000])).toBe(0);
    expect(deepOf(1e9, [150, 60_000])).toBe(1);
  });

  it('are chances that stay with their window', () => {
    const list = Array.from({ length: 4000 }, (_, i) => chanceOf(i % 40, Math.floor(i / 40), 3));
    expect(list.reduce((a, b) => a + b, 0) / 4000).toBeCloseTo(0.5, 1);
    expect(Math.min(...list)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...list)).toBeLessThan(1);
    expect(chanceOf(5, 6, 7)).toBe(chanceOf(5, 6, 7));
    const [a, b] = [chances(9), chances(9)];
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe('the round earth', () => {
  it('is as round for the builder as for the level', () => {
    expect(seen(EYE_EAST + 30_000, EYE_NORTH, 0)[1] + VIEWER.high).toBeCloseTo(-(30_000 ** 2) / ROUND, 6);
  });
});
