/**
 * What the scripts that photograph the game share (thumbnails.ts, readme-shots.ts): the server of the
 * test build, a Chrome with the real GPU, and a clock that only moves when the script says so.
 */
import { chromium, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';
import { execSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '..');

/** Value of `--name value` on the command line. */
export const opt = (name: string, def: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? def) : def;
};

/** Serves the test build in `dist` on `port`, building it when it is missing. Null when a server is there already. */
export async function ensureServer(port: string, dist: string): Promise<ChildProcess | null> {
  const answers = async (): Promise<boolean> => {
    try {
      return (await fetch(`http://localhost:${port}/`)).ok;
    } catch {
      return false;
    }
  };
  if (await answers()) return null;
  if (!existsSync(join(ROOT, dist, 'index.html'))) execSync(`npx vite build --mode test --outDir ${dist}`, { cwd: ROOT, stdio: 'inherit' });
  const server = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), 'preview', '--mode', 'test', '--outDir', dist, '--port', port, '--strictPort'], { cwd: ROOT, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (await answers()) return server;
  }
  throw new Error('preview server did not start');
}

/** Chrome with the real GPU, drawing as fast as it can. */
export const launchChrome = (): Promise<Browser> =>
  chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-webgpu', '--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--disable-gpu-vsync', '--disable-frame-rate-limit'],
  });

/** What openGame leaves in the page. */
export interface ClockedPage {
  __live(seconds: number): Promise<void>;
  /** Starts chance over. */
  __seed(): void;
}

/**
 * Runs in the page before the game does: time passes there only when the script says so, and chance
 * is seeded, so the same moment of a world gives the same picture.
 */
const takeClock = (): void => {
  let now = 1000;
  let seed = 0;
  (window as unknown as ClockedPage).__seed = () => (seed = 4242);
  performance.now = () => now;
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const frame = (): Promise<number> => new Promise((drawn) => requestAnimationFrame(drawn));
  (window as unknown as ClockedPage).__live = async (seconds) => {
    for (let left = Math.round(seconds * 30); left > 0; left--) {
      now += 1000 / 30;
      await frame();
    }
    await frame();
    await frame();
  };
};

/** The game as far as its main menu, in a page of its own, with `live` to let that many of its seconds pass. `device` makes it a phone. */
export async function openGame(browser: Browser, port: string, viewport: { width: number; height: number }, device: BrowserContextOptions = {}): Promise<{ page: Page; live: (seconds: number) => Promise<void> }> {
  const page = await browser.newPage({ viewport, ...device });
  await page.addInitScript(takeClock);
  const live = (seconds: number): Promise<void> => page.evaluate((s) => (window as unknown as ClockedPage).__live(s), seconds);
  await page.goto(`http://localhost:${port}/`);
  const start = page.getByTestId('boot-start');
  await (device.hasTouch ? start.tap() : start.click());
  await live(2);
  await page.getByTestId('main-menu').waitFor();
  return { page, live };
}
