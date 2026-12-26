import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { alongSkin, breaksOf, skinOf, type P3 } from './spider-rig.ts';

/** A tube along x with `rings` rings of `round` corners, whose seam has its corners twice, as scans have where their picture is cut. */
function tube(rings: number, round: number, radius: number, step: number): { readonly position: Float32Array; readonly index: Uint32Array } {
  const position: number[] = [];
  const index: number[] = [];
  for (let r = 0; r < rings; r++)
    for (let k = 0; k <= round; k++) {
      const a = ((k % round) / round) * 2 * Math.PI;
      position.push(r * step, Math.cos(a) * radius, Math.sin(a) * radius);
    }
  const at = (r: number, k: number): number => r * (round + 1) + k;
  for (let r = 0; r + 1 < rings; r++) for (let k = 0; k < round; k++) index.push(at(r, k), at(r + 1, k), at(r, k + 1), at(r, k + 1), at(r + 1, k), at(r + 1, k + 1));
  return { position: Float32Array.from(position), index: Uint32Array.from(index) };
}

describe('the skin of a scan', () => {
  const mesh = tube(12, 8, 0.001, 0.002);
  const skin = skinOf(mesh, mesh.index);

  it('is whole where the picture of the scan is cut', () => {
    expect(mesh.position.length / 3).toBe(12 * 9);
    expect(skin.at.length / 3).toBe(12 * 8);
    expect(skin.of[8]).toBe(skin.of[0]);
    for (const near of skin.near) expect(near.length).toBeGreaterThanOrEqual(3);
  });

  it('measures how far one goes on it, not through it', () => {
    const far = alongSkin(skin, skin.of[0]!);
    expect(far[skin.of[0]!]).toBe(0);
    expect(far[skin.of[11 * 9]!]).toBeCloseTo(11 * 0.002, 6);
    // Half way round: along eight straight sides of a circle a millimetre in radius.
    expect(far[skin.of[4]!]).toBeCloseTo(4 * 2 * 0.001 * Math.sin(Math.PI / 8), 6);
  });
});

describe('the joints of a middle line', () => {
  it('are where it bends', () => {
    const line: P3[] = [];
    for (let i = 0; i <= 20; i++) line.push([i, 0, 0]);
    for (let i = 1; i <= 15; i++) line.push([20 + i * 0.6, i * 0.8, 0]);
    for (let i = 1; i <= 25; i++) line.push([29, 12, i]);
    expect(breaksOf(line, 3)).toEqual([0, 20, 35, 60]);
    // None of the pieces is shorter than asked for.
    const cuts = breaksOf(line, 4, 9);
    for (let i = 1; i < cuts.length; i++) expect(cuts[i]! - cuts[i - 1]!).toBeGreaterThanOrEqual(9);
  });
});

describe('the wasp spider of The Web', () => {
  const file = readFileSync('content/stages/the-web/models/spider.glb');
  const { nodes, skins } = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as { readonly nodes: readonly { readonly name: string; readonly translation?: P3 }[]; readonly skins: readonly { readonly joints: readonly number[] }[] };
  const long = (name: string): number => Math.hypot(...(nodes.find((n) => n.name === name)?.translation ?? [NaN, 0, 0])) * 1000;

  it('has a body, an abdomen and eight legs of four pieces', () => {
    const joints = skins[0]!.joints.map((j) => nodes[j]!.name);
    expect(joints).toHaveLength(2 + 8 * 4);
    for (const side of ['L', 'R']) for (const k of [1, 2, 3, 4]) for (const part of ['thigh', 'shin', 'foot', 'toe']) expect(joints).toContain(`${side}${k}-${part}`);
  });

  it('has legs as long as a wasp spider’s, the same on both sides', () => {
    // Millimetres from hip to tip: the front legs are the longest, the third pair is short.
    [39.4, 38, 21.6, 35.5].forEach((whole, i) => {
      const [left, right] = ['L', 'R'].map((side) => ['shin', 'foot', 'toe', 'tip'].reduce((sum, part) => sum + long(`${side}${i + 1}-${part}`), 0)) as [number, number];
      expect(Math.abs(left - whole)).toBeLessThan(1);
      expect(Math.abs(right - left)).toBeLessThan(1);
    });
  });
});
