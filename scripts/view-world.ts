/**
 * A quick look at one world: the real renderer and board in one light page, without the menus, the
 * audio, a build or a dev server (about ten seconds; `inspect-world.ts` is the thorough tool).
 *
 *   node scripts/view-world.ts <world> [shots...] [--out <dir>] [--size 1280x540] [--webgl2]
 *                              [--detail low|medium|high|ultra] [--reduced] [--dots] [--settle 8]
 *
 * Shots (default: night day): `menu` the world alone in full light; `night` a run's first seconds
 * with a stack; `dawn` a third of the way; `day` near its end; `hours` one sheet of several moments
 * of a run (`--hours 0,0.2,0.4,0.6,0.8,1`, with `--columns 2`); `lock`, `clear`, `quad` a strip of
 * twelve frames of the world answering a landing, a double and a QUAD (`--lines 1` for another number,
 * `--under 3` with rows below them that stay; `--at x,y,z --target x,y,z` from a camera of its own, as
 * for `close`); `through` a piece over a gap under
 * blocks, for a player whose drops go through them, and a strip of its drop; `drift` a strip of twelve
 * frames half a second apart (how things move); `drop` the world in the music's drop; `close` a
 * strip of twelve frames from a camera that travels beside one creature (judge a gait there):
 *   close --layer zebras [--child 0] [--offset 8,2,0] [--look 0,1.5,0] [--fov 35] [--step 0.12]
 *   (right, up and ahead of the creature, in world units; from the middle of its body instead of
 *   its feet with --centre), or --at x,y,z --target x,y,z;
 *   --progress 0..1 sets the time of day (default 0.95), --board draws the board as well;
 *   --call <layer>.<action> [--params '{"clip":"LookUp"}'] calls something in before the first frame.
 * `call` is a strip in the game's own camera from the moment something is called in, a second apart:
 *   call --call hunter.pass [--progress 0.6]. `--wait 6.5` starts it so many seconds later, for what
 *   comes long after the call: the blast of a bomb.
 * Animals and things are solid 3D models, as the player sees them; `--dots` draws them in dots (the
 * setting "Animals and objects").
 * Strips take --frames <n> (12), --columns <n> (3) and --step <seconds>: fewer, larger pictures
 * with `--size 1920x810 --frames 6 --columns 2`. `--full` keeps every frame in its own size: one moment
 * of a QUAD as the player sees it is `quad --frames 1 --step 2.2 --columns 1 --full`.
 * `--smooth` draws every sixtieth of a second between two of them, as the game does: for whatever is worked
 * out from one drawn frame to the next, such as waves, which otherwise run too slowly in a strip.
 * `--stack <rows>` sets how high the blocks lie: 17 shows what a world does when it gets tight.
 *
 * A game mode is looked at with `--mode <id>` (`--variant <id>`, `--seed 5`, `--pace 0.6` seconds a
 * piece), played by the bot: `play` is a picture after `--seconds 20` of the game, `film` a strip from
 * there on, and `event --event explosion` a strip from the moment something happens (`--id cross`
 * narrows it down, `--press ability1` presses a key first). A still world is enough for most of it:
 *   ember-core event --mode bomb --event explosion --frames 12 --step 0.04
 * With `--mode hexagons` or `--mode triangles` every other shot is taken in a well with such blocks.
 *
 * `blocks --blocks kintsugi,knit` photographs block designs, each in a picture of a few settled
 * blocks and one that has just landed, side by side; `--blocks <id>` alone puts a design into any
 * other shot. With `--bare` there is nothing else in the picture.
 *
 * `--bare` draws the board alone, with the same chance in every run, and keeps the frames of a strip
 * without loss beside it: the way to compare two versions of the code pixel by pixel.
 *
 * It bundles src/devtools/worldViewer.ts with that one world's files, serves the repository's
 * content folder on a free port of this machine only, and closes everything when it is done.
 * Every error and warning the page prints is listed: a world is not finished while there are any.
 */
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';
import type { Plugin } from 'rolldown';
import type { Viewer, ViewerState } from '../src/devtools/viewerApi.ts';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1').replace(/\/$/, '');
const argv = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  // The last one counts, so that a script can put its own after the usual ones.
  const i = argv.lastIndexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = argv[i + 1];
  return v === undefined || v.startsWith('--') ? '' : v;
};
const VALUED = new Set(['--out', '--size', '--detail', '--settle', '--layer', '--child', '--offset', '--look', '--fov', '--step', '--at', '--target', '--progress', '--frames', '--columns', '--call', '--params', '--hours', '--stack', '--mode', '--variant', '--seed', '--pace', '--seconds', '--event', '--id', '--press', '--name', '--blocks', '--lines', '--under', '--wait']);
const triple = (name: string, fallback?: [number, number, number]): [number, number, number] | undefined => {
  const v = flag(name)?.split(',').map(Number);
  return v?.length === 3 && v.every(Number.isFinite) ? (v as [number, number, number]) : fallback;
};
const words = argv.filter((a, i) => !a.startsWith('--') && !VALUED.has(argv[i - 1] ?? ''));
const world = words[0];
if (!world || !existsSync(`${ROOT}/content/stages/${world}/stage.json`)) {
  console.error(world ? `no world "${world}"` : 'usage: node scripts/view-world.ts <world> [menu night dawn day hours lock clear quad drift drop close call]');
  process.exit(2);
}
const shots = words.length > 1 ? words.slice(1) : ['night', 'day'];
const out = flag('out') ?? `${ROOT}/test-results/views`;
const [width, height] = (flag('size') ?? '1280x540').split('x').map(Number) as [number, number];
const settle = Number(flag('settle') ?? 8);
mkdirSync(out, { recursive: true });

