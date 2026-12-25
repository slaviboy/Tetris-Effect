/**
 * What is cut out of a downloaded model before it goes into the game, and how its parts are painted:
 * one group of ice towers out of a scan of a whole park, a glacier's front without the black parts
 * no photograph covered, a gull that becomes a white snow petrel. Used by `fetch-sketchfab.ts`.
 */
import { type Document, type Material, type Node, Primitive } from '@gltf-transform/core';
import { clearNodeParent, clearNodeTransform, compactPrimitive, flatten, join, prune, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

/** A box in the model's own space: x0, y0, z0, x1, y1, z1. */
export type Box = readonly number[];
export type Point = readonly number[];

export interface Cuts {
  /** Only what lies in one of these stays (judged by the middle of each triangle). */
  readonly keep?: readonly Box[];
  /** What lies in one of these goes. */
  readonly drop?: readonly Box[];
  /** Triangles whose texture is darker than this (0..1) go: the black parts a scan never saw. */
  readonly pale?: number;
  /**
   * The ground a scan stands on is found, laid level at a height of 0 and taken away, with all that is
   * lower than this over it (in the model's own units): a wreck without its beach. What is cut open
   * there belongs under the sand of the place it goes to.
   */
  readonly lift?: number;
  /** Only this many of the largest connected pieces stay: floating scraps go. */
  readonly pieces?: number;
  /**
   * Whole connected pieces stay that come closer to one of the `ours` than to any of the `others`: one of
   * two palms that lean out of one foot, or three canes of a thicket, with all their own leaves.
   */
  readonly nearest?: { readonly ours: readonly Point[]; readonly others: readonly Point[] };
  /**
   * A line through a bent body, from its head to the end of its tail: the body is laid out straight
   * along it, the head looking along -z, for a world that bends it itself (a koi modelled in a turn).
   */
  readonly straighten?: readonly Point[];
  /**
   * What lies further back than `behind` along z is drawn together to this share of its length: a dragon
   * whose head is lost on its long body, once it is straight.
   */
  readonly shorten?: { readonly behind: number; readonly to: number };
  /** The middle of its footprint comes to stand in the origin, its lowest point on the ground. */
  readonly stand?: boolean;
  /** Colours by the name of the material, or of the meshes that fit a name with a `*` in it. */
  readonly paint?: Readonly<Record<string, string>>;
  /** What is made of one of these materials goes (the bundle a stork carries), or the meshes whose name fits one with a `*` in it. */
  readonly without?: readonly string[];
  /**
   * Materials whose cards were painted on white paper and lost the mask that cuts them out (the tufts of
   * a wolf): the white becomes see-through.
   */
  readonly cards?: readonly string[];
  /** How rough these materials are, 0..1: some downloads call a coat of fur as smooth as a mirror. */
  readonly rough?: Readonly<Record<string, number>>;
  /**
   * Flat panes set into it, each across the thinnest side of its box, all of a material called
   * `window`: something for a world to light in a house that has only holes in its walls.
   */
  readonly panes?: readonly Box[];
  /**
   * About so many triangles are left, everything smaller than a cell fused with its neighbours: for a
   * building of a million tiles and rafters that is only ever seen small.
   */
  readonly far?: number;
}

/** How rough each material is, from an option: `Material=0.9,Nails=0.6`. */
export function roughOf(text: string): Record<string, number> {
  return Object.fromEntries(
    text
      .split(',')
      .filter(Boolean)
      .map((pair) => {
        const at = pair.lastIndexOf('=');
        const value = Number(pair.slice(at + 1));
        if (at < 1 || !(value >= 0 && value <= 1)) throw new Error(`--rough takes material=0..1, not "${pair}"`);
        return [pair.slice(0, at).trim(), value];
      }),
  );
}

/** Boxes from an option: six numbers each, several parted by a semicolon. */
export function boxesOf(text: string): Box[] {
  return text
    .split(';')
    .map((b) => b.trim())
    .filter(Boolean)
    .map((b) => {
      const n = b.split(',').map(Number);
      if (n.length !== 6 || n.some(Number.isNaN)) throw new Error(`"${b}" is no box: x0,y0,z0,x1,y1,z1`);
      return [Math.min(n[0]!, n[3]!), Math.min(n[1]!, n[4]!), Math.min(n[2]!, n[5]!), Math.max(n[0]!, n[3]!), Math.max(n[1]!, n[4]!), Math.max(n[2]!, n[5]!)];
    });
}

/** Points from an option: three numbers each, several parted by a semicolon. */
export function pointsOf(text: string): Point[] {
  return text
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const n = p.split(',').map(Number);
      if (n.length !== 3 || n.some(Number.isNaN)) throw new Error(`"${p}" is no point: x,y,z`);
      return n;
    });
}

