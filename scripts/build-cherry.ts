/**
 * Builds Ancient Garden's old weeping cherry out of two scans of real plants:
 *
 *   node scripts/fetch-sketchfab.ts 16c01cf07d344c79bde4ac1c003001f4 taki-sakura --source-only
 *   node scripts/fetch-sketchfab.ts 428f55efa9734c0b8524430bb7e4c114 youko-sakura --source-only
 *   node scripts/build-cherry.ts [tree] [blossom] [--look <folder>]
 *   node scripts/build-cherry.ts moss --from <folder with the unpacked 1K-JPG download of ambientCG's Ground037>
 *
 * tree: the Takizakura of Miharu, a weeping cherry more than a thousand years old, scanned from 753
 *   photographs in January (Fujihiko Matsumoto, CC BY). The scan holds the whole hillside. This cuts
 *   out the tree with the posts that carry its branches, puts the patches of the pictures it needs
 *   into one picture, notes the height of the ground it stands on, and works out where blossom hangs
 *   from it and how much light reaches it there (`cherry-shape.ts`).
 *     content/shared/creatures/miharu-cherry.glb   the mesh `wood`, and the points `blossom`: where
 *         each strand leaves its branch, with `_way` (the way it sets out, and over how many of
 *         BEND metres it bends down) and `_light` (its length in LONG metres, the sky that reaches
 *         its first and its last flower, light from the ground before it)
 *     content/stages/ancient-garden/cherry-ground.json   heights of the ground in centimetres
 * blossom: a cluster of cherry flowers scanned leaf by leaf (floraZia, CC0), photographed from many
 *   sides and hung on twigs: six strands of a metre each that go on into themselves. Its colours are
 *   stored times their alpha.
 *     content/stages/ancient-garden/textures/blossom-strands.webp
 * moss: the ground of a wood, photographed (ambientCG, CC0), with how high it lies in the alpha.
 *     content/stages/ancient-garden/textures/moss-ground.webp
 *
 * The tree's own space: metres, its foot in the origin, the viewer at +z.
 */
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Document, type Accessor } from '@gltf-transform/core';
import { EXTTextureWebP } from '@gltf-transform/extensions';
import sharp from 'sharp';
import { Quaternion, Vector3 } from 'three';
import { along, groundUnder, heightAt, plant, shade, standing, type HeightGrid, type Soup, type Strand } from './cherry-shape.ts';
import { ROOT, gather, readScan, seeded, writeModel } from './scan.ts';

const args = process.argv.slice(2);
const opt = (flag: string, def: string): string => {
  const i = args.indexOf(flag);
  return i >= 0 ? (args[i + 1] ?? def) : def;
};
const wanted = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const LOOK = opt('--look', '');
const TREE_OUT = join(ROOT, 'content/shared/creatures/miharu-cherry.glb');
const LEVEL = join(ROOT, 'content/stages/ancient-garden');

/** The middle of the trunk's foot in the scan, and how far the longest branch reaches from it (metres). */
const FOOT = { x: 9.35, z: 5.1 } as const;
const REACH = 17.5;
/** The pond's level under the foot: the slope before the tree runs down into it. */
export const WATER = -3;
/** What `_way.w` and `_light.x` are shares of (metres). */
export const BEND = 2;
export const LONG = 6;
const STRANDS = { hanging: 8200, standing: 3000 } as const;

// ---------------------------------------------------------------- the tree

/** Width of the tree's own picture, and how many pixels of the scan make one of it: two centimetres of bark, as one sees it from over the pond. */
const PICTURE = 2048;
const SHRINK = 2;

