import { resolve } from 'node:path';
import { NodeIO, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import { atOnce, Cave, EYE } from '../content/stages/echo-hollow/field.ts';
import { shellOf } from './cave-shell.ts';

/** The rock of Echo Hollow is a file, built once: everything else in the level stands on the field it was cut from. */
const cave = Cave.now({ seed: 11, lake: -12.5 });

describe('the model of the cave', () => {
  const prims = new Map<string, Primitive>();
  beforeAll(async () => {
    await MeshoptDecoder.ready;
    const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read(resolve(import.meta.dirname, '../content/stages/echo-hollow/models/cave.glb'));
    for (const node of doc.getRoot().listNodes()) if (node.getMesh()) prims.set(node.getName(), node.getMesh()!.listPrimitives()[0]!);
    // Packed numbers lie in the node's own space.
    for (const node of doc.getRoot().listNodes()) {
      const prim = prims.get(node.getName());
      if (!prim) continue;
      const at = prim.getAttribute('POSITION')!;
      const [t, s] = [node.getWorldTranslation(), node.getWorldScale()];
      const plain = Float32Array.from({ length: at.getCount() * 3 }, (_, i) => at.getElement(Math.floor(i / 3), [])[i % 3]! * s[i % 3]! + t[i % 3]!);
      prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(plain));
    }
  }, 30_000);

  it('still lies on the rock (run scripts/build-cave.ts after a change to field.ts)', () => {
    for (const [name, share] of [['Rock', 0.0045], ['Image', 0.0077]] as const) {
      const at = prims.get(name)!.getAttribute('POSITION')!;
      let off = 0;
      let seen = 0;
      for (let i = 0; i < at.getCount(); i += 23) {
        const [x, y, z] = at.getElement(i, [0, 0, 0]);
        const cell = share * Math.max(20, EYE.z - z) * 1.3;
        // Next to a sharp lip the field itself jumps.
        if (Math.abs(cave.air(x, y, z)) > cell * 1.2) off++;
        seen++;
      }
      expect(seen).toBeGreaterThan(1000);
      expect(off / seen, name).toBeLessThan(0.04);
    }
  });

  it('is light enough, and knows where it is dark', () => {
    const triangles = [...prims.values()].reduce((n, p) => n + p.getIndices()!.getCount() / 3, 0);
    expect(triangles).toBeGreaterThan(150_000);
    expect(triangles).toBeLessThan(320_000);
    const color = prims.get('Rock')!.getAttribute('COLOR_0')!;
    const sum = [0, 0, 0, 0];
    for (let i = 0; i < color.getCount(); i++) color.getElement(i, []).forEach((v, k) => (sum[k]! += v / color.getCount()));
    // Open close by, less so further off, and most of it in the shade of the rest.
    expect(sum[0]).toBeGreaterThan(sum[1]!);
    expect(sum[2]).toBeGreaterThan(0.03);
    expect(sum[2]).toBeLessThan(0.6);
  });

  it('is cut without holes where it is looked at', () => {
    // A coarse cut of a part of it: every line of sight that meets rock passes close to a corner.
    const shells = atOnce(shellOf(cave, { side: 0.4, down: 0.2, up: 0.2, cell: 0.014, seen: 'air' }));
    const cells = new Set<string>();
    const size = 3;
    for (const s of shells) for (let i = 0; i < s.positions.length; i += 3) cells.add([s.positions[i]!, s.positions[i + 1]!, s.positions[i + 2]!].map((v) => Math.floor(v / size)).join());
    const hit = { x: 0, y: 0, z: 0 };
    let [met, missed] = [0, 0];
    for (let a = -0.38; a < 0.38; a += 0.031) {
      for (let r = -0.18; r < 0.19; r += 0.031) {
        const t = cave.look(a, r, hit);
        if (t < 0 || t > 200 || hit.y < cave.lake) continue;
        met++;
        const [h, j, k] = [hit.x, hit.y, hit.z].map((v) => Math.floor(v / size)) as [number, number, number];
        let near = false;
        for (let d = 0; d < 27; d++) near ||= cells.has([h + (d % 3) - 1, j + (Math.floor(d / 3) % 3) - 1, k + Math.floor(d / 9) - 1].join());
        if (!near) missed++;
      }
    }
    expect(met).toBeGreaterThan(100);
    expect(missed).toBe(0);
  });
});
