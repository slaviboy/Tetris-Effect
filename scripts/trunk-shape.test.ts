import { describe, expect, it } from 'vitest';
import type { Soup } from './cherry-shape.ts';
import { boleOf, grooved, labelAt, laidFlat, midAt, outAt, trunkMesh, type Relief } from './trunk-shape.ts';

/** A round trunk that leans over, with a flat ground round its foot. */
function leaning(wide: number, high: number, lean: number): Soup {
  const [position, normal, uv, index]: number[][] = [[], [], [], []];
  const [around, rows] = [36, 60];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= around; i++) {
      const [h, a] = [(high * j) / rows, (i / around) * 2 * Math.PI];
      position!.push(1 + lean * h + Math.sin(a) * wide, h, -2 + Math.cos(a) * wide);
      normal!.push(Math.sin(a), 0, Math.cos(a));
      uv!.push(i / around, j / rows);
    }
  const n = around + 1;
  for (let j = 0; j < rows; j++) for (let i = 0; i < around; i++) index!.push(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, j * n + i, (j + 1) * n + i + 1, (j + 1) * n + i);
  // The ground: a large square whose middle is far beside the trunk.
  const g = position!.length / 3;
  for (const [x, z] of [[-6, -9], [3, -9], [3, 3], [-6, 3]] as const) {
    position!.push(x, 0, z);
    normal!.push(0, 1, 0);
    uv!.push(0, 0);
  }
  index!.push(g, g + 1, g + 2, g, g + 2, g + 3);
  return { position: Float32Array.from(position!), normal: Float32Array.from(normal!), uv: Float32Array.from(uv!), index: Uint32Array.from(index!), picture: new Uint8Array(index!.length / 3) };
}

describe('a scanned trunk laid flat', () => {
  const soup = leaning(0.3, 3, 0.1);
  const bole = boleOf(soup, 0.1, 2.9, { x: 1.1, z: -2, high: 1 }, 0.5);

  it('has its middle at every height, however it leans, and is not pulled over by the ground', () => {
    for (const h of [0.3, 1, 2, 2.7]) {
      const [x, z] = midAt(bole, h);
      expect(x).toBeCloseTo(1 + 0.1 * h, 1);
      expect(Math.abs(x - 1 - 0.1 * h)).toBeLessThan(0.012);
      expect(z).toBeCloseTo(-2, 2);
    }
    // Over its end the line goes on the way it went.
    expect(midAt(bole, 5)[0]).toBeGreaterThan(midAt(bole, 2.8)[0]);
  });

  it('lies as wide as it is round, as far out as it is thick, and leaves the ground away', () => {
    const flat = laidFlat(soup, bole, 0.3, 0.5);
    let [least, most] = [Infinity, -Infinity];
    for (let i = 0; i < flat.position.length; i += 3) {
      least = Math.min(least, flat.position[i]!);
      most = Math.max(most, flat.position[i]!);
      expect(flat.position[i + 2]).toBeGreaterThan(0.27);
      expect(flat.position[i + 2]).toBeLessThan(0.33);
      // Bark faces outwards: towards whoever looks at the label.
      expect(flat.normal[i + 2]).toBeGreaterThan(0.95);
    }
    // Triangles on the seam lie on both ends of the label.
    expect(most).toBeGreaterThan(Math.PI * 0.3 - 1e-6);
    expect(least).toBeLessThan(-Math.PI * 0.3 + 1e-6);
    expect(flat.wood.length * 3).toBe(flat.index.length);
  });
});

