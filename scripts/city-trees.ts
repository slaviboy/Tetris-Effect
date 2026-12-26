/**
 * The green of "Eternal City", and the shore beyond its aqueduct: two trees thinned out of their full models,
 * and the Janiculum as one sees it from the field of Mars, out of a map of heights, with small pictures of the
 * same trees and of the level's own houses on it (`build-city.ts trees` and `shore`).
 */
import { existsSync, openSync, readSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Document } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Vector3 } from 'three';
import { HOUSES, RIGHT, ROUND, SHORE, shoreAt, type Laying } from '../content/stages/eternal-city/place.ts';
import type { Soup } from './cherry-shape.ts';
import { faces, heap, used, type Painting } from './city-shape.ts';
import { openness } from './crown-light.ts';
import { at as heightAt, blurred, fieldOf, type Field } from './eruption-shape.ts';
import { HeightMap, heightIn, type Bytes } from './geotiff.ts';
import { joined, modelOf, readScan, ROOT, seeded, writeModel } from './scan.ts';
import { cardOf, type Bark, type DrawnCard } from './tree-cards.ts';
import { utm } from './utm.ts';

// ---------------------------------------------------------------- trees

/** The picture of both trees: where in it a picture of theirs goes (points), and which part of that it is (0..1). */
const LEAFY = { wide: 1024, high: 512 } as const;
interface Painted { readonly file: string; readonly from: readonly [number, number, number, number]; readonly to: readonly [number, number, number, number]; readonly tone: readonly [number, number, number]; readonly bright: number; readonly plain?: number }
interface TreeKind {
  readonly name: 'cypress' | 'pine';
  readonly scan: string;
  readonly leaf: RegExp;
  readonly leaves: Painted;
  readonly bark: Painted;
  /** Units of its model to a metre of the tree as it is planted at size 1. */
  readonly metre: number;
  /** Triangles of its wood (`bare`: thin boughs that the leaves hide are left out), and to what share of its triangles a twig is brought down. */
  readonly wood: number;
  readonly bare?: boolean;
  readonly twig: number;
  /** Its crown once more, turned and a little smaller: thin ones become dense. */
  readonly again?: { readonly turn: number; readonly size: number };
  readonly cell: number;
}
/** The green of needles, beside a grey as bright. */
const GREEN = [0.9, 1.3, 0.8] as const;
const TREE_KINDS: readonly TreeKind[] = [
  {
    name: 'cypress', scan: 'cypress', leaf: /2_sided/, metre: 1, wood: 420, bare: true, twig: 0.3, cell: 0.16,
    leaves: { file: 'Cypress_2_sided_baseColor.png', from: [0.02, 0, 0.92, 0.54], to: [0, 0, 508, 304], tone: [0.92, 1, 0.74], bright: 0.96 },
    bark: { file: 'Cypress_bark_baseColor.png', from: [0, 0, 1, 1], to: [0, 312, 196, 196], tone: [1.1, 1, 0.9], bright: 1.5 },
  },
  {
    name: 'pine', scan: 'umbrella-pine', leaf: /Leaves/, metre: 1, wood: 1500, twig: 1, again: { turn: 140, size: 0.96 }, cell: 0.3,
    leaves: { file: 'Umbrella_Pine_Leaves_Material_diffuse.png', from: [0, 0, 1, 1], to: [516, 0, 508, 254], tone: [0.84, 1.02, 0.72], bright: 1.2, plain: 0.8 },
    bark: { file: 'Umbrella_Pine_Bark_Material_diffuse.jpeg', from: [0, 0, 1, 1], to: [204, 312, 98, 196], tone: [1, 0.98, 0.94], bright: 0.62 },
  },
];

/** Which corners hang together: a number for each piece, by the places of the corners. */
function piecesOf(soup: Soup): { readonly of: Int32Array; readonly many: number } {
  const [names, up]: [Map<string, number>, number[]] = [new Map(), []];
  const root = (of: number): number => {
    let a = of;
    while (up[a] !== a) a = up[a] = up[up[a]!]!;
    return a;
  };
  const node = Int32Array.from({ length: soup.position.length / 3 }, (_, i) => {
    const key = [0, 1, 2].map((c) => soup.position[i * 3 + c]!.toFixed(4)).join();
    const known = names.get(key);
    if (known !== undefined) return known;
    names.set(key, up.length);
    return up.push(up.length) - 1;
  });
  for (let t = 0; t < soup.picture.length; t++) for (const k of [1, 2]) up[root(node[soup.index[t * 3 + k]!]!)] = root(node[soup.index[t * 3]!]!);
  const numbers = new Map<number, number>();
  const of = node.map((n) => {
    const r = root(n);
    return numbers.get(r) ?? (numbers.set(r, numbers.size), numbers.size - 1);
  });
  return { of, many: numbers.size };
}