/** What is wanted and what is not, as points: `a;b|c;d`; without a bar the first against the others. */
export function nearestOf(text: string): Cuts['nearest'] {
  if (!text.trim()) return undefined;
  const [left, right] = text.split('|').map(pointsOf) as [Point[], Point[]?];
  const [ours, others] = right ? [left, right] : [left.slice(0, 1), left.slice(1)];
  if (ours.length === 0 || others.length === 0) throw new Error('--nearest takes two points or more: what is wanted, and the others');
  return { ours, others };
}

/** Colours from an option: `white=#f4f8ff,black=#e9f0fb`, or `*Wall*=#9c3a26` for meshes. */
export function paintOf(text: string): Record<string, string> {
  const colours: Record<string, string> = {};
  for (const one of text.split(',').map((c) => c.trim()).filter(Boolean)) {
    const at = one.lastIndexOf('=');
    const hex = one.slice(at + 1);
    if (at < 1 || !/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`"${one}" is no colour: <material>=#rrggbb`);
    colours[one.slice(0, at)] = hex;
  }
  return colours;
}

const inside = (b: Box, x: number, y: number, z: number): boolean => x >= b[0]! && x <= b[3]! && y >= b[1]! && y <= b[4]! && z >= b[2]! && z <= b[5]!;
const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** Which corners belong together: a scan's pieces, across its seams and materials. */
class Joined {
  private readonly parent: number[] = [];
  private readonly at = new Map<string, number>();
  private readonly grid: number;
  constructor(grid: number) {
    this.grid = grid;
  }
  corner(x: number, y: number, z: number): number {
    const key = `${Math.round(x / this.grid)},${Math.round(y / this.grid)},${Math.round(z / this.grid)}`;
    let i = this.at.get(key);
    if (i === undefined) this.at.set(key, (i = this.parent.push(this.parent.length) - 1));
    return i;
  }
  root(i: number): number {
    while (this.parent[i] !== i) i = this.parent[i] = this.parent[this.parent[i]!]!;
    return i;
  }
  join(a: number, b: number): void {
    this.parent[this.root(a)] = this.root(b);
  }
}

type Three = [number, number, number];
const cross = (a: Three, b: Three): Three => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Three, b: Three): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Three): Three => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * Pulls the smooth line through `points` straight. Every place keeps its distance beside and above
 * the line and comes to lie as far back as the line had run where it passed nearest; `turn` does the
 * same to a direction there. In front of the head and behind the tail the line goes straight on.
 */
export function straightener(points: readonly Point[]): (x: number, y: number, z: number) => { at: Three; turn: (v: Three) => Three } {
  if (points.length < 2) throw new Error('--straighten takes two points or more, from the head to the tail');
  const line: Three[] = [];
  const pick = (i: number): Point => points[i] ?? (i < 0 ? points[0]!.map((v, k) => 2 * v - points[1]![k]!) : points.at(-1)!.map((v, k) => 2 * v - points.at(-2)![k]!));
  const per = 40;
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [pick(i - 1), pick(i), pick(i + 1), pick(i + 2)];
    for (let n = 0; n < per; n++) {
      const f = n / per;
      line.push([0, 1, 2].map((k) => 0.5 * (2 * b[k]! + (c[k]! - a[k]!) * f + (2 * a[k]! - 5 * b[k]! + 4 * c[k]! - d[k]!) * f * f + (3 * b[k]! - a[k]! - 3 * c[k]! + d[k]!) * f * f * f)) as Three);
    }
  }
  line.push([...points.at(-1)!] as Three);
  const run = [0];
  for (let i = 1; i < line.length; i++) run.push(run[i - 1]! + Math.hypot(...([0, 1, 2].map((k) => line[i]![k]! - line[i - 1]![k]!) as Three)));
  // Which way it leads at each of its points: a corner between two of them would tear the body.
  const lead = line.map((_, i) => unit([0, 1, 2].map((k) => line[Math.min(line.length - 1, i + 1)]![k]! - line[Math.max(0, i - 1)]![k]!) as Three));
  return (x, y, z) => {
    let best = { far: Infinity, i: 0, f: 0 };
    for (let i = 0; i < line.length - 1; i++) {
      const [a, b] = [line[i]!, line[i + 1]!];
      const d: Three = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const f = dot([x - a[0], y - a[1], z - a[2]], d) / Math.max(1e-18, dot(d, d));
      const g = Math.min(i === line.length - 2 ? Infinity : 1, Math.max(i === 0 ? -Infinity : 0, f));
      const far = Math.hypot(x - a[0] - d[0] * g, y - a[1] - d[1] * g, z - a[2] - d[2] * g);
      if (far < best.far) best = { far, i, f: g };
    }
    const { i, f } = best;
    const share = Math.min(1, Math.max(0, f));
    const along = unit([0, 1, 2].map((k) => lead[i]![k]! * (1 - share) + lead[i + 1]![k]! * share) as Three);
    const up = unit([-along[1] * along[0], 1 - along[1] * along[1], -along[1] * along[2]]);
    const side = cross(up, along);
    const off = [x, y, z].map((v, k) => v - line[i]![k]! - (line[i + 1]![k]! - line[i]![k]!) * f) as Three;
    return { at: [dot(off, side), dot(off, up), run[i]! + (run[i + 1]! - run[i]!) * f], turn: (v) => [dot(v, side), dot(v, up), dot(v, along)] };
  };
}

