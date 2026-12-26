/**
 * The trees of Dawn Patrol: the cottonwoods along the Rio Grande by Albuquerque in the gold of early
 * November, as pictures. Their models are black poplars, the cottonwoods' closest relatives, in their autumn
 * dress ("Realistic HD Black poplar" by PlantCatalog on Sketchfab, CC BY 4.0):
 *
 *   node scripts/fetch-sketchfab.ts 29d5f5a8dc174ac288b0d6808dc90431 black-poplar-10
 *   node scripts/fetch-sketchfab.ts a927d7f2dd6a41fa855e93dcfd6fdb96 black-poplar-25
 *   node scripts/fetch-sketchfab.ts 9e5dfbb9f96a471f95c21c816a974b24 black-poplar-40
 *   node scripts/fetch-sketchfab.ts 79fc8a20869d486c97bcee83aca1f1de black-poplar-55
 *   node scripts/fetch-sketchfab.ts 634ed7a39d0e47179f060d41dcc2ea30 black-poplar-90
 *   node scripts/build-bosque.ts [--look <folder>]
 *
 * Writes textures/poplars.webp (colour, and how much of a point a tree covers) and poplars-facing.webp (which
 * way it faces there: right, up; and how much of it is leaf), five trees side by side, and prints the figures
 * that the level needs (`POPLARS` in bosque.ts).
 */
import { mkdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import sharp from 'sharp';
import { cutOut, leafOf, sheetOfCells, type Cell } from './plant-sheet.ts';
import { ROOT, readScan } from './scan.ts';
import { cardOf } from './tree-cards.ts';

const OUT = join(ROOT, 'content/stages/dawn-patrol/textures');
const at = process.argv.indexOf('--look');
const LOOK = at >= 0 ? (process.argv[at + 1] ?? '') : '';

/** Points a metre, the size of a tree's cell, and metres of it under the ground. */
const SHEET = { scale: 36, wide: 800, high: 1024, below: 0.3 } as const;
/** Which model, and from which side it is seen (radians). */
const TREES = [
  { scan: 'black-poplar-10', turn: 0 },
  { scan: 'black-poplar-25', turn: 1.1 },
  { scan: 'black-poplar-40', turn: 2.3 },
  { scan: 'black-poplar-55', turn: 4.2 },
  { scan: 'black-poplar-90', turn: 0.6 },
] as const;

async function write(px: Buffer, wide: number, high: number, channels: 3 | 4, name: string, quality: number): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, `${name}.webp`);
  const raw = { raw: { width: wide, height: high, channels } };
  await sharp(px, raw).webp({ quality, alphaQuality: 90, effort: 6, exact: true, smartSubsample: true }).toFile(file);
  console.log(`${basename(file)}: ${wide} x ${high}, ${Math.round(statSync(file).size / 1024)} KB`);
  if (!LOOK) return;
  mkdirSync(LOOK, { recursive: true });
  const look = sharp(px, raw);
  await (channels === 4 ? sharp({ create: { width: wide, height: high, channels: 3, background: '#4a5ea0' } }).composite([{ input: await look.png().toBuffer() }]) : look).jpeg({ quality: 88 }).toFile(join(LOOK, `${name}.jpg`));
}

const cells: Cell[] = [];
for (const [k, tree] of TREES.entries()) {
  const { soup, pictures, material, materials } = readScan(tree.scan);
  const p = soup.position;
  let [low, top, reach] = [Infinity, -Infinity, 0];
  for (let i = 1; i < p.length; i += 3) [low, top] = [Math.min(low, p[i]!), Math.max(top, p[i]!)];
  // The foot of its trunk is the origin; its roots stay in the ground.
  let [fx, fz, n] = [0, 0, 0];
  for (let t = 0; t < material.length; t++) {
    const i = soup.index[t * 3]! * 3;
    if (!/bark|trunk/i.test(materials[material[t]!]!) || p[i + 1]! < 0.6 || p[i + 1]! > 1.8) continue;
    [fx, fz, n] = [fx + p[i]!, fz + p[i + 2]!, n + 1];
  }
  if (n === 0) throw new Error(`${tree.scan}: no trunk among ${materials.join(', ')}`);
  const position = p.map((v, i) => v - [fx / n, 0, fz / n][i % 3]!);
  for (let i = 0; i < position.length; i += 3) reach = Math.max(reach, Math.hypot(position[i]!, position[i + 2]!));
  const card = cardOf({ position, normal: soup.normal, uv: soup.uv, index: soup.index, wood: Uint8Array.from(soup.picture) }, await cutOut(pictures, 512), { ...SHEET, turn: tree.turn, fine: 3 });
  cells.push({ card, x: k * SHEET.wide, y: 0, leaf: leafOf(card, 0.4, 0.2) });
  let first = 0;
  while (first < card.high && !card.cover.subarray(first * card.wide, (first + 1) * card.wide).some((v) => v > 0.2)) first++;
  const covered = card.cover.reduce((s, v) => s + v, 0) / card.cover.length;
  console.log(`${tree.scan}: ${soup.index.length / 3} triangles, trunk at ${(fx / n).toFixed(2)} ${(fz / n).toFixed(2)}, from ${low.toFixed(1)} to ${top.toFixed(1)} m, ${reach.toFixed(1)} m round it; stands ${((card.high - first) / SHEET.scale - SHEET.below).toFixed(1)} m high, covers ${(covered * 100).toFixed(0)} %`);
}
const wide = SHEET.wide * TREES.length;
const { paint, facing } = sheetOfCells(cells, wide, SHEET.high);
await write(paint, wide, SHEET.high, 4, 'poplars', 80);
await write(facing, wide, SHEET.high, 3, 'poplars-facing', 80);