/** Every triangle only once, whichever way round it is drawn. */
function once(soup: Soup): Soup {
  const seen = new Set<string>();
  return faces(soup, (_x, _y, _z, t) => {
    const key = [0, 1, 2].map((k) => [0, 1, 2].map((c) => soup.position[soup.index[t * 3 + k]! * 3 + c]!.toFixed(3)).join()).sort().join(' ');
    return !seen.has(key) && !!seen.add(key);
  });
}

interface Grown {
  readonly name: TreeKind['name'];
  readonly soup: Soup;
  /** Of each triangle: 0 wood, 1 a leaf. */
  readonly leafy: Uint8Array;
  /** How freely each corner lies: `openness`. */
  readonly open: Float32Array;
}

/** Both trees, and the picture of them. */
async function grown(): Promise<{ readonly sheet: Buffer; readonly trees: readonly Grown[] }> {
  await MeshoptSimplifier.ready;
  const { wide, high } = LEAFY;
  const sheet = Buffer.alloc(wide * high * 4);
  const all: Grown[] = [];
  for (const kind of TREE_KINDS) {
    const dir = join(ROOT, 'assets', 'external', 'sketchfab', kind.scan, 'gltf');
    for (const p of [kind.leaves, kind.bark]) {
      const file = sharp(join(dir, 'textures', p.file));
      const { width, height } = await file.metadata();
      const [left, top] = [Math.round(p.from[0] * width), Math.round(p.from[1] * height)];
      const cutOut = { left, top, width: Math.round(p.from[2] * width) - left, height: Math.round(p.from[3] * height) - top };
      // Points without a leaf keep the leaves' colour, or their edges would turn dark further off.
      const raw = await file.ensureAlpha().extract(cutOut).raw().toBuffer();
      const mean = [0, 1, 2].map((c) => { let [s, w] = [0, 0]; for (let i = 0; i < raw.length; i += 4) { s += raw[i + c]! * raw[i + 3]!; w += raw[i + 3]!; } return s / w; });
      for (let i = 0; i < raw.length; i += 4) for (let c = 0; c < 3; c++) if (raw[i + 3]! < 90) raw[i + c] = mean[c]!;
      const small = await sharp(raw, { raw: { width: cutOut.width, height: cutOut.height, channels: 4 } }).resize(p.to[2], p.to[3], { fit: 'fill', kernel: 'mitchell' }).raw().toBuffer();
      // The picture round the patch runs on, so that nothing of the neighbours shines in when it is seen small.
      for (let y = -4; y < p.to[3] + 4; y++) for (let x = -4; x < p.to[2] + 4; x++) {
        const [px, py] = [p.to[0] + x, p.to[1] + y];
        if (px < 0 || py < 0 || px >= wide || py >= high) continue;
        const inside = x >= 0 && y >= 0 && x < p.to[2] && y < p.to[3];
        const i = (Math.min(p.to[3] - 1, Math.max(0, y)) * p.to[2] + Math.min(p.to[2] - 1, Math.max(0, x))) * 4;
        const o = (py * wide + px) * 4;
        // `plain`: that much of its own colours it loses, and is green where it was brown.
        const grey = (small[i]! + small[i + 1]! + small[i + 2]!) / 3;
        for (let c = 0; c < 3; c++) sheet[o + c] = Math.min(255, (small[i + c]! + (grey * GREEN[c]! - small[i + c]!) * (p.plain ?? 0)) * p.tone[c]! * p.bright);
        sheet[o + 3] = p === kind.bark ? 255 : inside ? Math.max(4, Math.min(255, small[i + 3]! * 1.25)) : 4;
      }
    }
    const { soup, material, materials } = readScan(kind.scan);
    const foot = [0, 0, 0];
    for (let i = 1; i < soup.position.length; i += 3) foot[1] = Math.min(foot[1]!, soup.position[i]!);
    // Its trunk stands over the origin.
    let feet = 0;
    for (let i = 0; i < soup.position.length; i += 3) if (soup.position[i + 1]! < foot[1]! + 0.15) { feet++; foot[0]! += soup.position[i]!; foot[2]! += soup.position[i + 2]!; }
    const position = soup.position.map((v, i) => (v - (i % 3 === 1 ? foot[1]! : foot[i % 3]! / feet)) * kind.metre);
    const placed = (p: Painted) => soup.uv.map((v, i) => { const k = i % 2; const [size, all] = [p.to[2 + k]!, k ? high : wide]; return (p.to[k]! + Math.min(1, Math.max(0, (v - p.from[k]!) / (p.from[2 + k]! - p.from[k]!))) * size) / all; });
    const isLeaf = materials.map((m) => kind.leaf.test(m));
    const plain = { ...soup, position, picture: new Uint8Array(soup.picture.length) };
    const wood = joined(faces({ ...plain, uv: placed(kind.bark) }, (_x, _y, _z, t) => !isLeaf[material[t]!]));
    const twigs = joined(once(faces({ ...plain, uv: placed(kind.leaves) }, (_x, _y, _z, t) => isLeaf[material[t]!]!)));
    // Every twig by itself is brought down to a few faces: all together they would lose whole twigs.
    const { of, many } = piecesOf(twigs);
    const own: number[][] = Array.from({ length: many }, () => []);
    for (let t = 0; t < twigs.picture.length; t++) own[of[twigs.index[t * 3]!]!]!.push(twigs.index[t * 3]!, twigs.index[t * 3 + 1]!, twigs.index[t * 3 + 2]!);
    const thin = own.flatMap((index) => (kind.twig >= 1 ? index : Array.from(MeshoptSimplifier.simplify(Uint32Array.from(index), twigs.position, 3, Math.max(6, Math.round((index.length / 3) * kind.twig) * 3), 1)[0])));
    let leaves = used({ ...twigs, index: Uint32Array.from(thin), picture: new Uint8Array(thin.length / 3) });
    if (kind.again) {
      const { turn, size } = kind.again;
      const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
      const middle = [0, 2].map((k) => { let m = 0; for (let i = k; i < leaves.position.length; i += 3) m += leaves.position[i]!; return m / (leaves.position.length / 3); });
      const turned = (v: Float32Array, about: readonly number[], by: number): Float32Array => { const out = new Float32Array(v.length); for (let i = 0; i < v.length; i += 3) { const [x, z] = [v[i]! - about[0]!, v[i + 2]! - about[1]!]; out.set([about[0]! + (c * x + s * z) * by, v[i + 1]!, about[1]! + (-s * x + c * z) * by], i); } return out; };
      leaves = heap([leaves, { ...leaves, position: turned(leaves.position, middle, size), normal: turned(leaves.normal, [0, 0], 1) }]).soup;
    }
    const [index] = MeshoptSimplifier.simplify(wood.index, wood.position, 3, kind.wood * 3, 1, kind.bare ? ['Prune'] : []);
    const trunk = used({ ...wood, index, picture: new Uint8Array(index.length / 3) });
    const { soup: whole, from: leafy } = heap([trunk, leaves]);
    // What a leaf takes away: half of a card shows nothing.
    const n = leaves.picture.length;
    const [at, area] = [new Float32Array(n * 3), new Float32Array(n)];
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    for (let t = 0; t < n; t++) {
      [a, b, c].forEach((v, k) => v.fromArray(leaves.position, leaves.index[t * 3 + k]! * 3));
      area[t] = 0.25 * b.clone().sub(a).cross(c.clone().sub(a)).length();
      at.set(a.add(b).add(c).divideScalar(3).toArray(), t * 3);
    }
    const open = openness({ at, area }, whole.position, kind.cell);
    all.push({ name: kind.name, soup: whole, leafy, open });
    const tall = whole.position.reduce((m, v, i) => (i % 3 === 1 ? Math.max(m, v) : m), 0);
    console.log(`${kind.name}: ${trunk.picture.length} faces of wood, ${n} of ${twigs.picture.length} of leaves in ${many} twigs, ${whole.position.length / 3} corners, ${tall.toFixed(2)} tall, open ${[0.1, 0.5, 0.9].map((q) => Array.from({ length: open.length / 4 }, (_, i) => open[i * 4]!).sort((x, y) => x - y)[Math.floor((open.length / 4) * q)]!.toFixed(2)).join(' / ')}`);
  }
  return { sheet, trees: all };
}