interface Part {
  readonly prim: Primitive;
  readonly indices: ArrayLike<number>;
  readonly corners: Float32Array;
  keep: Uint8Array;
}

/** A pane across the thinnest side of its box, seen from both sides. */
function pane(doc: Document, box: Box, material: Material): Node {
  const size = [0, 1, 2].map((k) => box[k + 3]! - box[k]!);
  const thin = size.indexOf(Math.min(...size));
  const [u, v] = [0, 1, 2].filter((k) => k !== thin) as [number, number];
  const position = new Float32Array(12);
  const normal = new Float32Array(12);
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([a, b], i) => {
    position[i * 3 + thin] = (box[thin]! + box[thin + 3]!) / 2;
    position[i * 3 + u] = box[u + (a ? 3 : 0)]!;
    position[i * 3 + v] = box[v + (b ? 3 : 0)]!;
    normal[i * 3 + thin] = 1;
  });
  const buffer = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  const accessor = (type: 'VEC3' | 'SCALAR', array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const prim = doc.createPrimitive().setAttribute('POSITION', accessor('VEC3', position)).setAttribute('NORMAL', accessor('VEC3', normal)).setIndices(accessor('SCALAR', Uint16Array.from([0, 1, 2, 0, 2, 3]))).setMaterial(material);
  return doc.createNode('window').setMesh(doc.createMesh('window').addPrimitive(prim));
}

/**
 * The picture of a card without the white paper round what is painted on it. The colour of what is
 * painted is drawn out over its edge, or a light seam would show there from a distance.
 */
export async function withoutPaper(image: Uint8Array): Promise<Buffer> {
  const { data, info } = await sharp(image).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  const n = info.width * info.height;
  const alpha = new Uint8Array(n);
  const painted = Buffer.alloc(n * 3);
  for (let i = 0; i < n; i++) {
    const t = Math.min(1, Math.max(0, (Math.min(data[i * 3]!, data[i * 3 + 1]!, data[i * 3 + 2]!) / 255 - 0.6) / 0.26));
    alpha[i] = Math.round(255 * (1 - t * t * (3 - 2 * t)));
    for (let c = 0; c < 3; c++) painted[i * 3 + c] = Math.round((data[i * 3 + c]! * alpha[i]!) / 255);
  }
  const raw = { width: info.width, height: info.height };
  const spread = Math.max(1, info.width / 128);
  const near = await sharp(painted, { raw: { ...raw, channels: 3 } }).blur(spread).raw().toBuffer();
  const share = await sharp(alpha, { raw: { ...raw, channels: 1 } }).blur(spread).toColourspace('b-w').raw().toBuffer();
  const out = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    const a = alpha[i]! / 255;
    for (let c = 0; c < 3; c++) {
      const around = share[i]! > 2 ? Math.min(255, (near[i * 3 + c]! * 255) / share[i]!) : 0;
      out[i * 4 + c] = Math.round(data[i * 3 + c]! * a + around * (1 - a));
    }
    out[i * 4 + 3] = alpha[i]!;
  }
  return sharp(out, { raw: { ...raw, channels: 4 } }).png().toBuffer();
}

/**
 * The ground under a scan. `smooth` is its lie as a whole, a gently curved surface laid under the lowest
 * points of a grid (what stands on the ground is far above it and has no say); `height` has the swells
 * of the ground as well, drawn on under whatever hides it from the camera.
 */