async function buildTree(): Promise<void> {
  const { soup, pictures } = readScan('taki-sakura', new Vector3(-FOOT.x, 0, -FOOT.z));
  const box = { x0: -20, x1: 20, z0: -18, z1: 18 };
  const rough = groundUnder(soup.position, box);
  // The foot of the trunk is the origin.
  const foot = heightAt(rough, 0, 0);
  for (let i = 1; i < soup.position.length; i += 3) soup.position[i] = soup.position[i]! - foot;
  const ground: HeightGrid = { ...rough, high: rough.high.map((h) => h - foot) };
  const tree = standing(soup, ground, REACH);
  console.log(`tree: ${tree.index.length / 3} of ${soup.index.length / 3} triangles, ${tree.position.length / 3} corners; foot ${foot.toFixed(2)} m in the scan`);

  // Its pictures: only the patches it needs.
  const { picture, high, uv, patches } = await gather(tree, pictures, PICTURE, SHRINK);
  console.log(`pictures: ${patches} patches in ${PICTURE} x ${high}`);

  // Its blossom.
  const strands = plant(tree, ground, {
    ...STRANDS,
    random: seeded(1000),
    floor: (x, z) => {
      const h = heightAt(ground, x, z);
      return h > WATER + 0.1 ? h + 0.75 : WATER + 0.35;
    },
  });
  shade(strands);
  const mean = (of: (t: Strand) => number): string => (strands.reduce((s, t) => s + of(t), 0) / strands.length).toFixed(2);
  console.log(`blossom: ${strands.length} strands, ${strands.reduce((s, t) => s + t.long, 0).toFixed(0)} m in all; open ${mean((t) => t.openTop)} at the branch, ${mean((t) => t.openTip)} at the tip, ${mean((t) => t.below)} from below`);

  const doc = new Document();
  const buffer = doc.createBuffer();
  const accessor = (type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4', array: Float32Array | Uint32Array): Accessor => doc.createAccessor().setType(type).setArray(array as Float32Array<ArrayBuffer>).setBuffer(buffer);
  const map = doc.createTexture('wood').setImage(await sharp(picture, { raw: { width: PICTURE, height: high, channels: 3 } }).webp({ quality: 82, effort: 5 }).toBuffer()).setMimeType('image/webp');
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const bark = doc.createMaterial('wood').setBaseColorTexture(map).setMetallicFactor(0).setRoughnessFactor(1);
  const wood = doc.createPrimitive().setMaterial(bark).setAttribute('POSITION', accessor('VEC3', tree.position)).setAttribute('NORMAL', accessor('VEC3', tree.normal)).setAttribute('TEXCOORD_0', accessor('VEC2', uv)).setIndices(accessor('SCALAR', tree.index));
  // Nearest to the viewer first: with fewer of them the ones that are left stand all over the crown.
  const order = strands.map((t, i) => ({ t, key: (i * 0.6180339887) % 1 })).sort((a, b) => a.key - b.key).map((o) => o.t);
  const points = doc
    .createPrimitive()
    .setMode(0)
    .setMaterial(doc.createMaterial('blossom'))
    .setAttribute('POSITION', accessor('VEC3', Float32Array.from(order.flatMap((t) => [t.x, t.y, t.z]))))
    .setAttribute('_WAY', accessor('VEC4', Float32Array.from(order.flatMap((t) => [t.dx, t.dy, t.dz, t.bend / BEND]))))
    .setAttribute('_LIGHT', accessor('VEC4', Float32Array.from(order.flatMap((t) => [t.long / LONG, t.openTop, t.openTip, t.below]))));
  const scene = doc.createScene('tree');
  for (const [name, primitive] of [['wood', wood], ['blossom', points]] as const) scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive)));
  if (LOOK) {
    mkdirSync(resolve(LOOK), { recursive: true });
    await sharp(picture, { raw: { width: PICTURE, height: high, channels: 3 } }).jpeg({ quality: 85 }).toFile(join(resolve(LOOK), 'wood.jpg'));
    await look(tree, uv, picture, high, ground, strands, join(resolve(LOOK), 'tree.jpg'));
  }
  await writeModel(doc, TREE_OUT);

  // The ground it stands on, a height a metre.
  const [x0, z0, nx, nz] = [-19, -17, 39, 35];
  const heights = Array.from({ length: nx * nz }, (_, k) => Math.round(heightAt(ground, x0 + (k % nx), z0 + Math.floor(k / nx)) * 100));
  const rows = Array.from({ length: nz }, (_, j) => `    ${heights.slice(j * nx, (j + 1) * nx).join(', ')}`);
  writeFileSync(join(LEVEL, 'cherry-ground.json'), `{\n  "x0": ${x0},\n  "z0": ${z0},\n  "step": 1,\n  "nx": ${nx},\n  "nz": ${nz},\n  "water": ${WATER * 100},\n  "high": [\n${rows.join(',\n')}\n  ]\n}\n`);
}

