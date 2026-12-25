/**
 * Everything about a Sketchfab model except the download itself (`scripts/fetch-sketchfab.ts`):
 * finding it, reading where it comes from, looking at it, and recording it. None of this needs the
 * API key. The whole way: ADDING_LEVELS.md, section 7.
 *
 *   node scripts/models.ts search "hot air balloon" "balloon basket" [--faces 600000] [--most 30]
 *       downloadable models under CC0, CC BY and CC BY-SA, with what their pages say; known signs of
 *       a copy from a game, a film or a shop are left out
 *   node scripts/models.ts about <uid> ...
 *       one model's own page and what else its author uploaded, with those signs pointed out
 *   node scripts/models.ts look <name | file.glb | file.gltf> [--clip <name or number>] [--frames 6]
 *       [--views side,front,top] [--tile 420x300] [--node <regex>] [--out <file.jpg>]
 *       a sheet of pictures (one row a view, one column a moment of the clip), the real size, the
 *       clips and the names inside; <name> is a download in assets/external/sketchfab/
 *   node scripts/models.ts record <level> <name>[,<name> …] --purpose "the balloons" [--file <glb name>]
 *       [--changed "what was done to it"] [--used "where and how"] [--note "for the credits"]
 *       writes the row in ASSET_LICENSES.md, the entry in the level's assets.json and the credit in
 *       the game's Credits screen (CC BY asks for it) from the download's source.json
 *
 * The requests name no person and no project.
 */
import { chromium } from '@playwright/test';
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, dirname, extname, join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const DOWNLOADS = join(ROOT, 'assets/external/sketchfab');
const API = 'https://api.sketchfab.com/v3';

// ---------------------------------------------------------------- finding and reading

/** Words that point to a copy: games, films and shops, and what their fans call a copy. */
const COPIED =
  /\b(mmorpg|ripped|rip(?:ped)? (?:from|by)|extracted|ported?|from the game|game ?rip|gta|skyrim|genshin|honkai|fortnite|roblox|minecraft|bedrock|blockbench|pubg|warcraft|wow|dota|valve|cs ?go|counter.?strike|half.?life|garry|gmod|ark survival|the isle|path of titans|jurassic|jw[de]2?|world evolution|prehistoric kingdom|zoo tycoon|carnivores|primal carnage|dino crisis|disney|marvel|pokemon|nintendo|zelda|mario|sonic|elden|dark souls|witcher|assassin|red dead|rdr2|far cry|call of duty|battlefield|warzone|sims|walking with|nhk|lego|turbosquid|cgtrader|unreal marketplace|unity asset|asset store|daz)\b/i;
/** Styles that do not fit the game's levels. */
const OTHER_STYLE = /voxel|low.?poly|stylized|cartoon|toy|figurine|miniature|3d.?print/i;
export const signsOfCopy = (text: string): string[] => [...new Set([...text.matchAll(new RegExp(COPIED, 'gi'))].map((m) => m[0].toLowerCase()))];
/** Free to use here: CC0, CC BY and CC BY-SA. Not NonCommercial, not NoDerivatives. */
export const usable = (licence: string): boolean => /CC0|CC Attribution/.test(licence) && !/NonCommercial|NoDeriv/i.test(licence);