export function groundUnder(clouds: readonly Float32Array[], cells = 48): { smooth(x: number, z: number): number; height(x: number, z: number): number } {
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const c of clouds)
    for (let i = 0; i < c.length; i += 3) {
      x0 = Math.min(x0, c[i]!);
      x1 = Math.max(x1, c[i]!);
      z0 = Math.min(z0, c[i + 2]!);
      z1 = Math.max(z1, c[i + 2]!);
    }
  const wide = Math.max(x1 - x0, z1 - z0) || 1;
  const step = wide / cells;
  const n = cells + 1;
  const low = new Float64Array(n * n).fill(Infinity);
  for (const c of clouds)
    for (let i = 0; i < c.length; i += 3) {
      const at = Math.floor((c[i + 2]! - z0) / step) * n + Math.floor((c[i]! - x0) / step);
      low[at] = Math.min(low[at]!, c[i + 1]!);
    }
  const terms = (x: number, z: number): number[] => {
    const u = ((x - x0) / wide) * 2 - 1, v = ((z - z0) / wide) * 2 - 1;
    return [1, u, v, u * u, u * v, v * v];
  };
  const seen = [...low.keys()].filter((k) => low[k]! < Infinity).map((k) => ({ k, t: terms(x0 + ((k % n) + 0.5) * step, z0 + (Math.floor(k / n) + 0.5) * step), y: low[k]! }));
  let fit = [0, 0, 0, 0, 0, 0];
  const over = (t: readonly number[]): number => t.reduce((sum, v, i) => sum + v * fit[i]!, 0);
  // Laid again and again, each time minding less what stands above the last surface.
  for (let round = 0, loose = wide; round < 40; round++, loose = Math.max(wide * 0.006, loose * 0.75)) {
    const m = Array.from({ length: 6 }, (_, i) => Array.from({ length: 7 }, (_, j) => (i === j ? 1e-9 : 0)));
    for (const { t, y } of seen) {
      const above = round === 0 ? 0 : Math.max(0, y - over(t)) / loose;
      const weight = 1 / (1 + above * above) ** 2;
      for (let i = 0; i < 6; i++) {
        for (let j = 0; j < 6; j++) m[i]![j]! += weight * t[i]! * t[j]!;
        m[i]![6]! += weight * t[i]! * y;
      }
    }
    for (let i = 0; i < 6; i++) {
      const best = [...m.keys()].slice(i).reduce((a, b) => (Math.abs(m[b]![i]!) > Math.abs(m[a]![i]!) ? b : a), i);
      [m[i], m[best]] = [m[best]!, m[i]!];
      for (let r = 0; r < 6; r++) {
        if (r === i) continue;
        const f = m[r]![i]! / m[i]![i]!;
        for (let j = i; j < 7; j++) m[r]![j]! -= f * m[i]![j]!;
      }
    }
    fit = m.map((row, i) => row[6]! / row[i]!);
  }
  const smooth = (x: number, z: number): number => over(terms(x, z));
  // The swells: measured where the ground was seen, between them drawn smooth.
  const swell = new Float64Array(n * n);
  const known = new Uint8Array(n * n);
  for (const { k, t, y } of seen) {
    const s = y - over(t);
    if (Math.abs(s) > wide * 0.01) continue;
    swell[k] = s;
    known[k] = 1;
  }
  for (let round = 0; round < 400; round++)
    for (let k = 0; k < swell.length; k++) {
      if (known[k]) continue;
      const [i, j] = [k % n, Math.floor(k / n)];
      const around = [i > 0 ? k - 1 : k, i < n - 1 ? k + 1 : k, j > 0 ? k - n : k, j < n - 1 ? k + n : k];
      swell[k] = around.reduce((sum, a) => sum + swell[a]!, 0) / 4;
    }
  const cell = (i: number, j: number): number => swell[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))]!;
  return {
    smooth,
    height(x, z) {
      const u = (x - x0) / step - 0.5, v = (z - z0) / step - 0.5;
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const [f, g] = [u - i, v - j];
      return smooth(x, z) + (cell(i, j) * (1 - f) + cell(i + 1, j) * f) * (1 - g) + (cell(i, j + 1) * (1 - f) + cell(i + 1, j + 1) * f) * g;
    },
  };
}

