/**
 * The two drone scans of the Wall at Wulonggou for `build-watch.ts`, as they were measured: metres east and
 * north of the middle of the larger one, heights above the sea (the file's own numbers, without the matrices
 * that turn it upright for a viewer). Pieces are cut out of them, and a piece of the Wall can be laid along
 * another line.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCANS } from './scan.ts';
import type { Spot } from './watch-shape.ts';

/** A heap of triangles with its places in one picture. */
export interface Piece {
  readonly place: Float32Array;
  readonly uv: Float32Array;
  readonly index: Uint32Array;
  readonly picture: string;
}

/** The detailed scan of the tower lies this far from the same tower in the larger scan (metres east, north, up). */
export const TOWER_SHIFT = [-38, 25.75, -0.12] as const;

interface Accessor {
  readonly bufferView: number;
  readonly byteOffset?: number;
  readonly componentType: number;
  readonly count: number;
}
interface File {
  readonly buffers: readonly { uri: string }[];
  readonly bufferViews: readonly { buffer: number; byteOffset?: number; byteStride?: number }[];
  readonly accessors: readonly Accessor[];
  readonly images: readonly { uri: string }[];
  readonly textures: readonly { source: number }[];
  readonly materials: readonly { pbrMetallicRoughness?: { baseColorTexture?: { index: number } }; extensions?: { KHR_materials_pbrSpecularGlossiness?: { diffuseTexture: { index: number } } } }[];
  readonly meshes: readonly { primitives: readonly { attributes: Readonly<Record<string, number>>; indices: number; material: number }[] }[];
}

export function readPieces(name: 'wall-tower' | 'wall-stretch', shift: readonly [number, number, number] | readonly number[] = [0, 0, 0]): Piece[] {
  const folder = join(SCANS, name, 'gltf');
  const file = JSON.parse(readFileSync(join(folder, 'scene.gltf'), 'utf8')) as File;
  const bytes = file.buffers.map((b) => readFileSync(join(folder, b.uri)));
  const numbers = (id: number, size: number): Float32Array | Uint32Array => {
    const a = file.accessors[id]!;
    const v = file.bufferViews[a.bufferView]!;
    const b = bytes[v.buffer]!;
    const at = b.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    if (a.componentType === 5123) return Uint32Array.from(new Uint16Array(b.buffer.slice(at, at + a.count * 2)));
    if (a.componentType === 5125) return new Uint32Array(b.buffer.slice(at, at + a.count * 4));
    const step = (v.byteStride ?? size * 4) / 4;
    const all = new Float32Array(b.buffer.slice(at, at + ((a.count - 1) * step + size) * 4));
    if (step === size) return all;
    const out = new Float32Array(a.count * size);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < size; c++) out[k * size + c] = all[k * step + c]!;
    return out;
  };
  return file.meshes.flatMap((m) =>
    m.primitives.map((p): Piece => {
      const material = file.materials[p.material]!;
      const texture = material.pbrMetallicRoughness?.baseColorTexture ?? material.extensions!.KHR_materials_pbrSpecularGlossiness!.diffuseTexture;
      const place = numbers(p.attributes['POSITION']!, 3) as Float32Array;
      for (let k = 0; k < place.length; k++) place[k] = place[k]! + shift[k % 3]!;
      return { place, uv: numbers(p.attributes['TEXCOORD_0']!, 2) as Float32Array, index: numbers(p.indices, 1) as Uint32Array, picture: join(folder, file.images[file.textures[texture.index]!.source]!.uri) };
    }),
  );
}

/** The triangles of a piece of which all three corners are to be kept, and only their points. */
export function cutOut(piece: Piece, keep: (x: number, y: number, z: number) => boolean): Piece {
  const n = piece.place.length / 3;
  const own = new Uint8Array(n);
  for (let k = 0; k < n; k++) own[k] = keep(piece.place[k * 3]!, piece.place[k * 3 + 1]!, piece.place[k * 3 + 2]!) ? 1 : 0;
  const fresh = new Int32Array(n).fill(-1);
  const index: number[] = [];
  let many = 0;
  for (let t = 0; t < piece.index.length; t += 3) {
    const corners = [piece.index[t]!, piece.index[t + 1]!, piece.index[t + 2]!];
    if (!corners.every((c) => own[c])) continue;
    for (const c of corners) {
      if (fresh[c]! < 0) fresh[c] = many++;
      index.push(fresh[c]!);
    }
  }
  const [place, uv] = [new Float32Array(many * 3), new Float32Array(many * 2)];
  fresh.forEach((to, k) => {
    if (to < 0) return;
    place.set(piece.place.subarray(k * 3, k * 3 + 3), to * 3);
    uv.set(piece.uv.subarray(k * 2, k * 2 + 2), to * 2);
  });
  return { place, uv, index: Uint32Array.from(index), picture: piece.picture };
}

/** A line on the map with a height at every point: what a piece of the Wall is laid along. */
export class Track {
  readonly points: readonly Spot[];
  readonly high: readonly number[];
  readonly along: readonly number[];

  constructor(points: readonly Spot[], high: readonly number[]) {
    this.points = points;
    this.high = high;
    const along = [0];
    for (let k = 1; k < points.length; k++) along.push(along[k - 1]! + Math.hypot(points[k]![0] - points[k - 1]![0], points[k]![1] - points[k - 1]![1]));
    this.along = along;
  }

  get long(): number {
    return this.along[this.along.length - 1]!;
  }

  /** Where a place lies: metres along the line, metres to its left, metres over it. */
  of(x: number, y: number, z: number): readonly [along: number, left: number, over: number] {
    let [best, at, side, high] = [Infinity, 0, 0, 0];
    for (let k = 1; k < this.points.length; k++) {
      const [a, b] = [this.points[k - 1]!, this.points[k]!];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const long = Math.hypot(dx, dy);
      const share = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (long * long)));
      const far = Math.hypot(x - a[0] - dx * share, y - a[1] - dy * share);
      if (far >= best) continue;
      best = far;
      at = this.along[k - 1]! + long * share;
      side = ((y - a[1]) * dx - (x - a[0]) * dy) / long;
      high = this.high[k - 1]! + (this.high[k]! - this.high[k - 1]!) * share;
    }
    return [at, side, z - high];
  }

  /** The place that lies so far along the line, to its left and over it. The way across is the middle of two bends. */
  at(along: number, left: number, over: number): readonly [x: number, y: number, z: number] {
    let [low, top] = [1, this.points.length - 1];
    while (low < top) {
      const half = (low + top) >> 1;
      if (this.along[half]! < along) low = half + 1;
      else top = half;
    }
    const k = low;
    const [a, b] = [this.points[k - 1]!, this.points[k]!];
    const share = (along - this.along[k - 1]!) / (this.along[k]! - this.along[k - 1]!);
    const way = (i: number): Spot => {
      const [p, q] = [this.points[Math.max(0, i - 1)]!, this.points[Math.min(this.points.length - 1, i + 1)]!];
      const far = Math.hypot(q[0] - p[0], q[1] - p[1]);
      return [(q[0] - p[0]) / far, (q[1] - p[1]) / far];
    };
    const [u, v] = [way(k - 1), way(k)];
    const [dx, dy] = [u[0] + (v[0] - u[0]) * share, u[1] + (v[1] - u[1]) * share];
    const one = Math.hypot(dx, dy);
    return [a[0] + (b[0] - a[0]) * share - (dy / one) * left, a[1] + (b[1] - a[1]) * share + (dx / one) * left, this.high[k - 1]! + (this.high[k]! - this.high[k - 1]!) * share + over];
  }
}
