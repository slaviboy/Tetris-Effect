/**
 * Looks closely at a world: parks a camera beside a creature (or anywhere) and films a filmstrip
 * with a frozen, stepped clock, so a gait, a clear or a block design can be judged frame by frame.
 * It also prints how every walking model is paced against the ground. Review tool only; nothing
 * here ships.
 *
 * Usage: node scripts/inspect-world.ts --stage <id>[,<id>...] [options]
 *   Camera (default: the game's own):
 *     --layer <id> [--child 0] [--offset 6,1.4,0] [--look 0,1,0]   follow a layer's child: offsets are
 *                                                                metres to the right of its travel, up, ahead
 *     --pos x,y,z --target x,y,z                                  a fixed camera
 *     --fov 30
 *   Capture:
 *     --frames 12 --dt 80 [--cols 4]   a filmstrip: frames `dt` ms apart on a frozen clock, tiled to sheet.jpg
 *     --moving                         first step the clock until the followed object is moving
 *     --shot                           one screenshot per stage instead
 *     --game [--board]                 start a Zen game (and keep the board visible); default: the world alone
 *     --quad [--lines 4]               before filming, stack rows and drop an I piece into them: a clear of 1 to 4 lines
 *                                      (--lines 0: the drop clears nothing, to look at the lock alone)
 *     --piece T [--col 3] [--rot 0]    with --quad --lines 0: hard-drop this piece from the top onto the pile instead
 *                                      (col = the piece box's left column), to look at a landing among other blocks
 *     --hover 9                        with --piece: leave it hanging at this row instead of dropping it
 *     --set graphics.blockDesign=azure,gameplay.nextCount=1   settings to change first
 *     --crop x,y,w,h                   crop every frame of the filmstrip (pixels of the capture)
 *     --progress 0.5                   the run's progress, for worlds that change with it (world view)
 *   Report:
 *     --strides                        each walking model: clip, stride and where it came from, clip rate
 *     --list                           the world's layers and where their objects are
 *   --out reference-capture/inspect  --size 960x540  --settle 6
 *   --dev (the dev server on 5173) or --port 4174 --dist dist-test (a test build; started if needed)
 *   --webgl2                         the WebGL 2 backend instead of WebGPU
 * Requires ffmpeg for the tiled sheet.
 */
import { chromium, type Page } from '@playwright/test';
import { execFileSync, execSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const has = (name: string): boolean => args.includes(`--${name}`);
const opt = (name: string, def: string): string => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? (args[i + 1] ?? def) : def;
};
const nums = (text: string): number[] | null => (text ? text.split(',').map(Number) : null);
const stages = opt('stage', '').split(',').filter(Boolean);
if (stages.length === 0) throw new Error('--stage <id> is required');
const dev = has('dev');
const port = dev ? '5173' : opt('port', '4174');
const dist = opt('dist', 'dist-test');
const BASE = `http://localhost:${port}/`;
const outDir = resolve(ROOT, opt('out', 'reference-capture/inspect'));
const [width, height] = opt('size', '960x540').split('x').map(Number) as [number, number];
const frames = Number(opt('frames', '0'));
const dtMs = Number(opt('dt', '80'));
const cols = Number(opt('cols', '4'));
const settle = Number(opt('settle', '6'));
const camera = {
  layer: opt('layer', ''),
  child: Number(opt('child', '0')),
  offset: nums(opt('offset', '6,1.4,0')),
  look: nums(opt('look', '0,1,0')),
  pos: nums(opt('pos', '')),
  target: nums(opt('target', '')),
  fov: Number(opt('fov', '30')),
};

async function ensureServer(): Promise<ChildProcess | null> {
  try {
    if ((await fetch(BASE)).ok) return null;
  } catch {
    /* not running */
  }
  if (dev) throw new Error('the dev server is not running (npm run dev)');
  if (!existsSync(join(ROOT, dist, 'index.html'))) execSync(`npx vite build --mode test --outDir ${dist}`, { cwd: ROOT, stdio: 'inherit' });
  const server = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), 'preview', '--mode', 'test', '--outDir', dist, '--port', port, '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 500));
    try {
      if ((await fetch(BASE)).ok) return server;
    } catch {
      /* starting */
    }
  }
  throw new Error('preview server did not start');
}

