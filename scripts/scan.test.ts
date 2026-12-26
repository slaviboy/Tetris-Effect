import { describe, expect, it } from 'vitest';
import type { Soup } from './cherry-shape.ts';
import { joined, simpler } from './scan.ts';

/** A sheet of `n` by `n` squares, flat or with a hill in its middle, every triangle with three corners of its own, as many scans have them. */
function sheet(n: number, hill = 0): Soup {
  const [position, normal, uv, index]: [number[], number[], number[], number[]] = [[], [], [], []];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
        [1, 1],
        [0, 1],
      ] as const) {
        const [u, v] = [x + dx, y + dy];
        index.push(index.length);
        position.push(u, v, Math.max(0, hill - Math.hypot(u - n / 2, v - n / 2)));
        normal.push(0, 0, 1);
        uv.push(u / n, v / n);
      }
  return { position: Float32Array.from(position), normal: Float32Array.from(normal), uv: Float32Array.from(uv), index: Uint32Array.from(index), picture: new Uint8Array(index.length / 3) };
}

describe('joining the corners of a scan', () => {
  it('makes one corner of those in the same place', () => {
    const m = joined(sheet(6));
    expect(m.position.length / 3).toBe(49);
    expect(m.index).toHaveLength(6 * 6 * 2 * 3);
    // Every triangle still has its three places.
    const from = sheet(6);
    for (let i = 0; i < m.index.length; i++) for (let c = 0; c < 3; c++) expect(m.position[m.index[i]! * 3 + c]).toBeCloseTo(from.position[from.index[i]! * 3 + c]!, 5);
  });

  it('keeps two corners where the picture is cut, unless it is told that the picture does not matter', () => {
    const soup = sheet(2);
    // The right half shows another part of the picture.
    const uv = soup.uv.slice();
    for (let t = 0; t < soup.index.length / 3; t++) {
      const middle = (soup.position[t * 9]! + soup.position[t * 9 + 3]! + soup.position[t * 9 + 6]!) / 3;
      if (middle > 1) for (let k = 0; k < 3; k++) uv[(t * 3 + k) * 2]! += 0.25;
    }
    expect(joined({ ...soup, uv }).position.length / 3).toBe(12);
    expect(joined({ ...soup, uv }, false).position.length / 3).toBe(9);
  });

  it('lets a joined corner face the way its parts face together', () => {
    const soup = sheet(1);
    // The two triangles of the square face right and up.
    const normal = Float32Array.of(1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    const m = joined({ ...soup, normal });
    expect(m.position.length / 3).toBe(4);
    // The corner at 0, 0 belongs to both.
    expect([...m.normal.slice(0, 3)].map((v) => Math.round(v * 1000))).toEqual([707, 707, 0]);
  });
});

describe('making a surface simpler', () => {
  it('needs few triangles for what is flat, and keeps its outline and its picture', async () => {
    const less = await simpler(joined(sheet(16)), 8, 0.01);
    expect(less.index.length / 3).toBeLessThanOrEqual(20);
    expect(less.off).toBeLessThan(0.001);
    expect(Math.max(...less.position)).toBe(16);
    expect(Math.min(...less.position)).toBe(0);
    for (let i = 0; i < less.position.length / 3; i++) expect(less.uv[i * 2]).toBeCloseTo(less.position[i * 3]! / 16, 5);
    expect(less.from).toHaveLength(less.position.length / 3);
  });

  it('does not go further off than it may', async () => {
    const less = await simpler(joined(sheet(16, 6)), 2, 0.05, [0, 0]);
    expect(less.off).toBeLessThanOrEqual(0.05);
    // The hill is six high on a sheet of sixteen: it has to stay.
    expect(Math.max(...Array.from({ length: less.position.length / 3 }, (_, i) => less.position[i * 3 + 2]!))).toBeGreaterThan(4);
  });
});