interface Listed {
  uid: string;
  name: string;
  description: string | null;
  viewerUrl: string;
  publishedAt: string;
  faceCount: number;
  animationCount: number;
  likeCount: number;
  tags: { name: string }[];
  license: { label: string } | null;
  user: { username: string; displayName: string };
}
const plain = (s: string | null): string => (s ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const words = (m: Listed): string => `${m.name} ${plain(m.description)} ${m.tags.map((t) => t.name).join(' ')}`;
const line = (m: Listed): string =>
  `${m.uid} | ${m.name.slice(0, 64)} | ${m.user.username} | ${(m.license?.label ?? '?').replace('CC Attribution', 'BY')} | ${m.faceCount.toLocaleString('en-US')} faces, ${m.animationCount} clips | ${m.publishedAt.slice(0, 7)}`;

async function ask<T>(path: string, query: Record<string, string | number> = {}): Promise<T> {
  const url = path.startsWith('https:') ? path : `${API}/${path}?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)])).toString()}`;
  if (!url.startsWith(`${API}/`)) throw new Error(`not a Sketchfab address: ${url}`);
  const res = await fetch(url, { headers: { 'User-Agent': 'asset-browser/1.0' }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Sketchfab answered ${res.status} ${res.statusText}`);
  return (await res.json()) as T;
}

async function search(queries: readonly string[], faces: number, most: number): Promise<void> {
  const found = new Map<string, Listed>();
  let copies = 0;
  for (const q of queries) {
    for (const sort of [{}, { sort_by: '-likeCount' }, { sort_by: '-publishedAt' }] as Record<string, string>[]) {
      const { results } = await ask<{ results: Listed[] }>('search', { type: 'models', q, downloadable: 'true', max_face_count: faces, count: 24, ...sort });
      for (const m of results) {
        const text = words(m);
        // "noai" is its author's wish that no machine works with it.
        if (!usable(m.license?.label ?? '') || m.tags.some((t) => t.name === 'noai') || m.faceCount < 2000 || OTHER_STYLE.test(text)) continue;
        if (signsOfCopy(text).length > 0) copies += found.has(m.uid) ? 0 : 1;
        else found.set(m.uid, m);
      }
    }
  }
  for (const m of [...found.values()].sort((a, b) => b.likeCount - a.likeCount).slice(0, most)) console.log(`${line(m)}\n      ${plain(m.description).slice(0, 320) || '(the page says nothing)'}`);
  console.log(`\n${found.size} models; ${copies} hits left out as copies. Read a page before you download it: node scripts/models.ts about <uid>`);
}

async function about(uids: readonly string[]): Promise<void> {
  for (const uid of uids) {
    const m = await ask<Listed>(`models/${uid}`);
    console.log(`${line(m)}\n  ${m.viewerUrl}\n  ${plain(m.description).slice(0, 1200) || '(the page says nothing)'}\n  tags: ${m.tags.map((t) => t.name).join(', ') || 'none'}`);
    if (!usable(m.license?.label ?? '')) console.log('  !! this licence cannot be used here');
    if (m.tags.some((t) => t.name === 'noai')) console.log('  !! tagged noai: leave it alone');
    const own = signsOfCopy(words(m));
    if (own.length > 0) console.log(`  !! signs of a copy on its own page: ${own.join(', ')}`);
    const others: Listed[] = [];
    let next: string | null = null;
    for (let page = 0; page < 4; page++) {
      const got: { results: Listed[]; next: string | null } = next ? await ask(next) : await ask('models', { user: m.user.username, count: 24, sort_by: '-publishedAt' });
      others.push(...got.results);
      next = got.next;
      if (!next) break;
    }
    console.log(`  ${m.user.username} has ${others.length}${next ? ' or more' : ''} uploads: ${others.slice(0, 24).map((o) => o.name.slice(0, 32)).join(' · ')}`);
    for (const o of others) {
      const signs = signsOfCopy(words(o));
      if (signs.length > 0) console.log(`  !  "${o.name.slice(0, 60)}": ${signs.slice(0, 4).join(', ')}`);
    }
    console.log('');
  }
}

// ---------------------------------------------------------------- looking

const TYPES: Readonly<Record<string, string>> = { '.js': 'text/javascript', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.wasm': 'application/wasm' };

/** Runs in the page: draws the model from every side at every moment and measures it as it stands, its skeleton posed. */
const PAGE = `<!doctype html><body><canvas id=c></canvas><script type=importmap>{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><script type=module>
import * as T from 'three'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'; import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
window.run = async (q) => {
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/model/' + q.file);
  const scene = new T.Scene(); scene.background = new T.Color(0x8a93a0); scene.add(new T.HemisphereLight(0xffffff, 0x666655, 2.4)); const sun = new T.DirectionalLight(0xffffff, 2.2); sun.position.set(3, 6, 4); scene.add(sun, g.scene);
  const names = { nodes: [], meshes: [], materials: new Set(), pictures: new Set() };
  g.scene.traverse((x) => { if (x.name) (x.isMesh ? names.meshes : names.nodes).push(x.name); for (const m of x.isMesh ? [x.material].flat() : []) { names.materials.add(m.name || '(no name)'); for (const v of Object.values(m)) if (v && v.isTexture) names.pictures.add((v.name || 'picture') + ' ' + (v.image?.width ?? '?') + 'x' + (v.image?.height ?? '?')); } });
  let triangles = 0; g.scene.traverse((x) => { if (x.isMesh) triangles += (x.geometry.index ?? x.geometry.attributes.position).count / 3; });
  if (q.node) { const re = new RegExp(q.node); const keep = new Set(); g.scene.traverse((x) => { if (re.test(x.name)) x.traverse((y) => keep.add(y)); }); g.scene.traverse((x) => { if (x.isMesh && !keep.has(x)) x.visible = false; }); }
  const clip = g.animations.length ? (g.animations.find((c) => c.name === q.clip) ?? g.animations[+q.clip || 0]) : null; const mixer = new T.AnimationMixer(g.scene); if (clip) mixer.clipAction(clip).play();
  const cols = clip ? q.frames : 1; const at = (i) => { if (clip) mixer.setTime((i / cols) * clip.duration); g.scene.updateMatrixWorld(true); };
  const box = () => { const b = new T.Box3(); const v = new T.Vector3(); g.scene.traverseVisible((m) => { if (!m.isMesh) return; const n = m.geometry.attributes.position.count; const step = Math.max(1, Math.floor(n / 6000)); for (let i = 0; i < n; i += step) { m.getVertexPosition(i, v); b.expandByPoint(v.applyMatrix4(m.matrixWorld)); } }); return b; };
  const all = new T.Box3(); let first = null; for (let i = 0; i < cols; i++) { at(i); const b = box(); first ??= b.clone(); all.union(b); }
  const [w, h] = q.tile; const r = new T.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, preserveDrawingBuffer: true }); r.setSize(w * cols, h * q.views.length); r.setScissorTest(true);
  const c = all.getCenter(new T.Vector3()); const s = all.getSize(new T.Vector3()); const reach = s.length(); const grid = new T.GridHelper(Math.ceil(reach) * 2, 20, 0x334455, 0x556677); grid.position.set(c.x, all.min.y, c.z); scene.add(grid);
  q.views.forEach((view, row) => { const across = view === 'side' ? s.z : s.x; const up = view === 'top' ? s.z : s.y; const half = Math.max(up / 2, (across / 2) * (h / w)) * 1.08; const cam = new T.OrthographicCamera((-half * w) / h, (half * w) / h, half, -half, 0.001, reach * 6);
    const d = { side: [1, 0.06, 0], front: [0, 0.06, 1], back: [0, 0.06, -1], top: [0, 1, 0.0001] }[view] ?? [1, 0.5, 1]; cam.position.set(c.x + d[0] * reach * 2, c.y + d[1] * reach * 2, c.z + d[2] * reach * 2); cam.lookAt(c);
    for (let i = 0; i < cols; i++) { at(i); const y = (q.views.length - 1 - row) * h; r.setViewport(i * w, y, w, h); r.setScissor(i * w, y, w, h); r.render(scene, cam); } });
  const f = (v) => v.toArray().map((x) => +x.toFixed(3)).join(' x '); const list = (a, n) => [...a].slice(0, n).join(', ') + (a.length > n || a.size > n ? ' ...' : '');
  return { triangles, size: f(first.getSize(new T.Vector3())) + ' (x, y, z)', 'lowest point': +first.min.y.toFixed(3), clips: g.animations.map((x) => x.name + ' ' + x.duration.toFixed(2) + ' s').join(', ') || 'none', meshes: list(names.meshes, 30), nodes: list(names.nodes, 40), materials: list(names.materials, 24), textures: list(names.pictures, 16) };
}; window.ready = true;</script>`;

interface Asked {
  file: string;
  clip: string;
  frames: number;
  views: string[];
  tile: number[];
  node: string;
}

async function look(what: string, opt: (flag: string, def: string) => string): Promise<void> {
  const file = /\.(glb|gltf)$/.test(what) ? resolve(what) : join(DOWNLOADS, what, 'gltf/scene.gltf');
  if (!existsSync(file)) throw new Error(`no model at ${file}`);
  const folder = dirname(file);
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    if (path === '/') return void res.setHeader('content-type', 'text/html').end(PAGE);
    const from = path.startsWith('/model/') ? join(folder, path.slice(7)) : path.startsWith('/node_modules/three/') ? join(ROOT, path) : '';
    const allowed = from && (from.startsWith(folder) || from.startsWith(join(ROOT, 'node_modules')));
    if (!allowed || !existsSync(from) || !statSync(from).isFile()) return void res.writeHead(404).end();
    res.setHeader('content-type', TYPES[extname(from).toLowerCase()] ?? 'application/octet-stream');
    createReadStream(from).pipe(res);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.log(`  the page: ${e.message.slice(0, 200)}`));
    await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`);
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready);
    const asked: Asked = { file: basename(file), clip: opt('--clip', '0'), frames: Number(opt('--frames', '6')), views: opt('--views', 'side,front,top').split(','), tile: opt('--tile', '420x300').split('x').map(Number), node: opt('--node', '') };
    const facts = await page.evaluate((q) => (window as unknown as { run(q: Asked): Promise<Record<string, string | number>> }).run(q), asked);
    console.log(what);
    for (const [k, v] of Object.entries(facts)) console.log(`  ${k}: ${v}`);
    const picture = await page.evaluate(() => (document.getElementById('c') as HTMLCanvasElement).toDataURL('image/jpeg', 0.88));
    const out = resolve(opt('--out', join(ROOT, 'test-results/models', `${/\.(glb|gltf)$/.test(what) ? basename(what, extname(what)) : what}.jpg`)));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, Buffer.from(picture.split(',')[1]!, 'base64'));
    console.log(`  sheet: ${out}`);
  } finally {
    await browser.close();
    server.close();
  }
}