/** A quick picture of the tree in blossom as one sees it from over the pond, without the game. */
async function look(tree: Soup, uv: Float32Array, picture: Buffer, high: number, ground: HeightGrid, strands: readonly Strand[], file: string): Promise<void> {
  const [w, h] = [1800, 1000];
  const image = Buffer.alloc(w * h * 3, 24);
  const depth = new Float32Array(w * h).fill(Infinity);
  // Thirty-two metres before it, three metres over the water; forty-four degrees wide.
  const eye = [0, WATER + 3, 32] as const;
  const scale = w / 2 / Math.tan((22 * Math.PI) / 180);
  const dab = (x: number, y: number, z: number, r: number, g: number, b: number, size = 1): void => {
    const far = eye[2] - z;
    if (far < 1) return;
    const px = Math.round(w / 2 + ((x - eye[0]) / far) * scale);
    const py = Math.round(h * 0.62 - ((y - eye[1]) / far) * scale);
    for (let b1 = 0; b1 < size; b1++)
      for (let a1 = 0; a1 < size; a1++) {
        const [u, v] = [px + a1, py + b1];
        if (u < 0 || v < 0 || u >= w || v >= h || depth[v * w + u]! < far) continue;
        depth[v * w + u] = far;
        image.set([r, g, b], (v * w + u) * 3);
      }
  };
  for (let z = -16; z < 14; z += 0.04)
    for (let x = -18; x < 18; x += 0.03) {
      const y = heightAt(ground, x, z);
      if (y > WATER) dab(x, y, z, 44, 58, 34);
    }
  const { index, position, normal } = tree;
  for (let t = 0; t < index.length; t += 3)
    for (const [a, b, c] of [[1 / 3, 1 / 3, 1 / 3], [0.7, 0.15, 0.15], [0.15, 0.7, 0.15], [0.15, 0.15, 0.7], [0.45, 0.45, 0.1], [0.1, 0.45, 0.45], [0.45, 0.1, 0.45]] as const) {
      const mixed = (from: Float32Array, n: number, k: number): number => a * from[index[t]! * n + k]! + b * from[index[t + 1]! * n + k]! + c * from[index[t + 2]! * n + k]!;
      const at = (Math.floor(mixed(uv, 2, 1) * high) * PICTURE + Math.floor(mixed(uv, 2, 0) * PICTURE)) * 3;
      const light = 0.55 + 0.45 * Math.max(0, mixed(normal, 3, 1) * 0.6 + mixed(normal, 3, 2) * 0.6);
      dab(mixed(position, 3, 0), mixed(position, 3, 1), mixed(position, 3, 2), picture[at]! * light, picture[at + 1]! * light, picture[at + 2]! * light, 2);
    }
  const r = seeded(5);
  for (const t of strands)
    for (let s = 0; s < t.long; s += 0.012) {
      const [x, y, z] = along(t, s);
      const open = t.openTop + (t.openTip - t.openTop) * (s / t.long);
      const light = (0.16 + 0.84 * open) * (0.75 + r() * 0.5);
      dab(x + (r() - 0.5) * 0.12, y + (r() - 0.5) * 0.04, z + (r() - 0.5) * 0.12, Math.min(255, 240 * light), Math.min(255, 158 * light), Math.min(255, 186 * light), r() < 0.35 ? 2 : 1);
    }
  await sharp(image, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 88 }).toFile(file);
}