/** A clock that can be frozen and stepped a frame at a time (installed before the app loads). */
const CLOCK = `(() => {
  const real = performance.now.bind(performance);
  let offset = 0;
  let frozen = null;
  performance.now = () => frozen ?? real() + offset;
  window.__clock = {
    freeze() { frozen = frozen ?? real() + offset; },
    thaw() { if (frozen !== null) offset = frozen - real(); frozen = null; },
    async step(ms, sub) {
      const n = Math.max(1, sub);
      for (let i = 0; i < n; i++) {
        frozen = (frozen ?? real() + offset) + ms / n;
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      }
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    },
  };
})()`;

/** Wraps the camera rig: after its own update, the review camera takes over when one is set. */
const SETUP = `(s, cam) => {
  const rs = s.renderSystem;
  const built = () => (rs.environments.current ? rs.environments.current.built : []);
  const find = (id) => built().find((b) => b.spec.id === id);
  window.__inspect = { cam, find, built, state: null };
  const rig = rs.cameraRig;
  const own = rig.update.bind(rig);
  const V = rig.camera.position.constructor;
  const p = new V(), t = new V(), q = new V();
  rig.update = (dt, time, beat) => {
    own(dt, time, beat);
    const c = window.__inspect.cam;
    let set = false;
    const b = c.layer ? find(c.layer) : null;
    const obj = b && b.component.object;
    if (obj) {
      const o = obj.children.length > 0 ? obj.children[Math.min(c.child, obj.children.length - 1)] : obj;
      o.updateWorldMatrix(true, false);
      o.getWorldPosition(q);
      // Heading from the object's own travel (smoothed): x is to its right, z ahead.
      const st = (window.__inspect.state ||= { x: q.x, z: q.z, fx: 0, fz: 1 });
      const dx = q.x - st.x, dz = q.z - st.z, d = Math.hypot(dx, dz);
      if (d > 1e-4 && d < 5) { st.fx += (dx / d - st.fx) * 0.2; st.fz += (dz / d - st.fz) * 0.2; const l = Math.hypot(st.fx, st.fz) || 1; st.fx /= l; st.fz /= l; }
      st.x = q.x; st.z = q.z;
      const rx = -st.fz, rz = st.fx;
      p.set(q.x + rx * c.offset[0] + st.fx * c.offset[2], q.y + c.offset[1], q.z + rz * c.offset[0] + st.fz * c.offset[2]);
      t.set(q.x + rx * c.look[0] + st.fx * c.look[2], q.y + c.look[1], q.z + rz * c.look[0] + st.fz * c.look[2]);
      set = true;
    } else if (c.pos && c.target) {
      p.set(c.pos[0], c.pos[1], c.pos[2]);
      t.set(c.target[0], c.target[1], c.target[2]);
      set = true;
    }
    if (!set) return;
    rig.camera.position.copy(p);
    rig.camera.fov = c.fov;
    rig.camera.near = 0.1;
    rig.camera.far = 6000;
    rig.camera.lookAt(t);
    rig.camera.updateProjectionMatrix();
  };
}`;

const LIST = `(s) => {
  const V = s.renderSystem.cameraRig.camera.position.constructor;
  const q = new V();
  return window.__inspect.built().map((b) => {
    const o = b.component.object;
    const at = [];
    if (o) { o.updateWorldMatrix(true, true); for (const k of o.children.slice(0, 6)) { k.getWorldPosition(q); at.push([+q.x.toFixed(1), +q.y.toFixed(1), +q.z.toFixed(1)]); } }
    return b.spec.id + ' [' + b.spec.type + '] ' + (o ? o.children.length : 0) + ' object(s) ' + JSON.stringify(at);
  }).join('\\n');
}`;

/** How each walking model's clip is paced: a clip rate near 1 looks natural, far from it the legs race or drag. */
const STRIDES = `(s) => {
  const out = [];
  for (const b of window.__inspect.built()) {
    const m = b.component.object && b.component.object.userData.model;
    if (!m || !m.clip) continue;
    const walkers = m.walkers();
    if (walkers.length === 0 && m.strideSource === 'none') continue;
    out.push(b.spec.id + ': "' + m.clip + '" ' + m.duration.toFixed(2) + ' s, stride ' + m.stride.toFixed(3) + ' (' + m.strideSource + '), facing ' + Math.round((m.autoHeading * 180) / Math.PI) + ' deg | ' + walkers.map((w) => 'speed ' + w.speed + ' x scale ' + w.scale + ' -> clip rate ' + w.rate.toFixed(2)).join('; '));
  }
  return out.join('\\n') || 'no walking models';
}`;