// ---------------------------------------------------------------- recording

export interface Source {
  name: string;
  page: string;
  author: { name: string };
  licence: string;
  faces: number;
}
const LICENCES: Readonly<Record<string, string>> = { 'CC Attribution': 'CC BY 4.0', 'CC Attribution-ShareAlike': 'CC BY-SA 4.0', 'CC0 Public Domain': 'CC0' };
export const licenceOf = (s: Source): string => {
  const known = LICENCES[s.licence];
  if (!known) throw new Error(`"${s.name}" is licensed ${s.licence}: it cannot be used`);
  return known;
};

/** The licence of something made out of several models: the one that asks the most. */
const strictest = (all: readonly Source[]): string => ['CC BY-SA 4.0', 'CC BY 4.0', 'CC0'].find((l) => all.some((s) => licenceOf(s) === l))!;
const authors = (all: readonly Source[]): string => [...new Set(all.filter((s) => licenceOf(s) !== 'CC0').map((s) => s.author.name))].join(', ');

/** The row of ASSET_LICENSES.md, for a file made out of one model or of several. */
export function licenceRow(path: string, from: Source | readonly Source[], triangles: number, changed: string, used: string): string {
  const all = Array.isArray(from) ? (from as readonly Source[]) : [from as Source];
  const licence = strictest(all);
  const n = (v: number): string => v.toLocaleString('en-US');
  const faces = all.reduce((sum, s) => sum + s.faces, 0);
  const cut = all.length > 1 ? `parts of them, ${n(triangles)} triangles` : triangles < faces * 0.97 ? `simplified from ${n(faces)} to ${n(triangles)} triangles` : 'packed and optimised';
  const named = all.map((s) => `"${s.name}" by ${s.author.name} (${s.page})`).join(', ');
  return `| \`${path}\` | Sketchfab ${named}; ${[cut, changed, used].filter(Boolean).join('; ')} | ${licence}${licence === 'CC0' ? '' : ` (attribution: ${authors(all)})`} |`;
}

