/**
 * Builds Dawn Patrol's hot-air balloon from a balloonist's own model of one ("The Getaway BALLOON2"
 * by KevinAz61 on Sketchfab, CC BY 4.0):
 *
 *   node scripts/fetch-sketchfab.ts fb4d408d1d7f49019ffa0d9681493603 chequered-balloon --source-only
 *   node scripts/build-balloon.ts [--source <scene.gltf>] [--preview <folder>]
 *
 * 1. Measures the envelope: its axis, its gores (the panels from mouth to crown), the outline along
 *    a seam and along the middle of a gore. The model has fourteen rows of panels; so close as the
 *    game shows it, their corners would be seen.
 * 2. Lays a finer, smooth surface over those rows: a spline from row to row, and between two seams
 *    the arc that fabric under pressure makes. Three levels of detail.
 * 3. Takes the basket, its padded rim, the burner and its frame, the wires and the scoop from the
 *    model, simplified. Wires are made thick enough to be seen. The papers with a real balloon's
 *    registration are left out, and the crown lines, whose ends stick out of the finer surface.
 * 4. Works out how the burner lights the envelope from inside: straight from the flame, and from
 *    wall to wall until nothing is left of it. Both are stored with every vertex.
 * 5. Writes content/shared/creatures/hot-air-balloon.glb: the meshes `near`, `middle` and `far`,
 *    one unit tall, the floor of the basket at y = 0, the axis at x = z = 0:
 *      TEXCOORD_0  envelope: (gore + place across it) / gores, and the way from mouth to crown 0..1
 *      TEXCOORD_1  light of the burner: straight from the flame, and from the walls (square roots,
 *                  as shares of LIGHT_FULL)
 *      COLOR_0     the parts' own colour (linear) and which kind of part it is: 1 envelope, 0.5
 *                  cloth of the scoop, 0 everything hard
 *
 * It prints the figures the world's code needs (heights of mouth, burner and widest place).
 */
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Document, NodeIO, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Matrix4, Vector3 } from 'three';

const ROOT = resolve(import.meta.dirname, '..');
const opt = (flag: string, def: string): string => {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? (process.argv[i + 1] ?? def) : def;
};
const SOURCE = resolve(ROOT, opt('--source', 'assets/external/sketchfab/chequered-balloon/gltf/scene.gltf'));
const OUT = resolve(ROOT, opt('--out', 'content/shared/creatures/hot-air-balloon.glb'));
/** Also write an uncompressed copy here, to look at. */
const PREVIEW = opt('--preview', '');

/** Materials of the envelope's panels in the source. */
const PANELS = new Set(['Darkorange', 'Darkpurple', 'Ltblue', 'Pink', 'material', 'balenv', 'darkblue', 'orange', 'skyblue', 'yellow', 'yellowside', 'Ltpurple', 'blue3', 'purple']);
const GORES = 20;
/** A row of the source that stands proud of the dome (the rim of the vent): the spline goes past it. */
const SKIP_ROW = 0.6883;

/** What is kept of the rest: which materials make a part, and triangles near and at middle distance. */
interface Part {
  readonly name: string;
  readonly from: readonly string[];
  readonly near: number;
  readonly middle: number;
  readonly cloth?: boolean;
}
const PARTS: readonly Part[] = [
  { name: 'basket', from: ['wicker'], near: 1500, middle: 150 },
  { name: 'floor', from: ['darkbottomside'], near: 260, middle: 40 },
  { name: 'rim', from: ['BlackLeather', 'hose'], near: 900, middle: 90 },
  { name: 'frame', from: ['burnersteel', 'carabiner'], near: 900, middle: 60 },
  { name: 'burner', from: ['material_1', 'material_4', 'Black'], near: 900, middle: 50 },
  { name: 'scoop', from: ['bluescoop', 'bluenomex'], near: 200, middle: 40, cloth: true },
];
/** Thin round things: drawn as bars between their ends, this thick (share of the balloon's height) near and at middle distance. */
const WIRES = { from: ['CABLES2', 'BaskCables'], near: 0.00075, middle: 0.0016 } as const;

