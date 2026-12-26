/**
 * Starts a new level: copies the working starter level in content/template/ to
 * content/stages/<id>/, with the level's name and colour in it, and writes its rows in
 * ASSET_LICENSES.md. The result plays, reacts and passes every check from the first minute; replace
 * it piece by piece. The whole way from an idea to a finished level: ADDING_LEVELS.md.
 *
 *   node scripts/new-world.ts <id> "<Name>" --theme woods [--color #3a9cff] [--second #ffc27a] [--order 75]
 *
 * <id> is the folder and the manifest's id: small letters, digits and hyphens. --theme is the tab of
 * the level chooser it stands under. --color is the one colour of the level's blocks, --second what
 * stands against it. --order is its place in the list of levels (default: after the last one).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const STAGES = join(ROOT, 'content', 'stages');
const TEMPLATE = join(ROOT, 'content', 'template');

/** The tabs of the level chooser (`WORLD_THEMES` in src/stages/schema.ts, which Node cannot load; a test compares them). */
export const THEMES = ['space', 'heights', 'ice', 'woods', 'open', 'cities', 'deserts', 'shore', 'underwater', 'fire'] as const;

type Rgb = [number, number, number];
export const rgbOf = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
export const hexOf = (c: readonly number[]): string => `#${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
export const mixed = (a: string, b: string, t: number): string => hexOf(rgbOf(a).map((v, i) => v + (rgbOf(b)[i]! - v) * t));

/**
 * The seven pieces in shades of one colour: a little lighter or darker, never another hue, so that
 * the well reads as one material and the pieces are still told apart by their shape.
 */
export function blockShades(color: string): Record<'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L', string> {
  const lighter = (t: number): string => mixed(color, '#ffffff', t);
  const darker = (t: number): string => mixed(color, '#000000', t);
  return { I: lighter(0.035), O: lighter(0.08), T: darker(0.025), S: color, Z: darker(0.055), J: darker(0.012), L: lighter(0.06) };
}

/** The place after the last level of the list; levels far behind it (order 1000, the default) do not count. */
export function nextOrder(orders: readonly number[]): number {
  return Math.max(0, ...orders.filter((o) => o < 900)) + 1;
}

/** The names a file of the template carries, in every spelling. */
export function renamed(text: string, id: string, name: string): string {
  const pascal = id.split('-').map((w) => w[0]!.toUpperCase() + w.slice(1)).join('');
  const camel = pascal[0]!.toLowerCase() + pascal.slice(1);
  return text.replaceAll('new-level', id).replaceAll('newLevel', camel).replaceAll('New Level', name);
}

/** The colours of the manifest that follow from the two that were chosen. */
export function coloured<T extends { palette: Record<string, unknown>; lighting: Record<string, unknown>; blocks: Record<string, unknown>; backdrop: Record<string, unknown> }>(manifest: T, color: string, second: string): T {
  const m = structuredClone(manifest) as T & {
    lighting: { rim: { color: string }; accents: { color: string }[] };
  };
  Object.assign(m.palette, { accent: color, secondary: second, highlight: mixed(color, '#ffffff', 0.88) });
  m.lighting.rim.color = mixed(color, '#ffffff', 0.55);
  m.lighting.accents[0]!.color = color;
  m.lighting.accents[1]!.color = second;
  m.blocks.palette = blockShades(color);
  return m;
}

/** Puts `rows` at the end of the table that follows `heading`. */
export function addRows(doc: string, heading: string, rows: readonly string[]): string {
  const at = doc.indexOf(`\n${heading}`);
  if (at < 0) throw new Error(`ASSET_LICENSES.md has no section "${heading}"`);
  const lines = doc.split('\n');
  let i = doc.slice(0, at + 1).split('\n').length;
  while (i < lines.length && !lines[i]!.startsWith('|')) i++;
  while (i < lines.length && lines[i]!.startsWith('|')) i++;
  const fresh = rows.filter((r) => !doc.includes(r.split('|')[1]!));
  lines.splice(i, 0, ...fresh);
  return lines.join('\n');
}

function files(dir: string, under = ''): string[] {
  return readdirSync(join(dir, under), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(dir, `${under}${e.name}/`) : [`${under}${e.name}`]));
}

function main(): void {
  const [id, name] = process.argv.slice(2);
  const opt = (flag: string, def: string): string => {
    const i = process.argv.indexOf(flag);
    return i >= 0 ? (process.argv[i + 1] ?? def) : def;
  };
  const color = opt('--color', '#3a9cff').toLowerCase();
  const second = opt('--second', '#ffc27a').toLowerCase();
  const theme = opt('--theme', '');
  const hex = /^#[0-9a-f]{6}$/;
  if (!id || !name || name.startsWith('--') || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) || !hex.test(color) || !hex.test(second) || !THEMES.some((t) => t === theme)) {
    console.error(`usage: node scripts/new-world.ts <id: small-letters-and-hyphens> "<Name>" --theme <${THEMES.join('|')}> [--color #3a9cff] [--second #ffc27a] [--order 75]`);
    process.exit(2);
  }
  const target = join(STAGES, id);
  if (existsSync(target)) {
    console.error(`content/stages/${id}/ exists already: choose another id`);
    process.exit(2);
  }
  const orders = readdirSync(STAGES).map((d) => join(STAGES, d, 'stage.json')).filter((f) => existsSync(f)).map((f) => (JSON.parse(readFileSync(f, 'utf8')) as { order?: number }).order ?? 1000);
  const order = Number(opt('--order', String(nextOrder(orders))));

  for (const file of files(TEMPLATE)) {
    let text = renamed(readFileSync(join(TEMPLATE, file), 'utf8'), id, name);
    if (file === 'stage.json') text = `${JSON.stringify({ ...coloured(JSON.parse(text), color, second), order, theme }, null, 2)}\n`;
    mkdirSync(join(target, file, '..'), { recursive: true });
    writeFileSync(join(target, file), text);
  }

  const dir = `content/stages/${id}`;
  const licences = join(ROOT, 'ASSET_LICENSES.md');
  let doc = readFileSync(licences, 'utf8');
  doc = addRows(doc, '## 6. Stage thumbnails', ['thumb', 'backdrop'].map((p) => `| \`${dir}/previews/${p}.jpg\` | Rendered from the game by \`scripts/thumbnails.ts\` | Original work for this project |`));
  doc = addRows(doc, '## 7. Music, sound effects and ambience', [`| \`${dir}/music/main.ts\` | "${name}", authored composition | Original work for this project |`]);
  doc = addRows(doc, '## 8. Other content data and code', [`| \`${dir}/\`: \`stage.json\`, \`living.json\`, \`stage.ts\` with its modules and their tests, \`assets.json\` | ${name} manifest and SDK module |`]);
  writeFileSync(licences, doc);

  console.log(`${dir}/ is a level that works, place ${order} in the list, under "${theme}". Look at it:
  node scripts/view-world.ts ${id} night dawn day
  node scripts/check-world.ts ${id}
Then make it yours, piece by piece: ADDING_LEVELS.md.`);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) main();
