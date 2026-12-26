/**
 * What Dark Storm needs out of downloads and sums:
 *
 *   node scripts/build-storm.ts foam     the net of foam on the sea (`sea-foam.ts`)
 *
 *   node scripts/fetch-polyhaven.ts ship_pinnace --res 2k
 *   node scripts/build-storm.ts ship     the Flying Dutchman, out of Poly Haven's pinnace (CC0): her
 *       timber with a third of its triangles and one picture, her sails, and for every corner how much
 *       of the sky and of the morning sun reaches it past sails and masts; her ropes and rope ladders as
 *       lines (`ship-ropes.ts`), and the places where fire sits on masts and yards in a storm.
 *       content/stages/dark-storm/models/ship.glb       metres, bow towards +z, the water at y = 0
 *       content/stages/dark-storm/textures/ship.webp    colours; its alpha is lower where a lamp shines out
 *       content/stages/dark-storm/textures/sails.webp   colours; in its alpha the holes
 *       content/stages/dark-storm/rig.json              ropes and tips
 *
 * Add `--look <folder>` to have pictures of it for the eye.
 */
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { AHEAD, OPPOSITE, toward } from '../content/stages/dark-storm/place.ts';
import { Rays, together, type Mesh } from './light.ts';
import { seeded, writeModel } from './scan.ts';
import { seaFoam } from './sea-foam.ts';
import { piecesOf, ropesOf, type P3, type Piece, type Rope } from './ship-ropes.ts';

const LEVEL = 'content/stages/dark-storm';
const args = process.argv.slice(2);
const look = args.includes('--look') ? args[args.indexOf('--look') + 1] : undefined;
const wanted = args.filter((a) => !a.startsWith('--') && a !== look);
const kb = (path: string): string => `${path}  ${(statSync(path).size / 1024).toFixed(0)} KB`;

async function foam(): Promise<void> {
  const { side, net, grain } = seaFoam();
  const bytes = Buffer.alloc(side * side * 3);
  for (let i = 0; i < side * side; i++) {
    bytes[i * 3] = Math.round(net[i]! * 255);
    bytes[i * 3 + 1] = Math.round(grain[i]! * 255);
  }
  mkdirSync(join(LEVEL, 'textures'), { recursive: true });
  const file = join(LEVEL, 'textures/foam.webp');
  await sharp(bytes, { raw: { width: side, height: side, channels: 3 } }).webp({ quality: 66, effort: 6 }).toFile(file);
  console.log(kb(file));
  if (!look) return;
  // Four times the tile beside itself, as it is left after a while: much, half, little.
  const W = 640;
  const sheet = Buffer.alloc(W * 3 * W);
  [0.35, 0.65, 0.88].forEach((least, k) => {
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const v = net[((y * 2) % side) * side + ((x * 2) % side)]!;
      const g = grain[((y * 2) % side) * side + ((x * 2) % side)]!;
      const on = Math.min(1, Math.max(0, (v - least) / 0.12));
      sheet[y * W * 3 + k * W + x] = Math.round(30 + on * (150 + 70 * g));
    }
  });
  await sharp(sheet, { raw: { width: W * 3, height: W, channels: 1 } }).png().toFile(join(look, 'foam.png'));
}

// ---------------------------------------------------------------- the ship

const SHIP = 'assets/external/polyhaven/ship_pinnace';

interface Part extends Mesh {
  readonly uv: Float32Array;
}

/** Where each picture of the model lies in the one of the level: pixels from the left and the top, wide and high. */
const TILES = {
  hull: [0, 0, 1024, 1024],
  aft: [1024, 0, 1024, 1024],
  rigging: [0, 1024, 1024, 1024],
  details: [1024, 1024, 1024, 512],
  deck: [1024, 1536, 512, 512],
  interior: [1536, 1536, 512, 512],
} as const satisfies Record<string, readonly [number, number, number, number]>;
type Tile = keyof typeof TILES;
const SHEET = 2048;

/** Panes that light shines through at night: squares in the pictures of the stern and of the details, 0..1. */
const PANES: Partial<Record<Tile, readonly (readonly [number, number, number, number])[]>> = {
  aft: [
    [0.215, 0.148, 0.29, 0.245],
    [0.832, 0.128, 0.888, 0.217],
    [0.83, 0.229, 0.919, 0.289],
    [0.826, 0.31, 0.888, 0.397],
    [0.916, 0.676, 0.99, 0.775],
  ],
  details: [
    [0.6, 0.775, 0.705, 0.853],
    [0.553, 0.862, 0.653, 0.938],
  ],
};

