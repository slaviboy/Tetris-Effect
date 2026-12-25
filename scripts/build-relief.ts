/**
 * Builds a landscape out of real elevation data: what is seen from one place on earth, as three
 * pictures that hold no colour and no light but the land itself, so that a level can light it live
 * (`reliefDome`; CONTENT_GUIDE.md, section 9, "Real land and a still lake").
 *
 *   node scripts/build-relief.ts <level>            builds what content/stages/<level>/relief.json asks for
 *   node scripts/build-relief.ts <level> --look     only a quick shaded view of it, into test-results/relief/
 *
 * The heights are those of the U.S. Geological Survey (3D Elevation Program), which are in the public
 * domain. They are fetched once and kept in `.cache/relief/` (git-ignored). Every line of sight of the
 * picture is followed over three nested maps, fine near the viewer and coarse far away, to the point
 * where it meets the ground; there the script reads the slope, how high the land stands before the sun
 * and the moon in their directions (so shadows can move while they rise), how much of the sky is seen
 * from there, how far away it is, and how well snow and forest hold on to it. Asked for trees, it also
 * writes down where single ones stand.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { castRelief, landOf, lookAt, standTrees, type Dem, type ReliefPlace } from './relief-cast.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cache = join(root, '.cache', 'relief');
const SERVICE = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer';

/** One square of the survey's heights: `half` kilometres to every side of a place, a point every `res` metres. */
async function dem(name: string, lat: number, lon: number, half: number, res: number): Promise<Dem> {
  const n = Math.round((2 * half * 1000) / res);
  const file = join(cache, `${name}-${half}km-${res}m.f32`);
  if (existsSync(file) && statSync(file).size === n * n * 4) {
    const bytes = readFileSync(file);
    return { half: half * 1000, res, n, h: new Float32Array(bytes.buffer, bytes.byteOffset, n * n) };
  }
  mkdirSync(cache, { recursive: true });
  // The service keeps the shape of a pixel, so a square of the ground has to be asked for in a projection in which it is one.
  const R = 6378137;
  const stretch = 1 / Math.cos((lat * Math.PI) / 180);
  const cx = (R * lon * Math.PI) / 180;
  const cy = R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const h = new Float32Array(n * n);
  const tile = 1000;
  const jobs: { i: number; j: number; w: number; t: number }[] = [];
  for (let j = 0; j < n; j += tile) for (let i = 0; i < n; i += tile) jobs.push({ i, j, w: Math.min(tile, n - i), t: Math.min(tile, n - j) });
  const fetchOne = async ({ i, j, w, t }: (typeof jobs)[number]): Promise<void> => {
    const at = (px: number): number => (px * res - half * 1000) * stretch;
    const query = new URLSearchParams({
      bbox: [cx + at(i), cy - at(j + t), cx + at(i + w), cy - at(j)].join(','),
      bboxSR: '3857',
      imageSR: '3857',
      size: `${w},${t}`,
      format: 'tiff',
      pixelType: 'F32',
      interpolation: 'RSP_BilinearInterpolation',
      f: 'image',
    });
    for (let tries = 1; ; tries++) {
      try {
        const answer = await fetch(`${SERVICE}/exportImage?${query}`, { headers: { 'User-Agent': 'asset-browser/1.0' }, signal: AbortSignal.timeout(90_000) });
        if (!answer.ok) throw new Error(`the elevation service answers ${answer.status}`);
        const { data, info } = await sharp(Buffer.from(await answer.arrayBuffer()), { limitInputPixels: false }).raw({ depth: 'float' }).toBuffer({ resolveWithObject: true });
        const values = new Float32Array(data.buffer, data.byteOffset, info.width * info.height * info.channels);
        for (let y = 0; y < t; y++) for (let x = 0; x < w; x++) h[(j + y) * n + i + x] = values[(y * info.width + x) * info.channels]!;
        return;
      } catch (error) {
        if (tries >= 4) throw error;
        await new Promise((r) => setTimeout(r, 1500 * tries));
      }
    }
  };
  // Four at a time: it is a public service.
  const queue = [...jobs];
  await Promise.all(Array.from({ length: 4 }, async () => { for (let job = queue.shift(); job; job = queue.shift()) await fetchOne(job); }));
  // Where the survey has nothing (the sea, another country) it answers with a number far below any land.
  for (let k = 0; k < h.length; k++) if (!(h[k]! > -500 && h[k]! < 9000)) h[k] = 0;
  writeFileSync(file, Buffer.from(h.buffer));
  console.log(`  fetched ${name}: ${n} x ${n} points, ${res} m apart`);
  return { half: half * 1000, res, n, h };
}

