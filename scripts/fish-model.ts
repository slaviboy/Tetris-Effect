/**
 * Turns the scan of a real fish into light bodies for a shoal: a few dozen or a few hundred triangles
 * instead of half a million, with the fish's own picture on them.
 *
 *   node scripts/fish-model.ts <name> [--from <scene.gltf>] [--without <material,...>] [--head -x|+x]
 *     [--rings 22,9,5] [--ribs 6,3,2] [--picture 640] [--as <name>]
 *
 * The usual simplifier tears a photographed scan apart: its picture is cut into hundreds of scraps.
 * But a fish is flat, so this looks at it from its two sides instead. It takes the colour and the
 * depth of every place of both flanks, lays rings along the body as thick as the scan is there, and
 * puts the two pictures on them; the fins, which have hardly any thickness, become one sheet through
 * the middle, cut out by the picture's own outline. Where the back and the belly run is read off
 * where the fish begins to be thicker than a fin.
 *
 * It reads assets/external/sketchfab/<name>/gltf/scene.gltf (fetch-sketchfab.ts --source-only) and
 * writes content/shared/creatures/<name>.glb with the nodes `near`, `middle`, `far`, one for each
 * number of rings. The fish is one unit long, looks along -z with its back up, and carries for every
 * corner in `_FISH` how far along it lies (0 snout, 1 end of the tail), what it is part of (0 body,
 * 1 the sheet of its fins) and how high on the flank (-1 belly, 1 back). `fishBody` in
 * src/rendering/environments/components/fishBody.ts reads it.
 */
import { statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Document, NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { Matrix4, Vector3 } from 'three';

/** What a side of the fish looks like from outside: a picture as wide as the fish is long. */
export interface Side {
  readonly width: number;
  readonly height: number;
  /** Red, green, blue and whether there is any fish (0 or 255). */
  readonly color: Uint8Array;
  /** How far from the middle plane the nearest surface is, in body lengths; NaN where there is none. */
  readonly depth: Float32Array;
}

/** A corner list with its picture. Positions are the fish's own: x to its right, y up, z from the snout (-0.5) to the tail (0.5). */
export interface Skin {
  readonly positions: ArrayLike<number>;
  readonly uvs: ArrayLike<number>;
  readonly index: ArrayLike<number>;
  readonly picture: { readonly width: number; readonly height: number; readonly channels: number; readonly data: Uint8Array };
}

/** Looks at the fish from its right (`way` 1) or its left (-1). `low` and `high` are the lowest and highest y in the picture. */
export function seenFrom(skins: readonly Skin[], way: 1 | -1, width: number, low: number, high: number): Side {
  const height = Math.max(1, Math.round((high - low) * width));
  const color = new Uint8Array(width * height * 4);
  const depth = new Float32Array(width * height).fill(NaN);
  for (const s of skins) {
    const { width: tw, height: th, channels, data } = s.picture;
    for (let t = 0; t + 2 < s.index.length; t += 3) {
      const c = [0, 1, 2].map((k) => {
        const i = s.index[t + k]!;
        return { x: (s.positions[i * 3 + 2]! + 0.5) * width, y: (high - s.positions[i * 3 + 1]!) * width, d: way * s.positions[i * 3]!, u: s.uvs[i * 2]!, v: s.uvs[i * 2 + 1]! };
      });
      const [a, b, e] = c as [(typeof c)[0], (typeof c)[0], (typeof c)[0]];
      const area = (b.x - a.x) * (e.y - a.y) - (e.x - a.x) * (b.y - a.y);
      if (Math.abs(area) < 1e-12) continue;
      const [x0, x1] = [Math.max(0, Math.ceil(Math.min(a.x, b.x, e.x) - 0.5)), Math.min(width - 1, Math.floor(Math.max(a.x, b.x, e.x) - 0.5))];
      const [y0, y1] = [Math.max(0, Math.ceil(Math.min(a.y, b.y, e.y) - 0.5)), Math.min(height - 1, Math.floor(Math.max(a.y, b.y, e.y) - 0.5))];
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const [px, py] = [x + 0.5, y + 0.5];
          const wb = ((px - a.x) * (e.y - a.y) - (e.x - a.x) * (py - a.y)) / area;
          const we = ((b.x - a.x) * (py - a.y) - (px - a.x) * (b.y - a.y)) / area;
          const wa = 1 - wb - we;
          if (wa < -1e-9 || wb < -1e-9 || we < -1e-9) continue;
          const d = a.d * wa + b.d * wb + e.d * we;
          const o = y * width + x;
          if (!(Number.isNaN(depth[o]!) || d > depth[o]!)) continue;
          depth[o] = d;
          const u = a.u * wa + b.u * wb + e.u * we;
          const v = a.v * wa + b.v * wb + e.v * we;
          const tx = Math.min(tw - 1, Math.floor((u - Math.floor(u)) * tw));
          const ty = Math.min(th - 1, Math.floor((v - Math.floor(v)) * th));
          const from = (ty * tw + tx) * channels;
          for (let k = 0; k < 3; k++) color[o * 4 + k] = data[from + Math.min(k, channels - 1)]!;
          color[o * 4 + 3] = 255;
        }
      }
    }
  }
  return { width, height, color, depth };
}