/** One more number a corner, or several, for the mesh that was put in last. */
function more(doc: Document, name: string, type: 'VEC2' | 'VEC3' | 'VEC4', values: Float32Array): void {
  doc.getRoot().listMeshes().at(-1)!.listPrimitives()[0]!.setAttribute(name, doc.createAccessor().setType(type).setArray(values as Float32Array<ArrayBuffer>).setBuffer(doc.getRoot().listBuffers()[0]!));
}

export async function trees(level: string): Promise<void> {
  const { sheet, trees: all } = await grown();
  const { doc, put } = modelOf();
  for (const { name, soup, open } of all) {
    put(name, soup, 'trees');
    // Four times too small, so that all of them lie between -1 and 1.
    more(doc, '_OPEN', 'VEC4', open.map((v) => v / 4));
  }
  const info = await sharp(sheet, { raw: { width: LEAFY.wide, height: LEAFY.high, channels: 4 } }).webp({ quality: 88, alphaQuality: 90, effort: 5, exact: true }).toFile(join(level, 'textures', 'trees.webp'));
  console.log(`trees.webp: ${Math.round(info.size / 1024)} KB`);
  await writeModel(doc, join(level, 'models', 'trees.glb'));
}

// ---------------------------------------------------------------- the far shore

/** The map of heights: TINITALY 1.1 (INGV), the tile with Rome on it; ten metres a square, bare ground. */
const HEIGHTS = { file: join('dem', 'unzipped', 'w46075_s10', 'w46075_s10.tif'), from: 'https://tinitaly.pi.ingv.it/data_1.1/w46075_s10/w46075_s10.zip', zone: 32 } as const;

