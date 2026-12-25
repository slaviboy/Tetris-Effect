import { Document } from '@gltf-transform/core';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { boxesOf, cutModel, nearestOf, paintOf, pointsOf, roughOf, straightener, withoutPaper } from './model-cuts.ts';

/** Squares of one unit, lying flat, each at its own place: two triangles a square. */
function squares(places: readonly (readonly [number, number, number])[], uvs?: readonly (readonly [number, number])[]): Document {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  places.forEach(([x, y, z], i) => {
    position.push(x, y, z, x + 1, y, z, x + 1, y, z + 1, x, y, z + 1);
    for (let k = 0; k < 4; k++) uv.push(...(uvs?.[i] ?? [0, 0]));
    const o = i * 4;
    index.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  const accessor = (type: 'VEC3' | 'VEC2' | 'SCALAR', array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', accessor('VEC3', new Float32Array(position)))
    .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(uv)))
    .setIndices(accessor('SCALAR', new Uint16Array(index)))
    .setMaterial(doc.createMaterial('skin').setBaseColorFactor([0.2, 0.2, 0.2, 0.7]));
  // Inside a parent that moves and scales it, as downloads have them.
  const node = doc.createNode('piece').setMesh(doc.createMesh().addPrimitive(prim));
  doc.createScene().addChild(doc.createNode('parent').setScale([2, 2, 2]).setTranslation([10, 0, 0]).addChild(node));
  return doc;
}
/** A tower as downloads have them: two walls, a bell, and a roof of many tiles in two halves a hair apart. */
function tower(): Document {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene();
  const grey = doc.createMaterial('grey').setBaseColorFactor([0.2, 0.2, 0.2, 1]);
  const sheet = (name: string, y: number, cells: number, halves: readonly (readonly [number, number])[]): void => {
    const position: number[] = [];
    const index: number[] = [];
    for (const [from, to] of halves) {
      const first = position.length / 3;
      for (let j = 0; j <= cells; j++) for (let i = 0; i <= cells; i++) position.push(from + ((to - from) * i) / cells, y, (20 * j) / cells);
      for (let j = 0; j < cells; j++)
        for (let i = 0; i < cells; i++) {
          const a = first + j * (cells + 1) + i;
          index.push(a, a + cells + 1, a + 1, a + 1, a + cells + 1, a + cells + 2);
        }
    }
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(position)).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(index)).setBuffer(buffer))
      .setMaterial(grey);
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
  };
  sheet('1F wall', 0, 1, [[-10, 10]]);
  sheet('2F wall', 3, 1, [[-10, 10]]);
  sheet('a bell', 1, 1, [[-1, 1]]);
  sheet('roof', 10, 40, [[-20, -0.005], [0.005, 20]]);
  return doc;
}
const corners = (doc: Document): number[][] =>
  doc
    .getRoot()
    .listMeshes()
    .flatMap((m) => m.listPrimitives())
    .flatMap((p) => Array.from({ length: p.getAttribute('POSITION')!.getCount() }, (_, i) => p.getAttribute('POSITION')!.getElement(i, []).map((v) => Math.round(v * 1e4) / 1e4 + 0)));

