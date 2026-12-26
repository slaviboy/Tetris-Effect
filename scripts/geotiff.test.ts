import { deflateSync, zstdCompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { HeightMap, heightIn, lzw, type Bytes } from './geotiff.ts';

/** A plain LZW packer after the TIFF book: what the reader has to undo. */
function pack(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  let [buffer, have, bits] = [0, 0, 9];
  const put = (code: number): void => {
    buffer = (buffer << bits) | code;
    have += bits;
    while (have >= 8) {
      out.push((buffer >>> (have - 8)) & 255);
      have -= 8;
      buffer &= (1 << have) - 1;
    }
  };
  let table = new Map<string, number>();
  let next = 258;
  put(256);
  let word = '';
  const codeOf = (w: string): number => (w.length === 1 ? w.charCodeAt(0) : table.get(w)!);
  for (const byte of data) {
    const c = String.fromCharCode(byte);
    if (word === '' || table.has(word + c)) {
      word += c;
      continue;
    }
    put(codeOf(word));
    table.set(word + c, next++);
    if (next === 4094) {
      put(256);
      [table, next, bits] = [new Map(), 258, 9];
    } else bits = next + 1 > 2048 ? 12 : next + 1 > 1024 ? 11 : next + 1 > 512 ? 10 : 9;
    word = c;
  }
  if (word) put(codeOf(word));
  put(257);
  if (have > 0) out.push((buffer << (8 - have)) & 255);
  return Uint8Array.from(out);
}

const W = 40;
const H = 24;
const T = 16;
const truth = (i: number, j: number): number => Math.fround(200 + 13 * Math.sin(i * 0.4) + 7 * Math.cos(j * 0.7) + i * 0.25);

interface Way {
  readonly packed: 1 | 5 | 8 | 50000;
  readonly predictor: 1 | 2 | 3;
  readonly big?: boolean;
  readonly little?: boolean;
  readonly bits?: 16 | 32;
  readonly drop?: number;
}

/** A small tiled GeoTIFF: 40 x 24 squares of 2 m, its corner at 1000 east, 5000 north. */
function file({ packed, predictor, big = false, little = true, bits = 32, drop = -1 }: Way): Uint8Array {
  const each = bits / 8;
  const [across, down] = [Math.ceil(W / T), Math.ceil(H / T)];
  const tiles: Uint8Array[] = [];
  for (let ty = 0; ty < down; ty++)
    for (let tx = 0; tx < across; tx++) {
      const raw = new Uint8Array(T * T * each);
      const v = new DataView(raw.buffer);
      for (let y = 0; y < T; y++)
        for (let x = 0; x < T; x++) {
          const h = truth(tx * T + x, ty * T + y);
          if (bits === 16) v.setInt16((y * T + x) * 2, Math.round(h), little);
          else v.setFloat32((y * T + x) * 4, h, predictor === 3 ? false : little);
        }
      if (predictor === 2)
        for (let y = 0; y < T; y++)
          for (let x = T - 1; x > 0; x--) {
            const p = (y * T + x) * each;
            if (each === 4) v.setUint32(p, (v.getUint32(p, little) - v.getUint32(p - 4, little)) >>> 0, little);
            else v.setUint16(p, (v.getUint16(p, little) - v.getUint16(p - 2, little)) & 65_535, little);
          }
      if (predictor === 3)
        for (let y = 0; y < T; y++) {
          const row = raw.slice(y * T * 4, (y + 1) * T * 4);
          const sorted = new Uint8Array(T * 4);
          for (let x = 0; x < T; x++) for (let b = 0; b < 4; b++) sorted[b * T + x] = row[x * 4 + b]!;
          for (let x = T * 4 - 1; x > 0; x--) sorted[x] = (sorted[x]! - sorted[x - 1]!) & 255;
          raw.set(sorted, y * T * 4);
        }
      const done = packed === 1 ? raw : packed === 5 ? pack(raw) : packed === 8 ? new Uint8Array(deflateSync(raw)) : new Uint8Array(zstdCompressSync(raw));
      tiles.push(tiles.length === drop ? new Uint8Array(0) : done);
    }
  type Tag = readonly [tag: number, type: 3 | 4 | 12 | 2, values: readonly number[]];
  const body = big ? 16 : 8;
  let at = body;
  const offsets = tiles.map((t) => {
    const here = at;
    at += t.length;
    return here;
  });
  const none = [...'-9999\0'].map((c) => c.charCodeAt(0));
  const tags: Tag[] = [
    [256, 3, [W]], [257, 3, [H]], [258, 3, [bits]], [259, 3, [packed]], [277, 3, [1]], [317, 3, [predictor]], [322, 3, [T]], [323, 3, [T]],
    [324, 4, offsets], [325, 4, tiles.map((t) => t.length)], [339, 3, [bits === 16 ? 2 : 3]], [33550, 12, [2, 2, 0]], [33922, 12, [0, 0, 0, 1000, 5000, 0]], [42113, 2, none],
  ];
  const size = { 2: 1, 3: 2, 4: 4, 12: 8 } as const;
  const [entry, room] = big ? [20, 8] : [12, 4];
  const directory = at;
  let far = directory + (big ? 8 : 2) + tags.length * entry + (big ? 8 : 4);
  const out = new Uint8Array(far + 2000);
  const v = new DataView(out.buffer);
  out.set([...(little ? 'II' : 'MM')].map((c) => c.charCodeAt(0)));
  v.setUint16(2, big ? 43 : 42, little);
  if (big) {
    v.setUint16(4, 8, little);
    v.setBigUint64(8, BigInt(directory), little);
  } else v.setUint32(4, directory, little);
  tiles.forEach((t, k) => out.set(t, offsets[k]));
  let p = directory;
  if (big) v.setBigUint64(p, BigInt(tags.length), little);
  else v.setUint16(p, tags.length, little);
  p += big ? 8 : 2;
  for (const [tag, type, values] of tags) {
    v.setUint16(p, tag, little);
    v.setUint16(p + 2, type, little);
    if (big) v.setBigUint64(p + 4, BigInt(values.length), little);
    else v.setUint32(p + 4, values.length, little);
    let to = p + (big ? 12 : 8);
    if (values.length * size[type] > room) {
      if (big) v.setBigUint64(to, BigInt(far), little);
      else v.setUint32(to, far, little);
      to = far;
      far += values.length * size[type];
    }
    values.forEach((value, k) => {
      const o = to + k * size[type];
      if (type === 2) v.setUint8(o, value);
      else if (type === 3) v.setUint16(o, value, little);
      else if (type === 4) v.setUint32(o, value, little);
      else v.setFloat64(o, value, little);
    });
    p += entry;
  }
  return out;
}

const reader = (bytes: Uint8Array): Bytes => async (from, to) => bytes.slice(from, Math.min(bytes.length, to + 1));

describe('a window of a tiled GeoTIFF', () => {
  const ways: Way[] = [
    { packed: 1, predictor: 1 },
    { packed: 8, predictor: 1, big: true },
    { packed: 5, predictor: 3 },
    { packed: 8, predictor: 3, big: true },
    { packed: 50000, predictor: 2 },
    { packed: 5, predictor: 2, little: false },
  ];
  for (const way of ways)
    it(`gives back the heights: ${JSON.stringify(way)}`, async () => {
      const map = await HeightMap.open(reader(file(way)));
      expect([map.wide, map.high, map.res, map.west, map.north]).toEqual([W, H, 2, 1000, 5000]);
      const w = await map.window(1040, 4976, 20);
      expect([w.wide, w.high, w.west, w.north]).toEqual([20, 20, 1020, 4996]);
      for (let j = 0; j < 20; j++) for (let i = 0; i < 20; i++) expect(w.h[j * 20 + i]).toBe(truth(i + 10, j + 2));
    });

  it('reads whole numbers of 16 bits', async () => {
    const map = await HeightMap.open(reader(file({ packed: 8, predictor: 2, bits: 16 })));
    const w = await map.window(1020, 4980, 10);
    expect(w.h[0]).toBe(Math.round(truth(5, 5)));
  });

  it('knows nothing beyond the edge of the map and where a tile is missing', async () => {
    const map = await HeightMap.open(reader(file({ packed: 8, predictor: 1, drop: 1 })));
    const w = await map.window(1000, 5000, 40);
    expect(w.h[0]).toBeNaN();
    expect(w.h[20 * 40 + 20]).toBe(truth(0, 0));
    expect(w.h[20 * 40 + 20 + 17]).toBeNaN();
  });

  it('is smooth between the squares', async () => {
    const map = await HeightMap.open(reader(file({ packed: 1, predictor: 1 })));
    const w = await map.window(1040, 4976, 20);
    // The middle of a square has its height; half way to the next one lies half way between them.
    expect(heightIn(w, 1021, 4995)).toBeCloseTo(truth(10, 2), 4);
    expect(heightIn(w, 1022, 4995)).toBeCloseTo((truth(10, 2) + truth(11, 2)) / 2, 4);
  });
});

describe('LZW', () => {
  it('undoes a long text whose codes grow to twelve bits', () => {
    let a = 7;
    const text = Uint8Array.from({ length: 60_000 }, (_, i) => {
      a = (a * 1103515245 + 12345) & 0x7fffffff;
      return i % 97 < 60 ? 32 + (i % 11) : (a >> 16) & 63;
    });
    expect(Buffer.compare(Buffer.from(lzw(pack(text))), Buffer.from(text))).toBe(0);
  });

  it('undoes a run of one byte, whose entries are used while they are made', () => {
    const run = new Uint8Array(5000).fill(9);
    expect(Buffer.compare(Buffer.from(lzw(pack(run))), Buffer.from(run))).toBe(0);
  });
});