/** Puts a row into the table that follows `heading`, in place of an older one for the same file. */
export function putRow(doc: string, heading: string, row: string): string {
  const lines = doc.split('\n');
  const at = lines.indexOf(heading);
  if (at < 0) throw new Error(`ASSET_LICENSES.md has no section "${heading}"`);
  const key = row.slice(0, row.indexOf('|', 2) + 1);
  const old = lines.findIndex((l) => l.startsWith(key));
  if (old >= 0) lines[old] = row;
  else {
    let i = at;
    while (!lines[i]!.startsWith('|---')) i++;
    while (lines[i]!.startsWith('|')) i++;
    lines.splice(i, 0, row);
  }
  return lines.join('\n');
}

const html = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&rsquo;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[{}]/g, '').replace(/–/g, '&ndash;').replace(/—/g, '&mdash;');
/** The paragraph of the Credits screen for one level: every model with its author, address and licence. */
export function creditOf(level: string, models: readonly Source[], note: string): string {
  const parts = models.map((m) => `&ldquo;${html(m.name)}&rdquo; by ${html(m.author.name)} (${html(m.page.replace('https://', ''))}), ${licenceOf(m)}`);
  return `        <p>${html(level)}: Sketchfab ${models.length > 1 ? 'models' : 'model'} ${parts.join('; ')}${note ? `; ${html(note)}` : ''}.</p>`;
}
/** Puts a level's paragraph before the last ones of the Credits screen, in place of its older one. */
export function putCredit(tsx: string, paragraph: string): string {
  const start = paragraph.slice(0, paragraph.indexOf(':') + 1);
  const lines = tsx.split('\n').filter((l) => !l.startsWith(start));
  const at = lines.findIndex((l) => l.startsWith('        <p>Built with three.js'));
  if (at < 0) throw new Error('the Credits screen has changed: put the paragraph in by hand');
  lines.splice(at, 0, paragraph);
  return lines.join('\n');
}

