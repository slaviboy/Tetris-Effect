import { describe, expect, it } from 'vitest';
import { cardOf, runOn, type Bark, type Tree } from './tree-cards.ts';

/** Upright boards: `x0..x1` wide, `y0..y1` high, `z` towards the viewer, each with its own picture of bark. */
function boards(...all: readonly { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number; readonly z?: number; readonly wood?: number; readonly normal?: readonly [number, number, number] }[]): Tree {
  const [position, normal, uv, index, wood]: number[][] = [[], [], [], [], []];
  all.forEach((b, i) => {
    const z = b.z ?? 0;
    position!.push(b.x0, b.y0, z, b.x1, b.y0, z, b.x1, b.y1, z, b.x0, b.y1, z);
    for (let k = 0; k < 4; k++) normal!.push(...(b.normal ?? [0, 0, 1]));
    uv!.push(0.1, 0.1, 0.9, 0.1, 0.9, 0.9, 0.1, 0.9);
    index!.push(...[0, 1, 2, 0, 2, 3].map((k) => k + i * 4));
    wood!.push(b.wood ?? 0, b.wood ?? 0);
  });
  return { position: Float32Array.from(position!), normal: Float32Array.from(normal!), uv: Float32Array.from(uv!), index: Uint32Array.from(index!), wood: Uint8Array.from(wood!) };
}
const plain = (r: number, g: number, b: number): Bark => ({ data: Uint8Array.from([r, g, b]), wide: 1, high: 1 });
const RED = plain(255, 0, 0);
const BLUE = plain(0, 0, 255);