// ---------------------------------------------------------------- the flowers

const VIEWS = 14;
const SPRITE = 96;
/** Pixels a metre, and the size of one strand's picture. */
const FINE = 1024;
const STRAND = { wide: 256, high: 1024, kinds: 6 } as const;

async function buildBlossom(): Promise<void> {
  const { soup, pictures } = readScan('youko-sakura', new Vector3());
  // The picture is 32 MB of JPEG: a quarter of its size is more than a flower of thirty pixels needs.
  const { data: paint, info } = await sharp(pictures[1]!, { limitInputPixels: false }).resize(2048, 2048, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { position, index, uv, normal } = soup;
  const used: number[] = [];
  const middle = new Vector3();
  for (let t = 0; t < index.length; t += 3) {
    // Without the scale cubes that stand beside it, and without the cut twig.
    const x = position[index[t]! * 3]!;
    if (soup.picture[t / 3] !== 1 || x > 0.047) continue;
    used.push(t);
    middle.add(new Vector3().fromArray(position, index[t]! * 3));
  }
  middle.divideScalar(used.length);
  let radius = 0;
  for (const t of used) radius = Math.max(radius, new Vector3().fromArray(position, index[t]! * 3).distanceTo(middle));
  console.log(`flowers: ${used.length} triangles, ${(radius * 200).toFixed(1)} cm across`);

  const r = seeded(77);
  const rich = 4;
  const side = SPRITE * rich;
  const sprites: Float32Array[] = [];
  const [p, n, q] = [new Vector3(), new Vector3(), new Quaternion()];
  for (let k = 0; k < VIEWS; k++) {
    q.set(r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5).normalize();
    const depth = new Float32Array(side * side).fill(-Infinity);
    const color = new Float32Array(side * side * 3);
    for (const t of used)
      for (const [a, b, c] of [[1 / 3, 1 / 3, 1 / 3], [0.66, 0.17, 0.17], [0.17, 0.66, 0.17], [0.17, 0.17, 0.66]] as const) {
        const [i, j, l] = [index[t]!, index[t + 1]!, index[t + 2]!];
        p.set(a * position[i * 3]! + b * position[j * 3]! + c * position[l * 3]!, a * position[i * 3 + 1]! + b * position[j * 3 + 1]! + c * position[l * 3 + 1]!, a * position[i * 3 + 2]! + b * position[j * 3 + 2]! + c * position[l * 3 + 2]!).sub(middle).applyQuaternion(q).divideScalar(radius);
        const [u, v] = [Math.floor((p.x * 0.5 + 0.5) * side), Math.floor((0.5 - p.y * 0.5) * side)];
        if (u < 0 || v < 0 || u >= side || v >= side || depth[v * side + u]! > p.z) continue;
        depth[v * side + u] = p.z;
        const at = (Math.min(info.height - 1, Math.floor((a * uv[i * 2 + 1]! + b * uv[j * 2 + 1]! + c * uv[l * 2 + 1]!) * info.height)) * info.width + Math.min(info.width - 1, Math.floor((a * uv[i * 2]! + b * uv[j * 2]! + c * uv[l * 2]!) * info.width))) * 3;
        n.fromArray(normal, i * 3).applyQuaternion(q);
        const light = 0.74 + 0.2 * Math.max(0, n.y * 0.5 + n.z * 0.7) + 0.12 * p.z;
        for (let e = 0; e < 3; e++) color[(v * side + u) * 3 + e] = (paint[at + e]! / 255) ** 2.2 * light;
      }
    // Four pixels a side make one, with what is not there as its alpha.
    const sprite = new Float32Array(SPRITE * SPRITE * 4);
    for (let y = 0; y < SPRITE; y++)
      for (let x = 0; x < SPRITE; x++) {
        const sum = [0, 0, 0, 0];
        for (let b = 0; b < rich; b++)
          for (let a = 0; a < rich; a++) {
            const at = (y * rich + b) * side + x * rich + a;
            if (depth[at] === -Infinity) continue;
            for (let e = 0; e < 3; e++) sum[e]! += color[at * 3 + e]!;
            sum[3]! += 1;
          }
        sprite.set(sum.map((s) => s / rich ** 2), (y * SPRITE + x) * 4);
      }
    sprites.push(sprite);
  }

  // Six strands, each a metre of twig that goes on into itself.
  const [w, h] = [STRAND.wide * STRAND.kinds, STRAND.high];
  const sheet = new Float32Array(w * h * 4);
  const lay = (kind: number, cx: number, cy: number, size: number, sprite: Float32Array, turn: number, light: number): void => {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const reach = Math.ceil(size * 0.72);
    for (let y = Math.floor(cy) - reach; y <= cy + reach; y++)
      for (let x = Math.floor(cx) - reach; x <= cx + reach; x++) {
        if (x < 3 || x >= STRAND.wide - 3) continue;
        const [a, b] = [(x - cx) / size, (y - cy) / size];
        const [u, v] = [(a * cos + b * sin + 0.5) * SPRITE - 0.5, (b * cos - a * sin + 0.5) * SPRITE - 0.5];
        if (u < 0 || v < 0 || u >= SPRITE - 1 || v >= SPRITE - 1) continue;
        // The sprite is larger than what it is laid down as: its mean over the pixel.
        const f = Math.max(1, Math.round(SPRITE / size));
        const got = [0, 0, 0, 0];
        for (let e = 0; e < f; e++)
          for (let d = 0; d < f; d++) {
            const at = (Math.min(SPRITE - 1, Math.floor(v) + e) * SPRITE + Math.min(SPRITE - 1, Math.floor(u) + d)) * 4;
            for (let c = 0; c < 4; c++) got[c]! += sprite[at + c]! / f ** 2;
          }
        const to = (((y % h) + h) % h * w + kind * STRAND.wide + x) * 4;
        for (let c = 0; c < 4; c++) sheet[to + c] = got[c]! * (c < 3 ? light : 1) + sheet[to + c]! * (1 - got[3]!);
      }
  };
  for (let kind = 0; kind < STRAND.kinds; kind++) {
    const [swing, phase, second] = [9 + r() * 8, r() * 6.28, r() * 6.28];
    const path = (y: number): number => STRAND.wide / 2 + swing * Math.sin((y / h) * 2 * Math.PI + phase) + 5 * Math.sin((y / h) * 6 * Math.PI + second);
    for (let y = 0; y < h; y++)
      for (let x = -3; x <= 3; x++) {
        const at = (y * w + kind * STRAND.wide + Math.round(path(y)) + x) * 4;
        const a = Math.max(0, 1 - Math.abs(x + Math.round(path(y)) - path(y)) / 2.4);
        sheet.set([0.05 * a, 0.024 * a, 0.02 * a, a].map((c, k) => Math.max(c, k === 3 ? sheet[at + 3]! : 0)), at);
      }
    const many = 38 + Math.round(r() * 7);
    for (let i = 0; i < many; i++) {
      const y = ((i + 0.2 + r() * 0.6) / many) * h;
      // A few buds stay shut, and here and there the twig is bare.
      if (r() < 0.07) continue;
      const size = (0.05 + r() * 0.034) * FINE;
      const across = (i % 2 === 0 ? 1 : -1) * (5 + r() * 30);
      const [cx, sprite, turn, light] = [path(y) + across, sprites[Math.floor(r() * VIEWS)]!, r() * 6.28, 0.86 + r() * 0.24];
      lay(kind, cx, y, size, sprite, turn, light);
    }
  }
  // Colours times their alpha: a smaller picture of it, divided by its own, has no dark rims.
  const sum = [0, 0, 0, 0];
  for (let i = 0; i < sheet.length; i += 4) for (let c = 0; c < 4; c++) sum[c]! += sheet[i + c]!;
  const out = Buffer.alloc(w * h * 4);
  let lit = 0;
  for (let i = 0; i < sheet.length; i += 4) {
    lit += sheet[i + 3]! > 0.5 ? 1 : 0;
    for (let c = 0; c < 3; c++) out[i + c] = Math.round(255 * Math.min(1, sheet[i + c]!) ** (1 / 2.2));
    out[i + 3] = Math.round(255 * Math.min(1, sheet[i + 3]!));
  }
  const file = join(LEVEL, 'textures/blossom-strands.webp');
  mkdirSync(dirname(file), { recursive: true });
  await sharp(out, { raw: { width: w, height: h, channels: 4 } }).webp({ quality: 88, alphaQuality: 90, effort: 6, exact: true }).toFile(file);
  console.log(`${file}: ${w} x ${h}, ${Math.round(statSync(file).size / 1024)} KB, ${((lit / (w * h)) * 100).toFixed(0)} % flowers, mean colour ${sum.slice(0, 3).map((c) => (c / sum[3]!).toFixed(3)).join(' ')}`);
  if (LOOK) {
    mkdirSync(resolve(LOOK), { recursive: true });
    await sharp(out, { raw: { width: w, height: h, channels: 4 } }).removeAlpha().jpeg({ quality: 88 }).toFile(join(resolve(LOOK), 'blossom.jpg'));
  }
}

/** The mossy ground: its colour, and its height as the upper half of the alpha (a picture loses its colours where that is 0). */
async function buildMoss(from: string): Promise<void> {
  const raw = async (map: string): Promise<{ data: Buffer; info: { width: number; height: number; channels: number } }> => sharp(join(from, `Ground037_1K-JPG_${map}.jpg`)).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  const [color, height] = [await raw('Color'), await raw('Displacement')];
  const { width: w, height: h } = color.info;
  const out = Buffer.alloc(w * h * 4);
  const step = height.data.length / (w * h);
  let [low, high] = [255, 0];
  for (let i = 0; i < w * h; i++) [low, high] = [Math.min(low, height.data[i * step]!), Math.max(high, height.data[i * step]!)];
  for (let i = 0; i < w * h; i++) out.set([color.data[i * 3]!, color.data[i * 3 + 1]!, color.data[i * 3 + 2]!, 128 + Math.round((127 * (height.data[i * step]! - low)) / Math.max(1, high - low))], i * 4);
  const file = join(LEVEL, 'textures/moss-ground.webp');
  await sharp(out, { raw: { width: w, height: h, channels: 4 } }).webp({ quality: 82, alphaQuality: 80, effort: 6, exact: true }).toFile(file);
  console.log(`${file}: ${w} x ${h}, ${Math.round(statSync(file).size / 1024)} KB`);
  const record = join(ROOT, 'assets/external/ambientcg/Ground037');
  mkdirSync(record, { recursive: true });
  writeFileSync(join(record, 'source.json'), `${JSON.stringify({ name: 'Ground037', title: 'Ground 037', author: 'Lennart Demes (ambientCG)', license: 'CC0-1.0', page: 'https://ambientcg.com/view?id=Ground037', download: 'https://ambientcg.com/get?file=Ground037_1K-JPG.zip', usedIn: 'content/stages/ancient-garden/textures/moss-ground.webp (scripts/build-cherry.ts moss)' }, null, 2)}\n`);
}

if (import.meta.main) {
  if (wanted.includes('moss')) await buildMoss(resolve(opt('--from', '.')));
  if (wanted.length === 0 || wanted.includes('tree')) await buildTree();
  if (wanted.length === 0 || wanted.includes('blossom')) await buildBlossom();
}
