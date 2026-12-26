import { describe, expect, it } from 'vitest';
import { cutSmall, halfRoom, openTo, shelved } from './craft-shape.ts';
import { Rays } from './light.ts';

describe('pictures in one picture', () => {
  it('do not lie over one another, and all of them fit', () => {
    const sizes = [[1024, 1024], [512, 512], [1024, 1024], [256, 256], [1024, 512], [512, 512], [16, 16], [1024, 1024]] as const;
    const at = shelved(sizes, 4096, 2048);
    at.forEach((a, i) => {
      expect(a.x + sizes[i]![0]).toBeLessThanOrEqual(4096);
      expect(a.y + sizes[i]![1]).toBeLessThanOrEqual(2048);
      at.forEach((b, j) => {
        if (i < j) expect(a.x + sizes[i]![0] <= b.x || b.x + sizes[j]![0] <= a.x || a.y + sizes[i]![1] <= b.y || b.y + sizes[j]![1] <= a.y).toBe(true);
      });
    });
    expect(() => shelved([[1024, 1024], [1024, 1024]], 1024, 1500)).toThrow(/no room/);
  });
});

describe('cutting large faces', () => {
  /** Two faces of a long plate that do not share their corners along the diagonal: the fourth number is the place along it. */
  const plate = { size: 4, corner: Float32Array.from([0, 0, 0, 0, 2, 0, 0, 2, 0, 0, 0.3, 0, 2, 0, 0, 2, 2, 0, 0.3, 2, 0, 0, 0.3, 0]), index: Uint32Array.from([0, 1, 2, 3, 4, 5]) };
  const cut = cutSmall(plate, 0.25);
  const p = (i: number): number[] => Array.from(cut.corner.subarray(i * 4, i * 4 + 4));

  it('leaves no side that is too long, and the same area', () => {
    let area = 0;
    for (let t = 0; t < cut.index.length; t += 3) {
      const [a, b, c] = [p(cut.index[t]!), p(cut.index[t + 1]!), p(cut.index[t + 2]!)] as [number[], number[], number[]];
      for (const [u, v] of [[a, b], [b, c], [c, a]] as const) expect(Math.hypot(u[0]! - v[0]!, u[2]! - v[2]!)).toBeLessThanOrEqual(0.25);
      const two = (b[0]! - a[0]!) * (c[2]! - a[2]!) - (c[0]! - a[0]!) * (b[2]! - a[2]!);
      expect(two).toBeGreaterThan(0);
      area += two / 2;
    }
    expect(area).toBeCloseTo(0.6, 5);
  });
  it('carries on what a corner has besides its place', () => {
    for (let i = 0; i < cut.corner.length / 4; i++) expect(p(i)[3]).toBeCloseTo(p(i)[0]!, 6);
  });
  it('opens no crack where two faces do not share corners', () => {
    // Every corner on the diagonal is there for both faces.
    const on = new Map<string, number>();
    for (let i = 0; i < cut.corner.length / 4; i++) {
      const [x, , z] = p(i) as [number, number, number];
      if (Math.abs(x * 0.15 + z - 0.3) < 1e-5) on.set(x.toFixed(4), (on.get(x.toFixed(4)) ?? 0) + 1);
    }
    expect(on.size).toBeGreaterThan(8);
    for (const many of on.values()) expect(many).toBe(2);
  });
  it('leaves small faces alone', () => {
    expect(cutSmall(plate, 5).index).toEqual(plate.index);
  });
});

describe('what a corner sees', () => {
  const directions = halfRoom(400);
  /** A square of four units, one unit over the ground. */
  const roof = new Rays({ position: Float32Array.from([-2, 1, -2, 2, 1, -2, 2, 1, 2, -2, 1, 2]), index: Uint32Array.from([0, 1, 2, 0, 2, 3]) });
  const out = new Float64Array(2);

  it('is all sky on a deck, half sky and half ground on a wall, all ground below', () => {
    openTo(roof, [0, 1.01, 0], [0, 1, 0], directions, () => 1, out);
    expect([...out]).toEqual([1, 0]);
    openTo(roof, [9, 0.5, 0], [1, 0, 0], directions, () => 1, out);
    expect(out[0]).toBeCloseTo(0.5, 1);
    expect(out[1]).toBeCloseTo(0.5, 1);
    openTo(roof, [0, 0.99, 0], [0, -1, 0], directions, () => 1, out);
    expect([...out]).toEqual([0, 1]);
  });
  it('is little under a roof', () => {
    openTo(roof, [0, 0.01, 0], [0, 1, 0], directions, () => 1, out);
    // What passes beside a square roof of two units to each side, one unit up: by hand, one minus four times its share of the half room.
    const side = (2 / Math.sqrt(5)) * Math.atan(2 / Math.sqrt(5));
    expect(out[0]).toBeCloseTo(1 - (4 / Math.PI) * side, 1);
  });
  it('asks how bright the ground is where it is met', () => {
    openTo(roof, [9, 0.5, 0], [1, 0, 0], directions, (x) => (x > 9.5 ? 1 : 0), out);
    expect(out[1]).toBeLessThan(0.45);
    expect(out[1]).toBeGreaterThan(0.2);
  });
});
