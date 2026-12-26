/**
 * NASA's own models of the rover Perseverance and the helicopter Ingenuity as models for the game: one mesh for
 * every part that moves, one picture for all of them, no face finer than the eye can see, and at every corner
 * how much of the light of the sky and of the ground arrives there. `build-mars.ts rover|copter` calls this.
 *
 * The logos of NASA and JPL are protected: they are painted out.
 */
import { join } from 'node:path';
import { Document, NodeIO, type Material, type Node, type Texture } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { cutSmall, halfRoom, openTo, shelved } from './craft-shape.ts';
import { Rays } from './light.ts';
import { ROOT, writeModel } from './scan.ts';

export interface CraftPart {
  readonly name: string;
  /** The nodes whose surfaces are its own, with all that hangs on them. The first part takes what no other one claims. */
  readonly nodes: readonly string[];
  /** The point it turns about, metres. */
  readonly pivot: readonly [number, number, number];
  readonly parent?: string;
}

export interface Craft {
  /** NASA's file, under `assets/external/nasa/`. */
  readonly file: string;
  readonly parts: readonly CraftPart[];
  /** Materials that are left out. */
  readonly without: RegExp;
  /** Places of its pictures (points from x to x and from y to y) that take the colour of what is round them. */
  readonly paint: readonly { readonly picture: string; readonly box: readonly [number, number, number, number] }[];
  readonly picture: readonly [wide: number, high: number];
  /** Its pictures are laid into the common one this many times smaller. */
  readonly shrink: number;
  /** How far the simpler surface may lie from the true one, and how long a side of a face may be: metres. */
  readonly off: number;
  readonly side: number;
  /** The square of ground under it whose shade is worked out: metres to every side of the middle, and points along a side. */
  readonly shade: { readonly half: number; readonly points: number };
}

export const PERSEVERANCE: Craft = {
  file: 'perseverance/25042_Perseverance.glb',
  parts: [
    { name: 'body', nodes: [], pivot: [0, 0, 0] },
    { name: 'mast', nodes: ['top'], pivot: [-0.557, 1.79, 0.713], parent: 'body' },
    { name: 'head', nodes: ['head'], pivot: [-0.557, 1.922, 0.713], parent: 'mast' },
    { name: 'dish', nodes: ['antenna_hg'], pivot: [0.418, 1.284, -0.394], parent: 'body' },
    { name: 'turret', nodes: ['turret_obj'], pivot: [0.272, 1.728, 1.985], parent: 'body' },
  ],
  without: /^transparent$/,
  paint: [
    { picture: 'arm_graphics', box: [104, 272, 292, 342] },
    { picture: 'mars_2020_03', box: [184, 892, 282, 937] },
    { picture: 'mars_2020_03', box: [393, 839, 470, 889] },
    { picture: 'blade', box: [16, 158, 156, 214] },
    { picture: 'blade', box: [884, 393, 1016, 508] },
  ],
  picture: [4096, 1536],
  shrink: 1.35,
  off: 0.0022,
  side: 0.13,
  shade: { half: 3.2, points: 128 },
};

export const INGENUITY: Craft = {
  file: 'ingenuity/25043_Ingenuity_v3.glb',
  parts: [
    { name: 'body', nodes: [], pivot: [0, 0, 0] },
    { name: 'upper', nodes: ['rotors_01'], pivot: [-0.002, 0.453, 0], parent: 'body' },
    { name: 'lower', nodes: ['rotors_02'], pivot: [-0.002, 0.354, 0], parent: 'body' },
  ],
  without: /^$/,
  paint: [
    { picture: 'blade', box: [16, 158, 156, 214] },
    { picture: 'blade', box: [884, 393, 1016, 508] },
  ],
  picture: [1280, 520],
  shrink: 2,
  off: 0.0006,
  side: 0.05,
  shade: { half: 1, points: 96 },
};

/** Numbers a corner while it is worked on: place, the way it faces, place in the picture, colour, metal, rough. */
const SIZE = 13;

/** A material's own numbers and where its picture lies in the common one. */
interface Look {
  readonly numbers: readonly number[];
  readonly at: (u: number, v: number) => readonly [number, number];
}