const paragraphOf = (tsx: string, level: string): string => tsx.split('\n').find((l) => l.startsWith(`        <p>${html(level)}: `)) ?? '';
/** A level's paragraph with more models in it. What it says already stays as it is: the older ones were written by hand. */
export function moreCredit(tsx: string, level: string, models: readonly Source[], note: string): string {
  const old = paragraphOf(tsx, level);
  if (!old) return creditOf(level, models, note);
  const added = models.filter((m) => !old.includes(m.page.replace('https://', '')));
  if (added.length === 0) return old;
  const more = creditOf(level, added, note);
  return `${old.slice(0, old.lastIndexOf('.</p>'))}; ${more.slice(more.indexOf('&ldquo;'))}`;
}
/** The models a level's paragraph names now and would no longer: whoever made something that is used must not lose their name. */
export function lostCredits(tsx: string, level: string, paragraph: string): string[] {
  return [...paragraphOf(tsx, level).matchAll(/&ldquo;.*?&rdquo;/g)].map((m) => m[0]).filter((name) => !paragraph.includes(name));
}

const sourceOf = (name: string): Source => JSON.parse(readFileSync(join(DOWNLOADS, name, 'source.json'), 'utf8')) as Source;
/** Triangles in a GLB, read from its header. */
function trianglesOf(path: string): number {
  const glb = readFileSync(path);
  const doc = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')) as { meshes?: { primitives: { indices?: number; attributes: Record<string, number> }[] }[]; accessors?: { count: number }[] };
  return (doc.meshes ?? []).flatMap((m) => m.primitives).reduce((sum, p) => sum + (doc.accessors?.[p.indices ?? p.attributes.POSITION!]?.count ?? 0) / 3, 0);
}

