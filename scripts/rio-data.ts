/**
 * What the builder of "Open Arms" knows of Rio de Janeiro: the houses, streets, shores and woods as the
 * city itself has mapped them, and heights of the land. Everything is fetched once and kept in
 * `.cache/rio/` (git-ignored).
 *
 *  - Houses: "Edificações (2013)", every building of the city with the height of its foot and of its roof.
 *  - Land cover: "Cobertura Vegetal e Uso da Terra 2018"; streets: "Logradouros".
 *  - The ground without its trees and houses, measured by laser in 2019, a point every 5 m
 *    ("Modelo Digital de Terreno"), and pictures from straight above of 2024 ("Mosaico 2024", 15 cm a point).
 *    All of it: Instituto Pereira Passos / Prefeitura da Cidade do Rio de Janeiro (data.rio), CC BY 4.0.
 *  - What lies beyond the city's borders: Copernicus GLO-30, a point every 30 m.
 *
 * All places are in metres of SIRGAS 2000 / UTM zone 23 south, the grid of the city's own maps.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { HeightMap, heightIn, onServer, type HeightWindow } from './geotiff.ts';
import { readLerc } from './lerc.ts';
import { utm } from './utm.ts';

export const CACHE = join(import.meta.dirname, '..', '.cache', 'rio');
const HOUSES = 'https://services5.arcgis.com/mgrvZxGU0bSJbVld/arcgis/rest/services/Quadras_Lotes_Edificacoes/FeatureServer/0';
const CITY = 'https://pgeo3.rio.rj.gov.br/arcgis/rest/services';
const COVER = `${CITY}/Meio_Ambiente/SIG_Floresta_2018/MapServer/0`;
const STREETS = `${CITY}/CadLog/Trechos_Logradouros/MapServer/0`;
const ABOVE = `${CITY}/Imagens/Mosaico_2024/ImageServer/exportImage`;
const GROUND = 'https://tiles.arcgis.com/tiles/OlP4dGNtIcnD3RYf/arcgis/rest/services/Painel_de_Monitoramento_3D_Reviver_Centro__23032022__WEL/ImageServer/tile';
/** Copernicus keeps a file for every degree; the coast of Rio lies on the line between two of them. */
const COPERNICUS = ['S23', 'S24'].map((lat) => `https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_${lat}_00_W044_00_DEM/Copernicus_DSM_COG_10_${lat}_00_W044_00_DEM.tif`);

/** The piece of the city that is looked at: west, south, east, north. */
export const BOX = [673_000, 7_453_000, 689_000, 7_463_000] as const;

export type Ring = readonly (readonly [number, number])[];
export interface House {
  /** Metres above the sea: its foot and its roof. */
  readonly base: number;
  readonly top: number;
  readonly rings: readonly Ring[];
}
export interface Cover {
  readonly kind: string;
  readonly rings: readonly Ring[];
}
export interface Street {
  readonly name: string;
  readonly rank: string;
  readonly paths: readonly Ring[];
}

interface Feature {
  readonly attributes: Record<string, unknown>;
  readonly geometry?: { readonly rings?: Ring[]; readonly paths?: Ring[] };
}

async function ask(url: string, query: Record<string, string>): Promise<Record<string, unknown>> {
  for (let tries = 1; ; tries++) {
    try {
      const answer = await fetch(`${url}?${new URLSearchParams({ ...query, f: 'json' })}`, { headers: { 'User-Agent': 'asset-browser/1.0' }, signal: AbortSignal.timeout(90_000) });
      const json = (await answer.json()) as Record<string, unknown>;
      if (!answer.ok || json['error']) throw new Error(`${url} answers ${answer.status} ${JSON.stringify(json['error'] ?? '')}`);
      return json;
    } catch (error) {
      if (tries >= 4) throw error;
      await new Promise((r) => setTimeout(r, 1500 * tries));
    }
  }
}

