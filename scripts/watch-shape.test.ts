import { describe, expect, it } from 'vitest';
import { mended, adrift, bareGround, bled, carved, chance, eased, evenly, furrows, joinedFrom, lengthOf, middleOf, noise, plainStone, solid, sown, type Spot } from './watch-shape.ts';

const FINE = { size: 230, sizes: 6, deep: 0.075, seed: 7 };

describe('the fine shape of the land', () => {
  it('is the same every time, and between its bounds', () => {
    for (let k = 0; k < 400; k++) {
      const c = chance(k, 3 * k - 7, 5);
      expect(c).toBe(chance(k, 3 * k - 7, 5));
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThan(1);
      expect(Math.abs(noise(k * 0.37, k * 0.11, 9))).toBeLessThan(1.2);
    }
    const mean = Array.from({ length: 4000 }, (_, k) => chance(k % 63, Math.floor(k / 63), 1)).reduce((a, b) => a + b, 0) / 4000;
    expect(mean).toBeCloseTo(0.5, 1);
  });

  it('has furrows that run down the slope, and says itself how it rises', () => {
    // Down towards the east: along x almost nothing changes, along y it goes up and down.
    let [along, across] = [0, 0];
    for (let k = 0; k < 300; k++) {
      const [x, y] = [chance(k, 1, 1) * 40, chance(k, 2, 1) * 40];
      const [, dx, dy] = furrows(x, y, 1, 0, 4);
      along += Math.abs(dx);
      across += Math.abs(dy);
    }
    expect(across).toBeGreaterThan(along * 6);
  });

  it('leaves level ground level, and cuts a steep slope', () => {
    let [flat, steep] = [0, 0];
    for (let k = 0; k < 300; k++) {
      const [x, y] = [chance(k, 1, 2) * 3000, chance(k, 2, 2) * 3000];
      flat = Math.max(flat, Math.abs(carved(x, y, [0.02, 0.01], FINE)));
      steep = Math.max(steep, Math.abs(carved(x, y, [0.7, 0.3], FINE)));
    }
    expect(flat).toBe(0);
    expect(steep).toBeGreaterThan(5);
    expect(steep).toBeLessThan(40);
    // What is too small to be seen from so far away is left out.
    expect(carved(100, 200, [0.7, 0.3], FINE, 1000)).toBe(0);
  });
});

describe('the line of the Wall', () => {
  it('has a point every so many metres and keeps its ends', () => {
    const line = evenly([[0, 0], [30, 0], [30, 41]], 4);
    expect(line[0]).toEqual([0, 0]);
    expect(line.at(-1)).toEqual([30, 41]);
    for (let k = 1; k < line.length - 1; k++) expect(Math.hypot(line[k]![0] - line[k - 1]![0], line[k]![1] - line[k - 1]![1])).toBeLessThanOrEqual(4 + 1e-9);
    expect(eased(line, 5)[0]).toEqual([0, 0]);
    expect(lengthOf(eased(line, 5))).toBeLessThan(lengthOf(line));
  });

  it('is the middle of the long thin shape that a map draws', () => {
    // Five metres wide, a hundred long, with a bend.
    const middle: Spot[] = [[0, 0], [50, 0], [90, 30]];
    const ring: Spot[] = [[0, 2.5], [49.2, 2.5], [88.5, 32], [91.5, 28], [50.8, -2.5], [0, -2.5], [0, 2.5]];
    const found = middleOf(ring);
    const ends = [found[0]!, found.at(-1)!].sort((a, b) => a[0] - b[0]);
    expect(Math.hypot(ends[0]![0], ends[0]![1])).toBeLessThan(3);
    expect(Math.hypot(ends[1]![0] - 90, ends[1]![1] - 30)).toBeLessThan(3);
    expect(lengthOf(found)).toBeCloseTo(lengthOf(middle), -1);
  });

  it('goes on over what has fallen down, but not over a valley', () => {
    const pieces: Spot[][] = [[[60, 0], [40, 0]], [[0, 0], [30, 0]], [[400, 0], [500, 0]]];
    // The second piece is drawn the other way round.
    expect(joinedFrom([-5, 0], pieces, 20)).toEqual([[-5, 0], [0, 0], [30, 0], [40, 0], [60, 0]]);
    expect(joinedFrom([-5, 0], pieces, 20, (from, to) => to[0] < from[0] + 32)).not.toContainEqual([60, 0]);
  });
});