/** Cuts and paints a document in place; returns how many triangles it had and has. */
export async function cutModel(doc: Document, cuts: Cuts): Promise<{ before: number; after: number }> {
  const root = doc.getRoot();
  // A name with a `*` in it means the meshes that fit it, any other a material.
  const ofMeshes = (names: readonly string[]): string[] => names.filter((n) => n.includes('*'));
  const ofMaterials = (names: readonly string[]): string[] => names.filter((n) => !n.includes('*'));
  const fits = (pattern: string, name: string): boolean => new RegExp(`^${pattern.split('*').map((t) => t.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`).test(name);
  const paint = cuts.paint ?? {};
  const names = [...Object.keys(paint), ...(cuts.without ?? []), ...(cuts.cards ?? []), ...Object.keys(cuts.rough ?? {})];
  const known = new Set(root.listMaterials().map((m) => m.getName()));
  const unknown = ofMaterials(names).filter((n) => !known.has(n));
  if (unknown.length > 0) throw new Error(`no material named ${unknown.join(', ')}; there are: ${[...known].join(', ')}`);
  const missing = ofMeshes(names).filter((n) => !root.listMeshes().some((m) => fits(n, m.getName())));
  if (missing.length > 0) throw new Error(`no mesh named ${missing.join(', ')}; there are: ${root.listMeshes().map((m) => m.getName()).join(', ')}`);

  const colour = (m: Material, hex: string): Material => {
    const [r, g, b] = [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number];
    return m.setBaseColorFactor([r, g, b, m.getAlpha()]).setBaseColorTexture(null);
  };
  for (const m of root.listMaterials()) if (paint[m.getName()]) colour(m, paint[m.getName()]!);
  for (const m of root.listMaterials()) if (cuts.rough?.[m.getName()] !== undefined) m.setRoughnessFactor(cuts.rough[m.getName()]!).setMetallicRoughnessTexture(null);
  for (const m of root.listMaterials().filter((x) => cuts.cards?.includes(x.getName()))) {
    const picture = m.getBaseColorTexture()?.getImage();
    if (!picture) throw new Error(`${m.getName()} has no picture to cut out`);
    // A picture of its own: other parts of the model may wear the same one whole.
    const cut = doc.createTexture(`${m.getName()} cut out`).setMimeType('image/png').setImage(new Uint8Array(await withoutPaper(picture)));
    m.setBaseColorTexture(cut).setAlphaMode('MASK').setAlphaCutoff(0.5);
  }
  const meshes = ofMeshes(cuts.without ?? []);
  const materials = ofMaterials(cuts.without ?? []);
  // One new material a colour, so that all that wears it is drawn at once.
  const coats = new Map<string, Material>();
  for (const name of ofMeshes(Object.keys(paint))) {
    const hex = paint[name]!;
    for (const mesh of root.listMeshes().filter((m) => fits(name, m.getName())))
      for (const prim of mesh.listPrimitives()) {
        const coat = coats.get(hex) ?? colour(prim.getMaterial()?.clone() ?? doc.createMaterial(), hex).setName(`coat ${hex}`);
        coats.set(hex, coat);
        prim.setMaterial(coat);
      }
  }

  if (cuts.without?.length) {
    for (const mesh of root.listMeshes()) {
      const gone = meshes.some((n) => fits(n, mesh.getName()));
      for (const prim of mesh.listPrimitives()) if (gone || materials.includes(prim.getMaterial()?.getName() ?? '')) prim.dispose();
      if (mesh.listPrimitives().length === 0) mesh.dispose();
    }
    if (root.listMeshes().length === 0) throw new Error('nothing is left of the model');
    await doc.transform(prune());
  }
  if (cuts.panes?.length) {
    const glass = doc.createMaterial('window').setBaseColorFactor([0.02, 0.02, 0.02, 1]).setRoughnessFactor(0.4).setMetallicFactor(0).setDoubleSided(true);
    const scene = root.getDefaultScene() ?? root.listScenes()[0]!;
    for (const box of cuts.panes) scene.addChild(pane(doc, box, glass));
  }

  const geometry = Boolean(cuts.keep?.length || cuts.drop?.length || cuts.pale || cuts.lift || cuts.pieces || cuts.nearest || cuts.straighten?.length || cuts.shorten || cuts.stand);
  const parts: Part[] = [];
  let before = 0;
  if (!geometry) return cuts.far ? fuse(doc, cuts.far) : { before, after: before };
  if (root.listSkins().length > 0 || root.listAnimations().length > 0) throw new Error('only a model without skeleton and clips can be cut');
  for (const node of root.listNodes()) {
    if (!node.getMesh()) continue;
    clearNodeParent(node);
    clearNodeTransform(node);
    for (const prim of node.getMesh()!.listPrimitives()) {
      if (prim.getMode() !== Primitive.Mode.TRIANGLES) continue;
      const position = prim.getAttribute('POSITION')!;
      const corners = new Float32Array(position.getCount() * 3);
      const p: number[] = [];
      for (let i = 0; i < position.getCount(); i++) corners.set(position.getElement(i, p), i * 3);
      const indices = prim.getIndices()?.getArray() ?? Uint32Array.from({ length: position.getCount() }, (_, i) => i);
      parts.push({ prim, indices, corners, keep: new Uint8Array(Math.floor(indices.length / 3)).fill(1) });
      before += Math.floor(indices.length / 3);
    }
  }

  const pixels = new Map<unknown, { data: Buffer; width: number; height: number } | null>();
  for (const part of parts) {
    const { corners, indices, keep, prim } = part;
    const map = cuts.pale ? prim.getMaterial()?.getBaseColorTexture() : null;
    if (map && !pixels.has(map)) {
      const { data, info } = await sharp(map.getImage()!).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      pixels.set(map, { data, width: info.width, height: info.height });
    }
    const image = map ? pixels.get(map) : null;
    const uv = prim.getAttribute('TEXCOORD_0');
    const at: number[] = [];
    for (let t = 0; t < keep.length; t++) {
      let x = 0, y = 0, z = 0, u = 0, v = 0;
      for (let k = 0; k < 3; k++) {
        const i = indices[t * 3 + k]!;
        x += corners[i * 3]! / 3;
        y += corners[i * 3 + 1]! / 3;
        z += corners[i * 3 + 2]! / 3;
        if (image && uv) {
          uv.getElement(i, at);
          u += at[0]! / 3;
          v += at[1]! / 3;
        }
      }
      if (cuts.keep?.length && !cuts.keep.some((b) => inside(b, x, y, z))) keep[t] = 0;
      if (cuts.drop?.some((b) => inside(b, x, y, z))) keep[t] = 0;
      if (keep[t] && image && uv) {
        const px = Math.min(image.width - 1, Math.floor((u - Math.floor(u)) * image.width));
        const py = Math.min(image.height - 1, Math.floor((v - Math.floor(v)) * image.height));
        const o = (py * image.width + px) * 3;
        if (Math.max(image.data[o]!, image.data[o + 1]!, image.data[o + 2]!) / 255 < cuts.pale!) keep[t] = 0;
      }
    }
  }

  if (cuts.lift) {
    const ground = groundUnder(parts.map((part) => part.corners));
    const moved = new Set<unknown>();
    for (const { prim, corners, indices, keep } of parts) {
      for (let t = 0; t < keep.length; t++) {
        let over = 0;
        for (let k = 0; k < 3; k++) {
          const i = indices[t * 3 + k]! * 3;
          over += (corners[i + 1]! - ground.height(corners[i]!, corners[i + 2]!)) / 3;
        }
        if (over < cuts.lift) keep[t] = 0;
      }
      const position = prim.getAttribute('POSITION')!;
      for (let i = 0; i < corners.length; i += 3) corners[i + 1]! -= ground.smooth(corners[i]!, corners[i + 2]!);
      if (!moved.has(position)) for (let i = 0; i < position.getCount(); i++) position.setElement(i, [corners[i * 3]!, corners[i * 3 + 1]!, corners[i * 3 + 2]!]);
      moved.add(position);
    }
  }

  if (cuts.pieces || cuts.nearest) {
    let reach = 0;
    for (const { corners } of parts) for (const c of corners) reach = Math.max(reach, Math.abs(c));
    const joined = new Joined(Math.max(1e-9, reach * 1e-5));
    const corner = (part: Part, t: number, k: number): number => {
      const i = part.indices[t * 3 + k]! * 3;
      return joined.corner(part.corners[i]!, part.corners[i + 1]!, part.corners[i + 2]!);
    };
    const each = (visit: (part: Part, t: number) => void): void => {
      for (const part of parts) for (let t = 0; t < part.keep.length; t++) if (part.keep[t]) visit(part, t);
    };
    each((part, t) => {
      const a = corner(part, t, 0);
      joined.join(a, corner(part, t, 1));
      joined.join(a, corner(part, t, 2));
    });
    if (cuts.nearest) {
      const { ours, others } = cuts.nearest;
      const least = new Map<number, [number, number]>();
      each((part, t) => {
        const root = joined.root(corner(part, t, 0));
        const best = least.get(root) ?? [Infinity, Infinity];
        for (let k = 0; k < 3; k++) {
          const i = part.indices[t * 3 + k]! * 3;
          [ours, others].forEach((points, n) => {
            for (const p of points) best[n] = Math.min(best[n]!, Math.hypot(part.corners[i]! - p[0]!, part.corners[i + 1]! - p[1]!, part.corners[i + 2]! - p[2]!));
          });
        }
        least.set(root, best);
      });
      each((part, t) => {
        const [mine, theirs] = least.get(joined.root(corner(part, t, 0)))!;
        if (mine >= theirs) part.keep[t] = 0;
      });
    }
    if (cuts.pieces) {
      const area = new Map<number, number>();
      each((part, t) => {
        const [a, b, c] = [0, 1, 2].map((k) => part.indices[t * 3 + k]! * 3) as [number, number, number];
        const p = part.corners;
        const [ux, uy, uz, vx, vy, vz] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!, p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
        const root = joined.root(corner(part, t, 0));
        area.set(root, (area.get(root) ?? 0) + Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2);
      });
      const largest = new Set([...area].sort((a, b) => b[1] - a[1]).slice(0, cuts.pieces).map(([r]) => r));
      each((part, t) => {
        if (!largest.has(joined.root(corner(part, t, 0)))) part.keep[t] = 0;
      });
    }
  }

  if (cuts.straighten?.length) {
    const lay = straightener(cuts.straighten);
    const turned = new Set<unknown>();
    for (const { prim, corners } of parts) {
      const position = prim.getAttribute('POSITION')!;
      const normal = prim.getAttribute('NORMAL');
      // The lines a texture runs along would have to be turned as well; they are worked out from it again.
      prim.setAttribute('TANGENT', null);
      for (let i = 0; i < position.getCount(); i++) {
        const { at, turn } = lay(corners[i * 3]!, corners[i * 3 + 1]!, corners[i * 3 + 2]!);
        position.setElement(i, at);
        corners.set(at, i * 3);
        // Two parts may share their corners, and with them these.
        if (normal && !turned.has(normal)) normal.setElement(i, unit(turn(normal.getElement(i, [] as number[]) as Three)));
      }
      if (normal) turned.add(normal);
    }
  }

  if (cuts.shorten) {
    const { behind, to } = cuts.shorten;
    const done = new Set<unknown>();
    for (const { prim, corners } of parts) {
      const position = prim.getAttribute('POSITION')!;
      const normal = prim.getAttribute('NORMAL');
      prim.setAttribute('TANGENT', null);
      for (let i = 0; i < position.getCount(); i++) {
        if (corners[i * 3 + 2]! <= behind) continue;
        corners[i * 3 + 2] = behind + (corners[i * 3 + 2]! - behind) * to;
        position.setElement(i, [corners[i * 3]!, corners[i * 3 + 1]!, corners[i * 3 + 2]!]);
        if (!normal || done.has(normal)) continue;
        const [x, y, z] = normal.getElement(i, [] as number[]) as Three;
        normal.setElement(i, unit([x, y, z / to]));
      }
      if (normal) done.add(normal);
    }
  }

  let after = 0;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { prim, indices, corners, keep } of parts) {
    const left: number[] = [];
    for (let t = 0; t < keep.length; t++) if (keep[t]) left.push(indices[t * 3]!, indices[t * 3 + 1]!, indices[t * 3 + 2]!);
    after += left.length / 3;
    if (left.length === 0) {
      prim.dispose();
      continue;
    }
    for (const i of left)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k]!, corners[i * 3 + k]!);
        hi[k] = Math.max(hi[k]!, corners[i * 3 + k]!);
      }
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(left)).setBuffer(prim.getAttribute('POSITION')!.getBuffer()));
    compactPrimitive(prim);
  }
  if (after === 0) throw new Error('nothing is left of the model');
  if (cuts.stand) {
    for (const node of root.listNodes()) {
      if (!node.getMesh()) continue;
      node.setTranslation([-(lo[0]! + hi[0]!) / 2, -lo[1]!, -(lo[2]! + hi[2]!) / 2]);
      clearNodeTransform(node);
    }
  }
  for (const mesh of root.listMeshes()) if (mesh.listPrimitives().length === 0) mesh.dispose();
  await doc.transform(prune());
  return cuts.far ? { before, after: (await fuse(doc, cuts.far)).after } : { before, after };
}