function record(level: string, name: string, opt: (flag: string, def: string) => string): void {
  const folder = join(ROOT, 'content/stages', level);
  const listed = join(folder, 'assets.json');
  const title = (JSON.parse(readFileSync(join(folder, 'stage.json'), 'utf8')) as { name: string }).name;
  const sources = name.split(',').map(sourceOf);
  const file = opt('--file', name.split(',')[0]!);
  const path = `content/shared/creatures/${file}.glb`;
  const purpose = opt('--purpose', '');
  if (!purpose) throw new Error('say what it is in the level: --purpose "the balloons"');

  const row = licenceRow(path, sources, Math.round(trianglesOf(join(ROOT, path))), opt('--changed', ''), opt('--used', `used in ${title}, ${purpose}`));
  const licences = join(ROOT, 'ASSET_LICENSES.md');
  const screens = join(ROOT, 'src/ui/menus/screens.tsx');
  const tsx = readFileSync(screens, 'utf8');
  // Everything is worked out first and written at the end: a refusal leaves no half of it behind.
  const write: [string, string][] = [[licences, putRow(readFileSync(licences, 'utf8'), '### Sketchfab models of the newer levels', row)]];

  // The older worlds have no list of their own: theirs are in ASSET_LICENSES.md alone, and their credits grow by hand.
  const pages = sources.map((s) => s.page);
  const hasList = existsSync(listed);
  let credit = hasList ? '' : moreCredit(tsx, title, sources, opt('--note', ''));
  if (hasList) {
    const assets = JSON.parse(readFileSync(listed, 'utf8')) as { files: { path: string; license: string; author: string; source: string; purpose: string }[] };
    const entry = { path: `../../shared/creatures/${file}.glb`, license: strictest(sources), author: [...new Set(sources.map((s) => s.author.name))].join(', '), source: pages.join(', '), purpose };
    const old = assets.files.findIndex((f) => f.path === entry.path);
    if (old >= 0) assets.files[old] = entry;
    else assets.files.push(entry);
    write.push([listed, `${JSON.stringify(assets, null, 2)}\n`]);
    pages.splice(0, pages.length, ...assets.files.flatMap((f) => f.source.split(', ')));
    // Every Sketchfab model of the level, by the pages of the downloads.
    const known = new Map(readdirSync(DOWNLOADS).filter((d) => existsSync(join(DOWNLOADS, d, 'source.json'))).map((d) => [sourceOf(d).page, sourceOf(d)]));
    const strangers = pages.filter((page) => page.includes('sketchfab.com') && !known.has(page));
    if (strangers.length > 0) throw new Error(`no download in assets/external/sketchfab has these pages, so their authors are not known: ${strangers.join(', ')}`);
    credit = creditOf(title, [...new Set(pages)].flatMap((page) => known.get(page) ?? []), opt('--note', ''));
    const lost = lostCredits(tsx, title, credit);
    if (lost.length > 0) throw new Error(`the credits of ${title} would lose ${lost.join(', ')}: list them in content/stages/${level}/assets.json, or take them out of src/ui/menus/screens.tsx if the level no longer uses them`);
  }
  write.push([screens, putCredit(tsx, credit)]);
  for (const [path, text] of write) writeFileSync(path, text);
  console.log(`${row}\n\n${credit.trim()}\n\nwritten: ASSET_LICENSES.md, ${hasList ? `content/stages/${level}/assets.json, ` : ''}src/ui/menus/screens.tsx`);
}

// ----------------------------------------------------------------

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  const opt = (flag: string, def: string): string => {
    const i = rest.indexOf(flag);
    return i >= 0 ? (rest[i + 1] ?? def) : def;
  };
  const named = rest.filter((a, i) => !a.startsWith('--') && !(rest[i - 1] ?? '').startsWith('--'));
  if (command === 'search' && named.length > 0) await search(named, Number(opt('--faces', '600000')), Number(opt('--most', '30')));
  else if (command === 'about' && named.length > 0) await about(named);
  else if (command === 'look' && named.length === 1) await look(named[0]!, opt);
  else if (command === 'record' && named.length === 2) record(named[0]!, named[1]!, opt);
  else {
    console.error('usage: node scripts/models.ts search "<words>" … | about <uid> … | look <name or file> | record <level> <name> --purpose "…"');
    process.exit(2);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) await main();