describe('what grows', () => {
  it('stands as thickly as it should, never two in one place', () => {
    const all = [...sown(0, 0, 400, 400, 8, 3, (x) => (x < 200 ? 0.8 : 0.1))];
    const west = all.filter(([x]) => x < 200).length;
    expect(west / (50 * 25)).toBeCloseTo(0.8, 1);
    expect((all.length - west) / (50 * 25)).toBeCloseTo(0.1, 1);
    expect(new Set(all.map(([x, y]) => `${Math.floor(x / 8)}/${Math.floor(y / 8)}`)).size).toBe(all.length);
  });

  it('is taken off the ground it stands on', () => {
    // A slope with bushes a metre high on a quarter of it, seen from above, and a hole where a tower stands.
    const [wide, high] = [48, 40];
    const slope = (k: number): number => 100 + (k % wide) * 0.2;
    const h = Float32Array.from({ length: wide * high }, (_, k) => {
      const [i, j] = [k % wide, Math.floor(k / wide)];
      if (Math.hypot(i - 30, j - 20) < 5) return NaN;
      return slope(k) + (chance(Math.floor(i / 2), Math.floor(j / 2), 8) < 0.25 ? 1 : 0);
    });
    const ground = bareGround(h, wide, high, 2.2);
    const off: number[] = [];
    for (let k = 0; k < ground.length; k++) {
      expect(Number.isFinite(ground[k]!)).toBe(true);
      const [i, j] = [k % wide, Math.floor(k / wide)];
      if (i > 5 && i < wide - 5 && j > 5 && j < high - 5) off.push(Math.abs(ground[k]! - slope(k)));
    }
    off.sort((a, b) => a - b);
    // It is a smooth surface, a little off where bushes stand close together: nine of ten points are nearer to the ground than to a bush.
    expect(off[Math.floor(off.length * 0.9)]!).toBeLessThan(0.5);
    expect(off[Math.floor(off.length * 0.5)]!).toBeLessThan(0.2);
    expect(off.at(-1)!).toBeLessThan(1);
  });
});

