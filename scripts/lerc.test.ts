import { describe, expect, it } from 'vitest';
import { readLerc } from './lerc.ts';

/** Packs numbers of `bits` bits as LERC 1 does: from the highest bit of every four bytes on, the last word without its empty bytes. */
function packed(steps: readonly number[], bits: number): number[] {
  const long = Math.ceil((steps.length * bits) / 8);
  const words = new Uint32Array(Math.ceil(long / 4));
  let at = 0;
  for (const s of steps)
    for (let b = bits - 1; b >= 0; b--, at++) if ((s >>> b) & 1) words[at >> 5]! |= 1 << (31 - (at & 31));
  const lost = words.length * 4 - long;
  if (lost > 0) words[words.length - 1]! >>>= 8 * lost;
  return [...new Uint8Array(words.buffer)].slice(0, long);
}

/** Writes a tile as a map server does. `blocks` are the ready bytes of every block, row by row. */
function tile(wide: number, high: number, o: { step: number; most: number; down: number; across: number; mask?: readonly number[]; maskMost?: number; blocks: readonly (readonly number[])[] }): Uint8Array {
  const bytes: number[] = [...new TextEncoder().encode('CntZImage ')];
  const put = (size: number, write: (v: DataView) => void): void => {
    const v = new DataView(new ArrayBuffer(size));
    write(v);
    bytes.push(...new Uint8Array(v.buffer));
  };
  const int = (n: number): void => put(4, (v) => v.setInt32(0, n, true));
  const float = (n: number): void => put(4, (v) => v.setFloat32(0, n, true));
  int(11);
  int(8);
  int(high);
  int(wide);
  put(8, (v) => v.setFloat64(0, o.step / 2, true));
  int(0);
  int(0);
  int(o.mask?.length ?? 0);
  float(o.maskMost ?? 1);
  bytes.push(...(o.mask ?? []));
  int(o.down);
  int(o.across);
  int(o.blocks.reduce((n, b) => n + b.length, 0));
  float(o.most);
  for (const b of o.blocks) bytes.push(...b);
  return Uint8Array.from(bytes);
}
const float = (n: number): number[] => [...new Uint8Array(new Float32Array([n]).buffer)];
const short = (n: number): number[] => [n & 255, (n >> 8) & 255];

describe('a tile of heights', () => {
  it('is read block by block: numbers as they are, zeros, one height for all, steps over the lowest', () => {
    // Four by four points in four blocks.
    const file = tile(4, 4, {
      step: 0.5,
      most: 100,
      down: 2,
      across: 2,
      blocks: [[0, ...float(1.25), ...float(2.5), ...float(-3), ...float(4)], [2], [3, ...float(7.75)], [1, ...float(10), 3 | (2 << 6), 4, ...packed([0, 1, 2, 7], 3)]],
    });
    const { wide, high, h } = readLerc(file);
    expect([wide, high]).toEqual([4, 4]);
    expect([...h]).toEqual([1.25, 2.5, 0, 0, -3, 4, 0, 0, 7.75, 7.75, 10, 10.5, 7.75, 7.75, 11, 13.5]);
  });

  it('takes short numbers for the lowest height, and never goes over the highest', () => {
    const file = tile(2, 2, { step: 1, most: 300, down: 1, across: 1, blocks: [[1 | (1 << 6), ...short(298), 2 | (1 << 6), ...short(4), ...packed([0, 1, 2, 3], 2)]] });
    expect([...readLerc(file).h]).toEqual([298, 299, 300, 300]);
    const low = tile(2, 2, { step: 1, most: 300, down: 1, across: 1, blocks: [[3 | (2 << 6), 0x9c]] });
    expect([...readLerc(low).h]).toEqual([-100, -100, -100, -100]);
  });

  it('reads numbers of any width, across the edges of its words', () => {
    for (const bits of [1, 5, 7, 11, 13, 17]) {
      const steps = Array.from({ length: 49 }, (_, i) => (i * 7919 + 13) % 2 ** bits);
      const file = tile(7, 7, { step: 1, most: 1e6, down: 1, across: 1, blocks: [[1, ...float(5), bits | (2 << 6), 49, ...packed(steps, bits)]] });
      expect([...readLerc(file).h], `${bits} bits`).toEqual(steps.map((s) => s + 5));
    }
  });

  it('says NaN where nothing is known, and counts only what is', () => {
    // A row of bits in runs: two bytes as they are, then one byte twice, then the end.
    const mask = [2, 0, 0b10101010, 0b11000000, 0xfe, 0xff, 0, 0, 0x80];
    const file = tile(4, 4, { step: 1, most: 99, down: 1, across: 1, mask, blocks: [[1, ...float(20), 4 | (2 << 6), 6, ...packed([0, 1, 2, 3, 4, 5], 4)]] });
    const { h } = readLerc(file);
    expect([...h].map((v) => (Number.isNaN(v) ? null : v))).toEqual([20, null, 21, null, 22, null, 23, null, 24, 25, null, null, null, null, null, null]);
    expect([...readLerc(tile(2, 1, { step: 1, most: 0, down: 1, across: 1, maskMost: 0, blocks: [[2]] })).h].every(Number.isNaN)).toBe(true);
  });

  it('has smaller blocks at its right and its lower edge when they do not go into it', () => {
    // Five points in blocks of two: the third column of blocks is one point wide.
    const one = (v: number): number[] => [3, ...float(v)];
    const file = tile(5, 5, { step: 1, most: 9, down: 2, across: 2, blocks: Array.from({ length: 9 }, (_, i) => one(i + 1)) });
    const { h } = readLerc(file);
    expect([...h.subarray(0, 5)]).toEqual([1, 1, 2, 2, 3]);
    expect([...h.subarray(20, 25)]).toEqual([7, 7, 8, 8, 9]);
  });

  it('refuses what it does not know', () => {
    expect(() => readLerc(new TextEncoder().encode('Lerc2 something else'))).toThrow('no tile of LERC 1');
    expect(() => readLerc(tile(2, 2, { step: 1, most: 9, down: 1, across: 1, blocks: [[1, ...float(0), 2 | (2 << 6), 3, ...packed([1, 2, 3], 2)]] }))).toThrow('3 points where 4 are known');
  });
});