/** Rows from mouth to crown and steps across a gore, for each level of detail. */
const DETAIL = { near: { rows: 44, across: 8 }, middle: { rows: 20, across: 4 }, far: { rows: 11, across: 2 } } as const;
type Level = keyof typeof DETAIL;
const LEVELS: readonly Level[] = ['near', 'middle', 'far'];

/** The flame: from where to where over the floor of the basket (balloon heights), and what the fabric sends back of the light that falls on it. */
const FLAME = { from: 0.135, to: 0.255, samples: 9 } as const;
const REFLECTS = 0.52;
/** Light that is stored as 1, in units of the mean light straight from the flame. */
const LIGHT_FULL = 16;

// ---------------------------------------------------------------- reading

interface Soup {
  readonly positions: number[];
  readonly index: number[];
  color: [number, number, number];
}

const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

async function meanColor(p: Primitive): Promise<[number, number, number]> {
  const m = p.getMaterial();
  const factor = m?.getBaseColorFactor() ?? [1, 1, 1, 1];
  const image = m?.getBaseColorTexture()?.getImage();
  let tint: [number, number, number] = [1, 1, 1];
  if (image) {
    const { channels } = await sharp(Buffer.from(image)).stats();
    tint = [0, 1, 2].map((c) => toLinear((channels[c] ?? channels[0]!).mean / 255)) as [number, number, number];
  }
  return [factor[0]! * tint[0], factor[1]! * tint[1], factor[2]! * tint[2]];
}

async function read(): Promise<Map<string, Soup>> {
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(SOURCE);
  const parts = new Map<string, Soup>();
  const v = new Vector3();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const world = new Matrix4().fromArray(node.getWorldMatrix());
    for (const p of mesh.listPrimitives()) {
      const name = p.getMaterial()?.getName() ?? '';
      const positions = p.getAttribute('POSITION')!;
      let soup = parts.get(name);
      if (!soup) parts.set(name, (soup = { positions: [], index: [], color: await meanColor(p) }));
      const from = soup.positions.length / 3;
      for (let i = 0; i < positions.getCount(); i++) {
        v.fromArray(positions.getElement(i, [0, 0, 0])).applyMatrix4(world);
        soup.positions.push(v.x, v.y, v.z);
      }
      const index = p.getIndices();
      const n = index ? index.getCount() : positions.getCount();
      for (let i = 0; i < n; i++) soup.index.push(from + (index ? index.getScalar(i) : i));
    }
  }
  return parts;
}

// ---------------------------------------------------------------- the envelope

/** Natural cubic spline through `ys` at `xs`; `flat` makes it arrive level at the end. */
function spline(xs: readonly number[], ys: readonly number[], flat = false): (x: number) => number {
  const n = xs.length;
  const m = new Array<number>(n).fill(0);
  const a = new Array<number>(n).fill(0);
  const b = new Array<number>(n).fill(1);
  const c = new Array<number>(n).fill(0);
  const d = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const h0 = xs[i]! - xs[i - 1]!;
    const h1 = xs[i + 1]! - xs[i]!;
    a[i] = h0;
    b[i] = 2 * (h0 + h1);
    c[i] = h1;
    d[i] = 6 * ((ys[i + 1]! - ys[i]!) / h1 - (ys[i]! - ys[i - 1]!) / h0);
  }
  if (flat) {
    const h = xs[n - 1]! - xs[n - 2]!;
    a[n - 1] = h;
    b[n - 1] = 2 * h;
    d[n - 1] = 6 * (0 - (ys[n - 1]! - ys[n - 2]!) / h);
  }
  for (let i = 1; i < n; i++) {
    const w = a[i]! / b[i - 1]!;
    b[i]! -= w * c[i - 1]!;
    d[i]! -= w * d[i - 1]!;
  }
  m[n - 1] = d[n - 1]! / b[n - 1]!;
  for (let i = n - 2; i >= 0; i--) m[i] = (d[i]! - c[i]! * m[i + 1]!) / b[i]!;
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]!) i++;
    const h = xs[i + 1]! - xs[i]!;
    const t = (x - xs[i]!) / h;
    const u = 1 - t;
    return u * ys[i]! + t * ys[i + 1]! + ((u * u * u - u) * m[i]! + (t * t * t - t) * m[i + 1]!) * ((h * h) / 6);
  };
}

