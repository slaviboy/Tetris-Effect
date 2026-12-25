/**
 * Builds the rock of Echo Hollow as a model, for players who have things drawn as solid 3D objects:
 *
 *   node scripts/build-cave.ts [--cell 0.0045] [--out <file.glb>]
 *
 * The cave is one distance field (content/stages/echo-hollow/field.ts) on which everything in the
 * level stands: drips, bats, glow-worms, crystals. Run this again whenever that file changes.
 *
 * 1. Cuts the field into triangles wherever the player can see it (cave-shell.ts), and takes out
 *    the triangles nobody would miss.
 * 2. Works out the soft shadows, which no lamp of the game could throw at 144 pictures a second:
 *    how much of the cave each place sees close by and further off, and what stands between it and
 *    the light that lies over the cave by day.
 * 3. Writes content/stages/echo-hollow/models/cave.glb, two meshes in world units:
 *      Rock      what is seen through the air
 *      Image     what is seen in the lake (the game turns it upside down), coarser
 *    COLOR_0 holds: open within 3 units, open within 18, lit by the day's light, and dressed in
 *    flowstone (1) or bare rock (0).
 */
import { mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { atOnce, Cave, randoms } from '../content/stages/echo-hollow/field.ts';
import { shellOf, type Shell } from './cave-shell.ts';

const ROOT = resolve(import.meta.dirname, '..');
const opt = (flag: string, def: string): string => {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? (process.argv[i + 1] ?? def) : def;
};
const OUT = resolve(ROOT, opt('--out', 'content/stages/echo-hollow/models/cave.glb'));
/** As the level's own layer has them (rock.ts, shared.ts). */
const SEED = 11;
const LAKE = -12.5;
const PICTURE = { side: 0.97, down: 0.435, up: 0.39 };
/** Where the light comes from that lies over the cave by day (`standingLight` in rock.ts). */
const KEY = [-0.66, 0.42, 0.62] as const;

const began = performance.now();
const say = (text: string): void => console.log(`${((performance.now() - began) / 1000).toFixed(1).padStart(6)} s  ${text}`);

/** Takes out triangles as long as nothing moves by more than `share` of a cell. */
function thin(shell: Shell, share: number): Shell {
  const [index] = MeshoptSimplifier.simplifyWithAttributes(shell.index, shell.positions, 3, shell.normals, 3, [0.35, 0.35, 0.35], null, 0, share * shell.cell, ['LockBorder', 'ErrorAbsolute']);
  const [remap, count] = MeshoptSimplifier.compactMesh(index);
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  for (let i = 0; i < remap.length; i++) {
    const to = remap[i]!;
    if (to === 0xffffffff) continue;
    positions.set(shell.positions.subarray(i * 3, i * 3 + 3), to * 3);
    normals.set(shell.normals.subarray(i * 3, i * 3 + 3), to * 3);
  }
  return { positions, normals, index, cell: shell.cell };
}

function joined(shells: readonly Shell[]): { positions: Float32Array<ArrayBuffer>; normals: Float32Array<ArrayBuffer>; index: Uint32Array<ArrayBuffer> } {
  const corners = shells.reduce((n, s) => n + s.positions.length, 0);
  const positions = new Float32Array(corners);
  const normals = new Float32Array(corners);
  const index = new Uint32Array(shells.reduce((n, s) => n + s.index.length, 0));
  let [at, from] = [0, 0];
  for (const s of shells) {
    positions.set(s.positions, at);
    normals.set(s.normals, at);
    s.index.forEach((v, i) => (index[from + i] = v + at / 3));
    at += s.positions.length;
    from += s.index.length;
  }
  return { positions, normals, index };
}

/** How far a line runs through open air from a place just off the rock, `most` at the furthest. */
function runs(cave: Cave, x: number, y: number, z: number, dx: number, dy: number, dz: number, most: number): number {
  let t = 0.25;
  while (t < most) {
    const a = cave.air(x + dx * t, y + dy * t, z + dz * t);
    if (a < 0.04) return t;
    t += Math.max(0.12, a * 0.9);
  }
  return most;
}

/** Directions spread evenly over half a ball, more of them where they count more (straight out). */
const RAYS = 26;
const SHADOW_RAYS = 7;

interface Surface {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
}

function shade(cave: Cave, m: Surface, seed: number): Uint8Array {
  const n = m.positions.length / 3;
  const out = new Uint8Array(n * 4);
  const rand = randoms(seed);
  const keyLong = Math.hypot(...KEY);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [m.positions[i * 3]!, m.positions[i * 3 + 1]!, m.positions[i * 3 + 2]!];
    const [nx, ny, nz] = [m.normals[i * 3]!, m.normals[i * 3 + 1]!, m.normals[i * 3 + 2]!];
    // Two directions across the way it faces.
    const flat = Math.abs(ny) < 0.9;
    const [ax, ay, az] = flat ? [nz, 0, -nx] : [0, -nz, ny];
    const al = Math.hypot(ax, ay, az) || 1;
    const [ux, uy, uz] = [ax / al, ay / al, az / al];
    const [vx, vy, vz] = [ny * uz - nz * uy, nz * ux - nx * uz, nx * uy - ny * ux];
    const spin = rand() * Math.PI * 2;
    let [near, wide] = [0, 0];
    for (let r = 0; r < RAYS; r++) {
      const share = (r + rand()) / RAYS;
      const up = Math.sqrt(1 - share);
      const out1 = Math.sqrt(share);
      const turn = spin + r * 2.39996;
      const [c, s] = [Math.cos(turn) * out1, Math.sin(turn) * out1];
      const free = runs(cave, x, y, z, nx * up + ux * c + vx * s, ny * up + uy * c + vy * s, nz * up + uz * c + vz * s, 18);
      near += Math.min(1, free / 3);
      wide += Math.min(1, free / 18);
    }
    let lit = 0;
    for (let r = 0; r < SHADOW_RAYS; r++) {
      const [dx, dy, dz] = [KEY[0] / keyLong + (rand() - 0.5) * 0.16, KEY[1] / keyLong + (rand() - 0.5) * 0.16, KEY[2] / keyLong + (rand() - 0.5) * 0.16];
      const l = Math.hypot(dx, dy, dz);
      if (nx * dx + ny * dy + nz * dz > 0) lit += runs(cave, x, y, z, dx / l, dy / l, dz / l, 46) >= 46 ? 1 : 0;
    }
    const zone = cave.tile.at(x / 46 + 5.1, y / 60 + 2.2, z / 46 + 7.7);
    const dressed = Math.max(0, Math.min(1, (zone + 0.14) / 0.3));
    out.set([near / RAYS, wide / RAYS, lit / SHADOW_RAYS, dressed].map((v) => Math.round(255 * Math.max(0, Math.min(1, v)))), i * 4);
  }
  return out;
}

