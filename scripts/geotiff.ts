/**
 * Reads a window out of a large map of heights that lies on a public server as a tiled GeoTIFF (a "cloud
 * optimised" one), without fetching the rest of it: its header says where every tile begins, and only the
 * tiles under the window are asked for. Plain and big TIFF, both byte orders; tiles that are stored as they
 * are or packed with LZW, deflate or zstd; the horizontal and the floating-point predictor. A map in strips,
 * each as wide as the map (the survey's map of all of Mars), is read as well: of an unpacked one only the
 * piece of every row that is wanted.
 *
 * `scripts/build-eruption.ts` reads Iceland with it (ArcticDEM, IslandsDEM); `geotiff.test.ts` holds it.
 */
import { inflateSync, zstdDecompressSync } from 'node:zlib';

/** Heights on squares of `res` metres (of the map's own projection), the first row the northernmost. NaN where the map knows nothing. */
export interface HeightWindow {
  readonly res: number;
  /** The outer edges of the first square. */
  readonly west: number;
  readonly north: number;
  readonly wide: number;
  readonly high: number;
  readonly h: Float32Array;
}

/** Bytes `from`..`to` of a file, both included. */
export type Bytes = (from: number, to: number) => Promise<Uint8Array>;

/** The bytes of a file on a server, asked for piece by piece. */
export const onServer = (url: string): Bytes => {
  // Where the server has sent us once, the next piece is asked for at once.
  let at = url;
  return async (from, to) => {
    for (let tries = 1; ; tries++) {
      try {
        const answer = await fetch(at, { headers: { Range: `bytes=${from}-${to}`, 'User-Agent': 'asset-browser/1.0' }, signal: AbortSignal.timeout(90_000) });
        if (answer.status !== 206) throw new Error(`the server answers ${answer.status} to a request for a part of ${url}`);
        at = answer.url || at;
        return new Uint8Array(await answer.arrayBuffer());
      } catch (error) {
        if (tries >= 4) throw error;
        at = url;
        await new Promise((r) => setTimeout(r, 1500 * tries));
      }
    }
  };
};

/** The LZW of TIFF: codes from the highest bit on, which grow one entry before the table is full. */
export function lzw(data: Uint8Array): Uint8Array {
  const START = 258;
  // An entry is the entry before it and one more byte; where it begins in what has been written is enough to copy it.
  const from = new Int32Array(4097);
  const long = new Int32Array(4097);
  let out = new Uint8Array(Math.max(1024, data.length * 4));
  let written = 0;
  let next = START;
  let bits = 9;
  let previous = -1;
  let buffer = 0;
  let have = 0;
  const room = (more: number): void => {
    if (written + more <= out.length) return;
    const wider = new Uint8Array(Math.max(out.length * 2, written + more));
    wider.set(out.subarray(0, written));
    out = wider;
  };
  let [lastAt, lastLong] = [0, 0];
  for (const byte of data) {
    buffer = (buffer << 8) | byte;
    have += 8;
    if (have < bits) continue;
    const code = (buffer >>> (have - bits)) & ((1 << bits) - 1);
    have -= bits;
    buffer &= (1 << have) - 1;
    if (code === 256) {
      [next, bits, previous] = [START, 9, -1];
      continue;
    }
    if (code === 257) break;
    const at = written;
    if (code < 256) {
      room(1);
      out[written++] = code;
    } else if (code < next) {
      const n = long[code]!;
      room(n);
      for (let k = 0, o = from[code]!; k < n; k++) out[written++] = out[o + k]!;
    } else {
      if (previous < 0 || code > next) throw new Error('not an LZW stream');
      // The entry that is only being made: the one before, and its own first byte again.
      room(lastLong + 1);
      for (let k = 0; k < lastLong; k++) out[written++] = out[lastAt + k]!;
      out[written++] = out[lastAt]!;
    }
    if (previous >= 0 && next < 4096) {
      // What was written before, and the first byte of this one: they stand side by side in the output.
      from[next] = lastAt;
      long[next] = lastLong + 1;
      next++;
    }
    previous = code;
    [lastAt, lastLong] = [at, written - at];
    bits = next + 1 >= 2048 ? 12 : next + 1 >= 1024 ? 11 : next + 1 >= 512 ? 10 : 9;
  }
  return out.subarray(0, written);
}

const KINDS: Readonly<Record<number, readonly [bytes: number, read: (v: DataView, at: number, little: boolean) => number]>> = {
  1: [1, (v, at) => v.getUint8(at)],
  2: [1, (v, at) => v.getUint8(at)],
  3: [2, (v, at, l) => v.getUint16(at, l)],
  4: [4, (v, at, l) => v.getUint32(at, l)],
  9: [4, (v, at, l) => v.getInt32(at, l)],
  11: [4, (v, at, l) => v.getFloat32(at, l)],
  12: [8, (v, at, l) => v.getFloat64(at, l)],
  16: [8, (v, at, l) => Number(v.getBigUint64(at, l))],
};

