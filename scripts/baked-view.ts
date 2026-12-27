/**
 * What the builders of a painted view share (`build-crane.ts`): a scene written for Blender as plain numbers, Blender's
 * run, and the level's pictures out of what it gives back. The other half is `bake_view.py`.
 *
 * A painted view is a scene drawn from the level's eye by a path tracer, one light at a time. What comes out are pictures
 * of numbers: the colour of things, how far away they are, and how much of every light falls on each point. The level
 * mixes the lights live, so that one drawing has a night, a dawn, a day and fires that flicker.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import type { Soup } from './cherry-shape.ts';
import { ROOT } from './scan.ts';
import { bled, mended, type Seam, solid } from './watch-shape.ts';

const START = Date.now();
export const said = (what: string): void => console.log(`${what} (${((Date.now() - START) / 1000).toFixed(1)} s)`);

// ---------------------------------------------------------------- files for Blender

/** A surface in Blender's metres: x right, y ahead, z up, the eye at nothing. */
export interface Net {
  readonly place: Float32Array;
  readonly index: Uint32Array;
  readonly uv?: Float32Array;
  /** The pictures it is painted from, and which of them each triangle has. */
  readonly pictures?: readonly string[];
  readonly which?: Uint32Array;
  /** Numbers of a point's own, by name. */
  readonly own?: Readonly<Record<string, Float32Array>>;
}

/** Three numbers of a place. */
export type Place = readonly [x: number, y: number, z: number];

/** The triangles of a scan and the files of its pictures. */
export interface Scan {
  readonly soup: Soup;
  readonly pictures: readonly string[];
}

/** The triangles of a scan whose middle is to be kept, each point where `to` says (in Blender's metres). `turned`: `to` is a mirror. */
export function pieceOf(scan: Scan, keep: (x: number, y: number, z: number) => boolean, to: (p: Place) => Place, turned = false): Net {
  const { position: at, uv, index, picture } = scan.soup;
  const fresh = new Map<number, number>();
  const [own, which]: [number[], number[]] = [[], []];
  for (let t = 0; t < index.length / 3; t++) {
    const corners = [index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!] as const;
    const [x, y, z] = [0, 1, 2].map((c) => (at[corners[0] * 3 + c]! + at[corners[1] * 3 + c]! + at[corners[2] * 3 + c]!) / 3) as [number, number, number];
    if (!keep(x, y, z)) continue;
    for (const c of turned ? [corners[0], corners[2], corners[1]] : corners) {
      if (!fresh.has(c)) fresh.set(c, fresh.size);
      own.push(fresh.get(c)!);
    }
    which.push(picture[t]!);
  }
  const [place, spot] = [new Float32Array(fresh.size * 3), new Float32Array(fresh.size * 2)];
  for (const [from, k] of fresh) {
    place.set(to([at[from * 3]!, at[from * 3 + 1]!, at[from * 3 + 2]!]), k * 3);
    spot.set(uv.subarray(from * 2, from * 2 + 2), k * 2);
  }
  // A scan has other pictures too, of its slopes for one: only those that colour something.
  const used = [...new Set(which)].sort((a, b) => a - b);
  return { place, uv: spot, index: Uint32Array.from(own), pictures: used.map((p) => scan.pictures[p]!), which: Uint32Array.from(which, (p) => used.indexOf(p)) };
}

/** A plant or a thing that stands somewhere: where, which way it is turned, how high it is, and how it leans two ways. */
export type Stand = readonly [x: number, y: number, z: number, turn: number, tall: number, leanX?: number, leanY?: number];

/** A folder with everything Blender needs to know about a scene: `scene.json`, and its numbers in files beside it. */
export class SceneFolder {
  readonly folder: string;
  readonly #nets: Record<string, unknown>[] = [];
  readonly #grown: Record<string, { file: string; many: number }> = {};

  constructor(folder: string) {
    this.folder = folder;
    mkdirSync(folder, { recursive: true });
  }

