import { describe, expect, it } from 'vitest';
import type { Soup } from './cherry-shape.ts';
import { covered, cutAt, faces, filled, heap, newPlaces, repainted, roomsFor, seenBy, used, type Painting } from './city-shape.ts';
import { FAR, landOf, settled } from './city-trees.ts';

/** A wall of two faces from (x0, y0) to (x1, y1) at one depth, with its own patch of the picture. */
const wall = (x0: number, y0: number, x1: number, y1: number, z: number, uv: readonly [number, number, number, number] = [0, 0, 1, 1], picture = 0): Soup => ({
  position: Float32Array.of(x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z),
  normal: Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1),
  uv: Float32Array.of(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]),
  index: Uint32Array.of(0, 1, 2, 0, 2, 3),
  picture: Uint8Array.of(picture, picture),
});
const area = (soup: Soup): number => {
  let sum = 0;
  const p = soup.position;
  for (let t = 0; t < soup.index.length; t += 3) {
    const [a, b, c] = [soup.index[t]! * 3, soup.index[t + 1]! * 3, soup.index[t + 2]! * 3];
    const [u, v] = [[0, 1, 2].map((k) => p[b + k]! - p[a + k]!), [0, 1, 2].map((k) => p[c + k]! - p[a + k]!)] as const;
    sum += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
  }
  return sum;
};

describe('a town cut into parts', () => {
  it('is cut along a line, and both parts together are what it was', () => {
    const all = wall(0, 0, 4, 2, 0);
    const [left, right] = [cutAt(all, 0, 1, -1), cutAt(all, 0, 1, 1)];
    expect(area(left)).toBeCloseTo(2, 6);
    expect(area(right)).toBeCloseTo(6, 6);
    for (let i = 0; i < left.position.length; i += 3) {
      expect(left.position[i]!).toBeLessThanOrEqual(1 + 1e-6);
      // The picture runs on over the cut.
      expect(left.uv[(i / 3) * 2]!).toBeCloseTo(left.position[i]! / 4, 6);
    }
    for (let i = 0; i < right.position.length; i += 3) expect(right.position[i]!).toBeGreaterThanOrEqual(1 - 1e-6);
    // Along an edge that is there already nothing is cut, and nothing is left over.
    expect(area(cutAt(all, 0, 0, 1))).toBeCloseTo(8, 6);
    expect(cutAt(all, 0, 0, -1).index).toHaveLength(0);
  });

  it('keeps only the corners it needs', () => {
    const two = heap([wall(0, 0, 1, 1, 0), wall(5, 0, 6, 1, 0)]);
    expect([...two.from]).toEqual([0, 0, 1, 1]);
    const one = faces(two.soup, (x) => x > 3);
    expect(one.index).toHaveLength(6);
    expect(one.position).toHaveLength(12);
    expect(Math.min(...one.position.filter((_, i) => i % 3 === 0))).toBe(5);
    expect(used(two.soup).position).toHaveLength(24);
  });

  it('loses what nobody can see from the river', () => {
    // A small wall straight behind a large one, one beside it, and one behind the viewer.
    const { soup } = heap([wall(-2, -2, 2, 2, -10), wall(-1, -1, 1, 1, -20), wall(8, -1, 10, 1, -20), wall(-1, -1, 1, 1, 5)]);
    const look = { side: 1, low: -0.6, high: 0.6, wide: 400, tall: 240 };
    expect([...seenBy(soup.position, soup.index, [[0, 0, 0]], look)]).toEqual([1, 1, 0, 0, 1, 1, 0, 0]);
    // A second eye further to the side sees round the edge.
    expect([...seenBy(soup.position, soup.index, [[0, 0, 0], [6, 0, 0]], look)].slice(2, 4)).toEqual([1, 1]);
  });
});