const onDisk = (file: string): Bytes => {
  const handle = openSync(file, 'r');
  return (from, to) => {
    const out = new Uint8Array(to - from + 1);
    readSync(handle, out, 0, out.length, from);
    return Promise.resolve(out);
  };
};

/** How high the ground lies over the river at a place: from under the water it rises to the land's real height within a few steps. */
const groundOf = (height: (right: number, ahead: number) => number, shore: (degrees: number) => number) => (x: number, z: number): number => {
  const t = Math.min(1, Math.max(0, (Math.hypot(x, z) - shore((Math.atan2(x, -z) * 180) / Math.PI)) / 26));
  return -1.2 + (Math.max(2, height(x, -z)) + 1.2) * t * t * (3 - 2 * t);
};

/**
 * Land beyond a river as one sees it from one place: rows of corners that lie closer together near the shore,
 * under a line of sight each. `height`: metres over the river, by metres to the right and ahead. The first row
 * lies under the water.
 */
export function landOf(height: (right: number, ahead: number) => number, o: { readonly side: number; readonly columns: number; readonly rows: number; readonly reach: number; readonly shore: (degrees: number) => number }): Soup {
  const position = new Float32Array(o.columns * o.rows * 3);
  const normal = new Float32Array(position.length);
  const over = groundOf(height, o.shore);
  for (let i = 0; i < o.columns; i++) {
    const degrees = o.side * ((2 * i) / (o.columns - 1) - 1);
    const [s, c] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
    const near = o.shore(degrees);
    for (let j = 0; j < o.rows; j++) {
      const far = near + (o.reach - near) * (j / (o.rows - 1)) ** 2;
      const [x, z] = [s * far, -c * far];
      const k = (j * o.columns + i) * 3;
      position.set([x, over(x, z), z], k);
      const n = new Vector3(over(x - 8, z) - over(x + 8, z), 16, over(x, z - 8) - over(x, z + 8)).normalize();
      normal.set([n.x, n.y, n.z], k);
    }
  }
  const index: number[] = [];
  for (let j = 0; j + 1 < o.rows; j++) for (let i = 0; i + 1 < o.columns; i++) {
    const a = j * o.columns + i;
    index.push(a, a + 1, a + o.columns, a + o.columns, a + 1, a + o.columns + 1);
  }
  return { position, normal, uv: new Float32Array((position.length / 3) * 2), index: Uint32Array.from(index), picture: new Uint8Array(index.length / 3) };
}