describe('cutting a downloaded model', () => {
  it('reads boxes and colours from the options, and says what is wrong with them', () => {
    expect(boxesOf('0,0,0,1,1,1; 5,2,3,4,1,6')).toEqual([
      [0, 0, 0, 1, 1, 1],
      [4, 1, 3, 5, 2, 6],
    ]);
    expect(boxesOf('')).toEqual([]);
    expect(() => boxesOf('1,2,3')).toThrow('is no box');
    expect(paintOf('white=#f4f8ff, black.001=#E9F0FB')).toEqual({ white: '#f4f8ff', 'black.001': '#E9F0FB' });
    expect(() => paintOf('white=snow')).toThrow('is no colour');
  });

  it('keeps what lies in a box, in the space the model is seen in, and forgets the corners of the rest', async () => {
    // The parent doubles and moves: the second square lies at x 20 to 22.
    const doc = squares([[0, 0, 0], [5, 0, 0], [9, 0, 0]]);
    expect(await cutModel(doc, { keep: boxesOf('19,-1,-1,23,1,3') })).toEqual({ before: 6, after: 2 });
    const left = corners(doc);
    expect(left).toHaveLength(4);
    for (const [x] of left) expect(x).toBeGreaterThanOrEqual(20);
    const other = squares([[0, 0, 0], [5, 0, 0], [9, 0, 0]]);
    expect(await cutModel(other, { drop: boxesOf('19,-1,-1,23,1,3') })).toEqual({ before: 6, after: 4 });
    await expect(cutModel(squares([[0, 0, 0]]), { keep: boxesOf('500,0,0,501,1,1') })).rejects.toThrow('nothing is left');
  });

  it('drops the scraps that float beside the large pieces', async () => {
    // Three squares side by side share their edges; the fourth lies apart.
    const doc = squares([[0, 0, 0], [1, 0, 0], [2, 0, 0], [20, 4, 0]]);
    expect(await cutModel(doc, { pieces: 1 })).toEqual({ before: 8, after: 6 });
    expect(Math.max(...corners(doc).map(([x]) => x!))).toBe(16);
  });

  it('takes one of two trees with whole leaves, also where they reach past the other', async () => {
    // In the model's own space: a trunk of three squares from x 10, a leaf at x 16 that belongs to it, and another tree at x 30.
    const doc = squares([[0, 0, 0], [1, 0, 0], [2, 0, 0], [9, 0, 0], [10, 0, 0]]);
    expect(await cutModel(doc, { nearest: nearestOf('16,0,0; 30,0,0') })).toEqual({ before: 10, after: 6 });
    expect(Math.max(...corners(doc).map(([x]) => x!))).toBe(16);
    expect(() => nearestOf('1,1,1')).toThrow('two points or more');
    expect(nearestOf('')).toBeUndefined();
    expect(() => pointsOf('1,2')).toThrow('is no point');
  });

  it('drops what no photograph covered: the black parts of the texture', async () => {
    const doc = squares([[0, 0, 0], [5, 0, 0]], [[0.25, 0.5], [0.75, 0.5]]);
    const image = await sharp(Buffer.from([2, 3, 2, 190, 210, 220]), { raw: { width: 2, height: 1, channels: 3 } }).png().toBuffer();
    doc.getRoot().listMaterials()[0]!.setBaseColorTexture(doc.createTexture('photo').setImage(new Uint8Array(image)).setMimeType('image/png'));
    expect(await cutModel(doc, { pale: 0.1 })).toEqual({ before: 4, after: 2 });
    for (const [x] of corners(doc)) expect(x).toBeGreaterThanOrEqual(20);
  });

  it('stands what is left on the ground, its middle in the origin', async () => {
    const doc = squares([[0, -3, 0], [5, 4, 6]]);
    await cutModel(doc, { stand: true });
    const all = corners(doc);
    const reach = [0, 1, 2].map((k) => [Math.min(...all.map((c) => c[k]!)), Math.max(...all.map((c) => c[k]!))]);
    expect(reach).toEqual([[-6, 6], [0, 14], [-7, 7]]);
  });

  it('lifts a thing off the ground it was scanned on, also when that ground is a slope with a hump in it, and lays the ground level', async () => {
    // A field of squares that rises to the right and bows in the middle; on it a block of nine squares, two units high, and one of its walls down to the ground.
    const lie = (x: number, z: number): number => 0.12 * x + 1.2 * Math.exp(-((x - 14) ** 2 + (z - 14) ** 2) / 90);
    const field: [number, number, number][] = [];
    for (let x = 0; x < 28; x++) for (let z = 0; z < 28; z++) field.push([x, lie(x, z), z]);
    const block: [number, number, number][] = [];
    for (let x = 4; x < 7; x++) for (let z = 4; z < 7; z++) block.push([x, lie(x, z) + 2, z]);
    const doc = squares([...field, ...block]);
    const { after } = await cutModel(doc, { lift: 1 });
    // The parent doubles everything: the block is 4 high, the ground may keep nothing.
    expect(after).toBe(block.length * 2);
    for (const [, y] of corners(doc)) {
      expect(y).toBeGreaterThan(3.2);
      expect(y).toBeLessThan(5);
    }
  });

  it('paints and leaves out meshes by a name with a star in it, all of one colour in one material', async () => {
    const doc = tower();
    await cutModel(doc, { paint: { '*wall': '#9c3a26' }, without: ['*bell*'] });
    const meshes = doc.getRoot().listMeshes();
    expect(meshes.map((m) => m.getName())).toEqual(['1F wall', '2F wall', 'roof']);
    const of = (i: number) => meshes[i]!.listPrimitives()[0]!.getMaterial()!;
    expect(of(0)).toBe(of(1));
    expect(of(0).getName()).toBe('coat #9c3a26');
    expect(of(0).getBaseColorFactor()[0]).toBeCloseTo(0.332, 2);
    expect(of(2).getName()).toBe('grey');
    await expect(cutModel(tower(), { paint: { '*door*': '#ffffff' } })).rejects.toThrow('no mesh named *door*; there are: 1F wall');
  });

  it('fuses a far building until about so many triangles are left, without a gap between its halves', async () => {
    const doc = tower();
    const { before, after } = await cutModel(doc, { far: 900 });
    expect(before).toBe(2 * 2 * 40 * 40 + 3 * 2);
    expect(after).toBeLessThan(1100);
    expect(after).toBeGreaterThan(300);
    const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
    expect(prims.length).toBe(1);
    const [pos, idx] = [prims[0]!.getAttribute('POSITION')!, prims[0]!.getIndices()!.getArray()!];
    const corner = (i: number): number[] => pos.getElement(idx[i]!, []);
    let across = 0;
    let low = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const xs = [corner(t)[0]!, corner(t + 1)[0]!, corner(t + 2)[0]!];
      if (corner(t)[1]! < 5) low += 1;
      else if (Math.min(...xs) <= 0.001 && Math.max(...xs) >= -0.001) across += 1;
    }
    expect(across).toBeGreaterThan(5);
    // Parts of a few triangles are not fused away, and the roof looks up as it did.
    expect(low).toBe(6);
    expect(prims[0]!.getAttribute('NORMAL')!.getElement(0, []).map((v) => Math.round(v) + 0)).toEqual([0, 1, 0]);
  });

  it('paints a material and leaves its shape, and asks for names that exist', async () => {
    const doc = squares([[0, 0, 0]]);
    expect(await cutModel(doc, { paint: { skin: '#ffffff' } })).toEqual({ before: 0, after: 0 });
    expect(doc.getRoot().listMaterials()[0]!.getBaseColorFactor()).toEqual([1, 1, 1, 0.7]);
    expect(corners(doc)[0]).toEqual([0, 0, 0]);
    await expect(cutModel(doc, { paint: { feather: '#ffffff' } })).rejects.toThrow('no material named feather; there are: skin');
  });

  it('leaves out what is made of a material, also from a model that moves', async () => {
    const doc = squares([[0, 0, 0]]);
    const root = doc.getRoot();
    const other = squares([[5, 0, 0]]).getRoot().listMeshes()[0]!.listPrimitives()[0]!;
    const bundle = doc
      .createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(other.getAttribute('POSITION')!.getArray()!)).setBuffer(root.listBuffers()[0]!))
      .setMaterial(doc.createMaterial('bundle'));
    root.listNodes()[0]!.addChild(doc.createNode('carried').setMesh(doc.createMesh('bundle').addPrimitive(bundle)));
    const turn = doc.createAnimationSampler().setInput(doc.createAccessor().setArray(new Float32Array([0]))).setOutput(doc.createAccessor().setType('VEC4').setArray(new Float32Array([0, 0, 0, 1])));
    doc.createAnimation('flap').addSampler(turn).addChannel(doc.createAnimationChannel().setTargetNode(root.listNodes()[0]!).setTargetPath('rotation').setSampler(turn));
    await cutModel(doc, { without: ['bundle'] });
    expect(root.listMeshes().flatMap((m) => m.listPrimitives()).map((p) => p.getMaterial()?.getName())).toEqual(['skin']);
    expect(root.listAnimations()).toHaveLength(1);
    await expect(cutModel(doc, { without: ['basket'] })).rejects.toThrow('no material named basket');
    await expect(cutModel(doc, { without: ['skin'] })).rejects.toThrow('nothing is left');
  });

  it('lays a bent body out straight along the line through it, its head looking along -z', async () => {
    // A quarter of a ring of radius 10, from the head in [10, 0, 0] round to the tail in [0, 0, 10].
    const ring = (a: number, r = 10, y = 0): [number, number, number] => [Math.cos(a) * r, y, Math.sin(a) * r];
    const lay = straightener(Array.from({ length: 9 }, (_, i) => ring((i / 8) * (Math.PI / 2))));
    // To a hundredth of the radius: the ends of the line are drawn a little less round than the ring.
    const near = (got: readonly number[], want: readonly number[], what: string, off = 0.12): void => want.forEach((v, k) => expect(Math.abs(got[k]! - v), `${what}, ${k}`).toBeLessThan(off));
    for (const a of [0, 0.3, 0.8, 1.2, Math.PI / 2]) {
      near(lay(...ring(a)).at, [0, 0, 10 * a], `spine at ${a}`);
      // What lies outside the bend comes to lie on one side, as far away as it was, and what is above stays above: nothing is mirrored.
      const beside = lay(...ring(a, 11, 0.5));
      near(beside.at, [1, 0.5, 10 * a], `beside ${a}`);
      near(beside.turn([Math.cos(a), 0, Math.sin(a)]), [1, 0, 0], `normal at ${a}`);
    }
    // In front of the head and behind the tail it goes straight on.
    near(lay(10, 0, -2).at, [0, 0, -2], 'in front of the head', 0.25);
    near(lay(-3, 0, 10).at, [0, 0, 10 * (Math.PI / 2) + 3], 'behind the tail', 0.35);
    expect(() => straightener([[0, 0, 0]])).toThrow('two points or more');

    // The same through the cutting: squares in a row along x become a row along z.
    const doc = squares([[0, 0, 0], [1, 0, 0], [2, 0, 0]]);
    expect(await cutModel(doc, { straighten: pointsOf('10,0,1; 13,0,1; 16,0,1') })).toEqual({ before: 6, after: 6 });
    const all = corners(doc);
    const reach = [0, 1, 2].map((k) => [Math.min(...all.map((c) => c[k]!)), Math.max(...all.map((c) => c[k]!))]);
    expect(reach).toEqual([[-1, 1], [0, 0], [0, 6]]);

    // What lies behind the first unit is drawn together to half its length, and nothing before it moves.
    expect(await cutModel(doc, { shorten: { behind: 1, to: 0.5 } })).toEqual({ before: 6, after: 6 });
    expect([...new Set(corners(doc).map((c) => c[2]!))].sort((a, b) => a - b)).toEqual([0, 1.5, 2.5, 3.5]);
  });

  it('sets panes into a wall, which a world can light by their name', async () => {
    const doc = squares([[0, 0, 0]]);
    await cutModel(doc, { panes: boxesOf('1,2,5,3,6,5.2') });
    const window = doc.getRoot().listMeshes().find((m) => m.getName() === 'window')!.listPrimitives()[0]!;
    expect(window.getMaterial()!.getName()).toBe('window');
    expect(window.getMaterial()!.getDoubleSided()).toBe(true);
    const at = Array.from({ length: 4 }, (_, i) => window.getAttribute('POSITION')!.getElement(i, []).map((v) => Math.round(v * 1e4) / 1e4));
    expect(at).toEqual([[1, 2, 5.1], [3, 2, 5.1], [3, 6, 5.1], [1, 6, 5.1]]);
  });
});