/** Rows full but for the right column, a ragged pile above, and an I piece dropped into the gap. */
const QUAD = `async (s, a) => {
  const lines = a.lines;
  const e = s.session.engine;
  const snap = e.snapshot();
  const W = e.board.width, H = e.board.height;
  const cells = new Uint8Array(W * H);
  let seed = 4242;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  for (let y = 0; y < 4; y++) { let x = 0; while (x < W) { const run = 2 + Math.floor(rnd() * 3), c = 1 + Math.floor(rnd() * 7); for (let i = 0; i < run && x < W; i++, x++) if (x !== W - 1 && (y < lines || x !== 0)) cells[y * W + x] = c; } }
  for (let y = 4; y < 11; y++) for (let x = 0; x < W - 1; x++) if (rnd() < 0.72 - (y - 4) * 0.05) cells[y * W + x] = 1 + Math.floor(rnd() * 7);
  const active = a.piece ? { type: a.piece, rotation: a.rot, x: a.col, y: a.hover >= 0 ? a.hover : 17 } : { type: 'I', rotation: 1, x: W - 3, y: 15 };
  e.restore({ ...snap, cells, active, hold: 'T', holdUsed: false, queue: { items: ['S', 'L', 'O', 'Z', 'J', 'I', 'T', 'O', 'L', 'S', 'J', 'Z', 'T', 'I'], rng: [11, 22, 33, 44] }, score: 0, lines: 0, level: 1, combo: -1, backToBackActive: false, backToBackCount: 0 });
  await window.__clock.step(120, 4);
  if (a.piece && a.hover >= 0) return;
  const t = performance.now();
  s.session.handleAction('hardDrop', true, t);
  s.session.handleAction('hardDrop', false, t + 1);
}`;

const WAIT_MOVING = `async (s, a) => {
  const o = window.__inspect.find(a.layer).component.object.children[a.child];
  let px = o.position.x, pz = o.position.z;
  for (let i = 0; i < 600; i++) {
    await window.__clock.step(250, 5);
    const d = Math.hypot(o.position.x - px, o.position.z - pz);
    px = o.position.x; pz = o.position.z;
    if (d > 0.12 && d < 3) { await window.__clock.step(1500, 30); return true; }
  }
  return false;
}`;

/**
 * Against the dev server, edits made elsewhere while a film is being shot would make Vite reload the
 * page and lose the game in progress. This stand-in for Vite's client keeps styles working and
 * ignores updates (the same one e2e/audio-tracks.spec.ts uses).
 */
const STATIC_VITE_CLIENT = `
import '/@vite/env';
const sheets = new Map();
export function updateStyle(id, css) { let s = sheets.get(id); if (!s) { s = document.createElement('style'); s.dataset.viteDevId = id; document.head.appendChild(s); sheets.set(id, s); } s.textContent = css; }
export function removeStyle(id) { sheets.get(id)?.remove(); sheets.delete(id); }
export function injectQuery(url) { return url; }
export function createHotContext() { return { data: {}, accept() {}, acceptExports() {}, dispose() {}, prune() {}, decline() {}, invalidate() {}, on() {}, off() {}, send() {} }; }
export class ErrorOverlay extends HTMLElement {}
`;

const shell = (page: Page) => (expr: string, arg: unknown = null) => page.evaluate(({ e, a }) => new Function('s', 'a', `return (${e})(s, a)`)((window as unknown as { __PRISMFALL__: { shell: unknown } }).__PRISMFALL__.shell, a), { e: expr, a: arg });