describe('the label', () => {
  it('leans into a dark crack from both sides', () => {
    const [wide, high] = [16, 8];
    const colour = new Float32Array(wide * high * 3).fill(0.6);
    for (let y = 0; y < high; y++) for (let c = 0; c < 3; c++) colour[(y * wide + 8) * 3 + c] = 0.1;
    const facing = new Float32Array(wide * high * 3).map((_, i) => (i % 3 === 2 ? 1 : 0));
    const n = grooved({ wide, high, colour, facing }, 0.5);
    const at = (x: number): number[] => [...n.slice((3 * wide + x) * 3, (3 * wide + x) * 3 + 3)];
    // Left of the crack the surface goes down to the right, so it faces right; right of it, left.
    expect(at(7)[0]).toBeGreaterThan(0.2);
    expect(at(9)[0]).toBeLessThan(-0.2);
    expect(at(1)[0]).toBeCloseTo(0, 6);
    for (let i = 0; i < n.length; i += 3) expect(Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!)).toBeCloseTo(1, 5);
  });

  it('is used again over the end of the scan, mirrored, so that nothing breaks off', () => {
    expect(labelAt(0, 4, 0.5)).toEqual({ v: 0, flip: 1 });
    expect(labelAt(3, 4, 0.5)).toEqual({ v: 0.75, flip: 1 });
    expect(labelAt(5, 4, 0.5)).toEqual({ v: 0.75, flip: -1 });
    expect(labelAt(7, 4, 0.5)).toEqual({ v: 0.75, flip: 1 });
    let last = 0;
    for (let h = 0; h < 14; h += 0.01) {
      const { v } = labelAt(h, 4, 0.5);
      expect(Math.abs(v - last)).toBeLessThan(0.004);
      if (h > 4) expect(v).toBeGreaterThanOrEqual(0.5 - 1e-9);
      last = v;
    }
  });

  it('does not make a thorn out of a thin twig', () => {
    const r: Relief = { wide: 64, high: 64, out: new Float32Array(64 * 64).fill(0.3) };
    for (let y = 0; y < 64; y++) r.out[y * 64 + 20] = 0.9;
    expect(outAt(r, 20.5 / 64, 0.5, 8, 8)).toBeCloseTo(0.3, 6);
  });
});

describe('a trunk out of it', () => {
  const r: Relief = { wide: 64, high: 128, out: new Float32Array(64 * 128).map((_, i) => 0.3 + 0.02 * Math.sin(((i % 64) / 64) * 2 * Math.PI)) };
  const bole = { from: 0, to: 4, step: 1, mid: Float32Array.from([0, 0, 0.1, 0, 0.2, 0, 0.3, 0, 0.4, 0]) };
  const make = (around: number, along: number) => trunkMesh(r, bole, { around, along, high: 11, deep: 0.3, taper: 0.04, low: 0.5 });

  it('is as high as asked, goes into the ground, and gets thinner upwards', () => {
    const m = make(24, 30);
    let [least, most] = [Infinity, -Infinity];
    const wide = new Map<number, number>();
    for (let i = 0; i < m.position.length; i += 3) {
      const y = m.position[i + 1]!;
      least = Math.min(least, y);
      most = Math.max(most, y);
      wide.set(y, (wide.get(y) ?? 0) + Math.hypot(m.position[i]! - (y > 4 ? 0.4 + (y - 4) * 0.05 : Math.max(-0.03, y * 0.1)), m.position[i + 2]!) / 25);
    }
    expect(least).toBeCloseTo(-0.3, 5);
    expect(most).toBeCloseTo(11, 5);
    const rows = [...wide.entries()].sort((a, b) => a[0] - b[0]);
    expect(rows.at(-1)![1]).toBeLessThan(rows.find(([y]) => y > 3)![1] * 0.8);
    expect(rows.at(-1)![1]).toBeGreaterThan(0.15);
  });

  it('closes round, faces outwards and has a picture everywhere', () => {
    const m = make(16, 12);
    const n = 17;
    for (let row = 0; row < m.position.length / 3 / n; row++)
      for (let c = 0; c < 3; c++) expect(m.position[(row * n) * 3 + c]).toBeCloseTo(m.position[(row * n + 16) * 3 + c]!, 5);
    for (const v of m.uv) expect(v >= 0 && v <= 1).toBe(true);
    for (let t = 0; t < m.index.length; t += 3) {
      const [a, b, c] = [m.index[t]! * 3, m.index[t + 1]! * 3, m.index[t + 2]! * 3];
      const p = m.position;
      const [ux, uy, uz, vx, vy, vz] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!, p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
      const [nx, nz] = [uy * vz - uz * vy, ux * vy - uy * vx];
      expect(nx * m.normal[a]! + nz * m.normal[a + 2]!).toBeGreaterThan(0);
    }
  });

  it('can be coarse for the wood behind', () => {
    expect(make(8, 6).index.length / 3).toBeLessThan(260);
  });
});
