import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hang } from '../content/stages/ancient-garden/strand.ts';
import grid from '../content/stages/ancient-garden/cherry-ground.json';
import { along, fertile, groundUnder, heightAt, packPatches, plant, shade, standing, type HeightGrid, type Soup, type Strand } from './cherry-shape.ts';

const box = { x0: -10, x1: 10, z0: -10, z1: 10 } as const;
const random = (): (() => number) => {
  let a = 7;
  return () => (a = (a * 16807) % 2147483647) / 2147483647;
};

/** Points of a slope, with a post of ten centimetres that stands on it, and a hole where the camera saw nothing. */
function hillside(): Float32Array {
  const out: number[] = [];
  for (let x = -10; x <= 10; x += 0.25)
    for (let z = -10; z <= 10; z += 0.25) {
      if (Math.hypot(x - 5, z - 5) < 1.2) continue;
      if (Math.hypot(x + 4, z) < 0.3) for (let y = 1; y < 4; y += 0.5) out.push(x, x * 0.1 + y, z);
      else out.push(x, x * 0.1, z);
    }
  return Float32Array.from(out);
}

/** Boxes of twelve triangles each: x, y, z of the middle, and half its size. */
function boxes(...list: (readonly [number, number, number, number, number, number])[]): Soup {
  const [position, normal, uv, index]: [number[], number[], number[], number[]] = [[], [], [], []];
  list.forEach(([x, y, z, a, b, c], k) => {
    for (const [nx, ny, nz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const) {
      const first = position.length / 3;
      for (const [s, t] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const [px, py, pz] = nx ? [nx, s, t] : ny ? [s, ny, t] : [s, t, nz];
        position.push(x + px * a, y + py * b, z + pz * c);
        normal.push(nx, ny, nz);
        uv.push(0.1 + k * 0.3 + (s + 1) * 0.05, 0.2 + (t + 1) * 0.05);
      }
      index.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
    }
  });
  return { position: Float32Array.from(position), normal: Float32Array.from(normal), uv: Float32Array.from(uv), index: Uint32Array.from(index), picture: new Uint8Array(index.length / 3) };
}

const level: HeightGrid = { x0: -20, z0: -20, step: 1, nx: 41, nz: 41, high: new Float32Array(41 * 41) };

describe('the ground under the tree', () => {
  const ground = groundUnder(hillside(), box);
  it('follows the slope, also where nothing was seen', () => {
    for (const [x, z] of [[0, 0], [-6, 3], [6, -4], [5, 5]] as const) expect(Math.abs(heightAt(ground, x, z) - x * 0.1)).toBeLessThan(0.12);
  });
  it('knows a post from the ground', () => {
    expect(heightAt(ground, -4, 0)).toBeLessThan(0.1);
  });
  it('stays level beyond its edge', () => {
    expect(heightAt(ground, 90, 0)).toBeCloseTo(heightAt(ground, 10, 0), 2);
  });
});

describe('what stands on it', () => {
  it('is cut off the ground, without what lies flat or low', () => {
    const all = boxes([0, 3, 0, 0.5, 3, 0.5], [4, 0.1, 0, 2, 0.12, 2], [-5, 0.5, 0, 0.3, 0.5, 0.3], [18, 3, 0, 0.5, 3, 0.5]);
    const tree = standing(all, level, 12);
    expect(tree.index.length).toBeGreaterThan(0);
    for (let i = 0; i < tree.position.length; i += 3) expect(Math.abs(tree.position[i]!)).toBeLessThanOrEqual(0.5);
    expect(tree.picture.length).toBe(tree.index.length / 3);
  });
});

describe('the picture it gets', () => {
  it('holds every patch once, none over another', () => {
    const all = boxes([0, 0, 0, 1, 1, 1], [3, 0, 0, 1, 1, 1], [6, 0, 0, 1, 1, 1]);
    const { patches, of, high } = packPatches(all, 1000, 128);
    for (const p of patches) {
      expect(p.toX + p.wide).toBeLessThanOrEqual(128);
      expect(p.toY + p.high).toBeLessThanOrEqual(high);
    }
    patches.forEach((a, i) => {
      for (const b of patches.slice(i + 1)) expect(a.toX + a.wide <= b.toX || b.toX + b.wide <= a.toX || a.toY + a.high <= b.toY || b.toY + b.high <= a.toY).toBe(true);
    });
    for (let i = 0; i < of.length; i++) {
      const p = patches[of[i]!]!;
      const [x, y] = [all.uv[i * 2]! * 1000, all.uv[i * 2 + 1]! * 1000];
      expect(x).toBeGreaterThanOrEqual(p.x);
      expect((x - p.x) / 2).toBeLessThanOrEqual(p.wide);
      expect((y - p.y) / 2).toBeLessThanOrEqual(p.high);
    }
  });
});

describe('a strand of blossom', () => {
  const t = { x: 1, y: 8, z: -2, dx: 0.8, dy: 0.6, dz: 0, bend: 0.6 };
  it('hangs in the level as it was grown here', () => {
    for (const s of [0, 0.2, 1, 3.7]) expect(hang(t, s)).toEqual([...along(t, s)]);
  });
  it('is about as long as it says: where it bends it takes a short cut', () => {
    let long = 0;
    let before = along(t, 0);
    for (let s = 0.01; s <= 3.0001; s += 0.01) {
      const at = along(t, s);
      long += Math.hypot(at[0] - before[0], at[1] - before[1], at[2] - before[2]);
      before = at;
    }
    expect(long).toBeGreaterThan(2.3);
    expect(long).toBeLessThanOrEqual(3.01);
  });
});

describe('where it blossoms', () => {
  it('is the crown: neither the trunk nor the posts', () => {
    expect(fertile(0.3, 2, 0, 0.9, 2.5)).toBe(0);
    expect(fertile(8, 5, 0, 0.02, 7)).toBe(0);
    expect(fertile(8, 1.5, 0, 0.9, 1.5)).toBe(0);
    expect(fertile(8, 6, 2, 0.8, 7)).toBe(1);
  });

  // A roof of branches ten metres wide on a trunk.
  const roof: (readonly [number, number, number, number, number, number])[] = [[0, 3, 0, 0.4, 3, 0.4]];
  for (let x = -5; x <= 5; x += 1) for (let z = -5; z <= 5; z += 1) if (Math.hypot(x, z) < 5.3) roof.push([x, 7, z, 0.45, 0.05, 0.45]);
  const strands: Strand[] = plant(boxes(...roof), level, { hanging: 600, standing: 200, random: random(), floor: () => 0.6 });
  shade(strands);

  it('lets every strand end over the ground', () => {
    expect(strands.length).toBeGreaterThan(600);
    for (const s of strands) expect(along(s, s.long)[1]).toBeGreaterThan(0.59);
  });
  it('is brighter at its rim than in its middle', () => {
    const mean = (some: Strand[]): number => some.reduce((a, s) => a + s.openTip, 0) / some.length;
    const hanging = strands.slice(0, 600);
    expect(mean(hanging.filter((s) => Math.hypot(s.x, s.z) > 4.6))).toBeGreaterThan(mean(hanging.filter((s) => Math.hypot(s.x, s.z) < 2.5)));
    for (const s of strands) for (const v of [s.openTop, s.openTip, s.below]) expect(v >= 0 && v <= 1).toBe(true);
  });
});

describe('the files it has made', () => {
  const file = readFileSync(new URL('../content/shared/creatures/miharu-cherry.glb', import.meta.url));
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8')) as { nodes: { name: string }[]; accessors: { count: number }[]; meshes: { name: string; primitives: { indices?: number; attributes: Record<string, number> }[] }[] };
  it('are a tree light enough to be drawn twice, and the strands with their numbers', () => {
    expect(file.length).toBeLessThan(2_600_000);
    const [wood, blossom] = ['wood', 'blossom'].map((name) => json.meshes.find((m) => m.name === name)!.primitives[0]!);
    expect(json.accessors[wood!.indices!]!.count / 3).toBeLessThan(95_000);
    expect(Object.keys(blossom!.attributes).sort()).toEqual(['POSITION', '_LIGHT', '_WAY']);
    expect(json.accessors[blossom!.attributes.POSITION!]!.count).toBeGreaterThan(10_000);
  });
  it('have the pond where the level has it', () => {
    expect(grid.high.length).toBe(grid.nx * grid.nz);
    expect(grid.water).toBe(-300);
  });
});