/** Where belly and back run along the fish (row numbers of the picture, NaN behind the body's end), and where its body ends. */
export interface Outline {
  readonly top: Float32Array;
  readonly bottom: Float32Array;
  readonly end: number;
}

/** The part of each column that is thicker than a fin: the longest such run, smoothed along the fish. */
export function bodyOutline(right: Side, left: Side, fin = 0.014, least = 0.03): Outline {
  const { width, height } = right;
  const top = new Float32Array(width).fill(NaN);
  const bottom = new Float32Array(width).fill(NaN);
  const thick = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    let [best, from] = [0, -1];
    for (let y = 0; y <= height; y++) {
      const o = y * width + x;
      const d = y < height ? right.depth[o]! + left.depth[o]! : NaN;
      if (d > fin) {
        if (from < 0) from = y;
        thick[x] = Math.max(thick[x]!, d);
      } else if (from >= 0) {
        if (y - from > best) {
          best = y - from;
          top[x] = from;
          bottom[x] = y;
        }
        from = -1;
      }
    }
  }
  // The body ends where it is last as thick as `least` says.
  let end = width;
  while (end > 1 && !(thick[end - 1]! > least)) end--;
  const reach = Math.max(1, Math.round(width * 0.012));
  const smooth = (v: Float32Array): Float32Array => v.map((_, x) => {
    if (x >= end) return NaN;
    let [sum, n] = [0, 0];
    for (let i = Math.max(0, x - reach); i <= Math.min(end - 1, x + reach); i++) if (!Number.isNaN(v[i]!)) [sum, n] = [sum + v[i]!, n + 1];
    return n > 0 ? sum / n : NaN;
  });
  return { top: smooth(top), bottom: smooth(bottom), end };
}

export interface Mold {
  readonly positions: number[];
  readonly normals: number[];
  readonly uvs: number[];
  readonly fish: number[];
  readonly index: number[];
}