describe('the pictures', () => {
  it('fills up a crack from both sides of it, and touches nothing else', () => {
    const [w, h] = [60, 40];
    // A wall that grows brighter to the right, two numbers a point, with a black crack that turns a corner.
    const wall = (k: number, c: number): number => (k % w) / w + c;
    const picture = Float32Array.from({ length: w * h * 2 }, (_, i) => wall(Math.floor(i / 2), i % 2));
    for (let y = 8; y < 20; y++) picture.fill(0, (y * w + 30) * 2, (y * w + 32) * 2);
    for (let x = 30; x < 45; x++) picture.fill(0, (20 * w + x) * 2, (20 * w + x) * 2 + 2);
    mended(picture, 2, w, h, { along: [[30.5, 8], [30.5, 20], [45, 20]], wide: 2 });
    for (let k = 0; k < w * h; k++) for (const c of [0, 1]) expect(Math.abs(picture[k * 2 + c]! - wall(k, c)), `${k % w}, ${Math.floor(k / w)}`).toBeLessThan(0.06);
    expect(picture[(5 * w + 5) * 2]).toBe(Math.fround(wall(5 * w + 5, 0)));
  });

  it('mends at the edge of a picture as well', () => {
    const picture = new Float32Array(20 * 10).fill(0.5);
    picture[0] = picture[20 * 10 - 1] = 9;
    mended(picture, 1, 20, 10, { along: [[0, 0], [1, 0]], wide: 1 });
    mended(picture, 1, 20, 10, { along: [[19, 9], [18, 9]], wide: 1 });
    expect(Math.max(...picture)).toBe(0.5);
  });

  it('take the colour beside them where nothing was drawn, no further than asked', () => {
    // One known point in the middle of nine by nine, two numbers a point.
    const from = new Float32Array(9 * 9 * 2);
    const middle = 4 * 9 + 4;
    from[middle * 2] = 3;
    from[middle * 2 + 1] = 5;
    const out = bled(from, 2, 9, 9, (k) => k === middle, 2);
    for (let k = 0; k < 81; k++) {
      const away = Math.abs((k % 9) - 4) + Math.abs(Math.floor(k / 9) - 4);
      expect([out[k * 2], out[k * 2 + 1]]).toEqual(away <= 2 ? [3, 5] : [0, 0]);
    }
    expect(from[(middle + 1) * 2]).toBe(0);
  });

  it('take the violet cast out of pale stone, and leave its brightness, leaves and plain grey alone', () => {
    const light = ([r, g, b]: readonly [number, number, number]): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // The foot of the tower as the drone's photographs show it.
    const pink = [0.617, 0.423, 0.391] as const;
    const stone = plainStone(...pink);
    expect(light(stone)).toBeCloseTo(light(pink), 6);
    expect((stone[0] + stone[2]) / 2 - stone[1]).toBeLessThan(0.02);
    expect(stone[0]).toBeGreaterThan(stone[1]);
    expect(stone[1]).toBeGreaterThan(stone[2]);
    // Bricks and grass that lack no green, a grey, and a leaf in October.
    const others: readonly (readonly [number, number, number])[] = [[0.4, 0.34, 0.24], [0.2, 0.2, 0.2], [0.62, 0.12, 0.04]];
    for (const other of others) for (const [k, v] of plainStone(...other).entries()) expect(v).toBeCloseTo(other[k]!, 6);
    expect(plainStone(0, 0, 0)).toEqual([0, 0, 0]);
  });

  it('take a crown full of holes for one thing, and leave a wide gap open', () => {
    // Two trees of leaves, two points of leaf and two of sky, before mountains; fourteen points between them.
    const [wide, high] = [60, 24];
    const [leaf, hill] = [1 / 30, 1 / 5000];
    const crown = (x: number, y: number): boolean => y >= 4 && y < 18 && ((x >= 8 && x < 18) || (x >= 32 && x < 46));
    const near = Float32Array.from({ length: wide * high }, (_, k) => {
      const [x, y] = [k % wide, Math.floor(k / wide)];
      return crown(x, y) && (x % 4 < 2 || y % 4 < 2) ? leaf : hill;
    });
    const out = solid(near, wide, high, 4, 1);
    for (let y = 0; y < high; y++)
      for (let x = 0; x < wide; x++) {
        const beside = [-2, 0, 2].some((a) => [-2, 0, 2].some((b) => crown(x + a, y + b)));
        if (crown(x, y)) expect(out[y * wide + x]).toBeCloseTo(leaf, 6);
        else if (!beside) expect(out[y * wide + x]).toBeCloseTo(hill, 6);
      }
    // The leaves' own picture is as it was.
    expect(near[6 * wide + 10]).toBeCloseTo(hill, 6);
  });
});

describe('what hangs in the air', () => {
  it('finds the small pieces that touch nothing else, and leaves the land and large pieces alone', () => {
    const wide = 12;
    const rows = [
      '............',
      '.#......###.',
      '..#.....###.',
      '............',
      '#######.....',
      '############',
    ];
    // Where it is empty there is a breath of something: it ties nothing together, and goes with the piece beside it.
    const cover = Float32Array.from(rows.join(''), (c) => (c === '#' ? 1 : 0.1));
    const at = (x: number, y: number): number => y * wide + x;
    const solidIn = (points: readonly number[]): number[] => points.filter((k) => cover[k]! > 0.5).sort((a, b) => a - b);
    // Two points that touch at a corner are one piece.
    const small = adrift(cover, wide, rows.length, 2);
    expect(solidIn(small)).toEqual([at(1, 1), at(2, 2)]);
    expect(small).toContain(at(0, 0));
    expect(small).not.toContain(at(6, 0));
    expect(solidIn(adrift(cover, wide, rows.length, 6))).toHaveLength(8);
    expect(adrift(cover, wide, rows.length, 1)).toEqual([]);
  });
});