describe('the shine of a material', () => {
  it('is set by name', async () => {
    expect(roughOf('Material=0.92,Old = wood=1')).toEqual({ Material: 0.92, 'Old = wood': 1 });
    expect(roughOf('')).toEqual({});
    expect(() => roughOf('Material=shiny')).toThrow(/material=0..1/);
    const doc = squares([[0, 0, 0]]);
    const skin = doc.getRoot().listMaterials()[0]!.setRoughnessFactor(0);
    await cutModel(doc, { rough: { skin: 0.9 } });
    expect(skin.getRoughnessFactor()).toBeCloseTo(0.9);
    await expect(cutModel(doc, { rough: { hide: 0.9 } })).rejects.toThrow(/no material named hide/);
  });
});

describe('cards painted on white paper', () => {
  /** A dark tuft in the left half of a white card. */
  const card = async (): Promise<Uint8Array> => {
    const [w, h] = [64, 32];
    const data = Buffer.alloc(w * h * 3, 255);
    for (let y = 0; y < h; y++) for (let x = 0; x < w / 2; x++) data.set([40, 30, 20], (y * w + x) * 3);
    return new Uint8Array(await sharp(data, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer());
  };

  it('lose the paper and keep what is painted, with its colour drawn out over the edge', async () => {
    const { data, info } = await sharp(await withoutPaper(await card())).raw().toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(4);
    const at = (x: number, y: number): number[] => [...data.subarray((y * 64 + x) * 4, (y * 64 + x) * 4 + 4)];
    expect(at(10, 16)).toEqual([40, 30, 20, 255]);
    expect(at(50, 16)[3]).toBe(0);
    // Just outside the edge nothing is seen, and nothing is white either.
    const [r, g, b, a] = at(32, 16) as [number, number, number, number];
    expect(a).toBe(0);
    expect(Math.max(r, g, b)).toBeLessThan(80);
  });

  it('are cut out only for the materials named, which get a picture of their own', async () => {
    const doc = squares([[0, 0, 0]]);
    const texture = doc.createTexture('all').setMimeType('image/png').setImage(await card());
    const skin = doc.getRoot().listMaterials()[0]!.setBaseColorTexture(texture);
    const fur = doc.createMaterial('fur').setBaseColorTexture(texture);
    await cutModel(doc, { cards: ['fur'] });
    expect(fur.getAlphaMode()).toBe('MASK');
    expect(skin.getAlphaMode()).toBe('OPAQUE');
    expect(skin.getBaseColorTexture()).toBe(texture);
    expect(fur.getBaseColorTexture()).not.toBe(texture);
    await expect(cutModel(doc, { cards: ['wool'] })).rejects.toThrow(/no material named wool/);
  });
});