/** Rings along the body with ribs from belly to back on either flank, and the sheet of its fins. `u` runs along the fish; the right flank has the upper half of the picture. */
export function moldFish(right: Side, left: Side, line: Outline, rings: number, ribs: number, high: number): Mold {
  const { width, height } = right;
  const out: Mold = { positions: [], normals: [], uvs: [], fish: [], index: [] };
  const yOf = (row: number): number => high - row / width;
  /** The surface's distance from the middle plane about a place, the mean over a few points of the scan. */
  const depthAt = (s: Side, col: number, row: number): number => {
    let [sum, n] = [0, 0];
    const r = Math.max(1, Math.round(width / 260));
    for (let y = Math.round(row) - r; y <= Math.round(row) + r; y++)
      for (let x = Math.round(col) - r; x <= Math.round(col) + r; x++) {
        const d = x >= 0 && y >= 0 && x < width && y < height ? s.depth[y * width + x]! : NaN;
        if (!Number.isNaN(d)) [sum, n] = [sum + d, n + 1];
      }
    return n > 0 ? sum / n : 0;
  };
  const push = (x: number, row: number, col: number, side: 1 | -1, part: number, h: number): number => {
    const at = out.positions.length / 3;
    out.positions.push(x, yOf(row), col / width - 0.5);
    out.normals.push(0, 0, 0);
    out.uvs.push(col / width, ((side > 0 ? 0 : height) + row) / (2 * height));
    out.fish.push(col / width, part, h);
    return at;
  };
  // Rings lie closer where the snout is round.
  const cols = Array.from({ length: rings + 1 }, (_, i) => Math.min(line.end - 1, 1 + (line.end - 2) * (i / rings) ** 1.3));
  const middle = cols.map((c) => {
    const [t, b] = [line.top[Math.round(c)]!, line.bottom[Math.round(c)]!];
    const row = (t + b) / 2;
    return (depthAt(right, c, row) - depthAt(left, c, row)) / 2;
  });
  /** The flank's own depth at a ring: a fin that stands off it covers few rows, and must not make it bulge. */
  const flank = (s: Side, col: number, t: number, b: number): number => {
    const all: number[] = [];
    for (let y = Math.ceil(t); y < b; y++) all.push(depthAt(s, col, y));
    all.sort((p, q) => p - q);
    return (all[Math.floor(all.length * 0.75)] ?? 0) * 1.1;
  };
  for (const side of [1, -1] as const) {
    const s = side > 0 ? right : left;
    const first = out.positions.length / 3;
    cols.forEach((c, i) => {
      const [t, b] = [line.top[Math.round(c)]!, line.bottom[Math.round(c)]!];
      const most = flank(s, c, t, b);
      for (let j = 0; j <= ribs; j++) {
        // Even steps round the flank, not up it: the ribs lie closer where it turns over.
        const h = -Math.cos((j / ribs) * Math.PI);
        const row = (t + b) / 2 - (h * (b - t)) / 2;
        // It closes along back and belly, at the snout and where the tail begins.
        const edge = j === 0 || j === ribs || i === 0 || i === rings;
        push(edge ? middle[i]! : side * Math.max(Math.min(depthAt(s, c, row), most), side * middle[i]!), row, c, side, 0, h);
      }
    });
    for (let i = 0; i < rings; i++)
      for (let j = 0; j < ribs; j++) {
        const a = first + i * (ribs + 1) + j;
        const [b, c, d] = [a + 1, a + ribs + 1, a + ribs + 2];
        // Seen from outside the corners go round to the left on either flank.
        out.index.push(...(side > 0 ? [a, b, c, c, b, d] : [a, c, b, b, c, d]));
      }
  }
  // Corners at one place share the way they face: the flanks run into each other along back and belly.
  const facing = new Map<string, Vector3>();
  const key = (i: number): string => [0, 1, 2].map((k) => Math.round(out.positions[i * 3 + k]! * 1e5)).join();
  const p = (i: number): Vector3 => new Vector3().fromArray(out.positions, i * 3);
  for (let i = 0; i < out.index.length; i += 3) {
    const [a, b, c] = [out.index[i]!, out.index[i + 1]!, out.index[i + 2]!];
    const n = p(b).sub(p(a)).cross(p(c).sub(p(a)));
    for (const v of [a, b, c]) facing.set(key(v), (facing.get(key(v)) ?? new Vector3()).add(n));
  }
  for (let i = 0; i < out.positions.length / 3; i++) {
    const n = (facing.get(key(i)) ?? new Vector3()).clone();
    // Where two flanks lie flat on each other they cancel out: there it is an edge, facing up or down and away from the middle.
    if (n.lengthSq() < 1e-16) n.set(0, out.fish[i * 3 + 2]!, out.fish[i * 3]! < 0.5 ? -1 : 1);
    n.normalize().toArray(out.normals, i * 3);
  }
  // The fins: a strip through the middle, as high as there is any fish between one step and the next.
  const steps = Math.max(6, Math.round(rings * 0.8));
  const edges = Array.from({ length: steps + 1 }, (_, i) => Math.round(((width - 1) * i) / steps));
  const span = edges.slice(1).map((to, i) => {
    let [low, high1] = [-1, height];
    for (let x = edges[i]!; x <= to; x++) for (let y = 0; y < height; y++) if (right.color[(y * width + x) * 4 + 3]! > 0 || left.color[(y * width + x) * 4 + 3]! > 0) [low, high1] = [Math.max(low, y), Math.min(high1, y)];
    return { low: low + 1, high: high1 };
  });
  const mid = (col: number): number => {
    let k = 0;
    while (k < cols.length - 2 && cols[k + 1]! < col) k++;
    const t = Math.min(1, Math.max(0, (col - cols[k]!) / Math.max(1e-6, cols[k + 1]! - cols[k]!)));
    return middle[k]! + (middle[k + 1]! - middle[k]!) * t;
  };
  const from = out.positions.length / 3;
  edges.forEach((c, i) => {
    const near = [span[i - 1], span[i]].filter((s) => s !== undefined);
    const [low, up] = [Math.max(...near.map((s) => s.low)), Math.min(...near.map((s) => s.high))];
    push(mid(c), low, c, 1, 1, 0);
    push(mid(c), up, c, 1, 1, 0);
  });
  for (let i = from; i < out.positions.length / 3; i++) out.normals.splice(i * 3, 3, 1, 0, 0);
  for (let i = 0; i < steps; i++) out.index.push(from + i * 2, from + i * 2 + 1, from + i * 2 + 2, from + i * 2 + 2, from + i * 2 + 1, from + i * 2 + 3);
  return out;
}

