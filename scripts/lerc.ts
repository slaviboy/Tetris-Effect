/**
 * Reads a tile of heights packed with LERC, "limited error raster compression", in its first version
 * ("CntZImage"): that is how map servers hand out their terrain. A tile is cut into small blocks; each
 * holds plain numbers, one number for all of it, or whole steps above its lowest value in as few bits as
 * they need. What the tile does not know comes as NaN.
 *
 * `scripts/rio-data.ts` reads the laser-measured ground of Rio de Janeiro with it; `lerc.test.ts` holds it.
 */
export interface Tile {
  readonly wide: number;
  readonly high: number;
  readonly h: Float32Array;
}

const MARK = 'CntZImage ';

/** `count` numbers of `bits` bits, packed from the highest bit of every four bytes on. */
function unpack(bytes: Uint8Array, bits: number, count: number): Uint32Array {
  const words = new Uint32Array(Math.ceil(bytes.length / 4));
  new Uint8Array(words.buffer).set(bytes);
  // The last word is written without its empty bytes: what is there stands at its lower end.
  const lost = words.length * 4 - bytes.length;
  if (lost > 0) words[words.length - 1]! <<= 8 * lost;
  const out = new Uint32Array(count);
  const mask = bits === 32 ? 0xffffffff : 2 ** bits - 1;
  let [word, left] = [0, 32];
  for (let i = 0; i < count; i++) {
    if (bits === 0) continue;
    if (left >= bits) {
      out[i] = (words[word]! >>> (left - bits)) & mask;
      left -= bits;
    } else {
      const missing = bits - left;
      const high = left === 0 ? 0 : (words[word]! & (2 ** left - 1)) * 2 ** missing;
      word++;
      left = 32 - missing;
      out[i] = high + (words[word]! >>> left);
    }
  }
  return out;
}

export function readLerc(file: Uint8Array): Tile {
  if (new TextDecoder('latin1').decode(file.subarray(0, MARK.length)) !== MARK) throw new Error('this is no tile of LERC 1');
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let at = MARK.length;
  const int = (): number => view.getInt32((at += 4) - 4, true);
  const float = (): number => view.getFloat32((at += 4) - 4, true);
  // The version of the writer and the kind of picture say nothing that is needed here.
  at += 8;
  const [high, wide] = [int(), int()];
  const step = 2 * view.getFloat64(at, true);
  at += 8;

  // Which points are known: a row of bits in runs; nothing at all when all of them are, or none.
  const [, , maskBytes, maskMost] = [int(), int(), int(), float()];
  const known = new Uint8Array(wide * high).fill(maskBytes === 0 && maskMost > 0 ? 1 : 0);
  if (maskBytes > 0) {
    const bits = new Uint8Array(Math.ceil((wide * high) / 8));
    const end = at + maskBytes;
    for (let o = 0; at < end; ) {
      const run = view.getInt16(at, true);
      at += 2;
      if (run === -32768) break;
      if (run > 0) for (let i = 0; i < run; i++) bits[o++] = file[at++]!;
      else {
        bits.fill(file[at++]!, o, o - run);
        o -= run;
      }
    }
    at = end;
    for (let i = 0; i < known.length; i++) known[i] = (bits[i >> 3]! >> (7 - (i & 7))) & 1;
  }

  const [down, across] = [int(), int()];
  at += 4;
  const most = float();
  const h = new Float32Array(wide * high).fill(NaN);
  const [tall, broad] = [Math.floor(high / down), Math.floor(wide / across)];
  // The blocks that the size does not divide into stand at the right and at the lower edge, smaller than the others.
  for (let y0 = 0; y0 < high; y0 += tall)
    for (let x0 = 0; x0 < wide; x0 += broad) {
      const [y1, x1] = [Math.min(high, y0 + tall), Math.min(wide, x0 + broad)];
      const places: number[] = [];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (known[y * wide + x]) places.push(y * wide + x);
      const head = file[at++]!;
      const kind = head & 63;
      if (kind === 2) {
        for (const p of places) h[p] = 0;
        continue;
      }
      if (kind === 0) {
        for (const p of places) h[p] = float();
        continue;
      }
      if (kind !== 1 && kind !== 3) throw new Error(`a block of a kind that LERC 1 does not have (${kind})`);
      const size = head >> 6;
      const low = size === 0 ? view.getFloat32(at, true) : size === 1 ? view.getInt16(at, true) : view.getInt8(at);
      at += size === 0 ? 4 : size === 1 ? 2 : 1;
      if (kind === 3) {
        for (const p of places) h[p] = low;
        continue;
      }
      const packed = file[at++]!;
      const bits = packed & 63;
      const wideCount = packed >> 6;
      const count = wideCount === 0 ? view.getUint32(at, true) : wideCount === 1 ? view.getUint16(at, true) : view.getUint8(at);
      at += wideCount === 0 ? 4 : wideCount === 1 ? 2 : 1;
      const long = Math.ceil((count * bits) / 8);
      const steps = unpack(file.subarray(at, at + long), bits, count);
      at += long;
      if (count !== places.length) throw new Error(`a block says ${count} points where ${places.length} are known`);
      for (let i = 0; i < count; i++) h[places[i]!] = Math.min(most, low + steps[i]! * step);
    }
  return { wide, high, h };
}