/** A mesh of so few triangles is not fused: it would vanish (the cap under a pagoda's spire). */
const FEW = 200;

/**
 * Every mesh fused by itself, cell by cell, until about `target` triangles are left of the whole model;
 * then one piece a material, with new normals. By itself: the cells of a spire are as fine as it is thin.
 */
async function fuse(doc: Document, target: number): Promise<{ before: number; after: number }> {
  if (doc.getRoot().listSkins().length > 0) throw new Error('only a model without skeleton can be fused');
  await MeshoptSimplifier.ready;
  for (const mesh of doc.getRoot().listMeshes()) {
    const prims = mesh.listPrimitives();
    const boxes = prims.map((p) => [p.getAttribute('POSITION')!.getMin([]), p.getAttribute('POSITION')!.getMax([])] as const);
    // Two halves of a roof a hair apart are one roof: fused apart, the hair would become a gap a cell wide.
    const step = Math.max(...[0, 1, 2].map((k) => Math.max(...boxes.map((b) => b[1][k]!)) - Math.min(...boxes.map((b) => b[0][k]!)))) / 2000 || 1;
    for (const prim of prims) {
      const position = prim.getAttribute('POSITION')!;
      const snapped = Float32Array.from({ length: position.getCount() * 3 }, (_, i) => Math.round(position.getElement(Math.floor(i / 3), [] as number[])[i % 3]! / step) * step + 0);
      prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(snapped).setBuffer(position.getBuffer())).setAttribute('NORMAL', null).setAttribute('TANGENT', null);
    }
  }
  await doc.transform(weld());
  const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).filter((p) => p.getMode() === Primitive.Mode.TRIANGLES);
  const count = (p: Primitive): number => p.getIndices()!.getCount() / 3;
  const before = prims.reduce((sum, p) => sum + count(p), 0);
  let after = 0;
  for (const prim of prims) {
    const position = prim.getAttribute('POSITION')!;
    const corners = new Float32Array(position.getCount() * 3);
    for (let i = 0; i < position.getCount(); i++) corners.set(position.getElement(i, [] as number[]), i * 3);
    const all = Uint32Array.from(prim.getIndices()!.getArray()!);
    const wanted = Math.max(FEW, Math.round((target * count(prim)) / before));
    const left = count(prim) > wanted ? MeshoptSimplifier.simplifySloppy(all, corners, 3, null, wanted * 3, 1)[0] : all;
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(left)).setBuffer(position.getBuffer()));
    compactPrimitive(prim);
    after += count(prim);
  }
  await doc.transform(flatten(), join(), prune());
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const position = prim.getAttribute('POSITION')!;
      const normals = smoothNormals(position.getArray()!, prim.getIndices()!.getArray()!, 75);
      prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(normals).setBuffer(position.getBuffer()));
    }
  return { before, after };
}