/** The name on her stern belonged to a real ship, on which hundreds of captives died. This one has none. */
function withoutName(picture: Buffer, wide: number): void {
  const s = wide / 2048;
  // Letters, and how far to the left the bare board is that is laid over each.
  for (const [from, to, shift] of [[790, 838, 50], [873, 928, 52], [964, 1019, 52], [1053, 1096, 48], [1130, 1186, 52], [1218, 1272, 52], [1306, 1364, 54]] as const)
    for (let y = Math.round(478 * s); y < Math.round(548 * s); y++)
      for (let x = Math.round(from * s); x < Math.round(to * s); x++) {
        const soft = Math.min(1, Math.min(x - from * s, to * s - x) / (4 * s), Math.min(y - 478 * s, 548 * s - y) / (3 * s));
        for (let c = 0; c < 3; c++) {
          const i = (y * wide + x) * 3 + c;
          picture[i] = Math.round(picture[i]! * (1 - soft) + picture[i - Math.round(shift * s) * 3]! * soft);
        }
      }
}

async function shipSheet(): Promise<Buffer> {
  const sheet = Buffer.alloc(SHEET * SHEET * 4);
  for (const [name, [left, top, wide, high]] of Object.entries(TILES) as [Tile, readonly [number, number, number, number]][]) {
    const file = (kind: string): string => join(SHIP, `textures/ship_pinnace_${name}_${kind}_2k.jpg`);
    const whole = await sharp(file('diff')).removeAlpha().raw().toBuffer();
    if (name === 'aft') withoutName(whole, 2048);
    const colour = await sharp(whole, { raw: { width: 2048, height: 2048, channels: 3 } }).resize(wide, high, { fit: 'fill' }).raw().toBuffer();
    // How open every spot is to the light, seams and corners darker: it goes into the colours.
    const open = await sharp(file('arm')).removeAlpha().extractChannel(0).resize(wide, high, { fit: 'fill' }).raw().toBuffer();
    for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) {
      const from = y * wide + x;
      const to = ((top + y) * SHEET + left + x) * 4;
      const [r, g, b] = [0, 1, 2].map((c) => colour[from * 3 + c]!) as [number, number, number];
      const [u, v] = [(x + 0.5) / wide, (y + 0.5) / high];
      const pane = PANES[name]?.some(([a, d, e, h]) => u > a && u < e && v > d && v < h) === true && Math.max(r, g, b) < 86 && b >= r;
      const shade = (open[from]! / 255) ** 0.8;
      for (const [c, value] of [r, g, b].entries()) sheet[to + c] = Math.round(value * shade);
      // Where a picture is quite transparent, its colours are thrown away: so timber is full here, and a pane is half.
      sheet[to + 3] = pane ? 110 : 255;
    }
  }
  return sheet;
}

/** Leaves out what nobody can tell from so far: triangles go as long as nothing moves by more than `off` metres. */
function lighter(m: Part, off: number, share = 0): Part {
  const n = m.position.length / 3;
  const beside = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) beside.set([m.normal[i * 3]!, m.normal[i * 3 + 1]!, m.normal[i * 3 + 2]!, m.uv[i * 2]!, m.uv[i * 2 + 1]!], i * 5);
  const target = Math.floor((m.index.length * share) / 3) * 3;
  const [index] = MeshoptSimplifier.simplifyWithAttributes(m.index, m.position, 3, beside, 5, [0.02, 0.02, 0.02, 0.5, 0.5], null, target, off, ['ErrorAbsolute']);
  return onlyUsed({ ...m, index });
}

/** The same mesh without the corners that no triangle uses. */
function onlyUsed(m: Part): Part {
  const now = new Map<number, number>();
  const index = m.index.map((i) => {
    let k = now.get(i);
    if (k === undefined) now.set(i, (k = now.size));
    return k;
  });
  const used = [...now.keys()];
  const take = (a: Float32Array, width: number): Float32Array => Float32Array.from(used.flatMap((i) => Array.from({ length: width }, (_, c) => a[i * width + c]!)));
  return { position: take(m.position, 3), normal: take(m.normal, 3), uv: take(m.uv, 2), index };
}