  write(name: string, numbers: Float32Array | Uint32Array): string {
    const file = `${name}.${numbers instanceof Uint32Array ? 'u32' : 'f32'}`;
    writeFileSync(join(this.folder, file), Buffer.from(numbers.buffer, numbers.byteOffset, numbers.byteLength));
    return file;
  }

  /** One surface. `more` is told to Blender as it is: which picture it belongs to, for one. */
  net(name: string, material: string, n: Net, more: Readonly<Record<string, unknown>> = {}): void {
    this.#nets.push({
      name,
      material,
      place: this.write(`${name}-place`, n.place),
      index: this.write(`${name}-index`, n.index),
      ...(n.uv ? { uv: this.write(`${name}-uv`, n.uv) } : {}),
      ...(n.pictures && n.which ? { pictures: n.pictures, which: this.write(`${name}-which`, n.which) } : {}),
      own: Object.fromEntries(Object.entries(n.own ?? {}).map(([k, v]) => [k, this.write(`${name}-${k}`, v)])),
      ...more,
    });
    console.log(`  ${name}: ${(n.place.length / 3).toLocaleString('en')} points, ${(n.index.length / 3).toLocaleString('en')} triangles`);
  }

  /** All the plants or things of one kind; what stands in the picture near by has a name that ends in `@near`. */
  grown(kind: string, stands: readonly Stand[]): void {
    if (!stands.length) return;
    const all = new Float32Array(stands.length * 8);
    stands.forEach(([x, y, z, turn, tall, leanX = 0, leanY = 0], k) => all.set([x, y, z, turn, tall, leanX, leanY, 0], k * 8));
    this.#grown[kind] = { file: this.write(`grown-${kind}`, all), many: stands.length };
    console.log(`  ${stands.length} x ${kind}`);
  }

  save(told: Readonly<Record<string, unknown>>): void {
    const paths = { textures: join(ROOT, 'assets/external/polyhaven'), sketchfab: join(ROOT, 'assets/external/sketchfab') };
    writeFileSync(join(this.folder, 'scene.json'), JSON.stringify({ ...paths, ...told, nets: this.#nets, grown: this.#grown }));
  }
}

// ---------------------------------------------------------------- Blender's run

const BLENDER = process.env.BLENDER ?? 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe';

/** Runs one of the scripts beside this file inside Blender, and says what it says. */
export function runBlender(script: string, ...args: readonly string[]): void {
  const run = spawnSync(BLENDER, ['-b', '-Y', '--factory-startup', '-P', join(ROOT, 'scripts', script), '--', ...args], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const lines = `${run.stdout}\n${run.stderr}`.split(/\r?\n/).filter((l) => /^\[|Error|Traceback|line \d/.test(l) && !l.includes('CUEW'));
  console.log(lines.join('\n'));
  if (run.status !== 0 || lines.some((l) => l.includes('Traceback'))) throw new Error('Blender gave up');
}

// ---------------------------------------------------------------- the level's pictures

/** Half floats as they lie in a file, as numbers. */
export function halves(file: string): Float32Array {
  const b = readFileSync(file);
  const from = new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const known = new Float32Array(65536);
  for (let k = 0; k < 65536; k++) {
    const [sign, power, rest] = [k >> 15 ? -1 : 1, (k >> 10) & 31, k & 1023];
    known[k] = power === 31 ? 0 : sign * (power ? 2 ** (power - 15) * (1 + rest / 1024) : 2 ** -14 * (rest / 1024));
  }
  return Float32Array.from(from, (v) => known[v]!);
}

export function floats(file: string): Float32Array {
  const b = readFileSync(file);
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}

export const byte = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255);
/** Light as a picture file keeps it. */
export const shown = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
/** A distance as a number of two bytes, finer near by; thirteen bits of it are enough, and the file is smaller by the noise of the others. */
export const coded = (metres: number, reach: readonly [number, number]): number =>
  Math.min(65535, Math.max(0, Math.round((Math.log(metres / reach[0]) / Math.log(reach[1] / reach[0])) * 8191) * 8));

/** Some of Blender's lights added up, each as strong as it says. */
export type Mix = readonly (readonly [name: string, strength: number])[];

export interface Packing {
  /** Where Blender left its numbers, and where the level's pictures go. */
  readonly from: string;
  readonly to: string;
  readonly name: string;
  readonly wide: number;
  readonly high: number;
  readonly reach: readonly [number, number];
  /** Three lights to each picture, or two and `cover`; and the brightest it can tell. */
  readonly light: Readonly<Record<string, { readonly most: number; readonly of: readonly (Mix | 'cover')[] }>>;
  /** For an eye that moves: points a gap between leaves may be wide, and how far a thing reaches over what is behind it (points). */
  readonly gaps: number;
  readonly beyond: number;
  /** What is to be done to the colours, and to what is there at all, before they are written. */
  readonly colour?: (rgb: readonly [number, number, number], soft: number) => readonly [number, number, number];
  readonly tidy?: (cover: Float32Array, depth: Float32Array) => void;
  /** Cracks and stray edges of the model, and stains in its picture: filled up from what is beside them. */
  readonly seams?: readonly Seam[];
  /** Points by which distances go on over the edge of a thing: in thick mist an edge that takes up a little of the distance behind it would shine. */
  readonly carry?: number;
  /** A light that is told with the distances, where nobody asks how much of a point is a plant. */
  readonly beside?: { readonly light: string; readonly most: number };
}

/** A light as a picture keeps it: its root, 1 the brightest the picture can tell. */
export const rooted = (v: number, most: number): number => Math.sqrt(Math.min(1, Math.max(0, v) / most));

/** Distances (0: nothing is there) carried on over the edges of things by some points: the nearest of those beside. */
function carriedOn(deep: Float32Array, wide: number, high: number, points: number): Float32Array {
  let now = deep;
  for (let n = 0; n < points; n++) {
    const next = Float32Array.from(now);
    for (let y = 0; y < high; y++)
      for (let x = 0; x < wide; x++) {
        const k = y * wide + x;
        if (now[k]! > 0) continue;
        let least = Infinity;
        for (const [ax, ay] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
          if (x + ax < 0 || x + ax >= wide || y + ay < 0 || y + ay >= high) continue;
          const v = now[k + ay * wide + ax]!;
          if (v > 0 && v < least) least = v;
        }
        if (least < Infinity) next[k] = least;
      }
    now = next;
  }
  return now;
}

/** The pictures of one view, out of what `view` in `bake_view.py` left; gives back how far away every point is. */
export async function packed(p: Packing): Promise<Float32Array> {
  const { wide, high } = p;
  const all = wide * high;
  mkdirSync(p.to, { recursive: true });
  const four = halves(join(p.from, 'paint.f16'));
  const soft = halves(join(p.from, 'soft.f16'));
  const depth = floats(join(p.from, 'far.f32'));
  if (four.length !== all * 4 || depth.length !== all) throw new Error(`${p.name}: Blender's picture has another size than ${wide} x ${high}`);
  const [colour, cover] = [new Float32Array(all * 3), new Float32Array(all)];
  for (let k = 0; k < all; k++) {
    const a = Math.min(1, Math.max(0, four[k * 4 + 3]!));
    cover[k] = a;
    const seen = [0, 1, 2].map((c) => four[k * 4 + c]! / Math.max(a, 1e-3)) as [number, number, number];
    colour.set(p.colour ? p.colour(seen, Math.min(1, Math.max(0, soft[k]!))) : seen, k * 3);
  }
  p.tidy?.(cover, depth);
  const heal = (picture: Float32Array, channels = 1): Float32Array => {
    for (const seam of p.seams ?? []) mended(picture, channels, wide, high, seam);
    return picture;
  };
  heal(colour, 3);
  heal(cover);
  heal(depth);
  const known = (k: number): boolean => cover[k]! > 0.04;
  const pictures: Record<string, Buffer> = {};
  const three = (kind: string, value: (k: number, c: number) => number): void => {
    const b = (pictures[kind] = Buffer.alloc(all * 3));
    for (let k = 0; k < all; k++) for (let c = 0; c < 3; c++) b[k * 3 + c] = value(k, c);
  };
  // Where a thing ends against the sky its colour and its light go on a little, so that its edge does not darken.
  const more = bled(colour, 3, wide, high, known, 8);
  three('paint', (k, c) => byte(shown(more[k * 3 + c]!)));
  for (const [kind, { most, of }] of Object.entries(p.light)) {
    const lights = of.map((mix) => {
      if (mix === 'cover') return cover;
      const sum = new Float32Array(all);
      for (const [name, strength] of mix) halves(join(p.from, `${name}.f16`)).forEach((v, k) => (sum[k] = sum[k]! + strength * Math.max(0, v)));
      return bled(heal(sum).map((v) => rooted(v, most)), 1, wide, high, known, 8);
    });
    three(kind, (k, c) => byte(lights[c]![k]!));
  }
  // Where a leaf fills less than half of a point Blender says how far away nothing is.
  const bare = Float32Array.from(depth, (d, k) => (cover[k]! < 0.02 || (p.carry && d > 1e9) ? 0 : d));
  const deep = carriedOn(bare, wide, high, p.carry ?? 0).map((d) => (d > 0 ? coded(d, p.reach) : 65535));
  const { beside } = p;
  const third = beside ? bled(halves(join(p.from, `${beside.light}.f16`)).map((v) => rooted(v, beside.most)), 1, wide, high, known, 8) : soft;
  three('place', (k, c) => (c === 0 ? deep[k]! >> 8 : c === 1 ? deep[k]! & 255 : byte(third[k]!)));

  // Half as large, the nearest of four points: how far away things are for the eye that moves past them.
  const [w, h] = [wide / 2, Math.floor(high / 2)];
  const nearest = Float32Array.from({ length: w * h }, (_, k) => {
    const at = Math.floor(k / w) * 2 * wide + (k % w) * 2;
    return Math.max(...[at, at + 1, at + wide, at + wide + 1].map((i) => (cover[i]! < 0.02 ? 1 / p.reach[1] : 1 / depth[i]!)));
  });
  const things = solid(nearest, w, h, p.gaps / 2, Math.ceil(p.beyond / 2));
  const near = Buffer.alloc(w * h * 3);
  for (let k = 0; k < w * h; k++) {
    const v = coded(1 / things[k]!, p.reach);
    near.set([v >> 8, v & 255, 0], k * 3);
  }

  let bytes = 0;
  const save = async (kind: string, b: Buffer, across: number, down: number): Promise<void> => {
    const file = join(p.to, `${p.name}-${kind}.webp`);
    const picture = sharp(b, { raw: { width: across, height: down, channels: 3 } });
    // Three numbers a point that have nothing to do with one another: no codec may mix them as it mixes colours.
    const exact = kind === 'place' || kind === 'near';
    await (kind === 'paint' ? picture.webp({ quality: 86, effort: 5, smartSubsample: true }) : picture.webp({ lossless: true, nearLossless: !exact, quality: exact ? 100 : 40, effort: 4 })).toFile(file);
    bytes += statSync(file).size;
    said(`  ${p.name}-${kind}: ${(statSync(file).size / 1e6).toFixed(2)} MB`);
  };
  for (const [kind, b] of Object.entries(pictures)) await save(kind, b, wide, high);
  await save('near', near, w, h);
  said(`${p.name}: ${(bytes / 1e6).toFixed(1)} MB`);
  return depth;
}