/**
 * Area-weighted smooth normals over every face at a vertex's position, so UV seams do not show;
 * faces turned more than `crease` degrees from the vertex's own are left out (thin two-sided parts).
 */
export function smoothNormals(pos: ArrayLike<number>, idx: ArrayLike<number>, crease: number): Float32Array<ArrayBuffer> {
  const nv = pos.length / 3;
  const nt = Math.floor(idx.length / 3);
  const fn = new Float64Array(nt * 3);
  const own = new Float64Array(nv * 3);
  for (let t = 0; t < nt; t++) {
    const a = idx[t * 3]! * 3, b = idx[t * 3 + 1]! * 3, c = idx[t * 3 + 2]! * 3;
    const ux = pos[b]! - pos[a]!, uy = pos[b + 1]! - pos[a + 1]!, uz = pos[b + 2]! - pos[a + 2]!;
    const vx = pos[c]! - pos[a]!, vy = pos[c + 1]! - pos[a + 1]!, vz = pos[c + 2]! - pos[a + 2]!;
    fn[t * 3] = uy * vz - uz * vy;
    fn[t * 3 + 1] = uz * vx - ux * vz;
    fn[t * 3 + 2] = ux * vy - uy * vx;
    for (const v of [a / 3, b / 3, c / 3]) for (let k = 0; k < 3; k++) own[v * 3 + k]! += fn[t * 3 + k]!;
  }
  // Faces around each distinct position.
  const group = new Map<string, number>();
  const gid = new Uint32Array(nv);
  for (let v = 0; v < nv; v++) {
    const key = `${pos[v * 3]},${pos[v * 3 + 1]},${pos[v * 3 + 2]}`;
    let g = group.get(key);
    if (g === undefined) group.set(key, (g = group.size));
    gid[v] = g;
  }
  const faces: number[][] = Array.from({ length: group.size }, () => []);
  for (let k = 0; k < nt * 3; k++) faces[gid[idx[k]!]!]!.push((k / 3) | 0);
  const cosC = Math.cos((crease * Math.PI) / 180);
  const out = new Float32Array(nv * 3);
  for (let v = 0; v < nv; v++) {
    const ol = Math.hypot(own[v * 3]!, own[v * 3 + 1]!, own[v * 3 + 2]!) || 1;
    const o = [own[v * 3]! / ol, own[v * 3 + 1]! / ol, own[v * 3 + 2]! / ol] as const;
    let x = 0, y = 0, z = 0;
    for (const t of faces[gid[v]!]!) {
      const fx = fn[t * 3]!, fy = fn[t * 3 + 1]!, fz = fn[t * 3 + 2]!;
      const l = Math.hypot(fx, fy, fz) || 1;
      if ((fx * o[0] + fy * o[1] + fz * o[2]) / l < cosC) continue;
      x += fx;
      y += fy;
      z += fz;
    }
    const l = Math.hypot(x, y, z);
    out.set(l > 0 ? [x / l, y / l, z / l] : o, v * 3);
  }
  return out;
}
