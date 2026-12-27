/**
 * The pictures in README.md: the game as it is played in some of its worlds, and its menus, into
 * docs/screenshots/. Take them again when something they show changes its look.
 *
 * Usage: npm run content:readme -- [--only moving-sands,main-menu] [--out <dir>]
 * Requires a test build (npm run build:test); the preview server is started if needed.
 *
 * The built-in player plays a real game of Marathon in each world. The game's clock only moves when
 * this script says so, so a picture comes out the same every time.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ensureServer, launchChrome, openGame, opt, ROOT, type ClockedPage } from './capture.ts';

/** A game in a world, photographed while a piece falls. */
interface Shot {
  /** How far on the run is: a run begins at night (0) and has its full light from 0.6. */
  readonly progress: number;
  /** Seconds the world has been running by then. */
  readonly at: number;
  /** Pieces played before. */
  readonly pieces: number;
  /** Photographs a QUAD instead, so many seconds after the drop. */
  readonly quad?: number;
}
const GAMES: Readonly<Record<string, Shot>> = {
  'savanna-dawn': { progress: 1, at: 40, pieces: 18 },
  'moving-sands': { progress: 1, at: 46, pieces: 19 },
  'the-abyss': { progress: 0.95, at: 34, pieces: 17 },
  'northern-lights': { progress: 0.6, at: 44, pieces: 16, quad: 0.2 },
  'last-frontier': { progress: 0.5, at: 24, pieces: 20 },
  'golden-steppe': { progress: 1, at: 38, pieces: 14 },
  'wardens-spire': { progress: 0.6, at: 30, pieces: 18 },
  'frozen-kingdom': { progress: 0.46, at: 30, pieces: 17 },
  'christmas-eve': { progress: 0.4, at: 34, pieces: 18 },
  'ember-core': { progress: 0.24, at: 30, pieces: 17 },
  'ember-foundry': { progress: 0.1, at: 30, pieces: 18 },
  'the-veil': { progress: 0.03, at: 13, pieces: 16 },
  'ancient-garden': { progress: 0.5, at: 30, pieces: 18 },
  'the-web': { progress: 0.9, at: 30, pieces: 17 },
  'dark-storm': { progress: 0.03, at: 27, pieces: 17, quad: 1.2 },
  'enchanted-wilderness': { progress: 0.03, at: 30, pieces: 17, quad: 2.6 },
  'morning-on-mars': { progress: 0.3, at: 30, pieces: 17, quad: 4.2 },
  'eternal-city': { progress: 0.03, at: 30, pieces: 17, quad: 2.8 },
  'ozymandias': { progress: 0.03, at: 30, pieces: 17, quad: 2.2 },
  'dawn-patrol': { progress: 0.3, at: 30, pieces: 17, quad: 2.6 },
  'open-arms': { progress: 0.42, at: 30, pieces: 17, quad: 2.8 },
  'ten-thousand-li': { progress: 0.03, at: 30, pieces: 17, quad: 4.4 },
  'crane-castle': { progress: 0.03, at: 30, pieces: 17, quad: 1.5 },
  'lost-kingdom': { progress: 0.97, at: 30, pieces: 17, quad: 5.1 },
  'star-atlas': { progress: 0.6, at: 30, pieces: 17 },
  'night-train': { progress: 0.03, at: 25, pieces: 9 },
  'alpine-horizon': { progress: 0.42, at: 36, pieces: 17 },
  'wall-of-sand': { progress: 0.45, at: 30, pieces: 18 },
};
const SIZE = { width: 1600, height: 675 };

interface Page extends ClockedPage {
  __GAME__: {
    updateSection(section: string, patch: Record<string, unknown>): void;
    shell: {
      previewProgress: number | null;
      stageManager: { show(id: string, o: { transition: number }): Promise<boolean>; activeId: string | null };
      startGame(o: { modeId: string; variantId: string; stageId: string; seed: number }): void;
      aiStep(): boolean;
      session: {
        status: string;
        handleAction(action: string, down: boolean, t: number): void;
        engine: { board: { width: number; height: number }; snapshot(): Record<string, unknown>; restore(s: Record<string, unknown>): void };
      } | null;
    };
  };
}

const only = opt('only', '').split(',').filter(Boolean);
const wanted = (name: string): boolean => only.length === 0 || only.includes(name);
const out = opt('out', join(ROOT, 'docs/screenshots'));
const port = opt('port', '4174');
const server = await ensureServer(port, opt('dist', 'dist-test'));
const browser = await launchChrome();
mkdirSync(out, { recursive: true });