/** Something that stands on the far shore: which picture (`FAR`), its foot, how tall it is (metres), and whether its picture is turned over. */
export interface Stands {
  readonly kind: number;
  readonly at: readonly [x: number, y: number, z: number];
  readonly tall: number;
  readonly flip: boolean;
}

/** The pictures of the far shore, in the order of their numbers: how tall a thing is that has them (metres). */
export const FAR = [
  { name: 'cypress', tall: [9, 15] }, { name: 'cypress', tall: [9, 15] }, { name: 'cypress', tall: [8, 13] },
  { name: 'pine', tall: [10, 16] }, { name: 'pine', tall: [10, 16] }, { name: 'pine', tall: [9, 14] },
  { name: 'crown', tall: [5, 9] }, { name: 'crown', tall: [5, 9] },
  { name: 'houses', tall: [0, 0] }, { name: 'temple', tall: [0, 0] }, { name: 'round', tall: [0, 0] },
] as const;
const kinds = (name: (typeof FAR)[number]['name']): number[] => FAR.flatMap((f, k) => (f.name === name ? [k] : []));

/** Houses along the water, more of them on the level ground behind, and the wood on the hill. What the land hides is left out. */
export function settled(land: (x: number, z: number) => number, o: { readonly side: number; readonly reach: number; readonly shore: (degrees: number) => number; readonly tall: (kind: number) => number; readonly eye: number; readonly seed: number }): Stands[] {
  const [out, any] = [[] as Stands[], seeded(o.seed)];
  const pick = (from: readonly number[]): number => from[Math.floor(any() * from.length)]!;
  const place = (degrees: number, far: number): readonly [number, number, number] => {
    const [x, z] = [Math.sin((degrees * Math.PI) / 180) * far, -Math.cos((degrees * Math.PI) / 180) * far];
    return [x, land(x, z), z];
  };
  const put = (kind: number, at: readonly [number, number, number], tall: number, sunk = 0.4): void => void out.push({ kind, at: [at[0], at[1] - sunk, at[2]], tall, flip: any() < 0.5 });
  const [houses, temples, rounds] = [kinds('houses'), kinds('temple'), kinds('round')];
  // The row along the water stands on its own quay.
  for (let d = -o.side; d < o.side; ) {
    const near = o.shore(d);
    const kind = any() < 0.1 ? pick(temples) : any() < 0.12 ? pick(rounds) : pick(houses);
    if (any() < 0.8) {
      const [x, , z] = place(d, near + 6);
      out.push({ kind, at: [x, 0, z], tall: o.tall(kind) * (0.85 + any() * 0.35), flip: any() < 0.5 });
    } else for (let k = 0; k < 3; k++) put(pick(any() < 0.5 ? kinds('cypress') : kinds('pine')), place(d + (any() - 0.5) * 2, near + 24 + any() * 10), 10 + any() * 5);
    d += ((kind === houses[0] ? 23 : 34) + any() * 9) / near / (Math.PI / 180);
  }
  // What rises higher than all nearer land at its side can be seen.
  const step = 12;
  const columns = 480;
  const ridge = new Float32Array(columns).fill(-1);
  const column = (d: number): number => Math.min(columns - 1, Math.max(0, Math.floor(((d + o.side) / (2 * o.side)) * columns)));
  const nearest = Math.min(...Array.from({ length: 40 }, (_, i) => o.shore(-o.side + (i * 2 * o.side) / 39)));
  for (let far = nearest; far < o.reach; far += step) {
    const turn = (step / far) * (180 / Math.PI);
    for (let d = -o.side + any() * turn; d < o.side; d += turn) {
      const near = o.shore(d);
      if (far < near + 32) continue;
      const at = place(d + (any() - 0.5) * turn, far + (any() - 0.5) * step);
      const rises = (tall: number): boolean => (at[1] + tall - o.eye) / far > ridge[column(d)]!;
      const hill = Math.min(1, Math.max(0, (at[1] - 9) / 12));
      if (any() < 0.055 * (1 - hill) + 0.006) {
        const kind = any() < 0.12 ? pick(any() < 0.5 ? temples : rounds) : pick(houses);
        const tall = o.tall(kind) * (0.8 + any() * 0.4);
        if (rises(tall)) put(kind, at, tall, 1.6);
      } else if (any() < 0.14 + 0.62 * hill) {
        const r = any();
        const kind = pick(kinds(r < 0.2 ? 'cypress' : r < 0.55 ? 'pine' : 'crown'));
        const [low, high] = FAR[kind]!.tall;
        const tall = low + any() * (high - low);
        if (rises(tall)) put(kind, at, tall);
      }
    }
    for (let i = 0; i < columns; i++) {
      const d = -o.side + ((i + 0.5) * 2 * o.side) / columns;
      if (far > o.shore(d) + 20) ridge[i] = Math.max(ridge[i]!, (place(d, far)[1] - o.eye) / far);
    }
  }
  return out;
}