/** The shadows, by a few threads at once. */
async function shaded(m: Surface): Promise<Uint8Array<ArrayBuffer>> {
  const n = m.positions.length / 3;
  const threads = 6;
  const parts = await Promise.all(
    Array.from({ length: threads }, (_, i) => {
      const [a, b] = [Math.floor((n * i) / threads) * 3, Math.floor((n * (i + 1)) / threads) * 3];
      return new Promise<Uint8Array>((done, fail) => {
        const worker = new Worker(import.meta.filename, { workerData: { positions: m.positions.slice(a, b), normals: m.normals.slice(a, b), seed: 5 + i } });
        worker.once('message', done).once('error', fail);
      });
    }),
  );
  return Uint8Array.from(parts.flatMap((p) => [...p]));
}

if (!isMainThread) {
  const work = workerData as Surface & { seed: number };
  parentPort!.postMessage(shade(Cave.now({ seed: SEED, lake: LAKE }), work, work.seed));
  process.exit(0);
}

await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
const cave = Cave.now({ seed: SEED, lake: LAKE });
say('the cave is dug');

const doc = new Document();
const buffer = doc.createBuffer();
const scene = doc.createScene('cave');
const material = doc.createMaterial('Stone').setRoughnessFactor(1).setMetallicFactor(0);
const cell = Number(opt('--cell', '0.0045'));
for (const [name, seen, size, share] of [['Rock', 'air', cell, 0.16], ['Image', 'lake', cell * 1.7, 0.22]] as const) {
  const shells = atOnce(shellOf(cave, { ...PICTURE, cell: size, seen }));
  const before = shells.reduce((n, s) => n + s.index.length / 3, 0);
  const mesh = joined(shells.map((s) => thin(s, share)));
  say(`${name}: ${before} triangles, ${mesh.index.length / 3} of them kept, ${mesh.positions.length / 3} corners`);
  const color = await shaded(mesh);
  say(`${name}: shadows done`);
  const prim = doc
    .createPrimitive()
    .setMaterial(material)
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(mesh.index).setBuffer(buffer))
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(mesh.positions).setBuffer(buffer))
    .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(mesh.normals).setBuffer(buffer))
    .setAttribute('COLOR_0', doc.createAccessor().setType('VEC4').setArray(color).setNormalized(true).setBuffer(buffer));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
}
doc.createExtension(KHRMeshQuantization).setRequired(true);
await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'performance' }), quantize({ quantizePosition: 16, quantizeNormal: 10, quantizeColor: 8, quantizationVolume: 'mesh' }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
mkdirSync(dirname(OUT), { recursive: true });
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(OUT, doc);
say(`${OUT}: ${(statSync(OUT).size / 1024).toFixed(0)} KB`);
