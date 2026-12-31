import { describe, expect, it } from 'vitest';
import { PAPERS, paperIn, tops } from './crater-shape.ts';

describe('trees out of a map of their heights', () => {
  it('finds every top once, also where two are equally tall', () => {
    const side = 40;
    const map = new Float32Array(side * side);
    const tree = (x: number, y: number, tall: number): void => {
      for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) map[j * side + i] = Math.max(map[j * side + i]!, tall - 3 * Math.hypot(i - x, j - y));
    };
    tree(8, 9, 20);
    tree(25, 12, 9);
    tree(26, 30, 15);
    tree(27, 30, 15);
    expect([...tops(map, side)].map(([i, j]) => `${i}/${j}`).sort()).toEqual(['25/12', '26/30', '8/9']);
  });

  it('leaves out what is lower than a tree', () => {
    expect([...tops(new Float32Array(100).fill(1.5), 10)]).toEqual([]);
  });
});

describe('the paper of the cranes', () => {
  const [blue, grey] = [[52, 110, 196], [158, 164, 168]];
  const as = (point: readonly number[], paper: number): number[] => [...paperIn(Uint8Array.from(point), PAPERS[paper]!)];

  it('gives the blue squares another colour and leaves the light ones light', () => {
    const [r, g, b] = as(blue, 1) as [number, number, number];
    expect(r).toBeGreaterThan(2 * Math.max(g, b));
    const [r2, , b2] = as(blue, 2) as [number, number, number];
    expect(b2).toBeGreaterThan(1.5 * r2);
    for (let k = 0; k < PAPERS.length; k++) expect(Math.min(...as(grey, k))).toBeGreaterThan(150);
  });

  it('keeps the shade of the folds', () => {
    for (let k = 0; k < PAPERS.length; k++) {
      const [light, dark] = [as(grey, k), as(grey.map((v) => v * 0.5), k)];
      expect(dark[1]!).toBeLessThan(light[1]! * 0.75);
    }
  });
});