const viewOf = (b: Uint8Array): DataView => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** A GeoTIFF of heights, in tiles or in strips, opened: only its header has been read. */
export class HeightMap {
  readonly wide: number;
  readonly high: number;
  readonly res: number;
  readonly west: number;
  readonly north: number;
  /** Points across and down of one piece of the file: a tile, or a strip as wide as the map. */
  private readonly tile: readonly [number, number];
  private readonly at: readonly number[];
  private readonly long: readonly number[];
  private readonly bits: number;
  private readonly format: number;
  private readonly packed: number;
  private readonly predictor: number;
  private readonly nothing: number;
  private readonly bytes: Bytes;
  private readonly little: boolean;

  private constructor(bytes: Bytes, little: boolean, tags: ReadonlyMap<number, readonly number[]>) {
    this.bytes = bytes;
    this.little = little;
    const one = (tag: number, or?: number): number => {
      const v = tags.get(tag)?.[0] ?? or;
      if (v === undefined) throw new Error(`the file has no tag ${tag}`);
      return v;
    };
    this.wide = one(256);
    this.high = one(257);
    const strips = !tags.has(322);
    this.tile = strips ? [this.wide, one(278, this.high)] : [one(322), one(323)];
    this.at = tags.get(strips ? 273 : 324) ?? [];
    this.long = tags.get(strips ? 279 : 325) ?? [];
    this.bits = one(258);
    this.packed = one(259);
    this.predictor = one(317, 1);
    this.format = one(339, 1);
    this.res = one(33550);
    const tie = tags.get(33922);
    if (!tie) throw new Error('the file does not say where on earth it lies');
    this.west = tie[3]! - tie[0]! * this.res;
    this.north = tie[4]! + tie[1]! * this.res;
    const text = tags.get(42113);
    this.nothing = text ? Number(String.fromCharCode(...text).replace(/\0.*$/, '')) : NaN;
    if (one(277, 1) !== 1) throw new Error('a map of heights has one number a square');
  }

  static async open(bytes: Bytes): Promise<HeightMap> {
    const head = await bytes(0, 65_535);
    const order = String.fromCharCode(head[0]!, head[1]!);
    if (order !== 'II' && order !== 'MM') throw new Error('not a TIFF');
    const little = order === 'II';
    const v = viewOf(head);
    const big = v.getUint16(2, little) === 43;
    const whole = (view: DataView, at: number): number => (big ? Number(view.getBigUint64(at, little)) : view.getUint32(at, little));
    let at = whole(v, big ? 8 : 4);
    // A file need not keep its list of tags at its beginning.
    const wantFrom = at;
    const directory = at + 20_000 <= head.length ? head : await bytes(at, at + 20_000);
    const base = directory === head ? 0 : wantFrom;
    const d = viewOf(directory);
    at -= base;
    const count = big ? Number(d.getBigUint64(at, little)) : d.getUint16(at, little);
    at += big ? 8 : 2;
    const size = big ? 20 : 12;
    const tags = new Map<number, readonly number[]>();
    for (let i = 0; i < count; i++, at += size) {
      const [tag, type] = [d.getUint16(at, little), d.getUint16(at + 2, little)];
      const kind = KINDS[type];
      if (!kind) continue;
      const n = whole(d, at + 4);
      const inline = at + (big ? 12 : 8);
      let [view, start] = [d, inline];
      if (n * kind[0] > (big ? 8 : 4)) {
        const far = whole(d, inline);
        const long = n * kind[0];
        if (far + long <= head.length) [view, start] = [v, far];
        else [view, start] = [viewOf(await bytes(far, far + long - 1)), 0];
      }
      tags.set(tag, Array.from({ length: n }, (_, k) => kind[1](view, start + k * kind[0], little)));
    }
    return new HeightMap(bytes, little, tags);
  }

  /** One tile as heights, or undefined where the file has left it out. */
  private async read(tx: number, ty: number): Promise<Float32Array | undefined> {
    const [tw, full] = this.tile;
    // The last strip of a map ends where the map does; a tile is always whole.
    const th = tw === this.wide ? Math.min(full, this.high - ty * full) : full;
    const k = ty * Math.ceil(this.wide / tw) + tx;
    const [at, long] = [this.at[k]!, this.long[k]!];
    if (!long) return undefined;
    const raw = await this.bytes(at, at + long - 1);
    let data: Uint8Array;
    if (this.packed === 1) data = raw.slice();
    else if (this.packed === 5) data = lzw(raw).slice();
    else if (this.packed === 8 || this.packed === 32946) data = new Uint8Array(inflateSync(raw));
    else if (this.packed === 50000) data = new Uint8Array(zstdDecompressSync(raw));
    else throw new Error(`tiles packed in a way this tool does not know (${this.packed})`);
    const each = this.bits / 8;
    const [n, row] = [tw * th, tw * each];
    if (data.length < n * each) throw new Error('a tile is too short');
    const out = new Float32Array(n);
    const v = viewOf(data);
    let little = this.little;
    if (this.predictor === 3) {
      // The bytes of a row stand sorted, the highest of all numbers first, each as its difference from the one before.
      const line = new Uint8Array(row);
      for (let y = 0; y < th; y++) {
        const from = y * row;
        for (let x = 1; x < row; x++) data[from + x] = (data[from + x]! + data[from + x - 1]!) & 255;
        line.set(data.subarray(from, from + row));
        for (let x = 0; x < tw; x++) for (let b = 0; b < each; b++) data[from + x * each + b] = line[b * tw + x]!;
      }
      little = false;
    } else if (this.predictor === 2) {
      for (let y = 0; y < th; y++) {
        let sum = 0;
        for (let x = 0; x < tw; x++) {
          const p = (y * tw + x) * each;
          if (each === 4) v.setUint32(p, (sum = (sum + v.getUint32(p, little)) >>> 0), little);
          else if (each === 2) v.setUint16(p, (sum = (sum + v.getUint16(p, little)) & 65_535), little);
          else throw new Error(`a predictor over ${this.bits} bits`);
        }
      }
    }
    this.numbers(v, little, out);
    return out;
  }