const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
const paths = (dir: string, re: RegExp): string[] => (existsSync(`${ROOT}${dir}`) ? walk(`${ROOT}${dir}`).map((f) => f.slice(ROOT.length)).filter((f) => re.test(f)) : []);
const ASSETS = /\.(glb|gltf|png|jpe?g|webp|avif|ogg|mp3|wav|flac|m4a|opus)$/;

/** Stands in for Vite's `import.meta.glob`, with this one world's files. */
const oneWorld: Plugin = {
  name: 'one-world',
  resolveId: (id) => (id === '@game/sdk' ? `${ROOT}/src/sdk/index.ts` : null),
  transform(code, id) {
    if (!/[\\/]src[\\/](stages[\\/]registry|rendering[\\/]board[\\/]blockLibrary)\.ts$/.test(id)) return null;
    const imports: string[] = [];
    const json = (files: string[]): string => `{ ${files.map((f) => {
      imports.push(`import __j${imports.length} from ${JSON.stringify(ROOT + f)};`);
      return `${JSON.stringify(f)}: __j${imports.length - 1}`;
    }).join(', ')} }`;
    const dir = `/content/stages/${world}`;
    const table = (pattern: string): string => {
      if (pattern.includes("'/content/stages/*/stage.json'")) return json([`${dir}/stage.json`]);
      if (pattern.includes('living.json')) return json(existsSync(`${ROOT}${dir}/living.json`) ? [`${dir}/living.json`] : []);
      if (pattern.includes('/content/shared/reactivity/')) return json(paths('/content/shared/reactivity', /\.json$/));
      if (pattern.includes('.rig.json')) return json([...paths('/content/shared', /\.rig\.json$/), ...paths(dir, /\.rig\.json$/)]);
      if (pattern.includes('/content/**/stage.ts')) return existsSync(`${ROOT}${dir}/stage.ts`) ? `{ ${JSON.stringify(`${dir}/stage.ts`)}: () => import(${JSON.stringify(`${ROOT}${dir}/stage.ts`)}) }` : '{}';
      if (pattern.includes('/music/*.ts')) return `{ ${paths(`${dir}/music`, /\.ts$/).map((f) => `${JSON.stringify(f)}: () => Promise.resolve({ default: null })`).join(', ')} }`;
      if (pattern.includes('{glb,gltf')) return JSON.stringify(Object.fromEntries(paths('/content', ASSETS).map((f) => [f, f])));
      if (pattern.includes('/content/shared/blocks/')) return JSON.stringify(Object.fromEntries(paths('/content/shared/blocks', /\.glb$/).map((f) => [f, f])));
      return '{}';
    };
    const next = code.replace(/import\.meta\.glob\(((?:[^()]|\([^()]*\))*)\)/g, (_all, args: string) => `(${table(args)})`);
    return { code: `${imports.join('\n')}\n${next}`, map: null };
  },
};