/** Lets the colours run out over the edge of the fish, so that no dark rim shows where the picture is drawn small. */
export function bleed(color: Uint8Array, width: number, height: number, steps: number): Uint8Array {
  const out = Uint8Array.from(color);
  const known = new Uint8Array(width * height).map((_, i) => (color[i * 4 + 3]! > 0 ? 1 : 0));
  for (let n = 0; n < steps; n++) {
    const next: [number, number[]][] = [];
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const o = y * width + x;
        if (known[o]) continue;
        const sum = [0, 0, 0];
        let k = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const [ax, ay] = [x + dx, y + dy];
          if (ax < 0 || ay < 0 || ax >= width || ay >= height || !known[ay * width + ax]) continue;
          for (let c = 0; c < 3; c++) sum[c]! += out[(ay * width + ax) * 4 + c]!;
          k++;
        }
        if (k > 0) next.push([o, sum.map((s) => s / k)]);
      }
    if (next.length === 0) break;
    for (const [o, c] of next) {
      known[o] = 1;
      for (let k = 0; k < 3; k++) out[o * 4 + k] = c[k]!;
    }
  }
  return out;
}

async function main(): Promise<void> {
  const ROOT = resolve(import.meta.dirname, '..');
  const opt = (flag: string, def: string): string => {
    const i = process.argv.indexOf(flag);
    return i >= 0 ? (process.argv[i + 1] ?? def) : def;
  };
  const name = process.argv[2];
  if (!name || name.startsWith('--')) {
    console.error('usage: node scripts/fish-model.ts <name> [--from <scene.gltf>] [--without <material,...>] [--head -x|+x] [--rings 22,9,5] [--ribs 6,3,2] [--picture 640] [--as <name>]');
    process.exit(1);
  }
  const source = resolve(ROOT, opt('--from', `assets/external/sketchfab/${name}/gltf/scene.gltf`));
  const target = resolve(ROOT, 'content/shared/creatures', `${opt('--as', name)}.glb`);
  const without = opt('--without', '').split(',').filter(Boolean);
  const head = opt('--head', '-x') === '+x' ? 1 : -1;
  const rings = opt('--rings', '22,9,5').split(',').map(Number);
  const ribs = opt('--ribs', '6,3,2').split(',').map(Number);
  const picture = Number(opt('--picture', '640'));
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const doc = await io.read(source);

  const raw: { at: number[]; uvs: number[]; index: number[]; picture: Skin['picture'] }[] = [];
  const pictures = new Map<unknown, Skin['picture']>();
  const v = new Vector3();
  const visit = async (node: Node): Promise<void> => {
    const m = new Matrix4().fromArray(node.getWorldMatrix());
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      const material = prim.getMaterial();
      if (material && without.includes(material.getName())) continue;
      const image = material?.getBaseColorTexture();
      const [position, uv, list] = [prim.getAttribute('POSITION')!, prim.getAttribute('TEXCOORD_0'), prim.getIndices()];
      if (!image || !uv) continue;
      let pic = pictures.get(image);
      if (!pic) {
        const { data, info } = await sharp(Buffer.from(image.getImage()!)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        pic = { width: info.width, height: info.height, channels: info.channels, data };
        pictures.set(image, pic);
      }
      const part = { at: [] as number[], uvs: [] as number[], index: [] as number[], picture: pic };
      for (let i = 0; i < position.getCount(); i++) {
        v.fromArray(position.getElement(i, [])).applyMatrix4(m);
        part.at.push(v.x, v.y, v.z);
        part.uvs.push(...uv.getElement(i, []));
      }
      for (let i = 0; i < (list ? list.getCount() : position.getCount()); i++) part.index.push(list ? list.getScalar(i) : i);
      raw.push(part);
    }
  };
  for (const node of doc.getRoot().listNodes()) await visit(node);
  if (raw.length === 0) throw new Error(`nothing with a picture on it in ${dirname(source)}`);

  // Into the fish's own space: one unit long, looking along -z, its back up.
  const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const r of raw) for (let i = 0; i < r.at.length; i++) [box.min[i % 3], box.max[i % 3]] = [Math.min(box.min[i % 3]!, r.at[i]!), Math.max(box.max[i % 3]!, r.at[i]!)];
  const long = box.max[0]! - box.min[0]!;
  const centre = [0, 1, 2].map((k) => (box.min[k]! + box.max[k]!) / 2) as [number, number, number];
  const skins: Skin[] = raw.map((r) => {
    const positions = new Float32Array(r.at.length);
    for (let i = 0; i < r.at.length; i += 3) {
      const [x, y, z] = [r.at[i]! - centre[0], r.at[i + 1]! - centre[1], r.at[i + 2]! - centre[2]];
      positions.set([(head * z) / long, y / long, (-head * x) / long], i);
    }
    return { positions, uvs: r.uvs, index: r.index, picture: r.picture };
  });
  const half = (box.max[1]! - box.min[1]!) / long / 2 + 0.012;
  const fine = picture * 3;
  const right = seenFrom(skins, 1, fine, -half, half);
  const left = seenFrom(skins, -1, fine, -half, half);
  const line = bodyOutline(right, left);
  console.log(`${name}: ${raw.reduce((n, r) => n + r.index.length / 3, 0)} triangles, body ends at ${((line.end / fine) * 100).toFixed(0)} % of its length`);

  const out = new Document();
  const buffer = out.createBuffer();
  const scene = out.createScene(name);
  const row = picture * 1;
  const tall = Math.round((right.height / right.width) * row);
  const side = async (s: Side): Promise<Buffer> => {
    const full = bleed(s.color, s.width, s.height, 14);
    const rgb = Buffer.alloc(s.width * s.height * 3);
    const alpha = Buffer.alloc(s.width * s.height);
    for (let i = 0; i < alpha.length; i++) {
      full.subarray(i * 4, i * 4 + 3).forEach((c, k) => (rgb[i * 3 + k] = c));
      alpha[i] = s.color[i * 4 + 3]!;
    }
    // Colour and outline are made smaller apart from each other: the emptiness round the fish has no say in its colour.
    const small = await sharp(rgb, { raw: { width: s.width, height: s.height, channels: 3 } }).resize(row, tall, { fit: 'fill' }).raw().toBuffer();
    const cut = await sharp(alpha, { raw: { width: s.width, height: s.height, channels: 1 } }).resize(row, tall, { fit: 'fill' }).toColourspace('b-w').raw().toBuffer();
    const both = Buffer.alloc(row * tall * 4);
    for (let i = 0; i < row * tall; i++) both.set([small[i * 3]!, small[i * 3 + 1]!, small[i * 3 + 2]!, cut[i]!], i * 4);
    return both;
  };
  const atlas = Buffer.concat([await side(right), await side(left)]);
  const webp = await sharp(atlas, { raw: { width: row, height: tall * 2, channels: 4 } }).webp({ quality: 86, alphaQuality: 90 }).toBuffer();
  const texture = out.createTexture(name).setImage(new Uint8Array(webp)).setMimeType('image/webp');
  const material = out.createMaterial(name).setBaseColorTexture(texture).setAlphaMode('MASK').setAlphaCutoff(0.5).setDoubleSided(true).setRoughnessFactor(0.45).setMetallicFactor(0);
  const names = ['near', 'middle', 'far'];
  rings.forEach((n, level) => {
    const m = moldFish(right, left, line, n, ribs[level] ?? 3, half);
    const accessor = (array: number[], type: 'VEC2' | 'VEC3') => out.createAccessor().setType(type).setArray(Float32Array.from(array)).setBuffer(buffer);
    const prim = out
      .createPrimitive()
      .setMaterial(material)
      .setIndices(out.createAccessor().setType('SCALAR').setArray(Uint16Array.from(m.index)).setBuffer(buffer))
      .setAttribute('POSITION', accessor(m.positions, 'VEC3'))
      .setAttribute('NORMAL', accessor(m.normals, 'VEC3'))
      .setAttribute('TEXCOORD_0', accessor(m.uvs, 'VEC2'))
      .setAttribute('_FISH', accessor(m.fish, 'VEC3'));
    scene.addChild(out.createNode(names[level]!).setMesh(out.createMesh(names[level]!).addPrimitive(prim)));
    console.log(`${names[level]}: ${m.index.length / 3} triangles`);
  });
  out.createExtension(KHRMeshQuantization).setRequired(true);
  await out.transform(reorder({ encoder: MeshoptEncoder, target: 'performance' }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizeGeneric: 14 }));
  out.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(target, out);
  console.log(`${target}: ${(statSync(target).size / 1024).toFixed(0)} KB, picture ${row}x${tall * 2}`);
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) await main();
