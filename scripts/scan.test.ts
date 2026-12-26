import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Soup } from './cherry-shape.ts';
import { ROOT, joined, modelOf, readScan, simpler } from './scan.ts';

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

describe('reading a scan', () => {
  it('takes its surfaces, and leaves out lines that have no faces (the scale bar in it)', () => {
    // As a download lies there: a folder with the model's text and its numbers.
    const name = `scan-test-${process.pid}`;
    const dir = join(ROOT, 'test-results', name);
    mkdirSync(join(dir, 'gltf'), { recursive: true });
    try {
      const numbers = Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0, /* faces */ 0, 0, 1, 0, 0, 1, 0, 0, 1, /* picture */ 0, 0, 1, 0, 0, 1);
      const corners = Uint32Array.of(0, 1, 2);
      writeFileSync(join(dir, 'gltf', 'scene.bin'), Buffer.concat([Buffer.from(numbers.buffer), Buffer.from(corners.buffer)]));
      const view = (byteOffset: number): object => ({ buffer: 0, byteOffset });
      const list = (bufferView: number, type: string, componentType = 5126): object => ({ bufferView, componentType, count: 3, type });
      writeFileSync(
        join(dir, 'gltf', 'scene.gltf'),
        JSON.stringify({
          scenes: [{ nodes: [0] }],
          nodes: [{ mesh: 0, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 0, 0, 1] }],
          meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 3, material: 0 }, { attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
          accessors: [list(0, 'VEC3'), list(1, 'VEC3'), list(2, 'VEC2'), list(3, 'SCALAR', 5125)],
          bufferViews: [view(0), view(36), view(72), view(96)],
          buffers: [{ uri: 'scene.bin' }],
          materials: [{ name: 'sand' }],
        }),
      );
      const { soup, materials } = readScan(join('..', '..', '..', 'test-results', name));
      expect(materials).toEqual(['sand']);
      expect([...soup.index]).toEqual([0, 1, 2]);
      expect([...soup.position]).toEqual([5, 0, 0, 6, 0, 0, 5, 1, 0]);
      expect([...soup.normal]).toEqual([0, 0, 1, 0, 0, 1, 0, 0, 1]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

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

describe('putting a model together', () => {
  it('gives every heap a node of its own, and one material to all that share its name', () => {
    const model = modelOf();
    model.put('wall', joined(sheet(2)), 'stone');
    model.put('roof', joined(sheet(1)), 'stone');
    model.put('casters', joined(sheet(1)), 'shade', 'shape');
    const root = model.doc.getRoot();
    expect(root.listScenes()[0]!.listChildren().map((n) => n.getName())).toEqual(['wall', 'roof', 'casters']);
    expect(root.listMaterials().map((m) => m.getName())).toEqual(['stone', 'shade']);
    const attributes = root.listMeshes().map((m) => m.listPrimitives()[0]!.listSemantics());
    expect(attributes).toEqual([['POSITION', 'NORMAL', 'TEXCOORD_0'], ['POSITION', 'NORMAL', 'TEXCOORD_0'], ['POSITION']]);
    expect(root.listMeshes()[0]!.listPrimitives()[0]!.getIndices()!.getCount()).toBe(24);
  });
});