const server = await ensureServer();
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'],
});
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => console.log(`  [pageerror] ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(`  [error] ${m.text().slice(0, 300)}`);
  });
  await page.addInitScript(CLOCK);
  if (dev) await page.route('**/@vite/client', (route) => route.fulfill({ contentType: 'text/javascript', body: STATIC_VITE_CLIENT }));
  await page.goto(has('webgl2') ? `${BASE}?backend=webgl2` : BASE);
  await page.getByTestId('boot-start').click({ timeout: 120_000 });
  await page.getByTestId('main-menu').waitFor({ timeout: 120_000 });
  // Without a game the world itself is to stand behind the menu, not its picture.
  await page.evaluate((live) => {
    const h = (window as unknown as { __PRISMFALL__: { updateSection(s: string, p: unknown): void } }).__PRISMFALL__;
    h.updateSection('interface', { liveWorldPreviews: live });
  }, !has('game'));
  for (const pair of opt('set', '').split(',').filter(Boolean)) {
    const [path, raw = ''] = pair.split('=');
    const [section, key] = (path as string).split('.');
    const value = raw === 'true' ? true : raw === 'false' ? false : raw !== '' && !Number.isNaN(Number(raw)) ? Number(raw) : raw;
    await page.evaluate(([sec, k, v]) => (window as unknown as { __PRISMFALL__: { updateSection(s: string, p: unknown): void } }).__PRISMFALL__.updateSection(sec as string, { [k as string]: v }), [section, key, value]);
  }
  const run = shell(page);
  mkdirSync(outDir, { recursive: true });
  let installed = false;
  for (const stage of stages) {
    if (stages.length > 1) console.log(`== ${stage}`);
    if (has('game')) {
      // Wait for this stage's own session: the one from the stage before may still be running.
      await run(`(s, id) => { window.__before = s.session; return s.startGame({ modeId: 'zen', variantId: 'still', stageId: id, seed: 4242 }); }`, stage);
      for (let i = 0; i < 240 && (await run('(s) => s.session && s.session !== window.__before && s.session.status')) !== 'running'; i++) await page.waitForTimeout(250);
      await page.waitForTimeout(4500);
    } else {
      await run(`(s, id) => s.stageManager.show(id, { transition: 0 })`, stage);
      for (let i = 0; i < 240 && (await run('(s, id) => s.stageManager.activeId === id', stage)) !== true; i++) await page.waitForTimeout(250);
    }
    await page.addStyleTag({ content: '.ui-layer { visibility: hidden !important; }' }).catch(() => undefined);
    if (opt('progress', '')) await run(`(s, p) => { s.previewProgress = p; }`, Number(opt('progress', '0')));
    if (!installed) {
      await run(SETUP, camera);
      installed = true;
    }
    await run(`(s, shown) => { s.renderSystem.boardRoot.visible = shown; s.renderSystem.fxRoot.visible = shown; }`, has('board'));
    await page.waitForTimeout(settle * 1000);
    if (has('list')) console.log(await run(LIST));
    if (has('strides')) console.log(await run(STRIDES));
    if (has('shot')) {
      await page.screenshot({ path: join(outDir, `${stage}.jpg`), type: 'jpeg', quality: 86 });
      console.log(`shot: ${join(outDir, `${stage}.jpg`)}`);
    }
    if (frames > 0) {
      const dir = join(outDir, stage);
      if (existsSync(dir)) rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      await page.evaluate(() => (window as unknown as { __clock: { freeze(): void } }).__clock.freeze());
      if (has('moving') && camera.layer && !(await run(WAIT_MOVING, { layer: camera.layer, child: camera.child }))) console.log('  the followed object never moved');
      if (has('quad') && has('game')) await run(QUAD, { lines: Math.max(0, Math.min(4, Number(opt('lines', '4')))), piece: opt('piece', ''), rot: Number(opt('rot', '0')), col: Number(opt('col', '3')), hover: Number(opt('hover', '-1')) });
      for (let i = 0; i < frames; i++) {
        await page.evaluate(([ms, sub]) => (window as unknown as { __clock: { step(ms: number, sub: number): Promise<void> } }).__clock.step(ms as number, sub as number), [dtMs, Math.max(1, Math.round(dtMs / 20))]);
        await page.screenshot({ path: join(dir, `f-${String(i).padStart(3, '0')}.jpg`), type: 'jpeg', quality: 88 });
      }
      await page.evaluate(() => (window as unknown as { __clock: { thaw(): void } }).__clock.thaw());
      const rows = Math.ceil(frames / cols);
      const crop = opt('crop', '');
      const cut = crop ? `crop=${crop.split(',').slice(2).concat(crop.split(',').slice(0, 2)).join(':')},` : '';
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(dir, 'f-%03d.jpg'), '-vf', `${cut}scale=${Math.floor(1920 / cols)}:-2,tile=${cols}x${rows}:padding=4:color=white`, '-frames:v', '1', '-q:v', '3', join(dir, 'sheet.jpg')]);
      console.log(`sheet: ${join(dir, 'sheet.jpg')}`);
    }
  }
} finally {
  await browser.close();
  server?.kill();
}