/** The sun of the morning in the ship's own metres, `up` degrees over the horizon. */
function sunAt(up: number): P3 {
  const [x, y, z] = toward(OPPOSITE + 180, up);
  // Her left side is towards +x, her bow towards +z.
  const left = [AHEAD.z, -AHEAD.x] as const;
  return [x * left[0] + z * left[1], y, x * AHEAD.x + z * AHEAD.z];
}
/** Heights of the sun for which its shadows are worked out (degrees): `ship.ts` goes from one to the next. */
const SUNS = [4, 13, 25] as const;

/**
 * How much of the sky and of the sun reaches every corner, 0..1. `thin`: cloth, which is lit from either
 * side; its corners look towards where the light comes from.
 */
function lightOn(m: Part, scene: Rays, thin = false): Float32Array {
  const n = m.position.length / 3;
  const out = new Float32Array(n * 4);
  const rnd = seeded(7);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const [px, py, pz] = [0, 1, 2].map((k) => m.position[i * 3 + k]!) as [number, number, number];
    const [nx, ny, nz] = [0, 1, 2].map((k) => m.normal[i * 3 + k]!) as [number, number, number];
    const free = (d: P3, off: number): boolean => {
      const side = thin && d[0] * nx + d[1] * ny + d[2] * nz < 0 ? -1 : 1;
      return !scene.blocked(px + nx * off * side, py + ny * off * side, pz + nz * off * side, d[0], d[1], d[2], 60);
    };
    // The sky: brighter high up than at the horizon, the sea under it dark.
    let [sum, all] = [0, 0];
    const turn = rnd() * 6.283;
    for (let k = 0; k < 40; k++) {
      const up = 1 - ((k + 0.5) / 40) * 1.12;
      const r = Math.sqrt(Math.max(0, 1 - up * up));
      const d: P3 = [Math.cos(turn + k * golden) * r, up, Math.sin(turn + k * golden) * r];
      const dot = d[0] * nx + d[1] * ny + d[2] * nz;
      const on = thin ? 0.35 + 0.65 * Math.abs(dot) : Math.max(0, dot);
      if (on <= 0) continue;
      const bright = up > 0 ? 0.55 + 0.45 * up : 0.3;
      all += on * bright;
      if (free(d, 0.04)) sum += on * bright;
    }
    out[i * 4] = all > 0 ? sum / all : 0;
    SUNS.forEach((up, s) => {
      let lit = 0;
      for (let k = 0; k < 8; k++) {
        // She rolls and the shadows wander: their edges are soft.
        const [a, b, c] = sunAt(up + (rnd() - 0.5) * 5);
        const d: P3 = [a + (rnd() - 0.5) * 0.07, b, c + (rnd() - 0.5) * 0.07];
        if (free(d, 0.05)) lit++;
      }
      out[i * 4 + 1 + s] = lit / 8;
    });
  }
  return out;
}

/** How freely each corner of a sail can move, 0..1: not at its yard, little at the corners that ropes hold. */
function freedom(m: Part, sail: Piece, out: Float32Array, number: number): void {
  const at = (i: number): P3 => [m.position[i * 3]!, m.position[i * 3 + 1]!, m.position[i * 3 + 2]!];
  const corners = sail.corners.map(at);
  const [top, foot] = [Math.max(...corners.map((c) => c[1])), Math.min(...corners.map((c) => c[1]))];
  const [left, right] = [Math.min(...corners.map((c) => c[0])), Math.max(...corners.map((c) => c[0]))];
  for (const t of sail.triangles) for (let k = 0; k < 3; k++) {
    const i = m.index[t * 3 + k]!;
    const [x, y] = at(i);
    const down = (top - y) / Math.max(1e-3, top - foot);
    const held = Math.max(...[left, right].map((side) => Math.exp(-(((x - side) / 1.1) ** 2) - ((y - foot) / 1.1) ** 2)));
    out[i * 2] = Math.min(1, down * 1.8) * (1 - 0.85 * held);
    out[i * 2 + 1] = number;
  }
}

const cm = (v: number): number => Math.round(v * 100);