/** Everything a layer of a map service has in the box, page by page, a few pages at a time: they are public services. */
async function layer(url: string, id: string, fields: string, box: readonly number[] = BOX): Promise<Feature[]> {
  const where = { where: '1=1', geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: '31983', outSR: '31983', spatialRel: 'esriSpatialRelIntersects' };
  const { count } = (await ask(`${url}/query`, { ...where, returnCountOnly: 'true' })) as { count: number };
  const size = 2000;
  const pages: Feature[][] = [];
  const queue = Array.from({ length: Math.ceil(count / size) }, (_, i) => i);
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let i = queue.shift(); i !== undefined; i = queue.shift()) {
        const page = await ask(`${url}/query`, { ...where, outFields: fields, orderByFields: id, resultOffset: String(i * size), resultRecordCount: String(size), geometryPrecision: '1' });
        pages[i] = page['features'] as Feature[];
        process.stdout.write(`\r  ${pages.filter(Boolean).length} of ${Math.ceil(count / size)} pages `);
      }
    }),
  );
  const all = pages.flat();
  if (all.length !== count) throw new Error(`${url}: ${all.length} of ${count} came`);
  return all;
}

async function kept<T>(name: string, make: () => Promise<T>): Promise<T> {
  const file = join(CACHE, name);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as T;
  mkdirSync(CACHE, { recursive: true });
  const made = await make();
  writeFileSync(file, JSON.stringify(made));
  console.log(`\r  fetched ${name}`);
  return made;
}

export const houses = (): Promise<House[]> =>
  kept('houses.json', async () =>
    (await layer(HOUSES, 'FID', 'TOPO,BASE')).flatMap((f) => {
      const [top, base] = [Number(f.attributes['TOPO']), Number(f.attributes['BASE'])];
      return f.geometry?.rings && Number.isFinite(top) && Number.isFinite(base) ? [{ base, top, rings: f.geometry.rings }] : [];
    }),
  );

export const covers = (): Promise<Cover[]> =>
  kept('cover.json', async () => (await layer(COVER, 'objectid', '*')).flatMap((f) => (f.geometry?.rings ? [{ kind: JSON.stringify(f.attributes), rings: f.geometry.rings }] : [])));

export const streets = (): Promise<Street[]> =>
  kept('streets.json', async () =>
    (await layer(STREETS, 'cod_trecho', 'completo,hierarquia')).flatMap((f) => (f.geometry?.paths ? [{ name: String(f.attributes['completo'] ?? ''), rank: String(f.attributes['hierarquia'] ?? ''), paths: f.geometry.paths }] : [])),
  );

/** Heights on squares of `res` metres in the city's grid, the first row the northernmost. */
export interface Grid {
  readonly west: number;
  readonly north: number;
  readonly res: number;
  readonly wide: number;
  readonly high: number;
}

const RAD = Math.PI / 180;
/** Where a place of the city's grid lies on the earth: degrees north and east. */
export function onEarth(east: number, north: number): { lat: number; lon: number } {
  let [lat, lon] = [-22.95, -43.21];
  for (let i = 0; i < 6; i++) {
    const p = utm(lat, lon, 23);
    const [de, dn] = [east - p.east, north - 1e7 - p.north];
    // The grid is turned a little against true north there.
    const [s, c] = [Math.sin(p.turned * RAD), Math.cos(p.turned * RAD)];
    lat += (dn * c + de * s) / 110_766;
    lon += (de * c - dn * s) / (111_320 * Math.cos(lat * RAD));
  }
  return { lat, lon };
}

/** A value for every square of a grid, worked out exactly only at every `every`th one: places on the earth change evenly. */
function everywhere(grid: Grid, every: number, exact: (east: number, north: number) => readonly [number, number]): (i: number, j: number) => readonly [number, number] {
  const [w, h] = [Math.ceil(grid.wide / every) + 1, Math.ceil(grid.high / every) + 1];
  const known = Array.from({ length: w * h }, (_, k) => exact(grid.west + ((k % w) * every + 0.5) * grid.res, grid.north - (Math.floor(k / w) * every + 0.5) * grid.res));
  return (i, j) => {
    const [x, y] = [i / every, j / every];
    const [a, b] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [x - a, y - b];
    const [p, q, r, s] = [known[b * w + a]!, known[b * w + a + 1]!, known[(b + 1) * w + a]!, known[(b + 1) * w + a + 1]!];
    const mix = (k: 0 | 1): number => (p[k] * (1 - u) + q[k] * u) * (1 - v) + (r[k] * (1 - u) + s[k] * u) * v;
    return [mix(0), mix(1)];
  };
}