describe('pictures of trees', () => {
  it('stand on their foot in the middle, and say how much of a point is covered', () => {
    // A trunk half a point wide and two metres high, in a picture of 4 points a metre.
    const card = cardOf(boards({ x0: 0, x1: 0.125, y0: 0, y1: 1 }), [RED], { wide: 8, high: 8, scale: 4, fine: 4 });
    const at = (u: number, v: number): number => card.cover[v * 8 + u]!;
    // Its foot is the lower edge, right of the middle; it is four points high.
    expect(at(4, 7)).toBeCloseTo(0.5, 6);
    expect(at(4, 4)).toBeCloseTo(0.5, 6);
    expect(at(4, 3)).toBe(0);
    expect(at(3, 7)).toBe(0);
    expect(card.cover.reduce((a, b) => a + b, 0)).toBeCloseTo(4 * 0.5, 6);
  });

  it('leave room under the foot', () => {
    const card = cardOf(boards({ x0: -0.5, x1: 0.5, y0: 0, y1: 1 }), [RED], { wide: 8, high: 8, scale: 4, below: 0.5 });
    expect(card.cover[7 * 8 + 4]).toBe(0);
    expect(card.cover[5 * 8 + 4]).toBe(1);
    expect(card.cover[2 * 8 + 4]).toBe(1);
    expect(card.cover[1 * 8 + 4]).toBe(0);
  });

  it('show what is nearer, from the side the tree is seen from', () => {
    const tree = boards({ x0: -1, x1: 1, y0: 0, y1: 2, z: 0.5, wood: 0 }, { x0: -1, x1: 1, y0: 0, y1: 2, z: -0.5, wood: 1 });
    const front = cardOf(tree, [RED, BLUE], { wide: 8, high: 8, scale: 4 });
    expect([...front.colour.slice(0, 3)]).toEqual([1, 0, 0]);
    const back = cardOf(tree, [RED, BLUE], { wide: 8, high: 8, scale: 4, turn: Math.PI });
    expect([...back.colour.slice(0, 3)]).toEqual([0, 0, 1]);
  });

  it('say which way the wood faces, and never away from the viewer', () => {
    const up = Math.SQRT1_2;
    const card = cardOf(boards({ x0: -1, x1: 1, y0: 0, y1: 2, normal: [0, up, up] }), [RED], { wide: 8, high: 8, scale: 4 });
    const f = [...card.facing.slice(0, 3)];
    expect(f[0]).toBeCloseTo(0, 6);
    expect(f[1]).toBeCloseTo(up, 5);
    expect(f[2]).toBeCloseTo(up, 5);
    const behind = cardOf(boards({ x0: -1, x1: 1, y0: 0, y1: 2, normal: [0, 0, -1] }), [RED], { wide: 8, high: 8, scale: 4 });
    expect(behind.facing[2]).toBeCloseTo(1, 6);
    // Seen from its side, what faced the viewer faces right or left.
    const turned = cardOf(boards({ x0: -1, x1: 1, y0: 0, y1: 2, normal: [0, 0, 1] }), [RED], { wide: 8, high: 8, scale: 4, turn: Math.PI / 4 });
    expect(Math.hypot(turned.facing[0]!, turned.facing[2]!)).toBeCloseTo(1, 5);
    expect(Math.abs(turned.facing[0]!)).toBeCloseTo(up, 5);
  });

  it('know how far out a point lies, and let it run on', () => {
    const card = cardOf(boards({ x0: -1, x1: 0, y0: 0, y1: 2, z: 0.5 }, { x0: 0, x1: 1, y0: 0, y1: 1, z: -0.25 }), [RED], { wide: 8, high: 8, scale: 4 });
    expect(card.out[0]).toBeCloseTo(0.5, 6);
    expect(card.out[7 * 8 + 7]).toBeCloseTo(-0.25, 6);
    // Over the lower board there is nothing: its neighbours say how far out.
    expect(card.cover[7]).toBe(0);
    expect(card.out[7]).toBeGreaterThan(-0.26);
  });

  it('see through a leaf where its picture has none', () => {
    // The left half of the leaf's picture is empty: there one sees the blue board behind it.
    const leaf: Bark = { data: Uint8Array.from([255, 0, 0, 255, 0, 0]), wide: 2, high: 1, there: Uint8Array.from([0, 255]) };
    const card = cardOf(boards({ x0: -1, x1: 1, y0: 0, y1: 2, z: 0.5, wood: 0 }, { x0: -1, x1: 1, y0: 0, y1: 2, z: 0, wood: 1 }), [leaf, BLUE], { wide: 8, high: 8, scale: 4 });
    const at = (u: number): number[] => [...card.colour.slice((3 * 8 + u) * 3, (3 * 8 + u) * 3 + 3)];
    expect(at(1)).toEqual([0, 0, 1]);
    expect(at(6)).toEqual([1, 0, 0]);
    expect(card.out[3 * 8 + 6]).toBeCloseTo(0.5, 6);
  });

  it('let the colour run on past the outline, so that no dark edge shows', () => {
    const card = cardOf(boards({ x0: -0.25, x1: 0.25, y0: 0, y1: 2 }), [RED], { wide: 16, high: 8, scale: 4 });
    for (let u = 0; u < 16; u++) {
      expect(card.colour[u * 3]).toBeCloseTo(1, 6);
      expect(card.colour[u * 3 + 2]).toBeCloseTo(0, 6);
    }
    expect(card.cover[0]).toBe(0);
  });
});

describe('running on', () => {
  it('fills what is near from its neighbours and the rest with the mean', () => {
    const values = Float32Array.from([4, 0, 0, 0, 0, 0, 0, 8]);
    runOn(values, Uint8Array.from([1, 0, 0, 0, 0, 0, 0, 1]), 8, 1, 2);
    expect([...values]).toEqual([4, 4, 4, 6, 6, 8, 8, 8].map((v, i) => (i === 3 || i === 4 ? 6 : v)));
  });

  it('leaves an empty picture empty', () => {
    const values = new Float32Array(4).fill(9);
    runOn(values, new Uint8Array(4), 4, 1, 2);
    expect([...values]).toEqual([0, 0, 0, 0]);
  });
});