/** The outline: height, and distance from the axis along a seam and along the middle of a gore, by the way from the mouth (0) to the crown (1). */
interface Outline {
  readonly y: (s: number) => number;
  readonly seam: (s: number) => number;
  readonly middle: (s: number) => number;
}

function measure(parts: Map<string, Soup>): Outline {
  const rows = new Map<number, { angle: number; r: number; y: number }[]>();
  for (const [name, soup] of parts) {
    if (!PANELS.has(name)) continue;
    for (let i = 0; i < soup.positions.length; i += 3) {
      const [x, y, z] = [soup.positions[i]!, soup.positions[i + 1]!, soup.positions[i + 2]!];
      const key = Math.round(y * 1e3);
      let row = rows.get(key);
      if (!row) rows.set(key, (row = []));
      row.push({ angle: (Math.atan2(z, x) * 180) / Math.PI, r: Math.hypot(x, z), y });
    }
  }
  const found: { y: number; seam: number; middle: number }[] = [];
  for (const [, row] of [...rows].sort((a, b) => a[0] - b[0])) {
    // Once round, every corner once.
    const ring = row.sort((a, b) => a.angle - b.angle).filter((p, i, all) => i === 0 || p.angle - all[i - 1]!.angle > 0.2);
    // Where the outline comes in lies a seam, where it goes out the middle of a gore. A height with
    // fewer of them than there are gores belongs to a pattern, not to a row of panels.
    const n = ring.length;
    const mean = (v: number[]): number => v.reduce((s, r) => s + r, 0) / v.length;
    const y = mean(row.map((p) => p.y));
    const seams = ring.filter((p, i) => p.r < ring[(i + n - 1) % n]!.r && p.r < ring[(i + 1) % n]!.r).map((p) => p.r);
    const middles = ring.filter((p, i) => p.r > ring[(i + n - 1) % n]!.r && p.r > ring[(i + 1) % n]!.r).map((p) => p.r);
    if (n < GORES * 5 || seams.length < GORES - 2 || middles.length < GORES - 2 || Math.abs(y - SKIP_ROW) < 1e-3) continue;
    found.push({ y, seam: mean(seams), middle: mean(middles) });
  }
  const top = Math.max(...[...rows.values()].flat().map((p) => p.y));
  const list = [...found, { y: top, seam: 0, middle: 0 }];
  console.log(`rows of panels: ${list.length}`);
  for (const r of list) console.log(`  y ${r.y.toFixed(4)}  seam ${r.seam.toFixed(4)}  middle ${r.middle.toFixed(4)}`);
  const way = [0];
  for (let i = 1; i < list.length; i++) way.push(way[i - 1]! + Math.hypot(list[i]!.y - list[i - 1]!.y, list[i]!.middle - list[i - 1]!.middle));
  const whole = way.at(-1)!;
  const xs = way.map((w) => w / whole);
  return { y: spline(xs, list.map((r) => r.y), true), seam: spline(xs, list.map((r) => r.seam)), middle: spline(xs, list.map((r) => r.middle)) };
}

interface Mesh {
  readonly position: number[];
  readonly normal: number[];
  readonly place: number[];
  readonly light: number[];
  readonly color: number[];
  readonly index: number[];
}
const noMesh = (): Mesh => ({ position: [], normal: [], place: [], light: [], color: [], index: [] });