/** One picture of all of a model's pictures, and how each of its materials looks in it. */
async function together(craft: Craft, materials: readonly Material[]): Promise<{ readonly picture: Buffer; readonly looks: Map<Material, Look> }> {
  const [W, H] = craft.picture;
  const textures = [...new Set(materials.map((m) => m.getBaseColorTexture()).filter((t): t is Texture => t !== null))];
  const plates: { readonly data: Buffer; readonly wide: number; readonly high: number }[] = [];
  for (const t of textures) {
    const { data, info } = await sharp(t.getImage()!).flatten({ background: '#ffffff' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    for (const { box } of craft.paint.filter((p) => p.picture === t.getName())) {
      const [x0, y0, x1, y1] = box;
      const rim = [0, 0, 0];
      let many = 0;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++)
          if (x === x0 || y === y0 || x === x1 - 1 || y === y1 - 1) {
            for (let c = 0; c < 3; c++) rim[c] = rim[c]! + data[(y * info.width + x) * 3 + c]!;
            many++;
          }
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) data[(y * info.width + x) * 3 + c] = Math.round(rim[c]! / many);
    }
    const [wide, high] = [info.width, info.height].map((v) => Math.round(v / craft.shrink)) as [number, number];
    plates.push({ data: craft.shrink === 1 ? data : await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).resize(wide, high, { fit: 'fill' }).raw().toBuffer(), wide, high });
  }
  // The last one is plain white, for what has a colour and no picture.
  plates.push({ data: Buffer.alloc(16 * 16 * 3, 255), wide: 16, high: 16 });
  const spots = shelved(plates.map((p) => [p.wide, p.high]), W, H);
  const picture = await sharp({ create: { width: W, height: H, channels: 3, background: '#808080' } })
    .composite(plates.map((p, i) => ({ input: p.data, raw: { width: p.wide, height: p.high, channels: 3 as const }, left: spots[i]!.x, top: spots[i]!.y })))
    .webp({ quality: 88, effort: 5, smartSubsample: true })
    .toBuffer();
  const looks = new Map<Material, Look>();
  for (const m of materials) {
    const t = m.getBaseColorTexture();
    const i = t ? textures.indexOf(t) : textures.length;
    const [plate, spot] = [plates[i]!, spots[i]!];
    const [r, g, b, a] = m.getBaseColorFactor();
    // Glass is drawn as what stands behind a lens: nearly black, and as smooth as it is.
    const glass = m.getAlphaMode() === 'BLEND' || a < 1 || /glass/i.test(m.getName());
    looks.set(m, {
      numbers: glass ? [0.02, 0.022, 0.028, 0, 0.06] : [r, g, b, m.getMetallicFactor(), m.getRoughnessFactor()],
      at: (u, v) => (t && !glass ? [(spot.x + 0.75 + Math.min(1, Math.max(0, u)) * (plate.wide - 1.5)) / W, (spot.y + 0.75 + Math.min(1, Math.max(0, v)) * (plate.high - 1.5)) / H] : [(spots[textures.length]!.x + 8) / W, (spots[textures.length]!.y + 8) / H]),
    });
  }
  return { picture, looks };
}

/** Joins corners that are the same in all their numbers, and takes off the faces nobody could tell from the ones beside them. */
async function light(corner: number[], off: number): Promise<{ readonly corner: Float32Array; readonly index: Uint32Array }> {
  const at = new Map<string, number>();
  const kept: number[] = [];
  const index = new Uint32Array(corner.length / SIZE);
  for (let i = 0; i < index.length; i++) {
    const c = corner.slice(i * SIZE, i * SIZE + SIZE);
    const key = c.map((v, k) => Math.round(v * (k < 3 ? 1e5 : k < 6 ? 60 : k < 8 ? 2e4 : 200))).join();
    let to = at.get(key);
    if (to === undefined) {
      to = kept.length / SIZE;
      kept.push(...c);
      at.set(key, to);
    }
    index[i] = to;
  }
  const all = Float32Array.from(kept);
  const n = all.length / SIZE;
  const [place, beside] = [new Float32Array(n * 3), new Float32Array(n * 5)];
  for (let i = 0; i < n; i++) {
    place.set(all.subarray(i * SIZE, i * SIZE + 3), i * 3);
    beside.set(all.subarray(i * SIZE + 3, i * SIZE + 8), i * 5);
  }
  await MeshoptSimplifier.ready;
  // A face may turn by a few degrees, and its picture slip by a point or two.
  const [fewer] = MeshoptSimplifier.simplifyWithAttributes(index, place, 3, beside, 5, [0.008, 0.008, 0.008, 1.2, 0.8], null, 0, off, ['ErrorAbsolute']);
  return { corner: all, index: fewer };
}