describe('the picture of the town', () => {
  /** A picture of four flat colours, one to each quarter. */
  const four = (size: number): Painting => {
    const rgb = new Uint8Array(size * size * 3);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) rgb.set([[200, 0, 0], [0, 200, 0], [0, 0, 200], [200, 200, 0]][(y * 2 >= size ? 2 : 0) + (x * 2 >= size ? 1 : 0)]!, (y * size + x) * 3);
    return { size, rgb, own: new Uint8Array(size * size).fill(1) };
  };

  it('is packed anew: every patch has its room, none lies on another, far ones are smaller', () => {
    const { soup } = heap([wall(0, 0, 2, 2, -10, [0.05, 0.05, 0.45, 0.45]), wall(4, 0, 6, 2, -10, [0.55, 0.05, 0.95, 0.45]), wall(0, 0, 2, 2, -80, [0.05, 0.55, 0.45, 0.95])]);
    const painting = four(64);
    const packed = roomsFor(soup, [64], 64, 2, (_x, _y, z) => (z < -50 ? 4 : 100));
    expect(packed.rooms).toHaveLength(3);
    const taken = new Uint8Array(64 * packed.high);
    for (const r of packed.rooms) {
      expect(r.toX + r.wide).toBeLessThanOrEqual(64);
      for (let v = 0; v < r.high; v++) for (let u = 0; u < r.wide; u++) taken[(r.toY + v) * 64 + r.toX + u]! += 1;
    }
    expect(Math.max(...taken)).toBe(1);
    const scales = packed.rooms.map((r) => r.scale);
    expect(Math.max(...scales)).toBe(1);
    expect(Math.min(...scales)).toBeLessThan(0.4);
    // The corners of a patch lie in its own room, with the gap round them.
    const places = newPlaces(soup, [64], packed);
    for (let i = 0; i < places.length / 2; i++) {
      const r = packed.rooms[packed.of[i]!]!;
      expect(places[i * 2]!).toBeGreaterThanOrEqual(r.toX + 1.99);
      expect(places[i * 2]!).toBeLessThanOrEqual(r.toX + r.wide - 1.99);
    }
    // And they show what they showed before, up to the edge of their room and beyond.
    const { rgb } = repainted(soup, [painting], packed, 64, packed.high);
    const colour = (i: number): number[] => {
      const r = packed.rooms[packed.of[i * 4]!]!;
      const seen = new Set<string>();
      for (let v = 0; v < r.high; v++) for (let u = 0; u < r.wide; u++) seen.add([...rgb.subarray(((r.toY + v) * 64 + r.toX + u) * 3, ((r.toY + v) * 64 + r.toX + u) * 3 + 3)].join());
      expect(seen.size).toBe(1);
      return [...seen][0]!.split(',').map(Number);
    };
    expect([colour(0), colour(1), colour(2)]).toEqual([[200, 0, 0], [0, 200, 0], [0, 0, 200]]);
  });

  it('is filled out from the nearest painted point', () => {
    const data = Float32Array.from({ length: 25 }, () => 0);
    const own = new Uint8Array(25);
    data[6] = 3;
    data[18] = 9;
    own[6] = own[18] = 1;
    filled(data, 1, own, 5, [{ picture: 0, x: 0, y: 0, wide: 5, high: 5, scale: 1, toX: 0, toY: 0 }], () => expect.unreachable());
    expect([data[0], data[5], data[11], data[24], data[19]]).toEqual([3, 3, 3, 9, 9]);
    const none = Float32Array.of(0, 0);
    filled(none, 1, new Uint8Array(2), 2, [{ picture: 0, x: 0, y: 0, wide: 2, high: 1, scale: 1, toX: 0, toY: 0 }], (_, out) => (none[out] = 5));
    expect([...none]).toEqual([5, 5]);
  });

  it('covers the points whose middles its faces hold', () => {
    const cover = covered(Float32Array.of(1, 1, 5, 1, 5, 4, 1, 4), Uint32Array.of(0, 1, 2, 0, 2, 3), 6, 6);
    const rows = Array.from({ length: 6 }, (_, y) => [...cover.subarray(y * 6, y * 6 + 6)].join(''));
    expect(rows).toEqual(['000000', '011110', '011110', '011110', '000000', '000000']);
  });
});

describe('the far shore', () => {
  const shore = (degrees: number): number => 400 + degrees;
  /** Level by the water, a hill of forty metres behind it. */
  const height = (x: number, ahead: number): number => 6 + 40 * Math.max(0, Math.min(1, (Math.hypot(x, ahead) - 700) / 500));
  const o = { side: 40, columns: 41, rows: 20, reach: 2000, shore };

  it('begins at the water, runs back to the hill, and lies face up', () => {
    const land = landOf(height, o);
    expect(land.position).toHaveLength(41 * 20 * 3);
    expect(Math.min(...land.normal.filter((_, i) => i % 3 === 1))).toBeGreaterThan(0.9);
    const p = land.position;
    for (let t = 0; t < land.index.length; t += 3) {
      const [a, b, c] = [land.index[t]! * 3, land.index[t + 1]! * 3, land.index[t + 2]! * 3];
      // Seen from above every face goes round the same way.
      expect((p[b + 2]! - p[a + 2]!) * (p[c]! - p[a]!) - (p[b]! - p[a]!) * (p[c + 2]! - p[a + 2]!)).toBeGreaterThan(0);
    }
    for (let i = 0; i < 41; i++) expect(Math.hypot(p[i * 3]!, p[i * 3 + 2]!)).toBeCloseTo(shore(-40 + i * 2), 2);
  });

  it('is settled by the water and wooded on the hill, and nothing stands that nobody sees', () => {
    const land = (x: number, z: number): number => height(x, -z);
    const all = settled(land, { side: 40, reach: 1600, shore, tall: (kind) => [9, 9, 9, 9, 9, 9, 9, 9, 12, 14, 11][kind]!, eye: 4, seed: 5 });
    expect(all.length).toBeGreaterThan(300);
    const built = (kind: number): boolean => ['houses', 'temple', 'round'].includes(FAR[kind]!.name);
    const [low, high] = [all.filter((s) => s.at[1] < 12), all.filter((s) => s.at[1] > 30)];
    expect(low.filter((s) => built(s.kind)).length / low.length).toBeGreaterThan(0.3);
    expect(high.filter((s) => built(s.kind)).length / high.length).toBeLessThan(0.05);
    for (const s of all) {
      expect(Math.hypot(s.at[0], s.at[2])).toBeGreaterThan(355);
      expect(s.tall).toBeGreaterThan(4);
      expect(s.at.every(Number.isFinite)).toBe(true);
    }
    // The same seed settles the same shore.
    expect(settled(land, { side: 40, reach: 1600, shore, tall: () => 10, eye: 4, seed: 5 })).toEqual(settled(land, { side: 40, reach: 1600, shore, tall: () => 10, eye: 4, seed: 5 }));
  });
});
