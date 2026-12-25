import { describe, expect, it } from 'vitest';
import { bleed, bodyOutline, moldFish, seenFrom, type Skin } from './fish-model.ts';

/**
 * A fish of the simplest kind: an egg of a body from the snout to 0.8 of its length, a tail fin
 * behind it and a fin on its back, both of hardly any thickness. The upper half of its picture is
 * dark, the lower light.
 */
const LONG = 0.4;
const HIGH = 0.12;
const WIDE = 0.06;
function fish(): Skin {
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const [n, m] = [48, 32];
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= m; j++) {
      const [a, b] = [(i / n) * Math.PI, (j / m) * Math.PI * 2];
      positions.push(Math.sin(a) * Math.cos(b) * WIDE, Math.sin(a) * Math.sin(b) * HIGH, -0.1 - Math.cos(a) * LONG);
      uvs.push(0.5, Math.sin(b) > 0 ? 0.25 : 0.75);
      if (i < n && j < m) index.push(i * (m + 1) + j, i * (m + 1) + j + 1, (i + 1) * (m + 1) + j, (i + 1) * (m + 1) + j, i * (m + 1) + j + 1, (i + 1) * (m + 1) + j + 1);
    }
  const fin = (corners: [number, number][]): void => {
    for (const x of [-0.002, 0.002]) {
      const from = positions.length / 3;
      for (const [y, z] of corners) {
        positions.push(x, y, z);
        uvs.push(0.5, 0.25);
      }
      index.push(from, from + 1, from + 2);
    }
  };
  fin([[0, 0.25], [0.1, 0.5], [-0.1, 0.5]]);
  fin([[0.08, -0.15], [0.2, 0], [0.08, 0.05]]);
  const data = new Uint8Array(2 * 2 * 3).map((_, i) => (i < 6 ? 40 : 200));
  return { positions, uvs, index, picture: { width: 2, height: 2, channels: 3, data } };
}

const W = 300;
const H = 0.22;
const right = seenFrom([fish()], 1, W, -H, H);
const left = seenFrom([fish()], -1, W, -H, H);
const at = (z: number, y: number): number => Math.round((H - y) * W) * W + Math.round((z + 0.5) * W);

describe('a fish seen from its sides', () => {
  it('shows its outline, its colours and how thick it is', () => {
    expect(right.depth[at(-0.1, 0)]).toBeCloseTo(WIDE, 2);
    expect(left.depth[at(-0.1, 0)]).toBeCloseTo(WIDE, 2);
    expect(right.depth[at(0.42, 0)]).toBeCloseTo(0.002, 3);
    expect(Number.isNaN(right.depth[at(-0.4, 0.15)]!)).toBe(true);
    expect([right.color[at(-0.1, 0.05) * 4], right.color[at(-0.1, -0.05) * 4]]).toEqual([40, 200]);
    expect(right.color[at(-0.4, 0.15) * 4 + 3]).toBe(0);
  });

  it('has a body where it is thicker than a fin', () => {
    const line = bodyOutline(right, left);
    expect(line.end / W).toBeGreaterThan(0.72);
    expect(line.end / W).toBeLessThan(0.82);
    // The fin on its back does not count as back.
    const mid = Math.round(0.4 * W);
    expect(line.top[mid]! / W).toBeCloseTo(H - HIGH, 1);
    expect(line.bottom[mid]! / W).toBeCloseTo(H + HIGH, 1);
    expect(Number.isNaN(line.top[W - 2]!)).toBe(true);
  });

  it('is moulded into rings and one sheet of fins, closed at both ends and facing outward', () => {
    const line = bodyOutline(right, left);
    const m = moldFish(right, left, line, 9, 3, H);
    const n = m.positions.length / 3;
    expect(m.index.length / 3).toBeLessThan(140);
    let widest = 0;
    for (let i = 0; i < n; i++) {
      const [x, , z] = [m.positions[i * 3]!, m.positions[i * 3 + 1]!, m.positions[i * 3 + 2]!];
      const [along, part, height] = [m.fish[i * 3]!, m.fish[i * 3 + 1]!, m.fish[i * 3 + 2]!];
      expect(along).toBeCloseTo(z + 0.5, 5);
      expect([0, 1]).toContain(part);
      expect(Math.abs(height)).toBeLessThanOrEqual(1);
      expect(Math.hypot(m.normals[i * 3]!, m.normals[i * 3 + 1]!, m.normals[i * 3 + 2]!)).toBeCloseTo(1, 4);
      if (part === 0) {
        widest = Math.max(widest, Math.abs(x));
        // The flank looks to its own side.
        if (Math.abs(x) > WIDE * 0.6) expect(Math.sign(m.normals[i * 3]!)).toBe(Math.sign(x));
        if (along < 0.01 || along > line.end / W - 0.01) expect(Math.abs(x)).toBeLessThan(0.01);
      } else expect(Math.abs(x)).toBeLessThan(0.01);
      for (const c of [m.uvs[i * 2]!, m.uvs[i * 2 + 1]!]) expect(c).toBeGreaterThanOrEqual(-0.01);
    }
    expect(widest).toBeGreaterThan(WIDE * 0.8);
    expect(widest).toBeLessThan(WIDE * 1.15);
    // The sheet reaches over all fins: up to the tip on its back, back to the end of the tail.
    const sheet = Array.from({ length: n }, (_, i) => i).filter((i) => m.fish[i * 3 + 1] === 1);
    expect(Math.max(...sheet.map((i) => m.positions[i * 3 + 1]!))).toBeGreaterThan(0.19);
    expect(Math.max(...sheet.map((i) => m.fish[i * 3]!))).toBeGreaterThan(0.99);
  });

  it('lets its colours run over its edge, but not its outline', () => {
    const color = Uint8Array.from([0, 0, 0, 0, 90, 80, 70, 255, 0, 0, 0, 0]);
    const out = bleed(color, 3, 1, 2);
    expect([...out.slice(0, 4)]).toEqual([90, 80, 70, 0]);
    expect([...out.slice(8, 12)]).toEqual([90, 80, 70, 0]);
  });
});