/** The game's main menu with this world behind it, itself or as a picture, without sound: music plays in real time, this clock does not. */
async function enter(world: string, progress: number | null, live = true): Promise<Awaited<ReturnType<typeof openGame>>> {
  const game = await openGame(browser, port, SIZE);
  const shown = await game.page.evaluate(async ({ world, progress, live }) => {
    const { __GAME__: h, __seed } = window as unknown as Page;
    h.updateSection('audio', { enabled: false, musicPreview: false });
    h.updateSection('interface', { liveWorldPreviews: live });
    h.updateSection('setup', { stageId: world });
    h.shell.previewProgress = progress;
    if (!live) return true;
    __seed();
    const ok = await h.shell.stageManager.show(world, { transition: 0 });
    __seed();
    return ok;
  }, { world, progress, live });
  if (!shown) throw new Error(`${world} could not be shown`);
  return game;
}

try {
  for (const [world, shot] of Object.entries(GAMES)) {
    if (!wanted(world)) continue;
    const { page, live } = await enter(world, shot.progress);
    const status = (): Promise<string | undefined> => page.evaluate(() => (window as unknown as Page).__GAME__.shell.session?.status);
    const save = (): Promise<Buffer> => page.screenshot({ path: join(out, `${world}.jpg`), type: 'jpeg', quality: 82 });
    // The world lives on its own up to the game, which takes about half a second a piece.
    await live(Math.max(0, shot.at - shot.pieces * 0.5 - 6));
    await page.evaluate((stageId) => (window as unknown as Page).__GAME__.shell.startGame({ modeId: 'marathon', variantId: '150', stageId, seed: 4242 }), world);
    while ((await status()) !== 'running') await live(0.2);
    for (let i = 0; i < shot.pieces; i++) {
      await page.evaluate(() => (window as unknown as Page).__GAME__.shell.aiStep());
      await live(0.5);
    }
    if (shot.quad === undefined) {
      // The next piece on its way down.
      const press = (down: boolean): Promise<void> => page.evaluate((d) => (window as unknown as Page).__GAME__.shell.session?.handleAction('softDrop', d, performance.now()), down);
      await live(1.2);
      await press(true);
      await live(0.35);
      await press(false);
      await live(0.6);
    } else {
      // Four rows that lack one column, and the long piece above it.
      await page.evaluate(() => {
        const session = (window as unknown as Page).__GAME__.shell.session!;
        const { board } = session.engine;
        const heights = [7, 7, 6, 5, 5, 6, 6, 5, 4, 0];
        const cells = new Uint8Array(board.width * board.height);
        heights.forEach((h, x) => {
          for (let y = 0; y < h; y++) cells[y * board.width + x] = 1 + ((x * 5 + y * 3) % 7);
        });
        session.engine.restore({ ...session.engine.snapshot(), cells, active: { type: 'I', rotation: 1, x: board.width - 3, y: 15 } });
      });
      await live(0.4);
      await page.evaluate(() => (window as unknown as Page).__GAME__.shell.session?.handleAction('hardDrop', true, performance.now()));
      await live(shot.quad);
    }
    // Notes in the corner go by the wall clock; the game waits for them.
    await page.waitForFunction(() => !document.querySelector('.toasts > *'));
    await save();
    await page.close();
    console.log(world);
  }

  if (['main-menu', 'worlds'].some(wanted)) {
    const { page } = await enter('northern-lights', null, false);
    const save = (name: string): Promise<Buffer | null> => (wanted(name) ? page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 82 }) : Promise.resolve(null));
    const picture = (): Promise<void> => page.waitForFunction(() => document.querySelectorAll('.world-backdrop img').length === 1).then(() => page.waitForTimeout(400));
    // The mouse would choose an entry by where it happens to be.
    await page.mouse.move(4, 4);
    await page.getByTestId('menu-play').focus();
    await picture();
    await save('main-menu');
    await page.getByTestId('menu-play').click();
    await page.getByTestId('mode-marathon').click();
    await page.getByTestId('setup-world').click();
    await page.mouse.move(4, 4);
    await page.waitForTimeout(200);
    await page.getByTestId('world-savanna-dawn').focus();
    await picture();
    await save('worlds');
    await page.close();
    console.log('menus');
  }
} finally {
  await browser.close();
  server?.kill();
}