/** A point of the smooth surface: `gore` + `t` across it, `s` from the mouth to the crown. */
function surface(o: Outline, gore: number, t: number, s: number, out = new Vector3()): Vector3 {
  const seam = Math.max(0, o.seam(s));
  // Between two seams the fabric stands out in an arc.
  const r = seam + Math.max(0, o.middle(s) - seam) * 4 * t * (1 - t);
  const a = ((gore + t) / GORES) * Math.PI * 2;
  return out.set(r * Math.cos(a), o.y(s), r * Math.sin(a));
}

function envelope(o: Outline, level: Level): Mesh {
  const { rows, across } = DETAIL[level];
  const mesh = noMesh();
  const [p, a, b, c, d] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (let g = 0; g < GORES; g++) {
    for (let i = 0; i <= rows; i++) {
      const s = i / rows;
      for (let j = 0; j <= across; j++) {
        const t = j / across;
        surface(o, g, t, s, p);
        const e = 1e-3;
        surface(o, g, Math.max(0, t - e), Math.min(s, 0.995), a);
        surface(o, g, Math.min(1, t + e), Math.min(s, 0.995), b);
        surface(o, g, t, Math.max(0, s - e), c);
        surface(o, g, t, Math.min(1, s + e), d);
        const normal = d.clone().sub(c).cross(b.clone().sub(a)).normalize();
        if (s > 0.985) normal.lerp(new Vector3(0, 1, 0), (s - 0.985) / 0.015).normalize();
        mesh.position.push(p.x, p.y, p.z);
        mesh.normal.push(normal.x, normal.y, normal.z);
        mesh.place.push((g + t) / GORES, s);
        mesh.color.push(1, 1, 1, 1);
      }
    }
    const first = g * (rows + 1) * (across + 1);
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < across; j++) {
        const q = first + i * (across + 1) + j;
        const up = q + across + 1;
        mesh.index.push(q, up, q + 1);
        if (i < rows - 1) mesh.index.push(q + 1, up, up + 1);
      }
    }
  }
  return mesh;
}

// ---------------------------------------------------------------- the rest

/** One vertex for every place, so that a part can be simplified across the edges of its triangles. */
function weld(positions: readonly number[], index: readonly number[], step: number): { positions: Float32Array; index: Uint32Array } {
  const seen = new Map<string, number>();
  const out: number[] = [];
  const at = index.map((i) => {
    const [x, y, z] = [positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!];
    const key = `${Math.round(x / step)},${Math.round(y / step)},${Math.round(z / step)}`;
    let n = seen.get(key);
    if (n === undefined) {
      seen.set(key, (n = out.length / 3));
      out.push(x, y, z);
    }
    return n;
  });
  const kept: number[] = [];
  for (let i = 0; i < at.length; i += 3) if (at[i] !== at[i + 1] && at[i + 1] !== at[i + 2] && at[i] !== at[i + 2]) kept.push(at[i]!, at[i + 1]!, at[i + 2]!);
  return { positions: Float32Array.from(out), index: Uint32Array.from(kept) };
}