const [level, ...flags] = process.argv.slice(2);
if (!level) {
  console.error('node scripts/build-relief.ts <level> [--look]');
  process.exit(1);
}
const folder = join(root, 'content', 'stages', level);
const place = JSON.parse(readFileSync(join(folder, 'relief.json'), 'utf8')) as ReliefPlace;
const started = Date.now();
const maps: Dem[] = [];
for (const { half, res } of place.maps) maps.push(await dem(`${place.name}`, place.lat, place.lon, half, res));
const land = landOf(maps);

if (flags.includes('--look')) {
  const out = join(root, 'test-results', 'relief');
  mkdirSync(out, { recursive: true });
  const { data, width, height } = lookAt(land, place);
  await sharp(data, { raw: { width, height, channels: 3 } }).jpeg({ quality: 88 }).toFile(join(out, `${level}.jpg`));
  console.log(`test-results/relief/${level}.jpg`);
} else {
  const { width, height, pictures, facts } = castRelief(land, place, (part) => process.stdout.write(`\r  ${(part * 100).toFixed(0)} %  `));
  mkdirSync(join(folder, 'textures'), { recursive: true });
  let bytes = 0;
  for (const [name, rgb] of Object.entries(pictures)) {
    const file = join(folder, 'textures', `relief-${name}.webp`);
    // Three numbers a point that have nothing to do with one another: no codec may mix them as it mixes
    // colours. A slope may be a hair off; the first byte of a distance may not.
    await sharp(rgb, { raw: { width, height, channels: 3 } }).webp({ lossless: true, nearLossless: name !== 'place', quality: name === 'place' ? 100 : 40, effort: 5 }).toFile(file);
    bytes += statSync(file).size;
  }
  writeFileSync(join(folder, 'textures', 'relief.json'), `${JSON.stringify(facts, null, 2)}\n`);
  if (place.trees) {
    const trees = standTrees(land, place, place.trees);
    writeFileSync(join(folder, 'textures', 'relief-trees.json'), `[\n${trees.map((t) => JSON.stringify(t)).join(',\n')}\n]\n`);
    console.log(`\r  ${trees.length} trees, the nearest ${Math.hypot(trees[0]![0]!, trees[0]![2]!).toFixed(0)} m away`);
  }
  // Where the heights are from, for ASSET_LICENSES.md and for whoever builds it again.
  const record = join(root, 'assets', 'external', 'usgs', place.name);
  mkdirSync(record, { recursive: true });
  writeFileSync(
    join(record, 'source.json'),
    `${JSON.stringify(
      {
        name: place.name,
        title: `Elevation around ${place.lat}, ${place.lon}`,
        author: 'U.S. Geological Survey, 3D Elevation Program',
        license: 'Public domain (U.S. government work)',
        page: 'https://www.usgs.gov/3d-elevation-program',
        service: SERVICE,
        maps: place.maps.map((m) => `${m.half} km to every side, a point every ${m.res} m (EPSG:3857, bilinear, 32-bit metres)`),
        kept: '.cache/relief/ (git-ignored); scripts/build-relief.ts fetches it again',
        usedIn: `content/stages/${level}/textures/relief-*.webp`,
      },
      null,
      2,
    )}\n`,
  );
  console.log(`\r${level}: ${width} x ${height}, ${(bytes / 1e6).toFixed(1)} MB in ${Object.keys(pictures).length} pictures, ${((Date.now() - started) / 1000).toFixed(0)} s`);
}