/** Builds a model of the game out of one of NASA's: `<name>.glb`, and the shade on the ground under it. */
export async function buildCraft(craft: Craft, to: string, shadeTo: string, say: (line: string) => void = console.log): Promise<void> {
  const source = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(join(ROOT, 'assets/external/nasa', craft.file));
  const root = source.getRoot();
  const used = root.listMaterials().filter((m) => !craft.without.test(m.getName()));
  const { picture, looks } = await together(craft, used);
  const corners = craft.parts.map(() => [] as number[]);
  const walk = (node: Node, above: number): void => {
    const own = craft.parts.findIndex((p) => p.nodes.includes(node.getName()));
    const part = own >= 0 ? own : above;
    const m = node.getWorldMatrix();
    for (const p of node.getMesh()?.listPrimitives() ?? []) {
      const look = looks.get(p.getMaterial()!);
      if (!look) continue;
      const [place, normal, uv] = [p.getAttribute('POSITION')!, p.getAttribute('NORMAL')!, p.getAttribute('TEXCOORD_0')];
      const index = p.getIndices()!;
      const [a, b, c] = [[0, 0, 0], [0, 0, 0], [0, 0]];
      for (let k = 0; k < index.getCount(); k++) {
        const i = index.getScalar(k);
        place.getElement(i, a);
        normal.getElement(i, b);
        uv?.getElement(i, c);
        const turned = [0, 1, 2].map((q) => m[q]! * b[0]! + m[q + 4]! * b[1]! + m[q + 8]! * b[2]!);
        const long = Math.hypot(...turned) || 1;
        corners[part]!.push(...[0, 1, 2].map((q) => m[q]! * a[0]! + m[q + 4]! * a[1]! + m[q + 8]! * a[2]! + m[q + 12]!), ...turned.map((v) => v / long), ...look.at(c[0]!, c[1]!), ...look.numbers);
      }
    }
    for (const child of node.listChildren()) walk(child, part);
  };
  for (const scene of root.listScenes()) for (const node of scene.listChildren()) walk(node, 0);
  const before = corners.reduce((n, c) => n + c.length / SIZE / 3, 0);
  const parts = [];
  for (const c of corners) {
    const { corner, index } = await light(c, craft.off);
    parts.push(cutSmall({ size: SIZE, corner, index }, craft.side));
  }
  const faces = parts.reduce((n, p) => n + p.index.length / 3, 0);

  // ---- All of it together, for the rays.
  const [position, index] = [new Float32Array(parts.reduce((n, p) => n + p.corner.length / SIZE, 0) * 3), new Uint32Array(faces * 3)];
  let [at, t] = [0, 0];
  for (const p of parts) {
    for (let i = 0; i < p.corner.length / SIZE; i++) position.set(p.corner.subarray(i * SIZE, i * SIZE + 3), (at + i) * 3);
    index.set(p.index.map((i) => i + at), t);
    at += p.corner.length / SIZE;
    t += p.index.length;
  }
  const rays = new Rays({ position, index });
  const { half, points } = craft.shade;
  const out = new Float64Array(2);
  const shade = new Float32Array(points * points);
  const many = halfRoom(96);
  for (let k = 0; k < shade.length; k++) {
    openTo(rays, [(((k % points) + 0.5) / points) * 2 * half - half, 0.004, ((Math.floor(k / points) + 0.5) / points) * 2 * half - half], [0, 1, 0], many, () => 1, out);
    shade[k] = out[0]!;
  }
  const onGround = (x: number, z: number): number => {
    const [i, j] = [Math.floor(((x + half) / (2 * half)) * points), Math.floor(((z + half) / (2 * half)) * points)];
    return i < 0 || j < 0 || i >= points || j >= points ? 1 : shade[j * points + i]!;
  };
  // The shade ends at the edge of its picture without a line.
  const bytes = Buffer.from(shade.map((v, k) => {
    const [x, z] = [((k % points) + 0.5) / points, (Math.floor(k / points) + 0.5) / points].map((q) => Math.min(q, 1 - q) * 2) as [number, number];
    return Math.round(255 * (1 - (1 - v) * Math.min(1, Math.min(x, z) * 8)));
  }));
  await sharp(bytes, { raw: { width: points, height: points, channels: 1 } }).webp({ lossless: true }).toFile(shadeTo);

  // ---- The model.
  const doc = new Document();
  const buffer = doc.createBuffer();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const material = doc.createMaterial('craft').setBaseColorTexture(doc.createTexture('craft').setImage(new Uint8Array(picture)).setMimeType('image/webp'));
  const scene = doc.createScene('craft');
  const nodes = new Map<string, Node>();
  const fine = halfRoom(56);
  for (const [k, part] of craft.parts.entries()) {
    const { corner, index: own } = parts[k]!;
    const n = corner.length / SIZE;
    const data = { place: new Float32Array(n * 3), normal: new Float32Array(n * 3), uv: new Float32Array(n * 2), colour: new Float32Array(n * 4), light: new Float32Array(n * 4) };
    for (let i = 0; i < n; i++) {
      const c = corner.subarray(i * SIZE, i * SIZE + SIZE);
      const long = Math.hypot(c[3]!, c[4]!, c[5]!) || 1;
      const face = [c[3]! / long, c[4]! / long, c[5]! / long] as const;
      openTo(rays, [c[0]! + face[0] * 0.005, Math.max(0.002, c[1]! + face[1] * 0.005), c[2]! + face[2] * 0.005], face, fine, onGround, out);
      data.place.set([c[0]! - part.pivot[0], c[1]! - part.pivot[1], c[2]! - part.pivot[2]], i * 3);
      data.normal.set(face, i * 3);
      data.uv.set(c.subarray(6, 8), i * 2);
      data.colour.set(c.subarray(8, 12), i * 4);
      data.light.set([out[0]!, out[1]!, c[12]!, 0], i * 4);
    }
    const accessor = (type: 'VEC2' | 'VEC3' | 'VEC4', array: Float32Array<ArrayBuffer>) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const primitive = doc
      .createPrimitive()
      .setMaterial(material)
      .setAttribute('POSITION', accessor('VEC3', data.place))
      .setAttribute('NORMAL', accessor('VEC3', data.normal))
      .setAttribute('TEXCOORD_0', accessor('VEC2', data.uv))
      .setAttribute('COLOR_0', accessor('VEC4', data.colour))
      .setAttribute('_LIGHT', accessor('VEC4', data.light))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(own)).setBuffer(buffer));
    const above = craft.parts.find((p) => p.name === part.parent)?.pivot ?? [0, 0, 0];
    // Packing moves a surface into the middle of its numbers: the joint keeps its place in a node of its own.
    const surface = doc.createNode(`${part.name}-surface`).setMesh(doc.createMesh(part.name).addPrimitive(primitive));
    const node = doc.createNode(part.name).setTranslation([part.pivot[0] - above[0]!, part.pivot[1] - above[1]!, part.pivot[2] - above[2]!]).addChild(surface);
    nodes.set(part.name, node);
    if (part.parent) nodes.get(part.parent)!.addChild(node);
    else scene.addChild(node);
    say(`  ${part.name}: ${own.length / 3} faces, ${n} corners`);
  }
  say(`  ${Math.round(before)} faces became ${faces}; its picture has ${(picture.length / 1e6).toFixed(1)} MB`);
  await writeModel(doc, to);
}