/** Adds triangles with normals that are smooth over soft edges and break over sharp ones. */
function addPart(mesh: Mesh, positions: ArrayLike<number>, index: ArrayLike<number>, color: readonly [number, number, number], kind: number): void {
  const faces = index.length / 3;
  const normals: Vector3[] = [];
  const around = new Map<number, number[]>();
  const at = (i: number): Vector3 => new Vector3(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
  for (let f = 0; f < faces; f++) {
    const [a, b, c] = [at(index[f * 3]!), at(index[f * 3 + 1]!), at(index[f * 3 + 2]!)];
    normals.push(b.sub(a).cross(c.sub(a)));
    for (let k = 0; k < 3; k++) {
      const i = index[f * 3 + k]!;
      const list = around.get(i);
      if (list) list.push(f);
      else around.set(i, [f]);
    }
  }
  const seen = new Map<string, number>();
  for (let f = 0; f < faces; f++) {
    const own = normals[f]!.clone().normalize();
    for (let k = 0; k < 3; k++) {
      const i = index[f * 3 + k]!;
      const n = new Vector3();
      for (const g of around.get(i)!) if (normals[g]!.clone().normalize().dot(own) > 0.6) n.add(normals[g]!);
      n.normalize();
      const key = `${i}:${n.x.toFixed(1)},${n.y.toFixed(1)},${n.z.toFixed(1)}`;
      let to = seen.get(key);
      if (to === undefined) {
        seen.set(key, (to = mesh.position.length / 3));
        const p = at(i);
        mesh.position.push(p.x, p.y, p.z);
        mesh.normal.push(n.x, n.y, n.z);
        mesh.place.push(0, 0);
        mesh.color.push(...color, kind);
      }
      mesh.index.push(to);
    }
  }
}

function simplified(soup: { positions: Float32Array; index: Uint32Array }, triangles: number): Uint32Array {
  if (soup.index.length / 3 <= triangles) return soup.index;
  const [fine] = MeshoptSimplifier.simplify(soup.index, soup.positions, 3, triangles * 3, 0.2, []);
  if (fine.length / 3 <= triangles * 1.4) return fine;
  // Hundreds of little rods do not come down edge by edge: by cells of space they do.
  const [rough] = MeshoptSimplifier.simplifySloppy(soup.index, soup.positions, 3, null, triangles * 3, 0.4);
  return rough.length > 0 ? rough : fine;
}

/** The ends of every separate thin thing in a soup (one whose triangles hang together by their corners): the two corners farthest apart. */
function ends(soup: { positions: ArrayLike<number>; index: ArrayLike<number> }): [Vector3, Vector3][] {
  const n = soup.positions.length / 3;
  const root = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => {
    while (root[i] !== i) i = root[i] = root[root[i]!]!;
    return i;
  };
  for (let i = 0; i < soup.index.length; i += 3) {
    root[find(soup.index[i + 1]!)] = find(soup.index[i]!);
    root[find(soup.index[i + 2]!)] = find(soup.index[i]!);
  }
  const groups = new Map<number, Vector3[]>();
  for (let i = 0; i < n; i++) {
    const g = find(i);
    const list = groups.get(g) ?? [];
    list.push(new Vector3(soup.positions[i * 3], soup.positions[i * 3 + 1], soup.positions[i * 3 + 2]));
    groups.set(g, list);
  }
  const found: [Vector3, Vector3][] = [];
  for (const points of groups.values()) {
    const farthest = (from: Vector3): Vector3 => points.reduce((best, p) => (p.distanceTo(from) > best.distanceTo(from) ? p : best), from);
    const a = farthest(points[0]!);
    const b = farthest(a);
    if (a.distanceTo(b) > 0.012) found.push([a, b]);
  }
  return found;
}

/** A bar of three sides between two places. */
function bar(mesh: Mesh, a: Vector3, b: Vector3, thick: number, color: readonly [number, number, number]): void {
  const along = b.clone().sub(a).normalize();
  const side = new Vector3(0.3, 0.1, 1).cross(along).normalize();
  const over = along.clone().cross(side);
  const first = mesh.position.length / 3;
  for (const end of [a, b]) {
    for (let k = 0; k < 3; k++) {
      const n = side.clone().multiplyScalar(Math.cos((k / 3) * Math.PI * 2)).addScaledVector(over, Math.sin((k / 3) * Math.PI * 2));
      const p = end.clone().addScaledVector(n, thick / 2);
      mesh.position.push(p.x, p.y, p.z);
      mesh.normal.push(n.x, n.y, n.z);
      mesh.place.push(0, 0);
      mesh.color.push(...color, 0);
    }
  }
  for (let k = 0; k < 3; k++) {
    const next = (k + 1) % 3;
    mesh.index.push(first + k, first + next, first + 3 + k, first + next, first + 3 + next, first + 3 + k);
  }
}

// ---------------------------------------------------------------- the light of the burner

interface Ring {
  readonly at: Vector3;
  /** Into the envelope. */
  readonly normal: Vector3;
  readonly area: number;
}

/** What falls on the envelope from the walls opposite, by the way from mouth to crown, for the light straight from the flame: solved ring by ring. */
function walls(o: Outline, straight: (at: Vector3, normal: Vector3) => number): { bounced: (s: number) => number; mean: number } {
  const N = 56;
  const M = 48;
  const rings: Ring[] = [];
  for (let i = 0; i < N; i++) {
    const s = (i + 0.5) / N;
    const r = (o.seam(s) + 2 * o.middle(s)) / 3;
    const e = 0.5 / N;
    const [y0, y1] = [o.y(s - e), o.y(s + e)];
    const mid = (v: number): number => (o.seam(v) + 2 * o.middle(v)) / 3;
    const [r0, r1] = [Math.max(0, mid(s - e)), Math.max(0, mid(s + e))];
    const slant = Math.hypot(y1 - y0, r1 - r0);
    rings.push({ at: new Vector3(r, o.y(s), 0), normal: new Vector3(-(y1 - y0), r1 - r0, 0).normalize(), area: (2 * Math.PI * r * slant) / M });
  }
  const direct = rings.map((g) => straight(g.at, g.normal));
  const factor = rings.map((a) =>
    rings.map((b) => {
      let sum = 0;
      for (let m = 0; m < M; m++) {
        const t = ((m + 0.5) / M) * Math.PI * 2;
        const to = new Vector3(b.at.x * Math.cos(t), b.at.y, b.at.x * Math.sin(t));
        const back = new Vector3(b.normal.x * Math.cos(t), b.normal.y, b.normal.x * Math.sin(t));
        const way = to.sub(a.at);
        const d2 = Math.max(way.lengthSq(), b.area);
        way.normalize();
        sum += (Math.max(0, way.dot(a.normal)) * Math.max(0, -way.dot(back)) * b.area) / (Math.PI * d2);
      }
      return sum;
    }),
  );
  let bounced = new Array<number>(N).fill(0);
  for (let round = 0; round < 40; round++) bounced = factor.map((row) => row.reduce((sum, f, j) => sum + f * REFLECTS * (direct[j]! + bounced[j]!), 0));
  const whole = rings.reduce((sum, g) => sum + g.area, 0);
  const mean = rings.reduce((sum, g, i) => sum + g.area * direct[i]!, 0) / whole;
  const xs = rings.map((_, i) => (i + 0.5) / N);
  const curve = spline(xs, bounced);
  return { bounced: (s) => curve(Math.min(xs.at(-1)!, Math.max(xs[0]!, s))), mean };
}

// ---------------------------------------------------------------- putting it together

const parts = await read();
const outline = measure(parts);
await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;

// One unit tall, the floor of the basket at 0.
let [low, high] = [Infinity, -Infinity];
for (const part of [...PARTS]) for (const name of part.from) for (let i = 1; i < (parts.get(name)?.positions.length ?? 0); i += 3) [low, high] = [Math.min(low, parts.get(name)!.positions[i]!), Math.max(high, parts.get(name)!.positions[i]!)];
high = Math.max(high, outline.y(1));
const size = 1 / (high - low);
const put = (y: number): number => (y - low) * size;
const unit: Outline = { y: (s) => put(outline.y(s)), seam: (s) => outline.seam(s) * size, middle: (s) => outline.middle(s) * size };

const flames = Array.from({ length: FLAME.samples }, (_, i) => {
  const t = (i + 0.5) / FLAME.samples;
  return { y: FLAME.from + (FLAME.to - FLAME.from) * t, share: 1.6 - 1.2 * t };
});
const total = flames.reduce((s, f) => s + f.share, 0);
/** Light that falls on a place straight from the flame. */
const straight = (at: Vector3, normal: Vector3): number =>
  flames.reduce((sum, f) => {
    const way = new Vector3(-at.x, f.y - at.y, -at.z);
    const d2 = Math.max(way.lengthSq(), 1e-4);
    return sum + (f.share / total) * (Math.max(0, way.normalize().dot(normal)) / d2);
  }, 0);
const { bounced, mean } = walls(unit, straight);
const stored = (v: number): number => Math.min(1, Math.sqrt(Math.max(0, v / mean / LIGHT_FULL)));

const document = new Document();
document.createBuffer();
const scene = document.createScene('hot-air-balloon');
document.getRoot().getAsset().copyright = '"The Getaway BALLOON2" by KevinAz61 (https://sketchfab.com/3d-models/the-getaway-balloon2-fb4d408d1d7f49019ffa0d9681493603), CC BY 4.0; envelope smoothed, rig simplified';
const material = document.createMaterial('balloon').setRoughnessFactor(1).setMetallicFactor(0).setDoubleSided(true);

const soups = new Map(
  PARTS.map((part) => {
    const positions: number[] = [];
    const index: number[] = [];
    let color: [number, number, number] = [0.5, 0.5, 0.5];
    for (const name of part.from) {
      const soup = parts.get(name);
      if (!soup) throw new Error(`the source has no material "${name}"`);
      const first = positions.length / 3;
      for (let i = 0; i < soup.positions.length; i += 3) positions.push(soup.positions[i]! * size, put(soup.positions[i + 1]!), soup.positions[i + 2]! * size);
      for (const i of soup.index) index.push(first + i);
      if (name === part.from[0]) color = soup.color;
    }
    return [part.name, { ...weld(positions, index, 2e-4), color }] as const;
  }),
);
const wires = WIRES.from.flatMap((name) => {
  const soup = parts.get(name)!;
  const scaled = soup.positions.map((v, i) => (i % 3 === 1 ? put(v) : v * size));
  return ends({ positions: scaled, index: soup.index }).map((e) => ({ ends: e, color: soup.color }));
});
console.log(`wires: ${wires.length}`);

for (const level of LEVELS) {
  const mesh = envelope(unit, level);
  const shell = mesh.position.length / 3;
  if (level !== 'far') {
    for (const part of PARTS) {
      if (part[level] === 0) continue;
      const soup = soups.get(part.name)!;
      addPart(mesh, soup.positions, simplified(soup, part[level]), soup.color, part.cloth ? 0.5 : 0);
    }
    for (const w of wires) bar(mesh, w.ends[0], w.ends[1], WIRES[level], w.color);
  } else {
    // So far away: a box for the basket and one for the burner, and what stands for the scoop.
    const box = (name: string, color: readonly [number, number, number]): void => {
      const p = soups.get(name)!.positions;
      const min = new Vector3(Infinity, Infinity, Infinity);
      const max = min.clone().negate();
      for (let i = 0; i < p.length; i += 3) {
        const v = new Vector3().fromArray(p, i);
        min.min(v);
        max.max(v);
      }
      const corners = Array.from({ length: 8 }, (_, i) => [i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z]).flat();
      addPart(mesh, corners, [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7], color, 0);
    };
    box('basket', soups.get('basket')!.color);
    const scoop = soups.get('scoop')!;
    addPart(mesh, scoop.positions, simplified(scoop, 12), scoop.color, 0.5);
  }
  const at = new Vector3();
  const normal = new Vector3();
  for (let i = 0; i < mesh.position.length / 3; i++) {
    at.fromArray(mesh.position, i * 3);
    normal.fromArray(mesh.normal, i * 3);
    if (i < shell) {
      const inward = normal.clone().negate();
      mesh.light.push(stored(straight(at, inward)), stored(bounced(mesh.place[i * 2 + 1]!)));
    } else {
      // Cloth is lit through; what is hard only where it faces the flame.
      const facing = straight(at, normal);
      const cloth = mesh.color[i * 4 + 3]! > 0.25;
      mesh.light.push(stored((cloth ? Math.max(facing, straight(at, normal.clone().negate())) : facing) * 0.6), 0);
    }
  }
  const add = (name: string, type: 'VEC2' | 'VEC3' | 'VEC4', data: number[]): [string, ReturnType<Document['createAccessor']>] => [name, document.createAccessor(`${level}:${name}`).setType(type).setArray(Float32Array.from(data)).setBuffer(document.getRoot().listBuffers()[0]!)];
  const primitive = document.createPrimitive().setMaterial(material).setIndices(document.createAccessor(`${level}:index`).setType('SCALAR').setArray(Uint32Array.from(mesh.index)).setBuffer(document.getRoot().listBuffers()[0]!));
  for (const [name, accessor] of [add('POSITION', 'VEC3', mesh.position), add('NORMAL', 'VEC3', mesh.normal), add('TEXCOORD_0', 'VEC2', mesh.place), add('TEXCOORD_1', 'VEC2', mesh.light), add('COLOR_0', 'VEC4', mesh.color)]) primitive.setAttribute(name, accessor);
  scene.addChild(document.createNode(level).setMesh(document.createMesh(level).addPrimitive(primitive)));
  console.log(`${level}: ${mesh.index.length / 3} triangles (${mesh.index.length / 3 - envelopeTriangles(level)} of them the rig), ${mesh.position.length / 3} vertices`);
}

function envelopeTriangles(level: Level): number {
  const { rows, across } = DETAIL[level];
  return GORES * across * (2 * rows - 1);
}

if (PREVIEW) {
  mkdirSync(resolve(PREVIEW), { recursive: true });
  await new NodeIO().registerExtensions(ALL_EXTENSIONS).write(join(resolve(PREVIEW), 'scene.gltf'), document);
}
await document.transform(
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
  quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizeColor: 8 }),
);
document.createExtension(KHRMeshQuantization).setRequired(true);
document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(OUT, document);

