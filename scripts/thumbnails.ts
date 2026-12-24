/**
 * Stage artwork: renders each stage's world (menu view, no playfield) in Chrome with the real
 * GPU and saves content/stages/<id>/previews/thumb.jpg, recording it as the stage thumbnail, and
 * previews/backdrop.jpg (2560×1080), the picture menus show behind world select.
 *
 * The pictures have to look like the game. Many worlds change as you play, and none is ever seen in
 * play the way a menu builds it, so each is taken as it is 60 % into a run, when the night the run
 * began with has just gone (DAYLIGHT.fullAt in src/rendering/environments/daylight.ts). MOMENTS
 * lists the worlds that need another moment. Whenever a world's look changes, take its pictures again.
 *
 * Usage: npm run content:thumbnails -- [--stages a,b] [--progress 0.6] [--settle 30] [--backdrops-only]
 * Requires a test build (npm run build:test); the preview server is started if needed.
 * --port and --dist capture a private test build instead (as in stage-shots.ts).
 * --settle is seconds of the world's own time: its clock runs as fast as the world can be drawn and
 * stands still for the pictures, so slow changes are over and nobody waits for them.
 * --moments 20,30,40 --out <dir> changes no world: it photographs those seconds into a folder, to
 * choose the moment from (a herd in the frame, a whale passing).
 */
import { chromium } from '@playwright/test';
import { execSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const opt = (name: string, def: string): string => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? (args[i + 1] ?? def) : def;
};
const only = opt('stages', '').split(',').filter(Boolean);
const backdropsOnly = args.includes('--backdrops-only');
const candidates = opt('moments', '').split(',').filter(Boolean).map(Number);
const out = opt('out', '');
if (candidates.length > 0 && !out) throw new Error('--moments needs --out <dir>');
const port = opt('port', '4174');
const dist = opt('dist', 'dist-test');
const BASE = `http://localhost:${port}/`;

interface Moment {
  /** How far on the run is (0..1). */
  readonly progress?: number;
  /** Seconds the world has been running. */
  readonly settle?: number;
  /** Something that only happens now and then, set off so many seconds before the picture. */
  readonly event?: WorldEvent;
}
/** A call to the handle that a world's component keeps in test builds (`userData[handle]`). */
interface WorldEvent {
  readonly handle: string;
  readonly call: string;
  readonly args: readonly (string | number)[];
  readonly before: number;
}
const USUAL = { progress: 0.6, settle: 30 } as const;
const MOMENTS: Readonly<Record<string, Moment>> = {
  // An eagle, and both deer.
  'alpine-horizon': { settle: 36 },
  // A crane over the trees.
  'ancient-garden': { settle: 48 },
  // The star whale above the planet.
  'celestial-drift': { settle: 73 },
  // A bolt over the loch, caught while it is bright.
  'dark-storm': { settle: 36, event: { handle: 'storm', call: 'force', args: [3, 16, 1300], before: 0.1 } },
  // The dead closing in from both sides, and a bat.
  'dead-acre': { settle: 66 },
  // Both arms of the foundry raised.
  'ember-foundry': { settle: 38 },
  // Deer and fireflies.
  'enchanted-wilderness': { settle: 42 },
  // The flock whole.
  'folded-sky': { settle: 57 },
  // The wolf among the crystals.
  'frozen-kingdom': { settle: 40 },
  // The horses, near and far.
  'golden-steppe': { settle: 38 },
  // Dusk: the windows and the train are lit, the hills still have the sun.
  'last-frontier': { progress: 0.5, settle: 18 },
  // A macaw before the pyramid.
  'lost-kingdom': { settle: 48 },
  // The caravan.
  'moving-sands': { settle: 46 },
  // An elk at the water.
  'northern-lights': { settle: 44 },
  // The walking refinery in its stride.
  'red-horizon': { settle: 63 },
  // Its whales come one after another; the last and nearest are there by now.
  'the-abyss': { progress: 0.95, settle: 34 },
  // What walks in the fog, beside one of the lights.
  'the-veil': { progress: 0.95, settle: 103 },
  // The spider out of its gate.
  'the-web': { settle: 145 },
  // These four keep a dark space behind the board and close it only where there is no run.
  'echo-hollow': { progress: 0 },
  'ink-and-water': { progress: 0 },
  'painted-springs': { progress: 0 },
  'sundog-coast': { progress: 0 },
};

interface Page {
  __PRISMFALL__: {
    updateSection(section: 'audio', patch: { enabled: boolean; musicPreview: boolean }): void;
    shell: {
      previewProgress: number | null;
      stageManager: { show(id: string, o: unknown): Promise<boolean> };
      renderSystem: { scene: { traverse(visit: (o: { userData: Record<string, Record<string, (...args: unknown[]) => void> | undefined> }) => void): void } };
    };
  };
  __live(seconds: number): Promise<void>;
  __seed(): void;
}