// Bundling takes most of a gigabyte, which Node gives back only when it ends: a child process does it,
// and is gone before the browser opens. The machine is shared.
if (flag('bundle') !== undefined) {
  const { rolldown } = await import('rolldown');
  const bundle = await rolldown({ input: `${ROOT}/src/devtools/worldViewer.ts`, platform: 'browser', plugins: [oneWorld], logLevel: 'silent', transform: { define: { __GAME_HOOKS__: 'true', 'import.meta.env.DEV': 'true', 'import.meta.env.PROD': 'false', 'import.meta.env.MODE': '"view"' } } });
  const { output } = await bundle.generate({ format: 'esm', codeSplitting: false });
  await new Promise<void>((done) => void process.stdout.write(output[0].code, () => done()));
  process.exit(0);
}
const bundled = spawnSync(process.execPath, [import.meta.filename, world, '--bundle'], { maxBuffer: 2 ** 27, stdio: ['ignore', 'pipe', 'inherit'] });
if (bundled.status !== 0) process.exit(1);
const script = bundled.stdout;
const TYPES: Record<string, string> = { '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json' };
const server = createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/');
  if (path === '/favicon.ico') return void res.writeHead(204).end();
  if (path === '/main.js') return void res.setHeader('content-type', 'text/javascript').end(script);
  if (path === '/') return void res.setHeader('content-type', 'text/html').end('<!doctype html><style>html,body{margin:0;background:#000}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas><script type="module" src="/main.js"></script>');
  // Only the content folder, never a path that climbs out of it.
  const file = join(ROOT, path);
  if (path.startsWith('/content/') && !path.includes('..') && existsSync(file) && statSync(file).isFile()) return void res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream').end(readFileSync(file));
  res.statusCode = 404;
  res.end();
});
await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
const { port } = server.address() as { port: number };

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const problems = new Map<string, number>();
/** Chrome's own remark on Windows; it says nothing about the world. */
const IGNORED = /powerPreference option is currently ignored/;
const note = (text: string): void => void (IGNORED.test(text) || problems.set(text.slice(0, 1800), (problems.get(text.slice(0, 1800)) ?? 0) + 1));
type Win = { viewer: Viewer };
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && note(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => note(`page error: ${e.message}\n${(e.stack ?? '').split('\n').slice(0, 4).join('\n')}`));
  page.on('requestfailed', (r) => note(`request failed: ${r.url()}`));
  const bare = flag('bare') !== undefined;
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForFunction(() => !!(window as unknown as Win).viewer, null, { timeout: 20_000 });
  const opened = await page.evaluate(([id, o]) => (window as unknown as Win).viewer.open(id, o), [world, { webgl2: flag('webgl2') !== undefined, detail: (flag('detail') || undefined) as never, reducedMotion: flag('reduced') !== undefined, dots: flag('dots') !== undefined, bare }] as const);
  console.log(`${world}: ${opened.layers} layers on ${opened.backend}, built in ${opened.buildMs} ms${opened.warnings.length ? `\n  ${opened.warnings.join('\n  ')}` : ''}`);
  const set = (s: ViewerState): Promise<void> => page.evaluate((v) => (window as unknown as Win).viewer.set(v), s);
  const smooth = flag('smooth') !== undefined;
  const advance = (seconds: number, hz = 30, every = false): Promise<void> => page.evaluate(([s, h, e]) => (window as unknown as Win).viewer.advance(s, h, e), [seconds, hz, every] as const);
  const save = async (name: string): Promise<void> => {
    const file = `${out}/${world}-${name}.png`;
    await page.screenshot({ path: file });
    console.log(`  ${file}`);
  };
  /** Twelve frames in one picture (or `--frames`), left to right, top to bottom, each half size (or whole: `--full`). */
  const count = Number(flag('frames') || 12);
  const columns = Number(flag('columns') || 3);
  const strip = async (name: string, step: number, hz: number): Promise<void> => {
    const frames: string[] = [];
    for (let i = 0; i < count; i++) {
      await advance(step, smooth ? 60 : hz, smooth);
      frames.push(await picture());
      if (bare) await page.screenshot({ path: `${out}/${world}-${name}-${String(i).padStart(2, '0')}.png` });
    }
    await together(name, frames);
  };
  const picture = async (): Promise<string> => (await page.screenshot({ type: 'jpeg', quality: 88 })).toString('base64');
  const share = flag('full') === undefined ? 2 : 1;
  const together = async (name: string, frames: readonly string[]): Promise<void> => {
    const sheet = await browser.newPage({ viewport: { width: Math.round(width / share) * columns, height: Math.round(height / share) * Math.ceil(frames.length / columns) } });
    await sheet.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(${columns},1fr);background:#000}img{width:100%;display:block}</style>${frames.map((f) => `<img src="data:image/jpeg;base64,${f}">`).join('')}`);
    await sheet.waitForTimeout(150);
    const file = `${out}/${world}-${name}.jpg`;
    writeFileSync(file, await sheet.screenshot({ type: 'jpeg', quality: 86 }));
    await sheet.close();
    console.log(`  ${file}`);
  };
  /** How many rows of blocks lie on the board: what a shot has, or `--stack`. */
  const rows = (usual: number): number => Number(flag('stack') || usual);
  const callIn = async (): Promise<void> => {
    const [layer, action] = (flag('call') ?? '').split('.');
    if (!layer || !action) return;
    await page.evaluate(([l, a, p]) => (window as unknown as Win).viewer.call(l, a, p), [layer, action, JSON.parse(flag('params') || '{}') as Record<string, unknown>] as const);
  };
  const plain: Record<string, ViewerState> = {
    menu: { progress: null, board: false, stack: 0 },
    night: { progress: 0, board: true, stack: rows(7), section: 'verse' },
    dawn: { progress: 0.33, board: true, stack: rows(7), section: 'verse' },
    day: { progress: 0.95, board: true, stack: rows(7), section: 'verse' },
    drop: { progress: 0.6, board: true, stack: rows(7), section: 'drop' },
  };
  /** The mode under review, played by the bot; how far the run is sets the light (`--progress`). */
  const startMode = async (): Promise<string> => {
    const mode = flag('mode') || 'marathon';
    await page.evaluate((o) => (window as unknown as Win).viewer.mode(o.mode, o.variant, o.seed, o.pace, o.progress), { mode, variant: flag('variant') || undefined, seed: Number(flag('seed') || 5), pace: Number(flag('pace') ?? 0.6), progress: Number(flag('progress') || 0.5) });
    await advance(0.5, 30);
    return flag('name') || mode;
  };
  const designs = (flag('blocks') ?? '').split(',').filter(Boolean);
  const wear = (design: string): Promise<void> => page.evaluate((d) => (window as unknown as Win).viewer.blocks(d), design);
  if (designs[0]) await wear(designs[0]);
  for (const shot of shots) {
    const played = shot === 'play' || shot === 'film' || shot === 'event';
    if (flag('mode') && !played) await page.evaluate((m) => (window as unknown as Win).viewer.well(m), flag('mode') as string);
    if (played) {
      const name = await startMode();
      const seconds = Number(flag('seconds') || 20);
      if (shot === 'event') {
        const type = flag('event') || 'lineClear';
        if (!(await page.evaluate((o) => (window as unknown as Win).viewer.until(o.type, o.id, o.seconds), { type, id: flag('id') || undefined, seconds: Number(flag('seconds') || 240) }))) console.log(`  no "${type}" happened`);
      } else await advance(seconds, 30);
      if (flag('press')) await page.evaluate((a) => (window as unknown as Win).viewer.press(a), flag('press') as string);
      if (shot === 'play') await save(name);
      else await strip(`${name}-${shot === 'film' ? 'film' : (flag('id') || flag('event') || 'event')}`, Number(flag('step') || 0.05), 60);
    } else if (plain[shot]) {
      await set(plain[shot]);
      await advance(settle, 20);
      await save(shot);
    } else if (shot === 'hours') {
      const frames: string[] = [];
      for (const progress of (flag('hours') || '0,0.2,0.4,0.6,0.8,1').split(',').map(Number)) {
        await set({ progress, board: true, stack: rows(7), section: 'verse' });
        await advance(settle, 20);
        frames.push(await picture());
      }
      await together('hours', frames);
    } else if (shot === 'drift') {
      await set({ progress: Number(flag('progress') || 0.5), board: true, stack: rows(6), section: 'verse' });
      await advance(settle, 20);
      await strip('drift', Number(flag('step') || 0.5), 20);
    } else if (shot === 'close') {
      const progress = Number(flag('progress') || 0.95);
      await set({ progress, board: flag('board') !== undefined, stack: flag('board') !== undefined || flag('stack') !== undefined ? rows(7) : 0, section: 'verse' });
      const layer = flag('layer') || undefined;
      const fov = Number(flag('fov') || 35);
      await page.evaluate((c) => (window as unknown as Win).viewer.camera(c), layer ? { layer, child: Number(flag('child') || 0), offset: triple('offset', [8, 2, 0]), look: triple('look', [0, argv.includes('--centre') ? 0 : 1.5, 0]), centre: argv.includes('--centre'), fov } : { position: triple('at', [0, 1.5, 31]), target: triple('target', [0, 0, 0]), fov });
      await advance(settle, 30);
      await callIn();
      await strip(`close-${layer ?? 'at'}${flag('child') ? `-${flag('child')}` : ''}`, Number(flag('step') || 0.12), 60);
      if (layer) {
        const w = await page.evaluate((c) => (window as unknown as Win).viewer.where(c.layer, c.child), { layer, child: Number(flag('child') || 0) });
        if (w) console.log(`  ${layer}[${Number(flag('child') || 0)}] stands at ${w.at.join(', ')}; its body reaches from ${w.min.join(', ')} to ${w.max.join(', ')}`);
      }
      await page.evaluate(() => (window as unknown as Win).viewer.camera(null));
    } else if (shot === 'call') {
      await set({ progress: Number(flag('progress') || 0.6), board: true, stack: rows(7), section: 'verse' });
      await advance(settle, 20);
      await callIn();
      if (flag('wait')) await advance(Number(flag('wait')), 30);
      await strip(`call-${flag('call')}`, Number(flag('step') || 1), 30);
    } else if (shot === 'lock' || shot === 'clear' || shot === 'quad') {
      await set({ progress: Number(flag('progress') || 0.45), board: true, stack: rows(9), section: 'verse' });
      if (flag('at')) await page.evaluate((c) => (window as unknown as Win).viewer.camera(c), { position: triple('at', [0, 0, 31]), target: triple('target', [0, 0, 0]), fov: Number(flag('fov') || 35) });
      await advance(settle, 20);
      const lines = Number(flag('lines') || { lock: 0, clear: 2, quad: 4 }[shot]);
      await page.evaluate(([n, under]) => (window as unknown as Win).viewer.drop(n, under), [lines, Number(flag('under') || 0)] as const);
      await strip(flag('name') || shot, Number(flag('step') || (shot === 'quad' ? 0.75 : 0.25)), 30);
      if (flag('at')) await page.evaluate(() => (window as unknown as Win).viewer.camera(null));
    } else if (shot === 'through') {
      await set({ progress: Number(flag('progress') || 0.45), board: true, stack: rows(7), section: 'verse' });
      await advance(settle, 20);
      await page.evaluate(() => (window as unknown as Win).viewer.gap());
      await advance(0.3, 30);
      await save('through-shadow');
      await page.evaluate(() => (window as unknown as Win).viewer.press('hardDrop'));
      await strip(shot, Number(flag('step') || 0.034), 60);
    } else if (shot === 'blocks') {
      const frames: string[] = [];
      // The small pile of triangles is higher than the others.
      const [up, fov] = flag('mode') === 'triangles' ? [-6.3, 29] : [-7.42, 21];
      await page.evaluate((c) => (window as unknown as Win).viewer.camera(c), { position: triple('at', [-1.15, up, 15]), target: triple('target', [-1.15, up, 0]), fov: Number(flag('fov') || fov) });
      for (const design of designs.length > 0 ? designs : ['']) {
        await wear(design);
        await page.evaluate(() => (window as unknown as Win).viewer.sample());
        frames.push(await picture());
      }
      await together(flag('name') || 'blocks', frames);
      await page.evaluate(() => (window as unknown as Win).viewer.camera(null));
    } else console.log(`  unknown shot "${shot}"`);
  }
  console.log(`  ${JSON.stringify(await page.evaluate(() => (window as unknown as Win).viewer.stats()))}`);
} catch (err) {
  failed = true;
  console.error(`FAILED: ${err instanceof Error ? err.message.split('\n').slice(0, 6).join('\n') : String(err)}`);
} finally {
  await browser.close();
  server.close();
}
if (problems.size > 0) {
  console.log(`\n${problems.size} different errors or warnings:`);
  for (const [text, n] of [...problems].slice(0, 14)) console.log(`- ${n > 1 ? `(${n} times) ` : ''}${text}`);
} else if (!failed) console.log('no errors, no warnings');
process.exitCode = failed || [...problems.keys()].some((k) => k.startsWith('error') || k.startsWith('page error')) ? 1 : 0;