// What the world's code has to know.
let widest = 0;
for (let i = 0; i <= 400; i++) if (unit.middle(i / 400) > unit.middle(widest)) widest = i / 400;
const box = (name: string): string => {
  const p = soups.get(name)!.positions;
  let [a, b] = [Infinity, -Infinity];
  for (let i = 1; i < p.length; i += 3) [a, b] = [Math.min(a, p[i]!), Math.max(b, p[i]!)];
  return `${a.toFixed(4)} .. ${b.toFixed(4)}`;
};
console.log(`mouth: y ${unit.y(0).toFixed(4)}, radius ${unit.middle(0).toFixed(4)}`);
console.log(`widest: y ${unit.y(widest).toFixed(4)}, radius ${unit.middle(widest).toFixed(4)}, at ${widest.toFixed(3)} of the way`);
console.log(`basket ${box('basket')}, rim ${box('rim')}, frame ${box('frame')}, burner ${box('burner')}, scoop ${box('scoop')}`);
console.log('light, straight and from the walls (mean straight = 1):');
for (let i = 0; i <= 10; i++) {
  const s = i / 10;
  const p = surface(unit, 0, 0.5, s);
  const [a, b] = [surface(unit, 0, 0.5, Math.max(0, s - 0.01)), surface(unit, 0, 0.5, Math.min(1, s + 0.01))];
  const n = new Vector3(-(b.y - a.y), Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z), 0).normalize();
  const r = Math.hypot(p.x, p.z);
  console.log(`  ${s.toFixed(1)}  y ${p.y.toFixed(3)}  ${(straight(new Vector3(r, p.y, 0), n) / mean).toFixed(2)}  ${(bounced(s) / mean).toFixed(2)}`);
}
console.log(`written: ${OUT}`);