/** The picture of the far shore: 512 x 256 points; where in it each of `FAR` goes. */
const SHEET = { wide: 512, high: 256 } as const;
const ROOMS: readonly (readonly [x: number, y: number, wide: number, high: number, scale: number])[] = [
  [0, 0, 34, 92, 16.4], [36, 0, 34, 92, 16.4], [72, 0, 34, 92, 16.4],
  [110, 0, 96, 92, 10.6], [208, 0, 96, 92, 10.6], [306, 0, 96, 92, 10.6],
  [404, 0, 96, 45, 10.6], [404, 47, 96, 45, 10.6],
  [0, 96, 140, 96, 6], [144, 96, 196, 156, 5], [344, 96, 140, 100, 5],
];

/** The Janiculum and what stands on it. `parts`: the level's own houses, whole, and `paintings` their colours. */
export async function shore(level: string, cache: string, parts: readonly { readonly name: string; readonly soup: Soup }[], paintings: readonly Painting[]): Promise<void> {
  const file = join(cache, HEIGHTS.file);
  if (!existsSync(file)) throw new Error(`${file} is missing: unpack ${HEIGHTS.from} there`);
  const map = await HeightMap.open(onDisk(file));
  const here = utm(SHORE.lat, SHORE.lon, HEIGHTS.zone);
  const window = await map.window(here.east, here.north, SHORE.reach + 200);
  const raw: Field = fieldOf(window.west, -window.north, window.res, window.wide, window.high);
  raw.v.set(window.h);
  // The heart of the city is drawn with few heights and long straight slopes between them.
  const soft = blurred(raw, 45);
  const way = ((SHORE.heading - here.turned) * Math.PI) / 180;
  const height = (right: number, ahead: number): number => heightAt(soft, here.east + right * Math.cos(way) + ahead * Math.sin(way), -(here.north - right * Math.sin(way) + ahead * Math.cos(way))) - SHORE.river;
  const land = landOf(height, { ...SHORE, shore: shoreAt });
  console.log(`here the river lies ${heightIn(window, here.east, here.north).toFixed(1)} m over the sea on the map; the land rises to ${Math.max(...land.position.filter((_, i) => i % 3 === 1)).toFixed(0)} m over it`);

  // Pictures of everything that stands there.
  const { sheet, trees: both } = await grown();
  const leaves: Bark = (() => {
    const [data, there] = [new Uint8Array(LEAFY.wide * LEAFY.high * 3), new Uint8Array(LEAFY.wide * LEAFY.high)];
    for (let i = 0; i < there.length; i++) {
      data.set([sheet[i * 4]!, sheet[i * 4 + 1]!, sheet[i * 4 + 2]!], i * 3);
      there[i] = sheet[i * 4 + 3]!;
    }
    return { data, wide: LEAFY.wide, high: LEAFY.high, there };
  })();
  const barks: Bark[] = paintings.map((p) => ({ data: p.rgb, wide: p.size, high: p.size }));
  const layings: Record<string, readonly [part: string, l: Laying]> = { houses: ['houses', HOUSES], temple: ['right', RIGHT], round: ['round', ROUND] };
  const tall: number[] = [];
  const [colour, facing] = [Buffer.alloc(SHEET.wide * SHEET.high * 4), Buffer.alloc(SHEET.wide * SHEET.high * 3, 128)];
  FAR.forEach(({ name }, k) => {
    const [x0, y0, wide, high, scale] = ROOMS[k]!;
    let card: DrawnCard;
    const laying = layings[name];
    if (laying) {
      const soup = parts.find((p) => p.name === laying[0])!.soup;
      const turn = (-laying[1].turn * Math.PI) / 180;
      const position = soup.position.map((v, i) => (i % 3 === 0 ? v - laying[1].at[0] : i % 3 === 2 ? v - laying[1].at[1] : v));
      // Its middle over the middle of the picture.
      let [low, up] = [Infinity, -Infinity];
      for (let i = 0; i < position.length; i += 3) { const x = position[i]! * Math.cos(turn) + position[i + 2]! * Math.sin(turn); low = Math.min(low, x); up = Math.max(up, x); }
      const middle = (low + up) / 2;
      for (let i = 0; i < position.length; i += 3) { position[i]! -= middle * Math.cos(turn); position[i + 2]! -= middle * Math.sin(turn); }
      card = cardOf({ position, normal: soup.normal, uv: soup.uv, index: soup.index, wood: soup.picture }, barks, { wide, high, scale, turn, fine: 3 });
    } else {
      const tree = both.find((t) => t.name === (name === 'cypress' ? 'cypress' : 'pine'))!;
      const only = name === 'crown' ? faces(tree.soup, (_x, _y, _z, t) => tree.leafy[t] === 1) : tree.soup;
      let foot = Infinity;
      if (name === 'crown') for (const i of only.index) foot = Math.min(foot, only.position[i * 3 + 1]!);
      const position = name === 'crown' ? only.position.map((v, i) => (i % 3 === 1 ? v - foot : v)) : only.position;
      const ways = new Float32Array(position.length);
      for (let i = 0; i < ways.length / 3; i++) { const v = new Vector3(tree.open[i * 4 + 1], tree.open[i * 4 + 2], tree.open[i * 4 + 3]).normalize(); ways.set([v.x, v.y, v.z], i * 3); }
      card = cardOf({ position, normal: ways, uv: only.uv, index: only.index, wood: new Uint8Array(only.index.length / 3) }, [leaves], { wide, high, scale, turn: k * 2.1, fine: 4 });
    }
    tall[k] = high / scale;
    for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
      const [i, o] = [y * wide + x, (y0 + y) * SHEET.wide + x0 + x];
      for (let c = 0; c < 3; c++) {
        colour[o * 4 + c] = Math.round(255 * Math.min(1, card.colour[i * 3 + c]!));
        facing[o * 3 + c] = Math.round(127.5 + 127.5 * card.facing[i * 3 + c]!);
      }
      colour[o * 4 + 3] = Math.max(3, Math.round(255 * card.cover[i]!));
    }
  });
  for (const [name, data, channels] of [['far', colour, 4], ['far-facing', facing, 3]] as const) {
    const info = await sharp(data, { raw: { width: SHEET.wide, height: SHEET.high, channels } }).webp({ quality: 88, alphaQuality: 92, effort: 5, exact: true }).toFile(join(level, 'textures', `${name}.webp`));
    console.log(`${name}.webp: ${Math.round(info.size / 1024)} KB`);
  }

  const stands = settled(groundOf(height, shoreAt), { side: SHORE.side, reach: SHORE.wood, shore: shoreAt, tall: (k) => tall[k]!, eye: 4, seed: 204 });
  const count = FAR.map(({ name }, k) => `${name} ${stands.filter((s) => s.kind === k).length}`);
  console.log(`${stands.length} things on the far shore: ${count.join(', ')}`);
  const { doc, put } = modelOf();
  put('land', land, 'land');
  put('stands', { position: Float32Array.from(stands.flatMap((s) => s.at)), normal: new Float32Array(), uv: new Float32Array(), index: new Uint32Array(), picture: new Uint8Array() }, 'far', 'shape');
  const points = doc.getRoot().listMeshes().at(-1)!.listPrimitives()[0]!;
  points.setMode(0).setIndices(null);
  more(doc, '_STANDS', 'VEC3', Float32Array.from(stands.flatMap((s) => [s.kind / 16, s.tall / 64, s.flip ? 1 : 0])));
  writeFileSync(join(level, 'textures', 'far.json'), `${JSON.stringify({ wide: SHEET.wide, high: SHEET.high, rooms: ROOMS.map(([x, y, w, h]) => [x, y, w, h]) })}\n`);
  await writeModel(doc, join(level, 'models', 'shore.glb'));
}
