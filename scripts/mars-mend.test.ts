import { describe, expect, it } from 'vitest';
import { brokenCrest, chance, garish, lumps, mended, ripples, thereAndBack, wider, type Painted } from './mars-mend.ts';

const [W, H] = [60, 40];
/** Layers of rock: every row has a colour of its own, and every point its column in the second one. */
const layered = (): Painted => ({
  wide: W,
  high: H,
  light: Float32Array.from({ length: W * H * 3 }, (_, i) => (i % 3 === 0 ? Math.floor(i / 3 / W) : i % 3 === 1 ? Math.floor(i / 3) % W : 1)),
  normal: Float32Array.from({ length: W * H * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0)),
  far: new Float32Array(W * H).fill(10),
});
const box = (x0: number, x1: number, y0: number, y1: number): Uint8Array => Uint8Array.from({ length: W * H }, (_, k) => (k % W >= x0 && k % W < x1 && k / W >= y0 && Math.floor(k / W) < y1 ? 1 : 0));

describe('chance', () => {
  it('is always the same, stays in its bounds and is even', () => {
    expect(chance(3, 9, 2)).toBe(chance(3, 9, 2));
    expect(chance(3, 9, 2)).not.toBe(chance(9, 3, 2));
    const all = Array.from({ length: 4000 }, (_, i) => chance(i % 63, Math.floor(i / 63) - 30, 5));
    expect(Math.min(...all)).toBeGreaterThanOrEqual(-1);
    expect(Math.max(...all)).toBeLessThanOrEqual(1);
    expect(Math.abs(all.reduce((s, v) => s + v, 0) / all.length)).toBeLessThan(0.04);
  });
  it('makes soft lumps without a step', () => {
    for (let x = -3; x < 3; x += 0.01) expect(Math.abs(lumps(x + 0.01, 0.4) - lumps(x, 0.4))).toBeLessThan(0.04);
  });
});

describe('mending a blind place', () => {
  it('goes on with the layers of the rock beside it', () => {
    const p = layered();
    const blind = box(30, 38, 10, 30);
    for (let k = 0; k < W * H; k++) if (blind[k]) p.light.set([999, 999, 999], k * 3);
    mended(p, blind);
    for (let y = 14; y < 26; y++) for (let x = 30; x < 38; x++) expect(Math.abs(p.light[(y * W + x) * 3]! - y)).toBeLessThan(1.2);
    // Beside the edge it is the neighbour, mirrored.
    expect(p.light[(20 * W + 30) * 3 + 1]).toBeCloseTo(29, 0);
    expect(p.light[(20 * W + 37) * 3 + 1]).toBeCloseTo(38, 0);
  });
  it('leaves what was seen as it is', () => {
    const p = layered();
    const before = p.light.slice();
    const blind = box(5, 9, 3, 9);
    mended(p, blind);
    for (let k = 0; k < W * H; k++) if (!blind[k]) expect(p.light[k * 3 + 1]).toBe(before[k * 3 + 1]);
  });
  it('takes nothing from what lies far behind', () => {
    const p = layered();
    // To the right of the blind place, and above and below it, there is only the distance.
    for (let k = 0; k < W * H; k++) if (k % W >= 24 || k / W < 12 || Math.floor(k / W) >= 20) [p.far[k], p.light[k * 3 + 2]] = [Infinity, 50];
    mended(p, box(18, 24, 12, 20));
    for (let y = 12; y < 20; y++) for (let x = 18; x < 24; x++) expect(p.light[(y * W + x) * 3 + 2]).toBeCloseTo(1, 5);
  });
  it('walks to and fro where there is little beside it', () => {
    expect(Array.from({ length: 8 }, (_, d) => thereAndBack(d, 3))).toEqual([0, 1, 2, 2, 1, 0, 0, 1]);
    expect(thereAndBack(9, 1)).toBe(0);
  });
  it('counts bright yellow and orange specks as blind, but no rock: neither pale in the light nor brown in its shadow', () => {
    for (const [r, g, b] of [[200, 190, 80], [196, 112, 60], [230, 150, 90]] as const) expect(garish(r, g, b)).toBe(true);
    for (const [r, g, b] of [[190, 165, 145], [92, 62, 34], [48, 30, 14], [150, 122, 100]] as const) expect(garish(r, g, b)).toBe(false);
  });

  it('is asked for a little more than is blind', () => {
    const more = wider(box(20, 22, 20, 21), W, H, 2);
    expect(more.reduce((s, v) => s + v, 0)).toBe(6 * 5);
    expect(more[18 * W + 18]).toBe(1);
    expect(more[17 * W + 20]).toBe(0);
  });
});

describe('a crest with sky in its picture', () => {
  it('is broken into steps between its top and the rock, and what stays is blind', () => {
    const far = new Float32Array(W * H).fill(Infinity);
    const sky = new Uint8Array(W * H);
    for (let k = 0; k < W * H; k++) if (k / W >= 8) far[k] = 12;
    for (let k = 0; k < W * H; k++) if (k / W >= 8 && Math.floor(k / W) < 20) sky[k] = 1;
    const blind = new Uint8Array(W * H);
    brokenCrest(far, W, H, sky, blind);
    const tops = Array.from({ length: W }, (_, i) => Array.from({ length: H }, (_, j) => far[j * W + i]!).findIndex((v) => v < Infinity));
    expect(Math.min(...tops)).toBeGreaterThanOrEqual(8);
    expect(Math.max(...tops)).toBeLessThanOrEqual(20);
    expect(new Set(tops).size).toBeGreaterThan(2);
    tops.forEach((top, i) => {
      for (let j = top; j < H; j++) expect(blind[j * W + i]).toBe(j < 20 ? 1 : 0);
    });
  });
});

it('lays ripples that run on, with smooth sand between them', () => {
  const all = Array.from({ length: 6000 }, (_, i) => ripples((i % 80) * 0.31, Math.floor(i / 80) * -0.47));
  expect(Math.min(...all)).toBeGreaterThanOrEqual(0);
  expect(Math.max(...all)).toBeGreaterThan(0.9);
  expect(all.filter((v) => v < 0.02).length).toBeGreaterThan(600);
  // The steep side is the shorter one, but it is no step.
  for (let d = 0; d < 6; d += 0.005) expect(Math.abs(ripples(d + 0.005, -9) - ripples(d, -9))).toBeLessThan(0.16);
});