async function ship(): Promise<void> {
  await MeshoptSimplifier.ready;
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(join(SHIP, 'ship_pinnace_2k.gltf'));
  const parts = new Map<string, Part>();
  for (const node of doc.getRoot().listNodes()) {
    const prim = node.getMesh()?.listPrimitives()[0];
    if (!prim) continue;
    const floats = (name: string): Float32Array => Float32Array.from(prim.getAttribute(name)!.getArray()!);
    parts.set(node.getName().replace('ship_pinnace_', ''), { position: floats('POSITION'), normal: floats('NORMAL'), uv: floats('TEXCOORD_0'), index: Uint32Array.from(prim.getIndices()!.getArray()!) });
  }
  const count = (m: Mesh): number => m.index.length / 3;

  // ---- Ropes out, timber left
  const rigging = parts.get('rigging')!;
  const { ropes, rest } = ropesOf(rigging);
  const timber: Part = { ...rigging, index: rest };
  parts.set('rigging', timber);
  // Grain runs up a mast further than its picture is high: into it.
  for (const piece of piecesOf(timber)) {
    const own = [...new Set(piece.triangles.flatMap((t) => [0, 1, 2].map((k) => timber.index[t * 3 + k]!)))];
    for (const c of [0, 1]) {
      const values = own.map((i) => timber.uv[i * 2 + c]!);
      const low = Math.min(...values);
      const long = Math.max(...values) - low;
      if (low > -0.002 && low + long < 1.002) continue;
      for (const i of own) timber.uv[i * 2 + c] = long > 1 ? (timber.uv[i * 2 + c]! - low) / long : timber.uv[i * 2 + c]! - Math.floor(low + long / 2);
    }
  }

  // ---- What stands in the light's way
  const sails = parts.get('sails')!;
  const shade = [...parts.values()];
  const scene = new Rays(together(shade));

  // ---- Lighter, and all of its timber one mesh with one picture
  const wood: Part[] = [];
  for (const name of Object.keys(TILES) as Tile[]) {
    const [left, top, wide, high] = TILES[name];
    const whole = parts.get(name)!;
    const light = lighter(whole, name === 'interior' ? 0.05 : 0.016);
    console.log(`${name}: ${count(whole)} triangles, ${count(light)} left`);
    const uv = light.uv.map((v, i) => (i % 2 === 0 ? (left + Math.min(1, Math.max(0, v)) * wide) / SHEET : (top + Math.min(1, Math.max(0, v)) * high) / SHEET));
    wood.push({ ...light, uv });
  }
  const all = together(wood);
  const uv = Float32Array.from(wood.flatMap((m) => [...m.uv]));
  const body: Part = { position: all.position, normal: all.normal, index: all.index, uv };
  const onBody = lightOn(body, scene);
  const onSails = lightOn(sails, scene, true);
  const free = new Float32Array((sails.position.length / 3) * 2);
  const cloths = piecesOf(sails);
  cloths.forEach((piece, i) => freedom(sails, piece, free, (i + 0.5) / cloths.length));

  // ---- The model
  const out = new Document();
  const buffer = out.createBuffer();
  const list = out.createScene();
  const put = (name: string, m: Part, more: Record<string, [Float32Array, 'VEC2' | 'VEC4']>): void => {
    const prim = out.createPrimitive().setIndices(out.createAccessor().setType('SCALAR').setArray(Uint32Array.from(m.index)).setBuffer(buffer));
    const give = (key: string, array: Float32Array, type: 'VEC2' | 'VEC3' | 'VEC4'): void => void prim.setAttribute(key, out.createAccessor().setType(type).setArray(new Float32Array(array)).setBuffer(buffer));
    give('POSITION', m.position, 'VEC3');
    give('NORMAL', m.normal, 'VEC3');
    give('TEXCOORD_0', m.uv, 'VEC2');
    for (const [key, [array, type]] of Object.entries(more)) give(key, array, type);
    list.addChild(out.createNode(name).setMesh(out.createMesh(name).addPrimitive(prim)));
    console.log(`${name}: ${count(m)} triangles, ${m.position.length / 3} corners`);
  };
  put('timber', body, { _LIGHT: [onBody, 'VEC4'] });
  put('sails', sails, { _LIGHT: [onSails, 'VEC4'], _FREE: [free, 'VEC2'] });
  out.getRoot().getAsset().copyright = '"Ship Pinnace" by James Ray Cock, Rico Cilliers, Nicolò Zubbini and Yann Kervran (https://polyhaven.com/a/ship_pinnace), CC0; lighter, ropes as lines, light and shadow worked out, name board blank';
  await writeModel(out, join(LEVEL, 'models/ship.glb'));

  // ---- Its pictures
  mkdirSync(join(LEVEL, 'textures'), { recursive: true });
  const [sheet, cloth] = [join(LEVEL, 'textures/ship.webp'), join(LEVEL, 'textures/sails.webp')];
  await sharp(await shipSheet(), { raw: { width: SHEET, height: SHEET, channels: 4 } }).webp({ quality: 80, alphaQuality: 80, effort: 6 }).toFile(sheet);
  const colours = await sharp(join(SHIP, 'textures/ship_pinnace_sails_diff_2k.jpg')).resize(1024, 1024).removeAlpha().raw().toBuffer();
  const holes = await sharp(join(SHIP, 'textures/ship_pinnace_sails_alpha_2k.png')).removeAlpha().extractChannel(0).resize(1024, 1024).raw().toBuffer();
  const sailsSheet = Buffer.alloc(1024 * 1024 * 4);
  for (let i = 0; i < 1024 * 1024; i++) sailsSheet.set([colours[i * 3]!, colours[i * 3 + 1]!, colours[i * 3 + 2]!, holes[i]!], i * 4);
  await sharp(sailsSheet, { raw: { width: 1024, height: 1024, channels: 4 } }).webp({ quality: 78, alphaQuality: 90, effort: 6 }).toFile(cloth);
  console.log(kb(sheet));
  console.log(kb(cloth));

  // ---- Ropes, and the ends of masts and yards
  const spars = piecesOf(timber).filter((p) => (p.triangles.length === 60 || p.triangles.length === 252 || p.triangles.length === 572) && p.long > 2.3);
  const middle = (corners: readonly P3[]): P3 => [0, 1, 2].map((k) => corners.reduce((s, c) => s + c[k]!, 0) / corners.length) as unknown as P3;
  const tips: { readonly at: P3; readonly kind: 'mast' | 'yard' }[] = [];
  for (const p of spars) {
    const corners = p.corners.map((i): P3 => [timber.position[i * 3]!, timber.position[i * 3 + 1]!, timber.position[i * 3 + 2]!]);
    const ends = (k: 0 | 1 | 2, way: 1 | -1): P3 => {
      const most = Math.max(...corners.map((c) => c[k] * way));
      return middle(corners.filter((c) => c[k] * way > most - 0.12));
    };
    if (p.triangles.length !== 60) tips.push({ at: ends(0, 1), kind: 'yard' }, { at: ends(0, -1), kind: 'yard' });
    else {
      const [low, high] = [Math.min(...corners.map((c) => c[2])), Math.max(...corners.map((c) => c[2]))];
      tips.push({ at: high - low > 5 ? ends(2, 1) : ends(1, 1), kind: 'mast' });
    }
  }
  // A mast that another one goes on from has no free end.
  const bare = tips.filter((t) => t.kind === 'yard' || !spars.some((p) => p.corners.some((i) => Math.hypot(timber.position[i * 3]! - t.at[0], timber.position[i * 3 + 2]! - t.at[2]) < 0.9 && timber.position[i * 3 + 1]! > t.at[1] + 0.6)));
  const taut = (r: Rope): boolean => r.line.length === 2 || Math.hypot(...r.line[0]!.map((v, k) => v - r.line[r.line.length - 1]![k]!)) < 3;
  const rig = {
    // Thickness in millimetres, 1 if it hangs loosely enough to swing, then its points in centimetres.
    ropes: ropes.filter((r) => r.line.length > 1).map((r) => [Math.round(r.thick * 1000), taut(r) ? 0 : 1, ...r.line.flatMap((p) => p.map(cm))]),
    masts: bare.filter((t) => t.kind === 'mast').map((t) => t.at.map(cm)),
    yards: bare.filter((t) => t.kind === 'yard').map((t) => t.at.map(cm)),
  };
  const file = join(LEVEL, 'rig.json');
  writeFileSync(file, `${JSON.stringify(rig)}\n`);
  console.log(`${kb(file)}: ${rig.ropes.length} ropes, ${rig.masts.length} mast heads ${JSON.stringify(rig.masts)}, ${rig.yards.length} ends of yards`);
}

const jobs: Record<string, () => Promise<void>> = { foam, ship };
for (const name of wanted) {
  const job = jobs[name];
  if (!job) throw new Error(`unknown: ${name} (${Object.keys(jobs).join(', ')})`);
  await job();
}
if (wanted.length === 0) console.log(`node scripts/build-storm.ts ${Object.keys(jobs).join('|')} [--look <folder>]`);