/** The highest number that a tile may be asked for, and metres a point of the web's map there. */
const LEVEL = 15;
const STEP = 156_543.033_928_000_14 / 2 ** LEVEL;
const WORLD = 20_037_508.342_787;

/** The bare ground on a grid (metres above the sea): the laser's points where the city has them, beyond its borders Copernicus, trees and all. The sea is 0. */
export async function ground(grid: Grid): Promise<Float32Array> {
  const file = join(CACHE, `ground-${grid.west}-${grid.north}-${grid.res}-${grid.wide}x${grid.high}.f32`);
  if (existsSync(file)) {
    const bytes = readFileSync(file);
    return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4);
  }
  const web = everywhere(grid, 64, (east, north) => {
    const { lat, lon } = onEarth(east, north);
    return [(6_378_137 * lon * RAD + WORLD) / STEP, (WORLD - 6_378_137 * Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2))) / STEP];
  });
  const tiles = new Map<string, Float32Array | null>();
  const wanted = new Set<string>();
  for (let j = 0; j < grid.high; j += 16) for (let i = 0; i < grid.wide; i += 16) wanted.add(web(i, j).map((v) => Math.floor(v / 256)).join('/'));
  for (const [i, j] of [[grid.wide - 1, 0], [grid.wide - 1, grid.high - 1], [0, grid.high - 1]] as const) wanted.add(web(i, j).map((v) => Math.floor(v / 256)).join('/'));
  const queue = [...wanted];
  mkdirSync(join(CACHE, 'tiles'), { recursive: true });
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let key = queue.pop(); key !== undefined; key = queue.pop()) {
        const [x, y] = key.split('/') as [string, string];
        const kept = join(CACHE, 'tiles', `${LEVEL}-${y}-${x}.lerc`);
        if (!existsSync(kept)) {
          const answer = await fetch(`${GROUND}/${LEVEL}/${y}/${x}`, { headers: { 'User-Agent': 'asset-browser/1.0' }, signal: AbortSignal.timeout(90_000) });
          // Where the city has measured nothing there is no tile.
          writeFileSync(kept, answer.ok ? new Uint8Array(await answer.arrayBuffer()) : new Uint8Array(0));
        }
        const bytes = new Uint8Array(readFileSync(kept));
        tiles.set(key, bytes.length > 0 ? readLerc(bytes).h : null);
      }
    }),
  );
  const far = await heights();
  const degrees = everywhere(grid, 64, (east, north) => {
    const { lat, lon } = onEarth(east, north);
    return [lon, lat];
  });
  const out = new Float32Array(grid.wide * grid.high);
  for (let j = 0; j < grid.high; j++)
    for (let i = 0; i < grid.wide; i++) {
      const [x, y] = web(i, j);
      const [tx, ty] = [Math.floor(x / 256), Math.floor(y / 256)];
      const tile = tiles.get(`${tx}/${ty}`);
      let h = NaN;
      if (tile) {
        // A tile has a point more than 256 to each side: the first of the next one.
        const [u, v] = [x - tx * 256, y - ty * 256];
        const [a, b] = [Math.floor(u), Math.floor(v)];
        const [s, t] = [u - a, v - b];
        const o = b * 257 + a;
        h = (tile[o]! * (1 - s) + tile[o + 1]! * s) * (1 - t) + (tile[o + 257]! * (1 - s) + tile[o + 258]! * s) * t;
      }
      if (!(h > 0.05)) {
        const [lon, lat] = degrees(i, j);
        const other = heightIn(far[lat < -23 ? 1 : 0]!, lon, lat);
        // Copernicus sees roofs and treetops: it only has a say where the city's own map says nothing at all.
        if (!tile || other > 25) h = Math.max(0, other);
      }
      out[j * grid.wide + i] = Number.isFinite(h) ? Math.max(0, h) : 0;
    }
  writeFileSync(file, Buffer.from(out.buffer));
  return out;
}