/**
 * Runs in the page before the game does: time passes there only when this script says so, and chance
 * is seeded, so the same moment of a world gives the same picture.
 */
const takeClock = (): void => {
  let now = 1000;
  let seed = 0;
  (window as unknown as Page).__seed = () => (seed = 4242);
  performance.now = () => now;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const frame = (): Promise<number> => new Promise((drawn) => requestAnimationFrame(drawn));
  (window as unknown as Page).__live = async (seconds) => {
    for (let left = Math.round(seconds * 30); left > 0; left--) {
      now += 1000 / 30;
      await frame();
    }
    await frame();
    await frame();
  };
};

async function ensureServer(): Promise<ChildProcess | null> {
  try {
    if ((await fetch(BASE)).ok) return null;
  } catch {
    /* not running */
  }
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

const server = await ensureServer();
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
});
try {
  const stages = readdirSync(join(ROOT, 'content/stages')).filter((id) => existsSync(join(ROOT, 'content/stages', id, 'stage.json')));
  for (const id of stages) {
    if (only.length > 0 && !only.includes(id)) continue;
    const moment: Moment = { ...USUAL, ...MOMENTS[id] };
    // A page of its own: every world starts from the same second, whatever was photographed before it.
    // It lives in the wide format, the one that shows most: what is out of the frame may stand still.
    const page = await browser.newPage({ viewport: { width: 1280, height: 540 } });
    await page.addInitScript(takeClock);
    /** Lets the world live for this many seconds of its own time. */
    const live = (seconds: number): Promise<void> => page.evaluate((s) => (window as unknown as Page).__live(s), seconds);
    await page.goto(BASE);
    await page.getByTestId('boot-start').click();
    await live(2);
    await page.getByTestId('main-menu').waitFor();
    await page.addStyleTag({ content: '.ui-layer { display: none !important; }' });
    const shown = await page.evaluate(async ({ id, progress }) => {
      const { __PRISMFALL__: game, __seed } = window as unknown as Page;
      // Music plays in real time and calls creatures in; without it the world's own clock decides.
      game.updateSection('audio', { enabled: false, musicPreview: false });
      game.shell.previewProgress = progress;
      __seed();
      const ok = await game.shell.stageManager.show(id, { transition: 0 });
      __seed();
      return ok;
    }, { id, progress: Number(opt('progress', String(moment.progress))) });
    if (!shown) throw new Error(`${id} could not be shown`);
    let lived = 0;
    /** Brings the world to this second of its own time, its event set off just before. */
    const at = async (second: number): Promise<void> => {
      const { event } = moment;
      const quiet = Math.max(0, second - lived - (event?.before ?? 0));
      await live(quiet);
      if (event) {
        await page.evaluate(({ handle, call, args }) => {
          (window as unknown as Page).__PRISMFALL__.shell.renderSystem.scene.traverse((o) => o.userData[handle]?.[call]?.(...args));
        }, event);
      }
      await live(second - lived - quiet);
      lived = second;
    };
    if (candidates.length > 0) {
      mkdirSync(out, { recursive: true });
      for (const second of candidates) {
        await at(second);
        await page.screenshot({ path: join(out, `${id}-${second}s.jpg`), type: 'jpeg', quality: 84 });
      }
      console.log(`${id}: ${candidates.length} moments in ${out}`);
      await page.close();
      continue;
    }
    await at(Number(opt('settle', String(moment.settle))));
    const folder = join(ROOT, 'content/stages', id);
    mkdirSync(join(folder, 'previews'), { recursive: true });
    /** The same second in this size: the camera reframes for it, the clock stands still. */
    const shoot = async (file: string, width: number, height: number, quality: number): Promise<void> => {
      await page.setViewportSize({ width, height });
      await live(0);
      await page.screenshot({ path: join(folder, 'previews', file), type: 'jpeg', quality });
    };
    // The wide picture menus show behind world select when live previews are off (21:9), and the card.
    await shoot('backdrop.jpg', 2560, 1080, 80);
    if (!backdropsOnly) await shoot('thumb.jpg', 960, 540, 84);
    await page.close();
    const manifestPath = join(folder, 'stage.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
    if (manifest.thumbnail !== 'previews/thumb.jpg') {
      manifest.thumbnail = 'previews/thumb.jpg';
      writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    }
    console.log(`${id}: content/stages/${id}/previews/thumb.jpg, backdrop.jpg`);
  }
} finally {
  await browser.close();
  server?.kill();
}
