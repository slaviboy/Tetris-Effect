/**
 * Makes the pictures of Frozen Kingdom's lake out of three photographed surfaces of ambientCG (CC0):
 * clear ice with its cracks (Ice003), ice with milky plates (Ice004) and snow the wind has carved
 * (Snow008A). Only numbers are kept, no colours: how milky the ice is, how high the snow lies and how
 * it leans, so that the level can light them live.
 *
 *   node scripts/build-lake-ice.ts <folder with the unpacked 2K-JPG downloads>
 */
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = process.argv[2];
if (!from) {
  console.error('node scripts/build-lake-ice.ts <folder with Ice003, Ice004 and Snow008A, each unpacked from its 2K-JPG download>');
  process.exit(1);
}
const out = join(root, 'content', 'stages', 'frozen-kingdom', 'textures');
mkdirSync(out, { recursive: true });
const picture = (set: string, map: string): string => join(from, set, `${set}_2K-JPG_${map}.jpg`);

/** Brightness between two values of a photograph as 0..1, with a curve that lifts what is faint. */
async function milk(set: string, name: string, low: number, high: number, curve: number): Promise<void> {
  const { data, info } = await sharp(picture(set, 'Color')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const grey = Buffer.alloc(info.width * info.height);
  for (let i = 0; i < grey.length; i++) {
    const v = data[i * 3]! * 0.3 + data[i * 3 + 1]! * 0.6 + data[i * 3 + 2]! * 0.1;
    grey[i] = Math.round(255 * Math.min(1, Math.max(0, (v - low) / (high - low))) ** curve);
  }
  await sharp(grey, { raw: { width: info.width, height: info.height, channels: 1 } }).webp({ quality: 86, effort: 6 }).toFile(join(out, name));
}

/** The snow: how it leans (right and up in the picture) and how high it lies. */
async function snow(name: string, size: number): Promise<void> {
  const raw = async (map: string): Promise<Buffer> => sharp(picture('Snow008A', map)).resize(size, size).removeAlpha().toColourspace('srgb').raw().toBuffer();
  const [normal, height] = await Promise.all([raw('NormalGL'), raw('Displacement')]);
  const rgb = Buffer.alloc(size * size * 3);
  const step = height.length / (size * size);
  for (let i = 0; i < size * size; i++) rgb.set([normal[i * 3]!, normal[i * 3 + 1]!, height[i * step]!], i * 3);
  // Three numbers that have nothing to do with one another: no codec may mix them as it mixes colours.
  await sharp(rgb, { raw: { width: size, height: size, channels: 3 } }).webp({ lossless: true, nearLossless: true, quality: 30, effort: 5 }).toFile(join(out, name));
}

await Promise.all([milk('Ice003', 'ice-clear.webp', 66, 200, 0.8), milk('Ice004', 'ice-milky.webp', 60, 236, 1), snow('snow-lie.webp', 1024)]);
for (const name of ['ice-clear.webp', 'ice-milky.webp', 'snow-lie.webp']) console.log(name, `${(statSync(join(out, name)).size / 1024).toFixed(0)} KB`);
for (const [set, title] of [['Ice003', 'Ice 003'], ['Ice004', 'Ice 004'], ['Snow008A', 'Snow 008 A']] as const) {
  const record = join(root, 'assets', 'external', 'ambientcg', set);
  mkdirSync(record, { recursive: true });
  writeFileSync(
    join(record, 'source.json'),
    `${JSON.stringify({ name: set, title, author: 'Lennart Demes (ambientCG)', license: 'CC0-1.0', page: `https://ambientcg.com/view?id=${set}`, download: `https://ambientcg.com/get?file=${set}_2K-JPG.zip`, usedIn: `content/stages/frozen-kingdom/textures/${set === 'Ice003' ? 'ice-clear' : set === 'Ice004' ? 'ice-milky' : 'snow-lie'}.webp (scripts/build-lake-ice.ts)` }, null, 2)}\n`,
  );
}