  /** The heights that stand one after the other in `v`. */
  private numbers(v: DataView, little: boolean, out: Float32Array): void {
    const each = this.bits / 8;
    for (let k = 0; k < out.length; k++) {
      const p = k * each;
      out[k] = this.format === 3 ? (each === 8 ? v.getFloat64(p, little) : v.getFloat32(p, little)) : each === 4 ? (this.format === 2 ? v.getInt32(p, little) : v.getUint32(p, little)) : this.format === 2 ? v.getInt16(p, little) : v.getUint16(p, little);
      if (out[k] === Math.fround(this.nothing)) out[k] = NaN;
    }
  }

  /** A piece of one row of a map that lies in unpacked strips: a strip goes round the whole planet, and only this much of it is asked for. */
  private async row(j: number, from: number, to: number): Promise<Float32Array> {
    const each = this.bits / 8;
    const at = this.at[Math.floor(j / this.tile[1])]! + ((j % this.tile[1]) * this.wide + from) * each;
    const out = new Float32Array(to - from);
    this.numbers(viewOf(await this.bytes(at, at + out.length * each - 1)), this.little, out);
    return out;
  }

  /** The heights of the square that reaches `half` metres to every side of a place. */
  async window(east: number, north: number, half: number): Promise<HeightWindow> {
    const { res, tile: [tw, th] } = this;
    const from = (v: number): number => Math.floor(v / res + 1e-6);
    const [i0, j0] = [from(east - half - this.west), from(this.north - north - half)];
    const side = Math.round((2 * half) / res);
    const h = new Float32Array(side * side).fill(NaN);
    if (tw === this.wide && this.packed === 1) {
      const [a, b] = [Math.max(0, i0), Math.min(this.wide, i0 + side)];
      const rows = Array.from({ length: side }, (_, j) => j0 + j).filter((j) => j >= 0 && j < this.high && b > a);
      const work = async (): Promise<void> => {
        for (let j = rows.pop(); j !== undefined; j = rows.pop()) h.set(await this.row(j, a, b), (j - j0) * side + a - i0);
      };
      await Promise.all(Array.from({ length: 12 }, work));
      return { res, west: this.west + i0 * res, north: this.north - j0 * res, wide: side, high: side, h };
    }
    const jobs: [number, number][] = [];
    for (let ty = Math.floor(Math.max(0, j0) / th); ty * th < Math.min(this.high, j0 + side); ty++)
      for (let tx = Math.floor(Math.max(0, i0) / tw); tx * tw < Math.min(this.wide, i0 + side); tx++) jobs.push([tx, ty]);
    const work = async (): Promise<void> => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const [tx, ty] = job;
        const t = await this.read(tx, ty);
        if (!t) continue;
        for (let j = Math.max(j0, ty * th); j < Math.min(j0 + side, (ty + 1) * th, this.high); j++)
          for (let i = Math.max(i0, tx * tw); i < Math.min(i0 + side, (tx + 1) * tw, this.wide); i++) h[(j - j0) * side + i - i0] = t[(j - ty * th) * tw + i - tx * tw]!;
      }
    };
    // Four at a time: these are public servers.
    await Promise.all([work(), work(), work(), work()]);
    return { res, west: this.west + i0 * res, north: this.north - j0 * res, wide: side, high: side, h };
  }
}

/** The height at a place of the map's projection, smooth between the squares' middles; it stays level beyond the edge. */
export function heightIn(w: HeightWindow, east: number, north: number): number {
  const x = Math.min(w.wide - 1.001, Math.max(0, (east - w.west) / w.res - 0.5));
  const y = Math.min(w.high - 1.001, Math.max(0, (w.north - north) / w.res - 0.5));
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [a, b] = [x - i, y - j];
  const o = j * w.wide + i;
  return (w.h[o]! * (1 - a) + w.h[o + 1]! * a) * (1 - b) + (w.h[o + w.wide]! * (1 - a) + w.h[o + w.wide + 1]! * a) * b;
}