/** The city from straight above: red, green and blue for every square of a grid. */
export async function above(grid: Grid): Promise<Uint8Array> {
  const out = new Uint8Array(grid.wide * grid.high * 3);
  const size = 2048;
  const jobs: (readonly [number, number])[] = [];
  for (let y = 0; y < grid.high; y += size) for (let x = 0; x < grid.wide; x += size) jobs.push([x, y]);
  mkdirSync(join(CACHE, 'above'), { recursive: true });
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let job = jobs.pop(); job; job = jobs.pop()) {
        const [x, y] = job;
        const [w, h] = [Math.min(size, grid.wide - x), Math.min(size, grid.high - y)];
        const [west, north] = [grid.west + x * grid.res, grid.north - y * grid.res];
        const kept = join(CACHE, 'above', `${west}-${north}-${grid.res}-${w}x${h}.jpg`);
        for (let tries = 1; !existsSync(kept); tries++) {
          try {
            const query = new URLSearchParams({ bbox: [west, north - h * grid.res, west + w * grid.res, north].join(','), bboxSR: '31983', imageSR: '31983', size: `${w},${h}`, format: 'jpg', compressionQuality: '92', interpolation: 'RSP_BilinearInterpolation', f: 'image' });
            const answer = await fetch(`${ABOVE}?${query}`, { headers: { 'User-Agent': 'asset-browser/1.0' }, signal: AbortSignal.timeout(120_000) });
            const bytes = new Uint8Array(await answer.arrayBuffer());
            // An error comes as a page that says so, not as a picture.
            if (!answer.ok || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error(`no picture of ${west}, ${north} (${answer.status})`);
            writeFileSync(kept, bytes);
          } catch (error) {
            if (tries >= 4) throw error;
            await new Promise((r) => setTimeout(r, 2000 * tries));
          }
        }
        const { data } = await sharp(kept).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        for (let r = 0; r < h; r++) out.set(data.subarray(r * w * 3, (r + 1) * w * 3), ((y + r) * grid.wide + x) * 3);
      }
    }),
  );
  return out;
}

/** Heights of the land every 30 m out of Copernicus, in degrees: a window for each of its files. */
async function heights(): Promise<HeightWindow[]> {
  const file = join(CACHE, 'copernicus.json');
  const raw = (k: number): string => join(CACHE, `copernicus-${k}.f32`);
  if (existsSync(file))
    return (JSON.parse(readFileSync(file, 'utf8')) as Omit<HeightWindow, 'h'>[]).map((w, k) => {
      const bytes = readFileSync(raw(k));
      return { ...w, h: new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4) };
    });
  mkdirSync(CACHE, { recursive: true });
  const windows: HeightWindow[] = [];
  for (const url of COPERNICUS) {
    const map = await HeightMap.open(onServer(url));
    windows.push(await map.window(-43.24, url.includes('S23') ? -22.89 : -23.09, 0.13));
  }
  windows.forEach((w, k) => writeFileSync(raw(k), Buffer.from(w.h.buffer, w.h.byteOffset, w.h.byteLength)));
  writeFileSync(file, JSON.stringify(windows.map(({ res, west, north, wide, high }) => ({ res, west, north, wide, high }))));
  return windows;
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  const started = Date.now();
  const told = (what: string): void => console.log(`${what} (${((Date.now() - started) / 1000).toFixed(0)} s)`);
  told(`${(await houses()).length} houses`);
  told(`${(await covers()).length} pieces of land cover`);
  told(`${(await streets()).length} streets`);
}
